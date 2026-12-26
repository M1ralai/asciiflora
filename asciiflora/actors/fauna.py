"""Butterflies, moths and motes."""
from __future__ import annotations

import math

import numpy as np

from ..mathx import TAU, ease, f32, sheet_normals, shine, smooth, spline, tube, unit
from ..scene import add_material
from .base import Actor, actor, add_collection, param

add_material("wing_alt", like="wing")

# Wing outlines, forewing and hindwing: from the root along the front edge to the tip and back. x points away from the body, y to the head.
FORE = [(.04, .12), (.30, .44), (.66, .70), (.96, .78), (1.02, .66), (.94, .50), (.92, .30), (.84, .08), (.60, -.02), (.05, -.02)]
HIND = [(.05, .02), (.42, .04), (.74, -.04), (.84, -.24), (.80, -.46), (.66, -.64), (.44, -.72), (.22, -.56), (.04, -.14)]
OUTLINES = {
    "butterfly": ([(.04, .10), (.22, .46), (.55, .84), (.92, 1.02), (1.05, .94), (.98, .66), (.86, .36), (.70, .10), (.40, .02), (.05, -.02)],
                  [(.05, .02), (.40, .06), (.72, -.02), (.84, -.24), (.78, -.50), (.60, -.72), (.42, -.92), (.32, -.84), (.22, -.56), (.04, -.12)]),
    "monarch": ([(.04, .12), (.30, .42), (.68, .68), (1.04, .78), (1.14, .70), (1.06, .46), (.92, .22), (.76, .04), (.42, .0), (.05, -.02)],
                [(.05, .02), (.42, .04), (.70, -.06), (.80, -.28), (.72, -.54), (.52, -.72), (.32, -.74), (.16, -.56), (.04, -.14)]),
    "swallowtail": ([(.04, .12), (.34, .46), (.74, .74), (1.08, .84), (1.16, .74), (1.02, .46), (.84, .20), (.70, .02), (.38, -.02), (.05, -.02)],
                    [(.05, .02), (.40, .0), (.64, -.10), (.74, -.32), (.70, -.52), (.62, -.68), (.46, -.76), (.30, -.72), (.17, -.52), (.04, -.14)]),
    "blue morpho": ([(.04, .12), (.30, .52), (.62, .84), (.94, 1.0), (1.10, .92), (1.04, .66), (.96, .40), (.86, .14), (.50, .0), (.05, -.02)],
                    [(.05, .02), (.46, .04), (.80, -.04), (.92, -.28), (.86, -.56), (.64, -.78), (.42, -.84), (.22, -.62), (.04, -.14)]),
    "peacock": (FORE, HIND),
    "admiral": (FORE, HIND),
    "birdwing": ([(.04, .12), (.32, .46), (.72, .80), (1.10, 1.0), (1.22, .92), (1.08, .62), (.84, .28), (.62, .04), (.34, -.02), (.05, -.02)],
                 [(.05, .02), (.36, .04), (.62, -.06), (.72, -.28), (.68, -.52), (.52, -.72), (.32, -.76), (.16, -.56), (.04, -.14)]),
    "cabbage white": ([(.04, .12), (.28, .46), (.60, .74), (.88, .82), (.98, .72), (.94, .48), (.86, .26), (.74, .06), (.42, .0), (.05, -.02)], HIND),
    "glasswing": ([(.04, .12), (.34, .36), (.72, .58), (1.06, .66), (1.14, .54), (1.02, .30), (.82, .10), (.60, -.02), (.32, -.04), (.05, -.02)],
                  [(.05, .02), (.40, .02), (.68, -.10), (.74, -.30), (.62, -.50), (.42, -.60), (.24, -.54), (.12, -.36), (.04, -.12)]),
    "owl butterfly": ([(.04, .12), (.28, .50), (.60, .80), (.92, .92), (1.04, .82), (1.02, .56), (.98, .30), (.86, .08), (.50, .0), (.05, -.02)],
                      [(.05, .02), (.48, .04), (.84, -.06), (.94, -.32), (.86, -.60), (.64, -.82), (.40, -.86), (.20, -.62), (.04, -.14)]),
    "moth": ([(.04, .12), (.28, .36), (.64, .56), (1.02, .62), (1.14, .54), (1.06, .30), (.94, .06), (.74, -.10), (.40, -.10), (.05, -.04)],
             [(.05, .0), (.40, -.04), (.70, -.14), (.78, -.34), (.72, -.54), (.56, -.70), (.38, -.74), (.24, -.66), (.12, -.42), (.03, -.12)]),
    "luna moth": ([(.04, .16), (.30, .42), (.66, .52), (.98, .42), (1.10, .24), (1.0, .06), (.80, -.12), (.54, -.24), (.28, -.26), (.05, -.06)],
                  [(.05, .0), (.36, -.08), (.54, -.24), (.56, -.46), (.47, -.66), (.36, -.80), (.24, -.80), (.13, -.50), (.04, -.14)]),
    "atlas moth": ([(.04, .14), (.34, .48), (.72, .70), (1.06, .70), (1.27, .52), (1.25, .34), (1.08, .30), (.92, .14), (.78, -.06), (.48, -.16), (.05, -.06)],
                   [(.05, .0), (.42, -.10), (.72, -.24), (.80, -.50), (.64, -.78), (.40, -.82), (.23, -.60), (.04, -.16)]),
    "death's-head moth": ([(.04, .14), (.34, .36), (.74, .50), (1.10, .52), (1.20, .42), (1.0, .18), (.74, -.02), (.46, -.12), (.05, -.06)],
                          [(.05, .0), (.36, -.08), (.58, -.18), (.62, -.36), (.46, -.52), (.26, -.48), (.04, -.14)]),
}
MOTHS = ("moth", "luna moth", "atlas moth", "death's-head moth")
# tails of the hindwing: middle line, and half the width at each of its points
TAILS = {"swallowtail": ([(.55, -.66), (.60, -.82), (.65, -.98), (.68, -1.10)], (.07, .035, .045, .02)),
         "luna moth": ([(.32, -.66), (.29, -.92), (.26, -1.18), (.31, -1.42), (.42, -1.58)], (.15, .075, .055, .085, .02))}


