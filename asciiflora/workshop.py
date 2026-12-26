"""Plugin workshop: start a plugin file, and test one before it goes into a piece."""
from __future__ import annotations

import os
import tempfile
import time

import numpy as np
from PIL import Image

from .actors import ACTORS, describe
from .actors.flora import SPECIES
from .glyphs import SETS
from .looks import LOOKS
from .piece import Piece, PieceError, load_plugin
from .scene import MATERIALS

SMALL = '[piece]\nseconds = 8\nwidth = 540\nheight = 720\n[look]\nname = "{look}"\n[opening]\nmode = "none"\n[ending]\nmode = "cut"\n'


def create(path):
    name = os.path.splitext(os.path.basename(path))[0]
    if not path.endswith(".py") or not name.isidentifier():
        raise ValueError("the plugin needs a file name like lantern.py: letters, digits and _ only")
    if os.path.exists(path):
        raise ValueError(f"{path} already exists")
    with open(os.path.join(os.path.dirname(__file__), "templates", "plugin.py.txt"), encoding="utf-8") as f:
        text = f.read().replace("NAME", name)
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    return path


def _buffers(piece, t):
    s = {}
    frame = piece.frame(t, s)
    return frame, s["cover"] > 0


def _try(text, tmp):
    with open(os.path.join(tmp, "piece.toml"), "w", encoding="utf-8") as f:
        f.write(text)
    return Piece(tmp)


def _actor(name, tmp):
    """Draw one actor with its defaults and look for the usual mistakes. -> pictures, problems"""
    body = f'[[actor]]\ntype = "{name}"\nat = [0, 0, 0]\nenter = [0, 3]\nentrance = "grow"\n'
    found = []
    p = _try(SMALL.format(look="nocturne") + body, tmp)
    outside = [0, 0]
    from .scene import Scene
    add = Scene.add

    def watch(self, pos, nrm, material, tone, keep=None):
        if not (np.isfinite(pos).all() and np.isfinite(nrm).all() and np.isfinite(tone).all()):
            found.append("some points, normals or tones are NaN or infinite: check divisions, roots and powers of negative numbers")
        q = np.asarray(pos).reshape(-1, 3)
        outside[0] += int((np.abs(q[:, 0]) > 5).sum() + (np.abs(q[:, 1]) > 6.7).sum())
        outside[1] += len(q)
        add(self, pos, nrm, material, tone, keep)

    Scene.add = watch
    try:
        start = _buffers(p, 0)[1].mean()
        half = _buffers(p, 1.5)[0]
        clock = time.perf_counter()
        full, cover = _buffers(p, 5)
        clock = time.perf_counter() - clock
        again = _buffers(_try(SMALL.format(look="nocturne") + body, tmp), 5)[0]
    finally:
        Scene.add = add
    if cover.sum() < 30:
        found.append("nothing visible at the end of enter: is the shape near self.at, and is progress(t) used the right way round?")
    if start > .002:
        found.append("already visible at the start of enter: return early while self.progress(t) is 0")
    if not np.array_equal(full, again):
        found.append("two runs give different pictures: use self.rng in prepare() for random values, and keep no state between frames")
    if outside[1] and outside[0] > .5 * outside[1]:
        found.append("more than half of the points fall outside the frame: the frame is 10 units wide, multiply the shape by self.size")
    ring = [np.roll(cover, k, ax) for ax in (0, 1) for k in (2, -2)]
    holes = (~cover & np.logical_and.reduce(ring)).sum() / max(cover.sum(), 1)
    if holes > .03:
        found.append(f"the surface has holes ({holes:.0%}): raise the number of points, scaled by self.size * scene.px")
    if clock > 4:
        found.append(f"slow: {clock:.1f} s for one small frame. Use fewer points or numpy instead of loops")
    if ACTORS[name].habit not in ("grow", "appear", "still"):
        found.append(f"habit is {ACTORS[name].habit!r}, it must be grow, appear or still")
    other = _try(SMALL.format(look="herbarium") + body, tmp).frame(5)
    for k, d in describe(ACTORS[name]).items():
        if not d["help"]:
            found.append(f"parameter {k!r} has no description")
    return [half, full, other], sorted(set(found))


def test(path, out=None):
    """-> report text, True if everything is fine. Writes a picture with half grown, full, and full on paper for each actor."""
    path = os.path.abspath(path)
    if not os.path.isfile(path):
        raise ValueError(f"no such plugin: {path}")
    before = {k: dict(v) if isinstance(v, dict) else {n: n for n in v} for k, v in (("actor", ACTORS), ("species", SPECIES), ("look", LOOKS), ("glyph set", SETS), ("material", MATERIALS))}
    load_plugin(path)
    now = dict(zip(before, (ACTORS, SPECIES, LOOKS, SETS, MATERIALS)))
    new = {k: [n for n in now[k] if n not in before[k] or (isinstance(now[k], dict) and now[k][n] is not before[k][n])] for k in now}
    lines = [f"{k}: {', '.join(v)}" for k, v in new.items() if v] or ["registers nothing. Use @actor(\"name\"), add_species, add_look, add_glyph_set or add_material"]
    for k, v in new.items():
        lines += [f"note: {k} {n!r} replaces an existing one of that name" for n in v if n in before[k]]
    good, rows = any(new.values()), []
    with tempfile.TemporaryDirectory() as tmp:
        flower = '[[actor]]\ntype = "flower"\nat = [0, 1.5, 0]\nsize = 2.6\nenter = [0, 3]\n'
        jobs = [("actor " + n, lambda n=n: _actor(n, tmp)) for n in new["actor"]]
        jobs += [("species " + n, lambda n=n: ([_try(SMALL.format(look=k) + flower + f'species = "{n}"\n', tmp).frame(t) for k, t in
                                                (("nocturne", 1.8), ("nocturne", 5), ("herbarium", 5))], [])) for n in new["species"]]
        jobs += [("look " + n, lambda n=n: ([_try(SMALL.format(look=n) + flower, tmp).frame(t) for t in (1.8, 3, 5)], [])) for n in new["look"]]
        jobs += [("glyph set " + n, lambda n=n: ([_try(SMALL.format(look=k) + f'[glyphs]\nset = "{n}"\n' + flower, tmp).frame(5) for k in
                                                  ("nocturne", "herbarium", "graphite")], [])) for n in new["glyph set"]]
        for name, job in jobs:
            try:
                frames, found = job()
                rows.append(np.concatenate(frames, 1))
            except PieceError as e:
                found = [str(e)]
            except Exception as e:                         # a mistake in the plugin: show where, without our own stack
                tb = e.__traceback__
                while tb.tb_next:
                    tb = tb.tb_next
                    if tb.tb_frame.f_code.co_filename == path:
                        line = tb.tb_lineno
                found = [f"{type(e).__name__}: {e}" + (f" (line {line})" if "line" in locals() else "")]
            good &= not found
            lines += [f"{name}: ok" if not found else f"{name}:"] + [f"  - {x}" for x in found]
    if rows:
        out = out or os.path.splitext(path)[0] + ".test.png"
        Image.fromarray(np.concatenate(rows)).save(out)
        lines.append(f"picture (half grown, full, on paper): {out}")
    return "\n".join(lines), bool(good)
