"""Flowers and foliage. Every species is the same petal surface with different proportions."""
from __future__ import annotations

import math

import numpy as np

from ..mathx import GOLDEN, TAU, bezier, f32, frame_of, sheet_normals, smooth, tube, unit
from .base import Actor, actor, param, sway

# (inner, outer) pairs run from the heart of the flower to its rim
SPECIES = {
    "rose": dict(n=38, spiral=True, length=(.60, 1.20), width=(.30, .74), open=(.10, 1.50), curl=(.2, 1.35), cup=(.22, .74),
                 shoulder=.62, ruffle=.035, notch=0, drop=.22, core=0),
    "ranunculus": dict(n=84, spiral=True, length=(.42, 1.02), width=(.34, .62), open=(.05, 1.32), curl=(-.35, .25), cup=(.20, .60),
                       shoulder=.66, ruffle=.018, notch=0, drop=.30, core=0),
    "peony": dict(n=64, spiral=True, length=(.62, 1.22), width=(.26, .80), open=(.16, 1.42), curl=(.1, .25), cup=(.30, .95),
                  shoulder=.70, ruffle=.085, notch=.10, drop=.18, core=.10),
    "anemone": dict(n=11, spiral=False, length=(.98, 1.10), width=(.44, .50), open=(1.18, 1.36), curl=(-.25, -.10), cup=(.80, 1.1),
                    shoulder=.62, ruffle=.030, notch=.02, drop=.03, core=.24),
    "cosmos": dict(n=8, spiral=False, length=(1.02, 1.14), width=(.31, .34), open=(1.24, 1.44), curl=(-.10, .05), cup=(.55, .60),
                   shoulder=.78, ruffle=.022, notch=.13, drop=.02, core=.17),
    "poppy": dict(n=6, spiral=False, length=(1.0, 1.12), width=(.84, .98), open=(.98, 1.26), curl=(-.25, .15), cup=(.75, .95),
                  shoulder=.74, ruffle=.090, notch=0, drop=.05, core=.20),
    "tulip": dict(n=6, spiral=False, length=(1.25, 1.32), width=(.52, .56), open=(.42, .56), curl=(-.55, -.35), cup=(.46, .52),
                  shoulder=.45, ruffle=.012, notch=0, drop=.02, core=.10),
}


