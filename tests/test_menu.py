"""The menu of the website: one list, the same order on every page."""
import os
import re
import sys
import unittest

SITE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "site")
sys.path.insert(0, SITE)
import build  # noqa: E402


class Menu(unittest.TestCase):
    def test_same_links_everywhere(self):
        words = lambda *a: re.findall(r">([^<]+)</a>", build.menu(*a))
        for lang, pages in (("en", ["", "me/", "valentines-day/", "examples/three/", "404.html"]), ("tr", ["tr/", "sevgililer-gunu/"])):
            self.assertEqual(len({tuple(words(p, lang, "../")) for p in pages}), 1)

    def test_language_and_home(self):
        tr = build.menu("sevgililer-gunu/", "tr", "../")
        self.assertIn('class="mark" href="../tr/"', tr)
        self.assertIn('href="../valentines-day/" hreflang="en"', tr)
        self.assertIn('href="../sevgililer-gunu/" aria-current="page"', tr)
        self.assertIn('href="tr/" hreflang="tr"', build.menu("", "en", ""))
        self.assertNotIn('href=""', build.menu("", "en", ""))
        self.assertIn('href="/me/"', build.menu("404.html", "en", "/"))

    def test_no_page_writes_its_own(self):
        for folder, _, files in os.walk(os.path.join(SITE, "src")):
            for name in files:
                if name.endswith(".html"):
                    with open(os.path.join(folder, name), encoding="utf-8") as f:
                        self.assertNotIn("<nav", f.read(), name)


if __name__ == "__main__":
    unittest.main()
