"""The palettes of the editor (site/src/assets/palettes.js): what they promise about contrast, and that the engine takes them."""
import json
import os
import shutil
import subprocess
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RUN = """import { PALETTES, build, conform, contrast, distance, legibility, refit, surprise } from './palettes.js';
let s = 1; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
const row = (title, look) => ({ title, look, ...legibility(look), apart: Math.min(...['all', 'protan', 'deutan'].map(x => distance(look.materials.petal[1], look.materials.petal_alt[1], x))) });
const named = Object.values(PALETTES).flat().map(p => row(p.title, build(p))), found = Array.from({ length: 1500 }, () => row('surprise', build(surprise(rnd))));
const moved = named.map((r, i) => row(r.title + ' refitted', refit(r.look.materials, named[(i * 7 + 13) % named.length].look.ground)));
const thing = { actor: [{ type: 'flower', each: [{ colors: { petal: ['#111111', '#ff0000'] } }, { colors: { petal: ['#111111', '#00ff00'] } }, {}, { colors: { petal: ['#111111', '#ff0000'] } }] },
  { type: 'butterfly', colors: { wing: ['#2a1a14', '#d2601a'] }, then: [{ time: [1, 2], colors: { wing: ['#4a4038', '#b8a898'] } }, { time: [3, 4], into: { type: 'swan', colors: { plumage: ['#111111', '#222222'] } } }] }] };
const once = conform(structuredClone(thing), named[0].look), twice = conform(structuredClone(once), named[5].look);
console.log(JSON.stringify({ named, found, moved, once, twice, white: contrast('#ffffff', '#000000'), grey: contrast('#777777', '#ffffff') }));"""


@unittest.skipUnless(shutil.which("node"), "needs node")
class Palettes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        out = subprocess.run(["node", "--no-warnings", "--input-type=module", "-e", RUN], capture_output=True, text=True, cwd=os.path.join(ROOT, "site", "src", "assets"), check=True)
        cls.d = json.loads(out.stdout)

    def test_ratio_is_the_one_of_wcag(self):
        self.assertAlmostEqual(self.d["white"], 21, 3)
        self.assertAlmostEqual(self.d["grey"], 4.48, 2)

    def test_everything_reads(self):
        for r in self.d["named"] + self.d["found"]:
            with self.subTest(r["title"], ground=r["look"]["ground"]):
                self.assertGreaterEqual(r["words"], 7)
                self.assertGreaterEqual(r["flowers"], 4.5)
                self.assertGreaterEqual(r["leaves"], 3)
                self.assertGreaterEqual(r["apart"], .08)               # the first two flower colours, for red-green blind people too
        for r in self.d["moved"]:
            with self.subTest(r["title"]):
                self.assertGreaterEqual(r["words"], 7)
                self.assertGreaterEqual(r["flowers"], 4.5)

    def test_things_follow(self):
        first, look = self.d["once"]["actor"], self.d["named"][0]["look"]["materials"]
        petals = [e.get("colors", {}).get("petal") for e in first[0]["each"]]
        self.assertEqual(petals[0], petals[3])                                       # what was alike stays alike, what differed still differs
        self.assertNotEqual(petals[0], petals[1])
        self.assertIsNone(petals[2])
        self.assertIn(petals[0], look.values())
        self.assertNotIn("colors", first[1])
        self.assertNotIn("colors", first[1]["then"][1]["into"])
        self.assertEqual(first[1]["then"][0]["colors"]["wing"], [look["body"][0], look["body"][-1]])
        again = [e.get("colors", {}).get("petal") for e in self.d["twice"]["actor"][0]["each"]]
        self.assertNotEqual(again[0], again[1])
        self.assertIn(again[0], self.d["named"][5]["look"]["materials"].values())

    def test_engine_takes_them(self):
        sys.path[:0] = [ROOT, os.path.join(ROOT, "site")]
        import bridge
        bridge.start(os.path.join(ROOT, "site", "fonts"), os.path.join(ROOT, "plugins"))
        for r in self.d["named"]:
            with self.subTest(r["title"]):
                bridge.load(json.dumps(dict(look=r["look"], actor=[dict(type="flower")])), 540)


if __name__ == "__main__":
    unittest.main()
