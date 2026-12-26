"""The part of the website that runs in Python: links are untrusted, recipes must survive the trip."""
import json
import os
import sys
import tomllib
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "site"))
import bridge  # noqa: E402

bridge.start(os.path.join(ROOT, "site", "fonts"), os.path.join(ROOT, "plugins"))
SMALL = {"piece": {"seconds": 4}, "opening": {"mode": "none"}, "actor": [{"type": "flower", "species": "daisy", "at": [0, 1, 0], "size": 2, "enter": [0, 1]}]}


def example(name):
    with open(os.path.join(ROOT, "examples", name, "piece.toml"), "rb") as f:
        return tomllib.load(f)


class Site(unittest.TestCase):
    def test_recipe_survives(self):
        for name in sorted(os.listdir(os.path.join(ROOT, "examples"))):
            if os.path.isdir(os.path.join(ROOT, "examples", name)):
                with self.subTest(name):
                    state = bridge.clean(example(name))
                    self.assertEqual(bridge.clean(tomllib.loads(bridge.toml(json.dumps(state)))), state)

    def test_draws_and_finds_handles(self):
        pixels, w, h = bridge.draw(json.dumps(SMALL), 2, 270)
        self.assertEqual((w, h, len(bytes(pixels))), (270, 480, 270 * 480 * 4))
        spot = json.loads(bridge.handles(json.dumps(SMALL), 2, 270))[0]
        self.assertAlmostEqual(spot["x"], .5, delta=.03)
        self.assertLess(spot["y"], .5)

    def test_moving_a_handle_moves_the_flower(self):
        a = json.loads(bridge.handles(json.dumps(SMALL), 2, 270))[0]
        step = [a["back"][0] * .1 + a["back"][1] * .05, a["back"][2] * .1 + a["back"][3] * .05]      # a tenth right, a twentieth down
        moved = json.loads(json.dumps(SMALL))
        moved["actor"][0]["at"] = [step[0], 1 + step[1], 0]
        b = json.loads(bridge.handles(json.dumps(moved), 2, 270))[0]
        self.assertAlmostEqual(b["x"] - a["x"], .1, delta=.01)
        self.assertAlmostEqual(b["y"] - a["y"], .05, delta=.01)

    def test_a_change_brings_its_plugins_and_its_handles(self):
        one = SMALL["actor"][0]
        s = {**SMALL, "piece": {"seconds": 8}, "actor": [{**one, "then": [dict(time=[2, 4], into=dict(type="figure", size=4, wing_size=99)), dict(time=[5, 6], into=dict(type="snow", count=9999))]}]}
        c = bridge.clean(s)
        self.assertEqual(c["piece"]["plugins"], ["figures.py", "weather.py"])
        self.assertLessEqual(c["actor"][0]["then"][0]["into"]["wing_size"], 3)
        self.assertLessEqual(c["actor"][0]["then"][1]["into"]["count"], 400)
        self.assertEqual(bridge.clean(tomllib.loads(bridge.toml(json.dumps(c)))), c)
        for t, stage in ((1, 0), (2.5, 0), (3.5, 1), (4.5, 1), (7, 2)):
            h = json.loads(bridge.handles(json.dumps(s), t, 270))[0]
            self.assertEqual((h["stage"], bool(h["bones"])), (stage, stage == 1), t)

    def test_links_are_kept_within_limits(self):
        s = bridge.clean({**SMALL, "piece": {"seconds": 9999, "width": 99999, "height": 3, "plugins": ["/etc/passwd"]}, "scroll": {"show": True, "text": "/etc/passwd"}})
        self.assertLessEqual(s["piece"]["seconds"], 30)
        self.assertNotIn("width", s["piece"])
        self.assertNotIn("plugins", s["piece"])
        self.assertTrue(s["scroll"]["text"].endswith(" "))                      # words, not the name of a file
        for bad in ([], "x", {"actor": "x"}, {**SMALL, "actor": SMALL["actor"] * 25}):
            with self.subTest(str(bad)[:20]), self.assertRaises(ValueError):
                bridge.clean(bad)


if __name__ == "__main__":
    unittest.main()
