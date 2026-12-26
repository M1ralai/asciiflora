"""Weather and night air: snow, rain, fireflies. Use it with plugins = ["weather.py"]. They fill the whole frame, so they work as a background."""
from asciiflora.extend import *

add_material("snow", like="petal")
add_material("rain", like="wing")
add_material("glow", like="mote")


def drops(rng, n, stage, t, speed, slant, deep, margin=1.2):
    """Things that fall for ever and come back at the top. -> positions (n, 3), which round each is in, and the fall as 0..1"""
    tall = stage.top - stage.bottom + 2 * margin
    x, y, z = rng.random((3, n))
    z = deep[0] + (deep[1] - deep[0]) * z
    way = y + speed * t / tall
    rounds, fall = np.floor(way), way % 1
    wide = stage.right - stage.left + 2 * margin
    px = (x + .618 * rounds + slant * fall * tall / wide) % 1                  # it does not come back in the same place
    return f32(np.stack([stage.left - margin + px * wide, stage.top + margin - fall * tall, z], -1)), rounds, fall


@actor("snow")
class Snow(Actor):
    habit = "appear"
    grows = False
    paints = ("snow",)
    count: int = param(130, "small flakes", limits=(0, 400))
    crystals: int = param(9, "large flakes near you, each one different", limits=(0, 40))
    fall: float = param(.75, "units per second", limits=(0, 8))
    slant: float = param(.12, "drift to the side, share of the fall", limits=(-2, 2))
    settled: float = param(0.0, "snow lying at the bottom of the frame, units. [[actor.then]] lets it pile up", limits=(0, 12))
    front: float = param(1.5, "how far in front the nearest ones pass; 0 = all of them behind the subject", limits=(-3, 4))

    def draw(self, scene, t):
        """size = arm of the largest crystal."""
        t = t * self.motion.get("speed", 1.0)
        rng = np.random.default_rng([11, self.seed])
        p, _, _ = drops(rng, self.count, self.stage, t, self.fall * rng.uniform(.6, 1.1, self.count), self.slant, (-3.5, min(self.front, 0)))
        p[:, 0] += .22 * np.sin(t * rng.uniform(.5, 1.2, self.count) + rng.random(self.count) * TAU)
        r = self.size * rng.uniform(.03, .08, self.count)
        ball, _ = ellipsoid([1, 1, .3], 7)
        scene.add((p + point(self.at))[:, None, None] + ball * f32(r)[:, None, None, None], *scene.glow(rng.uniform(.6, .95, self.count)[:, None, None], "snow"))
        pace = self.fall * rng.uniform(1.0, 1.5, self.crystals)
        q, rounds, _ = drops(rng, self.crystals, self.stage, t, pace, self.slant, (min(self.front, 0) - .8, self.front))
        for k in range(self.crystals):
            own = np.random.default_rng([self.seed, k, int(rounds[k]) + 1000])
            s = self.size * own.uniform(.45, 1)
            m = max(int(s * scene.px * 2.6), 10)
            y, x = np.mgrid[-1:1:m * 1j, -1:1:m * 1j]
            d = np.hypot(x, y)
            a = np.abs((np.arctan2(x, y) + np.pi / 6) % (np.pi / 3) - np.pi / 6)
            u, v = d * np.cos(a), d * np.sin(a)                                # along one arm, and away from it
            w = max(.034 + .02 * own.random(), .55 / (s * scene.px))
            keep = (v < w) & (u < .97)
            for at, long in ((own.uniform(.30, .42), own.uniform(.22, .34)), (own.uniform(.55, .70), own.uniform(.14, .26))):
                along = (u - at) * .5 + v * .866
                keep |= (np.abs((u - at) * .866 - v * .5) < w * .8) & (along > 0) & (along < long)
            keep |= (u > .2) & (u < .2 + 1.6 * w) if own.random() < .5 else u < .10
            turn = turn_about([0, 0, 1], own.random() + t * own.uniform(-.5, .5)) @ turn_about(own.normal(size=3), .5 * math.sin(t * own.uniform(.3, .8) + k))
            scene.add(f32(np.stack([x * s, y * s, 0 * x], -1)) @ turn + q[k] + point(self.at), *scene.glow(1 - .25 * d, "snow"), keep & (d < 1))
        if self.settled > 0:
            g = self.stage
            n = int((g.right - g.left) * scene.px * 1.4)
            x, u = np.meshgrid(np.linspace(g.left - .5, g.right + .5, n), np.linspace(0, 1, max(int(self.settled * scene.px * 2), 12)), indexing="ij")
            top = self.settled * (1 + .16 * np.sin(x * .9 + self.seed) + .07 * np.sin(x * 2.3 + 1.7 * self.seed))
            p = f32(np.stack([x, g.bottom - .3 + u * (top + .3), .4 - 1.6 * u ** 2], -1))
            slope = np.gradient(top, axis=0) * n / (g.right - g.left + 1)
            level = np.clip(.42 + .5 * u ** 3 - 1.1 * slope + .07 * np.sin(np.floor(x * 30) * 12.9 + np.floor(u * 60) * 78.2), 0, 1)
            scene.add(p, shine(level), "snow", level)


