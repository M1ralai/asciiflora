import glob
import os
import re
import tempfile
import unittest

import numpy as np

from glyphgarden.actors import ACTORS
from glyphgarden.actors.flora import SPECIES
from glyphgarden.cli import main
from glyphgarden.glyphs import SETS
from glyphgarden.looks import LOOKS
from glyphgarden.piece import Piece, PieceError

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SMALL = '[piece]\nseconds = 4\nwidth = 216\nheight = 384\n[opening]\nmode = "none"\n'
FLOWER = '[[actor]]\ntype = "flower"\nenter = [0, 1]\n'


def piece(text, extra=None):
    tmp = tempfile.mkdtemp()
    for name, body in (extra or {}).items():
        with open(os.path.join(tmp, name), "w") as f:
            f.write(body)
    with open(os.path.join(tmp, "piece.toml"), "w", encoding="utf-8") as f:
        f.write(text)
    return Piece(tmp)


def drawn(p, t=2):
    stats = {}
    p.frame(t, stats)
    return float(stats["ink"].sum())


class Engine(unittest.TestCase):
    def test_examples_are_valid(self):
        found = glob.glob(os.path.join(ROOT, "examples", "*", "piece.toml"))
        self.assertTrue(found)
        for path in found:
            with self.subTest(path):
                Piece(path)

    def test_every_look_glyph_set_and_species_draws(self):
        for look in LOOKS:
            with self.subTest(look=look):
                self.assertGreater(drawn(piece(SMALL + f'[look]\nname = "{look}"\n' + FLOWER)), 50)
        for name in SETS:
            with self.subTest(set=name):
                self.assertGreater(drawn(piece(SMALL + f'[glyphs]\nset = "{name}"\n' + FLOWER)), 50)
        for name in SPECIES:
            with self.subTest(species=name):
                self.assertGreater(drawn(piece(SMALL + FLOWER + f'species = "{name}"\n')), 50)

    def test_every_actor_draws_with_defaults(self):
        for name in ACTORS:
            with self.subTest(name):
                self.assertGreater(drawn(piece(SMALL + f'[[actor]]\ntype = "{name}"\nenter = [0, 1]\n')), 1)

    def test_frames_are_deterministic(self):
        a, b = (piece(SMALL + FLOWER).frame(1.5) for _ in range(2))
        self.assertTrue(np.array_equal(a, b))

    def test_custom_characters_and_text(self):
        glyphs = '[glyphs]\nset = "·•○●"\nedge = "drawn"\n[glyphs.materials]\npetal = "text:İyi ki varsın . "\n'
        self.assertGreater(drawn(piece(SMALL + glyphs + FLOWER)), 50)

    def test_type_size_stays_within_the_variation(self):
        def height(mask):
            rows = np.flatnonzero(mask.max(1) > .25)
            return rows[-1] - rows[0] + 1
        p = piece(SMALL + '[glyphs]\nset = "H"\ncell = [60, 100]\nvariation = 0.1\n' + FLOWER)
        sizes = [height(level[1]) for level in p.type.sets["default"].masks]
        self.assertLessEqual(max(sizes) / min(sizes), 1.1 / .9 + .05)
        with self.assertRaisesRegex(PieceError, "variation"):
            piece(SMALL + "[glyphs]\nvariation = 0.5\n" + FLOWER)

    def test_lines_start_and_end_at_the_outline(self):
        p = piece(SMALL + '[glyphs]\nset = "H"\nfolds = false\n' + FLOWER)
        t = p.type
        h, w = t.sub[1], t.sub[0]
        y, x = np.mgrid[:h, :w]
        disc = ((x - w / 2) ** 2 + (y - h / 2) ** 2 < 40 ** 2).astype(np.float32)
        row, left, _, _, _ = t._place(disc, np.where(disc > 0, 0, -1), 0 * disc)
        for r in np.unique(row):
            on = np.flatnonzero(disc.reshape(t.rows, t.ch // 2, -1)[r].mean(0) >= .5) * 2
            here = left[row == r]
            if len(here) > 1:
                self.assertLessEqual(abs(here.min() - on.min()), 2)
                self.assertLessEqual(abs(here.max() + t.cw - on.max() - 2), 2)

    def test_characters_are_never_cut_by_a_neighbour(self):
        for name in ("candle", "moth", "pressed", "sunprint"):
            p = Piece(os.path.join(ROOT, "examples", name))
            seen, place = [], p.type._place
            p.type._place = lambda *a: seen.append(place(*a)) or seen[-1]
            p.frame(7)
            row, x = seen[0][:2]
            same = row[1:] == row[:-1]
            self.assertGreaterEqual((x[1:] - x[:-1])[same].min(), p.type.cw, name)

    def test_plugin_from_the_docs_works(self):
        with open(os.path.join(ROOT, "docs", "EXTENDING.md"), encoding="utf-8") as f:
            code = re.search(r"```python\n(.*?)```", f.read(), re.S)[1]
        text = SMALL.replace("seconds = 4", 'seconds = 4\nplugins = ["lantern.py"]')
        self.assertGreater(drawn(piece(text + '[[actor]]\ntype = "lantern"\nenter = [0, 1]\n', {"lantern.py": code})), 50)

    def test_mistakes_are_explained(self):
        for text, expect in ((SMALL + '[glyphs]\nset = " \U000F1234"\n' + FLOWER, "has no glyph"), (SMALL + FLOWER + "sizee = 2\n", "did you mean 'size'"), (SMALL + FLOWER + 'size = "big"\n', "must be a number"),
                             (SMALL + '[look]\nname = "neon"\n' + FLOWER, "unknown look"), (SMALL, r"no \[\[actor\]\]"),
                             (SMALL + '[[actor]]\ntype = "unicorn"\n', "is not one of")):
            with self.subTest(expect), self.assertRaisesRegex(PieceError, expect):
                piece(text)

    def test_new_creates_a_valid_piece(self):
        for lang in ("en", "tr"):
            folder = os.path.join(tempfile.mkdtemp(), "p")
            self.assertEqual(main(["new", folder, "--lang", lang]), 0)
            self.assertEqual(main(["check", folder]), 0)


if __name__ == "__main__":
    unittest.main()