class Pattern:
    """Paints one wing: tone 0 dark .. 1 light, `alt` where the second colour goes, `keep` where the wing is not see-through."""

    def __init__(self, w, r, t, x, y, veins):
        self.w, self.r, self.t, self.x, self.y, self.veins = w, r, t, x, y, veins
        self.tone = np.full(np.broadcast_shapes(r.shape, t.shape), .6, np.float32)
        self.alt, self.keep = np.zeros(self.tone.shape, bool), None

    def ink(self, mask, tone, alt=False):
        """Print over what is there."""
        mask = np.broadcast_to(np.clip(mask, 0, 1), self.tone.shape)
        self.tone = self.tone + (tone - self.tone) * mask
        self.alt = np.where(mask > .5, alt, self.alt)

    def lines(self, wide):
        """The veins, `wide` in share of a wing length."""
        v = np.abs((self.t * self.veins + .12 * np.sin(np.pi * self.r) + .5) % 1 - .5) * self.r / self.veins * 1.6
        return smooth(wide, wide * .6, v) * smooth(.05, .2, self.r)

    def dot(self, x, y, rad, flat=1.0):
        return smooth(rad, rad * .75, np.hypot(self.x - x, (self.y - y) / flat))

    def beads(self, r, rad, n, a=0.0, b=1.0):
        """A row of n dots along the edge, r = 1 is the edge itself."""
        u = (self.t * n) % 1 - .5
        return smooth(rad, rad * .6, np.hypot(self.r - r, u / n * 1.9)) * (self.t > a) * (self.t < b)

    def eye(self, x, y, rad, rings):
        for share, tone, alt in rings:
            self.ink(self.dot(x, y, rad * share), tone, alt)


def _monarch(p):
    fore = p.w == 0
    p.tone += .12 * (1 - p.r)
    p.ink(p.lines(.020 if fore else .015), .04)
    p.ink(smooth(.80, .84, p.r) * (p.t < (.80 if fore else .93)), .04)
    if fore:
        p.ink(smooth(.05, .035, p.t), .04)
        p.ink(smooth(.68, .72, p.x) * smooth(.40, .46, p.y), .04)
        for x, y, r in ((.76, .62, .040), (.84, .58, .045), (.92, .60, .035), (.86, .48, .035)):
            p.ink(p.dot(x, y, r), 1, True)
    p.ink(p.beads(.875, .024, 17, .25, .80 if fore else .9), .95, True)
    p.ink(p.beads(.945, .020, 21, .25, .80 if fore else .9), .95, True)


def _swallowtail(p):
    p.tone[:] = .92
    if p.w == 0:
        p.ink(p.lines(.020), .05)
        p.ink(smooth(.30, .24, p.r), .1)                                                  # dark root, bars at the front edge, dark border
        for x, y in ((.40, .42), (.56, .54), (.72, .64)):
            p.ink(smooth(.055, .04, np.abs((p.x - x) * .8 + (p.y - y) * .45)) * smooth(.24, .17, p.t), .05)
        p.ink(smooth(.76, .79, p.r) * (p.t > .28) * (p.t < .84), .05)
        p.ink(p.beads(.90, .034, 13, .33, .84), .95)
    else:
        p.ink(p.lines(.013), .05)
        p.ink(smooth(.62, .66, p.r) * (p.t > .14) * (p.t < .90), .05)
        p.ink(smooth(.05, .03, np.abs(p.r - .745)) * (p.t > .2) * (p.t < .80), .45, True)      # blue dust
        p.ink(p.beads(.90, .036, 11, .15, .84), .95)
        p.ink(p.dot(.25, -.58, .075), 1, True)


