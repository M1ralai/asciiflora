"""Looks: complete art direction (ground, inks, light, finish). Pieces pick one and may override values.

mode 'light' = luminous characters on a dark ground (bright parts are dense)
mode 'ink'   = printed characters on paper (dark parts are dense)
Each material has 2-3 colour stops, dark to light. Keep palettes to one family plus one accent.
"""
from __future__ import annotations

import copy

LIGHT = dict(key=[-.55, .62, .56], ambient=.24, diffuse=.92, through=.30, shadow=.70, occlusion=1.0, softness=.10)
# levels: light values mapped to the lightest and darkest tone. wash: faint continuous tone under the type (0 = type only)
FINISH = dict(levels=[.10, .86], line=.35, floor=.05, wash=.20, halation=.08, grain=.012, vignette=.16)


def _look(mode, ground, text, materials, note, light=None, finish=None):
    return dict(mode=mode, ground=ground, text=text, materials=materials, note=note,
                light={**LIGHT, **(light or {})}, finish={**FINISH, **(finish or {})})


LOOKS = {
    "cyanotype": _look("light", "#11304f", "#dfe9ee", {
        "default": ["#4f7c9f", "#b9d3e0", "#f3f7f5"], "stem": ["#6f9ab8", "#d5e4ea"], "leaf": ["#4f7c9f", "#c6dbe5"]},
        "Sun-print botanical plate: one blue, paper white. Quiet, scientific, tender.",
        dict(ambient=.26, diffuse=.86, shadow=.55), dict(line=.5, halation=.03, grain=.014, vignette=.10)),
    "herbarium": _look("ink", "#efe8da", "#3a2f2a", {
        "default": ["#3a2f2a", "#6b5a4c"], "petal": ["#5a1524", "#93333f", "#c2706b"], "petal_alt": ["#7a4b2a", "#c08a4e"],
        "core": ["#3a2f2a", "#8a6a2f"], "stem": ["#3d4a35", "#66734f"], "leaf": ["#35422f", "#75825b"]},
        "Pressed flower on ivory paper, madder and sage inks. Literary, daylight.",
        dict(ambient=.28, diffuse=.95, shadow=.62), dict(line=.70, floor=.14, wash=.26, levels=[.10, .98], halation=0, grain=.009, vignette=.05)),
    "oxblood": _look("light", "#140607", "#d9c3b4", {
        "default": ["#5a1a1c", "#c98d7c"], "petal": ["#4a0d14", "#a8393d", "#eab8a0"], "petal_alt": ["#6b3b2a", "#d9a47a", "#f3e2cb"],
        "core": ["#6b3a1f", "#dcae72"], "stem": ["#3a2a22", "#7d6a52"], "leaf": ["#2c2620", "#6f654e"], "mote": ["#8a5a48", "#d9b59b"]},
        "Dutch still life by one candle: oxblood, clay, bone. Intimate and heavy.",
        dict(ambient=.19, diffuse=1.05, shadow=.78, key=[-.70, .55, .45]), dict(line=.12, floor=.02)),
    "nocturne": _look("light", "#0b1016", "#b9c3c9", {
        "default": ["#26333f", "#8fa3af", "#dfe6e6"], "petal": ["#31404e", "#9fb1ba", "#eef0ea"], "petal_alt": ["#6a5234", "#d8b27a"],
        "core": ["#7a5c33", "#e2bd80"], "wing": ["#223040", "#8da3b0", "#eceee6"], "body": ["#3a3c3e", "#a79f8f"],
        "stem": ["#26343a", "#6d8285"], "leaf": ["#1d2b31", "#5f777a"], "mote": ["#7a6a4e", "#e2c793"]},
        "Moonlit slate with a single candle accent. Still, a little lonely.",
        dict(ambient=.27, diffuse=.95, shadow=.62), dict(line=.25, levels=[.09, .80])),
    "risograph": _look("ink", "#f2ede4", "#1f2a44", {
        "default": ["#1f2a44", "#3b4f80"], "petal": ["#c8402f", "#e86f51", "#f2a488"], "petal_alt": ["#1f2a44", "#5b74ab"],
        "core": ["#1f2a44"], "stem": ["#1f2a44", "#3b4f80"], "leaf": ["#1f2a44", "#4a639a"], "wing": ["#1f2a44", "#c8402f", "#f2a488"],
        "body": ["#1f2a44"]},
        "Two-colour print, vermilion and navy on warm stock. Graphic, modern, cheerful.",
        dict(ambient=.24, diffuse=.95, shadow=.75), dict(line=.7, floor=.14, levels=[.10, .98], halation=0, grain=.012, vignette=0)),
    "celadon": _look("light", "#0f1713", "#cbd3c4", {
        "default": ["#2f4438", "#93a88f", "#e6e8d8"], "petal": ["#4d5a4a", "#c4c9b0", "#f4f0e0"], "petal_alt": ["#6e4a42", "#cf9d8c"],
        "core": ["#6b5a2c", "#cfb469"], "stem": ["#2c4234", "#7b957a"], "leaf": ["#203529", "#6c8a6c"], "wing": ["#33463b", "#a9b99f", "#f0eede"]},
        "Glasshouse at dusk: white flowers, grey-green. Fresh and calm.", dict(ambient=.18, diffuse=.95)),
    "graphite": _look("ink", "#e6e4df", "#2b2b2c", {"default": ["#1f1f21", "#6a6a6c"], "petal_alt": ["#8a2f24", "#c46a55"], "core": ["#8a2f24"]},
        "Pencil study with at most one red note. Austere; relies on form.",
        dict(ambient=.22, diffuse=.95, shadow=.8), dict(line=.8, floor=.10, levels=[.10, .98], halation=0, grain=.012, vignette=.04)),
}


def add_look(name, based_on="nocturne", note="", materials=None, light=None, finish=None, **top):
    """Register look = "name", starting from an existing one. top: mode, ground, text."""
    look = get_look(based_on)
    for given, allowed, what in ((top, ("mode", "ground", "text"), "look"), (light or {}, look["light"], "light"), (finish or {}, look["finish"], "finish")):
        for k in given:
            if k not in allowed:
                raise ValueError(f"look {name!r}: unknown {what} key {k!r}. Allowed: {', '.join(allowed)}")
    look.update(top, note=note or look["note"])
    look["materials"].update(materials or {})
    look["light"].update(light or {})
    look["finish"].update(finish or {})
    LOOKS[name] = look


def get_look(name):
    if name not in LOOKS:
        raise ValueError(f"unknown look {name!r}: use one of {', '.join(LOOKS)}")
    return copy.deepcopy(LOOKS[name])
