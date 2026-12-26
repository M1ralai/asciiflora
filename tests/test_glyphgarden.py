import glob
import os
import re
import tempfile
import unittest

import numpy as np

from glyphgarden.actors import ACTORS
from glyphgarden.actors.flora import SHAPE, SPECIES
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

    def test_copies_have_places_stems_and_differences(self):
        three = '[[actor]]\ntype = "flower"\nspecies = "tulip"\nplaces = [[-2, 1], [0, 3, 1], [2, 0]]\n'
        a = piece(SMALL + three).actors
        self.assertEqual([x.at for x in a], [[-2, 1, 0], [0, 3, 1], [2, 0, 0]])
        self.assertEqual(len({x.size for x in a}), 3)
        self.assertEqual(a[0].size, 2.0)                               # the first one is as written
        self.assertLess(a[0].enter[0], a[1].enter[0])
        for x in a:
            self.assertLess(x.path[0][1], x.stage.bottom)              # starts below the frame
            self.assertLess(np.abs(x.path[-1] - np.array(x.at)).max(), x.size * .3)
        self.assertEqual(len({x.size for x in piece(SMALL + three + "vary = 0\n").actors}), 1)

    def test_each_overrides_and_is_never_varied(self):
        text = FLOWER + 'size = 1\n[actor.shape]\npetals = 9\n[[actor.each]]\nat = [1, 1]\n[[actor.each]]\nat = [0, 0]\nsize = 3\n[actor.each.shape]\ntip = 1.0\n'
        a, b = piece(SMALL + text).actors
        self.assertEqual((a.size, b.size), (1, 3))
        self.assertEqual((a.sp["petals"], b.sp["petals"], b.sp["tip"]), (9, 9, 1))

    def test_every_shape_value_can_change(self):
        def same(extra):
            return np.array_equal(plain, piece(SMALL + FLOWER + 'species = "cosmos"\nsize = 4\n[actor.shape]\nrings = 3\n' + extra).frame(2))
        plain = piece(SMALL + FLOWER + 'species = "cosmos"\nsize = 4\n[actor.shape]\nrings = 3\n').frame(2)
        for k, v in dict(petals=9, length=.6, width=.2, open=.5, curl=1.5, cup=2, shoulder=.3, tip=1, ruffle=.3, notch=.5, veins=3, sink=.6, heart=.6,
                         stamens=5, stamen_length=4).items():
            with self.subTest(k):
                self.assertFalse(same(f"{k} = {v}\n"))
        self.assertEqual({"spiral", "rings"}, set(SHAPE) - {"petals", "length", "width", "open", "curl", "cup", "shoulder", "tip", "ruffle", "notch",
                                                              "veins", "sink", "heart", "stamens", "stamen_length"})
        for k, (_, _, low, high) in SHAPE.items():                     # both ends of every range draw without breaking
            for v in (low, high) if low is not None else ():
                with self.subTest(k, v=v), np.errstate(all="raise", under="ignore"):
                    drawn(piece(SMALL + FLOWER + f"[actor.shape]\n{k} = {v}\n"))

    def test_named_species_and_colours_for_one_actor(self):
        p = piece(SMALL + '[species.star]\nbased_on = "cosmos"\npetals = 13\n' + FLOWER + 'species = "star"\nplaces = [[-2, 2], [2, 0]]\n'
                  + FLOWER + 'at = [0, -4]\ncolors.petal = ["#ff0000"]\nglyphs.petal = "X"\n')
        self.assertEqual([a.sp["petals"] for a in p.actors], [13, 13, 38])
        self.assertEqual([bool(a.skin) for a in p.actors], [False, False, True])
        self.assertNotIn("star", SPECIES)
        self.assertGreater(drawn(p), 50)

    def test_plugins_can_be_tested(self):
        import contextlib
        import io
        tmp = tempfile.mkdtemp()
        good, bad = os.path.join(tmp, "thing.py"), os.path.join(tmp, "broken.py")
        with contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(main(["plugin", "new", good]), 0)
            self.assertEqual(main(["plugin", "test", good]), 0, out.getvalue())
            self.assertEqual(main(["plugin", "test", os.path.join(ROOT, "plugins", "vase.py"), "--out", os.path.join(tmp, "v.png")]), 0, out.getvalue())
            with open(bad, "w") as f:
                f.write("from glyphgarden.extend import *\n@actor('broken')\nclass B(Actor):\n    def draw(self, scene, t):\n        scene.add(np.zeros((9, 3)), np.ones((9, 3)), 'fur', 1)\n")
            self.assertEqual(main(["plugin", "test", bad]), 1)
        self.assertIn("unknown material 'fur'", out.getvalue())
        self.assertIn("line 5", out.getvalue())

    def test_code_in_the_docs_works(self):
        with open(os.path.join(ROOT, "llms.txt"), encoding="utf-8") as f:
            moon = re.search(r"```python\n(.*?)```", f.read(), re.S)[1]
        text = SMALL.replace("seconds = 4", 'seconds = 4\nplugins = ["moon.py"]')
        self.assertGreater(drawn(piece(text + '[[actor]]\ntype = "moon"\nenter = [0, 1]\nplaces = [[-2, 0], [2, 3]]\n', {"moon.py": moon})), 50)
        with open(os.path.join(ROOT, "docs", "FLOWERS.md"), encoding="utf-8") as f:
            for block in re.findall(r"```toml\n(.*?)```", f.read(), re.S):
                with self.subTest(block):
                    drawn(piece(SMALL + (block if "[[actor]]" in block else FLOWER + block)))
        with open(os.path.join(ROOT, "docs", "EXTENDING.md"), encoding="utf-8") as f:
            block = re.findall(r"```python\n(add_.*?)```", f.read(), re.S)[0]
        piece(text.replace("moon", "adds") + FLOWER + 'species = "starflower"\n', {"adds.py": "from glyphgarden.extend import *\n" + block})

    def test_plugin_from_the_docs_works(self):
        with open(os.path.join(ROOT, "docs", "EXTENDING.md"), encoding="utf-8") as f:
            code = re.search(r"```python\n(.*?)```", f.read(), re.S)[1]
        text = SMALL.replace("seconds = 4", 'seconds = 4\nplugins = ["lantern.py"]')
        self.assertGreater(drawn(piece(text + '[[actor]]\ntype = "lantern"\nenter = [0, 1]\n', {"lantern.py": code})), 50)

    def test_mistakes_are_explained(self):
        for text, expect in ((SMALL + '[glyphs]\nset = " \U000F1234"\n' + FLOWER, "has no glyph"), (SMALL + FLOWER + "sizee = 2\n", "did you mean 'size'"), (SMALL + FLOWER + 'size = "big"\n', "must be a number"),
                             (SMALL + '[look]\nname = "neon"\n' + FLOWER, "unknown look"), (SMALL, r"no \[\[actor\]\]"),
                             (SMALL + FLOWER + "[actor.shape]\npetal = 5\n", "did you mean 'petals'"), (SMALL + FLOWER + "[actor.shape]\ntip = 4\n", "between 0 and 1"),
                             (SMALL + FLOWER + "places = [[1]]\n", r"\[x, y\]"), (SMALL + FLOWER + 'colors.petal = ["red"]\n', "list of colours"),
                             (SMALL + '[species.a]\nbased_on = "b"\n' + FLOWER, "based_on"), (SMALL.replace("[opening]", 'plugins = ["no.py"]\n[opening]') + FLOWER, "neither in"),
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
