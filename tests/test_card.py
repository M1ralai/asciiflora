"""The command line's way to the graphics card: the same picture as the engine's own, and a whole video whatever goes wrong."""
import os
import tempfile
import unittest
from unittest import mock

import numpy as np

from asciiflora import card, render
from asciiflora.piece import Piece

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PIECE = """
[piece]
width = 540
height = 960
seconds = 4
plugins = ["lamp.py", "sky.py"]
[scroll]
show = true
text = "words of my own "
[[caption]]
text = "hello"
enter = [0.2, 1]
[[actor]]
type = "lamp"
size = 2.5
enter = [0, 1]
[[actor]]
type = "moon"
at = [0, 4, 0]
enter = [0, 1]
"""
LAMP = """from asciiflora.extend import *


@actor("lamp")
class Lamp(Actor):
    def draw(self, scene, t):
        p, n = ellipsoid([.5, .8, .5], int(self.size * scene.px * 2))
        scene.add(p * self.size + f32(self.at), n, "petal", .8)
"""


class Card(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.TemporaryDirectory()
        for name, text in (("piece.toml", PIECE), ("lamp.py", LAMP)):
            with open(os.path.join(cls.folder.name, name), "w") as f:
                f.write(text)
        cls.piece = Piece(cls.folder.name)
        cls.times = [2 + k / 15 for k in range(22)]

    @classmethod
    def tearDownClass(cls):
        cls.folder.cleanup()

    def film(self):
        said = []
        out = list(render.film(self.piece, self.times, jobs=1, log=said.append))
        self.assertEqual([len(x) for x in out], [540 * 960 * 3 // 2] * len(self.times))
        return out, " ".join(said)

    def test_colours(self):
        for rgb, yuv in (((255, 255, 255), (235, 128, 128)), ((0, 0, 0), (16, 128, 128)), ((255, 0, 0), (63, 102, 240))):
            data = np.frombuffer(card.i420(np.full((4, 8, 3), rgb, np.uint8)), np.uint8)
            self.assertTrue(np.allclose([data[0], data[32], data[40]], yuv, atol=1), (rgb, data))

    def test_check_uses_a_full_picture(self):
        t, stats = card.formed(self.piece), {}
        self.assertTrue(1 <= t < 2.6)
        frame = self.piece.frame(t, stats)
        self.assertLess(card.far(self.piece, frame, stats["ink"], card.i420(frame)), .01)
        self.assertGreater(card.far(self.piece, frame, stats["ink"], card.i420(np.zeros_like(frame))), 2 * card.LIMIT)
        self.assertIsNone(card.far(self.piece, frame, 0 * stats["ink"], card.i420(frame)))

    def test_without_a_browser(self):
        with mock.patch.dict(os.environ, ASCIIFLORA_BROWSER=""):
            self.assertIn("with the processor", self.film()[1])

    @unittest.skipUnless(card.browser(), "no browser here")
    def test_own_plugin_and_a_browser_that_dies(self):
        out, said = self.film()
        if "with the graphics card" not in said:
            self.assertIn("no graphics card", said)
            self.skipTest("no graphics card here")
        real = card.Studio._wait

        def dies(studio, k):
            if k == 14:
                studio.browser.kill()
            return real(studio, k)
        with mock.patch.object(card.Studio, "_wait", dies):
            self.assertIn("with the processor", self.film()[1])


if __name__ == "__main__":
    unittest.main()
