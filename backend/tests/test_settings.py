"""
Settings page backend checks: profile, sessions, data controls, preference defaults, results count.
Run from backend/: python tests/test_settings.py
"""
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from storage import PersistentStore, PREFERENCE_DEFAULTS
from engine.graph_engine import GraphEngine
from engine.ranking import RecommenderRanker
from engine.explainer import RecommendationExplainer
from engine.conversational_agent import ConversationalAgent
from engine.memory import UserMemory

DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")


class SettingsStoreTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.store = PersistentStore(os.path.join(self.tmp.name, "s.json"))
        self.uid = self.store.register_user("Test User", "t@example.com", "secret1")["user_id"]

    def tearDown(self):
        self.tmp.cleanup()

    def test_account_types(self):
        self.assertEqual(self.store.account_type("u_demo_alex"), "demo")
        self.assertEqual(self.store.account_type(self.uid), "local")
        sb = self.store.upsert_supabase_user("abc", "s@example.com", "S")["user_id"]
        self.assertEqual(self.store.account_type(sb), "supabase")

    def test_profile_and_password(self):
        u = self.store.update_profile(self.uid, {"name": "New Name", "bio": "hi"})
        self.assertEqual((u["name"], u["bio"]), ("New Name", "hi"))
        self.store.set_local_password(self.uid, "secret2")
        self.assertIsNone(self.store.authenticate_user("t@example.com", "secret1"))
        self.assertIsNotNone(self.store.authenticate_user("t@example.com", "secret2"))

    def test_preference_defaults_fill_old_accounts(self):
        prefs = self.store.get_preferences(self.uid)
        for k in ("ai_mode", "results_count", "show_explanations", "memory_decay", "card_density"):
            self.assertEqual(prefs[k], PREFERENCE_DEFAULTS[k])

    def test_sessions_and_logout_everywhere(self):
        a, b = self.store.create_session(self.uid), self.store.create_session(self.uid)
        self.assertEqual(self.store.count_sessions(self.uid), 2)
        self.assertEqual(self.store.delete_user_sessions(self.uid), 2)
        self.assertIsNone(self.store.get_session_user_id(a))
        self.assertIsNone(self.store.get_session_user_id(b))

    def test_data_controls_and_delete(self):
        self.store.toggle_saved_item(self.uid, "X")
        self.store.save_chat_session(self.uid, "s1", "t", [{"id": "m", "sender": "user", "text": "hi"}])
        self.store.add_user_feedback(self.uid, {"item_id": "X", "type": "like"})
        self.store.save_memory_state(self.uid, {"history": [1]})
        exported = self.store.export_user(self.uid)
        self.assertEqual(exported["saved_items"], ["X"])
        self.assertEqual(len(exported["chat_sessions"]), 1)
        self.assertEqual(self.store.clear_chat_sessions(self.uid), 1)
        self.assertEqual(self.store.clear_saved_items(self.uid), 1)
        self.store.clear_feedback(self.uid)
        self.assertEqual(self.store.get_user_feedback(self.uid), [])
        self.assertIsNone(self.store.get_memory_state(self.uid))
        token = self.store.create_session(self.uid)
        self.store.delete_user(self.uid)
        self.assertFalse(self.store.is_registered(self.uid))
        self.assertIsNone(self.store.get_session_user_id(token))
        self.assertIsNone(self.store.authenticate_user("t@example.com", "secret1"))


class ResultsCountTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = GraphEngine(DATA)
        ranker = RecommenderRanker(engine)
        cls.agent = ConversationalAgent(engine, ranker, RecommendationExplainer(engine))

    def test_settings_default_and_chat_override(self):
        mem = UserMemory("rc")
        r = self.agent.process_message("cooperative board game for family", mem, "s", preferences={"results_count": 6})
        self.assertEqual(len(r["items"]), 6)
        r = self.agent.process_message("cooperative board game for family", mem, "s2", preferences={"results_count": 3})
        self.assertEqual(len(r["items"]), 3)


if __name__ == "__main__":
    unittest.main(verbosity=1)
