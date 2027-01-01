"""What the website's pages share: the menu and the end, one list each, the two languages, and the form that turns a sentence into a flower."""
import glob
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

PAGES = {"en": ["", "me/", "valentines-day/", "video-to-ascii/", "ascii-flowers/", "mcp/", "privacy/", "examples/three/", "digital-bouquet/", "404.html"],
         "tr": ["tr/", "ciceklerim/", "sevgililer-gunu/", "videodan-ascii/", "ascii-cicekler/", "yapay-zeka/", "gizlilik/", "ornekler/uc-lale/", "404-tr.html"]}


def words(text):
    return [w.strip() for w in re.findall(r"<a [^>]*>([^<]+)", text)]


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


class Menu(unittest.TestCase):
    def test_same_links_everywhere(self):
        for lang, pages in PAGES.items():
            for part in (build.menu, build.foot):
                self.assertEqual(len({tuple(words(part(p, lang, "../"))) for p in pages}), 1)

    def test_things_to_do_come_first(self):
        self.assertEqual(words(build.menu("", "en", ""))[:4], ["asciiflora", "Send flowers", "Editor", "Video to ASCII"])
        self.assertEqual(words(build.menu("tr/", "tr", "../"))[:4], ["asciiflora", "Çiçek gönder", "Editör", "Videodan ASCII"])

    def test_language_and_home(self):
        tr = build.menu("sevgililer-gunu/", "tr", "../")
        self.assertIn('class="mark" href="../tr/"', tr)
        self.assertIn('href="../valentines-day/" hreflang="en"', tr)
        self.assertIn('href="../sevgililer-gunu/" aria-current="page"', build.foot("sevgililer-gunu/", "tr", "../"))
        self.assertIn('href="tr/" hreflang="tr"', build.menu("", "en", ""))
        self.assertIn('href="../ciceklerim/"', tr)
        self.assertIn('href="../cicek-editoru/"', tr)
        self.assertIn('href="../me/" hreflang="en"', build.menu("ciceklerim/", "tr", "../"))
        self.assertIn('href="/me/"', build.menu("404.html", "en", "/"))
        for lang, pages in PAGES.items():
            for page in pages:
                self.assertNotIn('href=""', build.menu(page, lang, "") + build.foot(page, lang, ""))

    def test_a_language_is_kept(self):
        """Pages that are only there in English lead whoever reads the site in Turkish back to the Turkish pages (data-tr, account.js), and the Turkish pages say what is English."""
        turkish = ["/tr/", "/cicek-editoru/", "/videodan-ascii/", "/ciceklerim/", "/yapay-zeka/", "/tr/#ornekler", "/gizlilik/"]
        for lang, pages in PAGES.items():
            for page in pages:
                self.assertEqual(re.findall('data-tr="([^"]*)"', build.menu(page, lang, "/")), turkish if page in ("digital-bouquet/", "404.html") else [], page)
        for page, other in (("editor", "cicek-editoru"), ("cicek-editoru", "editor")):                  # both editors have a bar of their own instead of the menu. Each stays in its language and leads to the other one
            text = read(os.path.join(SITE, "src", page, "index.html"))
            self.assertNotIn("data-tr", text)
            self.assertEqual(re.findall(r'id="tongue" href="([^"]*)"', text), [f"../{other}/"])
        for part in (build.menu("tr/", "tr", "../"), build.foot("tr/", "tr", "../")):
            for to, rest in re.findall(r'<a[^>]*? href="([^"]*)"([^>]*)>', part):
                self.assertEqual('hreflang="en"' in rest, "//" not in to and build.tongue(to.removeprefix("../")) == "en", to)
        self.assertEqual(re.findall('hreflang="en"[^>]*>([^<]*)', build.menu("tr/", "tr", "../")), ["English"])                                                 # everything on the menu is there in Turkish
        for path in [*glob.glob(os.path.join(SITE, "src", "**", "*.html"), recursive=True), os.path.join(SITE, "ornek.html")]:
            if '<html lang="tr">' in (text := read(path)):
                for to, rest in re.findall(r'<a[^>]*? href="(?:\.\./)+([\w-]+/)[^"]*"([^>]*)>', text):
                    self.assertTrue(build.tongue(to) == "tr" or 'hreflang="en"' in rest, f"{path} leads to {to}")

    def test_the_same_page_in_the_other_language(self):
        """Each names the other one for search engines, the menu of each leads to the other, and both are on the map of the site."""
        for page, other in build.TWIN.items():
            lang, up = build.tongue(page), "../" * page.count("/")
            self.assertNotEqual(lang, build.tongue(other))
            self.assertIn(f'class="tongue" href="{up}{other or ("" if up else "./")}"', build.menu(page, lang, up))
            en, tr = (page, other) if lang == "en" else (other, page)
            if page in ("me/", "ciceklerim/"):                                      # a shelf is for one person: nobody searches for it
                self.assertNotIn(page, build.LISTED)
                continue
            self.assertIn(page, build.LISTED)
            path = os.path.join(SITE, "src", page, "index.html")
            text = read(path) if os.path.exists(path) else read(os.path.join(SITE, "example.html" if lang == "en" else "ornek.html"))
            self.assertIn(f'<html lang="{lang}">', text)
            head = build.pair(page, text).partition("<body")[0]
            for code, to in (("en", en), ("tr", tr), ("x-default", en)):
                self.assertEqual(head.count(f'<link rel="alternate" hreflang="{code}" href="{build.SITE}{to}">'), 1, page)

    def test_every_link_leads_somewhere(self):
        for lang in PAGES:
            for to in re.findall(r'(?:href|data-tr)="([^"]*)"', build.menu("404.html", lang, "/") + build.foot("404.html", lang, "/") + build.season(lang, "/")):
                if to != build.SOURCE:
                    page, _, place = to.removeprefix("/").partition("#")
                    text = read(os.path.join(SITE, "src", page, "index.html"))
                    self.assertTrue(not place or f'id="{place}"' in text, to)

    def test_a_day_has_its_place(self):
        """A page about one day is not in the menu. It is at the end of every page all year, and on both front pages while its time lasts."""
        for lang, home in (("en", ""), ("tr", "tr/")):
            self.assertEqual(read(os.path.join(SITE, "src", home, "index.html")).count("<!-- season -->"), 1)
            for _, _, to in build.SEASON:
                self.assertNotIn(to[lang][0], build.menu(home, lang, ""))
                self.assertIn(f'href="{to[lang][0]}"', build.foot(home, lang, ""))
                self.assertIn(f'href="{to[lang][0]}"', build.season(lang, ""))

    @unittest.skipUnless(shutil.which("node"), "needs node")
    def test_the_season_begins_and_ends_by_itself(self):
        script = re.search("<script>(.*?)</script>", build.season("en", ""))[1]
        days = ["2027-01-14T23:59", "2027-01-15T00:00", "2027-01-31T12:00", "2027-02-01T12:00", "2028-02-14T23:59", "2028-02-15T00:00", "2027-12-31T23:59"]
        run = f"""for (const now of {json.dumps(days)}) {{ const line = {{}}, D = Date; new Function('Date', 'document', {json.dumps(script)})(class extends D {{ constructor() {{ super(now); }} }}, {{ currentScript: {{ previousElementSibling: line }} }}); console.log(!line.hidden); }}"""
        said = subprocess.run(["node", "-e", run], capture_output=True, text=True, check=True).stdout.split()
        self.assertEqual(said, ["false", "true", "true", "true", "true", "false", "false"])

    def test_no_page_writes_its_own(self):
        for path in [*glob.glob(os.path.join(SITE, "src", "**", "*.html"), recursive=True), os.path.join(SITE, "example.html")]:
            text = read(path)
            self.assertNotRegex(text, '<nav(?![^>]* id="tabs")', path)                             # those are the five parts of the editor on a phone
            self.assertEqual("<!-- nav -->" in text, "<!-- foot -->" in text, path)                 # whoever has a menu has an end


