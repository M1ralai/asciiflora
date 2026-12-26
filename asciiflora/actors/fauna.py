"""Butterflies, moths and motes."""
from __future__ import annotations

import math

import numpy as np

from ..mathx import TAU, ease, f32, sheet_normals, smooth, spline, tube, unit
from .base import Actor, actor, add_collection, param

OUTLINES = {
    "butterfly": ([(.04, .10), (.22, .46), (.55, .84), (.92, 1.02), (1.05, .94), (.98, .66), (.86, .36), (.70, .10), (.40, .02), (.05, -.02)],
                  [(.05, .02), (.40, .06), (.72, -.02), (.84, -.24), (.78, -.50), (.60, -.72), (.42, -.92), (.32, -.84), (.22, -.56), (.04, -.12)]),
    "moth": ([(.04, .12), (.28, .36), (.64, .56), (1.02, .62), (1.14, .54), (1.06, .30), (.94, .06), (.74, -.10), (.40, -.10), (.05, -.04)],
             [(.05, .0), (.40, -.04), (.70, -.14), (.78, -.34), (.72, -.54), (.56, -.70), (.38, -.74), (.24, -.66), (.12, -.42), (.03, -.12)]),
}


@actor("butterfly")
class Butterfly(Actor):
    paints = ("wing", "body")
    kind_of: str = param("butterfly", "wing outline and pattern", tuple(OUTLINES))
    head: list = param([.1, 1, .05], "direction of the head")
    up: list = param([.15, .1, 1], "direction of the back; z towards the viewer shows the open wings")
    rest: float = param(.35, "resting fold: 0 flat, 1.4 closed")
    breathe: float = param(.25, "how far the wings open and close at rest")
    tempo: float = param(.22, "breaths per second")
    come_from: list = param([], "[x, y, z] to fly in from during enter; empty = fade in place by unfolding")
    leave: list = param([], "[start, end, x, y, z] to fly away")

    def prepare(self, wind):
        super().prepare(wind)
        self.mesh = None

    def _build(self, res):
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
            rim = smooth(.955, .985, r)
            if self.kind_of == "moth":
                wave = lambda c, k: np.exp(-((r - c - .022 * np.sin(k * np.pi * t)) / .022) ** 2)
                eye_t, eye_r = (.44, .60) if w == 0 else (.50, .58)
                e = np.hypot((r - eye_r) * 1.0, (t - eye_t) * (.95 if w == 0 else .85))
                eye = smooth(.115, .10, e) - 1.5 * smooth(.085, .072, e) + 1.3 * smooth(.040, .028, e)
                fuzz = .10 * np.sin(150 * t + 9 * np.sin(20 * r)) * np.sin(60 * r)
                tone = .46 + .22 * r - .34 * wave(.78, 9) - .30 * wave(.36, 5) + .22 * wave(.84, 9) + .7 * eye + fuzz - .12 * vein + .25 * rim
            else:
                band = smooth(.72, .80, r) * (1 - rim)
                spot = np.exp(-((r - .86) / .035) ** 2) * np.abs(np.sin(np.pi * veins * t)) ** 7
                bar = np.exp(-((r - .52) / .02) ** 2) * (np.abs(t - .5) < .33)
                tone = .42 + .42 * r - .62 * vein - .55 * band + 1.1 * spot - .35 * bar + .35 * rim + .05 * np.sin(120 * t) * np.sin(50 * r)
            out.append((f32(np.stack([q[..., 0], q[..., 1], z], -1)), np.clip(tone, 0, 1)))
        self.mesh = out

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
        calm = self.rest + self.breathe * (.5 - .5 * math.cos(TAU * self.tempo * t + self.seed))
        if not self.come_from:
            calm = calm + (1.5 - calm) * (1 - g)
        flap = .45 + .85 * math.sin(TAU * 3.1 * t + self.seed)
        fold = calm + (flap - calm) * fly
        if self.mesh is None:
            self._build(int(np.clip(self.size * scene.px * 1.25, 18, 330)))
        head = unit(self.head)
        up = f32(self.up)
        up = unit(up - head * float(up @ head))
        side = np.cross(head, up)
        grow = 1.0 if self.come_from else .3 + .7 * float(smooth(0, .35, a))
        for w, (p, tone) in enumerate(self.mesh):
            f = fold * (1.0 if w == 0 else .86)
            for sgn in (-1, 1):
                out = side * sgn * math.cos(f) + up * math.sin(f)
                lift = up * math.cos(f) - side * sgn * math.sin(f)
                q = at + self.size * grow * (p[..., :1] * out + p[..., 1:2] * head + p[..., 2:] * lift - .02 * w * up)
                scene.add(q, sheet_normals(q), "wing", tone)
        # body: thorax and abdomen
        u = np.linspace(-1, 1, 90, dtype=np.float32)
        rad = .055 * np.sqrt(np.clip(1 - ((u - .35) / .52) ** 2, 0, 1)) + .042 * np.sqrt(np.clip(1 - ((u + .42) / .58) ** 2, 0, 1))
        fat = 1.5 if self.kind_of == "moth" else 1
        spine = at + self.size * grow * (head * (u * .36 - .02)[:, None] + up * .03)
        q, n = tube(f32(spine), np.maximum(rad * fat, .004) * self.size * grow, 40)
        scene.add(q, n, "body", (.45 + .30 * np.sin(u * 38) * (u < 0))[:, None])
        for sgn in (-1, 1):
            c = spline([(0, .33), (.10, .52), (.22, .68), (.36, .78)], 160)
            q = at + self.size * grow * (side * sgn * c[:, :1] + head * c[:, 1:] + up * .04)
            thick = np.where(np.linspace(0, 1, 160) > .93, .016, .006) if fat == 1 else .006 + .02 * np.sin(np.pi * np.linspace(0, 1, 160))
            q, n = tube(f32(q), thick * self.size * grow, 8)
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


add_collection("animals", {
    "butterfly": dict(type="butterfly", size=2.0, at=[1, 3, 1.4], head=[.3, .9, .1], rest=.25, come_from=[7, 9, 3], enter=[1.5, 4.5]),
    "moth": dict(type="butterfly", kind_of="moth", size=2.2, at=[-1, 3, 1.4], head=[-.25, .92, .1], rest=.2, breathe=.4, tempo=.16, enter=[1.5, 4.5]),
}, "Animals", "small company")
add_collection("weather", {"floating specks": dict(type="motes", size=.05, count=14, enter=[1, 4])}, "Weather", "skies and backgrounds that move")
