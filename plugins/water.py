"""Water and what floats on it: waves, a paper boat, swans. Use it with plugins = ["water.py"].

The waves are real ones: long waves run faster than short ones, and drops send out rings. They depend only on place and time, so a boat or a
swan with the same `waves` rides exactly on the water below it, without the two knowing of each other.
"""
from functools import lru_cache

from asciiflora.extend import *

add_material("water", like="wing")
add_material("paper", like="petal")
add_material("plumage", like="petal")
add_material("beak", like="core")

G = 2.4                                        # gravity of a small world
LONG, WAY, SHARE, PH = f32([5.2, 3.1, 1.9, 1.15, .7]), f32([.35, -.5, 1.1, 2.3, -1.2]), f32([.42, .27, .16, .10, .05]), f32([0, 1.9, 4.1, 2.6, 5.3])


@lru_cache(maxsize=64)
def most(n):
    """Which of n points have a picture in the water: most of them, always the same ones."""
    return np.random.default_rng(6).random(n) < .85


def wave(x, z, t, height):
    """Height of the water and its slopes along x and z. Deep water: the speed of a wave follows from its length."""
    y, sx, sz = 0, 0, 0
    for long, way, share, ph in zip(LONG, WAY, SHARE, PH):
        k = TAU / long
        kx, kz = k * math.cos(way), k * math.sin(way)
        a = kx * x + kz * z - math.sqrt(G * k) * t + ph
        s, c = np.sin(a), np.cos(a)
        y, sx, sz = y + height * share * s, sx + height * share * kx * c, sz + height * share * kz * c
    return y, sx, sz


def rings(x, z, t, drops):
    """Rings around drops: [(x, z, when, strength), ...]"""
    y, sx, sz = 0, 0, 0
    for dx, dz, when, strong in drops:
        age = t - when
        if age <= 0 or age > 6:
            continue
        r = np.hypot(x - dx, z - dz) + 1e-3
        front = r - 1.15 * age
        tall = strong * math.exp(-age * .55) * np.exp(-(front / (.35 + .22 * age)) ** 2) / np.sqrt(1 + 1.6 * r)
        a = 7.5 * front
        slope = 7.5 * tall * np.cos(a) / r
        y, sx, sz = y + tall * np.sin(a), sx + slope * (x - dx), sz + slope * (z - dz)
    return y, sx, sz


@actor("water")
class Water(Actor):
    habit = "appear"
    grows = False
    paints = ("water",)
    waves: float = param(.22, "height of the waves, units. Give the same number to what floats on it", limits=(0, 3))
    drops: float = param(.5, "drops that fall into it per second, each one sends out rings", limits=(0, 6))
    glitter: float = param(.6, "path of light on the water, 0 = none", limits=(0, 1.5))
    light_at: float = param(0.0, "where the path of light lies, units left or right", limits=(-10, 10))
    far: float = param(16.0, "how far back it reaches", limits=(1, 60))
    near: float = param(10.0, "how far it comes towards you", limits=(-10, 14))

    def draw(self, scene, t):
        """at = level of the water, size = scale of the ripples."""
        t = t * self.motion.get("speed", 1.0)
        level, d = self.at[1], scene.distance
        eye = scene.center + scene.m.T @ f32([0, 0, d])
        rows = int(abs(level - eye[1]) * d * abs(1 / (d - self.near) - 1 / (d + self.far)) * scene.px * 1.7) + 30
        z = d - 1 / np.linspace(1 / (d + self.far), 1 / (d - self.near), min(rows, 1100))        # evenly spaced on the picture, not in the world
        half = (max(abs(self.stage.left), abs(self.stage.right)) + 1) * (d - z) / d
        cols = int((self.stage.right - self.stage.left + 2) * scene.px * 1.25)
        x = np.linspace(-1, 1, cols)[None] * half[:, None]
        z = np.repeat(z[:, None], cols, 1)
        jitter = np.random.default_rng(4).random((2, *x.shape))
        x = x + (jitter[0] - .5) * 2 * half[:, None] / cols
        k = max(self.size, .1)
        y, sx, sz = wave(x / k, z / k, t / math.sqrt(k), self.waves / k)
        y = y * k
        falling = []
        for i in range(int(6 * self.drops) + 2 if self.drops else 0):
            n = math.floor(t * self.drops) - i
            r = np.random.default_rng([self.seed, n + 100000])
            falling.append((r.uniform(self.stage.left, self.stage.right), r.uniform(-self.far * .3, self.near * .75), (n + r.random() * .8) / self.drops, .13 * r.uniform(.6, 1.2)))
        y2, rx, rz = rings(x, z, t, falling)
        y, sx, sz = y + y2, sx + rx, sz + rz
        back = 1 / (1 + np.clip(-z, 0, None) * .10)                                              # far away the small waves blur
        lean = (-sz * .9 + sx * .55) * (.8 + .6 * back) * 2.6
        level_ = .27 + .22 * lean + .10 * (jitter[1] - .5)
        if self.glitter:
            path = np.exp(-((x - self.light_at) / (.9 + .16 * (d - z) * .55)) ** 2)
            spark = np.sin(3.1 * x + 7 * sx * 3 + t) * .5 + lean * 1.4 + jitter[1] * .9
            level_ = level_ + self.glitter * path * smooth(.55, 1.25, spark) * .75
        level_ = np.clip(level_ * (.55 + .45 * back), .02, 1)
        scene.add(f32(np.stack([x + self.at[0] * 0, y + level, z + self.at[2]], -1)), shine(level_), "water", level_)


