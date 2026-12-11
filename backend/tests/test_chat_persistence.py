"""
Chat history is written by two parties: the server (per turn) and the browser (whole chat after a reply, Stop,
or a removed constraint). Both write by message id, so they never duplicate or drop each other's messages.
Temporary store, no network. Run from backend/: python tests/test_chat_persistence.py
"""
import asyncio
import json
import os
import sys
import tempfile
import threading
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import _isolated_store  # noqa: F401,E402
import main  # noqa: E402
from storage import PersistentStore  # noqa: E402


def msg(mid, sender, text="x", **extra):
    return {"id": mid, "sender": sender, "text": text, "timestamp": 1, **extra}


def ids(session):
    return [m["id"] for m in session["messages"]]


class MergeTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = os.path.join(self.tmp.name, "s.json")
        self.store = PersistentStore(self.path)
        self.uid = self.store.register_user("T", "t@example.com", "secret12")["user_id"]

    def tearDown(self):
        self.tmp.cleanup()

    def get(self, sid="s1"):
        return self.store.get_chat_session(self.uid, sid)

    def test_same_ids_are_saved_once(self):
        turn = [msg("u1", "user", "hi"), msg("b1", "assistant", "server copy")]
        self.store.append_chat_turn(self.uid, "s1", "T", *turn)
        self.store.append_chat_turn(self.uid, "s1", "T", *turn)  # a repeat of the same turn
        self.store.merge_chat_messages(self.uid, "s1", "T", [msg("u1", "user", "hi"), msg("b1", "assistant", "browser copy", stopped=True)])
        s = self.get()
        self.assertEqual(ids(s), ["u1", "b1"])
        self.assertEqual(s["messages"][1]["text"], "browser copy")  # the browser's fuller version replaces in place
        self.assertTrue(s["messages"][1]["stopped"])

    def test_welcome_message_stays_first_after_server_first_save(self):
        self.store.append_chat_turn(self.uid, "s1", "T", msg("u1", "user"), msg("b1", "assistant"))
        self.store.merge_chat_messages(self.uid, "s1", "T", [msg("welcome", "assistant"), msg("u1", "user"), msg("b1", "assistant")])
        self.assertEqual(ids(self.get()), ["welcome", "u1", "b1"])

    def test_stale_writer_does_not_drop_a_newer_turn(self):
        full = [msg("welcome", "assistant"), msg("u1", "user"), msg("b1", "assistant"), msg("u2", "user"), msg("b2", "assistant")]
        self.store.merge_chat_messages(self.uid, "s1", "T", full)  # tab A saved turn 2
        stale = full[:3] + [msg("u3", "user"), msg("b3", "assistant")]  # tab B never saw turn 2
        self.store.merge_chat_messages(self.uid, "s1", "T", stale)
        self.assertEqual(ids(self.get()), ["welcome", "u1", "b1", "u2", "b2", "u3", "b3"])

    def test_retry_replaces_the_old_exchange_even_if_the_browser_never_saves(self):
        self.store.append_chat_turn(self.uid, "s1", "T", msg("u1", "user"), msg("b1", "assistant"))
        self.store.append_chat_turn(self.uid, "s1", "T", msg("u2", "user"), msg("b2", "assistant"), replaces=["u1", "b1"])
        self.assertEqual(ids(self.get()), ["u2", "b2"])

    def test_removed_ids_are_not_resurrected_by_a_stale_list(self):
        self.store.merge_chat_messages(self.uid, "s1", "T", [msg("u1", "user"), msg("b1", "assistant")])
        self.store.merge_chat_messages(self.uid, "s1", "T", [msg("u2", "user"), msg("b2", "assistant")], remove_ids=["u1", "b1"])
        self.store.merge_chat_messages(self.uid, "s1", "T", [msg("u1", "user"), msg("b1", "assistant"), msg("u2", "user"), msg("b2", "assistant")],
                                       remove_ids=["u1", "b1"])
        self.assertEqual(ids(self.get()), ["u2", "b2"])

    def test_titles(self):
        self.store.append_chat_turn(self.uid, "s1", "First title", msg("u1", "user"), msg("b1", "assistant"))
        self.store.append_chat_turn(self.uid, "s1", "Server later title", msg("u2", "user"), msg("b2", "assistant"))
        self.assertEqual(self.get()["title"], "First title")  # a server turn never renames an existing chat
        self.store.merge_chat_messages(self.uid, "s1", "Browser title", [msg("u1", "user")])
        self.assertEqual(self.get()["title"], "Browser title")
        self.store.update_chat_session(self.uid, "s1", title="Mine")
        self.store.merge_chat_messages(self.uid, "s1", "Auto again", [msg("u1", "user")])
        self.assertEqual(self.get()["title"], "Mine")  # a renamed chat keeps its name

    def test_concurrent_writers_keep_every_message_and_a_valid_file(self):
        def worker(n):
            for i in range(15):
                self.store.append_chat_turn(self.uid, "shared", "T", msg(f"u{n}_{i}", "user"), msg(f"b{n}_{i}", "assistant"))
                self.store.toggle_saved_item(self.uid, f"item{n}_{i}")

        threads = [threading.Thread(target=worker, args=(n,)) for n in range(8)]
        with mock.patch("builtins.print") as printed:  # the store reports a failed save by printing
            for t in threads:
                t.start()
            for t in threads:
                t.join()
        self.assertEqual([c for c in printed.call_args_list if "Error saving" in str(c)], [])
        self.assertEqual(len(self.get("shared")["messages"]), 8 * 15 * 2)
        with open(self.path, encoding="utf-8") as f:
            on_disk = json.load(f)  # never half-written
        saved = next(s for s in on_disk["chat_sessions"][self.uid] if s["session_id"] == "shared")
        self.assertEqual(len(saved["messages"]), 8 * 15 * 2)
        self.assertEqual(len(on_disk["saved_items"][self.uid]), 8 * 15)
        self.assertFalse([f for f in os.listdir(self.tmp.name) if f.endswith(".tmp")])


