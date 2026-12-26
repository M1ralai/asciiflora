"""[scroll]: text that runs behind the subject, by default the source code of the engine that draws it.

A layer between the ground and the characters. It fades out with a gradient and leaves room for the subject.
"""
from __future__ import annotations

import glob
import math
import os
import re
from functools import lru_cache

import numpy as np
from PIL import Image, ImageDraw

from .fonts import font
from .mathx import blur, f32, rgb, span

HERE = os.path.dirname(os.path.abspath(__file__))
FIRST = ("actors/flora.py", "scene.py", "glyphs.py", "timeline.py", "actors/base.py")          # the most telling files run first
SIDES = ("bottom", "top", "left", "right")
OPTIONS = dict(
    show=(False, "true = text runs behind the subject"),
    text=("engine", "engine = the source code of glyphgarden, piece = this piece.toml, a file next to the piece, or your own words"),
    side=("bottom", "the side it comes from: bottom, top, left or right. It fades out towards the opposite side"),
    cover=(.6, "share of the frame it reaches into, 0..1"),
    fade=(.7, "share of that area in which it dissolves, 0 = hard edge .. 1 = one long gradient"),
    opacity=(.34, "strength, 0..1"),
    speed=(45.0, "pixels per second upwards, negative = downwards, 0 = stands still"),
    size=(19, "type size in pixels"),
    leading=(1.5, "line height"),
    margin=(.06, "empty space on the left, share of the width"),
    font=("mono", "font role or path to a font file"),
    color=("", "like '#8fa3af'; empty = the text colour of the look"),
    start=(0, "line to begin with"),
    enter=([0.0, 1.5], "[start, end] seconds in which it surfaces"),
)
WORDS = re.compile(r"\s*(def|class|return|for|if|elif|else|while|with|from|import|yield|raise|@|\[)")


class Scroll:
    def __init__(self, o, folder, own, width, height, ink):
        for k, low, high in (("cover", 0, 1), ("fade", 0, 1), ("opacity", 0, 1), ("size", 6, 400), ("leading", .8, 5), ("margin", 0, .9)):
            if not low <= o[k] <= high:
                raise ValueError(f"scroll.{k} must be between {low} and {high}, got {o[k]!r}")
        if o["side"] not in SIDES:
            raise ValueError(f"scroll.side: {o['side']!r} is not one of {', '.join(SIDES)}")
        if o["color"] and not re.fullmatch("#[0-9a-fA-F]{6}", o["color"]):
            raise ValueError(f"scroll.color must look like '#8fa3af', got {o['color']!r}")
        self.o, self.w, self.h = o, width, height
        self.ink = rgb(o["color"] or ink)
        self.lines = self._read(o["text"], folder, own)
        self.pitch = max(1, round(o["size"] * o["leading"]))
        self.type = font(o["font"], o["size"])
        self.row = lru_cache(maxsize=4 * height // self.pitch + 8)(self._row)
        # the gradient: 1 at the side the text comes from, 0 where it has dissolved
        n = height if o["side"] in ("bottom", "top") else width
        away = np.linspace(0, 1, n) / max(o["cover"], 1e-6)
        g = np.clip((1 - away) / max(o["fade"], 1e-6), 0, 1) if o["fade"] > 0 else (away <= 1) * 1.0
        g = g * g * (3 - 2 * g)
        if o["side"] in ("bottom", "right"):
            g = g[::-1]
        self.captions = []
        self.gradient = f32(g[:, None] if o["side"] in ("bottom", "top") else g[None, :]) * o["opacity"]

    def make_room(self, box, enter):
        """Keep the text away from a caption. box: x0, y0, x1, y1 in pixels."""
        m = np.zeros((-(-self.h // 2), -(-self.w // 2), 1), np.float32)
        x0, y0, x1, y1 = (max(0, int(v / 2)) for v in box)
        m[y0:y1, x0:x1] = 1
        self.captions.append((blur(m, 8)[..., 0], enter))

    @staticmethod
    def _read(text, folder, own):
        if text == "engine":
            found = [os.path.relpath(p, HERE).replace(os.sep, "/") for p in glob.glob(os.path.join(HERE, "**", "*.py"), recursive=True)]
            paths = [os.path.join(HERE, p) for p in sorted(found, key=lambda p: (FIRST.index(p) if p in FIRST else len(FIRST), p))]
        elif text == "piece":
            paths = [own]
        elif os.path.isfile(os.path.join(folder, text)):
            paths = [os.path.join(folder, text)]
        elif re.search(r"\s", text):
            paths = []
        else:
            raise ValueError(f"scroll.text: no file {text!r} next to the piece. Use engine, piece, a file, or a sentence")
        whole = text
        if paths:
            parts = []
            for p in paths:
                with open(p, encoding="utf-8", errors="replace") as f:
                    parts.append(f.read().strip("\n"))
            whole = "\n\n\n".join(parts)
        lines = [ln.rstrip() for ln in whole.expandtabs(4).split("\n")]
        if not any(lines):
            raise ValueError("scroll.text is empty")
        return lines

    def _row(self, i):
        """One line of text as an image. Comments step back, keywords come forward a little."""
        line = self.lines[i]
        im = Image.new("L", (self.w, self.pitch))
        if line:
            tone = 135 if line.lstrip().startswith(("#", '"""')) else 255 if WORDS.match(line) else 200
            ImageDraw.Draw(im).text((self.o["margin"] * self.w, self.pitch * .76), line, font=self.type, fill=tone, anchor="ls")
        return f32(np.asarray(im)) / 255

    def draw(self, img, t, cover, amount, left):
        """img with the text on it. cover: where the subject is, at half resolution. left: 1, falls to 0 during the ending."""
        here = span(t, *self.o["enter"]) * left
        if here <= 0 or self.o["cover"] <= 0:
            return img
        top = self.o["start"] * self.pitch + round(self.o["speed"] * t)
        first, off = divmod(top, self.pitch)
        rows = math.ceil((self.h + off) / self.pitch)
        a = np.concatenate([self.row((first + k) % len(self.lines)) for k in range(rows)])[off:off + self.h] * self.gradient * here
        room = np.clip(blur(f32(cover > 0)[..., None], 3)[..., 0] * 4.5, 0, 1)                  # quiet space around the subject
        room = room * amount
        for mask, enter in self.captions:
            room = np.maximum(room, mask[:room.shape[0], :room.shape[1]] * span(t, *enter))
        a = a * (1 - room.repeat(2, 0).repeat(2, 1)[:self.h, :self.w])
        return img + (self.ink - img) * a[..., None]
