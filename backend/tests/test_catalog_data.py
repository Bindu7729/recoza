"""
Catalog items never show invented data: items without real metadata report rating, reviews and store as missing.
Run from backend/: python tests/test_catalog_data.py
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import _isolated_store  # noqa: F401,E402
import main  # noqa: E402

g = main.graph_engine


class CatalogDataTest(unittest.TestCase):
    def test_placeholder_items_report_missing_data(self):
        pid = next((k for k, v in g.items_meta.items() if v.get("title", "").startswith("Toy Item ")), None)
        if pid is None:
            self.skipTest("no placeholder items left in the catalog")
        it = g.get_item(pid)
        self.assertFalse(it["has_details"])
        self.assertIsNone(it["average_rating"])
        self.assertIsNone(it["rating_number"])
        self.assertIsNone(it["store"])
        self.assertIsNone(it["image_url"])  # no guessed Amazon image for undescribed items

    def test_catalog_has_no_placeholder_rows(self):
        # All 2,132 placeholder rows were filled from Amazon Reviews 2023 (McAuley Lab) metadata.
        left = [k for k, v in g.items_meta.items() if v.get("title", "").startswith("Toy Item ") or not v.get("title")]
        self.assertEqual(left, [])
        fake = [k for k, v in g.items_meta.items() if v.get("store") == "Unknown" and v.get("rating_number") == 10]
        self.assertEqual(fake, [])

    def test_described_items_keep_their_data(self):
        it = g.get_item("B01KJEOCDW")  # LEGO Creator Mighty Dinosaur
        self.assertTrue(it["has_details"])
        self.assertEqual(it["store"], "LEGO")
        self.assertGreater(it["rating_number"], 1000)

    def test_explanations_never_print_missing_values(self):
        pid = next((k for k, v in g.items_meta.items() if v.get("title", "").startswith("Toy Item ")), None)
        if pid is None:
            self.skipTest("no placeholder items left in the catalog")
        memory = main.auth_store.get_or_create_memory("test-catalog-data")
        exp = main.explainer.explain_item(g.get_item(pid), memory, {"query": "toys"})
        text = " ".join([exp["primary_reason"], *exp.get("matching_attributes", [])])
        self.assertNotIn("None", text)
        self.assertNotIn("Unknown", text)


if __name__ == "__main__":
    unittest.main()
