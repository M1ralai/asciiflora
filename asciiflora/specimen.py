"""One flower, many settings: a picture to choose looks and glyph sets from."""
from __future__ import annotations

import os
import tempfile

from PIL import Image, ImageDraw

from .actors.flora import SPECIES
from .fonts import font
from .glyphs import SETS
from .looks import LOOKS
from .piece import Piece

BASE = """
[piece]
seconds = 10
width = 540
height = 720
[look]
name = "{look}"
[glyphs]
set = "{glyphs}"
cell = [{cell}]
edge = "{edge}"
[camera]
center = [0, 0.2]
[opening]
mode = "none"
[[actor]]
type = "flower"
species = "{species}"
at = [0.5, 1.7, 0]
face = [{face}]
size = 3.1
root = [-0.8, -8, 0]
leaves = 2
leaf_size = 3
enter = [0, 1]
"""


def specimen(what, out):
    if what == "edges":
        jobs = [(f"edge = {e}", dict(look="herbarium", glyphs="letters", cell="8, 14", species="tulip", edge=e)) for e in ("drawn", "type")]
    elif what == "looks":
        jobs = [(k, dict(look=k, glyphs="engraving", cell="6, 10")) for k in LOOKS]
    elif what == "species":
        jobs = [(k, dict(look="nocturne", glyphs="engraving", cell="4, 8", species=k)) for k in SPECIES]
    else:
        jobs = [(k, dict(look="nocturne", glyphs=k, cell="8, 12")) for k in SETS]
        jobs.append(("text:...", dict(look="nocturne", glyphs="text:any sentence you like, set again and again . ", cell="8, 12")))
    cols = min(5 if what == "species" else 4, len(jobs))
    im = Image.new("RGB", (540 * cols, 720 * -(-len(jobs) // cols)), "#101214")
    with tempfile.TemporaryDirectory() as tmp:
        for i, (name, opt) in enumerate(jobs):
            path = os.path.join(tmp, "piece.toml")
            with open(path, "w", encoding="utf-8") as f:
                f.write(BASE.format(**{"species": "rose", "edge": "type", "face": "-0.2, 0.93, 0.32" if opt.get("species") == "tulip" else "-0.35, 0.5, 0.8", **opt}))
            piece = Piece(path)
            tile = Image.fromarray(piece.frame(5))
            ImageDraw.Draw(tile).text((24, 684), name, font=font("italic", 26), fill=piece.look["text"])
            im.paste(tile, (540 * (i % cols), 720 * (i // cols)))
    im.save(out)
    return out
