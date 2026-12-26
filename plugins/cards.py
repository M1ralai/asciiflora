"""Cards: tarot, playing cards and a theme card with your own words. Use it with plugins = ["cards.py"].

A card is a flat print that turns in space. `flipped` turns it over, and into = { type = "card", face = "the sun" } turns one card into another.
"""
from functools import lru_cache

from PIL import Image, ImageDraw

from asciiflora.extend import *
from asciiflora.fonts import font

add_material("card", like="petal")
add_material("print", like="petal")
add_material("print_alt", like="petal_alt")

W, H, K = 100, 172, 5                              # the drawing board: units, and pixels per unit
TAROT = {"the lovers": "VI", "two of cups": "II", "ace of cups": "I", "ten of cups": "X", "the star": "XVII", "the moon": "XVIII", "the sun": "XIX", "the empress": "III",
         "wheel of fortune": "X", "the devil": "XV"}
EMBLEMS = ("heart", "moon", "sun", "star", "infinity", "cup", "key", "ring", "eye", "rose", "none")
SUITS = ("hearts", "diamonds", "spades", "clubs")
RANKS = {"ace": "A", "king": "K", "queen": "Q", "jack": "J", **{w: str(n) for n, w in enumerate(("two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"), 2)}}


class Board:
    """Two printing plates: ink (0..1) and which of it is the second colour."""

    def __init__(self):
        self.ink, self.alt = Image.new("L", (W * K, H * K)), Image.new("L", (W * K, H * K))
        self.d, self.e = ImageDraw.Draw(self.ink), ImageDraw.Draw(self.alt)

    def _both(self, how, *a, tone=1.0, alt=False, **k):
        getattr(self.d, how)(*a, fill=int(255 * tone), **k)
        getattr(self.e, how)(*a, fill=255 if alt else 0, **k)

    def line(self, points, w=1.4, **k):
        p = [(float(x) * K, float(y) * K) for x, y in points]
        self._both("line", p, width=max(int(w * K), 1), joint="curve", **k)
        for x, y in (p[0], p[-1]):
            r = w * K / 2
            self._both("ellipse", (x - r, y - r, x + r, y + r), **k)

    def poly(self, points, **k):
        self._both("polygon", [(float(x) * K, float(y) * K) for x, y in points], **k)

    def disc(self, x, y, r, ry=None, **k):
        ry = ry or r
        self._both("ellipse", ((x - r) * K, (y - ry) * K, (x + r) * K, (y + ry) * K), **k)

    def ring(self, x, y, r, w=1.4, **k):
        self.line([(x + r * math.cos(a), y + r * math.sin(a)) for a in np.linspace(0, TAU, 60)], w, **k)

    def curve(self, points, w=1.4, **k):
        self.line(spline([[*p, 0] for p in points], 60)[:, :2], w, **k)

    def text(self, words, x, y, tall, role="serif", wide=88, bold=.32, **k):
        """Centred, made smaller when it is too wide."""
        ft = font(role, int(tall * K))
        long = ft.getlength(words)
        if long > wide * K:
            ft = font(role, max(int(tall * K * wide * K / long), 8))
        self._both("text", (x * K, y * K), words, font=ft, anchor="mm", stroke_width=round(bold * K) if role != "mono-bold" else 0, **k)

    # ---------- small pictures ----------
    def heart(self, x, y, r, w=0, **k):
        a = np.linspace(0, TAU, 90)
        p = np.stack([x + r * np.sin(a) ** 3, y - r * (13 * np.cos(a) - 5 * np.cos(2 * a) - 2 * np.cos(3 * a) - np.cos(4 * a)) / 16], -1)
        self.line(p, w, **k) if w else self.poly(p, **k)

    def star(self, x, y, r, points=8, inner=.36, turn=0.0, **k):
        a = np.arange(2 * points) * np.pi / points + turn
        s = np.where(np.arange(2 * points) % 2, inner * r, np.where(np.arange(2 * points) % 4 & (points > 6), r * .72, r))
        self.poly(np.stack([x + s * np.sin(a), y - s * np.cos(a)], -1), **k)

    def sun(self, x, y, r, rays=16, face=True, reach=1.7, **k):
        for i in range(rays):
            a, h = TAU * i / rays, .13
            far = r * (reach if i % 2 == 0 else reach * .86)
            self.poly([(x + r * 1.1 * math.sin(a - h), y - r * 1.1 * math.cos(a - h)), (x + far * math.sin(a), y - far * math.cos(a)), (x + r * 1.1 * math.sin(a + h), y - r * 1.1 * math.cos(a + h))], **k)
        self.disc(x, y, r, **k)
        if face:
            self.face(x, y, r)

    def face(self, x, y, r):
        for s in (-1, 1):
            self.disc(x + s * .36 * r, y - .12 * r, .15 * r, .09 * r, tone=0)
            self.curve([(x + s * .16 * r, y - .34 * r), (x + s * .38 * r, y - .44 * r), (x + s * .58 * r, y - .32 * r)], .07 * r, tone=0)
        self.curve([(x + .05 * r, y - .15 * r), (x - .07 * r, y + .16 * r), (x + .08 * r, y + .18 * r)], .06 * r, tone=0)
        self.curve([(x - .26 * r, y + .42 * r), (x, y + .54 * r), (x + .26 * r, y + .42 * r)], .09 * r, tone=0)

    def crescent(self, x, y, r, side=1, **k):
        self.disc(x, y, r, **k)
        self.disc(x + side * .46 * r, y - .12 * r, .82 * r, tone=0)

    def cup(self, x, y, s, turn=0.0, **k):
        c, q = math.cos(turn), math.sin(turn)
        at = lambda p: [(x + s * (u * c - v * q), y + s * (u * q + v * c)) for u, v in p]
        a = np.linspace(0, np.pi, 24)
        self.poly(at([*zip(np.cos(a) * 1.0, -.55 + np.sin(a) * 1.05)]), **k)
        self.poly(at([(-.16, .4), (.16, .4), (.10, 1.0), (.62, 1.32), (-.62, 1.32), (-.10, 1.0)]), **k)
        self.line(at([(-1.08, -.55), (1.08, -.55)]), .17 * s, **k)
        self.line(at([(-.72, -.22), (.72, -.22)]), .09 * s, tone=0)

    def waves(self, y, rows=3, gap=5, w=1.0, x0=12, x1=88, **k):
        for r in range(rows):
            x = np.linspace(x0, x1, 80)
            self.line(np.stack([x, y + r * gap + 1.5 * np.sin(x * .42 + r * 2.1)], -1), w, **k)

    def person(self, x, base, s, reach=0, hair=False, skirt=False, **k):
        """A small standing figure. reach: x of the point its hand goes to"""
        at = lambda *p: [(x + s * u, base - s * v) for u, v in p]
        self.disc(x, base - 7.1 * s, .72 * s, .88 * s, **k)
        if hair:
            self.curve(at((-.5, 7.7), (-.95, 6.6), (-1.05, 5.4)), .55 * s, **k)
            self.curve(at((.5, 7.7), (.85, 6.6), (.95, 5.5)), .45 * s, **k)
        self.poly(at((-1.05, 5.9), (-.3, 6.25), (.3, 6.25), (1.05, 5.9), (.62, 4.4), (.78, 3.3), (-.78, 3.3), (-.62, 4.4)), **k)
        if skirt:
            self.poly(at((-.72, 4.3), (.72, 4.3), (1.6, .1), (-1.6, .1)), **k)
        else:
            self.poly(at((-.80, 3.6), (.80, 3.6), (.75, 0), (.18, 0), (0, 2.9), (-.18, 0), (-.75, 0)), **k)
        side = 1 if reach > x else -1
        self.curve([(x + side * .95 * s, base - 5.8 * s), ((x + reach) / 2 + side * .1 * s, base - 4.5 * s), (reach, base - 4.7 * s)], .44 * s, **k)
        self.curve(at((-side * .95, 5.8), (-side * 1.35, 4.5), (-side * 1.15, 3.2)), .42 * s, **k)

    def rose(self, x, y, r, **k):
        self.disc(x, y, r, **k)
        a = np.linspace(0, 5.2 * np.pi, 120)
        self.line(np.stack([x + r * .86 * a / a[-1] * np.cos(a), y + r * .86 * a / a[-1] * np.sin(a)], -1), .12 * r, tone=0)
        for s in (-1, 1):
            self.poly([(x + s * .5 * r, y + .9 * r), (x + s * 1.5 * r, y + .9 * r), (x + s * 1.1 * r, y + 1.6 * r), (x + s * .1 * r, y + 1.5 * r)], **{**k, "alt": False})
        self.line([(x, y + r), (x, y + 2.6 * r)], .16 * r, tone=.8)

    def suit(self, name, x, y, r, up=True, **k):
        s = 1 if up else -1
        if name == "hearts":
            a = np.linspace(0, TAU, 80)
            self.poly(np.stack([x + r * np.sin(a) ** 3, y - s * r * (13 * np.cos(a) - 5 * np.cos(2 * a) - 2 * np.cos(3 * a) - np.cos(4 * a)) / 15], -1), alt=True, **k)
        elif name == "diamonds":
            self.poly([(x, y - 1.2 * r), (x + .85 * r, y), (x, y + 1.2 * r), (x - .85 * r, y)], alt=True, **k)
        elif name == "spades":
            a = np.linspace(0, TAU, 80)
            self.poly(np.stack([x + r * np.sin(a) ** 3, y + s * r * ((13 * np.cos(a) - 5 * np.cos(2 * a) - 2 * np.cos(3 * a) - np.cos(4 * a)) / 15 - .12)], -1), **k)
            self.poly([(x, y + s * .1 * r), (x + .42 * r, y + s * 1.15 * r), (x - .42 * r, y + s * 1.15 * r)], **k)
        else:
            for u, v in ((0, -.55), (-.52, .22), (.52, .22)):
                self.disc(x + u * r, y + s * v * r, .47 * r, **k)
            self.poly([(x, y - s * .1 * r), (x + .40 * r, y + s * 1.1 * r), (x - .40 * r, y + s * 1.1 * r)], **k)

    def emblem(self, name, x, y, r):
        if name == "heart":
            self.heart(x, y, r, alt=True)
        elif name == "moon":
            self.crescent(x - .1 * r, y, r, alt=True)
            self.star(x + .52 * r, y - .1 * r, .34 * r, 4, .28)
        elif name == "sun":
            self.sun(x, y, .62 * r, alt=True)
        elif name == "star":
            self.star(x, y, 1.1 * r, 8, .34, alt=True)
        elif name == "infinity":
            a = np.linspace(0, TAU, 120)
            self.line(np.stack([x + 1.15 * r * np.cos(a) / (1 + np.sin(a) ** 2), y + 1.15 * r * np.sin(a) * np.cos(a) / (1 + np.sin(a) ** 2)], -1), .17 * r, alt=True)
        elif name == "cup":
            self.cup(x, y - .1 * r, .75 * r, alt=True)
        elif name == "key":
            self.heart(x, y - .55 * r, .42 * r, .13 * r, alt=True)
            self.line([(x, y - .15 * r), (x, y + 1.05 * r)], .14 * r, alt=True)
            for v in (.62, .95):
                self.line([(x, y + v * r), (x + .36 * r, y + v * r)], .14 * r, alt=True)
        elif name == "ring":
            for s in (-1, 1):
                self.ring(x + s * .38 * r, y + .1 * r, .62 * r, .13 * r, alt=s > 0)
            self.star(x - .38 * r, y - .72 * r, .30 * r, 4, .5)
        elif name == "eye":
            for s in (-1, 1):
                self.curve([(x - 1.1 * r, y), (x, y + s * .68 * r), (x + 1.1 * r, y)], .10 * r)
            self.disc(x, y, .40 * r, alt=True)
            self.disc(x, y, .17 * r, tone=0)
            for i in range(-3, 4):
                a = i * .32
                self.line([(x + .85 * r * math.sin(a), y - .80 * r * math.cos(a)), (x + 1.10 * r * math.sin(a), y - 1.08 * r * math.cos(a))], .07 * r, alt=True)
        elif name == "rose":
            self.rose(x, y - .3 * r, .62 * r, alt=True)

    def frame(self, double=True):
        for a, w in ((3.5, 1.5), (7.5, .8))[:2 if double else 1]:
            self.line([(a, a), (W - a, a), (W - a, H - a), (a, H - a), (a, a), (W - a, a)], w)