class Floating(Solid):
    """Rides on the water at its own level: at is the point where it touches the surface."""

    def ride(self, t):
        """-> how high the wave lifts it, how far it rolls and tips"""
        s = t * self.motion.get("speed", 1.0)
        y, sx, sz = wave(self.at[0], self.at[2], s, self.waves)
        return float(y), float(np.arctan(sx)) * .8, float(np.arctan(sz)) * .6

    def float_(self, scene, t, p, n, material, tone, keep=None):
        lift, roll, tip = self.ride(t)
        r = self.turn(t) @ turn_about([0, 0, 1], roll) @ turn_about([1, 0, 0], -tip)
        p, n = f32(p) @ r * self.size + point(self.at) + f32([0, lift, 0]), np.broadcast_to(f32(n) @ r, np.shape(p))
        scene.add(p, n, material, tone, keep)
        if self.reflection > 0:                                              # its picture lies on the surface, where the line of sight meets it
            level = self.at[1] + lift
            q, tone, m = p.reshape(-1, 3), np.broadcast_to(f32(tone), p.shape[:-1]).ravel(), n.reshape(-1, 3)
            up = (q[:, 1] > level + .02) & most(len(q))
            if keep is not None:
                up = up & np.broadcast_to(keep, p.shape[:-1]).ravel()
            q = q * f32([1, -1, 1]) + f32([0, 2 * level, 0])
            eye = scene.center + scene.m.T @ f32([0, 0, scene.distance])
            k = (level + .05 - eye[1]) / np.minimum(q[:, 1] - eye[1], -1e-3)
            hit = eye + (q - eye) * k[:, None]
            s = t * self.motion.get("speed", 1.0)
            _, sx, _ = wave(hit[:, 0], hit[:, 2], s, self.waves)
            hit[:, 0] += .22 * np.sin(hit[:, 2] * 5 + 3 * s) * self.waves + .5 * sx * self.waves
            depth = level - q[:, 1]
            show = np.sin(hit[:, 2] * 9 - 2.5 * s + hit[:, 0]) > -.55 + .5 * depth / max(self.size, .1)       # broken into bands by the ripples
            lit = np.clip(np.abs(m @ LAMP) * .85 * self.reflection, 0, 1)
            scene.add(hit, shine(lit), material, tone * .9 * self.reflection, show & up)


FLOAT = dict(waves=(.22, "waves it rides on: the same number as the water below it", 0, 3), reflection=(.8, "its picture in the water, 0 = none", 0, 1))


