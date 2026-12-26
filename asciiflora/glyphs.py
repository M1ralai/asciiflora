"""The glyph system: turns a density image into typeset characters.

Independent choices make a style:
  set        which characters (a named set, any string you type, or running text)
  edge       "type":  the characters ARE the shape. Every line starts and ends with a whole character at the outline;
                      nothing is drawn behind them and nothing is cut off
             "drawn": characters sit on a fixed grid, are trimmed by the outline, and a faint wash carries the form
  folds      with edge "type": lines also break where one petal overlaps another, so every petal is set on its own
  structure  0 = pick by darkness only, 1 = pick the character whose *shape* fits the spot
  mix        0 = always the best fitting character, 1 = any character; colour alone then carries the tone
  variation  how far type size may move from the base size. Tone is carried by colour and pressure, never by big jumps

Sets can differ per material, so petals can be a poem while stems are strokes.
Characters are measured in the actual font, so any string is a valid set: no hand-sorted ramps.
"""
from __future__ import annotations

from functools import lru_cache

import numpy as np
from PIL import Image, ImageDraw

from .fonts import font
from .mathx import f32

SETS = {
    "classic": " .:-=+*coaO0#%@",
    "engraving": " .'`,:;-~_=/\\|()<>^+ijltrcvxsz!?7YVTLJnuoaXZOKHA&8B%#@",
    "strokes": " .-_/\\|()'`,~",
    "botanical": " .,'`:;~-()/\\|{}&%$§*",
    "letters": " .iljtfrcvxsoeauzynkhbdpqgwmXYVTLJCUOQHNMW",
    "numerals": " .1723456908",
    "stitch": " .'×+xX",
    "dots": " .·:•●",
    "geometric": " ○◇◆□■",
    "box": " ·─│┌┐└┘├┤┬┴┼╱╲╳",
    "blocks": " ░▒▓█",
    "braille": " " + "".join(map(chr, range(0x2801, 0x2900))),      # drawn by the engine, no font needed
    "code": " .;:,=+-*/(){}[]<>_&|!#%@0x",
}


def _mask(ch, role, size, w, h):
    big = 4
    im = Image.new("L", (w * big, h * big))
    if 0x2800 <= ord(ch) <= 0x28FF:
        d, r = ImageDraw.Draw(im), w * big * .15
        for bit, (col, row) in enumerate(((0, 0), (0, 1), (0, 2), (1, 0), (1, 1), (1, 2), (0, 3), (1, 3))):
            if ord(ch) >> bit & 1:
                x, y = w * big * (.27 + .46 * col), h * big * (.14 + .24 * row)
                d.ellipse((x - r, y - r, x + r, y + r), fill=255)
        return f32(np.asarray(im.resize((w, h), Image.LANCZOS))) / 255
    ImageDraw.Draw(im).text((w * big / 2, h * big * .76), ch, font=font(role, size * big), fill=255, anchor="ms")
    return f32(np.asarray(im.resize((w, h), Image.LANCZOS))) / 255


def missing(chars, role):
    """Characters the font lacks: they would all come out as the same empty box."""
    box = _mask("\U0010FFFE", role, 20, 24, 32)
    return [c for c in chars if not c.isspace() and not 0x2800 <= ord(c) <= 0x28FF and np.abs(_mask(c, role, 20, 24, 32) - box).max() < .02]


MAX_VARIATION = .15
LEVELS = 5


