"""Symbols: heartbeat, yin yang, hourglass, compass. Use it with plugins = ["symbols.py"]."""
from asciiflora.extend import *

add_material("glass", like="wing")
add_material("sand", like="core")
add_material("metal", like="core")
add_material("dial", like="petal")
add_material("marks", like="petal")

BUMPS = ((.16, .025, .14), (.235, .008, -.14), (.262, .010, 1.0), (.292, .010, -.30), (.47, .042, .26))      # P, Q, R, S, T: when, how wide, how high


def beats(t, rate, quicken):
    """How many beats have passed at time t. rate: per minute, quicken: [start, end, new rate]"""
    n = rate * t
    if len(quicken) == 3:
        a, b, to = quicken
        b = max(b, a + .01)
        u = min(max(t - a, 0), b - a)
        n += (to - rate) * (u * u / (2 * (b - a)) + max(t - b, 0))
    return n / 60


def trace(x):
    """The line on the monitor. x: beats"""
    x = np.mod(x, 1)
    return sum(h * np.exp(-((x - c) / w) ** 2) for c, w, h in BUMPS)


RATE = "beats per minute: 60 = calm, 120 = in love"
QUICKEN = "[start, end, new rate]: between these seconds it speeds up or slows down, e.g. [5, 8, 130]"


@actor("heartbeat")
class Heartbeat(Actor):
    paints = ("petal",)
    habit = "appear"
    grows = False
    rate: int = param(66, RATE, limits=(0, 220))
    quicken: list = param([], QUICKEN)
    amplitude: float = param(1.0, "height of the beats: 0 = a flat line. [[actor.then]] can change it", limits=(-3, 3))
    width: float = param(9.0, "length of the line, units", limits=(1, 40))
    pace: float = param(2.6, "units that run past per second", limits=(.2, 12))
    thickness: float = param(.045, "of the line", limits=(.01, .4))
    pen: float = param(1.0, "size of the dot that draws, 0 = none", limits=(0, 4))

    def draw(self, scene, t):
        """at = middle of the line, size = height of a beat."""
        n = int(self.width * scene.px * 6)
        x = np.linspace(0, 1, n)
        ago = (1 - x) * self.width / self.pace                             # the pen stands at the right end
        when = np.array([beats(v, self.rate, self.quicken) for v in np.linspace(t - self.width / self.pace, t, 240)])
        y = trace(np.interp(t - ago, np.linspace(t - self.width / self.pace, t, 240), when)) * self.amplitude * self.size
        path = f32(np.stack([(x - .5) * self.width, y, 0 * x], -1)) + point(self.at)
        long = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
        n = int(long[-1] * scene.px * 2.5)                                 # evenly along the line, the steep parts included
        even = np.linspace(0, long[-1], n)
        path = f32(np.stack([np.interp(even, long, path[:, k]) for k in range(3)], -1))
        x = np.interp(even, long, x)
        old = smooth(0, .35, x)
        p, nr = tube(path, self.thickness * (.35 + .65 * old), 8)
        scene.add(p, *scene.glow((.35 + .65 * old)[:, None], "petal"), np.repeat((np.random.default_rng(1).random(n) < old + .02)[:, None], 8, 1))
        if self.pen:
            p, _ = ellipsoid([.11 * self.pen] * 3, 14)
            scene.add(p + path[-1], *scene.glow(1, "petal"))


