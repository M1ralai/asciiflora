"""Flowers and foliage. Every species is the same petal surface with different proportions, listed in SHAPE."""
from __future__ import annotations

import math

import numpy as np

from ..mathx import GOLDEN, TAU, bezier, f32, frame_of, sheet_normals, smooth, spline, tube, turn_about, unit
from .base import Actor, actor, add_collection, check_keys, param, point, sway

LEAVES = ("ovate", "lance", "cut", "round", "heart")

# Everything that makes a flower look like itself. A pair is (heart, rim): the value changes from the innermost to the outermost petal.
SHAPE = {
    "petals": (8, "number of petals", 1, 140),
    "spiral": (False, "true = petals wind outwards like a rose, false = they stand in rings like a daisy", None, None),
    "rings": (2, "rings of petals, when not spiral", 1, 6),
    "length": ((1.0, 1.1), "petal length", .1, 3),
    "width": ((.4, .4), "half width of a petal", .02, 1.6),
    "open": ((1.2, 1.4), "angle of the open petal: 0 upright, 1.57 flat, more = bent back", 0, 2.8),
    "curl": ((0.0, 0.0), "bend of the tip: positive outwards, negative inwards", -3, 3),
    "cup": ((.6, .6), "hollow across the petal: small = deep spoon, large = flat", .1, 4),
    "shoulder": (.7, "where the petal is widest: 0 base, 1 tip", .1, .95),
    "tip": (0.0, "0 round, 1 pointed", 0, 1),
    "ruffle": (.02, "waves along the rim", 0, .4),
    "notch": (0.0, "cut in the middle of the tip", 0, .6),
    "veins": (1.0, "strength of the vein drawing", 0, 3),
    "sink": (.03, "how deep the heart sits below the rim", -.5, .8),
    "heart": (.18, "radius of the centre disc, 0 = none", 0, 1),
    "stamens": (70, "threads around the centre", 0, 200),
    "stamen_length": (1.0, "length of the threads", .1, 5),
}
SPECIES = {}


def add_species(name, based_on=None, **shape):
    """Register species = "name". Values not given come from based_on, else from SHAPE."""
    if based_on is not None and based_on not in SPECIES:
        raise ValueError(f"species {name!r}: based_on {based_on!r} is not one of {', '.join(SPECIES)}")
    base = SPECIES[based_on] if based_on else {k: v[0] for k, v in SHAPE.items()}
    SPECIES[name] = {**base, **check_keys(shape, SHAPE, f"species {name!r}")}


add_species("rose", petals=38, spiral=True, length=(.60, 1.20), width=(.30, .74), open=(.10, 1.50), curl=(.2, 1.35), cup=(.22, .74),
            shoulder=.62, ruffle=.035, sink=.22, heart=0)
add_species("ranunculus", petals=84, spiral=True, length=(.42, 1.02), width=(.34, .62), open=(.05, 1.32), curl=(-.35, .25), cup=(.20, .60),
            shoulder=.66, ruffle=.018, sink=.30, heart=0)
add_species("peony", petals=64, spiral=True, length=(.62, 1.22), width=(.26, .80), open=(.16, 1.42), curl=(.1, .25), cup=(.30, .95),
            shoulder=.70, ruffle=.085, notch=.10, sink=.18, heart=.10)
add_species("anemone", petals=11, length=(.98, 1.10), width=(.44, .50), open=(1.18, 1.36), curl=(-.25, -.10), cup=(.80, 1.1),
            shoulder=.62, ruffle=.030, notch=.02, sink=.03, heart=.24)
add_species("cosmos", petals=8, length=(1.02, 1.14), width=(.31, .34), open=(1.24, 1.44), curl=(-.10, .05), cup=(.55, .60),
            shoulder=.78, ruffle=.022, notch=.13, sink=.02, heart=.17)
add_species("poppy", petals=6, length=(1.0, 1.12), width=(.84, .98), open=(.98, 1.26), curl=(-.25, .15), cup=(.75, .95),
            shoulder=.74, ruffle=.090, sink=.05, heart=.20)
add_species("tulip", petals=6, length=(1.25, 1.32), width=(.52, .56), open=(.42, .56), curl=(-.55, -.35), cup=(.46, .52),
            shoulder=.45, ruffle=.012, sink=.02, heart=.10)
