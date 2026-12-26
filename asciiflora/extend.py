"""Everything a plugin needs, in one import:  from asciiflora.extend import *

Register things at the top level of the plugin file: @actor, add_species, add_look, add_glyph_set, add_material.
See docs/EXTENDING.md.
"""
import math

import numpy as np

from .actors.base import Actor, Solid, actor, add_collection, param, point, sway
from .actors.flora import add_species, leaf
from .fonts import font
from .glyphs import SETS
from .looks import add_look
from .mathx import (GOLDEN, LAMP, TAU, bezier, ease, ellipsoid, f32, frame_of, lerp, revolve, sheet_normals, shine, smooth, span, spline, tube, turn_about,
                    unit)
from .scene import add_material


def add_glyph_set(name, characters):
    """Register set = "name". Order does not matter, the engine measures each character."""
    SETS[name] = characters


def stencil(text, role="serif", height=64):
    """Words as a mask: a (rows, columns) array 0..1, rows from top to bottom. role: a font role or a font file."""
    from PIL import Image, ImageDraw
    ft = font(role, height)
    x0, y0, x1, y1 = ft.getbbox(text or " ")
    im = Image.new("L", (max(int(x1 - x0), 1), max(int(y1 - y0), 1)))
    ImageDraw.Draw(im).text((-x0, -y0), text, 255, ft)
    return f32(im) / 255


__all__ = ["Actor", "Solid", "actor", "add_collection", "stencil", "param", "point", "sway", "leaf", "add_species", "add_look", "add_glyph_set", "add_material", "GOLDEN", "LAMP", "TAU",
           "bezier", "ease", "ellipsoid", "f32", "frame_of", "lerp", "revolve", "sheet_normals", "shine", "smooth", "span", "spline", "tube", "turn_about", "unit", "math", "np"]