@actor("flower")
class Flower(Actor):
    species: str = param("rose", "petal arrangement", tuple(SPECIES))
    face: list = param([0, .45, .9], "direction the flower looks; z towards the viewer. Avoid looking straight at the camera")
    open: float = param(1.0, "how far it opens, 0 bud .. 1 full")
    material: str = param("petal", "petal or petal_alt (the look's accent)", ("petal", "petal_alt"))
    root: list = param([], "[x, y, z] where the stem starts; empty = no stem (use for close-ups)")
    bend: float = param(.6, "sideways curve of the stem")
    leaves: int = param(2, "leaves on the stem")
    leaf_size: float = param(1.6, "leaf length")
    leaf_shape: str = param("ovate", "leaf outline", ("ovate", "lance", "cut"))

    def prepare(self, wind):
        super().prepare(wind)
        self.sp = sp = SPECIES[self.species]
        n = sp["n"]
        self.L = f32((np.arange(n) + .5) / n)[:, None, None]
        self.jit = f32(self.rng.uniform(-1, 1, (5, n, 1, 1)))
        k = np.arange(n)
        self.phi = f32(k * GOLDEN if sp["spiral"] else k * TAU / n + (k % 2) * .06)[:, None, None]
        if not sp["spiral"]:
            self.L = f32((k % 2))[:, None, None] * .9 + .05        # alternate inner / outer whorl
        self.path = None
        if self.root:
            c, a, s = f32(self.at), unit(self.face), self.size
            end, r = c - a * s * max(sp["drop"] * .7 - .02, -.04), f32(self.root)
            mid = r + (end - r) * .45 + f32([self.bend, 0, 0])
            self.path = bezier([r, mid, end - a * s * .9 - f32([0, s * .35, 0]), end], 700)

    def petals(self, bloom, res, t):
        sp, L, j = self.sp, self.L, self.jit
        pick = lambda key: sp[key][0] + (sp[key][1] - sp[key][0]) * L
        S = np.linspace(.015, 1, res, dtype=np.float32)[None, :, None]
        V = np.linspace(-1, 1, res, dtype=np.float32)[None, None]
        phi = self.phi + j[0] * .10
        length = pick("length") * (1 + .07 * j[1])
        wide = pick("open") if not sp["spiral"] else sp["open"][0] + (sp["open"][1] - sp["open"][0]) * L ** 1.15
        shut = np.minimum(wide, .05 + .16 * L)
        th = shut + (wide - shut) * bloom + .07 * j[2] * bloom + .018 * np.sin(.9 * t + 2 * phi) * self.wind
        ang = th * (1.32 - .58 * S) + pick("curl") * bloom * S ** 4
        ds = length / res
        out = np.cumsum(np.sin(ang), 1) * ds + (.03 + .10 * L if sp["spiral"] else .05)
        up = np.cumsum(np.cos(ang), 1) * ds - sp["drop"] * L
        sh = sp["shoulder"]
        half = pick("width") * np.sin(np.pi / 2 * np.clip(S / sh, 0, 1)) ** .85 \
            * np.sqrt(np.clip(1 - np.clip((S - sh) / (1.01 - sh), 0, 1) ** 2.4, 0, 1))
        d = V * half
        rc = pick("cup") * (.6 + .4 * bloom)
        bow = np.clip(d / rc, -1.9, 1.9)
        side, inward = rc * np.sin(bow), rc * (1 - np.cos(bow))
        rip = sp["ruffle"] * S ** 3 * (np.sin(4.6 * V + 6 * j[3]) + .5 * np.sin(11 * V + 9 * j[4])) * (.4 + L)
        rip = rip - .012 * np.exp(-(V / .07) ** 2) * S * (1 - S)         # midrib
        cut = sp["notch"] * S ** 6 * (np.exp(-(V / .16) ** 2) + .6 * np.exp(-((np.abs(V) - .5) / .13) ** 2))
        r = out - inward + rip * np.cos(ang) - cut * np.sin(ang)
        z = up - rip * np.sin(ang) - cut * np.cos(ang)
        c, s = np.cos(phi), np.sin(phi)
        p = f32(np.stack([r * c - side * s, r * s + side * c, np.broadcast_to(z, r.shape)], -1))
        # tone: deep at the claw, light at the lip, fine veins running out
        vein = np.abs(np.sin(V * (13 + 4 * L) * (1 - .25 * S) + 1.2 * np.sin(3 * S + 5 * j[3])))
        tone = .16 + .62 * smooth(.05, .95, S) + .10 * j[4] + .16 * smooth(.86, 1, S) - .20 * (1 - vein) ** 3 * (1 - .4 * S)
        return p, np.clip(tone, 0, 1)

    def draw(self, scene, t):
        s = self.size
        if self.path is not None:
            self._stem(scene, t)
        born = self.progress(t, .30 if self.path is not None else 0, .55)
        if born <= .01:
            return
        bloom = self.progress(t, .42 if self.path is not None else .05, 1.0) * self.open
        res = int(np.clip(s * scene.px * (1.05 if self.sp["n"] < 20 else .85), 22, 190))
        p, tone = self.petals(bloom, res, t)
        m = frame_of(self.face, self.seed * .7 + .04 * math.sin(t * .4))
        w = (p * s * (.25 + .75 * born)) @ m + f32(self.at)
        w = sway(w, t, self.wind)
        scene.add(w, sheet_normals(w), self.material, tone)
        if self.sp["core"] and bloom > .2:
            self._core(scene, m, bloom, t)

    def _core(self, scene, m, bloom, t):
        s, R = self.size, self.sp["core"]
        n = 260
        k = np.arange(n) + .5
        a, r = k * GOLDEN, np.sqrt(k / n)
        disc = np.stack([R * .55 * r * np.cos(a), R * .55 * r * np.sin(a), .06 + .10 * (1 - r ** 2)], 1)
        ball = unit(self.rng_static("ball", (90, 3)))
        rad = R * .045
        p = f32(disc[:, None] + ball[None] * rad) * s @ m + f32(self.at)
        scene.add(sway(p, t, self.wind), ball @ m, "core", .25 + .5 * (1 - r)[:, None])
        # stamens: filaments with anthers
        q = 70
        a = np.arange(q) * GOLDEN
        rr = R * (.75 + .55 * self.rng_static("st", (q,)))
        u = np.linspace(0, 1, max(8, int(rr.max() * s * scene.px * 1.3)))[None, :, None]
        tip = np.stack([rr * np.cos(a), rr * np.sin(a), .10 + .14 * self.rng_static("sz", (q,))], 1)
        fil = f32(tip[:, None] * u * [1, 1, 1] + np.array([0, 0, .10]) * np.sin(np.pi * u / 2) * (1 - u) * 2)
        w = sway(fil * s @ m + f32(self.at), t, self.wind)
        scene.add(w, scene.view, "core", .55)
        w = f32(tip[:, None] + ball[None, :60] * rad * 1.25) * s @ m + f32(self.at)
        scene.add(sway(w, t, self.wind), ball[:60] @ m, "core", 1.0)

    def rng_static(self, key, shape):
        cache = self.__dict__.setdefault("_cache", {})
        if key not in cache:
            r = np.random.default_rng([self.seed, len(cache)])
            cache[key] = f32(r.normal(size=shape) if key == "ball" else r.random(shape))
        return cache[key]

    def _stem(self, scene, t):
        n = int(len(self.path) * self.progress(t, 0, .45))
        if n < 6:
            return
        r = self.size * np.linspace(.040, .024, len(self.path))[:n]
        r[-min(n, 14):] *= np.linspace(1, .4, min(n, 14))
        p, nr = tube(self.path[:n], r, 16)
        scene.add(sway(p, t, self.wind), nr, "stem", .45 + .25 * np.linspace(0, 1, n)[:, None])
        for k in range(self.leaves):
            u = .22 + .50 * (k + .5) / max(self.leaves, 1)
            g = self.progress(t, .10 + .45 * u, .55 + .40 * u)
            if g > .02:
                side = -1 if (k + self.seed) % 2 else 1
                d = unit([side * (.9 + .1 * math.sin(k * 5)), .55 - .25 * math.sin(k * 3 + self.seed), .35 * math.cos(k * 2 + self.seed)])
                leaf(scene, self.path[int(u * (len(self.path) - 1))], d, self.leaf_size * (1.05 - .3 * u), g, t, self.wind, self.leaf_shape)