add_species("daisy", petals=19, length=(.88, .94), width=(.125, .135), open=(1.42, 1.50), curl=(-.05, .10), cup=(.30, .34),
            shoulder=.74, ruffle=.006, sink=.0, heart=.55, stamens=0)
add_species("lily", petals=6, length=(1.35, 1.45), width=(.27, .34), open=(.78, .86), curl=(1.25, 1.45), cup=(.40, .46),
            shoulder=.46, tip=.9, ruffle=.030, sink=.0, heart=.09, stamens=6, stamen_length=4.6)
add_species("sunflower", petals=30, length=(.66, .80), width=(.12, .14), open=(1.34, 1.50), curl=(-.15, .20), cup=(.30, .36),
            shoulder=.42, tip=.85, ruffle=.012, sink=-.02, heart=.95, stamens=0)


@actor("flower")
class Flower(Actor):
    paints = ("petal", "core", "stem", "leaf")
    species: str = param("rose", "the flower to start from; [actor.shape] changes it", SPECIES)
    shape: dict = param({}, "[actor.shape]: change any part of the species", keys=SHAPE)
    face: list = param([0, .45, .9], "direction the flower looks; z towards the viewer. Avoid looking straight at the camera", vary=.22)
    spin: float = param(0.0, "degrees turned around its own axis")
    open: float = param(1.0, "how far it opens, 0 bud .. 1 full", vary=.08)
    shed: float = param(0.0, "number of petals that have fallen, outer ones first. Meant for [[actor.then]]: they drop one after another")
    material: str = param("petal", "petal or petal_alt (the look's accent)", ("petal", "petal_alt"))
    stem: str = param("auto", "auto = a stem rises from below the frame, none = only the flower (close-ups)", ("auto", "none"))
    root: list = param([], "[x, y] or [x, y, z] where the stem starts; empty = found for you, copies of a group lean together")
    tie: list = param([], "[x, y] or [x, y, z] where the stems of a group cross, like a hand-tied bouquet")
    bend: float = param(.6, "sideways curve of the stem", vary=.5)
    stem_width: float = param(1.0, "thickness of the stem")
    leaves: int = param(2, "leaves on the stem")
    leaf_at: list = param([], "exact places of the leaves along the stem, 0 root .. 1 flower; replaces leaves")
    leaf_size: float = param(1.6, "leaf length", vary=.15)
    leaf_shape: str = param("ovate", "leaf outline", LEAVES)
    leaf_width: float = param(1.0, "leaf width, 1 = natural")
    leaf_lift: float = param(.55, "direction of the leaves: 0 sideways, 1.5 upwards, negative = hanging")

    def prepare(self, wind):
        super().prepare(wind)
        self.sp = sp = {**SPECIES[self.species], **self.shape}
        n = sp["petals"]
        self.L = f32((np.arange(n) + .5) / n)[:, None, None]
        self.jit = f32(self.rng.uniform(-1, 1, (5, n, 1, 1)))
        k, rings = np.arange(n), min(sp["rings"], n)
        self.phi = f32(k * GOLDEN if sp["spiral"] else k * TAU / n + (k % rings) * .06)[:, None, None]
        if not sp["spiral"]:
            self.L = f32(k % rings)[:, None, None] / max(rings - 1, 1) * .9 + .05        # inner to outer ring
        self.path = None if self.stem == "none" else self._path()

    own_angle = True                                       # the stem has to find its way to the turned flower

    def gaze(self):
        return unit(self.face) @ self.turned() if self.angle else self.face

    @property
    def head_only(self):
        return self.path is not None

    def held(self):
        if self.path is None:
            return None
        foot = point(self.tie) if self.tie else self.path[0]
        return foot, float(self.path[-1][1] - foot[1])

    def _path(self):
        """Stem from the root to the back of the flower."""
        c, a, s = point(self.at), unit(self.gaze()), self.size
        end = c - a * s * max(self.sp["sink"] * .7 - .02, -.04)
        neck = end - a * s * .9 - f32([0, s * .35, 0])
        middle = np.mean([point(p)[0] for p in self.group] or [c[0]])
        if self.tie:
            knot = point(self.tie)
            r = point(self.root) if self.root else knot + (knot - c) * [.45, .45, .3]
            up = bezier([knot, knot + (knot - r) * .5, neck + f32([self.bend * .3, 0, 0]), end], 520)
            return np.concatenate([(r + (knot - r) * np.linspace(0, 1, 180, endpoint=False)[:, None]).astype(np.float32), up])
        if self.root:
            r = point(self.root)
        else:                                              # below the frame, drawn towards the middle of the group
            r = f32([middle + (c[0] - middle) * .35 - .9 * a[0], min(self.stage.bottom, c[1] - s) - 1, c[2] * .4])
        return bezier([r, r + (end - r) * .45 + f32([self.bend, 0, 0]), neck, end], 700)

    def petals(self, bloom, res, t):
        sp, L, j = self.sp, self.L, self.jit
        pick = lambda key: sp[key][0] + (sp[key][1] - sp[key][0]) * L
        S = np.linspace(.015, 1, res, dtype=np.float32)[None, :, None]
        V = np.linspace(-1, 1, res, dtype=np.float32)[None, None]
        phi = self.phi + j[0] * .10
        length = pick("length") * (1 + .07 * j[1])
        wide = pick("open") if not sp["spiral"] else sp["open"][0] + (sp["open"][1] - sp["open"][0]) * L ** 1.15
        shut = np.minimum(wide, .05 + .16 * L)
        th = shut + (wide - shut) * bloom + .07 * j[2] * bloom + .018 * np.sin(.9 * t * self.wind.speed + 2 * phi) * float(self.wind)
        ang = th * (1.32 - .58 * S) + pick("curl") * bloom * S ** 4
        ds = length / res
        out = np.cumsum(np.sin(ang), 1) * ds + (.03 + .10 * L if sp["spiral"] else .05) + max(sp["heart"] - .25, 0) * .45        # a large centre pushes the petals out
        up = np.cumsum(np.cos(ang), 1) * ds - sp["sink"] * L
        sh = sp["shoulder"]
        half = pick("width") * np.sin(np.pi / 2 * np.clip(S / sh, 0, 1)) ** .85 \
            * self._tip(np.clip((S - sh) / (1.01 - sh), 0, 1))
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
        tone = .16 + .62 * smooth(.05, .95, S) + .10 * j[4] + .16 * smooth(.86, 1, S) - .20 * sp["veins"] * (1 - vein) ** 3 * (1 - .4 * S)
        return p, np.clip(tone, 0, 1)

    def _tip(self, x):
        round_, k = np.sqrt(np.clip(1 - x ** 2.4, 0, 1)), self.sp["tip"]
        return round_ if k == 0 else round_ * (1 - k) + (1 - x) ** 1.1 * k

    def draw(self, scene, t):
        s = self.size
        if self.path is not None:
            self._stem(scene, t)
        born = self.progress(t, .30 if self.path is not None else 0, .55)
        if born <= .01:
            return
        bloom = self.progress(t, .42 if self.path is not None else .05, 1.0) * self.open
        res = int(np.clip(s * scene.px * (1.05 if self.sp["petals"] < 20 else .85), 22, 190))
        p, tone = self.petals(bloom, res, t)
        m = frame_of(self.face, self.seed * .7 + math.radians(self.spin) + .04 * math.sin(t * .4))
        if self.angle:
            m = m @ self.turned()
        w = (p * s * (.25 + .75 * born)) @ m + point(self.at)
        if self.shed > 0:
            w, tone = self._shed(w, np.broadcast_to(tone, w.shape[:-1]), t)
        w = sway(w, t, self.wind)
        if len(w):
            scene.add(w, sheet_normals(w), self.material, tone)
        if self.sp["heart"] and bloom > .2:
            self._core(scene, m, bloom, t)

    def _shed(self, w, tone, t):
        """Petal number r falls while shed goes from r to r + 1."""
        n = len(w)
        order = np.argsort(-self.L.ravel() + .4 * self.rng_static("shed", (n,)))
        w, gone = f32(w).copy(), []
        for r, k in enumerate(order[:math.ceil(self.shed)]):
            s = min(self.shed - r, 1.0)
            if s >= 1:
                gone.append(k)
                continue
            u = self.jit[:, k, 0, 0]
            c = w[k].mean((0, 1))
            q = (w[k] - c) @ turn_about([u[0], .4 + u[1], u[2]], s * (3 + 1.5 * u[3]))
            fall = (c[1] - self.stage.bottom + self.size) * s ** 1.6
            w[k] = q + c + f32([self.size * (.7 * math.sin(5 * s + 3 * u[4]) - .7 * math.sin(3 * u[4])) * s ** .5 + .5 * s, -fall, self.size * .6 * min(3 * s, 1)])
        keep = np.setdiff1d(np.arange(n), gone)
        return w[keep], tone[keep]

    def _core(self, scene, m, bloom, t):
        s, R, at = self.size, self.sp["heart"], point(self.at)
        n = int(np.clip(260 * (R / .24) ** 2, 260, 1500))
        k = np.arange(n) + .5
        a, r = k * GOLDEN, np.sqrt(k / n)
        disc = np.stack([R * .55 * r * np.cos(a), R * .55 * r * np.sin(a), .06 + .10 * (1 - r ** 2) * max(1, R / .3) + max(R - .25, 0) * .12], 1)
        ball = unit(self.rng_static("ball", (90, 3)))
        rad = R * .045 * math.sqrt(260 / n)
        p = f32(disc[:, None] + ball[None] * rad) * s @ m + at
        scene.add(sway(p, t, self.wind), ball @ m, "core", .25 + .5 * (1 - r)[:, None])
        # stamens: filaments with anthers
        q, far = self.sp["stamens"], self.sp["stamen_length"]
        if not q:
            return
        a = np.arange(q) * GOLDEN
        rr = R * (.75 + .55 * self.rng_static("st", (q,))) * (far if far < 1 else far ** .6)
        u = np.linspace(0, 1, max(8, int(rr.max() * far * s * scene.px * 1.3)))[None, :, None]
        tip = np.stack([rr * np.cos(a), rr * np.sin(a), (.10 + .14 * self.rng_static("sz", (q,))) * far], 1)
        fil = f32(tip[:, None] * u * [1, 1, 1] + np.array([0, 0, .10]) * np.sin(np.pi * u / 2) * (1 - u) * 2)
        w = sway(fil * s @ m + at, t, self.wind)
        scene.add(w, scene.view, "core", .55)
        w = f32(tip[:, None] + ball[None, :60] * R * .045 * 1.25) * s @ m + at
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
        r = self.size * self.stem_width * np.linspace(.040, .024, len(self.path))[:n]
        r[-min(n, 14):] *= np.linspace(1, .4, min(n, 14))
        p, nr = tube(self.path[:n], r, 16)
        scene.add(sway(p, t, self.wind), nr, "stem", .45 + .25 * np.linspace(0, 1, n)[:, None])
        spots = self.leaf_at or [.22 + .50 * (k + .5) / max(self.leaves, 1) for k in range(self.leaves)]
        for k, u in enumerate(spots):
            u = min(max(u, 0), 1)
            g = self.progress(t, .10 + .45 * u, .55 + .40 * u)
            if g > .02:
                side = -1 if (k + self.seed) % 2 else 1
                d = unit([side * (.9 + .1 * math.sin(k * 5)), self.leaf_lift - .25 * math.sin(k * 3 + self.seed), .35 * math.cos(k * 2 + self.seed)])
                leaf(scene, self.path[int(u * (len(self.path) - 1))], d, self.leaf_size * (1.05 - .3 * u), g, t, self.wind, self.leaf_shape,
                     width=self.leaf_width)


