"""What the website's pages share: the menu and the end, one list each, and the form that turns a sentence into a flower."""
import glob
import json
import os
import re
import sys
import unittest

SITE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "site")
sys.path.insert(0, SITE)
import build  # noqa: E402

PAGES = {"en": ["", "me/", "valentines-day/", "examples/three/", "404.html"], "tr": ["tr/", "sevgililer-gunu/"]}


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
        self.assertIn('href="../sevgililer-gunu/" aria-current="page"', tr)
        self.assertIn('href="tr/" hreflang="tr"', build.menu("", "en", ""))
        self.assertIn('href="/me/"', build.menu("404.html", "en", "/"))
        for lang, pages in PAGES.items():
            for page in pages:
                self.assertNotIn('href=""', build.menu(page, lang, "") + build.foot(page, lang, ""))

    def test_every_link_leads_somewhere(self):
        for lang in PAGES:
            for to in re.findall(r'href="([^"]*)"', build.menu("404.html", lang, "/") + build.foot("404.html", lang, "/")):
                if to != build.SOURCE:
                    page, _, place = to.removeprefix("/").partition("#")
                    text = read(os.path.join(SITE, "src", page, "index.html"))
                    self.assertTrue(not place or f'id="{place}"' in text, to)

    def test_no_page_writes_its_own(self):
        for path in [*glob.glob(os.path.join(SITE, "src", "**", "*.html"), recursive=True), os.path.join(SITE, "example.html")]:
            text = read(path)
            self.assertNotIn("<nav", text, path)
            self.assertEqual("<!-- nav -->" in text, "<!-- foot -->" in text, path)                 # whoever has a menu has an end


class Form(unittest.TestCase):
    pages = {p: read(os.path.join(SITE, "src", p, "index.html")) for p in ("", "tr", "digital-bouquet", "valentines-day", "sevgililer-gunu")}

    def test_every_page_with_a_sentence(self):
        found = [os.path.relpath(os.path.dirname(p), os.path.join(SITE, "src")) for p in glob.glob(os.path.join(SITE, "src", "**", "index.html"), recursive=True) if 'id="sentence"' in read(p)]
        self.assertEqual({p.replace(".", "") for p in found}, set(self.pages))

    def test_envelope(self):
        for page, text in self.pages.items():
            self.assertEqual(text.count("<!-- wrap -->"), 1, page)
            lang = re.search(r'<html lang="(\w+)"', text)[1]
            for field in ("to", "note", "from"):                                    # words.js looks for all of them
                self.assertEqual(build.wrap(lang).count(f'id="{field}"'), 1)
                self.assertNotIn(f'id="{field}"', text, page)
            self.assertNotIn("<details open", build.wrap(lang))                     # the flower first, the envelope for those who want one

    def test_example_is_in_the_petals(self):
        """What the empty field shows is what the flower on the page is made of, and what comes when nobody types anything."""
        for page, text in self.pages.items():
            shown = re.search(r'id="sentence"[^>]*placeholder="([^"]+)"', text)[1]
            offers = re.findall(r'data-piece="\{piece:([\w-]+)\}" data-say="([^"]+)"( checked)?', text)
            if offers:
                self.assertEqual([say for _, say, first in offers if first], [shown], page)
            for name, say in [o[:2] for o in offers] or [(re.search(r"\{piece:([\w-]+)\}", text)[1], shown)]:
                piece = json.loads(read(os.path.join(SITE, "pieces", name + ".json")))
                self.assertEqual(piece["glyphs"]["materials"]["petal"], f"text:{say} ", f"{page} {name}")


if __name__ == "__main__":
    unittest.main()