def _morpho(p):
    p.tone = p.tone + .02 + .26 * smooth(.15, .7, p.r) + .10 * np.sin(p.t * 70 + 3 * p.r) * p.r
    p.ink(p.lines(.006) * .6, .2)
    if p.w == 0:
        p.ink(smooth(.90, .94, p.r) * (p.t < .82), .03)
        p.ink(smooth(.04, .025, p.t), .05)
        p.ink(smooth(.80, .86, p.x) * smooth(.74, .82, p.y), .03)
        for x, y, r in ((.90, .87, .03), (.98, .78, .025), (.96, .62, .02), (.92, .48, .018)):
            p.ink(p.dot(x, y, r), 1, True)
    else:
        p.ink(smooth(.92, .95, p.r) * (p.t < .9), .03)
        p.ink(smooth(.86, .92, p.t), .12)


def _peacock(p):
    p.tone[:] = .62 + .08 * np.sin(p.t * 90) * p.r
    p.ink(smooth(.91, .95, p.r) * (p.t < .92), .25)
    if p.w == 0:
        for x, y, r in ((.36, .42, .075), (.60, .58, .085)):
            p.ink(p.dot(x, y, r, .8), .04)
        p.eye(.83, .60, .175, ((1, .05, False), (.84, 1, True), (.62, .7, False), (.42, .45, True)))
        for x, y in ((.84, .34), (.80, .20)):
            p.ink(p.dot(x, y, .025), 1, True)
    else:
        p.ink(smooth(.42, .2, p.r), .2)
        p.eye(.61, -.33, .20, ((1, .95, True), (.78, .04, False), (.50, .5, True), (.2, 1, True)))


def _admiral(p):
    p.tone[:] = .20 + .06 * np.sin(p.t * 80) * p.r
    if p.w == 0:
        band = np.abs((p.x - .62) * .70 + (p.y - .27) * .72 + .10 * np.sin((p.x - .62) * 6))
        p.ink(smooth(.075, .055, band) * (p.x > .30) * (p.r < .95), .55, True)
        for x, y, r in ((.66, .60, .055), (.80, .66, .035), (.87, .60, .035), (.88, .52, .025), (.86, .44, .02)):
            p.ink(p.dot(x, y, r), 1, True)
    else:
        p.ink(smooth(.77, .80, p.r) * smooth(.975, .955, p.r) * (p.t > .34) * (p.t < .84), .55, True)
        p.ink(p.beads(.86, .024, 15, .36, .82), .04)
    p.ink(p.beads(.985, .02, 19, .4, .8), .9, True)


def _birdwing(p):
    if p.w == 0:
        p.tone[:] = .06
        p.ink(p.lines(.006), .30)
        p.ink(smooth(.07, .10, p.t) * smooth(.27, .23, p.t) * smooth(.12, .3, p.r) * smooth(.95, .91, p.r), .78)
        p.ink(smooth(.62, .66, p.t) * smooth(.87, .83, p.t) * smooth(.45, .6, p.r) * smooth(.93, .89, p.r), .70)
    else:
        p.tone[:] = .72 + .1 * p.r
        p.ink(p.lines(.009), .15)
        p.ink(smooth(.90, .93, p.r) * (p.t < .92), .05)
        p.ink(p.beads(.70, .042, 8, .2, .86), .04)
        p.ink(p.beads(.55, .028, 8, .3, .8), .8, True)


def _white(p):
    p.tone[:] = .86 + .08 * p.r
    p.ink(p.lines(.006) * .5, .5)
    p.ink(smooth(.25, .1, p.r) * .7, .3)
    if p.w == 0:
        p.ink(smooth(.60, .66, p.x * .72 + p.y * .5 - .34), .05)
        for y in (.36, .13):
            p.ink(p.dot(.62, y, .07), .05)
    else:
        p.ink(p.dot(.50, -.0, .06), .1)


def _glass(p):
    line = p.lines(.011)
    edge = np.maximum(smooth(.88, .90, p.r), np.maximum(smooth(.045, .03, p.t), smooth(.955, .97, p.t)))
    p.tone[:] = .55
    p.ink(line, .45)
    p.ink(edge, .62)
    p.keep = np.broadcast_to((line > .4) | (edge > .4), p.tone.shape)
    if p.w == 0:
        band = smooth(.075, .055, np.abs(p.x - .80 + (p.y - .4) * .35)) * (p.y > .16)
        p.ink(smooth(.70, .73, p.x + (p.y - .4) * .35) * smooth(.42, .47, p.y), .6)
        p.ink(band * (p.r < .9), 1, True)
        p.keep = p.keep | (band > .5) | ((p.x + (p.y - .4) * .35 > .72) & (p.y > .45))
    p.keep = p.keep | ((np.sin(p.t * 130 + p.r * 9) * np.sin(p.r * 46) > .965) & (p.r > .3))              # a glint here and there


