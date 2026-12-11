"""
Chat upgrades and insights: titles, constraint removal (refresh), event-stream format, insights shape.
No network calls. Run from backend/: python tests/test_chat_features.py
"""
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import _isolated_store  # noqa: F401,E402
import main  # loads engines and the real store; tests below only read from it
from engine.memory import UserMemory


class ChatFeaturesTest(unittest.TestCase):
    def test_suggest_title(self):
        self.assertEqual(main.suggest_title("x", {"extracted_constraints": {"domain_type": "laptops", "max_budget": 70000}}),
                         "Laptops under ₹70,000")
        self.assertEqual(main.suggest_title("x", {"extracted_constraints": {"category": "STEM & Learning Toys", "max_budget": 40}}),
                         "STEM & Learning Toys under $40")
        self.assertEqual(main.suggest_title("hello there friend", {}), "Hello there friend")

    def test_refresh_reruns_without_removed_budget(self):
        mem = UserMemory("refresh_test")
        first = main.agent.process_message("creative building toy for a 6 year old under 15 dollars", mem, "s")
        self.assertEqual(first["extracted_constraints"]["max_budget"], 15.0)
        mem.get_session("s")["max_budget"] = None  # what removing the chip does
        again = main.agent.process_message(mem.get_session("s")["last_query"], mem, "s", refresh=True)
        self.assertIsNone(again["extracted_constraints"]["max_budget"])  # not re-read from "under 15 dollars"
        self.assertTrue(again["items"])
        self.assertEqual(len(mem.conversational_queries), 1)  # refresh does not log a new query

    def test_repeated_interaction_is_counted_once(self):
        mem = UserMemory("dedupe")
        item = next(iter(main.graph_engine.items_meta))
        self.assertTrue(main.note_interaction(mem, item))
        self.assertFalse(main.note_interaction(mem, item))  # reload / view-then-like within the window
        mem.history[-1]["timestamp"] -= 3600
        self.assertTrue(main.note_interaction(mem, item))  # a later visit counts again
        self.assertEqual(len(mem.history), 2)

    def test_sse_format(self):
        out = main.sse("meta", {"items": [], "tags": {"a"}})
        self.assertTrue(out.startswith("event: meta\ndata: ") and out.endswith("\n\n"))
        self.assertEqual(json.loads(out.split("data: ", 1)[1]), {"items": [], "tags": ["a"]})

    def test_insights_shape(self):
        data = main.get_insights(user_id="u_demo_alex")
        for key in ("alpha", "lambda", "counts", "history", "affinity", "feedback", "recent_queries"):
            self.assertIn(key, data)
        weights = [h["weight"] for h in data["history"] if not h["disliked"] and not h["liked"]]
        self.assertEqual(weights, sorted(weights, reverse=True))  # newest first, so weights decrease


if __name__ == "__main__":
    unittest.main(verbosity=1)
