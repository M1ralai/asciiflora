"""The checks of the MCP server (site/mcp/check.js) against the engine: what they let through, the engine must be able to draw."""
import json
import os
import random
import shutil
import subprocess
import sys
import tomllib
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MCP = os.path.join(ROOT, "site", "mcp")
sys.path[:0] = [ROOT, os.path.join(ROOT, "site")]
RUN = """import { readFileSync } from 'node:fs'; import { check } from './check.js';
console.log(JSON.stringify(JSON.parse(readFileSync(0, 'utf8')).map(x => { try { return check(x); } catch (e) { return { crash: e.stack }; } })));"""


def verdicts(recipes):
    out = subprocess.run(["node", "--no-warnings", "--input-type=module", "-e", RUN], input=json.dumps(recipes), capture_output=True, text=True, cwd=MCP, check=True)
    return json.loads(out.stdout)


@unittest.skipUnless(shutil.which("node") and os.path.exists(os.path.join(MCP, "data.js")), "needs node and a built site")
class Check(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import bridge
        bridge.start(os.path.join(ROOT, "site", "fonts"), os.path.join(ROOT, "plugins"))
        cls.bridge = bridge
        with open(os.path.join(MCP, "data.js"), encoding="utf-8") as f:
            cls.data = json.loads(f.read().split("export default ", 1)[1].rstrip().rstrip(";"))
        cls.things = {t["label"]: t["make"] for c in cls.data["collections"] for t in c["things"]}

    def engine(self, piece):
        """-> what the engine says against it, or None"""
        try:
            self.bridge.load(json.dumps(piece), 540)
        except ValueError as e:
            return str(e)

    def test_examples_and_things_pass(self):
        recipes = [dict(actor=[dict(thing=n)]) for n in self.things]
        recipes += [dict(actor=[dict(thing="rose", enter=[0, 2], then=[dict(time=[4, 6], into=dict(thing=n))])]) for n in self.things]
        for name in sorted(os.listdir(os.path.join(ROOT, "examples"))):
            path = os.path.join(ROOT, "examples", name, "piece.toml")
            if os.path.exists(path):
                with open(path, "rb") as f:
                    recipes.append(self.bridge.clean(tomllib.load(f)))
        for given, got in zip(recipes, verdicts(recipes)):
            with self.subTest(recipe=json.dumps(given)[:120]):
                self.assertNotIn("crash", got)
                self.assertEqual(got["problems"], [])
                self.assertIsNone(self.engine(got["piece"]))

    def test_the_guide_is_right(self):
        with open(os.path.join(MCP, "guide.md"), encoding="utf-8") as f:
            text = f.read()
        recipe = json.loads(text.split("## A complete example")[1].split("## Space")[0])
        got = verdicts([recipe])[0]
        self.assertEqual(got["problems"], [])
        self.assertIsNone(self.engine(got["piece"]))
        self.bridge.draw(json.dumps(got["piece"]), 6, 270)

    def test_boats_lie_on_the_water(self):
        boat = lambda y, to: dict(actor=[dict(thing="still water", at=[0, -3.4, 0]), dict(thing="paper boat", at=[-6, y, 1], then=[dict(time=[5, 8], at=[0, to, 1])])])
        low, late, right = ["\n".join(v["notes"]) for v in verdicts([boat(-4.2, -4.2), boat(-3.4, -4.2), boat(-3.4, -3.4)])]
        self.assertIn("under water", low)
        self.assertIn("under water", late)
        self.assertNotIn("water is at", right)

    def test_emoji(self):
        says = lambda words: dict(actor=[dict(thing="tulip")], glyphs=dict(materials=dict(petal=f"text:{words} ")))
        tulip, *signs = verdicts([says("iyi ki varsın 🌷"), says("seni seviyorum ❤️"), says("♥ ★ ☀ ♪ ☕")])      # a phone puts something invisible behind the heart
        self.assertIn("emoji cannot be drawn", "\n".join(tulip["problems"]))
        for got in signs:
            self.assertEqual(got["problems"], [])
            self.assertIsNone(self.engine(got["piece"]))

    def value(self, rng, d):
        """Something for a parameter: often right, often not."""
        if rng.random() < .25:
            return rng.choice([None, True, "red", 3, -4.5, [], [1], [1, 2], [1, "a", 3], {}, {"petal": "x"}, 1e9, "", [[1, 2]]])
        v = d["default"]
        if d.get("choices"):
            return rng.choice(d["choices"])
        if d.get("keys"):
            some = rng.sample(sorted(d["keys"]), min(2, len(d["keys"])))
            return {k: self.value(rng, d["keys"][k]) for k in some}
        if isinstance(v, bool):
            return not v
        if isinstance(v, (int, float)):
            return rng.choice([v, v + 1, v * 1.1, -v, rng.uniform(0, 3)])
        return rng.choice([v, [x * 1.2 if isinstance(x, (int, float)) else x for x in v], v[:2]]) if isinstance(v, list) else v

    def recipe(self, rng):
        kind = rng.choice(sorted(self.data["actors"]))
        fill = lambda kind, n: {k: self.value(rng, self.data["actors"][kind][k]) for k in rng.sample(sorted(self.data["actors"][kind]), n)}
        a = dict(type=kind, **fill(kind, rng.randint(0, 3)))
        a["then"], t = [], 3
        for _ in range(rng.randint(0, 3)):
            t += rng.uniform(.5, 2)
            e = dict(time=[t, t + rng.uniform(-.1, 2)])
            if rng.random() < .3:
                kind = rng.choice(sorted(self.data["actors"]))
                e["into"] = dict(type=kind, **fill(kind, rng.randint(0, 2)))
            else:
                e.update(fill(kind, rng.randint(0, 2)))
            if rng.random() < .2:
                e[rng.choice(["back", "ease", "colors", "wiggle"])] = rng.choice([True, "spring", {"petal": ["#112233"]}, 4])
            a["then"].append(e)
        if rng.random() < .2:
            a["each"] = [fill(a["type"], 1) for _ in range(2)]
        s = dict(actor=[a])
        for name in rng.sample(sorted(self.data["sections"]), 1):
            box = self.data["sections"][name]
            s[name] = {k: self.value(rng, box[k]) for k in rng.sample(sorted(box), 1)}
        if rng.random() < .3:
            s["look"] = {"name": rng.choice(sorted(self.data["looks"])), **rng.choice([{}, {"ground": "#fff"}, {"mode": "ink"}, {"light": {"ambient": "a"}}, {"materials": {"petal": ["#aabbcc"]}}])}
        if rng.random() < .3:
            s["caption"] = [{"text": "hello", **{k: self.value(rng, self.data["caption"][k]) for k in rng.sample(sorted(self.data["caption"]), 1)}}]
        return s

    def test_what_passes_can_be_drawn(self):
        rng = random.Random(5)
        recipes, passed = [self.recipe(rng) for _ in range(int(os.environ.get("MCP_CASES", 500)))], 0
        for given, got in zip(recipes, verdicts(recipes)):
            with self.subTest(recipe=json.dumps(given)):
                self.assertNotIn("crash", got)
                if not got["problems"]:
                    passed += 1
                    self.assertIsNone(self.engine(got["piece"]))
                    if passed % 6 == 0:
                        self.bridge.draw(json.dumps(got["piece"]), rng.uniform(0, 8), 270)
        self.assertGreater(passed, len(recipes) / 12)


if __name__ == "__main__":
    unittest.main()
