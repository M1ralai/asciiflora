"""Plain text drawn by rules (asciiflora/pen.py), and the flowers that can be copied from the site."""
import glob
import json
import os
import sys
import unittest

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [ROOT, os.path.join(ROOT, "site")]
import plain  # noqa: E402

from asciiflora import pen  # noqa: E402


def picture(inside, parts=None):
    """Buffers as the engine makes them, for a shape given as a mask."""
    cover = np.pad(inside, 4).astype(np.float32)
    beside = np.minimum.reduce([np.roll(cover, s, a) for a in (0, 1) for s in (1, -1)])
    part = np.where(cover > 0, np.pad(parts, 4) if parts is not None else 0, -1)
    return dict(cover=cover, rim=(1 - beside) * cover, part=part, light=cover, tone=cover, mat=np.where(cover > 0, 0, -1), names=["petal", "core", "stem"])


def drawn(inside, columns, **k):
    return pen.letters(pen.properties(picture(inside, **k), columns), "none").split("\n")


class Rules(unittest.TestCase):
    """A property has its character: the table of the pen."""
    size = 320

    def test_a_box(self):
        lines = drawn(np.ones((self.size, self.size), bool), 20)
        self.assertEqual({line[0] + line[-1] for line in lines[3:-2]}, {"||"})
        self.assertEqual(set(lines[0].strip()), {"_"})                                         # a line along the top of a cell is the underscore of the row above
        self.assertEqual(set(lines[-1][1:-1]), {"_"})
        self.assertEqual({line[1:-1].strip() for line in lines[1:-1]}, {""})                   # without shades a place without a line stays empty

    def test_a_disc(self):
        """Round means brackets, and they open towards the disc."""
        y, x = np.mgrid[0:self.size, 0:self.size] - self.size / 2 + .5
        lines = [line.strip() for line in drawn(x * x + y * y < (self.size / 2) ** 2, 12)]
        self.assertEqual([line[0] + line[-1] for line in lines[2:-1]], ["/\\", "()", "()", "\\/"])
        self.assertLessEqual(set("".join(lines)), set(" ()/\\_'."))

    def test_slashes(self):
        y, x = np.mgrid[0:self.size, 0:self.size]
        rises, falls = ("".join(drawn(band, 20)) for band in (abs(x + y - self.size) < 110, abs(x - y) < 110))
        self.assertGreater(rises.count("/"), 10)
        self.assertGreater(falls.count("\\"), 10)
        self.assertEqual((rises.count("\\"), falls.count("/")), (0, 0))

    def test_petals_have_borders(self):
        whole = np.ones((self.size, self.size), bool)
        half = (np.mgrid[0:self.size, 0:self.size][1] > self.size * .46).astype(int)
        self.assertEqual({line[1:-1].strip() for line in drawn(whole, 11)[2:-2]}, {""})
        self.assertEqual({line[1:-1].strip() for line in drawn(whole, 11, parts=half)[2:-2]}, {"|"})

    def test_which_petal(self):
        """Whoever hands over a stack of surfaces hands over as many parts."""
        scene = pen.Drawn(40, 40)
        one = np.zeros((3, 5, 5, 3), np.float32) + np.mgrid[-2:3, -2:3].transpose(1, 2, 0)[None, :, :, [0, 1, 0]] * [1, 1, 0] + np.array([-3, 0, 3])[:, None, None, None] * [1, 0, 0]
        scene.add(one, [0, 0, 1], "petal", .5)
        scene.add(one[0] + [0, 3, 0], [0, 0, 1], "leaf", .5, one[0][..., 0] > -4)
        b = scene.resolve(dict(key=[0, 0, 1], ambient=.5, diffuse=.5, through=0, shadow=0, occlusion=0))
        self.assertEqual(set(b["part"][b["cover"] > 0]), {0, 1, 2, 3})
        self.assertEqual(set(b["part"][b["cover"] == 0]), {-1})


class Gallery(unittest.TestCase):
    """What somebody copies has to arrive as it was."""
    files = sorted(glob.glob(os.path.join(plain.OUT, "*.txt")))

    def test_everything_is_there(self):
        import build
        self.assertEqual({os.path.basename(f)[:-4] for f in self.files}, {f"{name}-{n}" for name in plain.DRAWN for n in plain.SIZES})
        self.assertEqual(set(build.PLAIN), set(plain.DRAWN))
        for places in build.PLACES.values():
            self.assertEqual(tuple(places[1]), plain.SIZES)

    def test_plain_characters_that_fit(self):
        for path in self.files:
            with open(path, encoding="utf-8") as f:
                lines = f.read().rstrip("\n").split("\n")
            most = int(path.rsplit("-", 1)[1][:-4])
            self.assertTrue(.9 * most <= max(map(len, lines)) <= most, path)
            self.assertTrue(all(" " <= c <= "~" and c != "`" for line in lines for c in line), path)          # a backtick would end the block of a message
            self.assertEqual([line for line in lines if line != line.rstrip()], [], path)
            self.assertTrue(lines[0].strip() and min(len(line) - len(line.lstrip()) for line in lines if line) == 0, path)

    def test_the_engine_still_draws_them(self):
        """Touched up by hand here and there, but still what the pen draws."""
        for name, n in (("daisy", 40), ("butterfly", 24), ("lily", 60)):
            with open(plain.file(name, n), encoding="utf-8") as f:
                kept = f.read().rstrip("\n").split("\n")
            now = plain.draw(name, n).split("\n")
            same = sum(a == b for a, b in zip(now, kept))
            self.assertGreater(same, .7 * len(kept), f"{name}-{n}")


if __name__ == "__main__":
    unittest.main()
