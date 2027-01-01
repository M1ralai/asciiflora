"""Plain text: a picture without colour that can be copied and pasted.

The coloured pictures choose every character by itself, whichever looks most like its piece of the picture. Without colour that falls apart. So here
every cell first gets its properties: how much of a line runs through it, which way, where in the cell, on which side the subject lies, how dark the
place is and what it is made of (properties). Then a table says which character that is (letters): an upright edge is a bracket, a slanting one a slash,
the heart of a flower a mass of @. Lines are the outline and the borders between two petals.

    piece = Piece("examples/three/piece.toml")
    print(text(piece, 8, columns=40))"""
import numpy as np

from .mathx import blur, f32
from .scene import Scene

#          flat, slightly slanting: high, in the middle, low in the cell         slanting: rising, falling      upright: subject on the right, on the left, neither
STROKES = (('"', "-", "_"), ("'", "-", "."), ("/", "\\"), ("(", ")", "|"))
MASS = ("@", "o")                                                    # the heart of a flower where it is full, and where only threads stand
SHADES = {                                                           # what fills a place without a line: up to this darkness, this character. Two or three steps, or the eye sees noise
    "none": ((9, " "),),
    "light": ((.80, " "), (.93, "."), (9, ":")),
    "soft": ((.66, " "), (.84, "."), (.95, ":"), (9, "%")),
    "wing": ((.55, " "), (.78, "."), (.90, ":"), (9, "%")),
    "dark": ((.70, " "), (.86, ":"), (9, "#")),
}


class Drawn(Scene):
    """A scene that also remembers which part every point belongs to. Whoever hands over a stack of surfaces (petals x rows x columns) hands over as many parts."""

    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.owners, self.count = [], 0

    def add(self, pos, nrm, material, tone, keep=None):
        pos, before = f32(pos), len(self.parts)
        n = len(pos) if pos.ndim == 4 else 1
        part = np.broadcast_to(self.count + (np.arange(n)[:, None, None] if n > 1 else 0), pos.shape[:-1]).ravel()
        if keep is not None:
            part = part[np.broadcast_to(keep, part.shape if np.ndim(keep) == 1 else np.shape(keep)).ravel()]
        super().add(pos, nrm, material, tone, keep)
        if len(self.parts) > before:
            self.owners.append(part if len(part) == len(self.parts[-1][0]) else np.full(len(self.parts[-1][0]), self.count))         # while something surfaces only some of its points are there
            self.count += n

    def resolve(self, light):
        b = super().resolve(light)
        owners = np.concatenate(self.owners) if self.owners else np.zeros(0, int)
        return {**b, "part": np.where(b["cover"] > 0, owners[b["who"]] if len(owners) else 0, -1)}


def look(piece, t):
    """-> the buffers of the picture at time t, with the parts"""
    scene, palette = piece.view(t, Drawn), dict(piece.look["materials"])
    for a in piece.actors:
        piece._show(scene, a, t, palette)
    return {**scene.resolve(piece.look["light"]), "names": list(piece.names)}