def leaf(scene, at, direction, size, grow, t, wind, shape="ovate", material="leaf", width=1.0):
    """One leaf from `at` along `direction`. grow 0..1. Free for plugins to use."""
    res = int(np.clip(size * scene.px * 1.1, 24, 220))
    s = np.linspace(0, 1, res, dtype=np.float32)[:, None]
    v = np.linspace(-1, 1, max(16, int(res * .7)), dtype=np.float32)[None]
    bell = np.clip(np.sin(np.pi * s ** .72), 0, 1)
    if shape == "lance":
        half = .12 * bell ** .8
    elif shape == "cut":
        half = .34 * bell ** .8 * (.34 + .66 * np.abs(np.sin(np.pi * 4.5 * s)) ** .7)
    elif shape == "round":
        half = .46 * np.clip(np.sin(np.pi * s ** .85), 0, 1) ** .55
    elif shape == "heart":
        half = .50 * np.clip(np.sin(np.pi * np.clip(s * 1.02 + .02, 0, 1) ** .55), 0, 1) ** .8
    else:
        half = .27 * bell ** .9 * (1 + .05 * np.abs(np.sin(np.pi * 13 * s)))
    half = half * width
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
    paints = ("leaf", "stem")
    lean: float = param(1.6, "how far the tip leans sideways (negative = left)")
    pairs: int = param(20, "leaflet pairs along the frond")
    width: float = param(.34, "leaflet length relative to frond length")

    def held(self):
        return point(self.at), self.size

    def draw(self, scene, t):
        """at = base of the frond, size = frond length."""
        g = self.progress(t)
        if g < .02:
            return
        n, H = 500, self.size
        base = point(self.at)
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
            at = point(self.at) + f32([r.uniform(-1, 1) * self.spread[0] + .5 * math.sin(sw), r.uniform(-1, 1) * self.spread[1] - self.fall * a * g,
                                     r.uniform(-.5, 1)])
            q = f32(p * self.size * r.uniform(.75, 1.1) * g) @ m + at
            scene.add(q, sheet_normals(q), self.material, np.clip(.25 + .6 * s, 0, 1))