class ClockTest(unittest.TestCase):
    def test_chat_timestamps_never_repeat(self):
        import storage
        stamps = [storage._chat_clock() for _ in range(5000)]
        self.assertEqual(len(set(stamps)), len(stamps))
        self.assertEqual(stamps, sorted(stamps))

    def test_back_to_back_saves_keep_their_order(self):
        import storage
        with tempfile.TemporaryDirectory() as d:
            st = storage.PersistentStore(os.path.join(d, "s.json"))
            with mock.patch.object(storage.time, "time", return_value=1_700_000_000.0):  # a frozen clock
                for sid in ("a", "b", "c"):
                    st.save_chat_session("u", sid, sid, [{"id": "m", "sender": "user", "text": "hi"}])
            self.assertEqual([s["session_id"] for s in st.get_chat_sessions("u")], ["c", "b", "a"])


class EndpointTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.store = PersistentStore(os.path.join(self.tmp.name, "s.json"))
        self.uid = self.store.register_user("T", "t@example.com", "secret12")["user_id"]
        self.patch = mock.patch.object(main, "store", self.store)
        self.patch.start()

    def tearDown(self):
        self.patch.stop()
        self.tmp.cleanup()

    def save(self, messages, **kw):
        return main.save_chat_session(main.SaveSessionRequest(session_id="s1", title="T", messages=messages, **kw), self.uid)

    def session(self):
        return self.store.get_chat_session(self.uid, "s1")

    def test_record_turn_uses_the_browsers_ids(self):
        req = main.ChatRequest(message="hi", user_message_id="u_111", reply_id="b_222")
        main.record_turn(self.uid, "s1", "hi", {"reply": "hello", "items": []}, **main.turn_ids(req))
        self.assertEqual(ids(self.session()), ["u_111", "b_222"])
        # ... and the browser's later save of the same exchange is the same two messages
        self.save([msg("u_111", "user", "hi"), msg("b_222", "assistant", "hello")], merge=True)
        self.assertEqual(ids(self.session()), ["u_111", "b_222"])

    def test_server_made_ids_are_unique_even_within_one_millisecond(self):
        with mock.patch.object(main.time, "time", return_value=1_700_000_000.0):
            main.record_turn(self.uid, "s1", "one", {"reply": "a"})
            main.record_turn(self.uid, "s1", "two", {"reply": "b"})
        self.assertEqual(len(set(ids(self.session()))), 4)

    def test_invalid_ids_are_ignored(self):
        req = main.ChatRequest(message="hi", user_message_id="bad id!", reply_id="x" * 80, replaces=["ok_1", "no/slash"])
        self.assertEqual(main.turn_ids(req), {"user_id_": None, "reply_id": None, "replaces": ["ok_1"]})
        main.record_turn(self.uid, "s1", "hi", {"reply": "hello"}, **main.turn_ids(req))
        self.assertTrue(ids(self.session())[0].startswith("u_") and ids(self.session())[1].startswith("b_"))

    def test_retry_through_the_endpoints(self):
        first = main.ChatRequest(message="lego", user_message_id="u1", reply_id="b1")
        main.record_turn(self.uid, "s1", "lego", {"reply": "one"}, **main.turn_ids(first))
        self.save([msg("welcome", "assistant"), msg("u1", "user", "lego"), msg("b1", "assistant", "one")], merge=True)
        retry = main.ChatRequest(message="lego", user_message_id="u2", reply_id="b2", replaces=["u1", "b1"])
        main.record_turn(self.uid, "s1", "lego", {"reply": "two"}, **main.turn_ids(retry))
        self.save([msg("welcome", "assistant"), msg("u2", "user", "lego"), msg("b2", "assistant", "two")], merge=True, remove_ids=["u1", "b1"])
        self.assertEqual(ids(self.session()), ["welcome", "u2", "b2"])

    def test_stop_keeps_the_partial_text(self):
        main.record_turn(self.uid, "s1", "lego", {"reply": "full reply"}, user_id_="u1", reply_id="b1")
        self.save([msg("u1", "user", "lego"), msg("b1", "assistant", "full", stopped=True)], merge=True)
        self.assertEqual(self.session()["messages"][1]["text"], "full")
        self.assertEqual(len(self.session()["messages"]), 2)

    def test_constraint_refresh_message_is_saved_by_the_browser(self):
        self.save([msg("u1", "user"), msg("b1", "assistant")], merge=True)
        self.save([msg("u1", "user"), msg("b1", "assistant"), msg("b_refresh", "assistant", "updated", constraints={})], merge=True)
        self.assertEqual(ids(self.session()), ["u1", "b1", "b_refresh"])

    def test_default_save_still_replaces_the_whole_chat(self):
        self.save([msg("u1", "user"), msg("b1", "assistant"), msg("u2", "user"), msg("b2", "assistant")])
        self.save([msg("u1", "user"), msg("b1", "assistant")])  # older browser build: no merge flag
        self.assertEqual(ids(self.session()), ["u1", "b1"])

    def test_stream_endpoint_records_with_the_requests_ids(self):
        # rule mode (no LLM): the whole stream, including the server's save, runs without a network call
        req = main.ChatRequest(message="creative building toy for a 6 year old under 40 dollars",
                               session_id="s1", user_message_id="u_9", reply_id="b_9")
        with mock.patch.object(main.assistant, "api_key", ""):
            response = main.chat_stream(req, self.uid)

            async def read():
                return "".join([c.decode() if isinstance(c, bytes) else c async for c in response.body_iterator])
            body = asyncio.run(read())
        self.assertIn("event: done", body)
        self.assertEqual(ids(self.session()), ["u_9", "b_9"])


if __name__ == "__main__":
    unittest.main(verbosity=1)
