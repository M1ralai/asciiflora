"""The sky: moon, sun and stars. Use it with plugins = ["sky.py"]."""
from asciiflora.extend import *


def disc(n):
    """Points of a ball's front half, seen from the front. -> (k, 3)"""
    y, x = np.mgrid[-1:1:n * 1j, -1:1:n * 1j]
    x, y = x.ravel(), y.ravel()
    k = x * x + y * y < 1
    x, y = x[k], y[k]
    return f32(np.stack([x, y, np.sqrt(1 - x * x - y * y)], -1))


@actor("moon")
class Moon(Solid):
    habit = "appear"
    paints = ("petal",)
    phase: float = param(1.0, "0 = new, 0.25 = crescent, 0.5 = half, 1 = full. [[actor.then]] can let it wax", limits=(0, 1))
    waning: bool = param(False, "true = the light is on the left side")
    craters: float = param(1.0, "depth of craters and seas", limits=(0, 2))
    earthshine: float = param(.0, "how much of the dark side shows", limits=(0, 1))

    def prepare(self, wind):
        super().prepare(wind)
        rng = np.random.default_rng([7, self.seed])
        self.spots = unit(rng.normal(size=(80, 3)))
        self.radii = f32(.035 / np.maximum(rng.random(80), .12) ** .85)
        self.seas = unit(f32([[-.45, .45, .75], [.25, .5, .8], [.5, .15, .8], [-.6, -.05, .75], [.05, .15, 1], [-.2, -.5, .8], [.62, .42, .6]]))
        self.wide = f32([.42, .26, .24, .38, .2, .22, .15])

    def draw(self, scene, t):
        p = disc(int(self.size * scene.px * 2.6))
        ball = p @ self.turn(t).T                                          # the ground turns under a light that stays
        tone, slope = np.full(len(p), .86, np.float32), np.zeros_like(p)
        for c, r in zip(self.seas, self.wide):
            d = np.linalg.norm(ball - c, axis=1) + .05 * np.sin(ball @ f32([9, 13, 7])) + .03 * np.sin(ball @ f32([-21, 17, 11]))
            tone -= .38 * self.craters * (1 - smooth(r * .7, r * 1.15, d)) * (tone > .6)
        for c, r in zip(self.spots, self.radii):
            v = ball - c
            d = np.linalg.norm(v, axis=1) / r
            near = f32(d < 1.6)                                            # all points take part, so that a graphics card can do it
            tone += self.craters * (.22 * np.exp(-((d - 1) / .22) ** 2) - .16 * (d < .85)) * near
            slope += self.craters * .8 * (v / r) * ((d < 1) * d)[:, None]
        tone += .05 * np.sin(ball @ f32([31, 5, 17])) * np.sin(ball @ f32([-7, 29, 13]))
        a = np.pi * (1 - self.phase)                                       # where the sun stands: 0 behind us, 180 behind the moon
        lit = p @ f32([(-1 if self.waning else 1) * math.sin(a), 0, math.cos(a)])
        lit = smooth(-.03, .16, lit)
        keep = (lit > .02) | (self.earthshine > 0)
        lit = self.earthshine * .35 + (1 - self.earthshine * .35) * lit
        level = np.clip(tone, 0, 1) * lit
        scene.add(p * self.size + point(self.at), unit(shine(level) + slope + .15 * p * f32([1, 1, 0])), "petal", level, keep)