@actor("leaf")
class Leaf(Actor):
    paints = ("leaf",)
    toward: list = param([.6, .7, .3], "direction the leaf points", vary=.3)
    leaf_shape: str = param("ovate", "leaf outline", LEAVES)
    width: float = param(1.0, "leaf width, 1 = natural")

    def held(self):
        return point(self.at), self.size

    def draw(self, scene, t):
        """at = base of the leaf, size = its length."""
        g = self.progress(t)
        if g > .02:
            leaf(scene, point(self.at), self.toward, self.size, g, t, self.wind, self.leaf_shape, width=self.width)


@actor("branch")
class Branch(Actor):
    paints = ("leaf", "stem")
    through: list = param([[0, 0], [.6, 3], [0, 6]], "[[x, y], ...] points the branch passes, measured from at. Two or more")
    thickness: float = param(.09, "radius at the base; it thins to a third")
    leaves: int = param(6, "leaves along the branch, alternating sides")
    leaf_size: float = param(1.3, "leaf length", vary=.15)
    leaf_shape: str = param("ovate", "leaf outline", LEAVES)
    leaf_width: float = param(1.0, "leaf width, 1 = natural")

    def prepare(self, wind):
        super().prepare(wind)
        if len(self.through) < 2:
            raise ValueError("through needs two or more points")
        self.path = f32(spline([point(p) for p in self.through], 700)) * (self.size / 2) + point(self.at)

    def held(self):
        return self.path[0], max(float(np.ptp(self.path[:, 1])), .1)

    def draw(self, scene, t):
        """size = scale, 2 = as written."""
        n = int(len(self.path) * self.progress(t, 0, .8))
        if n < 6:
            return
        r = self.thickness * np.linspace(1, .33, len(self.path))[:n]
        p, nr = tube(self.path[:n], r, 16)
        scene.add(sway(p, t, self.wind), nr, "stem", .4 + .25 * np.linspace(0, 1, n)[:, None])
        tan = unit(np.gradient(self.path, axis=0))
        for k in range(self.leaves):
            u = .12 + .86 * (k + .5) / max(self.leaves, 1)
            g = self.progress(t, .8 * u, min(1, .8 * u + .3))
            i = int(u * (len(self.path) - 1))
            if g > .02:
                side = unit(np.cross(tan[i], f32([0, 0, 1]))) * (-1 if (k + self.seed) % 2 else 1)
                leaf(scene, self.path[i], side + tan[i] * .7 + f32([0, 0, .3 * math.cos(k * 2 + self.seed)]), self.leaf_size * (1.1 - .4 * u), g, t,
                     self.wind, self.leaf_shape, width=self.leaf_width)


add_collection("flowers", {
    **{k: dict(type="flower", species=k, size=1.8, face=[-.2, .93, .32] if k == "tulip" else [-.25, .5, .8], enter=[.3, 4]) for k in SPECIES},
    "fern": dict(type="fern", at=[1, -9.2, -.6], size=8, lean=2.6, enter=[0, 4.5]), "leaf": dict(type="leaf", at=[0, -2, 0], size=3.5, enter=[.4, 3]),
    "branch": dict(type="branch", at=[-1.5, -9, 0], size=4, enter=[.2, 4.5]),
    "falling petals": dict(type="petals", at=[0, 4, 1], size=.7, count=6, spread=[3, 2], enter=[2, 8]),
}, "Flowers", "blossoms, leaves and what falls from them")
