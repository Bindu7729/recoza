"""
Server-side chat history, search activity log (Insights), link verification endpoint.
Uses a temporary store and mocked link checks: no network, real data untouched.
Run from backend/: python tests/test_history_links.py
"""
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import _isolated_store  # noqa: F401,E402
import main  # noqa: E402
from storage import PersistentStore  # noqa: E402
from engine import link_check  # noqa: E402


class HistoryLinksTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.store = PersistentStore(os.path.join(self.tmp.name, "s.json"))
        self.uid = self.store.register_user("T", "t@example.com", "secret12")["user_id"]
        self.patch = mock.patch.object(main, "store", self.store)
        self.patch.start()

    def tearDown(self):
        self.patch.stop()
        self.tmp.cleanup()

    def test_record_turn_saves_history_and_search_log(self):
        web = {"reply": "Found it", "mode": "web", "items": [], "title": "Iqoo neo 10",
               "web_results": [{"name": "iQOO Neo 10", "url": "https://shop.iqoo.com/x"}], "web_sources": []}
        main.record_turn(self.uid, "sess_1", "iqoo neo 10", web)
        main.record_turn(self.uid, "sess_1", "lego bricks", {"reply": "Here", "items": [{"item_id": "A"}]})
        session = self.store.get_chat_session(self.uid, "sess_1")
        self.assertEqual(session["title"], "Iqoo neo 10")
        self.assertEqual([m["sender"] for m in session["messages"]], ["user", "assistant", "user", "assistant"])
        self.assertEqual(session["messages"][1]["web_results"][0]["url"], "https://shop.iqoo.com/x")
        log = self.store.get_search_log(self.uid)
        self.assertEqual([(e["query"], e["mode"], e["results"]) for e in log], [("iqoo neo 10", "web", 1), ("lego bricks", "catalog", 1)])

    def test_guests_are_not_recorded(self):
        main.record_turn("landing_guest", "s", "hi", {"reply": "x"})
        self.assertEqual(self.store.get_search_log("landing_guest"), [])

    def test_insights_activity_counts(self):
        main.record_turn(self.uid, "s", "iqoo", {"reply": "x", "mode": "web", "web_results": [{}]})
        main.record_turn(self.uid, "s", "how does recoza work", {"reply": "x", "project_question": True})
        data = main.get_insights(user_id=self.uid)
        self.assertEqual(data["activity"]["total"], 2)
        self.assertEqual(data["activity"]["by_mode"]["web"], 1)
        self.assertEqual(data["activity"]["by_mode"]["project"], 1)
        self.assertEqual(data["activity"]["recent"][0]["query"], "how does recoza work")  # newest first

    def test_memory_reset_and_export_include_search_log(self):
        main.record_turn(self.uid, "s", "iqoo", {"reply": "x", "mode": "web"})
        self.assertEqual(len(self.store.export_user(self.uid)["search_log"]), 1)
        self.store.clear_feedback(self.uid)
        self.assertEqual(self.store.get_search_log(self.uid), [])

    def test_verify_endpoint_caps_and_passes_links(self):
        links = [{"url": f"https://example.com/{i}", "name": "X"} for i in range(20)] + [{"name": "no url"}]
        with mock.patch.object(link_check, "check_links", side_effect=lambda ls: [{"url": l["url"], "status": "verified"} for l in ls]):
            out = main.verify_links(main.VerifyLinksRequest(links=links), user_id=self.uid)
        self.assertEqual(len(out["results"]), 12)

    def test_unsafe_links_never_fetched(self):
        with mock.patch.object(link_check._opener, "open", side_effect=AssertionError("must not fetch")):
            self.assertEqual(link_check.check_link("http://192.168.1.1/router")["status"], "unsafe")
            self.assertEqual(link_check.check_link("http://metadata.google.internal/")["status"], "unsafe")


if __name__ == "__main__":
    unittest.main(verbosity=1)