@actor("yinyang")
class YinYang(Solid):
    paints = ("petal", "petal_alt")
    turning: float = param(.6, "goes round: rounds in ten seconds, negative = the other way", limits=(-10, 10))
    apart: float = param(0.0, "the two halves drift apart, units", limits=(0, 4))
    accent: bool = param(False, "true = the dark half has a colour of its own (petal_alt)")

    def draw(self, scene, t):
        n = int(self.size * scene.px * 2.6)
        y, x = np.mgrid[-1:1:n * 1j, -1:1:n * 1j]
        d = np.hypot(x, y)
        up, low = np.hypot(x, y - .5), np.hypot(x, y + .5)
        light = np.where(y > 0, (up < .5) | (x < 0), (low > .5) & (x < 0)).astype(bool)
        eye = (up < .155) | (low < .155)
        light ^= eye
        edge = np.minimum(np.abs(d - 1), np.where(x * 0 + 1 > 0, np.minimum(np.abs(up - .155), np.abs(low - .155)), 1))
        edge = np.minimum(edge, np.where(y > 0, np.where(x > -.02, np.abs(up - .5), 1), np.where(x < .02, np.abs(low - .5), 1)))
        r = turn_about([0, 0, 1], TAU * self.turning * t / 10)
        z = .16 * np.sqrt(np.clip(1 - d * d, 0, 1))
        belongs = light ^ eye                                                # an eye travels with the half it lies in
        for half, on in ((-1, belongs), (1, ~belongs)):
            keep = on & (d < 1)
            p = np.stack([x + half * self.apart / max(self.size, .01) / 2, y, z], -1)[keep]
            tone = np.where(light, .95, .12)[keep]
            tone = np.where((edge[keep] < .022) & (tone < .5), .55, tone)     # a thin rim keeps the dark half visible
            for m, part in (("petal", light[keep] | (not self.accent)), ("petal_alt", ~light[keep] & self.accent)):
                level = tone if m == "petal" else tone + .35
                self.put(scene, t, p @ r, unit(self.painted(t, level) + .25 * np.stack([x, y, 0 * x], -1)[keep]), m, level, part)


@actor("hourglass")
class Hourglass(Solid):
    paints = ("sand", "glass", "metal")
    run: float = param(0.0, "sand that is already below, 0..1. [[actor.then]] can let it run at any speed", limits=(0, 1))
    pace: float = param(.08, "share of the sand that runs through every second, 0 = held by run alone", limits=(0, 1))
    posts: int = param(3, "posts of the frame, 0 = glass only", limits=(0, 6))

    def draw(self, scene, t):
        """at = the neck, size = half its height."""
        n = int(self.size * scene.px)
        prof = lambda y: .045 + .47 * np.sin(np.clip(np.abs(y) / .86, 0, 1) * np.pi * .62) ** 1.25 * np.clip(1.25 - .28 * np.abs(y) / .86, 0, 1)
        y, a = np.meshgrid(np.linspace(-.86, .86, 3 * n), np.linspace(0, TAU, 5 * n, endpoint=False), indexing="ij")
        r = prof(y)
        slope = np.gradient(r[:, 0], y[:, 0])[:, None]
        p = f32(np.stack([r * np.cos(a), y, r * np.sin(a)], -1))
        nr = unit(np.stack([np.cos(a), -slope * np.ones_like(a), np.sin(a)], -1))
        side = np.abs(nr @ self.turn(t) @ f32([0, 0, 1]))                    # glass shows at its edges and as a streak of light
        streak = (np.abs(((a + self.yaw / 57.3 - 2.3) % TAU)) < .08) & (np.abs(y) > .25) & (np.abs(y) < .72)
        self.put(scene, t, p, self.painted(t, np.where(streak, .9, .55)), "glass", np.where(streak, 1, .6), (side < .30) | streak)
        share = min(max(self.run + self.pace * t, 0), 1)
        # sand: a volume of revolution under a level that sinks above and a cone that grows below
        ys = np.linspace(.0, .82, 400)
        vol = np.cumsum(prof(ys) ** 2)
        total = .62 * vol[-1]
        top = float(np.interp(total * (1 - share), vol, ys)) if share < 1 else 0
        floor = float(np.interp(vol[-1] - total * share, vol, ys)) if share > 0 else .82

        def body(low, high, dip, grain):
            """Skin of the sand between two heights, with a cone (dip > 0) or a hollow on top."""
            if high - low < .012:
                return
            yy, aa = np.meshgrid(np.linspace(low, high, 2 * n), np.linspace(0, TAU, 5 * n, endpoint=False), indexing="ij")
            rr = prof(yy) * .955
            q = np.stack([rr * np.cos(aa), yy, rr * np.sin(aa)], -1)
            speck = .10 * np.sin(np.floor(aa * 40) * 12.9 + np.floor(yy * 90) * 78.2)
            self.put(scene, t, q, np.stack([np.cos(aa), 0 * aa + .1, np.sin(aa)], -1), "sand", .62 + speck)
            u, aa = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, TAU, 5 * n, endpoint=False), indexing="ij")
            rr = u * prof(high) * .955
            q = np.stack([rr * np.cos(aa), high + dip * (1 - u), rr * np.sin(aa)], -1)
            self.put(scene, t, q, np.stack([np.cos(aa) * .5, 0 * aa + .8, np.sin(aa) * .5 + .2], -1), "sand", .82 + speck[:n] if len(speck) >= n else .8)
        body(0, top, -min(.16, top * .5) * min(share * 6, 1), 1)
        body(-.84, -floor, min(.20, (.84 - floor) * .9), 1)
        if 0 < share < 1:
            k = int(60 * self.size)
            rng = np.random.default_rng(5)
            fall = (rng.random(k) + t * 1.7) % 1
            q = np.stack([rng.normal(0, .006, k), -.0 - fall * (floor - .1), rng.normal(0, .006, k)], -1)
            ball, _ = ellipsoid([.011] * 3, 5)
            self.put(scene, t, q[:, None, None] + ball, LAMP, "sand", .9)
        for s in (-1, 1):
            q, m = revolve([[.0, .86], [.56, .86], [.62, .875], [.62, .93], [.62, .985], [.56, 1.0], [.0, 1.0]], 5 * n, 2 * n)
            self.put(scene, t, q * f32([1, s, 1]), m * f32([1, s, 1]), "metal", .55 + .3 * (np.abs(q[..., 1] - .93) < .02))
        for i in range(self.posts):
            b = TAU * (i + .25) / max(self.posts, 1)
            h = np.linspace(-.87, .87, 3 * n)
            q, m = tube(f32(np.stack([.56 * math.cos(b) + 0 * h, h, .56 * math.sin(b) + 0 * h], -1)), .024 + .02 * np.abs(np.sin(h * 11)) ** 6, 14)
            self.put(scene, t, q, m, "metal", .6)