def tarot(b, face):
    b.frame()
    numeral = TAROT[face]
    b.text(numeral, 50, 16.5, 12.5)
    b.line([(9, 24.5), (91, 24.5)], .8)
    b.line([(9, 147), (91, 147)], .8)
    b.text(face.upper(), 50, 155.8, 12.5, wide=78)
    if face == "the lovers":
        b.sun(50, 44, 10, 20, reach=1.75, alt=True)
        for s in (-1, 1):                                                          # the wings above them
            for i in range(6):
                b.curve([(50 + s * 14, 58 + i * 1.2), (50 + s * (27 - i), 52 + 3.4 * i), (50 + s * (40 - 2.5 * i), 55 + 5.4 * i)], 1.9 - .15 * i, tone=1 - .08 * i)
        b.person(28, 140, 7.6, reach=49.5)
        b.person(72, 140, 7.4, reach=50.5, hair=True, skirt=True)
        b.heart(50, 91, 7.5, alt=True)
        b.waves(142.5, 1, x0=10, x1=90)
    elif face == "two of cups":
        b.heart(50, 50, 13, alt=True)
        for s in (-1, 1):
            for i in range(5):
                b.curve([(50 + s * 12, 46 + 2.5 * i), (50 + s * (27 - 1.5 * i), 38 + 4.5 * i), (50 + s * (38 - 3.5 * i), 42 + 6 * i)], 2.0)
            b.cup(50 + s * 21, 98, 14.5, s * .20)
        for i, (x, y) in enumerate(((50, 74), (43, 70), (57, 70), (50, 83))):
            b.star(x, y, 3.4, 4, .3, alt=True)
        b.waves(129, 3, 5.5)
    elif face == "ace of cups":
        b.poly([(50, 33), (46, 42), (30, 34), (38, 46), (45, 49), (50, 62), (55, 49), (62, 46), (70, 34), (54, 42)])      # the dove comes down
        b.cup(50, 90, 21, alt=True)
        for x, far in ((-19, 12), (-9, 6), (9, 6), (19, 12)):
            b.curve([(50 + x * .9, 77), (50 + x * 1.25 + math.copysign(far * .5, x), 82), (50 + x * 1.35 + math.copysign(far * .6, x), 126)], 1.6)
        b.waves(127, 4, 4.8)
    elif face == "ten of cups":
        for i in range(10):
            a = np.pi * (.06 + .88 * i / 9)
            b.cup(50 - 35 * math.cos(a), 79 - 40 * math.sin(a), 5.2, alt=i % 2 == 0)
        for r in (23, 20, 17):
            b.line([(50 - r * math.cos(a), 80 - 1.12 * r * math.sin(a)) for a in np.linspace(0, np.pi, 40)], 1.1, tone=.8)
        b.person(43, 138, 5.6, reach=50)
        b.person(57, 138, 5.4, reach=50, hair=True, skirt=True)
        b.heart(50, 84, 5, alt=True)
        b.curve([(10, 134), (30, 128), (50, 137), (70, 128), (90, 134)], 1.2)
    elif face == "the star":
        b.star(50, 58, 23, 8, .34, alt=True)
        for x, y in ((20, 38), (80, 38), (18, 68), (82, 68), (31, 88), (69, 88), (50, 95)):
            b.star(x, y, 5.5, 8, .35)
        b.poly([(24, 104), (38, 97), (42, 104), (38, 115), (27, 117)])
        b.curve([(39, 99), (52, 104), (56, 130)], 2.4)
        b.curve([(40, 102), (49, 108), (51, 130)], 1.2, alt=True)
        b.waves(127, 4, 4.8)
    elif face == "the moon":
        b.sun(50, 54, 17, 24, face=False, reach=1.5, alt=True)
        b.disc(57, 53, 14.5, tone=0)
        b.curve([(43.5, 42), (47, 49), (43.5, 55), (47.5, 57), (45, 61), (48, 65)], 1.5)
        for i in range(9):
            b.disc(22 + 7 * i, 84 + 4 * (i % 2), .9, 1.9, alt=True)
        for s in (-1, 1):
            x = 50 + s * 34
            b.poly([(x - 7, 140), (x - 6, 98), (x + 6, 98), (x + 7, 140)])
            b.poly([(x - 8, 98), (x - 8, 92), (x - 4, 92), (x - 4, 95), (x - 2, 95), (x - 2, 92), (x + 2, 92), (x + 2, 95), (x + 4, 95), (x + 4, 92), (x + 8, 92), (x + 8, 98)])
            b.disc(x, 108, 2, 3.4, tone=0)
            d = lambda *p: [(50 + s * u, v) for u, v in p]                          # a dog that howls
            b.poly(d((8.5, 99), (13, 104), (15, 107), (21, 118), (22, 139), (19, 139), (18, 129), (14, 128), (13.5, 139), (10.5, 139), (11, 122), (10, 110), (6, 104)))
            b.curve(d((21, 122), (26, 118), (25, 112)), 1.6)
        b.waves(143, 1)
    elif face == "the sun":
        b.sun(50, 66, 20, 24, reach=1.85, alt=True)
        for x in (18, 34, 50, 66, 82):
            b.line([(x, 122), (x, 145)], 1.4)
            for i in range(10):
                a = TAU * i / 10
                b.disc(x + 5 * math.cos(a), 118 + 5 * math.sin(a), 2.2, alt=True)
            b.disc(x, 118, 3.2, tone=.35)
            b.curve([(x, 138), (x + 5, 133), (x + 6, 129)], 1.6)
        b.line([(9, 143), (91, 143)], 1.2)
    elif face == "the empress":
        for i in range(9):
            a = np.pi * (.1 + .8 * i / 8)
            b.star(50 - 24 * math.cos(a), 56 - 24 * math.sin(a), 4, 6, .42, alt=True)
        b.poly([(36, 58), (36, 44), (43, 51), (50, 40), (57, 51), (64, 44), (64, 58)])
        b.line([(35, 62), (65, 62)], 2.2)
        b.heart(50, 92, 25, 2.4)
        b.ring(50, 84, 7, 2.4, alt=True)
        b.line([(50, 91), (50, 106)], 2.4, alt=True)
        b.line([(44, 99), (56, 99)], 2.4, alt=True)
        for x in (15, 24, 33, 67, 76, 85):
            b.curve([(x, 145), (x + .5, 134), (x + 1.5, 124)], 1.2)
            for i in range(4):
                for s in (-1, 1):
                    b.disc(x + 1.2 + s * 1.7, 123 + 3.4 * i, 1.2, 2.0, alt=True)
    elif face == "wheel of fortune":
        for r, w in ((34, 2.2), (25, 1.4), (10, 1.6)):
            b.ring(50, 86, r, w, alt=r == 34)
        for i in range(8):
            a = TAU * i / 8
            b.line([(50 + 10 * math.sin(a), 86 - 10 * math.cos(a)), (50 + 25 * math.sin(a), 86 - 25 * math.cos(a))], 1.6)
        for i, ch in enumerate("TARO"):
            a = TAU * i / 4
            b.text(ch, 50 + 29.6 * math.sin(a), 86 - 29.6 * math.cos(a), 9, "mono-bold")
        for i in range(4):
            a = TAU * (i + .5) / 4
            b.star(50 + 29.6 * math.sin(a), 86 - 29.6 * math.cos(a), 3.4, 4, .35, alt=True)
        b.star(50, 86, 7, 8, .4, alt=True)
        for x, y in ((18, 37), (82, 37), (18, 135), (82, 135)):
            for u, v, r in ((-4, 1, 3.4), (0, -1, 4.4), (4, 1, 3.4)):
                b.disc(x + u, y + v, r)
    elif face == "the devil":
        b.ring(50, 72, 31, 1.6)
        p = [(50 + 30 * math.sin(TAU * k / 5 + np.pi), 72 - 30 * math.cos(TAU * k / 5 + np.pi)) for k in range(5)]
        b.line([p[k] for k in (0, 2, 4, 1, 3, 0)], 1.8, alt=True)
        b.poly([(41, 66), (59, 66), (57, 80), (50, 90), (43, 80)])
        for s in (-1, 1):
            b.curve([(50 + s * 7, 67), (50 + s * 17, 62), (50 + s * 17, 50), (50 + s * 12, 45)], 3.2)
            b.poly([(50 + s * 3, 72), (50 + s * 7.5, 70), (50 + s * 6.5, 74)], tone=0)
            b.person(50 + s * 27, 143, 4.3, reach=50 + s * 12, hair=s > 0, skirt=s > 0)
            for i in range(5):
                b.ring(50 + s * (3 + 4.2 * i), 122.5 - .9 * abs(i - 2.5), 2.1, .9, alt=True)
        b.poly([(45, 112), (55, 112), (58, 143), (42, 143)])


