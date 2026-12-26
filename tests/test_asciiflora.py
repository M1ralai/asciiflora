import glob
import json
import os
import re
import tempfile
import unittest

import numpy as np

from asciiflora.actors import ACTORS, COLLECTIONS, describe
from asciiflora.actors.flora import SHAPE, SPECIES
from asciiflora.cli import main
from asciiflora.glyphs import SETS
from asciiflora.looks import LOOKS
from asciiflora.piece import Piece, PieceError, load_plugin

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
        for name in ("candle", "moth", "pressed", "sunprint", "three", "vase", "monarch"):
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

    def test_entrance_and_alive(self):
        def cover(extra, *times):
            p = piece(SMALL + '[[actor]]\ntype = "flower"\nenter = [1, 3]\n' + extra)
            out = []
            for t in times:
                s = {}
                out.append((p.frame(t, s), float(s["cover"].mean())))
            return out
        (_, a), (_, b), (_, c) = cover("", 0, 2, 3.5)
        self.assertEqual(a, 0)
        self.assertLess(b, c)
        (_, a), (_, c) = cover('entrance = "still"\nbreeze = 0\n', 0, 3.5)
        self.assertAlmostEqual(a, c, delta=.01)
        (_, a), (_, b), (_, c) = cover('entrance = "appear"\nbreeze = 0\n', 0, 2, 3.5)
        self.assertEqual(a, 0)
        self.assertTrue(.2 * c < b < .95 * c)
        look = SMALL + '[look.finish]\ngrain = 0.0\n[camera]\nyaw = [0, 0]\n[[actor]]\ntype = "flower"\nenter = [0, 1]\n'
        for mode in ("grow", "appear", "still"):
            p = piece(look.replace("seconds = 4", "seconds = 8") + f'entrance = "{mode}"\nalive = false\n')
            self.assertTrue(np.array_equal(p.frame(2), p.frame(5)), mode)
            p = piece(look.replace("seconds = 4", "seconds = 8") + f'entrance = "{mode}"\n')
            self.assertFalse(np.array_equal(p.frame(2), p.frame(5)), mode)

    def test_motion(self):
        calm = SMALL.replace("[piece]\n", "[piece]\nwind = 0\n") + "[look.finish]\ngrain = 0.0\n[camera]\nyaw = [0, 0]\n"
        for name in ("flower", "fern", "leaf", "branch", "butterfly", "petals", "motes"):
            one = calm + f'[[actor]]\ntype = "{name}"\nentrance = "still"\n'
            rest = piece(one).frame(3.1)
            for key, v in dict(sway=1, jiggle=.2, nod=30, turn=40, float=1, breathe=.3).items():
                with self.subTest(name, motion=key):
                    p = piece(one + f"[actor.motion]\n{key} = {v}\n")
                    self.assertFalse(np.array_equal(rest, p.frame(3.1)))
                    self.assertTrue(np.array_equal(p.frame(3.1), p.frame(3.1)))
        with self.assertRaisesRegex(PieceError, "jiggle"):
            piece(SMALL + FLOWER + "[actor.motion]\njigle = 1\n")

    def test_events(self):
        base = SMALL.replace("seconds = 4", "seconds = 9") + '[[actor]]\ntype = "flower"\nsize = 2\nentrance = "still"\n'
        plain = piece(base)
        then = "[[actor.then]]\ntime = [2, 4]\n"
        for change in ("open = 0.1", "size = 3", "at = [1, 1]", "root = [1, -8, 0]", "shed = 3", "visible = 0.2", "shape = { ruffle = 0.4 }",
                       "motion = { nod = 40 }", 'colors = { petal = ["#0000ff", "#88aaff"] }', "face = [1, 0, 0]", 'open = 0\nease = "spring"'):
            with self.subTest(change):
                try:
                    p = piece(base + then + change + "\n")
                except PieceError as e:
                    self.assertIn("root", change, str(e))              # root is empty here: there is nothing to start from
                    continue
                late = p.frame(5)                                     # asked out of order on purpose
                self.assertTrue(np.array_equal(p.frame(1.9), plain.frame(1.9)))
                self.assertFalse(np.array_equal(late, plain.frame(5)))
                self.assertTrue(np.array_equal(late, p.frame(5)))
                p = piece(base + then + "back = true\n" + change + "\n")
                self.assertFalse(np.array_equal(p.frame(3), plain.frame(3)))
                self.assertTrue(np.array_equal(p.frame(5), plain.frame(5)))
        self.assertLess(drawn(piece(base + then + "visible = 0\n"), 5), 1)
        for bad, hint in (("opne = 1", "open"), ("open = 1\ntime = 3", ""), ('species = "rose"', "species"), ("leaves = 3", "leaves"),
                          ('open = "x"', "open"), ('open = 1\nease = "bouncy"', "spring"), ("", "nothing"), ("motion = { speed = 2 }", "speed"),
                          ("shape = { petals = 3 }", "petals"), ("nod = 8", "motion = { nod = 8 }"), ("at = [1]", "at")):
            with self.subTest(bad), self.assertRaisesRegex((PieceError, ValueError), hint):
                piece(base + then + bad + "\n")
        with self.assertRaisesRegex(PieceError, "time"):
            piece(base + "[[actor.then]]\nopen = 1\n")

    def test_events_in_a_group(self):
        base = SMALL.replace("seconds = 4", "seconds = 9") + '[[actor]]\ntype = "flower"\nplaces = [[-3, 0], [3, 0]]\nstagger = 2\nentrance = "still"\n'
        a, b = piece(base + "[[actor.then]]\ntime = [2, 3]\nopen = 0\n").actors
        self.assertEqual((a.now(2.5) != {}, b.now(2.5) != {}, b.now(4.5) != {}), (True, False, True))
        a, b = piece(base + "[[actor.each]]\n[[actor.each]]\n[[actor.each.then]]\ntime = [2, 3]\nopen = 0\n").actors
        self.assertFalse(hasattr(a, "now"))
        self.assertNotEqual(b.now(2.5), {})

    def test_one_thing_becomes_another(self):
        text = SMALL.replace("seconds = 4", "seconds = 9") + FLOWER + (
            'size = 2\n[[actor.then]]\ntime = [2, 4]\ninto = { type = "butterfly", size = 3 }\n[[actor.then]]\ntime = [4.2, 5]\nsize = 4\n'
            '[[actor.then]]\ntime = [6, 7]\ninto = { type = "leaf", size = 5 }\n')
        p = piece(text)
        a = p.actors[0]
        self.assertEqual([p.stage_of(a, t)[0].kind for t in (1, 3, 4, 5.9, 7, 8)], ["flower", "flower", "butterfly", "butterfly", "leaf", "leaf"])
        self.assertAlmostEqual(p._at(p.stage_of(a, 5.5)[0], 5.5, {}).size, 4)                       # the event belongs to the butterfly
        for t in (1.9, 2.1, 3, 3.9, 4.1, 6.5, 7.1):
            self.assertGreater(drawn(p, t), 30, t)
        fresh = piece(text)                                                                         # no memory: a frame alone equals a frame in a row
        self.assertTrue(np.array_equal(p.frame(3), fresh.frame(3)))
        for bad in ('into = { size = 3 }', 'into = { type = "dragon" }', 'into = { type = "leaf", places = [[0, 1]] }', 'into = { type = "leaf" }\nsize = 3'):
            with self.subTest(bad), self.assertRaises(PieceError):
                piece(SMALL + FLOWER + f"[[actor.then]]\ntime = [2, 3]\n{bad}\n")
        with self.assertRaises(PieceError):                                                         # two changes at once
            piece(SMALL + FLOWER + '[[actor.then]]\ntime = [1, 3]\ninto = { type = "leaf" }\n[[actor.then]]\ntime = [2, 4]\ninto = { type = "fern" }\n')

    def test_every_collection_item_draws(self):
        for path in sorted(glob.glob(os.path.join(ROOT, "plugins", "*.py"))):
            load_plugin(path)
        value = lambda v: "{ " + ", ".join(f"{k} = {value(x)}" for k, x in v.items()) + " }" if isinstance(v, dict) else "[" + ", ".join(map(value, v)) + "]" if isinstance(v, list) else json.dumps(v)
        for name, box in COLLECTIONS.items():
            for label, table in box["things"].items():
                with self.subTest(f"{name}: {label}"):
                    self.assertGreater(drawn(piece(f"actor = [{value({**table, 'entrance': 'still'})}]\n" + SMALL), 3), 3)

    def test_scroll(self):
        calm = SMALL + "[look.finish]\ngrain = 0.0\nvignette = 0.0\n"
        text = calm + '[[actor]]\ntype = "flower"\nsize = 1\nentrance = "still"\nstem = "none"\n'
        plain = piece(text).frame(2).astype(int)
        def diff(extra, t=2, base=text):
            return np.abs(piece(base + "[scroll]\nsize = 10\n" + extra).frame(t).astype(int) - plain).sum(-1)
        self.assertEqual(diff("").max(), 0)                                        # off unless asked for
        d = diff("show = true\ncover = 0.4\ntext = 'mmm mmm mmm mmm'\n")
        self.assertEqual(d[:int(384 * .59)].max(), 0)
        self.assertGreater(d[-40:].mean(), d[int(384 * .65):int(384 * .65) + 40].mean() * 2)      # gradient
        self.assertEqual(diff("show = true\ncover = 0.4\nside = 'top'\n")[int(384 * .41):].max(), 0)
        self.assertEqual(diff("show = true\ncover = 0.4\nside = 'right'\n")[:, :int(216 * .59)].max(), 0)
        self.assertEqual(diff("show = true\ncover = 0.0\n").max(), 0)
        full = diff("show = true\ncover = 1\nfade = 0\n")
        self.assertGreater((full[:60] > 0).mean(), .03)
        stats = {}
        piece(text).frame(2, stats)
        flower = (stats["cover"] > 0).repeat(2, 0).repeat(2, 1)[:384, :216]
        self.assertGreater(flower.sum(), 500)
        self.assertLess(full[flower].max(), 4)                                     # nothing shines through the flower
        for words in ("piece", "one line of my own"):
            self.assertGreater(diff(f"show = true\ntext = '{words}'\n").max(), 0)
        p = piece(text + "[scroll]\nshow = true\nspeed = -300\n")
        self.assertFalse(np.array_equal(p.frame(2), p.frame(2.2)))
        self.assertTrue(np.array_equal(p.frame(2), p.frame(2)))
        for bad, hint in (("text = 'nofile.py'", "nofile.py"), ("side = 'middle'", "bottom"), ("cover = 3.0", "between"), ("color = 'red'", "#"), ("covr = 1", "cover")):
            with self.subTest(bad), self.assertRaisesRegex(PieceError, hint):
                piece(text + "[scroll]\nshow = true\n" + bad + "\n")

    def test_every_actor_can_arrive_in_every_way(self):
        for name in ("flower", "fern", "leaf", "branch", "butterfly", "petals", "motes"):
            for mode in ("grow", "appear", "still"):
                with self.subTest(name, mode=mode):
                    self.assertGreater(drawn(piece(SMALL + f'[[actor]]\ntype = "{name}"\nenter = [0, 1]\nentrance = "{mode}"\n')), 1)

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
                f.write("from asciiflora.extend import *\n@actor('broken')\nclass B(Actor):\n    def draw(self, scene, t):\n        scene.add(np.zeros((9, 3)), np.ones((9, 3)), 'fur', 1)\n")
            self.assertEqual(main(["plugin", "test", bad]), 1)
        self.assertIn("unknown material 'fur'", out.getvalue())
        self.assertIn("line 5", out.getvalue())

    def test_code_in_the_docs_works(self):
        with open(os.path.join(ROOT, "llms.txt"), encoding="utf-8") as f:
            moon = re.search(r"```python\n(.*?)```", f.read(), re.S)[1]
        text = SMALL.replace("seconds = 4", 'seconds = 4\nplugins = ["moon.py"]')
        self.assertGreater(drawn(piece(text + '[[actor]]\ntype = "moon"\nenter = [0, 1]\nplaces = [[-2, 0], [2, 3]]\n', {"moon.py": moon})), 50)
        with open(os.path.join(ROOT, "AGENTS.md"), encoding="utf-8") as f:
            guide = f.read()
        lamp = re.search(r"```python\n(.*?)```", guide, re.S)[1]
        *blocks, event = re.findall(r"```toml\n(.*?)```", guide, re.S)
        p = piece(text.replace("moon", "lamp") + '[[actor]]\ntype = "lamp"\n' + event, {"lamp.py": lamp})
        self.assertFalse(np.array_equal(p.frame(4), p.frame(7)))
        for words, code in re.findall(r"^\| (.+?) \| (.*?`then`.*?) \|$", guide, re.M):     # the table from words to settings
            for setting in re.findall(r"`(\w+ = [^`]+)`", code.split("`then`", 1)[1]):
                with self.subTest(words, setting=setting):
                    if "x, y" not in setting and not setting.startswith(("back", "ease", "root")):
                        thing = '[[actor]]\ntype = "figure"\n' if "figure" in code else '[[actor]]\ntype = "butterfly"\n' if "butterfly" in words else FLOWER
                        piece(SMALL.replace("seconds = 4", 'seconds = 4\nplugins = ["figures.py"]') + thing + "[[actor.then]]\ntime = [2, 3]\n" + setting)
        with open(os.path.join(ROOT, "llms.txt"), encoding="utf-8") as f:
            blocks += re.findall(r"```toml\n(.*?)```", f.read(), re.S)
        with open(os.path.join(ROOT, "docs", "FLOWERS.md"), encoding="utf-8") as f:
            for block in blocks + re.findall(r"```toml\n(.*?)```", f.read(), re.S):
                with self.subTest(block):
                    drawn(piece(SMALL + (block if "[[actor]]" in block else FLOWER + block)))
        with open(os.path.join(ROOT, "docs", "EXTENDING.md"), encoding="utf-8") as f:
            text_ = f.read()
        block = re.findall(r"```python\n(add_.*?)```", text_, re.S)[0]
        coin = next(b for b in re.findall(r"```python\n(.*?)```", text_, re.S) if "class Coin" in b)
        self.assertGreater(drawn(piece(text.replace("moon", "coin") + '[[actor]]\ntype = "coin"\nyaw = 40\nentrance = "still"\n', {"coin.py": coin})), 50)
        with open(os.path.join(ROOT, "docs", "COLLECTIONS.md"), encoding="utf-8") as f:
            first, *others = re.findall(r"```toml\n(.*?)```", f.read(), re.S)
        for block_ in others:
            self.assertGreater(drawn(piece(first.split("[[actor]]")[0] + block_), 3), 20)
        piece(text.replace("moon", "adds") + FLOWER + 'species = "starflower"\n', {"adds.py": "from asciiflora.extend import *\n" + block})

    def test_butterflies(self):
        body = SMALL + '[[actor]]\ntype = "butterfly"\nentrance = "still"\nsize = 3\nbreathe = 0\nbob = 0\n'
        for kind in describe(ACTORS["butterfly"])["kind_of"]["choices"]:
            with self.subTest(kind):
                self.assertGreater(drawn(piece(body + f'kind_of = "{kind}"\n')), 100)
        flaps = piece(body + "flap = 1\nbeat = 2\n")
        self.assertFalse(np.array_equal(flaps.frame(1), flaps.frame(1.25)))
        piece(body + "[[actor.then]]\ntime = [1, 2]\nflap = 1\n")
        with self.assertRaisesRegex(PieceError, "beat"):                                 # the phase would jump
            piece(body + "[[actor.then]]\ntime = [1, 2]\nbeat = 5.0\n")

    def test_plugin_from_the_docs_works(self):
        with open(os.path.join(ROOT, "docs", "EXTENDING.md"), encoding="utf-8") as f:
            code = re.search(r"```python\n(.*?)```", f.read(), re.S)[1]
        text = SMALL.replace("seconds = 4", 'seconds = 4\nplugins = ["lantern.py"]')
        self.assertGreater(drawn(piece(text + '[[actor]]\ntype = "lantern"\nenter = [0, 1]\n', {"lantern.py": code})), 50)

    def test_angle_turns_clockwise(self):
        import numpy as np
        for kind, extra in (("flower", 'species = "tulip"\nface = [0, 1, 0.1]\nstem = "none"\n'), ("fern", "")):
            spots = []
            for angle in (0, 90):
                p = piece(SMALL + f'[[actor]]\ntype = "{kind}"\nat = [0, 0, 0]\nsize = 3\nenter = [0, 1]\nangle = {angle}\n{extra}')
                scene = p.view(2)
                p.actors[0].show(scene, 2)
                spots.append(np.concatenate([x[0] for x in scene.parts]).mean(0))
            with self.subTest(kind):
                self.assertGreater(spots[0][1], .5)                             # upright: its weight is above `at`
                self.assertGreater(spots[1][0], .5)                             # a quarter turn: to the right of it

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