@actor("rain")
class Rain(Actor):
    habit = "appear"
    grows = False
    paints = ("rain",)
    count: int = param(210, "drops in the air", limits=(0, 500))
    fall: float = param(13.0, "units per second", limits=(1, 40))
    slant: float = param(-.14, "wind: share of the fall, negative = to the left", limits=(-1.5, 1.5))
    splashes: float = param(1.0, "rings where the drops land, 0 = none", limits=(0, 3))
    ground: float = param(.9, "height of the wet ground above the lower edge, units", limits=(0, 9))
    front: float = param(1.0, "how far in front the nearest drops pass; 0 = all of them behind the subject", limits=(-3, 4))

    def draw(self, scene, t):
        """size = length of a drop's streak."""
        t = t * self.motion.get("speed", 1.0)
        rng = np.random.default_rng([13, self.seed])
        n = self.count
        p, _, _ = drops(rng, n, self.stage, t, self.fall * rng.uniform(.8, 1.15, n), self.slant, (-3.5, self.front))
        near = (p[:, 2] + 3.5) / max(self.front + 3.5, .1)
        long = self.size * (.35 + .65 * near)
        m = max(int(self.size * scene.px * 2), 8)
        u = f32(np.linspace(0, 1, m))
        way = f32([-self.slant, 1, 0])
        q = p[:, None] + way * (u[None] * long[:, None])[..., None] + point(self.at)
        ok = q[..., 1] > self.stage.bottom + self.ground * .8
        for dx in ((0, .5 / scene.px) if scene.px > 30 else (0,)):
            scene.add(q + f32([dx, 0, 0]), *scene.glow(.3 + .7 * near[:, None] * (1 - u), "rain"), ok)
        k = int(26 * self.splashes)
        for i in range(k):
            r = np.random.default_rng([self.seed, i])
            pace, ph = r.uniform(.8, 1.4), r.random()
            now = t * pace + ph
            r = np.random.default_rng([self.seed, i, int(now)])
            age = now % 1
            x, y = r.uniform(self.stage.left, self.stage.right), self.stage.bottom + self.ground * r.uniform(.1, 1)
            a = np.linspace(0, TAU, int(60 + 90 * age), endpoint=False)
            wide = .08 + .5 * age * r.uniform(.6, 1.2)
            c = f32([x, y, 0]) + point(self.at)
            scene.add(f32(np.stack([wide * np.cos(a), .28 * wide * np.sin(a), 0 * a], -1)) + c, *scene.glow(1 - .6 * age, "rain"), np.random.default_rng(i).random(len(a)) > age * .8)
            if age < .4:
                j = np.linspace(0, 1, 5)
                hop = f32(np.stack([(j - .5) * .5, 1.4 * age * (1.2 - 2.6 * age) * (1 + np.cos(j * 9)) * .5, 0 * j], -1))
                ball, _ = ellipsoid([.03] * 3, 5)
                scene.add(hop[:, None, None] + ball + c, *scene.glow(.9, "rain"))


