"""Between the web page and the engine. The page holds a piece as plain data (the same keys as piece.toml); this file cleans it, draws it
and writes it as TOML. It runs in the browser (Pyodide) and in site/build.py.

What arrives here may come from a stranger's link, so `clean` limits everything that could make a drawing endless.
"""
import copy
import glob
import json
import math
import os
import re
import tempfile
from collections import OrderedDict

import numpy as np

from asciiflora import fonts
from asciiflora.actors import ACTORS, describe
from asciiflora.actors.flora import SPECIES
from asciiflora.piece import Piece, load_plugin

PLUGINS = {}                                                           # actor type -> the shared plugin that brings it
SIZES = {(1080, 1920), (1080, 1350), (1080, 1080), (1920, 1080)}
LIMITS = dict(leaves=12, count=400, pairs=40, rings=12, petals=140, stamens=200, seconds=30, size=200, fps=30, zoom=6)


def use_fonts(folder):
    """The same free fonts everywhere, so a shared link looks alike on every computer."""
    names = {"mono": "DejaVuSansMono", "mono-bold": "DejaVuSansMono-Bold", "sans": "DejaVuSansMono", "serif": "InstrumentSerif-Regular",
             "italic": "InstrumentSerif-Italic"}
    for role, name in names.items():
        fonts.ROLES[role] = [(os.path.join(folder, name + ".ttf"), 0)]
    fonts.font.cache_clear()


def start(font_folder, plugin_folder):
    use_fonts(font_folder)
    for path in sorted(glob.glob(os.path.join(plugin_folder, "*.py"))):      # once: every later piece knows them all
        known = set(ACTORS)
        load_plugin(path)
        PLUGINS.update({kind: os.path.basename(path) for kind in ACTORS if kind not in known})


# ---------- a piece from a link ----------
def _walk(v, key="", depth=0):
    if depth > 12:
        raise ValueError("this link is nested too deeply")
    if isinstance(v, dict):
        if len(v) > 60:
            raise ValueError("this link has too many settings")
        return {str(k)[:40]: _walk(x, str(k), depth + 1) for k, x in v.items()}
    if isinstance(v, list):
        return [_walk(x, key, depth + 1) for x in v[:60]]
    if isinstance(v, str):
        return "".join(ch for ch in v[:2000] if ch in "\n\t" or ch.isprintable() and ch not in "\ufe0e\ufe0f")      # those two are invisible: they only tell a phone whether ❤ shall be red
    if isinstance(v, bool) or v is None:
        return bool(v)
    if isinstance(v, (int, float)):
        if not math.isfinite(v):
            raise ValueError(f"{key} is not a number")
        top = LIMITS.get(key, 1e4)
        v = max(-top, min(top, v))
        return int(v) if isinstance(v, float) and v == int(v) and abs(v) < 1e9 else v
    raise ValueError(f"{key} cannot be read")


def _bound(x, kind):
    """Keep the numbers of one thing, and of its events, within what this kind of thing allows. -> every type it uses, for the plugins"""
    kinds, doc = [kind], describe(ACTORS[kind]) if kind in ACTORS else {}
    events = x.get("then", [])
    if not isinstance(events, list) or not all(isinstance(e, dict) for e in events):
        raise ValueError("then must be a list of events")
    if len(events) > 24:
        raise ValueError("24 events for one thing are the most this page draws")
    for box in (x, *events):
        for k, v in box.items():
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                lo, hi = doc.get(k, {}).get("limits") or ((.01, 20) if k == "size" else (0, 60) if k == "count" else (-math.inf, math.inf))
                box[k] = max(lo, min(hi, v))
    for e in events:
        if isinstance(e.get("into"), dict):
            kinds += _bound(e["into"], str(e["into"].get("type")))
            doc = {k: v for k, v in doc.items() if k in describe(ACTORS["petals"])}      # later events may belong to the new thing
    return kinds