@actor("sun")
class Sun(Solid):
    paints = ("core", "petal_alt")
    rays: int = param(16, "rays around it, 0 = a plain disc", limits=(0, 40))
    ray_length: float = param(.75, "length of the rays, measured in radii", limits=(0, 2))
    wavy: float = param(1.0, "every second ray is a flame: 0 = straight", limits=(0, 2))
    turning: float = param(.25, "the wreath of rays turns: rounds in ten seconds", limits=(-5, 5))
    face: float = param(1.0, "the old engraved face: 0 = none", limits=(0, 1))

    def gaze(self):
        return None

    def draw(self, scene, t):
        n = int(self.size * scene.px * 2.4)
        p = disc(n)
        x, y = p[:, 0], p[:, 1]
        tone, k = np.full(len(p), .85, np.float32), self.face
        slope = f32(np.stack([x * .3, y * .3, 0 * x], -1))
        if k:
            line = lambda d, w: np.exp(-(d / w) ** 2)
            for s in (-1, 1):
                u = x * s
                eye = ((u - .33) / .17) ** 2 + ((y - .14) / .085) ** 2
                tone -= k * .75 * line(eye - 1, .32) + k * .8 * (((u - .33) / .06) ** 2 + ((y - .14) / .06) ** 2 < 1)
                tone -= k * .6 * line(y - (.34 + .10 * np.sin(np.clip((u - .1) / .48, 0, 1) * np.pi)), .028) * (u > .12) * (u < .58)
                cheek = ((u - .52) / .17) ** 2 + ((y + .22) / .14) ** 2
                slope += k * (.9 * np.exp(-cheek)[:, None] * np.stack([s * (u - .52) / .17, (y + .22) / .14, 0 * x], -1))
                tone -= k * .55 * line(u - (.075 + .05 * smooth(.2, -.2, y)), .022) * (y < .26) * (y > -.2)
            tone -= k * .75 * line(y - (-.44 + .9 * x * x), .026) * (abs(x) < .3)
            tone -= k * .45 * line(y - (-.55 + 1.1 * x * x), .03) * (abs(x) < .17)
            tone -= k * .5 * line(y + .235 + .3 * x * x, .024) * (abs(x) < .1)
        tone -= .55 * np.exp(-((np.hypot(x, y) - .93) / .022) ** 2)
        self.put(scene, t, p * f32([1, 1, .35]), unit(shine(tone) + slope), "core", np.clip(tone, .05, 1))
        if not self.rays:
            return
        v, u = np.meshgrid(np.linspace(-1, 1, max(n // 6, 8)), np.linspace(0, 1, n // 2), indexing="ij")
        for i in range(self.rays):
            flame = i % 2 and self.wavy
            long = self.ray_length * (.82 if flame else 1)
            half = 1.05 * np.pi / self.rays * (1 - u) ** (.8 if flame else 1)
            bend = self.wavy * .07 * np.sin(u * 9 + 2.2 * math.sin(t * 1.3 + i)) * u if flame else 0
            q = np.stack([v * half + bend, 1.04 + u * long, 0 * u - .02], -1)
            r = turn_about([0, 0, 1], -TAU * (i / self.rays + self.turning * t / 10))
            normal = shine(.95 - .55 * v * (1 if i % 2 else .8) - .2 * u)
            self.put(scene, t, q @ r, normal, "petal_alt" if flame else "core", .85 - .5 * np.abs(v) ** 3 - .2 * u)


@actor("stars")
class Stars(Actor):
    habit = "appear"
    grows = False
    paints = ("mote",)
    count: int = param(40, "how many", limits=(1, 160))
    spread: list = param([5, 8.5], "[x, y] scatter around at")
    twinkle: float = param(1.0, "how much they flicker", limits=(0, 2))
    points: int = param(4, "points of the larger ones", limits=(3, 8))

    def draw(self, scene, t):
        """size = reach of the largest star."""
        rng = np.random.default_rng([3, self.seed])
        c = (rng.random((self.count, 2)) * 2 - 1) * f32(self.spread)
        big, ph, pace = rng.random(self.count) ** 3, rng.random(self.count) * TAU, rng.uniform(.5, 1.6, self.count)
        for k in range(self.count):
            r = self.size * (.18 + .82 * big[k]) * (1 - .35 * self.twinkle * (.5 + .5 * math.sin(t * pace[k] + ph[k])))
            m = max(int(r * scene.px * 3), 4)
            y, x = np.mgrid[-1:1:m * 1j, -1:1:m * 1j]
            a, d = np.arctan2(x, y), np.hypot(x, y)
            edge = .16 + .84 * np.abs(np.cos(a * self.points / 2)) ** 14
            keep = d < edge
            p = f32(np.stack([x * r + c[k, 0], y * r + c[k, 1], 0 * x], -1)) + point(self.at)
            scene.add(p, *scene.glow(1 - .5 * d, "mote"), keep)


add_collection("sky", {
    "full moon": dict(type="moon", at=[0, 3, -1], size=2.6), "crescent": dict(type="moon", at=[0, 3, -1], size=2.3, phase=.4, angle=-20),
    "sun": dict(type="sun", at=[0, 3, -1], size=1.7), "plain sun": dict(type="sun", at=[0, 3, -1], size=1.9, face=0, rays=0),
    "stars": dict(type="stars", at=[0, 0, -3], size=.5),
}, "Sky", "moon, sun and stars")