def _owl(p):
    wave = np.sin(p.r * 62 + 2.2 * np.sin(p.t * 21))
    p.tone = p.tone * 0 + .46 + .15 * wave * smooth(.2, .5, p.r)
    p.ink(p.lines(.010), .15)
    if p.w == 0:
        p.ink(smooth(.05, .03, np.abs(p.r - .78 - .03 * np.sin(p.t * 40))), .85)
        p.ink(smooth(.90, .93, p.r) * (p.t < .85), .12)
        p.eye(.80, .66, .07, ((1, .9, True), (.7, .05, False), (.3, 1, True)))
    else:
        p.ink(smooth(.88, .92, p.r) * (p.t < .9), .15)
        p.eye(.56, -.36, .235, ((1, .06, False), (.88, .75, True), (.68, .04, False)))
        p.ink(p.dot(.51, -.29, .055), 1, True)


def _luna(p):
    p.tone[:] = .70 + .14 * p.r + .05 * np.sin(p.t * 110) * p.r
    p.ink(p.lines(.005) * .5, .45)
    if p.w == 0:
        p.ink(smooth(.93, .95, p.r) * (p.t < .42) + smooth(.045, .03, p.t), .35, True)
        p.eye(.55, .24, .075, ((1, .25, True), (.72, 1, True), (.3, .1, False)))
        p.ink(smooth(.96, .975, p.r) * (p.t >= .42), .98)
    else:
        p.eye(.32, -.34, .07, ((1, .25, True), (.72, 1, True), (.3, .1, False)))
        p.ink(smooth(.96, .975, p.r) * (p.t < .55), .98)


def _atlas(p):
    fuzz = .05 * np.sin(150 * p.t + 9 * np.sin(20 * p.r))
    p.tone = p.tone * 0 + .52 + fuzz
    p.ink(smooth(.36, .33, p.r), .30)
    line = p.r - .74 - .018 * np.sin(p.t * 48)
    p.ink(smooth(.045, .03, np.abs(line + .035)), .15)
    p.ink(smooth(.022, .012, np.abs(line)), .95, True)
    p.ink(smooth(.016, .01, np.abs(p.r - .36)), .9, True)
    p.ink(smooth(.05, .08, line), .68)
    p.ink(smooth(.018, .010, np.abs(p.r - .92 - .012 * np.sin(p.t * 70))), .12)
    cx, cy = (.58, .27) if p.w == 0 else (.42, -.35)
    a = np.arctan2(p.y - cy, p.x - cx) - (.45 if p.w == 0 else -.7)
    tri = np.hypot(p.x - cx, p.y - cy) * np.cos((a + np.pi / 3) % (TAU / 3) - np.pi / 3)                     # a clear window with three sides
    p.ink(smooth(.085, .075, tri), .08)
    p.ink(smooth(.058, .048, tri), 1, True)
    if p.w == 0:
        p.ink(p.dot(1.13, .50, .05), .06)
        p.ink(smooth(.03, .018, np.abs(np.hypot(p.x - 1.10, p.y - .47) - .10)) * (p.y > .45), .95, True)


def _skull_moth(p):
    if p.w == 0:
        p.tone = p.tone * 0 + .30 + .12 * np.sin(p.r * 40 + 3 * np.sin(p.t * 26)) + .07 * np.sin(170 * p.t) * p.r
        p.ink(smooth(.022, .012, np.abs(p.r - .42 - .03 * np.sin(p.t * 40))), .75, True)
        p.ink(smooth(.022, .012, np.abs(p.r - .80 - .02 * np.sin(p.t * 55))), .65, True)
        p.ink(p.dot(.52, .22, .03), 1, True)
    else:
        p.tone[:], p.alt[:] = .72, True
        p.ink(p.lines(.010), .1)
        for r, wide in ((.62, .055), (.86, .075)):
            p.ink(smooth(wide, wide * .7, np.abs(p.r - r)) * (p.t < .92), .06)


def _emperor(p):
    r, t, w = p.r, p.t, p.w
    wave = lambda c, k: np.exp(-((r - c - .022 * np.sin(k * np.pi * t)) / .022) ** 2)
    eye_t, eye_r = (.44, .60) if w == 0 else (.50, .58)
    e = np.hypot((r - eye_r) * 1.0, (t - eye_t) * (.95 if w == 0 else .85))
    eye = smooth(.115, .10, e) - 1.5 * smooth(.085, .072, e) + 1.3 * smooth(.040, .028, e)
    fuzz = .10 * np.sin(150 * t + 9 * np.sin(20 * r)) * np.sin(60 * r)
    p.tone = .46 + .22 * r - .34 * wave(.78, 9) - .30 * wave(.36, 5) + .22 * wave(.84, 9) + .7 * eye + fuzz - .12 * p.vein + .25 * smooth(.955, .985, r)