def clean(state):
    """A copy that is safe to draw. The engine itself checks names, types and ranges."""
    if not isinstance(state, dict):
        raise ValueError("this link does not contain a piece")
    s = _walk({k: v for k, v in state.items() if k != "gift"})           # the envelope and the note belong to the page: site/src/assets/gift.js
    p = s.setdefault("piece", {})
    if (p.get("width", 1080), p.get("height", 1920)) not in SIZES:
        p.pop("width", None), p.pop("height", None)
    p["seconds"] = max(2, p.get("seconds", 10))
    p["cadence"] = max(5, min(15, int(p.get("cadence", 15))))
    p["fps"] = 30
    actors = s.get("actor", [])
    if not isinstance(actors, list) or not all(isinstance(a, dict) for a in actors):
        raise ValueError("actor must be a list")
    total, kinds = 0, []
    for a in actors:
        n = max(len(a.get("places", [])), len(a.get("each", [])), 1)
        for x in (a, *a.get("each", [])):
            kinds += _bound(x, str(a.get("type")))
        total += n
        if total > 24:
            raise ValueError("24 things in one piece are the most this page draws")
    used = [PLUGINS[t] for t in kinds if t in PLUGINS]
    p.pop("plugins", None)
    if used:
        p["plugins"] = list(dict.fromkeys(used))
    if len(s.get("caption", [])) > 6:
        raise ValueError("6 captions are the most this page draws")
    g = s.get("glyphs", {})
    for box in (g, *s.get("caption", []), s.get("scroll", {})):
        if box.get("font", "mono") not in fonts.ROLES:
            box.pop("font")
    if "cell" in g:
        g["cell"] = [max(4, 2 * round(v / 2)) for v in g["cell"][:2]]
    c = s.get("camera", {})
    if "zoom" in c:
        c["zoom"] = [max(.15, min(6, z)) for z in c["zoom"][:2]]
    text = s.get("scroll", {}).get("text")
    if text is not None and text not in ("engine", "piece") and not re.search(r"\s", text):
        s["scroll"]["text"] = text + " "                              # words, never a file
    return s


def smaller(s, width):
    """The same piece for a smaller picture: characters, captions and scrolling text shrink with it."""
    s = copy.deepcopy(s)
    p = s["piece"]
    w, h = p.get("width", 1080), p.get("height", 1920)
    k = width / min(w, h)
    if k >= 1:
        return s, 1.0
    p["width"], p["height"] = 2 * round(w * k / 2), 2 * round(h * k / 2)
    g = s.setdefault("glyphs", {})
    g["cell"] = [max(4, 2 * round(v * k / 2 + .1)) for v in g.get("cell", [6, 10])]
    for c in s.get("caption", []):
        c["size"] = max(7, round(c.get("size", 34) * k))
    if "scroll" in s:
        s["scroll"]["size"] = max(6, round(s["scroll"].get("size", 19) * k))
        s["scroll"]["speed"] = s["scroll"].get("speed", 45) * k
    return s, k


# ---------- TOML ----------
def _value(v):
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, float):
        return f"{v:.4f}".rstrip("0") + ("0" if f"{v:.4f}".rstrip("0").endswith(".") else "")
    if isinstance(v, int):
        return str(v)
    if isinstance(v, str):
        return json.dumps(v, ensure_ascii=False)
    if isinstance(v, list):
        return "[" + ", ".join(map(_value, v)) + "]"
    return "{ " + ", ".join(f"{_key(k)} = {_value(x)}" for k, x in v.items()) + " }"


def _key(k):
    return k if re.fullmatch(r"[A-Za-z0-9_-]+", k) else json.dumps(k, ensure_ascii=False)


def dumps(table, path=""):
    """TOML text: plain keys, then tables, then lists of tables."""
    plain, tables, lists = [], [], []
    for k, v in table.items():
        name = f"{path}.{_key(k)}" if path else _key(k)
        if isinstance(v, dict):
            if path.endswith("then"):
                plain.append(f"{_key(k)} = {_value(v)}")
            elif v:
                tables.append(f"\n[{name}]\n" + dumps(v, name))
        elif isinstance(v, list) and v and all(isinstance(x, dict) for x in v):
            lists += [f"\n[[{name}]]\n" + dumps(x, name) for x in v]
        elif isinstance(v, list) and not v and k in ("then", "each", "caption", "actor"):
            continue
        else:
            plain.append(f"{_key(k)} = {_value(v)}")
    return "".join(x + "\n" for x in plain) + "".join(tables) + "".join(lists)