def playing(b, face):
    words = [w for w in face.lower().replace("-", " ").split() if w != "of"]
    suit = next((s for s in SUITS if any(w.startswith(s[:-1]) for w in words)), "hearts")
    rank = next((RANKS.get(w, w.upper()) for w in words if w in RANKS or w.upper() in RANKS.values()), "A")
    b.line([(3, 3), (97, 3), (97, 169), (3, 169), (3, 3), (97, 3)], 1.0, tone=.55)
    corner = Image.new("L", (24 * K, 46 * K)), Image.new("L", (24 * K, 46 * K))
    red = suit in ("hearts", "diamonds")
    t = Board()
    t.text(rank, 10, 13, 18, "mono-bold", wide=17, alt=red)
    t.suit(suit, 10, 29, 6)
    for whole, part, own in ((b.ink, corner[0], t.ink), (b.alt, corner[1], t.alt)):
        part.paste(own.crop((0, 0, 24 * K, 46 * K)))
        whole.paste(part, (3 * K, 2 * K))
        whole.paste(part.rotate(180), ((W - 27) * K, (H - 48) * K))
    if rank in "JQK":                                                                 # a head that looks the same from both ends
        half = Board()
        half.poly([(32, 44), (32, 28), (41, 37), (50, 24), (59, 37), (68, 28), (68, 44)], alt=not red)
        half.line([(31, 47), (69, 47)], 2.4)
        half.disc(50, 57, 11, 12.5)
        half.disc(45.5, 55, 1.7, tone=0), half.disc(54.5, 55, 1.7, tone=0)
        half.curve([(46, 63), (50, 65), (54, 63)], 1.3, tone=0)
        if rank == "Q":
            half.curve([(38, 49), (33, 62), (34, 74)], 4), half.curve([(62, 49), (67, 62), (66, 74)], 4)
        if rank == "K":
            half.poly([(40, 62), (60, 62), (55, 76), (50, 80), (45, 76)], tone=.7)
        half.poly([(27, 86), (32, 74), (44, 70), (50, 78), (56, 70), (68, 74), (73, 86)], alt=red, tone=.9)
        half.suit(suit, 50, 80, 5, tone=0)
        for whole, own in ((b.ink, half.ink), (b.alt, half.alt)):
            top = own.crop((26 * K, 22 * K, 74 * K, H * K // 2))
            whole.paste(top, (26 * K, 22 * K))
            whole.paste(top.rotate(180), (26 * K, H * K // 2))
        b.line([(26, 21), (74, 21), (74, 151), (26, 151), (26, 21), (74, 21)], .9)
    elif rank == "A":
        b.suit(suit, 50, 86, 27)
    else:
        n = int(rank)
        rows = {2: "1.1", 3: "111", 4: "2.2", 5: "212", 6: "222", 7: "2122", 8: "21212", 9: "22122", 10: "212212"}[n]
        for i, c in enumerate(rows):
            y = 32 + 108 * i / (len(rows) - 1)
            for x in {"1": (50,), "2": (37, 63), ".": ()}[c]:
                b.suit(suit, x, y, 7.6 if n > 6 else 9, up=y < 90)


def theme(b, title, words, emblem, number):
    b.frame()
    b.text(title or "us", 50, 20, 19.5, "serif", wide=74, bold=.25)
    b.line([(14, 34), (86, 34), (86, 98), (14, 98), (14, 34), (86, 34)], 1.0)
    for x, y in ((14, 34), (86, 34), (14, 98), (86, 98)):
        b.star(x, y, 4, 4, .35, alt=True)
    b.emblem(emblem, 50, 66, 22)
    lines = [ln.strip() for ln in words.split("\n") if ln.strip()][:5]
    tall = 12.6 if len(lines) < 5 else 11
    for i, ln in enumerate(lines):
        y = (109 if len(lines) < 5 else 106.5) + (11.4 if len(lines) < 5 else 9.8) * (i + .5 * (4 - len(lines)) * (len(lines) < 4))
        left, dot, right = ln.partition(":")
        if dot and right.strip():                                                       # "patience: 7" becomes a line of a table
            b.text(left, 30, y, tall, "serif", wide=36, bold=.25)
            v = right.strip()
            if v.isdigit() and int(v) <= 10:
                for k in range(10):
                    b.disc(52 + 3.75 * k, y + .8, 1.5, alt=k < int(v), tone=1 if k < int(v) else .3)
            else:
                b.text(v, 69, y, tall, "serif", wide=34, bold=.25)
        else:
            b.text(ln, 50, y, tall + .9, "serif", wide=78, bold=.25)
    if number:
        b.text(number, 50, 158, 9, "mono-bold", wide=40)


def back(b, deck):
    b.frame()
    if deck == "playing":
        for i in range(-9, 18):
            b.line([(10 + i * 10, 10), (10 + i * 10 + 76 * 2, 162)], .9, tone=.8)
            b.line([(90 - i * 10, 10), (90 - i * 10 - 76 * 2, 162)], .9, tone=.8)
        for box in ((0, 0, 100, 9.5), (0, 162.5, 100, 172), (0, 0, 9.5, 172), (90.5, 0, 100, 172)):
            b.poly([(box[0], box[1]), (box[2], box[1]), (box[2], box[3]), (box[0], box[3])], tone=0)
        b.frame()
        b.disc(50, 86, 19, tone=0)
        b.ring(50, 86, 18, 1.6)
        b.suit("hearts", 50, 86, 10)
        return
    for s in (-1, 1):
        b.crescent(50, 86 + s * 42, 11, side=s)
        for x in (-28, 28):
            b.star(50 + x, 86 + s * 58, 6, 8, .35, alt=True)
            b.star(50 + x, 86 + s * 24, 4, 4, .3)
    b.sun(50, 86, 10, 16, face=False, reach=2.0, alt=True)
    b.disc(50, 86, 5.5, tone=0)
    b.ring(50, 86, 27, 1.2)
    for i in range(24):
        a = TAU * i / 24
        b.disc(50 + 30.5 * math.sin(a), 86 - 30.5 * math.cos(a), .9)


@lru_cache(maxsize=64)
def printed(deck, face, title, words, emblem, number):
    b = Board()
    if face is None:
        back(b, deck)
    elif deck == "tarot":
        tarot(b, face)
    elif deck == "playing":
        playing(b, face)
    else:
        theme(b, title, words, emblem, number)
    return b.ink, b.alt


@lru_cache(maxsize=128)
def plates(key, wide, tall):
    """The print at the size it is seen: ink 0..1 and second colour 0..1"""
    return tuple(f32(im.resize((wide, tall), Image.BOX)) / 255 for im in printed(*key))


def corners(x, y, wide, tall, r):
    """Inside a rectangle with round corners?"""
    u, v = np.clip(np.abs(x) - (wide - r), 0, None), np.clip(np.abs(y) - (tall - r), 0, None)
    return u * u + v * v < r * r


TALL = W / H                                          # half width of a card whose half height is 1
FACES = tuple(TAROT)


class Printed(Solid):
    def sheet(self, scene, key, rear, r, c, size, night, curl=0.0, quiet=0.0):
        """One card: front and back. r: rotation, c: middle, size: half its height."""
        look = (f32([0, 0, 1]) @ r)
        toward = unit(scene.center + scene.m.T @ f32([0, 0, scene.distance]) - c)
        front = float(look @ toward) > 0
        n = max(int(size * scene.px * 2 * 1.35), 12)
        w = max(int(n * TALL), 8)
        ink, alt = plates(key if front else rear, w, n)
        y, x = np.meshgrid(np.linspace(1, -1, n), np.linspace(-TALL, TALL, w), indexing="ij")
        if not front:
            ink, alt = ink[:, ::-1], alt[:, ::-1]
        p = f32(np.stack([x, y, curl * (x * x * .9 + .25 * y * y)], -1)) @ r * size + c
        keep = corners(x, y, TALL, 1, .07)
        sheen = .10 * float(look @ LAMP) * (1 if front else -1)
        paper, line = (.10, .97) if night else (.80 + sheen, .04)
        level = np.clip(paper + (line - paper) * ink, 0, 1)
        second = (alt > .5) & (ink > .25)
        if not night:
            level = np.where(second, np.maximum(level, .28 if scene.ink else .6), level)
        level = level * (1 - quiet)
        printed_ = ink > .3
        for m, part in (("card", ~printed_), ("print", printed_ & ~second), ("print_alt", printed_ & second)):
            scene.add(p, shine(level), m, level, keep & part)
        edge = np.linspace(-1, 1, n)
        for s in (-1, 1):                                                            # the thickness of the card
            for q in (np.stack([0 * edge + s * TALL, edge * .95, 0 * edge], -1), np.stack([edge * TALL * .92, 0 * edge + s, 0 * edge], -1)):
                scene.add(f32(q) @ r * size + c, shine(.5 * (1 - quiet)), "card", .5 * (1 - quiet))


DECK = ("tarot", "playing", "theme")


@actor("card")
class Card(Printed):
    paints = ("card", "print", "print_alt")
    deck: str = param("tarot", "kind of card", DECK)
    arcana: str = param("the lovers", "tarot: which card", FACES)
    face: str = param("queen of hearts", "playing card: rank and suit in words, such as ace of spades, ten of hearts")
    title: str = param("us", "theme card: the headline")
    words: str = param("since: 14 feb\ncoffee: 9\npatience: 6\nlove: 10", "theme card: up to five lines. \"patience: 7\" becomes a row of ten dots, \"since: 2021\" a line of a table")
    emblem: str = param("heart", "theme card: the picture", EMBLEMS)
    number: str = param("No. 1", "theme card: the small print at the bottom")
    flipped: float = param(0.0, "0 = face up, 1 = turned over. [[actor.then]] lets it turn", limits=(-4, 4))
    night: bool = param(True, "true = light lines on a dark card, false = a white card")
    curl: float = param(.05, "how much the card is bent", limits=(-1, 1))

    def key(self):
        return (self.deck, self.arcana if self.deck == "tarot" else self.face[:40] if self.deck == "playing" else "theme", self.title[:40], self.words[:240], self.emblem, self.number[:24])

    def draw(self, scene, t):
        """size = half its height."""
        r = turn_about([0, 1, 0], np.pi * self.flipped) @ self.turn(t)
        self.sheet(scene, self.key(), (self.deck, None, "", "", "", ""), r, point(self.at), self.size, self.night, self.curl)


@actor("cards")
class Cards(Printed):
    paints = ("card", "print", "print_alt")
    deck: str = param("tarot", "tarot or playing", ("tarot", "playing"))
    arrange: str = param("falling", "falling = they rain through the frame, fan = held in a hand, wall = side by side behind everything, stack = a deck, circle = a ring",
                         ("falling", "fan", "wall", "stack", "circle"))
    count: int = param(9, "how many", limits=(1, 40))
    fall: float = param(1.1, "falling: units per second", limits=(0, 10))
    tumble: float = param(1.0, "falling: how much they turn over. circle: how fast it goes round", limits=(-5, 5))
    open: float = param(1.0, "fan: 0 = closed, 1 = spread out", limits=(0, 2))
    backs: float = param(.4, "share of the cards that show their back", limits=(0, 1))
    night: bool = param(True, "true = light lines on dark cards, false = white cards")
    quiet: float = param(0.0, "0 = full strength, .6 = steps back, for a background", limits=(0, .95))

    def draw(self, scene, t):
        """size = half the height of one card."""
        t = t * self.motion.get("speed", 1.0)
        rng = np.random.default_rng([17, self.seed])
        names = list(FACES) if self.deck == "tarot" else [f"{r} of {s}" for r in ("ace", "king", "queen", "jack", "ten", "seven") for s in SUITS]
        order = rng.permutation(len(names))
        key = lambda i: (self.deck, names[order[i % len(names)]], "", "", "", "")
        rear, at, s, whole = (self.deck, None, "", "", "", ""), point(self.at), self.size, self.turn(t)
        lay = lambda i, r, c: self.sheet(scene, key(i), rear, r, f32(c), s, self.night, .06, self.quiet)
        hidden = rng.random(self.count) < self.backs
        n, g = self.count, self.stage
        if self.arrange == "falling":
            wide, tall = g.right - g.left, g.top - g.bottom + 4 * s
            for i in range(n):
                r = np.random.default_rng([self.seed, i])
                way = r.random() + i / n + self.fall * r.uniform(.8, 1.25) * t / tall
                r2 = np.random.default_rng([self.seed, i, int(way)])
                x = g.left + wide * (.06 + .88 * ((i * .618 + r2.random() * .3) % 1)) + .4 * math.sin(t * r.uniform(.4, .9) + i)
                z = r.uniform(-3.5, -.6) if i % 3 else r.uniform(-.5, 1.4)
                a = t * self.tumble * r.uniform(.5, 1.1) * r.choice([-1, 1]) + r.random() * TAU
                spin = turn_about([.35, 1, .1], a) @ turn_about([1, 0, 0], .5 * math.sin(a * .7)) @ turn_about([0, 0, 1], r.uniform(-.7, .7) + .3 * math.sin(t * .5 + i))
                lay(int(way) * n + i, spin @ whole, [x + at[0], g.top + 2 * s - (way % 1) * tall + at[1], z + at[2]])
        elif self.arrange == "fan":
            for i in range(n):
                a = (i - (n - 1) / 2) * math.radians(13) * min(1, 7 / max(n, 1) + .25) * self.open
                r = turn_about([0, 0, 1], -a)
                c = f32([0, 1.15, 0]) @ r * s * 1.0 + f32([0, -1.15 * s, .05 * i])
                lay(i, (turn_about([0, 1, 0], np.pi) if hidden[i] else np.eye(3)) @ r @ whole, c @ whole + at)
        elif self.arrange == "wall":
            dx, dy = 2 * TALL * s * 1.12, 2 * s * 1.08
            cols, rows = int((g.right - g.left) / dx) + 2, int((g.top - g.bottom) / dy) + 2
            for i in range(cols * rows):
                u, v = i % cols, i // cols
                r = np.random.default_rng([self.seed, i])
                flip = np.pi * ((r.random() < self.backs) + smooth(0, 1, (t * .25 * self.tumble + r.random() * 9) % 9))          # now and then one turns over
                lay(i, turn_about([0, 1, 0], float(flip)) @ whole, [(u - (cols - 1) / 2) * dx + at[0] + (v % 2) * dx * .0, (v - (rows - 1) / 2) * dy + at[1], at[2] - 3])
        elif self.arrange == "stack":
            for i in range(n):
                r = np.random.default_rng([self.seed, i])
                q = turn_about([0, 0, 1], r.normal(0, .05)) @ whole
                lay(i, (turn_about([0, 1, 0], np.pi) if hidden[i] and i < n - 1 else np.eye(3)) @ q, f32([r.normal(0, .02) * s, r.normal(0, .02) * s, .05 * (i - n)]) @ whole + at)
        else:
            far = max(s * TALL * 2.2 * n / TAU, s * 1.2)
            for i in range(n):
                a = TAU * i / n + .35 * t * self.tumble
                lay(i, turn_about([0, 1, 0], a) @ turn_about([1, 0, 0], .12) @ whole, f32([far * math.sin(a), 0, far * math.cos(a) - far * .55]) @ turn_about([1, 0, 0], .22) @ whole + at)


RED = dict(print_alt=["#6a0f16", "#b3262b", "#e2615a"])
big = lambda **k: dict(dict(type="card", at=[0, .3, 0], size=5.6), **k)
add_collection("cards", {
    **{f: big(arcana=f) for f in FACES},
    "queen of hearts": big(deck="playing", face="queen of hearts", night=False, colors=RED), "ace of spades": big(deck="playing", face="ace of spades", night=False),
    "ten of hearts": big(deck="playing", face="ten of hearts", night=False, colors=RED),
    "theme card": big(deck="theme"), "moon card": big(deck="theme", title="good night", emblem="moon", words="same moon\ntwo windows", number=""),
    "a hand of cards": dict(type="cards", deck="playing", arrange="fan", at=[0, -1, 0], size=2.7, count=7, backs=0, night=False, colors=RED),
    "a deck of tarot": dict(type="cards", arrange="stack", at=[0, 0, 0], size=4.4, count=12, yaw=-32, pitch=-38),
    "ring of cards": dict(type="cards", arrange="circle", at=[0, .5, 0], size=2.3, count=9, tumble=.6),
}, "Cards", "tarot, playing cards and a card of your own")
add_collection("weather", {
    "raining tarot": dict(type="cards", arrange="falling", at=[0, 0, 0], size=1.9, count=9, quiet=.1), "raining playing cards": dict(type="cards", deck="playing", arrange="falling", at=[0, 0, 0], size=1.7, count=11, night=False, quiet=.3, colors=RED),
    "wall of tarot": dict(type="cards", arrange="wall", at=[0, 0, 0], size=2.6, quiet=.35, backs=.4), "wall of playing cards": dict(type="cards", deck="playing", arrange="wall", at=[0, 0, 0], size=2.2, quiet=.4, night=True, backs=.2),
}, "Weather and backgrounds", "what fills the frame behind the subject")
