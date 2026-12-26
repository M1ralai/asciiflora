"""Everything a plugin needs, in one import:  from glyphgarden.extend import *

Register things at the top level of the plugin file: @actor, add_species, add_look, add_glyph_set, add_material.
See docs/EXTENDING.md.
"""
import math

import numpy as np

from .actors.base import Actor, actor, param, point, sway
from .actors.flora import add_species, leaf
from .glyphs import SETS
from .looks import add_look
from .mathx import (GOLDEN, TAU, bezier, ease, ellipsoid, f32, frame_of, lerp, revolve, sheet_normals, smooth, span, spline, tube, turn_about, unit)
from .scene import add_material


def add_glyph_set(name, characters):
    """Register set = "name". Order does not matter, the engine measures each character."""
    SETS[name] = characters


__all__ = ["Actor", "actor", "param", "point", "sway", "leaf", "add_species", "add_look", "add_glyph_set", "add_material", "GOLDEN", "TAU",
           "bezier", "ease", "ellipsoid", "f32", "frame_of", "lerp", "revolve", "sheet_normals", "smooth", "span", "spline", "tube", "turn_about", "unit", "math", "np"]