def _plain(p):
    r, t = p.r, p.t
    rim = smooth(.955, .985, r)
    band = smooth(.72, .80, r) * (1 - rim)
    spot = np.exp(-((r - .86) / .035) ** 2) * np.abs(np.sin(np.pi * p.veins * t)) ** 7
    bar = np.exp(-((r - .52) / .02) ** 2) * (np.abs(t - .5) < .33)
    p.tone = .42 + .42 * r - .62 * p.vein - .55 * band + 1.1 * spot - .35 * bar + .35 * rim + .05 * np.sin(120 * t) * np.sin(50 * r)


PATTERNS = {"butterfly": _plain, "monarch": _monarch, "swallowtail": _swallowtail, "blue morpho": _morpho, "peacock": _peacock, "admiral": _admiral, "birdwing": _birdwing,
            "cabbage white": _white, "glasswing": _glass, "owl butterfly": _owl, "moth": _emperor, "luna moth": _luna, "atlas moth": _atlas, "death's-head moth": _skull_moth}


@actor("butterfly")
class Butterfly(Actor):
    paints = ("wing", "wing_alt", "body")
    kind_of: str = param("butterfly", "wing outline and pattern", tuple(OUTLINES))
    head: list = param([.1, 1, .05], "direction of the head")
    up: list = param([.15, .1, 1], "direction of the back; z towards the viewer shows the open wings")
    flap: float = param(0.0, "how much it beats its wings: 0 sits, .3 flutters now and then, 1 flies on the spot. [[actor.then]] starts and stops it", limits=(0, 1))
    beat: float = param(3.1, "wingbeats per second, also while it flies in or away. A small one 4, a large one 1.5", limits=(.2, 6), steady=True)
    stroke: float = param(97.0, "how far the wings swing in one beat, degrees", limits=(10, 160))
    glide: float = param(0.0, "share of the time it sails on still wings between two bursts of beats", limits=(0, .9))
    bob: float = param(.05, "how much the body rises and sinks with every beat, share of its size", limits=(0, .4))
    roam: float = param(0.0, "flutters about around its place, units. It beats its wings by itself", limits=(0, 5))
    rest: float = param(.35, "resting fold: 0 flat, 1.4 closed", limits=(0, 1.5))
    breathe: float = param(.25, "how far the wings open and close at rest", limits=(0, 1.3))
    tempo: float = param(.22, "breaths per second", limits=(.02, 1.5), steady=True)
    come_from: list = param([], "[x, y, z] to fly in from during enter; empty = fade in place by unfolding")
    leave: list = param([], "[start, end, x, y, z] to fly away")

    def prepare(self, wind):
        super().prepare(wind)
        self.mesh = None

    def _build(self, res):
        """-> for each wing a list of patches: points, tone, second colour, what to keep"""
        r = np.linspace(.02, 1, res, dtype=np.float32)[:, None]
        t = np.linspace(0, 1, int(res * 1.35), dtype=np.float32)[None]
        out = []
        for w, (outline, veins) in enumerate(zip(OUTLINES[self.kind_of], (7, 6))):
            root = f32(outline[0]) * .6
            o = spline(outline, t.size) - root
            o = o * (1 - (.018 + .03 * w) * np.abs(np.sin(np.pi * veins * t[0])) * np.sin(np.pi * t[0]))[:, None]
            q = root + r[..., None] * o[None]
            v = np.abs((t * veins + .12 * np.sin(np.pi * r) + .5) % 1 - .5)
            vein = np.exp(-(v * r / .030) ** 2) * smooth(.05, .3, r)
            z = .10 * np.sin(np.pi * r * .8) * (1 - .4 * t) - .02 * vein + .02 * np.sin(np.pi * veins * t) * r
            p = Pattern(w, r, t, q[..., 0], q[..., 1], veins)
            p.vein = vein
            PATTERNS[self.kind_of](p)
            patches = [(f32(np.stack([q[..., 0], q[..., 1], z], -1)), np.clip(p.tone, 0, 1), p.alt, p.keep)]
            if w and self.kind_of in TAILS:
                line, wide = TAILS[self.kind_of]
                c = spline(line, res)
                s = np.linspace(-1, 1, max(res // 5, 6), dtype=np.float32)[None]
                k = np.interp(np.linspace(0, 1, res), np.linspace(0, 1, len(wide)), wide)[:, None]
                along = np.linspace(0, 1, res, dtype=np.float32)[:, None]
                tone = np.where(np.abs(s) > .7, .95, .78) if self.kind_of == "luna moth" else np.full_like(s, .06)
                patches.append((f32(np.stack([c[:, :1] + s * k, c[:, 1:] + 0 * s, .03 - .10 * along + 0 * s], -1)), np.broadcast_to(f32(tone), (res, s.size)), np.zeros((res, s.size), bool), None))
            out.append(patches)
        self.mesh = out

    def _beating(self, t):
        """-> phase of the wingbeat, and how much of it there is (less than 1 while it sails)"""
        n = self.beat * t * self.motion.get("speed", 1.0) + self.seed * .37
        if self.glide <= 0:
            return TAU * n, 1.0
        c = n / 9 % 1                                                                    # nine beats make a round: a burst, then it sails
        return TAU * n, 1 - float(smooth(0, .07, c) * smooth(self.glide + .07, self.glide, c))

    def draw(self, scene, t):
        s, e = self.enter
        a = (t - s) / max(e - s, .01)
        if a <= 0:
            return
        g = ease(a)
        at, away, fly = f32(self.at), 0.0, 0.0
        if self.come_from:
            d = f32(self.come_from) - f32(self.at)
            k = 1 - g
            at = at + d * k + f32([.6 * math.sin(4 * k + self.seed), .8 * math.sin(3 * k) * k, 0])
            fly = float(smooth(.02, .3, k))
        if self.leave:
            away = ease((t - self.leave[0]) / max(self.leave[1] - self.leave[0], .01))
            at = at + (f32(self.leave[2:5]) - f32(self.at)) * away
            fly = max(fly, float(smooth(0, .08, away)))
            if away >= 1:
                return
        speed, turn = self.motion.get("speed", 1.0), 0.0
        if self.roam > 0:                                                                # a crooked path that never repeats exactly
            u = t * speed * .55 + self.seed * 2.3
            way = lambda u: f32([math.sin(u * 1.3) + .45 * math.sin(u * 2.9 + 1), .8 * math.sin(u * 1.7 + 2) + .35 * math.sin(u * 3.7), .5 * math.sin(u * .9)]) / 1.45
            at = at + way(u) * self.roam * g * (1 - away)
            turn = -.55 * float(np.clip((way(u + .1) - way(u))[0] * 8, -1, 1)) * min(self.roam, 1) * g
            fly = max(fly, min(self.roam * 2, 1.0))
        fly = max(fly, min(max(self.flap, 0.0), 1.0) * g)
        calm = self.rest + self.breathe * (.5 - .5 * math.cos(TAU * self.tempo * t * speed + self.seed))
        if not self.come_from:
            calm = calm + (1.5 - calm) * (1 - g)
        phase, burst = self._beating(t)
        amp = math.radians(self.stroke) / 2
        middle = min(.45, 1.45 - amp)                                                    # the wings never pass through each other
        if self.mesh is None:
            self._build(int(np.clip(self.size * scene.px * 1.25, 18, 330)))
        head = unit(self.head)
        up = f32(self.up)
        up = unit(up - head * float(up @ head))
        side = np.cross(head, up)
        if turn:
            head, side = unit(head * math.cos(turn) - side * math.sin(turn)), unit(side * math.cos(turn) + head * math.sin(turn))
        grow = 1.0 if self.come_from else .3 + .7 * float(smooth(0, .35, a))
        size = self.size * grow
        at = at + f32([0, 1, 0]) * (-self.bob * size * math.sin(phase - .6) * fly * burst)
        for w, patches in enumerate(self.mesh):
            for p, tone, alt, keep in patches:
                if scene.ink and self.kind_of not in ("butterfly", "moth"):
                    tone = .04 + .62 * tone                                               # on paper light means less ink: keep pale wings visible
                if fly > .001:                                                           # the tip follows the root: wings are soft
                    late = phase - .35 * w - .75 * p[..., :1] - .25 * np.clip(-p[..., 1:2], 0, 2)
                    fold = calm + (middle + (amp * np.sin(late) * burst - .28 * (1 - burst)) - calm) * fly
                else:
                    fold = f32(calm)
                f = fold * (1.0 if w == 0 else .86)
                c, sn = np.cos(f), np.sin(f)
                for sgn in (-1, 1):
                    q = f32(at + size * (p[..., :1] * (side * sgn * c + up * sn) + p[..., 1:2] * head + p[..., 2:] * (up * c - side * sgn * sn) - .02 * w * up))
                    n = sheet_normals(q)
                    if self.kind_of not in ("butterfly", "moth"):                      # thin wings let the light through: neither side goes dark
                        n = unit(n * np.where(n @ up < 0, -1, 1)[..., None] * .42 + shine(.55 if scene.ink else .86))
                    scene.add(q, n, "wing", tone, ~alt if keep is None else keep & ~alt)
                    if alt.any():
                        scene.add(q, n, "wing_alt", tone, alt if keep is None else keep & alt)
        self._body(scene, at, size, head, side, up)

    def _body(self, scene, at, size, head, side, up):
        """Thorax, abdomen and antennae"""
        kind = self.kind_of
        fat = {"moth": 1.5, "luna moth": 1.6, "atlas moth": 1.5, "death's-head moth": 2.3, "birdwing": 1.25}.get(kind, 1)
        u = np.linspace(-1, 1, 90, dtype=np.float32)
        rad = .055 * np.sqrt(np.clip(1 - ((u - .35) / .52) ** 2, 0, 1)) + .042 * np.sqrt(np.clip(1 - ((u + .42) / .58) ** 2, 0, 1))
        long = 1.25 if kind == "death's-head moth" else 1
        q, n = tube(f32(at + size * (head * (u * .36 * long - .02)[:, None] + up * .03)), np.maximum(rad * fat, .004) * size, 40)
        tone = (.45 + .30 * np.sin(u * 38) * (u < 0))[:, None]
        if kind == "death's-head moth":
            bands = np.broadcast_to(((np.sin(u * 26) > -.1) & (u < -.02))[:, None], q.shape[:2])
            scene.add(q, n, "wing_alt", .75, bands)
            scene.add(q, n, "body", np.where(u < 0, .08, .35)[:, None], ~bands)
            a, b = np.meshgrid(np.linspace(-1, 1, 40, dtype=np.float32), np.linspace(-1, 1, 48, dtype=np.float32), indexing="ij")
            face = np.hypot(a / np.where(b > -.1, .9, .55), b / .95) < 1                   # the skull that gave it its name
            hole = (np.hypot((np.abs(a) - .38) / .24, (b - .10) / .24) < 1) | ((np.abs(a) < .1) & (np.abs(b + .30) < .12))
            q = f32(at + size * (side * a[..., None] * .085 + head * (b[..., None] * .10 + .14) + up * (.19 - .03 * a * a)[..., None]))
            scene.add(q, np.broadcast_to(up, q.shape), "wing_alt", 1, face & ~hole)
            scene.add(q, np.broadcast_to(up, q.shape), "body", .02, face & hole)
        else:
            scene.add(q, n, "body", tone)
        v = np.linspace(0, 1, 160, dtype=np.float32)
        feather = kind in ("luna moth", "atlas moth")
        for sgn in (-1, 1):
            c = spline([(0, .30), (.08, .42), (.17, .50), (.27, .54)] if feather else [(0, .33), (.12, .44), (.26, .50), (.40, .50)] if kind == "death's-head moth"
                       else [(0, .33), (.10, .52), (.22, .68), (.36, .78)], 160)
            q = f32(at + size * (side * sgn * c[:, :1] + head * c[:, 1:] + up * .04))
            if feather:                                                                    # combs, to smell each other from miles away
                s = np.linspace(-1, 1, 15, dtype=np.float32)[None, :, None]
                comb = q[:, None] + s * size * (.055 * np.sin(np.pi * np.clip(v * .9 + .08, 0, 1)))[:, None, None] * (head * .8 - side * sgn * .6)
                scene.add(f32(comb), np.broadcast_to(up, comb.shape), "body", .75, np.broadcast_to((np.arange(160) % 9 < 4)[:, None] | (np.abs(s[..., 0]) < .12), comb.shape[:2]))
                continue
            thick = .006 + .02 * np.sin(np.pi * v) if kind in MOTHS else np.where(v > .93, .016, .006)
            q, n = tube(q, thick * size, 8)
            scene.add(q, n, "body", .7)


@actor("motes")
class Motes(Actor):
    paints = ("mote",)
    count: int = param(14, "floating specks. More than 30 starts to look like a screensaver")
    spread: list = param([4.5, 8], "[x, y] scatter around at")
    drift: float = param(.12, "upward speed")

    def draw(self, scene, t):
        """size = speck radius (try 0.04)."""
        r = np.random.default_rng(self.seed)
        n = self.count
        p = (r.random((n, 2)) * 2 - 1) * f32(self.spread)
        p[:, 1] = (p[:, 1] + t * self.drift * r.uniform(.4, 1.4, n) + self.spread[1]) % (2 * self.spread[1]) - self.spread[1]
        p[:, 0] += .3 * np.sin(t * .3 + r.random(n) * TAU)
        z, glow = r.uniform(-2, 2, n), .5 + .5 * np.sin(t * r.uniform(.3, .8, n) + r.random(n) * TAU)
        ball = unit(np.random.default_rng(0).normal(size=(50, 3)))
        c = f32(np.stack([p[:, 0], p[:, 1], z], 1)) + f32(self.at)
        k = self.progress(t) * glow
        keep = k > .3
        q = c[keep][:, None] + ball[None] * (self.size * k[keep])[:, None, None]
        if len(q):
            scene.add(f32(q), ball, "mote", np.broadcast_to(k[keep][:, None], q.shape[:2]))


WHITE = ["#8a8378", "#f3ecdd"]
_kind = lambda kind, size=3.2, **k: dict(dict(type="butterfly", kind_of=kind, size=size, at=[0, 1, 1.4], head=[.2, .95, .1], rest=.15, breathe=.35, enter=[.5, 2.5]), **k)
add_collection("butterflies", {
    "butterfly": dict(type="butterfly", size=2.0, at=[1, 3, 1.4], head=[.3, .9, .1], rest=.25, come_from=[7, 9, 3], enter=[1.5, 4.5]),
    "monarch": _kind("monarch", beat=2.6, colors=dict(wing=["#2a1a14", "#d2601a", "#ffb04a"], wing_alt=WHITE)),
    "swallowtail": _kind("swallowtail", beat=2.8, colors=dict(wing=["#23211f", "#c9b56a", "#f7eebb"], wing_alt=["#1d2f7a", "#4a72d8", "#e0523a"])),
    "blue morpho": _kind("blue morpho", beat=1.8, stroke=120, colors=dict(wing=["#101a3a", "#1f5fd0", "#8fd4ff"], wing_alt=WHITE)),
    "peacock": _kind("peacock", colors=dict(wing=["#231616", "#a8301f", "#e8694a"], wing_alt=["#26306e", "#6f86e0", "#f4e6b8"])),
    "admiral": _kind("admiral", colors=dict(wing=["#1c1716", "#5a463c", "#9a8270"], wing_alt=["#8a2c10", "#e4581a", "#f0702a", "#fff4e4"])),
    "birdwing": _kind("birdwing", beat=1.7, colors=dict(wing=["#141a14", "#2f9a48", "#a4f07a"], wing_alt=["#a88a1c", "#ffe066"])),
    "cabbage white": _kind("cabbage white", 2.6, beat=3.8, colors=dict(wing=["#34332f", "#b9b8a8", "#fbfaf0"])),
    "glasswing": _kind("glasswing", colors=dict(wing=["#4a2418", "#8e4526", "#c0703f"], wing_alt=WHITE)),
    "owl butterfly": _kind("owl butterfly", beat=1.6, colors=dict(wing=["#231a14", "#8a6442", "#dcb888"], wing_alt=["#8a5a14", "#f0b83c", "#fff2c8"])),
    "moth": dict(type="butterfly", kind_of="moth", size=2.2, at=[-1, 3, 1.4], head=[-.25, .92, .1], rest=.2, breathe=.4, tempo=.16, enter=[1.5, 4.5]),
    "luna moth": _kind("luna moth", 3.3, at=[0, 2, 1.4], beat=1.8, colors=dict(wing=["#2c4a34", "#86c07c", "#e2f7be"], wing_alt=["#6a2c50", "#b0608a", "#f7ecc4"])),
    "atlas moth": _kind("atlas moth", 3.4, beat=1.4, colors=dict(wing=["#2c1410", "#a84a26", "#e6a468"], wing_alt=["#a08a6a", "#fff0d4"])),
    "death's-head moth": _kind("death's-head moth", beat=4.0, colors=dict(wing=["#17130f", "#6a5038", "#b89a74"], wing_alt=["#8a5a10", "#f2b52c", "#fff0b4"], body=["#120f0d", "#5a4634", "#a88c68"])),
    "a butterfly that roams": _kind("monarch", 1.5, roam=2.2, beat=3.0, glide=.25, colors=dict(wing=["#2a1a14", "#d2601a", "#ffb04a"], wing_alt=WHITE)),
    "a cloud of butterflies": dict(type="butterfly", kind_of="blue morpho", size=.9, vary=1.6, roam=.7, beat=3.0, glide=.3, stagger=.25, enter=[.5, 3], come_from=[0, -12, 2],
                                   places=[[-2.8, 5.2, 0], [.4, 6.4, -1], [3.0, 4.4, 1], [-1.4, 2.4, 1.5], [1.9, 1.4, 0], [-3.2, -.6, -1], [.2, -1.6, 1], [3.1, -2.6, -1], [-1.7, -4.2, 0]],
                                   colors=dict(wing=["#101a3a", "#1f5fd0", "#8fd4ff"], wing_alt=WHITE)),
}, "Butterflies", "they sit and breathe, flutter, or fly about")
add_collection("weather", {"floating specks": dict(type="motes", size=.05, count=14, enter=[1, 4])}, "Weather", "skies and backgrounds that move")