def properties(b, columns, thin=1.0, tall=2.0):
    """What every cell of a grid this many columns wide knows about its place. thin: a petal narrower than this many characters gets no border of its own, it only makes its place darker.
    tall: a character is so many times as tall as it is wide. -> arrays (rows, columns)"""
    there = b["cover"] > 0
    ys, xs = np.nonzero(there)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    cw = (x1 - x0) / columns
    ch, rows = tall * cw, max(1, int(np.ceil((y1 - y0) / (tall * cw) - .15)))
    pad = int(ch * 1.5) + 2

    def cut(a, outside=0):
        return np.pad(a[y0:y1, x0:x1], ((pad, pad + int(ch)), (pad, pad)), constant_values=outside).astype(np.float32)
    of = lambda name: (b["mat"] == b["names"].index(name)) & there if name in b["names"] else np.zeros_like(there)
    cover, rim, heart, stem = cut(there), cut(b["rim"]), cut(of("core")), cut(of("stem"))

    # the border between two petals, from both sides one pixel wide. The heart is one part and a mass: it has no border
    part = b["part"].copy()
    whole = part.max() + 1
    part[of("core")] = whole
    part = cut(part, -1).astype(int)
    n = whole + 2                                                    # the last one stands for the ground (-1)
    size, rims, beside = np.bincount(part[part >= 0], minlength=n), np.zeros(n), []
    for axis in (0, 1):
        other = np.roll(part, -1, axis)
        edge = part != other
        beside.append((other, edge))
        rims += np.bincount(part[edge & (part >= 0)], minlength=n) + np.bincount(other[edge & (other >= 0)], minlength=n)
    wide = 2 * size / np.maximum(rims, 1) / cw >= thin
    wide[-1], inner = False, np.zeros_like(cover)
    for other, edge in beside:
        inner = np.maximum(inner, edge & (part >= 0) & (other >= 0) & (wide[part] | wide[other]) & (part != whole) & (other != whole))
    crowd = ((part >= 0) & ~wide[part]).astype(np.float32)

    shown = np.clip(b["light"] * (.45 + .75 * b["tone"]), 0, 1.3)
    lo, hi = np.percentile(shown[there], [3, 97])
    dark = cut((1 - np.clip((shown - lo) / (hi - lo + 1e-6), 0, 1)) * there)
    line = np.maximum(rim, inner)

    # sums over every cell, so that no loop runs over pixels. A line is measured a little beyond its cell, or its ends point anywhere
    h, w = line.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float64) / cw
    left, top = pad + np.arange(columns + 1) * cw, pad + np.arange(rows + 1) * ch

    def total(a, l=0., t=0., r=0., d=0.):
        s = np.pad(a.astype(np.float64).cumsum(0).cumsum(1), ((1, 0), (1, 0)))
        at = lambda v, most: np.clip(np.rint(v).astype(int), 0, most)
        xa, xb, ya, yb = at(left[:-1] - l * cw, w), at(left[1:] + r * cw, w), at(top[:-1] - t * cw, h), at(top[1:] + d * cw, h)
        return s[yb][:, xb] - s[ya][:, xb] - s[yb][:, xa] + s[ya][:, xa]
    beyond, area = (.22,) * 4, cw * ch
    m = np.maximum(total(line, *beyond), 1e-9)
    mx, my = total(line * xx, *beyond) / m, total(line * yy, *beyond) / m
    sxx, syy, sxy = total(line * xx * xx, *beyond) / m - mx * mx, total(line * yy * yy, *beyond) / m - my * my, total(line * xx * yy, *beyond) / m - mx * my
    r, c = np.mgrid[0:rows, 0:columns]
    full = np.maximum(total(cover), 1)
    return dict(
        line=total(line) / cw, edge=total(rim) / cw,                  # length of all lines and of the outline in the cell, in characters
        angle=-np.degrees(.5 * np.arctan2(2 * sxy, sxx - syy)),       # 0 lies flat, 90 stands, positive rises to the right
        straight=np.sqrt((sxx - syy) ** 2 + 4 * sxy ** 2) / np.maximum(sxx + syy, 1e-9),
        x=mx - (pad / cw + c + .5), y=my - (pad / cw + (r + .5) * tall),                                                # the middle of the line, from the middle of the cell, in characters
        side=(total(cover, -.5, 0, .5, 0) - total(cover, .5, 0, -.5, 0)) / area,                                        # positive: the subject lies on the right
        below=(total(cover, 0, -tall / 2, 0, tall / 2) - total(cover, 0, tall / 2, 0, -tall / 2)) / area,
        cover=total(cover) / area, dark=total(dark) / full, crowd=total(crowd) / full, heart=total(heart) / area, stem=total(stem) / area)


def _single(p, on):
    """One stroke, one character: a line that touches two cells belongs to the one that holds more of it."""
    rows, columns = on.shape
    steep, a = np.abs(p["angle"]), p["angle"]
    for r, c in zip(*np.nonzero(on)):
        stands, lies = steep[r, c] >= 37, steep[r, c] <= 24
        for dr, dc in ((0, -1), (0, 1)) if stands else ((-1, 0), (1, 0)) if lies else ():
            y, x = r + dr, c + dc
            if not (0 <= y < rows and 0 <= x < columns and on[y, x]):
                continue
            if stands:
                near = abs(x + p["x"][y, x] - c - p["x"][r, c]) < (.78 if steep[r, c] >= 60 else 1.05)
                same = steep[y, x] >= 37 and abs(steep[y, x] - steep[r, c]) < 40 and (a[y, x] * a[r, c] > 0 or steep[r, c] >= 70)
            else:
                near = abs(2 * y + p["y"][y, x] - 2 * r - p["y"][r, c]) < 1.1
                same = steep[y, x] <= 24
            if near and same and (p["line"][y, x], y, x) > (p["line"][r, c], r, c):
                on[r, c] = False
                break
    return on