@actor("boat")
class Boat(Floating):
    paints = ("paper",)
    waves: float = param(.22, FLOAT["waves"][1], limits=(0, 3))
    reflection: float = param(.8, FLOAT["reflection"][1], limits=(0, 1))
    words: str = param("", "written on its side")

    def draw(self, scene, t):
        """at = where it touches the water, size = half its length."""
        n = max(int(self.size * scene.px * 1.7), 14)
        u, v = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, n), indexing="ij")
        a, b, c = u * (1 - v), u * v, 1 - u
        mask = stencil(self.words[:24], "italic", 60) if self.words.strip() else None

        def face(p, q, r, tone, text=False):
            p, q, r = f32(p), f32(q), f32(r)
            s = c[..., None] * p + a[..., None] * q + b[..., None] * r
            m = unit(np.cross(q - p, r - p))
            m = m if m[2] > 0 or abs(m[2]) < 1e-6 else -m
            m = unit(m * [1, 1, .8] + 1.1 * LAMP @ self.turn(t).T)
            crease = np.minimum(np.minimum(a, b), c)
            shade = tone - .35 * (crease < .018) + .08 * (crease - .15)
            if text and mask is not None:
                h = min(.24, 1.0 * mask.shape[0] / mask.shape[1])
                row, col = ((.12 - s[..., 1]) / h * mask.shape[0] + mask.shape[0] / 2).astype(int), (s[..., 0] / h * mask.shape[0] + mask.shape[1] / 2).astype(int)
                ok = (row >= 0) & (row < mask.shape[0]) & (col >= 0) & (col < mask.shape[1])
                ink = ok & (mask[np.clip(row, 0, mask.shape[0] - 1), np.clip(col, 0, mask.shape[1] - 1)] > .4)
                self.float_(scene, t, s, m, "paper", shade, ~ink)
                self.float_(scene, t, s, self.painted(t, 0 * a + .05), "paper", .0, ink)
            else:
                self.float_(scene, t, s, m, "paper", shade)
        bow, stern, k1, k2, top = [-1, .50, 0], [1, .50, 0], [-.60, -.14, 0], [.60, -.14, 0], [0, .98, 0]
        for s in (-1, 1):
            mid = [0, .26, s * .36]
            front = s > 0
            face(mid, bow, k1, .80, front)
            face(mid, k1, k2, .92, front)
            face(mid, k2, stern, .72, front)
            face(top, [-.50, .22, s * .02], [0, .20, s * .20], .95)
            face(top, [0, .20, s * .20], [.50, .22, s * .02], .70)


