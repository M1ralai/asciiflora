"""piece.toml -> validated Piece -> frames."""
from __future__ import annotations

import difflib
import importlib.util
import math
import os
import tomllib

import numpy as np
from PIL import Image, ImageDraw

from .actors import ACTORS, describe
from .fonts import font
from .glyphs import Typesetter
from .looks import get_look
from .mathx import blur, ease, f32, gradient, lerp, rgb, smooth, span
from .scene import MATERIALS, Scene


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
    "opening": dict(mode=("develop", "develop = characters surface like a print; none"), span=([0.0, 1.6], "[start, end] seconds")),
    "ending": dict(mode=("undevelop", "undevelop, fade or cut"), seconds=(1.4, "length of the ending")),
}
CAPTION = dict(text=("", "the words"), at=([.08, .93], "[x, y] as fractions of the frame"), align=("left", "left, center or right"),
               font=("italic", "serif, italic, sans, mono or a font file"), size=(34, "pixels"), track=(.02, "letter spacing in em"),
               leading=(1.45, "line height"), enter=([3.0, 5.0], "[start, end] seconds"), opacity=(.85, "0..1"))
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


def _section(raw, spec, where):
    _known(raw, spec, where)
    return {k: _typed(raw.get(k, d), d, f"{where}.{k}") for k, (d, _) in spec.items()}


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
        _known(raw, (*SECTIONS, "look", "caption", "actor"), "piece.toml")
        for name, spec in SECTIONS.items():
            setattr(self, name, _section(raw.get(name, {}), spec, name))
        for i, plugin in enumerate(self.piece["plugins"]):
            spec = importlib.util.spec_from_file_location(f"glyphgarden_plugin_{i}", os.path.join(self.folder, plugin))
            spec.loader.exec_module(importlib.util.module_from_spec(spec))
        self.look = self._look(raw.get("look", {}))
        self.captions = [_section(c, CAPTION, f"caption {i + 1}") for i, c in enumerate(raw.get("caption", []))]
        if not raw.get("actor"):
            raise PieceError("the piece has no [[actor]]")
        self.actors = [self._actor(dict(a), i) for i, a in enumerate(raw["actor"])]
        self.W, self.H, self.seconds, self.fps = (self.piece[k] for k in ("width", "height", "seconds", "fps"))
        g = self.glyphs
        _known(g["materials"], MATERIALS, "glyphs.materials")
        try:
            self.type = Typesetter(self.W, self.H, tuple(g["cell"]), {"default": g["set"], **g["materials"]}, g["structure"], g["edge"], g["folds"], g["mix"],
                                   g["variation"], g["font"], self.piece["seed"])
        except ValueError as e:
            raise PieceError(f"glyphs: {e}") from None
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
        _known(raw.get("materials", {}), (*MATERIALS, "default"), "look.materials")
        look["materials"].update(raw.get("materials", {}))
        return look

    def _actor(self, raw, i):
        kind = raw.pop("type", None)
        where = f"actor {i + 1} ({kind})"
        if kind not in ACTORS:
            raise PieceError(f"actor {i + 1}: type {kind!r} is not one of {', '.join(ACTORS)}")
        doc = describe(ACTORS[kind])
        _known(raw, doc, where)
        for k, v in raw.items():
            raw[k] = _typed(v, doc[k]["default"], f"{where}.{k}")
            if doc[k].get("choices") and v not in doc[k]["choices"]:
                raise PieceError(f"{where}.{k}: {v!r} is not one of {', '.join(doc[k]['choices'])}")
        a = ACTORS[kind](**raw)
        a.prepare(self.piece["wind"])
        return a

    def _finish_setup(self):
        y, x = np.mgrid[-1:1:self.H * 1j, -1:1:self.W * 1j]
        f = self.look["finish"]
        self.ground = f32(rgb(self.look["ground"]) * (1 - f["vignette"] * np.clip(x * x * .45 + y * y * .55, 0, 1.2))[..., None])
        self.grain = f32(np.random.default_rng(2).normal(0, 1, (self.H + 97, self.W + 89)))
        t = self.type
        self.cell_noise = f32(np.random.default_rng(self.piece["seed"]).random((t.rows, t.cols)))
        self.names = list(MATERIALS)

    # ---------- one frame ----------
    def frame(self, t, stats=None):
        t = math.floor(t * self.piece["cadence"] + 1e-6) / self.piece["cadence"]
        k, c = ease(t / self.seconds) * .5 + .5 * t / self.seconds, self.camera
        go = lambda pair: lerp(pair[0], pair[1], k)
        ctr = c["center"] if not c["center_to"] else [lerp(a, b, k) for a, b in zip(c["center"], c["center_to"])]
        w, h = self.type.sub
        scene = Scene(w, h, math.radians(go(c["yaw"])), math.radians(go(c["tilt"])), go(c["zoom"]), (*ctr, 0))
        for a in self.actors:
            a.draw(scene, t)
        b = scene.resolve(self.look["light"])
        density, colour = self._tone(b)

        amount = self._presence(t)
        img, f = self.ground, self.look["finish"]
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

    def _tone(self, b):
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
                colour[m] = gradient(look["materials"].get(name, look["materials"]["default"]), x[m])
        return f32(density), colour

    def _presence(self, t):
        a = span(t, *self.opening["span"]) if self.opening["mode"] == "develop" else 1.0
        if self.ending["mode"] == "undevelop":
            a = min(a, 1 - span(t, self.seconds - self.ending["seconds"], self.seconds - .1))
        return a

    def _caption(self, img, c, t, amount):
        g = np.clip((t - c["enter"][0]) / max(c["enter"][1] - c["enter"][0], .01), 0, 1)
        if g <= 0 or not c["text"]:
            return img
        ft = font(c["font"], c["size"])
        lines = c["text"].split("\n")
        widths = [sum(ft.getlength(ch) + c["track"] * c["size"] for ch in ln) for ln in lines]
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
        a = f32(np.asarray(im))[..., None] / 255 * c["opacity"] * (amount if t > self.seconds / 2 else 1)
        return img + (rgb(self.look["text"]) - img) * a
