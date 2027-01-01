"""piece.toml -> validated Piece -> frames."""
from __future__ import annotations

import copy
import difflib
import importlib.util
import math
import os
import re
import sys
import tomllib

import numpy as np
from PIL import Image, ImageDraw

from . import morph, timeline
from .actors import ACTORS, REPEAT, Stage, check_keys, describe
from .actors.flora import SHAPE, SPECIES
from .fonts import font
from .glyphs import Typesetter
from .looks import get_look
from .mathx import blur, ease, f32, gradient, lerp, rgb, smooth, span
from .scene import LIKE, MATERIALS, Scene
from .scroll import OPTIONS, Scroll


class PieceError(ValueError):
    pass


SECTIONS = {
    "piece": dict(title=("Untitled", "name of the piece"), seconds=(10.0, "length"), fps=(30, "video frame rate"),
                  cadence=(15, "new drawings per second. 12-15 feels hand-made and stops glyph flicker"),
                  width=(1080, "pixels"), height=(1920, "pixels"), seed=(1, "global variation"),
                  wind=(.6, "breeze shared by all actors, 0..2"),
                  plugins=([], "python files next to the piece that register extra actors")),
    "glyphs": dict(set=("engraving", "default character set: a name, any literal string, or 'text:your words '"),
                   cell=([6, 10], "[w, h] of the smallest character in pixels (even numbers)"),
                   structure=(.8, "0 = tone only, 1 = characters follow the shapes"),
                   edge=("type", "type = whole characters form the outline; drawn = a drawn outline filled with characters"),
                   folds=(True, "with edge = type: every petal starts and ends its own lines, not only the outline"),
                   mix=(.45, "0 = best fitting character, 1 = random characters with tone carried by colour alone"),
                   variation=(.06, "type size may differ by this share from the base size, 0..0.15"),
                   font=("mono", "font role or path to a font file"),
                   materials=({}, "character set per material, e.g. petal = 'text:...'")),
    "camera": dict(zoom=([1.0, 1.0], "[start, end]; 1 = 10 world units across"), yaw=([0.0, 0.0], "[start, end] degrees around the subject"),
                   tilt=([4.0, 4.0], "[start, end] degrees from above"), center=([0.0, 0.0], "[x, y] at the middle of the frame"),
                   center_to=([], "[x, y] at the end; empty = no pan")),
    "scroll": OPTIONS,
    "opening": dict(mode=("develop", "develop = characters surface like a print; none"), span=([0.0, 1.6], "[start, end] seconds")),
    "ending": dict(mode=("undevelop", "undevelop, fade or cut"), seconds=(1.4, "length of the ending")),
}
CAPTION = dict(text=("", "the words"), at=([.08, .93], "[x, y] as fractions of the frame"), align=("left", "left, center or right"),
               font=("italic", "serif, italic, sans, mono or a font file"), size=(34, "pixels"), track=(.02, "letter spacing in em"),
               leading=(1.45, "line height"), enter=([3.0, 5.0], "[start, end] seconds"), leave=([], "[start, end] seconds in which it goes again; empty = it stays"), opacity=(.85, "0..1"))
LOOK_KEYS = ("name", "ground", "text", "mode", "materials", "light", "finish")


def _known(given, allowed, where):
    for key in given:
        if key not in allowed:
            hint = difflib.get_close_matches(key, allowed, 1)
            raise PieceError(f"{where}: unknown key {key!r}" + (f", did you mean {hint[0]!r}?" if hint else f". Allowed: {', '.join(allowed)}"))


def _typed(value, default, where):
    if isinstance(default, bool):
        if not isinstance(value, bool):
            raise PieceError(f"{where} must be true or false, got {value!r}")
        return value
    if isinstance(default, (int, float)):
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise PieceError(f"{where} must be a number, got {value!r}")
        return type(default)(value) if isinstance(default, float) else value
    if type(value) is not type(default):
        raise PieceError(f"{where} must be a {type(default).__name__}, got {value!r}")
    if isinstance(default, list) and default and len(value) != len(default):
        raise PieceError(f"{where} needs {len(default)} values, got {len(value)}")
    return value


