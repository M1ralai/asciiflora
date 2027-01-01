"""What a browser has to fetch for a page, and how long it may keep it: small font files (site/cut.py) and addresses that say what is in the file (letters(), early() and stamp() in site/build.py, site/src/_headers)."""
import fnmatch
import glob
import html
import io
import os
import re
import shutil
import sys
import tempfile
import unittest
from unittest import mock

from PIL import ImageFont

SITE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "site")
sys.path[:0] = [SITE, os.path.join(SITE, "js")]
import build  # noqa: E402
import compile as compiler  # noqa: E402
import cut  # noqa: E402

FONTS = ["DejaVuSansMono", "DejaVuSansMono-Bold"]


def read(*path, how="r"):
    with open(os.path.join(SITE, *path), how, encoding=None if "b" in how else "utf-8") as f:
        return f.read()


COMMON = re.compile(re.search(r"COMMON = /\^(\[.+?\])\*\$/", read("js", "font.js"))[1])


class Fonts(unittest.TestCase):
    def test_the_small_files_look_the_same(self):
        for name in FONTS:
            whole = read("fonts", name + ".ttf", how="rb")
            few = [c for c in cut.characters(whole) if COMMON.match(chr(c))]
            small = cut.cut(whole, few)
            self.assertEqual(sorted(cut.characters(small)), sorted(few))
            self.assertLess(len(small) * 4, len(whole))
            for size in (11, 27):
                a, b = (ImageFont.truetype(io.BytesIO(data), size) for data in (whole, small))
                self.assertEqual(a.getmetrics(), b.getmetrics())
                for c in map(chr, few):
                    self.assertEqual((a.getlength(c), a.getbbox(c), bytes(a.getmask(c))), (b.getlength(c), b.getbbox(c), bytes(b.getmask(c))), f"{name} {size} {c}")

    def test_they_are_enough_for_the_site(self):
        """One character beyond COMMON, and every visitor of that page fetches the whole font: 200 KB more. In the engine it would be a hole in the picture, since a worker looks only at the piece (fetchFont)."""
        have = {chr(c) for c in cut.characters(read("fonts", FONTS[0] + ".ttf", how="rb"))}
        for path in [*glob.glob(os.path.join(SITE, "..", "asciiflora", "**", "*.py"), recursive=True), *glob.glob(os.path.join(SITE, "..", "plugins", "*.py")), *glob.glob(os.path.join(SITE, "*.html")), *glob.glob(os.path.join(SITE, "src", "**", "*.html"), recursive=True), *glob.glob(os.path.join(SITE, "src", "assets", "*.js")), *glob.glob(os.path.join(SITE, "pieces", "*.json")), *glob.glob(os.path.join(SITE, "plain", "*"))]:
            self.assertEqual({c for c in html.unescape(read(path)) if c in have and not COMMON.match(c)}, set(), path)


class Addresses(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.folder.cleanup)
        cls.first = os.path.join(cls.folder.name, "first")
        for what in ("assets", "editor", "v", "mcp"):
            shutil.copytree(os.path.join(SITE, "src", what), os.path.join(cls.first, what))
        shutil.copytree(os.path.join(SITE, "fonts"), os.path.join(cls.first, "fonts"))
        compiler.build(os.path.join(cls.first, "assets", "engine"))
        with open(os.path.join(cls.first, "assets", "data.js"), "w") as f:
            f.write("export default {};\n")
        with mock.patch.object(build, "DIST", cls.first):
            build.letters()

    def site(self, path=None, old="", new=""):
        """A small site with one thing changed in it. -> its folder, and the marks in its addresses"""
        folder = tempfile.mkdtemp(dir=self.folder.name)
        shutil.copytree(self.first, folder, dirs_exist_ok=True)
        if path:
            with open(os.path.join(folder, path), encoding="utf-8") as f:
                text = f.read()
            self.assertIn(old, text)
            with open(os.path.join(folder, path), "w", encoding="utf-8") as f:
                f.write(text.replace(old, new, 1))
        with mock.patch.object(build, "DIST", folder):
            build.early()
            build.stamp()
        names = os.listdir(folder)
        page = read(folder, "v", "index.html")
        return folder, {"scripts": next(n for n in names if n.startswith("assets")), "engine": next(n for n in names if n.startswith("engine")), "fonts": re.search(r"\.ttf(\?v=\w+)", page)[1]}

    def test_every_address_leads_to_a_file(self):
        folder, _ = self.site()
        rules = [line.strip() for line in re.findall(r"^(/\S+)\n\s+Cache-Control: .*immutable", read("src", "_headers"), re.M)]
        seen = set()
        for path in glob.glob(os.path.join(folder, "**", "*.*"), recursive=True):
            how = {"html": r"""(?:href|src)="([^":#]+\.(?:js|css|ttf)[^"]*)\"""", "css": r"url\(([^)]+\.ttf[^)]*)\)", "js": r"""(?:^(?:import|export)\b[^'"]*|import\(|new URL\()['"](\.[^'"]+\.(?:js|txt))['"]"""}.get(path.rsplit(".", 1)[1])
            for to in re.findall(how, read(path), re.M) if how else ():
                file = os.path.normpath(os.path.join(os.path.dirname(path), to.split("?")[0]))
                seen.add(file)
                self.assertTrue(os.path.isfile(file), f"{os.path.relpath(path, folder)} asks for {to}")
                address = "/" + os.path.relpath(file, folder)
                self.assertTrue(any(fnmatch.fnmatch(address, r) for r in rules), address)                                          # a browser may keep it for good
                self.assertRegex(address + to, r"-[0-9a-f]{10}/|\?v=[0-9a-f]{10}$")                                                 # because another content would have another address
        self.assertGreater(len(seen), 40)

    def test_only_what_has_changed_is_fetched_again(self):
        _, as_it_is = self.site()
        self.assertEqual(self.site()[1], as_it_is)
        other = lambda *change: {k for k, v in self.site(*change)[1].items() if v != as_it_is[k]}
        self.assertEqual(other("mcp/index.html", "</h1>", "!</h1>"), set())                                                         # a word on a page
        self.assertEqual(other("assets/app.css", "}", "} "), {"scripts"})
        self.assertEqual(other("assets/engine/core.js", "\n", "\n\n"), {"scripts", "engine"})                                      # the scripts say where the engine is


if __name__ == "__main__":
    unittest.main()