@actor("swan")
class Swan(Floating):
    paints = ("plumage", "beak")
    waves: float = param(.22, FLOAT["waves"][1], limits=(0, 3))
    reflection: float = param(.8, FLOAT["reflection"][1], limits=(0, 1))
    neck: float = param(.75, "0 = lowered to the water, 1 = upright. Two swans at 0.75 that face each other make a heart", limits=(0, 1.1))
    bow: float = param(.5, "how far the head bends down", limits=(0, 1))
    wings: float = param(.35, "raised wings, 0 = folded, 1 = like sails", limits=(0, 1))
    dark: float = param(0.0, "1 = darker feathers, for a black swan. Its colours: [actor.colors] plumage", limits=(0, 1))

    def draw(self, scene, t):
        """It looks to the left; yaw = 180 turns it round. at = where it touches the water, size = half its length."""
        n = max(int(self.size * scene.px * 1.5), 16)
        dim = lambda tone: tone * (1 - .55 * self.dark)
        put = lambda p, m, mat, tone, keep=None: self.float_(scene, t, p, m, mat, dim(tone) if mat == "plumage" else tone, keep) if mat != "plumage" or not self.dark else \
            self.float_(scene, t, p, unit(m * (1 - .7 * self.dark) + 1.3 * self.dark * self.painted(t, .2 + 0 * p[..., 0])), mat, dim(tone), keep)
        soft = lambda m: unit(m + .45 * LAMP @ self.turn(t).T)
        # body: an egg that rises into the tail
        p, m = ellipsoid([.78, .34, .36], n)
        x, y = p[..., 0].copy(), p[..., 1].copy()
        back = np.clip(x / .78, 0, 1)
        p[..., 1] = y * (1 - .55 * back ** 2) + .30 * back ** 2.4 + .16
        p[..., 2] *= 1 - .6 * back ** 2
        scales = .13 * np.sin(x * 34 + 4 * np.sin(y * 16)) * (x > -.2)
        put(p, soft(m), "plumage", .78 + scales, p[..., 1] > -.10)
        for i in range(5):                                                      # tail
            u, v = np.meshgrid(np.linspace(0, 1, n), np.linspace(-1, 1, max(n // 6, 5)), indexing="ij")
            a = .42 + .10 * i
            q = np.stack([.62 + u * .42 * math.cos(a), .30 + u * .42 * math.sin(a) + v * .045 * np.sin(np.pi * (.15 + .8 * u)), (i - 2) * .035 + 0 * u], -1)
            put(q, self.painted(t, .75 - .3 * np.abs(v)), "plumage", .8 - .25 * np.abs(v))
        # neck: an S
        k, b, life = self.neck, self.bow, .02 * math.sin(t * .8 + self.seed)
        high = .34 + .92 * k
        path = f32([[-.44, .16, 0], [-.70, .30 + .06 * k, 0], [-.74 + .16 * k, .36 + .34 * high, 0], [-.60 + .06 * k + life, .20 + .80 * high, 0], [-.78 - .02 * k + life, .30 + 1.02 * high, 0],
                    [-1.02 + life, .28 + (1.0 - .10 * b) * high, 0]])
        c = spline(path, 3 * n)
        w = np.interp(np.linspace(0, 1, len(c)), [0, .18, .5, .85, 1], [.21, .15, .088, .070, .070])
        q, m = tube(c, w, max(n // 2, 12))
        put(q, soft(m), "plumage", .84 + .06 * np.sin(np.arange(len(c)) * .5)[:, None])
        # head and beak
        way = unit(f32([-1, -.25 - .95 * b, 0]))
        r = f32(np.stack([-way, np.cross(f32([0, 0, 1]), -way), f32([0, 0, 1])]))
        head = c[-1]
        q, m = ellipsoid([.135, .090, .082], max(n // 3, 10))
        eye = (np.hypot(q[..., 0] + .055, q[..., 1] - .018) < .022)
        put(q @ r + head, soft(m @ r), "plumage", np.where(eye, 0, .9), ~eye)
        put(q @ r * 1.0 + head, self.painted(t, 0 * q[..., 0]), "beak", .02, eye)
        u, a = np.meshgrid(np.linspace(0, 1, max(n // 3, 10)), np.linspace(0, TAU, max(n // 3, 12), endpoint=False), indexing="ij")
        q = f32(np.stack([-.10 - .20 * u, (.050 - .030 * u) * np.sin(a) - .012, (.050 - .022 * u) * np.cos(a)], -1))
        put(q @ r + head, self.painted(t, np.where(u < .16, .1, .85 - .3 * (np.sin(a) < 0))), "beak", np.where(u < .16, .05, .85))
        q, m = ellipsoid([.040, .034, .034], max(n // 5, 6))
        put(q + f32([-.105, .042, 0]) @ r + head, m, "beak", .05)
        # wings: rows of feathers, longest at the back
        lift = self.wings * (1 + .04 * math.sin(t * 1.1 + self.seed))
        for side in (-1, 1):
            for row, (count, long, wide) in enumerate(((9, .80, .060), (8, .56, .058), (7, .34, .055))):
                s = (np.arange(count) / (count - 1))[:, None, None]                 # all feathers of a row at once
                a = .10 + .16 * s + lift * (.25 + 1.05 * s)
                size = long * (.72 + .28 * np.sin(np.pi * (.2 + .7 * s))) * (1 + .25 * lift)
                u, v = np.meshgrid(np.linspace(0, 1, max(int(size.max() * n * 1.3), 8)), np.linspace(-1, 1, max(n // 9, 5)), indexing="ij")
                h = v * wide * np.sqrt(np.clip(np.sin(np.pi * np.clip(.18 + .82 * u, 0, 1)), 0, 1)) * (1 + .5 * u)
                curl = a + .55 * lift * u
                x, y = np.cos(curl) * u * size - np.sin(curl) * h, np.sin(curl) * u * size + np.cos(curl) * h
                z = side * (.03 * np.sin(np.pi * u) + .05 * lift * u + .010 * row + .30 - .06 * s + .015 * row)
                q = f32(np.stack([x - .34 + .40 * s, y + .24 + .10 * lift + .10 * s, z], -1))
                lit = np.broadcast_to(.92 - .30 * (v < -.45) - .26 * u ** 2 - .05 * row, z.shape)
                put(q, self.painted(t, lit), "plumage", lit)


NIGHT = dict(plumage=["#16151c", "#4d4a5a", "#b9b3c4"], beak=["#5a1414", "#c23a2e", "#f0795c"])
add_collection("water", {
    "water": dict(type="water", at=[0, -3.4, 0], size=1.0), "still water": dict(type="water", at=[0, -3.4, 0], size=1.0, waves=.05, drops=1.2),
    "paper boat": dict(type="boat", at=[0, -3.2, 1], size=2.2, yaw=-18), "boat with a name": dict(type="boat", at=[0, -3.2, 1], size=2.6, yaw=-8, words="for you"),
    "white swan": dict(type="swan", at=[.4, -3.2, 1], size=2.2), "black swan": dict(type="swan", at=[-.4, -3.2, 1], size=2.2, yaw=180, dark=.5, colors=NIGHT),
    "black and white swans": dict(type="swan", size=1.75, neck=.85, bow=.62, each=[dict(at=[2.0, -3.2, 1]), dict(at=[-2.0, -3.2, 1], yaw=180, dark=.5, colors=NIGHT)], vary=0, stagger=0),
}, "Water", "waves and what floats on them")