class GlyphSet:
    def __init__(self, spec, role, cw, ch, variation):
        """spec: name in SETS, 'text:...' for running text, or any literal string of characters."""
        self.text = spec[5:] if spec.startswith("text:") else None
        self.w, self.h = cw, ch
        size = min(ch * .92, cw / .602)                      # a monospaced advance is about .6 em: fill the width
        if self.text is not None:
            if not self.text.strip():
                raise ValueError("a 'text:' glyph set needs some text")
            self.chars = sorted(set(self.text))
            self._require(self.chars, role)
            self.order = np.array([self.chars.index(c) for c in self.text])
            gaps = [i for i, c in enumerate(self.text) if c == " "]
            self.words = np.array([0] + [i + 1 for i in gaps if i + 1 < len(self.text) and self.text[i + 1] != " "])
        else:
            chars = "".join(dict.fromkeys(" " + SETS.get(spec, spec)))
            if spec in SETS:                               # built-in sets shrink to what the font has
                gone = missing(chars, role)
                chars = "".join(c for c in chars if c not in gone)
            else:
                self._require(chars, role)
            if len(chars) < 2:
                raise ValueError(f"glyph set {spec!r} has no visible characters")
            self.chars = chars
        # the same characters in a few nearly equal sizes: (level, character, h, w)
        self.masks = np.stack([np.stack([_mask(c, role, size * (1 + variation * k), cw, ch) for c in self.chars])
                               for k in np.linspace(-1, 1, LEVELS)])
        if self.text is None:
            # shape descriptor: the glyph as the raster sees it (half resolution), slightly softened
            small = self.masks[LEVELS // 2].reshape(len(self.chars), ch // 2, 2, cw // 2, 2).mean((2, 4))
            p = np.pad(small, ((0, 0), (1, 1), (1, 1)), mode="constant")
            small = (p[:, 1:-1, 1:-1] * 4 + p[:, :-2, 1:-1] + p[:, 2:, 1:-1] + p[:, 1:-1, :-2] + p[:, 1:-1, 2:]) / 8
            self.peak = np.sort(small.mean((1, 2)))[-max(1, len(self.chars) // 12):].mean()
            self.flat = f32(small.reshape(len(self.chars), -1))
            self.norm = (self.flat ** 2).sum(1)
            self.mean = self.flat.mean(1)

    @staticmethod
    def _require(chars, role):
        gone = missing(chars, role)
        if gone:
            raise ValueError(f"font {role!r} has no glyph for {' '.join(gone)}: remove them or set glyphs.font to a font file that has them")

    def pick(self, patch, row, run, place, structure, mix, jitter, whole):
        """patch (n, sub-pixels) of wanted density; row, run, place (n,): line, stretch within the line, position in it. -> masks (n, h, w)."""
        mean = patch.mean(1)
        level = np.clip(np.rint((mean + (jitter - .5) * .35) * (LEVELS - 1)), 0, LEVELS - 1).astype(int)
        if self.text is not None:
            first = self.words[(row * 7 + run * 4) % len(self.words)] if whole else row * 97       # lines open with a whole word
            return self.masks[level, self.order[(first + place) % len(self.order)]]
        want = mean * self.peak * 1.05
        shape = (patch - mean[:, None]) * self.peak * 2.2 * structure
        # error = tone mismatch (strong) + shape mismatch
        tone = (want[:, None] - self.mean[None]) ** 2 * patch.shape[1] * (1 + 5 * (1 - structure))
        bend = -2 * shape @ (self.flat - self.mean[:, None]).T + structure * (self.norm - self.mean ** 2 * patch.shape[1])[None] * .55
        cost = tone + bend + _dice(len(self.chars))[(row * 131 + place * 17) % 997] * (.01 + .9 * mix * mix) * self.peak
        if whole:
            cost[:, 0] = np.inf                            # inside the shape there is always a character, never a hole
        return self.masks[level, cost.argmin(1)]


@lru_cache(maxsize=64)
def _dice(n):
    """Fixed random numbers per place, so the mix does not boil from frame to frame."""
    return f32(np.random.default_rng(4).random((997, n)))


def _runs(on, label):
    """Stretches of equal label where on. -> row, start, end (exclusive), label"""
    key = np.where(on, label + 1, 0).astype(np.int16)
    edge = np.diff(np.pad(key, ((0, 0), (1, 1))), axis=1) != 0
    r, x = np.nonzero(edge)
    same = r[:-1] == r[1:]
    r, a, b = r[:-1][same], x[:-1][same], x[1:][same]
    k = key[r, a]
    return r[k > 0], a[k > 0], b[k > 0], k[k > 0] - 1


def _absorb(r, a, b, k, least):
    """Stretches too narrow for one character join the stretch they touch, so nothing has to overlap or be cut."""
    keep, end = [], b.copy()
    start = a.copy()
    for i in np.arange(len(r)):
        if end[i] - start[i] < least:
            if keep and r[keep[-1]] == r[i] and start[i] - end[keep[-1]] <= 1:
                end[keep[-1]] = end[i]
                continue
            if i + 1 < len(r) and r[i + 1] == r[i] and start[i + 1] - end[i] <= 1:
                start[i + 1] = start[i]
                continue
        keep.append(i)
    keep = np.array(keep, int)
    return r[keep], start[keep], end[keep], k[keep]


class Typesetter:
    def __init__(self, width, height, cell=(6, 10), sets=None, structure=.8, edge="type", folds=True, mix=.45, variation=.06, font="mono", seed=0):
        cw, ch = cell
        if cw % 2 or ch % 2 or cw < 4 or ch < 4:
            raise ValueError("cell sizes must be even numbers, 4 or more")
        if edge not in ("type", "drawn"):
            raise ValueError(f"edge must be 'type' or 'drawn', got {edge!r}")
        if not 0 <= variation <= MAX_VARIATION:
            raise ValueError(f"variation must be between 0 and {MAX_VARIATION}: larger jumps in type size look like noise")
        self.W, self.H, self.cw, self.ch = width, height, cw, ch
        self.cols, self.rows = -(-width // cw), -(-height // ch)
        self.sub = (self.cols * cw // 2, self.rows * ch // 2)          # raster size (w, h): square pixels of 2x2 px
        if not 0 <= mix <= 1:
            raise ValueError("mix must be between 0 and 1")
        self.structure, self.edge, self.folds, self.mix = structure, edge, folds, mix
        built = {spec: GlyphSet(spec, font, cw, ch, variation) for spec in dict.fromkeys(sets.values())}
        self.sets = {m: built[spec] for m, spec in sets.items()}
        self.noise = f32(np.random.default_rng(seed + 9).random((self.rows, self.cols + 2)))
        self.veil = f32(np.random.default_rng(seed).random((self.rows, self.cols + 2)))

    def _place(self, cover, mat, line):
        """Where characters go. -> row, x in pixels, stretch within the line, position in it, material"""
        sh, sw = self.ch // 2, self.cw // 2
        if self.edge == "drawn":
            on = cover.reshape(self.rows, sh, self.cols, sw).mean((1, 3)) > .02
            m = mat.reshape(self.rows, sh, self.cols, sw).max((1, 3))
            r, c = np.nonzero(on)
            return r, c * self.cw, 0 * c, c, m[r, c]
        band = cover.reshape(self.rows, sh, -1).mean(1)
        lines = mat.reshape(self.rows, sh, -1)
        m = lines[:, sh // 2]
        m = np.where(m < 0, lines.max(1), m)
        on = band >= .5
        if self.folds:                                     # line marks the near side of an overlap: a new petal starts there
            fold = line.reshape(self.rows, sh, -1).mean(1) > .45
            on &= ~(fold & ~np.pad(fold, ((0, 0), (1, 0)))[:, :-1])
        r, a, b, k = _runs(on, m)
        r, a, b, k = _absorb(r, a, b, k, sw)
        long = b - a
        ok = long >= max(1, sw * .34)
        r, a, long, k = r[ok], a[ok], long[ok], k[ok]
        n = np.maximum(1, long // sw)                      # only as many characters as fit whole
        first = np.r_[True, r[1:] != r[:-1]] if len(r) else np.zeros(0, bool)
        run = np.arange(len(r)) - np.maximum.accumulate(np.where(first, np.arange(len(r)), 0)) if len(r) else r
        which = np.repeat(np.arange(len(n)), n)
        place = np.arange(n.sum()) - np.repeat(np.cumsum(n) - n, n)
        # first character starts at the outline, last one ends at it; the slack is shared like in justified text
        step = np.where(n > 1, (long - sw) / np.maximum(n - 1, 1), 0)
        x = np.where(n > 1, a, a + (long - sw) / 2)[which] + place * step[which]
        x = np.clip(np.rint(x * 2).astype(int), 0, self.cols * self.cw - self.cw)
        out = r[which], x, run[which], place, k[which]
        while True:                                        # a character never covers part of another one
            hit = np.r_[False, (out[0][1:] == out[0][:-1]) & (out[1][1:] - out[1][:-1] < self.cw)] if len(out[0]) else np.zeros(0, bool)
            if not hit.any():
                return out
            hit[1:] &= ~hit[:-1]
            out = tuple(v[~hit] for v in out)

    def set(self, density, colour, cover, mat, line, names, presence=1.0):
        """Raster buffers -> ink (H, W) 0..1 and colour (H, W, 3), plus statistics for review."""
        sh, sw, whole = self.ch // 2, self.cw // 2, self.edge == "type"
        ink = np.zeros((self.rows * self.ch, self.cols * self.cw), np.float32)
        paint = np.zeros((*ink.shape, 3), np.float32)
        row, x, run, place, kind = self._place(cover, mat, line)
        if not len(row):
            return ink[:self.H, :self.W], paint[:self.H, :self.W], dict(characters=0)
        yy = (row * sh)[:, None, None] + np.arange(sh)[None, :, None]
        xx = np.clip((x // 2)[:, None, None] + np.arange(sw)[None, None], 0, cover.shape[1] - 1)
        c = cover[yy, xx]
        share = np.maximum(c.sum((1, 2)), 1e-3)
        d = density[yy, xx]
        mean = d.sum((1, 2)) / share
        hue = (colour[yy, xx] * c[..., None]).sum((1, 2)) / share[:, None]
        if whole:                                          # judge the tone by the shape only, so edge characters stay complete
            d = np.where(c > 0, d, mean[:, None, None])
        else:
            mean = d.mean((1, 2))
        d = d.reshape(len(row), -1)
        press = .20 + .80 * np.clip(mean, 0, 1) if whole else .40 + .60 * np.clip(mean, 0, 1) ** .7
        if presence < 1:
            v = self.veil[row, np.clip(x // self.cw, 0, self.cols)] * .75
            press = press * np.clip((presence - v) / .25, 0, 1)
        jitter = self.noise[row, np.clip(place, 0, self.cols)]
        tiles = np.zeros((len(row), self.ch, self.cw), np.float32)
        for i, name in enumerate(names):
            sel = np.flatnonzero(kind == i)
            if len(sel):
                gs = self.sets.get(name) or self.sets["default"]
                tiles[sel] = gs.pick(d[sel], row[sel], run[sel], place[sel], self.structure, self.mix, jitter[sel], whole)
        tiles *= press[:, None, None]
        Y = (row * self.ch)[:, None, None] + np.arange(self.ch)[None, :, None]
        X = np.clip(x[:, None, None] + np.arange(self.cw)[None, None], 0, ink.shape[1] - 1)
        ink[Y, X] = np.maximum(ink[Y, X], tiles)
        paint[Y, X] = hue[:, None, None]
        stats = dict(characters=len(row), tones=mean)
        return ink[:self.H, :self.W], paint[:self.H, :self.W], stats
