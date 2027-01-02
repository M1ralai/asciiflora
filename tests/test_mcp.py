"""The checks of the MCP server (site/mcp/check.js) against the engine: what they let through, the engine must be able to draw."""
import json
import os
import random
import re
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

MERGED = ["You and me", "Sen ve ben"]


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
        recipe = json.loads(text.split("## A complete example")[1].split("## Scenes")[0])
        got = verdicts([recipe])[0]
        self.assertEqual(got["problems"], [])
        self.assertIsNone(self.engine(got["piece"]))
        self.bridge.draw(json.dumps(got["piece"]), 6, 270)

    def test_scenes(self):
        with open(os.path.join(MCP, "scenes.json"), encoding="utf-8") as f:
            scenes = json.load(f)
        with open(os.path.join(MCP, "guide.md"), encoding="utf-8") as f:
            example = json.loads(f.read().split("## A complete example")[1].split("## Scenes")[0])
        recipes = [s["recipe"] for s in scenes] + [example]
        for given, got in zip(recipes, verdicts(recipes)):
            with self.subTest(title=given["piece"]["title"]):
                self.assertEqual(got["problems"], [])
                self.assertEqual([n for n in got["notes"] if "takes up" not in n and "stands at the" not in n and "has left the picture" not in n], [])             # what an assistant copies must not be criticised
                self.assertIsNone(self.engine(got["piece"]))

    def test_composition_and_pace(self):
        rose = lambda **more: dict(dict(thing="rose", at=[0, 1], size=3, enter=[0, 3]), **more)
        make = lambda *actors, seconds=9, **more: dict(piece=dict(seconds=seconds), actor=list(actors), **more)
        bad = {"on top of": make(rose(), rose(at=[.3, 1.2])), "in a row": make(rose(places=[[-3, 0], [0, 0], [3, 0]], size=1.4)),
               "written across": make(rose(at=[0, 0]), caption=[dict(text="i miss you so much", at=[.2, .5], size=60, enter=[4, 5])]),
               "that is a jump": make(rose(enter=[0, .3])), "nobody sees how": make(rose(then=[dict(time=[5, 5.2], into=dict(thing="blue morpho"))])),
               "units in": make(rose(then=[dict(time=[5, 5.5], at=[4, 12, 1])])), "nothing happens": make(rose(), seconds=30), "too small": make(rose(size=.4))}
        for (says, given), got in zip(bad.items(), verdicts(list(bad.values()))):
            with self.subTest(says=says):
                self.assertEqual(got["problems"], [])
                self.assertIn(says, "\n".join(got["notes"]))
        moved = json.loads(json.dumps(bad["on top of"]))
        hint = next(n for n in verdicts([moved])[0]["notes"] if "on top of" in n)
        spots = [json.loads(f"[{x.split(']')[0]}]") for x in hint.split("Side by side: ")[1].split("[")[1:3]]
        sizes = hint.split("with sizes ")[1].split(".  ")[0].split(" For")[0].rstrip(".").split(" and ")
        for a, at, size in zip(moved["actor"], spots, sizes):
            a.update(at=at, size=float(size))
        self.assertNotIn("on top of", "\n".join(verdicts([moved])[0]["notes"]))                    # the advice is good advice
        folder = os.path.join(ROOT, "site", "pieces")
        pieces = []
        for name in sorted(n for n in os.listdir(folder) if n.endswith(".json")):
            with open(os.path.join(folder, name), encoding="utf-8") as f:
                pieces.append(json.load(f))
        for given, got in zip(pieces, verdicts(pieces)):
            with self.subTest(title=given["piece"]["title"]):
                merged = given["piece"]["title"] in MERGED                                         # two tulips that do run into each other at the end: seen in the drawing as well
                self.assertEqual([n for n in got["notes"] if "takes up" not in n and "stands at the" not in n and not (merged and "run into each other" in n)], [])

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

    def test_nothing_is_invisible(self):
        rose = lambda look, petal=None, **more: dict(look=look, actor=[dict(thing="rose", **(dict(colors=dict(petal=petal)) if petal else {}), **more)])
        pale, paper, night = ["#d8d2c4", "#ece7db", "#faf7f0"], dict(name="herbarium", ground="#ffffff"), dict(name="nocturne")
        lost = [rose(paper, pale), rose(dict(name="herbarium"), ["#f5f0e6", "#ffffff"]), rose(night, ["#0d1218", "#1e252d"]),
                rose(paper, then=[dict(time=[5, 7], into=dict(thing="blue morpho", colors=dict(wing=pale)))]), rose({**paper, "materials": dict(petal=pale)}), rose(paper, each=[dict(at=[0, 1]), dict(at=[2, 3], colors=dict(petal=pale))])]
        for given, got in zip(lost, verdicts(lost)):
            with self.subTest(recipe=json.dumps(given)):
                self.assertIn("cannot be seen", "\n".join(got["problems"]))
        better = [json.loads("[" + v["problems"][0].split('"petal": [')[1].split("]")[0] + "]") for v in verdicts(lost[:3])]
        fine = [rose(g["look"], c) for g, c in zip(lost, better)] + [rose(night, pale), rose(paper), rose(night, ["#1a0508", "#3a0c12", "#8b0000"])]
        fine += [dict(look=dict(name=look), actor=[dict(thing=n)]) for look in self.data["looks"] for n in self.things]
        for given, got in zip(fine, verdicts(fine)):
            with self.subTest(recipe=json.dumps(given)):
                self.assertEqual(got["problems"], [])
                self.assertNotIn("contrast", "\n".join(got["notes"]))
        wrong_way, other_way, words, fading = verdicts([rose(dict(name="nocturne", ground="#ffffff")), rose(dict(name="herbarium", ground="#101010")),
                                                        {**rose(dict(name="herbarium", text="#eeeeee")), "caption": [dict(text="hello")]}, rose(paper, then=[dict(time=[5, 7], colors=dict(petal=pale))])])
        self.assertIn('"herbarium"', wrong_way["problems"][0])
        self.assertIn('"nocturne"', other_way["problems"][0])
        self.assertIn("captions", words["problems"][0])
        self.assertEqual(fading["problems"], [])
        self.assertIn("hardly be seen from then on", "\n".join(fading["notes"]))

    def test_what_a_font_lacks(self):
        caption = lambda text, **more: dict(actor=[dict(thing="tulip")], caption=[dict(text=text, **more)])
        petals = lambda text: dict(actor=[dict(thing="tulip", glyphs=dict(petal=text))])
        card = lambda **more: dict(actor=[dict(thing="theme card", **more)])
        bad = [caption("люблю тебя"), caption("for you ♥"), caption("愛してる", font="mono"), caption("أحبك", font="mono"), caption("hi 🌷"), petals("text:愛してる "), petals("text:   "), petals("  "),
               card(title="люблю"), card(words="愛: 5"), dict(actor=[dict(thing="boat with a name", words="Мама")]), dict(actor=[dict(thing="rose")], glyphs=dict(set=""))]
        for given, got in zip(bad, verdicts(bad)):
            with self.subTest(recipe=json.dumps(given, ensure_ascii=False)):
                self.assertTrue(got.get("problems"), got)
        good = [caption("люблю тебя", font="mono"), caption("for you ♥", font="mono"), caption("iyi ki doğdun, İpek’im… şğüöçı"), petals("text:люблю "), petals("text:ağaç ♥ "), petals("letters"), petals("·+x#"), card(title="İpek", words="çay: 9")]
        for given, got in zip(good, verdicts(good)):
            with self.subTest(recipe=json.dumps(given, ensure_ascii=False)):
                self.assertEqual(got.get("problems"), [])
                self.assertIsNone(self.engine(got["piece"]))

    def test_names_every_object_has(self):
        for got in verdicts([dict(actor=[dict(type=n)]) for n in ("toString", "constructor")] + [dict(look=dict(name="constructor"), actor=[dict(thing="rose")])]):
            self.assertNotIn("crash", got)
            self.assertTrue(got["problems"])

    def test_it_knows_where_things_are(self):
        """The place it names, against the drawing: depth, camera and angle included."""
        import numpy as np
        card = lambda at, **more: dict(piece=dict(seconds=10, wind=0), ending=dict(mode="cut"), actor=[dict(thing="the lovers", at=at, size=2.5, enter=[0, 4], entrance="still", **more.pop("own", {}))], **more)
        recipes = [card([.5, 1]), card([2, 3, 4]), card([2, 3, -4]), card([0, 1], own=dict(angle=90)), card([.5, 1], camera=dict(zoom=[1.5, 1.5], center=[1, 2])), card([-1, 4, 2], camera=dict(tilt=[25, 25], yaw=[10, 10]))]
        for given, got in zip(recipes, verdicts(recipes)):
            with self.subTest(recipe=json.dumps(given)):
                said = [int(x) for x in re.findall(r"-?\d+", got["notes"][0].split("takes up about")[1])[:4]]
                empty = json.loads(json.dumps(got["piece"]))
                empty["actor"] = [dict(type="motes", at=[90, 90, 0], count=1)]
                a, b = (self.bridge.load(json.dumps(p), 270).frame(1).astype(int) for p in (got["piece"], empty))
                y, x = np.nonzero(np.abs(a - b).sum(-1) > 12)
                drawn = [100 * x.min() / a.shape[1], 100 * x.max() / a.shape[1], 100 * y.min() / a.shape[0], 100 * y.max() / a.shape[0]]
                for p, q in zip(said, drawn):
                    self.assertLess(abs(min(max(p, 0), 100) - q), 5, (said, drawn))

    def test_the_tools(self):
        run = """import { answer } from './server.js'; import { readFileSync } from 'node:fs';
        const find = async () => JSON.stringify({ actor: [{ type: 'flower' }], gift: { to: 'Mia', note: 'between us' } }), out = [];
        for (const [name, args] of JSON.parse(readFileSync(0, 'utf8'))) out.push((await (await answer(new Request('https://asciiflora.com/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), find)).json()).result);
        console.log(JSON.stringify(out));"""
        topics = ["time", "camera", "scenes", "bouquet", "space", "motion", "rose", "nocturne", "glyphs"]
        calls = [["read_guide", dict(topics=[t])] for t in topics] + [["read_guide", dict(topics=["constructor"])], ["open_piece", dict(link="https://asciiflora.com/p/aaaaaaaaaa")]]
        got = json.loads(subprocess.run(["node", "--no-warnings", "--input-type=module", "-e", run], input=json.dumps(calls), capture_output=True, text=True, cwd=MCP, check=True).stdout)
        for topic, r in zip(topics, got):
            with self.subTest(topic=topic):
                self.assertNotIn("Nothing has this name", r["content"][0]["text"])
        self.assertIn("Nothing has this name", got[-2]["content"][0]["text"])
        self.assertNotIn("between us", got[-1]["content"][0]["text"])                                # what two people write to each other is not for an assistant
        self.assertNotIn("Mia", got[-1]["content"][0]["text"])
        self.assertIn("envelope", got[-1]["content"][0]["text"])

    def test_what_a_real_assistant_got_wrong(self):
        """Found with tests/assistant.py: requests answered by a model that had only the three tools."""
        tulips = lambda x: dict(piece=dict(seconds=14), look=dict(name="herbarium"), actor=[dict(thing="tulip", enter=[0, 4], each=[
            dict(at=[-2.1, 1.2], size=2.1, face=[-.1, .92, .36], then=[dict(time=[6.5, 8.5], at=[-1.4, 1], face=[.45, .8, .4])]), dict(at=[2.3, 2.9, -.4], size=2.6, face=[-.25, .9, .35], then=[dict(time=[6.8, 8.8], at=[x, 2.7, -.4], face=[-.45, .8, .4])])])])
        white = lambda *c: dict(look=dict(name="herbarium", ground="#ffffff"), actor=[dict(thing="peony", at=[0, 1.5], size=3, colors=dict(petal=list(c)))])
        words = dict(look=dict(name="risograph"), camera=dict(zoom=[1, 1.05], yaw=[-10, 8]), actor=[dict(thing="tulip", at=[.5, 1.4], size=4, face=[-.15, .9, .35])], caption=[dict(text="спасибо, бабушка.", at=[.08, .1], size=56, font="mono")])
        card = dict(actor=[dict(thing="theme card", title="us", words="his punctuality: 0\nlove: 10", size=6.6)])
        merged, apart, pale, folds, across, tiny, typed = verdicts([tulips(1.6), tulips(3.2), white("#5e594d", "#ece7db", "#faf7f0"), white("#4a463c", "#8f8877", "#ebe6da"), words, card, dict(actor=[dict(thing="flower", species="lily")])])
        self.assertIn("run into each other", "\n".join(merged["notes"]))
        self.assertNotIn("run into each other", "\n".join(apart["notes"]))
        self.assertIn("too pale", "\n".join(pale["problems"]))
        self.assertFalse(folds["problems"] + typed["problems"])
        self.assertIn("written across", "\n".join(across["notes"]))
        self.assertIn("at the top of the picture", "\n".join(across["notes"]))
        self.assertIn('"his punctuality" is too long', "\n".join(tiny["notes"]))

    def test_a_link_survives_a_slip(self):
        """An assistant writes a link out again, character by character. One wrong character must neither break it nor lead to another piece."""
        run = """import { pack, seal, unpack } from '../src/assets/share.js';
        const piece = { piece: { title: 'For Mia' }, actor: [{ type: 'flower', species: 'rose', at: [0.5, 1.4, 0], size: 3.4 }] }, old = await pack(piece), code = seal(old), want = JSON.stringify(piece), bad = [];
        const other = c => c === 'a' ? 'Z' : 'a', same = async c => { try { return JSON.stringify(await unpack(c)) === want; } catch { return false; } };
        for (let i = 1; i < code.length; i++) for (const c of [code.slice(0, i) + other(code[i]) + code.slice(i + 1), code.slice(0, i) + code.slice(i + 1), code.slice(0, i) + 'q' + code.slice(i), code.slice(0, i) + (code[i + 1] || '') + code[i] + code.slice(i + 2)]) if (!await same(c)) bad.push([i, c]);
        const cut = await unpack(code.slice(0, -9)).then(() => 'opened', () => 'refused');
        console.log(JSON.stringify({ old: await same(old), whole: await same('#' + code), bad, cut }));"""
        got = json.loads(subprocess.run(["node", "--no-warnings", "--input-type=module", "-e", run], capture_output=True, text=True, cwd=MCP, check=True).stdout)
        self.assertEqual(got, dict(old=True, whole=True, bad=[], cut="refused"))

    def test_it_says_that_a_piece_was_made(self):
        """The site counts what assistants make. It hears what happened and the language, never the piece. Refusals do not count."""
        run = """import { answer } from './server.js'; const out = [];
        for (const [name, args] of [['read_guide', {}], ['read_guide', { topics: ['rose'] }], ['make_piece', { piece: { actor: [{ thing: 'rose' }] } }], ['make_piece', { piece: { actor: [{ thing: 'rose' }] }, lang: 'tr' }], ['make_piece', { piece: {} }]])
          await answer(new Request('https://asciiflora.com/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), async () => null, (...a) => out.push(a));
        console.log(JSON.stringify(out));"""
        done = subprocess.run(["node", "--no-warnings", "--input-type=module", "-e", run], capture_output=True, text=True, cwd=MCP)
        self.assertEqual(json.loads(done.stdout or "0"), [["mcp_try", "en"], ["mcp", "en"], ["mcp", "tr"]], done.stderr)

    def test_whatever_the_editor_can_do(self):
        """Envelope, palettes, finished pieces, the events of its menu and the page in the right language: an assistant can do it too."""
        run = """import { readFileSync } from 'node:fs'; import D from './data.js'; import { check, THINGS } from './check.js'; import { answer } from './server.js'; import { unpack } from '../src/assets/share.js';
        import { PALETTES, build } from '../src/assets/palettes.js'; import { doorOf, gift } from '../src/assets/gift.js';
        const make = async (args, name = 'make_piece') => (await (await answer(new Request('https://asciiflora.com/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), async () => null)).json()).result;
        const out = { bad: [], drawn: [] }, fine = (what, p) => { const r = check(p); if (r.problems.length) out.bad.push([what, r.problems]); return r.piece; };
        // colours
        for (const p of [...Object.values(PALETTES).flat()]) for (const thing of ['rose', 'tulip', 'blue morpho', 'theme card', 'white swan', 'full moon']) {
          if (!THINGS[thing]) { out.bad.push(['no such thing', thing]); continue; }
          const made = fine(`${p.title}, ${thing}`, { look: { palette: p.title }, actor: [{ thing }], caption: [{ text: 'words' }] });
          if (JSON.stringify(made.look) !== JSON.stringify(build(p))) out.bad.push(['another palette', p.title]);
          if (thing === 'blue morpho') { if (made.actor[0].colors) out.bad.push(['keeps its own colours', p.title]); if (p.title === 'Iris') out.drawn.push(made); }
        }
        out.kept = fine('own colours', { look: { palette: 'Iris' }, actor: [{ thing: 'rose', colors: { petal: ['#5a1524', '#eab8a0'] } }] }).actor[0].colors;
        for (const ground of ['#ffffff', '#101014', '#f6f1ea', '#1d3b2a', '#f4c9d6']) for (const p of Object.values(PALETTES).flat()) if (fine(`${p.title} on ${ground}`, { look: { palette: p.title, ground }, actor: [{ thing: 'rose' }, { thing: 'rose', at: [2, 5], material: 'petal_alt' }] }).look.ground !== ground) out.bad.push(['another ground', p.title]);
        fine('surprise', { look: { palette: 'surprise', finish: { grain: 0.01 } }, actor: [{ thing: 'rose' }] });
        out.refused = [{ look: { palette: 'Midnight rosé' } }, { look: { palette: 'oxblood' } }, { look: { palette: 'Iris', mode: 'ink' } }, { gift: { to: 'x'.repeat(41) } }, { gift: { lang: 'de' } }, { gift: { too: 'Mia' } }, { gift: 'Mia' }].map(x => check({ actor: [{ thing: 'rose' }], ...x }).problems.join(' '));
        // what its menus hold
        for (const e of D.examples) fine(e.name, e.state);
        const source = readFileSync('../src/assets/editor.js', 'utf8'), menu = source.slice(source.indexOf('const EVENTS = {'), source.indexOf("const OWN = ['time', 'back', 'ease'];"));
        const params = a => ({ ...Object.fromEntries(Object.entries(D.actors[a.type]).map(([k, d]) => [k, d.default])), ...a });
        const EVENTS = new Function('round', 'get', 'inside', 'paintOf', 'palette', 'kindDoc', 'table', `${menu}; return EVENTS;`)(v => Math.round(v * 100) / 100, (s, k) => params(s)[k], (s, k) => s[k] || {}, s => D.paints[s.type][0], () => null, a => D.actors[a.type], s => s);
        out.events = 0;
        for (const [type, list] of Object.entries(EVENTS)) for (const [name, event] of Object.entries(list)) {
          const a = type === 'any' ? { type: 'flower', at: [0, 1, 0], size: 2 } : { ...Object.values(THINGS).find(t => t.type === type && !t.each), at: [0, 1, 0] };
          if (!('at' in D.actors[a.type])) delete a.at;
          fine(`${type} ${name}`, { piece: { seconds: 14 }, actor: [{ ...a, then: [{ time: [6, 8], ...event(a) }] }] }); out.events++;
        }
        // where the link leads
        out.links = [];
        for (const args of [{ piece: { actor: [{ thing: 'rose' }] } }, { piece: { actor: [{ thing: 'rose' }] }, lang: 'tr' }, { piece: { actor: [{ thing: 'rose' }], caption: [{ text: 'iyi ki doğdun.' }] } }, { piece: { actor: [{ thing: 'rose' }], gift: { to: 'Mia', note: 'between us', from: 'Leo' } } },
          { piece: { actor: [{ thing: 'rose' }], gift: {} }, lang: 'tr' }, { actor: [{ thing: 'rose' }], lang: 'tr' }]) {
          const r = await make(args), url = new URL(r.structuredContent.link), piece = await unpack(url.hash);
          out.links.push([url.pathname, gift(piece)]);
          if (url.pathname !== `/${doorOf(piece, args.lang || (args.piece?.caption ? 'tr' : 'en'))}/`) out.bad.push(['another door', url.pathname]);
        }
        out.topics = []; for (const t of ['palettes', 'examples', `example ${D.examples[0].name}`, 'gift', 'envelope']) out.topics.push((await make({ topics: [t] }, 'read_guide')).content[0].text.slice(0, 400));
        console.log(JSON.stringify(out));"""
        done = subprocess.run(["node", "--no-warnings", "--input-type=module", "-e", run], capture_output=True, text=True, cwd=MCP)
        self.assertEqual(done.returncode, 0, done.stderr)
        got = json.loads(done.stdout)
        self.assertEqual(got["bad"], [])
        self.assertGreater(got["events"], 35)
        self.assertEqual(got["kept"], dict(petal=["#5a1524", "#eab8a0"]))
        for text, part in zip(got["refused"], ['"Midnight rose"', '{"name": "oxblood"}', "brings its own mode", "41 characters", "gift.lang", '"to"', "must be a table"]):
            self.assertIn(part, text)
        self.assertEqual([p for p, _ in got["links"]], ["/v/", "/cicek/", "/cicek/", "/gift/", "/hediye/", "/cicek/"])
        self.assertEqual(got["links"][3][1], dict(to="Mia", note="between us", **{"from": "Leo"}, lang="en"))
        self.assertEqual(got["links"][4][1], dict(to="", note="", **{"from": ""}, lang="tr"))
        for text in got["topics"]:
            self.assertNotIn("Nothing has this name", text)
        self.engine(dict(got["drawn"][0], gift=dict(to="Mia")))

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
