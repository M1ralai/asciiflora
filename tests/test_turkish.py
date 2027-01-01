"""Nearly every page of the site is there in English and in Turkish, and one script serves both. Whatever it says is looked up in a table by its English sentence (site/src/assets/*-tr.js)."""
import json
import os
import re
import shutil
import subprocess
import sys
import tomllib
import unittest

SITE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "site")
sys.path.insert(0, SITE)
import build  # noqa: E402

OWN = {"enter", "motion", "entrance", "habit", "pose", "shape", "stem"}                    # the editor asks for these in words of its own and never shows what the engine calls them


def read(path):
    with open(os.path.join(SITE, path), encoding="utf-8") as f:
        return f.read()


def table(*names):
    """The Turkish sentences of these files by the English ones. A sentence that bends with what stands in it is a function and comes as None."""
    script = "const all = {}, speak = t => { for (const k in t) all[k] = typeof t[k] === 'function' ? null : t[k]; };\n"
    for name in names:
        script += "{" + re.sub(r"^(await )?import\b.*$", "", read(f"src/assets/{name}.js"), flags=re.M) + "}\n"
    return json.loads(subprocess.run(["node", "--input-type=module", "-e", script + "console.log(JSON.stringify(all));"], capture_output=True, text=True, check=True).stdout)


def sentences(text, before=""):
    return {s.replace("\\'", "'") for s in re.findall(before + r"'((?:[^'\\\n]|\\.)*)'", re.sub(r"^\s*//.*$", "", text, flags=re.M))}


@unittest.skipUnless(shutil.which("node"), "needs node")
class Turkish(unittest.TestCase):
    def test_both_languages_are_one_page(self):
        pairs = [(f"src/{one}/index.html", f"src/{other}/index.html") for one, other in (("me", "tr/ciceklerim"), ("editor", "tr/cicek-editoru"), ("video-to-ascii", "tr/videodan-ascii"), ("ascii-flowers", "tr/ascii-cicekler"), ("mcp", "tr/yapay-zeka"), ("privacy", "tr/gizlilik"))]
        for one, other in (*pairs, ("example.html", "ornek.html"), ("src/404.html", "src/tr/404.html")):
            en, tr = (read(page).partition("<body")[2] for page in (one, other))
            for what in (r'\bid="([^"]*)"', r'class="([^"]*)"', r'value="([^"]*)"', r'data-to="([^"]*)"', r"<(\w+)"):
                self.assertEqual(re.findall(what, en), re.findall(what, tr), one)
        self.assertIn('content="noindex"', read("src/tr/ciceklerim/index.html"))

    def test_the_shelf(self):
        """Every sentence of me.js and account.js has a Turkish one, and none is left over from a sentence that somebody has changed, here or on the server."""
        words, here = table("account-tr", "me-tr"), read("src/assets/me.js") + read("src/assets/account.js")
        self.assertEqual(sorted({s for s in sentences(here) if re.match("[A-Z][a-z]", s)} - set(words)), [])
        self.assertEqual([s for s in words if f"'{s}'" not in here + read("src/assets/share.js") + read("api/app.js")], [])
        for en, tr in words.items():
            self.assertEqual(en.count("#"), tr.count("#"), en)

    def test_what_the_editor_says(self):
        words, script = table("account-tr", "palettes-tr", "editor-tr"), read("src/assets/editor.js")
        said = sentences(script, r"\bsay\(") | {s for s in sentences(script) if re.match("[A-Z][a-z]", s)}
        self.assertEqual(sorted(said - set(words) - {"AbortError", "Backspace", "Escape"}), [])
        self.assertEqual([en for en, tr in words.items() if tr is not None and en.count("#") != tr.count("#")], [])

    def test_letters_the_font_does_not_have(self):
        """The engine says it to somebody who wrote a sentence, in the editor as on the page of a link."""
        says = re.search(r"LACKING = '(.+?)';", read("js/core.js"))[1]
        self.assertIn(says, table("editor-tr"))
        self.assertIn(f"'{says}': '", read("src/assets/view.js"))

    def test_what_the_page_for_films_says(self):
        """Every sentence of video.js and its threads, the names of all palettes, and nothing left over."""
        words, own, script, colours = table("palettes-tr", "video-tr"), table("video-tr"), read("src/assets/video.js"), read("src/assets/palettes.js")
        here = script + read("src/assets/mp4.js") + read("src/assets/video-worker.js")
        said = sentences(here, r"\bsay\(") | {s for s in sentences(here) if re.match("[A-Z][a-z]+ [a-z]", s)} | sentences(re.search(r"SHAPES = \{(.*?)\};", script)[1]) | sentences(script, "title: ")
        said |= {title for title, _ in re.findall(r"\bP\('([^']+)'[^']*'(\w+)'", colours)} | set(re.findall(r"^  (\w+): \[$", colours, re.M)) | {"Originals", *build.reference()["looks"]}
        self.assertEqual(sorted(said - set(words)), [])
        self.assertEqual([s for s in own if f"'{s}'" not in here], [])
        self.assertEqual([en for en, tr in words.items() if en.count("#") != tr.count("#")], [])

    def test_what_the_engine_has_a_name_for(self):
        """A new setting, a new thing, a new palette or a new sentence in an example needs its Turkish one, or it stands in the Turkish editor in English."""
        words, script, colours, ref, missing = table("account-tr", "palettes-tr", "editor-tr"), read("src/assets/editor.js"), read("src/assets/palettes.js"), build.reference(), set()

        def says(*all_):                                                                   # say() in account.js
            missing.update(s for s in all_ if s and s not in words)

        def names(place, *all_):                                                           # words() in editor.js: the word at its place, or the word alone
            missing.update(f"{place}/{k}" for k in map(str, all_) if not {x.replace("_", " ") for x in (k, f"{place}/{k}")} & set(words))
        for kind, settings in {**ref["actors"], "shape": ref["shape"]}.items():
            for name, about in settings.items():
                for key, (_, help_, *_) in about.get("keys", {}).items():
                    names(name, key)
                    says(help_)
                if name not in OWN:
                    names(kind, name)
                    names(name, *(about.get("choices") or []))
                    says(about["help"])
        for section, key in {*re.findall(r"\bnum\('(\w+)', '(\w+)'", script), *(("scroll", k) for k in re.findall(r"\bnum\('(\w+)', \[", script))}:
            says(ref["sections"][section][key]["help"])
        for box in ref["collections"]:
            says(box["title"], box["note"], *(thing["label"] for thing in box["things"]))
        says(*ref["looks"], *(look["note"] for look in ref["looks"].values()))
        for title, harmony in re.findall(r"\bP\('([^']+)'[^']*'(\w+)'", colours):
            says(title, f"{harmony} harmony")
        names("material", *ref["materials"], *(m for all_ in ref["paints"].values() for m in all_))
        names("set", *ref["glyph_sets"])
        names("species", *ref["species"])

        def inside(x, key=""):                                                             # as the first lines of editor.js go through an example
            if isinstance(x, (dict, list)):
                for k, v in x.items() if isinstance(x, dict) else ((key, v) for v in x):
                    inside(v, k)
            elif isinstance(x, str):
                says(x.removeprefix("text:").strip() if x.startswith("text:") else x if key in ("title", "text") else "")
        for name in build.ORDER:
            with open(os.path.join(SITE, "..", "examples", name, "piece.toml"), "rb") as f:
                inside(tomllib.load(f))
        self.assertEqual(sorted(missing - {"Cosmos bipinnatus"}), [])                      # Latin is Latin everywhere


if __name__ == "__main__":
    unittest.main()
