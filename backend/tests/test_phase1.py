"""
Phase 1 checks: preference sliders change ranking, defaults change nothing, memory survives a reload,
and login sessions resolve to the right user. Run from backend/: python tests/test_phase1.py
"""
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from engine.graph_engine import GraphEngine
from engine.memory import UserMemory
from engine.ranking import RecommenderRanker, preference_weights
from storage import PersistentStore

DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")


class Phase1Test(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = GraphEngine(DATA)
        cls.ranker = RecommenderRanker(cls.engine)

    def ids(self, **kw):
        mem = UserMemory("t")
        return [it["item_id"] for it in self.ranker.recommend(mem, query="building toy", top_k=8, **kw)]

    def test_default_weights_match_original(self):
        defaults = {"relevance_weight": 75, "familiarity_weight": 60, "discovery_weight": 70}
        w = preference_weights(defaults)
        self.assertEqual(w["diversity_lambda"], 0.65)
        self.assertEqual(self.ids(), self.ids(**w))
        self.assertEqual(preference_weights(None), {})

    def test_discovery_changes_community_spread(self):
        def spread(d):
            w = preference_weights({"discovery_weight": d})
            return len({self.engine.item_to_comm.get(i, -1) for i in self.ids(**w)})
        self.assertGreaterEqual(spread(100), spread(0))
        self.assertNotEqual(self.ids(**preference_weights({"discovery_weight": 0})),
                            self.ids(**preference_weights({"discovery_weight": 100})))

    def test_price_cap_filters_usd_items(self):
        w = preference_weights({"price_range": [0, 15]})
        for item_id in self.ids(**w):
            item = self.engine.get_item(item_id)
            if item.get("price") is not None and item.get("price_currency") != "INR":
                self.assertLessEqual(item["price"], 15)

    def test_memory_round_trip(self):
        mem = UserMemory("u")
        mem.add_interaction("A", "a"); mem.add_interaction("B", "b")
        mem.add_feedback("B", "like"); mem.add_feedback("C", "dislike")
        back = UserMemory.from_state("u", mem.to_state())
        self.assertEqual(back.get_weighted_history(), mem.get_weighted_history())
        self.assertEqual(back.disliked_items, {"C"})

    def test_sessions(self):
        with tempfile.TemporaryDirectory() as d:
            store = PersistentStore(os.path.join(d, "store.json"))
            token = store.create_session("u_demo_alex")
            self.assertEqual(store.get_session_user_id(token), "u_demo_alex")
            self.assertNotIn(token, open(os.path.join(d, "store.json"), encoding="utf-8").read())  # only the hash is stored
            self.assertIsNone(store.get_session_user_id("forged"))
            store.delete_session(token)
            self.assertIsNone(store.get_session_user_id(token))


if __name__ == "__main__":
    unittest.main(verbosity=1)