@actor("fireflies")
class Fireflies(Actor):
    habit = "appear"
    grows = False
    paints = ("glow", "body", "wing")
    count: int = param(12, "how many. One, with a large size, shows the insect itself", limits=(1, 40))
    spread: list = param([4.2, 6.5], "[x, y] how far they fly from at")
    flash: float = param(.45, "flashes per second", limits=(0, 4))
    halo: float = param(1.0, "light around each one", limits=(0, 3))
    wander: float = param(1.0, "how far they roam", limits=(0, 4))

    def draw(self, scene, t):
        """size = length of the insect's body; a small number leaves only its light."""
        s = t * self.motion.get("speed", 1.0)
        for k in range(self.count):
            r = np.random.default_rng([self.seed, k, 5])
            home = (r.random(2) * 2 - 1) * f32(self.spread) if self.count > 1 else f32([0, 0])
            ph, f = r.random(6) * TAU, r.uniform(.22, .6, 6)
            path = lambda v: point(self.at) + f32([home[0], home[1], r_z]) + self.wander * f32([1.0 * math.sin(f[0] * v + ph[0]) + .35 * math.sin(2.7 * f[1] * v + ph[1]),
                                                   .8 * math.sin(f[2] * v + ph[2]) + .3 * math.sin(2.3 * f[3] * v + ph[3]), .6 * math.sin(f[4] * v + ph[4])])
            r_z = r.uniform(-1.5, 1.5)
            c, go = path(s), path(s + .05) - path(s - .05)
            on = .3 + .7 * (.5 + .5 * math.sin(TAU * self.flash * r.uniform(.7, 1.2) * s + ph[5])) ** 1.4 if self.flash else 1.0
            b = self.size
            detail = b * scene.px > 30                                         # large enough to show legs and wings
            lean = -math.radians(14) * np.clip(go[0] * 30, -1, 1)
            turn = turn_about([0, 0, 1], lean)
            put = lambda q, m, mat, tone, keep=None: scene.add(f32(q) @ turn * b + c, f32(m) @ turn, mat, tone, keep)
            res = max(int(b * scene.px), 6)
            tail = f32([0, -.42, .05])
            q, m = ellipsoid([.15, .26, .15], res)
            put(q + tail, *scene.glow(np.full(q.shape[:2], .25 + .75 * on), "glow"))
            if detail:
                q, m = ellipsoid([.155, .30, .14], res)
                put(q + f32([0, .02, 0]), m, "body", .55 + .4 * (np.sin(q[..., 1] * 60) > 0))
                q, m = ellipsoid([.17, .13, .13], res)
                put(q + f32([0, .38, .02]), m, "body", .6)
                q, m = ellipsoid([.095, .08, .09], res)
                put(q + f32([0, .53, .03]), m, "body", .5)
                beat = .55 * math.sin(s * 31)
                for side in (-1, 1):
                    v, u = np.meshgrid(np.linspace(-1, 1, res), np.linspace(0, 1, 2 * res), indexing="ij")
                    wide = .21 * np.sin(np.pi * np.clip(u, 0, 1) ** .7) ** .7
                    for lift, long, mat, tone in ((.62, .62, "body", .75), (-.12 + .35 * beat, 1.15, "wing", .8)):
                        w = np.stack([u * long, v * wide, .1 - .06 * u + .15 * beat * u * (mat == "wing")], -1) @ turn_about([0, 0, 1], lift)
                        w[..., 0] *= side
                        veins = (np.abs(v) > .8) | (np.abs(np.sin(v * 5)) < .2) | (u > .94)
                        put(w + f32([side * .09, .28, .06]), shine(np.where(veins, .8, .4)) if mat == "wing" else sheet_normals(f32(w)), mat, tone, veins if mat == "wing" else None)
                    q, m = tube(spline([[side * .03, .57, .04], [side * .12, .72, .06], [side * .26, .80, .05]], 3 * res), .012, 6)
                    put(q, m, "body", .8)
                    for j in range(3):
                        y = .34 - .17 * j
                        q, m = tube(spline([[side * .1, y, 0], [side * .30, y + .10 - .1 * j, -.02], [side * .36, y - .05 - .12 * j, -.05]], 2 * res), .014, 6)
                        put(q, m, "body", .5)
            if self.halo and on > .05:
                h = np.random.default_rng([k, 9])
                far = b * 1.5 * self.halo * (.5 + .5 * on) + .16 * self.halo
                n = int(30 + 420 * min(far, 2) ** 2)
                d, a = h.random(n) ** .8, h.random(n) * TAU
                q = f32(np.stack([d * far * np.cos(a), d * far * np.sin(a), 0 * a - .1], -1)) + tail @ turn * b + c
                dot = f32([[0, 0, 0], [.02, 0, 0], [0, .02, 0], [.02, .02, 0]])
                scene.add(q[:, None] + dot, *scene.glow(((1 - d) * on)[:, None], "glow"), np.repeat(h.random(n) > d * .5, 4))


add_collection("weather", {
    "snow": dict(type="snow", at=[0, 0, 0], size=.95), "snow that settles": dict(type="snow", at=[0, 0, 0], size=.8, settled=1.8),
    "rain": dict(type="rain", at=[0, 0, 0], size=1.3), "fireflies": dict(type="fireflies", at=[0, 0, 0], size=.36, count=14),
    "one firefly": dict(type="fireflies", at=[0, 1, 0], size=2.8, count=1, flash=.3, wander=.35),
}, "Weather", "skies and backgrounds that move")