def _stroke(p, r, c, on):
    """-> the character for the line in this cell"""
    flat, tilted, slant, upright = STROKES
    a, y, side, below, edge = (p[k][r, c] for k in ("angle", "y", "side", "below", "edge"))
    steep = abs(a)
    if p["straight"][r, c] < .38:                                     # a corner or a tip: a dot that leans towards the subject
        return "." if below > .12 else "'" if below < -.12 else "(" if side > .2 else ")" if side < -.2 else "+"
    if steep <= 14:
        return flat[0 if y < -.62 else 1 if y < .45 else 2]
    if steep <= 36:
        return tilted[0 if y < -.3 else 1 if y < .3 else 2]
    if steep <= 67:
        return slant[int(a < 0)]
    rows = len(p["angle"])
    stiff = steep >= 83 and all(0 <= k < rows and abs(p["angle"][k, c]) >= 78 and on[k, c] for k in (r - 1, r + 1))
    return upright[2] if stiff or edge <= .35 or abs(side) <= .25 else upright[int(side < 0)]


def _stems(p, g, most=2.6):
    """A stem not much thicker than a letter is one stroke in its own direction instead of two borders. g: the grid, one row lower than p"""
    stem = p["stem"]
    rows, columns = stem.shape
    runs = []
    for row in stem:
        on = np.flatnonzero(np.diff(np.r_[0, row > .10, 0]))
        runs.append([((row[a:b] * (np.arange(a, b) + .5)).sum() / row[a:b].sum(), row[a:b].sum(), a, b) for a, b in zip(on[::2], on[1::2]) if row[a:b].sum() > .3])
    for r, here in enumerate(runs):
        for x, thick, a, b in here:
            if thick > most:
                continue
            ends = [min((abs(v[0] - x), v[0]) for v in runs[k]) if 0 <= k < rows and runs[k] else (9, 0) for k in (r - 1, r + 1)]
            drift = (ends[1][1] - ends[0][1]) / 2 if max(e[0] for e in ends) < 2.2 else 0
            for c in range(a, b):
                if p["cover"][r, c] <= 1.05 * stem[r, c] + .12:
                    g[r + 1, c] = " "
            g[r + 1, min(columns - 1, int(x))] = "/" if drift < -.45 else "\\" if drift > .45 else "|"


def letters(p, shades="soft"):
    """The table: properties -> the picture as text, without spaces at the ends of its lines."""
    rows, columns = p["line"].shape
    on = _single(p, (p["line"] >= .62) & (p["heart"] <= .16))
    strokes = on.copy()
    strokes[:] = p["line"] >= .62
    g, kind = np.full((rows + 1, columns), " "), np.zeros((rows + 1, columns), int)                        # one row more on top: a line along the upper edge of a cell is the underscore of the row above
    for r in range(rows):
        for c in range(columns):
            if on[r, c]:
                ch, outline = _stroke(p, r, c, strokes), p["edge"][r, c] > .35
                if ch == STROKES[0][0] and not kind[r, c] and g[r, c] == " ":
                    g[r, c], kind[r, c] = "_", 2
                else:
                    g[r + 1, c], kind[r + 1, c] = ch, 2 if outline else 1
                    continue
            if p["cover"][r, c] > .55 and not kind[r + 1, c]:
                heart = p["heart"][r, c]
                g[r + 1, c] = MASS[0] if heart > .5 else MASS[1] if heart > .16 else next(ch for most, ch in SHADES[shades] if p["dark"][r, c] + .3 * p["crowd"][r, c] < most)
    for r, c in zip(*np.nonzero(kind == 1)):                          # an inner stroke that touches no other one is a speck
        if np.count_nonzero(kind[max(0, r - 1):r + 2, max(0, c - 1):c + 2]) == 1:
            g[r, c], kind[r, c] = " ", 0
    _stems(p, g)
    lines = ["".join(row).rstrip() for row in g]
    while lines and not lines[0]:
        lines.pop(0)
    while lines and not lines[-1]:
        lines.pop()
    indent = min((len(x) - len(x.lstrip()) for x in lines if x), default=0)
    return "\n".join(x[indent:] for x in lines)


def text(piece, t, columns=40, shades="soft", thin=1.0):
    """A piece at time t as plain text, this many characters wide at most. Draw it large (scale of the Piece): a cell needs about 14 pixels to know which way a line runs."""
    return letters(properties(look(piece, t), columns, thin), shades)