def toml(state_json):
    return "# Made with asciiflora. Draw it: python -m asciiflora render <folder with this file>\n" + dumps(clean(json.loads(state_json))).lstrip("\n")


# ---------- drawing ----------
_open = OrderedDict()


def load(state_json, width):
    key = (state_json, width)
    if key not in _open:
        s, k = smaller(clean(json.loads(state_json)), width)
        folder = tempfile.mkdtemp()
        path = os.path.join(folder, "piece.toml")
        with open(path, "w", encoding="utf-8") as f:
            f.write(dumps(s))
        try:
            piece = Piece(path)
        finally:
            os.remove(path)
            os.rmdir(folder)
        piece.source = [(i, j) for i, a in enumerate(s["actor"]) for j in range(max(len(a.get("places", [])), len(a.get("each", [])), 1))]
        _open[key] = piece
        while len(_open) > 3:
            _open.popitem(last=False)
    _open.move_to_end(key)
    return _open[key]


def draw(state_json, t, width):
    """-> RGBA pixels, width, height"""
    f = load(state_json, width).frame(t)
    a = np.empty((*f.shape[:2], 4), np.uint8)
    a[..., :3], a[..., 3] = f, 255
    return a.ravel(), f.shape[1], f.shape[0]


def handles(state_json, t, width):
    """Where things are on the picture (shares of its width and height), and how a step on the picture moves them in the world."""
    p = load(state_json, width)
    t = p.moment(t)
    view, out = p.view(t), []
    for a, (i, j) in zip(p.actors, p.source):
        a, stage = p.stage_of(a, t)
        change, when = a.change, t
        if change and t > change["start"]:                            # on its way to something else: the nearer of the two
            a, stage, when = (change["then"], stage + 1, change["end"]) if 2 * t > change["start"] + change["end"] else (a, stage, change["start"])
        a = p._at(a, when, {})
        points = dict(at=a.at)
        if getattr(a, "tie", None):
            points["tie"] = a.tie
        for name, at in points.items():
            at = np.asarray([*at, 0][:3], np.float32)
            x, y, _ = view.project(at + np.array([[0, 0, 0], [1, 0, 0], [0, 1, 0]], np.float32))
            x, y = x / view.w, y / view.h
            step = np.array([[x[1] - x[0], x[2] - x[0]], [y[1] - y[0], y[2] - y[0]]], float)
            back = np.linalg.inv(step) if abs(np.linalg.det(step)) > 1e-9 else np.zeros((2, 2))
            middle = at
            if name == "at" and a.kind == "flower":                   # an upright blossom sits above the point that holds it
                face = np.asarray(a.gaze(), np.float32)
                lift = .55 * a.size * max(0.0, math.cos(float(np.max(a.shape.get("open") or SPECIES[a.species]["open"]))))
                middle = at + face / max(float(np.linalg.norm(face)), 1e-6) * lift
            cx, cy, _ = view.project(np.asarray([middle], np.float32))
            bones = {}
            if name == "at" and hasattr(a, "joints"):
                for bone, (foot, tip, sign) in a.joints(when).items():
                    bx, by, _ = view.project(np.asarray([foot, tip], np.float32))
                    bones[bone] = [float(bx[0] / view.w), float(by[0] / view.h), float(bx[1] / view.w), float(by[1] / view.h), sign]
            out.append(dict(i=i, j=j, stage=stage, bones=bones, point=name, cx=float(cx[0] / view.w), cy=float(cy[0] / view.h), at=[float(v) for v in at], x=float(x[0]), y=float(y[0]), size=float(a.size), angle=float(a.angle),
                            unit=float(np.hypot(step[0, 0], step[1, 0] * view.h / view.w)), back=back.ravel().tolist()))
    return json.dumps(out)