def leaf(scene, at, direction, size, grow, t, wind, shape="ovate", material="leaf"):
    res = int(np.clip(size * scene.px * 1.1, 24, 220))
    s = np.linspace(0, 1, res, dtype=np.float32)[:, None]
    v = np.linspace(-1, 1, max(16, int(res * .7)), dtype=np.float32)[None]
    bell = np.clip(np.sin(np.pi * s ** .72), 0, 1)
    if shape == "lance":
        half = .12 * bell ** .8
    elif shape == "cut":
        half = .34 * bell ** .8 * (.34 + .66 * np.abs(np.sin(np.pi * 4.5 * s)) ** .7)
    else:
        half = .27 * bell ** .9 * (1 + .05 * np.abs(np.sin(np.pi * 13 * s)))
    x = v * half
    lift = np.clip(s - np.abs(v) * half * .9 * (shape == "cut"), 0, 1)
    z = .55 * np.abs(x) - .42 * s ** 2 + .012 * np.sin(TAU * (7 * s - 1.6 * np.abs(v)))
    p = np.stack([x, np.broadcast_to(lift if shape == "cut" else s, x.shape), z], -1)
    d = unit(direction)
    a = unit(np.cross(d, f32([0, .5, .87])))
    p = f32(at) + f32(p * size * grow) @ f32(np.stack([a, d, np.cross(a, d)]))
    rib = np.exp(-(v * half / .012) ** 2) + .55 * np.exp(-((((s * 7 - np.abs(v) * 1.6) % 1) - .5) / .09) ** 2) * (half > .02)
    scene.add(sway(p, t, wind), sheet_normals(p), material, np.clip(.30 + .25 * s + .38 * rib, 0, 1))


