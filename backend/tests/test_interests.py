"""
Every interest on the Personalization page maps to a catalog item, and picking one seeds memory once.
Run from backend/: python tests/test_interests.py
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import main  # noqa: E402

class InterestSeedTest(unittest.TestCase):
    def test_every_interest_has_a_seed(self):
        for interest in main.INTEREST_KEYWORDS:
            seed = main.interest_seed_item(interest)
            self.assertIsNotNone(seed, interest)
            self.assertIn(seed["parent_asin"], main.graph_engine.items_meta)

    def test_unknown_interest_seeds_nothing(self):
        self.assertIsNone(main.interest_seed_item("Not a real interest"))


if __name__ == "__main__":
    unittest.main()
