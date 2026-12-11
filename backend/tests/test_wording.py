"""
User-facing wording: no internal terms, no echoed questions, no toys in gadget answers, sensible chat titles.
Run from backend/: python tests/test_wording.py
"""
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import _isolated_store  # noqa: F401,E402
import main  # noqa: E402

JARGON = ("Louvain", "degree", "MMR", "topolog", "cluster", "None", "Unknown", "Directly satisfies")


def ask(session: str, message: str) -> dict:
    with mock.patch.object(main.assistant, "api_key", ""):  # rule-based replies: no network
        return main.run_pipeline("guest_wording_test", session, message)[0]


class WordingTest(unittest.TestCase):
    def test_explanations_are_plain_and_specific(self):
        resp = ask("w1", "building sets under 40 dollars")
        self.assertTrue(resp["items"])
        for it in resp["items"]:
            why = it["explanation"]["primary_reason"]
            for term in JARGON:
                self.assertNotIn(term, why)
            self.assertNotIn("building sets under 40 dollars", why)  # never echoes the question

    def test_laptop_answers_contain_only_laptops(self):
        resp = ask("w2", "a laptop for coding under ₹70,000")
        self.assertTrue(resp["items"])
        self.assertTrue(all(main.graph_engine.is_laptop(it["item_id"]) for it in resp["items"]))
        self.assertIsNone(resp["extracted_constraints"]["category"])  # "coding" is not a STEM toy request
        for it in resp["items"]:
            self.assertNotIn("$", it["explanation"]["primary_reason"])  # rupee budget, rupee prices

    def test_plural_type_words_are_understood(self):
        self.assertEqual(ask("w3", "dolls for a 6 year old")["extracted_constraints"]["category"], "Pretend Play & Dolls")

    def test_something_different_is_not_a_greeting(self):
        ask("w4", "jigsaw puzzles for the family")
        resp = ask("w4", "Something different")
        self.assertTrue(resp["items"])
        self.assertTrue(resp.get("follow_up"))

    def test_why_this_explains_instead_of_searching_the_web(self):
        ask("w5", "dolls for a 6 year old")
        resp = ask("w5", "why this?")
        self.assertTrue(resp["reply"].startswith("### Why"))
        self.assertFalse(resp.get("needs_web"))

    def test_chat_titles(self):
        title = main.suggest_title
        self.assertEqual(title("provide me best phone under 50K", {"extracted_constraints": {"max_budget": 50000}}), "Phone under ₹50,000")
        self.assertEqual(title("building sets under 40 dollars", {"extracted_constraints": {"is_building": True, "max_budget": 40}}),
                         "Building sets under $40")

    def test_types_come_from_titles_not_communities(self):
        self.assertEqual(main.graph_engine.get_type_name("B0C2LPG6W2"), "Arts & Creative Crafts")  # Elmer's slime kit
        self.assertEqual(main.graph_engine.get_type_name("B01KJEOCDW"), "Building & Construction Sets")  # LEGO dinosaur


if __name__ == "__main__":
    unittest.main()