@actor("fern")
class Fern(Actor):
    lean: float = param(1.6, "how far the tip leans sideways (negative = left)")
    pairs: int = param(20, "leaflet pairs along the frond")
    width: float = param(.34, "leaflet length relative to frond length")

    def draw(self, scene, t):
        """at = base of the frond, size = frond length."""
        g = self.progress(t)
        if g < .02:
            return
        n, H = 500, self.size
        base = f32(self.at)
        u = np.linspace(0, 1, n, dtype=np.float32)
        curl = (1 - g) * 3.6                                             # a fiddlehead that uncoils
        a = np.pi / 2 - np.sign(self.lean) * (abs(self.lean) / H * 1.5 * u + curl * u ** 2.2 * 1.6)
        step = H / n * (.25 + .75 * g)
        path = f32(np.stack([np.cumsum(np.cos(a)), np.cumsum(np.sin(a)), np.cumsum(.22 * np.sin(u * 2.2))], 1) * step) + base
        p, nr = tube(path, H * np.linspace(.0075, .002, n), 8)
        scene.add(sway(p, t, self.wind), nr, "stem", .6)
        tan = unit(np.gradient(path, axis=0))
        res = int(np.clip(H * self.width * scene.px * 1.25, 20, 170))
        s = np.linspace(0, 1, res, dtype=np.float32)[:, None]
        v = np.linspace(-1, 1, 24, dtype=np.float32)[None]
        for k in range(self.pairs):
            q = (k + .9) / (self.pairs + .6)
            c = path[int(q * (n - 1))]
            tg = tan[int(q * (n - 1))]
            size = H * self.width * (math.sin(math.pi * min(1, .16 + .84 * q) ** .82) ** .85 if q < .99 else 0) * float(smooth(q * .75, q * .75 + .25, g))
            if size < .03:
                continue
            for sgn in (-1, 1):
                out = unit(np.cross(f32([0, 0, 1]), tg) * sgn + tg * (.35 + .4 * q) + f32([0, 0, .12 * sgn]))
                lobes = 9
                saw = np.abs(np.sin(np.pi * lobes * s)) ** .6
                half = .125 * (1 - s) ** .55 * (.30 + .70 * saw) * (1 - np.exp(-s / .02))
                along = s * (1 - .10 * s) + np.abs(v) * half * .55
                a_ = unit(np.cross(out, f32([0, 0, 1])))
                pts = c + size * (out * along[..., None] + a_ * (v * half)[..., None] + f32([0, 0, 1]) * (.10 * np.abs(v) * half * 4 - .12 * s ** 2)[..., None])
                rib = np.exp(-(v * half / .010) ** 2)
                scene.add(sway(f32(pts), t, self.wind), sheet_normals(pts), "leaf", np.clip(.35 + .25 * s + .4 * rib, 0, 1))


@actor("petals")
class Petals(Actor):
    count: int = param(5, "loose petals. Few is better")
    spread: list = param([3, 2], "[x, y] scatter around at")
    fall: float = param(.55, "fall speed in units per second")
    material: str = param("petal", "petal or petal_alt", ("petal", "petal_alt"))

    def draw(self, scene, t):
        """size = petal length; one lets go at a time during enter."""
        res = int(np.clip(self.size * scene.px * 1.6, 16, 90))
        s, v = np.meshgrid(np.linspace(0, 1, res), np.linspace(-1, 1, res), indexing="ij")
        half = .42 * np.sin(np.pi / 2 * np.clip(s / .68, 0, 1)) ** .8 * np.sqrt(np.clip(1 - np.clip((s - .68) / .33, 0, 1) ** 2.4, 0, 1))
        x = v * half
        p = np.stack([x, s - .5, .7 * x ** 2 + .22 * (s - .4) ** 2], -1)
        for k in range(self.count):
            r = np.random.default_rng([self.seed, k])
            a = t - (self.enter[0] + (self.enter[1] - self.enter[0]) * k / max(self.count, 1))
            if a <= 0:
                continue
            g = float(smooth(0, 1.2, a))
            sw = a * r.uniform(.8, 1.2) + r.random() * TAU
            m = frame_of([math.sin(sw * .9), .55 + .5 * math.cos(sw * .7), .7], sw * .35)
            at = f32(self.at) + f32([r.uniform(-1, 1) * self.spread[0] + .5 * math.sin(sw), r.uniform(-1, 1) * self.spread[1] - self.fall * a * g,
                                     r.uniform(-.5, 1)])
            q = f32(p * self.size * r.uniform(.75, 1.1) * g) @ m + at
            scene.add(q, sheet_normals(q), self.material, np.clip(.25 + .6 * s, 0, 1))
