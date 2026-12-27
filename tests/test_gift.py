"""A shared piece may carry a gift (site/src/assets/gift.js). The engine and the downloaded piece.toml never see it."""
import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [ROOT, os.path.join(ROOT, "site")]
import bridge


class Gift(unittest.TestCase):
    def test_left_out(self):
        piece = dict(actor=[dict(type="flower")])
        self.assertEqual(bridge.clean(dict(piece, gift=dict(to="Nora", note="x" * 5000, more=[[]]))), bridge.clean(piece))
        json.dumps(bridge.clean(piece))


if __name__ == "__main__":
    unittest.main()