@actor("compass")
class Compass(Solid):
    paints = ("metal", "dial", "marks", "needle")
    needle: float = param(0.0, "direction of the needle, degrees clockwise from north. [[actor.then]] with ease = \"spring\" lets it swing in", limits=(-3600, 3600))
    dial: float = param(0.0, "turns the card with the directions below the needle, degrees", limits=(-3600, 3600))
    tremble: float = param(3.0, "the needle is never quite still, degrees", limits=(0, 90))
    searching: float = param(0.0, "the needle goes round, lost: rounds in ten seconds", limits=(-40, 40))
    letters: str = param("NESW", "the four marks, starting in the north: letters, or initials")

    def draw(self, scene, t):
        n = int(self.size * scene.px)
        res = max(int(2.5 * n), 24)
        y, x = np.mgrid[-1:1:res * 1j, -1:1:res * 1j]
        d, a = np.hypot(x, y), np.arctan2(x, y)
        a = (a - math.radians(self.dial)) % TAU
        mark = np.zeros_like(d)
        for every, inner, wide in ((TAU / 72, .86, .010), (TAU / 24, .82, .013)):
            off = np.abs((a + every / 2) % every - every / 2) * d
            mark = np.maximum(mark, (off < wide) & (d > inner) & (d < .91))
        rose = np.zeros_like(d)
        for reach, shift in ((.40, np.pi / 4), (.56, 0)):
            b = (a - shift + np.pi / 4) % (np.pi / 2) - np.pi / 4
            star = d * (np.cos(b) + 3.1 * np.abs(np.sin(b))) < reach
            rose = np.where(star, np.where(b > 0, 1.0, .45), rose)
        ring = (np.abs(d - .945) < .010) | (np.abs(d - .79) < .008)
        for i, ch in enumerate((self.letters + "    ")[:4]):
            m = stencil(ch, "mono-bold", 64)
            b = np.pi / 2 * i + math.radians(self.dial)
            u, v = x - .66 * math.sin(b), y - .66 * math.cos(b)
            u, v = u * math.cos(b) - v * math.sin(b), u * math.sin(b) + v * math.cos(b)
            h = .20
            r, c = ((.5 - v / h) * m.shape[0]).astype(int), (u / h * m.shape[0] + m.shape[1] / 2).astype(int)
            ok = (r >= 0) & (r < m.shape[0]) & (c >= 0) & (c < m.shape[1])
            mark = np.maximum(mark, ok & (m[np.clip(r, 0, m.shape[0] - 1), np.clip(c, 0, m.shape[1] - 1)] > .4) & (ch != " "))
        dark = np.maximum(np.maximum(mark, ring), rose * .8)
        p, face = f32(np.stack([x, y, 0 * x], -1)), d < .97
        self.put(scene, t, p, self.painted(t, .10 + 0 * d), "dial", .12, face & (dark < .3))
        self.put(scene, t, p, self.painted(t, np.where(mark > 0, 1, np.where(rose == 1, .5, .3))), "marks", np.where(mark > 0, 1, .4), face & (dark >= .3))
        q, m = revolve([[.96, .10], [1.0, .15], [1.07, .14], [1.13, .05], [1.13, -.08], [1.05, -.18], [.6, -.22], [.0, -.22]], 7 * n, 3 * n)
        lie = turn_about([1, 0, 0], -math.pi / 2)
        lie = lie if (f32([0, 1, 0]) @ lie)[2] > 0 else lie.T
        notch = .12 * (np.sin(np.linspace(0, TAU * 60, q.shape[1], endpoint=False)) > 0) * (q[..., :1] > 1.1)[..., 0]
        self.put(scene, t, q @ lie, m @ lie, "metal", .72 - notch)
        th = np.linspace(0, TAU, 60 * 4, endpoint=False)
        loop = f32(np.stack([.17 * np.sin(th), 1.30 + .17 * np.cos(th), 0 * th], -1))
        q, m = tube(loop, .035, 12)
        self.put(scene, t, q, m, "metal", .7)
        q, m = ellipsoid([.075, .11, .075], max(n // 3, 8))
        self.put(scene, t, q + f32([0, 1.14, 0]), m, "metal", .6)
        s = t * self.motion.get("speed", 1.0)
        turn = self.needle + self.tremble * (math.sin(2.1 * s) * .6 + math.sin(3.7 * s + 1) * .4) + 36 * self.searching * s
        r = turn_about([0, 0, 1], -math.radians(turn))
        v, u = np.meshgrid(np.linspace(-1, 1, max(n // 4, 10)), np.linspace(-1, 1, 3 * n), indexing="ij")
        w = .085 * (1 - np.abs(u)) ** .9
        q = f32(np.stack([v * w, u * .74, .10 + .035 * (1 - np.abs(v))], -1))
        self.put(scene, t, q @ r, self.painted(t, np.where(v < 0, .95, .5)), "needle", np.where(v < 0, .9, .45), u > 0)
        self.put(scene, t, q @ r, self.painted(t, np.where(v < 0, 1, .6)), "marks", np.where(v < 0, 1, .6), u <= 0)
        q, m = ellipsoid([.06, .06, .05], max(n // 4, 8))
        self.put(scene, t, q + f32([0, 0, .15]), m, "metal", .9)


add_material("needle", like="petal_alt")

add_collection("symbols", {
    "heartbeat": dict(type="heartbeat", at=[0, 0, 0], size=2.4),
    "yin yang": dict(type="yinyang", at=[0, 1, 0], size=2.6), "hourglass": dict(type="hourglass", at=[0, .5, 0], size=3.4),
    "compass": dict(type="compass", at=[0, .5, 0], size=2.6, yaw=-14, pitch=-18, needle=32),
}, "Symbols", "heartbeat, time and direction")