def _colours(given, where, allowed):
    _known(given, allowed, where)
    for k, stops in given.items():
        if not isinstance(stops, list) or not stops or not all(isinstance(c, str) and re.fullmatch("#[0-9a-fA-F]{6}", c) for c in stops):
            raise PieceError(f"{where}.{k} must be a list of colours, dark to light, like ['#5a1524', '#c2706b'], got {stops!r}")
    return given


def load_plugin(path):
    """Run a plugin file. Whatever it registers becomes available by name."""
    name = "asciiflora_plugin_" + re.sub(r"\W", "_", os.path.splitext(os.path.basename(path))[0])
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module                             # dataclasses look their module up by name
    try:
        spec.loader.exec_module(module)
    except Exception as e:
        raise PieceError(f"plugin {os.path.basename(path)}: {type(e).__name__}: {e}") from e
    return module


def _section(raw, spec, where):
    _known(raw, spec, where)
    return {k: copy.deepcopy(_typed(raw.get(k, d), d, f"{where}.{k}")) for k, (d, _) in spec.items()}


class Piece:
    def __init__(self, path, scale=1.0):
        self.path = os.path.abspath(path)
        if os.path.isdir(self.path):
            self.path = os.path.join(self.path, "piece.toml")
        if not os.path.exists(self.path):
            raise PieceError(f"no such piece: {self.path}")
        with open(self.path, "rb") as f:
            try:
                raw = tomllib.load(f)
            except tomllib.TOMLDecodeError as e:
                raise PieceError(f"{self.path}: {e}") from None
        self.folder = os.path.dirname(self.path)
        _known(raw, (*SECTIONS, "look", "caption", "actor", "species"), "piece.toml")
        for name, spec in SECTIONS.items():
            setattr(self, name, _section(raw.get(name, {}), spec, name))
        for plugin in self.piece["plugins"]:
            load_plugin(self._find(plugin))
        self.species = {}
        for name, shape in raw.get("species", {}).items():
            shape = dict(shape)
            base = shape.pop("based_on", None)
            if base is not None and base not in {**SPECIES, **self.species}:
                raise PieceError(f"species.{name}: based_on {base!r} is not one of {', '.join({**SPECIES, **self.species})}")
            start = self.species.get(base) or SPECIES.get(base) or {k: v[0] for k, v in SHAPE.items()}
            self.species[name] = {**start, **self._keys(shape, SHAPE, f"species.{name}")}
        self.look = self._look(raw.get("look", {}))
        self.captions = [_section(c, CAPTION, f"caption {i + 1}") for i, c in enumerate(raw.get("caption", []))]
        if not raw.get("actor"):
            raise PieceError("the piece has no [[actor]]")
        self.W, self.H, self.seconds, self.fps = (self.piece[k] for k in ("width", "height", "seconds", "fps"))
        g = self.glyphs
        _known(g["materials"], MATERIALS, "glyphs.materials")
        for name in MATERIALS:                             # materials from plugins borrow from their model
            model = LIKE.get(name)
            if model and name not in self.look["materials"]:
                self.look["materials"][name] = self.look["materials"].get(model, self.look["materials"]["default"])
            if model and name not in g["materials"] and model in g["materials"]:
                g["materials"][name] = g["materials"][model]
        self.names = list(MATERIALS)
        self.stage = self._stage()
        self.actors = [a for i, raw_ in enumerate(raw["actor"]) for a in self._cast(raw_, i)]
        self.groups = len(raw["actor"])
        try:
            self.type = Typesetter(self.W, self.H, tuple(g["cell"]), {"default": g["set"], **g["materials"]}, g["structure"], g["edge"], g["folds"], g["mix"],
                                   g["variation"], g["font"], self.piece["seed"])
        except ValueError as e:
            raise PieceError(f"glyphs: {e}") from None
        try:
            self.behind = Scroll(self.scroll, self.folder, self.path, self.W, self.H, self.look["text"]) if self.scroll["show"] else None
        except ValueError as e:
            raise PieceError(str(e)) from None
        if self.behind:
            for c in self.captions:
                if c["text"]:
                    s, wide = c["size"], max(self._widths(c)[1])
                    x, y = c["at"][0] * self.W - wide * {"left": 0, "center": .5, "right": 1}.get(c["align"], 0), c["at"][1] * self.H
                    below = c["text"].count("\n") * s * c["leading"]
                    self.behind.make_room((x - s, y - 1.7 * s, x + wide + s, y + below + 1.1 * s), c["enter"])
        self._finish_setup()

    def _look(self, raw):
        _known(raw, LOOK_KEYS, "look")
        try:
            look = get_look(raw.get("name", "nocturne"))
        except ValueError as e:
            raise PieceError(str(e)) from None
        for k in ("ground", "text", "mode"):
            look[k] = raw.get(k, look[k])
        for k in ("light", "finish"):
            _known(raw.get(k, {}), look[k], f"look.{k}")
            look[k].update(raw.get(k, {}))
        look["materials"].update(_colours(raw.get("materials", {}), "look.materials", (*MATERIALS, "default")))
        return look

    def _find(self, plugin):
        """Plugins live next to the piece, or in the shared plugins/ folder of the repo."""
        shared = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "plugins")
        for folder in (self.folder, shared):
            if os.path.isfile(os.path.join(folder, plugin)):
                return os.path.join(folder, plugin)
        raise PieceError(f"plugin {plugin!r} is neither in {self.folder} nor in {shared}")

    def _stage(self):
        """The area the camera sees at its widest, in world units."""
        c = self.camera
        ends = [c["center"], c["center_to"] or c["center"]]
        half = 5 / max(min(c["zoom"]), .05)
        tall = half * self.H / self.W
        return Stage(min(e[0] for e in ends) - half, max(e[0] for e in ends) + half, min(e[1] for e in ends) - tall, max(e[1] for e in ends) + tall)

    @staticmethod
    def _keys(given, spec, where):
        try:
            return check_keys(given, spec, where)
        except ValueError as e:
            raise PieceError(str(e)) from None

    def _fields(self, raw, doc, where):
        """Validate the parameters of one actor table."""
        _known(raw, (*doc, *REPEAT), where)
        out = {}
        for k, v in raw.items():
            at = f"{where}.{k}"
            if k in REPEAT:
                out[k] = _typed(v, REPEAT[k][0], at)
                continue
            if k in ("at", "root", "tie") and isinstance(v, list) and len(v) == 2:
                v = [*v, 0]
            out[k] = _typed(v, doc[k]["default"], at)
            if k in ("at", "root", "tie") and v:
                self._position(v, at)
            if doc[k].get("choices") and v not in doc[k]["choices"] and not (k == "species" and v in self.species):
                raise PieceError(f"{at}: {v!r} is not one of {', '.join((*doc[k]['choices'], *(self.species if k == 'species' else ())))}")
            if doc[k].get("limits") and not doc[k]["limits"][0] <= v <= doc[k]["limits"][1]:
                raise PieceError(f"{at} must be between {doc[k]['limits'][0]} and {doc[k]['limits'][1]}, got {v!r}")
            if doc[k].get("keys"):
                out[k] = self._keys(v, doc[k]["keys"], at)
        _colours(out.get("colors", {}), f"{where}.colors", MATERIALS)
        _known(out.get("glyphs", {}), MATERIALS, f"{where}.glyphs")
        return out

    @staticmethod
    def _position(p, where):
        if not isinstance(p, list) or len(p) not in (2, 3) or any(isinstance(x, bool) or not isinstance(x, (int, float)) for x in p):
            raise PieceError(f"{where} must be [x, y] or [x, y, z], got {p!r}")
        return [*p, 0][:3]

    def _cast(self, raw, i):
        """One [[actor]] table -> one actor, or a group of related copies."""
        raw = dict(raw)
        kind = raw.pop("type", None)
        where = f"actor {i + 1} ({kind})"
        if kind not in ACTORS:
            raise PieceError(f"actor {i + 1}: type {kind!r} is not one of {', '.join(ACTORS)}")
        doc = describe(ACTORS[kind])
        base = {**{k: d for k, (d, _) in REPEAT.items()}, **self._fields(raw, doc, where)}
        places = [self._position(p, f"{where}.places {j + 1}") for j, p in enumerate(base.pop("places"))]
        each = base.pop("each")
        stagger, vary = base.pop("stagger"), base.pop("vary")
        if places and each and len(places) != len(each):
            raise PieceError(f"{where}: {len(places)} places but {len(each)} [[actor.each]] tables. Use one of them, or equal numbers")
        copies = []
        for j in range(max(len(places), len(each), 1)):
            own = self._fields(each[j], doc, f"{where}.each {j + 1}") if each else {}
            for k in ("places", "each", "stagger", "vary"):
                if k in own:
                    raise PieceError(f"{where}.each {j + 1}: {k} belongs to the actor itself")
            if places:
                own.setdefault("at", places[j])
            f = {**base, **own, **{k: {**base[k], **own[k]} for k in own if isinstance(own[k], dict) and k in base}}
            if "then" not in own:                          # shared events run through the group like the entrances do
                f["then"] = [self._later(e, stagger * j) for e in f["then"]]
            copies.append((j, f, own))
        group = [f.get("at", doc["at"]["default"]) for _, f, _ in copies]
        return [self._actor(kind, doc, f if j == 0 else self._differ(f, own, doc, j, stagger, vary), group, j, where) for j, f, own in copies]

    @staticmethod
    def _later(event, dt):
        time = event.get("time") if isinstance(event, dict) else None
        return {**event, "time": [x + dt for x in time] if isinstance(time, list) else time + dt} if dt and time else event

    @staticmethod
    def _differ(f, own, doc, j, stagger, vary):
        """Copies after the first are siblings, not clones. Whatever a copy states itself is left alone."""
        f = dict(f)
        get = lambda k: f.get(k, doc[k]["default"])
        rng = np.random.default_rng([get("seed"), j])
        for k, d in doc.items():
            if d.get("vary"):
                u = rng.uniform(-1, 1, np.shape(get(k)) or None) * d["vary"] * vary     # drawn even if unused, so copies stay stable
                if k not in own:
                    f[k] = [float(a + b) for a, b in zip(get(k), u)] if isinstance(get(k), list) else type(get(k))(get(k) * (1 + u))
        if "seed" not in own:
            f["seed"] = get("seed") + j
        if "enter" not in own:
            f["enter"] = [e + stagger * j for e in get("enter")]
        return f

    def _actor(self, kind, doc, f, group, j, where):
        skin, g = {}, self.glyphs["materials"]
        colours, chars, then = f.pop("colors"), f.pop("glyphs"), f.pop("then")
        try:
            then, change, later = morph.split(then, where)
        except ValueError as e:
            raise PieceError(str(e)) from None
        if f.get("species") in self.species:
            f["shape"] = {**self.species[f["species"]], **f.get("shape", {})}
            f["species"] = doc["species"]["default"]
        stops = lambda m: colours.get(m, self.look["materials"].get(m, self.look["materials"]["default"]))
        try:
            events = timeline.read(then, f, doc, stops, lambda v, at: _colours(v, at, MATERIALS), where)
        except ValueError as e:
            raise PieceError(str(e)) from None
        changing = {p[1] for e in events for p in e["to"] if p[0] == "colors"}
        for m in dict.fromkeys([*colours, *chars, *sorted(changing)]):      # a private variant of the material, used by this actor only
            spec = chars.get(m, g.get(m, self.glyphs["set"]))
            name = f"{m} {'/'.join(stops(m))} {spec}" + (f" {where} {j}" if m in changing else "")
            if name not in self.names:
                self.names.append(name)
            self.look["materials"][name], g[name], skin[m] = stops(m), spec, name

        def build(params):
            a = ACTORS[kind](**params)
            a.stage, a.group, a.index, a.skin = self.stage, group, j, skin
            a.settle()
            try:
                a.prepare(self.piece["wind"])
            except ValueError as e:
                raise PieceError(f"{where}: {e}") from None
            return a

        a = build(f)
        if events:
            a.now = lambda t: timeline.values(events, f, doc, stops, t)
            a.pose = lambda now: build(timeline.apply(f, now))
        a.change = change and self._change(a, change, later, doc, f, group, j, where)
        return a

    def _change(self, a, change, later, doc, f, group, j, where):
        """The thing that this one becomes, and what happens to it afterwards."""
        start, end = change["time"]
        if change["ease"] not in timeline.EASES:
            raise PieceError(f"{where}: ease {change['ease']!r} is not one of {', '.join(timeline.EASES)}")
        into = dict(change["into"])
        kind = into.pop("type")
        where = f"{where} into {kind}"
        if kind not in ACTORS:
            raise PieceError(f"{where}: type is not one of {', '.join(ACTORS)}")
        for k in ("places", "each", "stagger", "vary", "then"):
            if k in into:
                raise PieceError(f"{where}: {k} does not belong inside into. Later events are [[actor.then]] blocks of their own")
        for e in later:
            if isinstance(e, dict) and "into" in e and isinstance(e.get("time"), list) and e["time"] and e["time"][0] < end:
                raise PieceError(f"{where}: the next change starts at {e['time'][0]:g} s, before this one has ended at {end:g} s")
        own = describe(ACTORS[kind])
        g = {**{k: copy.deepcopy(d) for k, (d, _) in REPEAT.items() if k in ("colors", "glyphs")}, **self._fields(into, own, where)}
        now = a.now(start) if hasattr(a, "now") else {}
        g.setdefault("at", list(now.get(("at",), f.get("at", doc["at"]["default"]))))
        g.setdefault("seed", f.get("seed", 1))
        g.setdefault("entrance", "still")
        g.setdefault("enter", [start - 1.0, start])
        return dict(start=start, end=end, ease=timeline.EASES[change["ease"]], then=self._actor(kind, own, {**g, "then": later}, group, j, where), seed=[self.piece["seed"], g["seed"], j])

    @staticmethod
    def stage_of(a, t):
        """-> the thing that is on screen, or that is about to go, and how many times it has changed before."""
        n = 0
        while a.change and t >= a.change["end"]:
            a, n = a.change["then"], n + 1
        return a, n

    def _show(self, scene, a, t, palette):
        a, _ = self.stage_of(a, t)
        change = a.change if a.change and t > a.change["start"] else None
        if not change:
            a = self._at(a, t, palette)
            scene.skin = a.skin
            return a.show(scene, t)
        ends = [(a, change["start"]), (change["then"], change["end"])]
        if "pairs" not in change:                          # only a shortcut: the pairs depend on the piece alone
            drawn = []
            for x, when in ends:
                x, s = self._at(x, when, palette), self.view(when)
                s.patch, s.skin = scene.patch, x.skin
                x.show(s, when)
                drawn.append(s)
            change["pairs"] = morph.pair(drawn[0].parts, drawn[1].parts, *drawn, change["seed"])
        for x, when in ends:
            self._at(x, when, palette)                     # their colours
        if change["pairs"]:
            morph.travel(scene, change["pairs"], change["ease"]((t - change["start"]) / (change["end"] - change["start"])))

    def _at(self, a, t, palette):
        """The actor with its events applied. A changed actor is built anew, so it needs no memory of earlier frames."""
        if not hasattr(a, "now"):
            return a
        now = a.now(t)
        for path, stops in now.items():
            if path[0] == "colors":
                palette[a.skin[path[1]]] = stops
        now = {p: v for p, v in now.items() if p[0] != "colors"}
        if not now:
            return a
        if getattr(a, "posed", (None,))[0] != now:         # only a shortcut: a still pose is not rebuilt for every frame
            a.posed = now, a.pose(now)
        return a.posed[1]

    def _finish_setup(self):
        y, x = np.mgrid[-1:1:self.H * 1j, -1:1:self.W * 1j]
        f = self.look["finish"]
        self.ground = f32(rgb(self.look["ground"]) * (1 - f["vignette"] * np.clip(x * x * .45 + y * y * .55, 0, 1.2))[..., None])
        self.grain = f32(np.random.default_rng(2).normal(0, 1, (self.H + 97, self.W + 89)))
        t = self.type
        self.cell_noise = f32(np.random.default_rng(self.piece["seed"]).random((t.rows, t.cols)))

    # ---------- one frame ----------
    def moment(self, t):
        """Time of the drawing that is on screen at t."""
        return math.floor(t * self.piece["cadence"] + 1e-6) / self.piece["cadence"]

    def view(self, t, kind=Scene):
        """An empty scene seen by the camera at time t. kind: Scene, or one that remembers more (pen.py)."""
        k, c = ease(t / self.seconds) * .5 + .5 * t / self.seconds, self.camera
        go = lambda pair: lerp(pair[0], pair[1], k)
        ctr = c["center"] if not c["center_to"] else [lerp(a, b, k) for a, b in zip(c["center"], c["center_to"])]
        w, h = self.type.sub
        scene = kind(w, h, math.radians(go(c["yaw"])), math.radians(go(c["tilt"])), go(c["zoom"]), (*ctr, 0), names=self.names)
        scene.ink = self.look["mode"] == "ink"
        return scene

    def frame(self, t, stats=None):
        t = self.moment(t)
        scene = self.view(t)
        w = scene.w
        scene.patch = (self.type.cw / 2 / w * 10, self.type.ch / 2 / w * 10)
        palette = dict(self.look["materials"])
        for a in self.actors:
            self._show(scene, a, t, palette)
        b = scene.resolve(self.look["light"])
        density, colour = self._tone(b, palette)

        amount = self._presence(t)
        img, f = self.ground, self.look["finish"]
        if self.behind:
            end = span(t, self.seconds - self.ending["seconds"], self.seconds - .1) if self.ending["mode"] == "undevelop" else 0
            img = self.behind.draw(img, t, b["cover"], amount, 1 - end)
        if f["wash"] > 0 and self.type.edge == "drawn":            # underpainting: smooth, never cell-shaped
            soft = blur(np.concatenate([colour * density[..., None], density[..., None]], -1), 1)
            soft = soft.repeat(2, 0).repeat(2, 1)[:self.H, :self.W] * f["wash"] * amount
            img = img * (1 - soft[..., 3:]) + soft[..., :3]
        ink, paint, typed = self.type.set(density, colour, b["cover"], b["mat"], b["line"], self.names, amount)
        img = img + (paint - img) * np.clip(ink * 1.28, 0, 1)[..., None]
        if f["halation"] > 0:
            h8, w8 = self.H // 8, self.W // 8
            glow = (paint * ink[..., None])[:h8 * 8, :w8 * 8].reshape(h8, 8, w8, 8, 3).mean((1, 3))
            glow = blur(glow, 3).repeat(8, 0).repeat(8, 1)
            img = img + np.pad(glow, ((0, self.H - h8 * 8), (0, self.W - w8 * 8), (0, 0)), mode="edge") * f["halation"] * 2.5
        for cap in self.captions:
            img = self._caption(img, cap, t, amount)
        if self.ending["mode"] == "fade":
            left = span(t, self.seconds - self.ending["seconds"], self.seconds - .1)
            img = img + (self.ground - img) * left
        if f["grain"] > 0:
            n = int(t * 1000)
            dy, dx = n * 31 % 97, n * 17 % 89
            img = img + self.grain[dy:dy + self.H, dx:dx + self.W, None] * f["grain"]
        if stats is not None:
            stats.update(cover=b["cover"], ink=ink, time=t, **typed)
        return (np.clip(img, 0, 1) * 255).astype(np.uint8)

    def _tone(self, b, palette):
        """Light and material tone become ink density and a palette colour."""
        f, look = self.look["finish"], self.look
        lum, tone, cov = np.clip(b["light"], 0, 1.4), b["tone"], b["cover"]
        shown = lum * (.38 + .74 * tone)
        lo, hi = f["levels"]
        value = np.clip((shown - lo) / (hi - lo), 0, 1)
        value = value * value * (3 - 2 * value) * .5 + value * .5         # gentle S-curve
        line = b["line"] if self.type.edge == "type" else np.maximum(b["line"], b["rim"])
        if look["mode"] == "ink":
            density = cov * np.clip(f["floor"] + .95 * (1 - value) ** 1.15 + f["line"] * line, 0, 1)
        else:
            density = cov * np.clip(f["floor"] + value + f["line"] * line, 0, 1)
        x = np.clip(.72 * value + .28 * tone, 0, 1)
        if look["mode"] == "light":
            x = np.maximum(x, line * f["line"])
        colour = np.zeros((*lum.shape, 3), np.float32)
        for i, name in enumerate(self.names):
            m = b["mat"] == i
            if m.any():
                colour[m] = gradient(palette.get(name, palette["default"]), x[m])
        return f32(density), colour

    def _presence(self, t):
        a = span(t, *self.opening["span"]) if self.opening["mode"] == "develop" else 1.0
        if self.ending["mode"] == "undevelop":
            a = min(a, 1 - span(t, self.seconds - self.ending["seconds"], self.seconds - .1))
        return a

    @staticmethod
    def _widths(c):
        """Lines of a caption and their widths in pixels."""
        ft, lines = font(c["font"], c["size"]), c["text"].split("\n")
        return lines, [sum(ft.getlength(ch) + c["track"] * c["size"] for ch in ln) for ln in lines]

    def _caption(self, img, c, t, amount):
        g = np.clip((t - c["enter"][0]) / max(c["enter"][1] - c["enter"][0], .01), 0, 1)
        if g <= 0 or not c["text"]:
            return img
        gone = span(t, *c["leave"]) if c["leave"] else 0
        if gone >= 1:
            return img
        ft = font(c["font"], c["size"])
        lines, widths = self._widths(c)
        im = Image.new("L", (self.W, self.H))
        d = ImageDraw.Draw(im)
        total, seen = max(1, sum(map(len, lines))), 0
        for i, ln in enumerate(lines):
            x = c["at"][0] * self.W - widths[i] * {"left": 0, "center": .5, "right": 1}[c["align"]]
            y = c["at"][1] * self.H + i * c["size"] * c["leading"]
            for ch in ln:                          # letters surface one after another, softly
                a = ease(g * 1.6 - .6 * seen / total)
                d.text((x, y), ch, font=ft, fill=int(255 * a), anchor="ls")
                x += ft.getlength(ch) + c["track"] * c["size"]
                seen += 1
        a = f32(np.asarray(im))[..., None] / 255 * c["opacity"] * (1 - gone) * (amount if t > self.seconds / 2 else 1)
        return img + (rgb(self.look["text"]) - img) * a
