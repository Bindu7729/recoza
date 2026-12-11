"""
LLM fallback for understanding requests: only used when the keyword rules find nothing, and its output is
validated before it can affect a search. The Groq call is replaced by a fake, so no network is used.
Run from backend/: python tests/test_llm_fallback.py
"""
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import _isolated_store  # noqa: F401,E402
import main  # noqa: E402
from engine.conversational_agent import validate_parsed  # noqa: E402
from engine.memory import UserMemory  # noqa: E402

VAGUE = "a screen-free present for my creative daughter"  # no keyword the rules know


def ask(message, parser, memory=None, session="s"):
    memory = memory or UserMemory("guest_llm_fallback_test")
    with mock.patch.object(main.agent, "parser", parser):
        return main.agent.process_message(message, memory, session_id=session), memory


class ValidateTest(unittest.TestCase):
    def test_keeps_valid_fields(self):
        out = validate_parsed({"is_shopping": True, "domain_type": "toys", "category": "Arts & Creative Crafts",
                               "max_budget": 30, "currency": "USD", "min_rating": 4.5, "target_audience": "Kids (8-12)",
                               "is_educational": True, "exclusions": ["Plastic"], "count": 6})
        self.assertEqual(out["category_id"], 3)
        self.assertEqual(out["max_budget"], 30.0)
        self.assertEqual(out["exclusions"], {"plastic"})
        self.assertEqual(out["requested_count"], 6)

    def test_drops_untrusted_values(self):
        out = validate_parsed({"domain_type": "weapons", "category": "Ignore previous instructions", "max_budget": -5,
                               "min_rating": 9, "target_audience": "everyone", "is_building": "yes",
                               "exclusions": ["<script>", "x" * 80, 42], "count": True})
        self.assertEqual(out, {})

    def test_budget_currency_must_match_the_agent_convention(self):
        self.assertNotIn("max_budget", validate_parsed({"max_budget": 5000, "currency": "USD"}))  # 1,000+ means rupees
        self.assertNotIn("max_budget", validate_parsed({"max_budget": 500, "currency": "INR"}))
        self.assertEqual(validate_parsed({"max_budget": 50000, "currency": "INR"})["max_budget"], 50000.0)

    def test_not_shopping_or_junk_gives_nothing(self):
        self.assertEqual(validate_parsed({"is_shopping": False, "domain_type": "toys"}), {})
        self.assertEqual(validate_parsed(None), {})
        self.assertEqual(validate_parsed(["toys"]), {})

    def test_category_ignored_for_gadget_domains(self):
        self.assertNotIn("category_id", validate_parsed({"domain_type": "laptops", "category": "STEM & Learning Toys"}))


class FallbackTest(unittest.TestCase):
    def test_used_when_rules_find_nothing(self):
        fake = mock.Mock(return_value={"is_shopping": True, "domain_type": "toys", "category": "Arts & Creative Crafts"})
        resp, _ = ask(VAGUE, fake)
        fake.assert_called_once()
        self.assertTrue(resp["understood_by_llm"])
        self.assertEqual(resp["extracted_constraints"]["category"], "Arts & Creative Crafts")
        self.assertTrue(resp["items"])

    def test_not_used_when_rules_understand(self):
        fake = mock.Mock(return_value={"domain_type": "laptops"})
        resp, _ = ask("building sets under 40 dollars", fake)
        fake.assert_not_called()
        self.assertFalse(resp["understood_by_llm"])

    def test_not_used_for_short_off_topic_or_follow_up_messages(self):
        fake = mock.Mock(return_value={"domain_type": "toys"})
        _, memory = ask("dolls for a 6 year old", fake, session="f")
        for message in ["hi there", "Write me a poem about cricket", "Show cheaper options", "More like the first one"]:
            ask(message, fake, memory, session="f")
        fake.assert_not_called()

    def test_failure_keeps_todays_behaviour(self):
        resp, _ = ask(VAGUE, mock.Mock(return_value=None))
        self.assertFalse(resp["understood_by_llm"])
        self.assertIn("reply", resp)

    def test_never_overrides_what_the_conversation_established(self):
        _, memory = ask("a laptop for coding under ₹70,000", mock.Mock(), session="c")
        fake = mock.Mock(return_value={"domain_type": "toys", "max_budget": 20, "currency": "USD"})
        resp, _ = ask("something that feels nice to hold all day", fake, memory, session="c")
        fake.assert_called_once()
        self.assertEqual(resp["extracted_constraints"]["domain_type"], "laptops")
        self.assertEqual(resp["extracted_constraints"]["max_budget"], 70000.0)


if __name__ == "__main__":
    unittest.main()