class Form(unittest.TestCase):
    pages = {p: read(os.path.join(SITE, "src", p, "index.html")) for p in ("", "tr", "digital-bouquet", "valentines-day", "sevgililer-gunu")}

    def test_every_page_with_a_sentence(self):
        found = [os.path.relpath(os.path.dirname(p), os.path.join(SITE, "src")) for p in glob.glob(os.path.join(SITE, "src", "**", "index.html"), recursive=True) if 'id="sentence"' in read(p)]
        self.assertEqual({p.replace(".", "") for p in found}, set(self.pages))

    def test_first_the_flower(self):
        """A form asks for a sentence and for nothing else that has to be written. The envelope comes when the flower is there (send.js)."""
        for page, text in {**self.pages, **{p: read(os.path.join(SITE, p)) for p in ("src/404.html", "src/404-tr.html", "example.html", "ornek.html")}}.items():
            self.assertEqual(re.findall(r"<(?:input|textarea|select)[^>]*", text), re.findall(r'<input id="sentence"[^>]*', text), page)
            self.assertEqual(text.count('id="sentence"'), 1, page)

    def test_example_is_in_the_petals(self):
        """What the empty field shows is what the flower on the page is made of, and what comes when nobody types anything."""
        for page, text in self.pages.items():
            shown, first = re.search(r'id="sentence"[^>]*placeholder="([^"]+)"', text)[1], (self.offers(text) or re.findall(r"\{piece:([\w-]+)\}", text))[0]
            self.assertEqual(json.loads(read(os.path.join(SITE, "pieces", first + ".json")))["glyphs"]["materials"]["petal"], f"text:{shown} ", page)
            self.assertRegex(text, rf'<video [^>]*src="(\.\./)?clips/{first}\.mp4"')

    def test_the_page_of_an_example(self):
        """Its field shows what the petals say. Where they say nothing yet, it shows what they could say."""
        for name in build.ORDER:
            with open(os.path.join(SITE, "..", "examples", name, "piece.toml"), "rb") as f:
                piece = tomllib.load(f)
            letters = [piece.get("glyphs", {}).get("materials", {}), *(a.get("glyphs", {}) for a in piece["actor"])]
            written = {x["petal"].removeprefix("text:").strip(" .") for x in letters if x.get("petal", "").startswith("text:")}
            self.assertTrue(build.ABOUT[name][3] and written <= {build.ABOUT[name][3]}, name)
            there, _, _, _, says = build.ORNEK[name]
            self.assertTrue(says and {build.in_turkish(f"text:{w} .").removeprefix("text:").strip(" .") for w in written} <= {says}, name)
            self.assertEqual(build.speaks(piece), os.path.exists(os.path.join(SITE, "src", "clips", there + ".mp4")), f"{there}: python site/clips.py {there}")             # words in the picture: a film of its own

    def offers(self, text):
        return "".join(re.findall(r"<!-- kinds ([\w -]+) -->", text)).split()

    def test_choice(self):
        """Every form that sends a gift asks the same question, and everything it offers is there: the piece, its film, the small film."""
        en, tr = ({page: [build.KINDS[lang][1][n][0] for n in self.offers(self.pages[page])] for page in pages} for lang, pages in (("en", ["digital-bouquet", "valentines-day"]), ("tr", ["tr", "sevgililer-gunu"])))
        self.assertEqual(en["valentines-day"], tr["sevgililer-gunu"])
        self.assertEqual(en["digital-bouquet"], tr["tr"][1:])                       # the Turkish front page is the gift page too. Its first is the tulip that is already there
        self.assertLessEqual(set(en["valentines-day"]), set(en["digital-bouquet"]))
        for lang, (_, all_) in build.KINDS.items():
            self.assertLessEqual({n for p in self.pages.values() if f'<html lang="{lang}">' in p for n in self.offers(p)}, set(all_))
            for name, (small, *_) in all_.items():
                for file in (f"pieces/{name}.json", f"src/clips/{name}.mp4", f"src/clips/{small}-small.mp4", f"src/clips/{small}-small.webp"):
                    self.assertTrue(os.path.exists(os.path.join(SITE, file)), file)
            first, *rest = re.findall("<input[^>]*>", build.kinds(lang, list(all_)))
            self.assertIn(" checked", first)
            self.assertNotIn(" checked", "".join(rest))
            self.assertNotRegex(build.kinds(lang, list(all_), later=True), r'<video[^>]* (src|poster)="')         # closed: nothing is fetched before somebody opens it


if __name__ == "__main__":
    unittest.main()
