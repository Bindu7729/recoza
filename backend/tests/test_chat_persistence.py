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


class StaleTabTest(unittest.TestCase):
    """Tabs that are out of date: an older browser build (saves without `merge`, expecting a replace) and a
    current-build tab that hasn't seen what another tab did."""

    setUp = EndpointTest.setUp
    tearDown = EndpointTest.tearDown
    save = EndpointTest.save
    session = EndpointTest.session

    def turn(self, u, b, text="q", reply="a", ts=1000):
        """A turn as the server stores it."""
        self.store.append_chat_turn(self.uid, "s1", "T", msg(u, "user", text, timestamp=ts), msg(b, "assistant", reply, timestamp=ts),)

    def legacy(self, messages):
        return self.save(messages)  # no merge flag = an older build

    def test_old_build_cannot_erase_turns_it_never_saw(self):
        self.turn("u1", "b1", "first", "one")
        self.turn("u2", "b2", "second", "two", ts=2000)  # saved by another tab after the old tab loaded
        self.legacy([msg("u1", "user", "first"), msg("b1", "assistant", "one"),
                     msg("x3", "user", "third", timestamp=3000), msg("x4", "assistant", "three", timestamp=3000)])
        self.assertEqual(ids(self.session()), ["u1", "b1", "u2", "b2", "x3", "x4"])

    def test_old_build_resave_of_a_server_saved_turn_is_not_duplicated(self):
        self.turn("u_srv", "b_srv", "lego", "picks", ts=5000)
        self.legacy([msg("u_cli", "user", "lego", timestamp=5100), msg("b_cli", "assistant", "picks", timestamp=5100)])
        self.assertEqual(ids(self.session()), ["u_srv", "b_srv"])
        # and again on the next autosave: still two messages
        self.legacy([msg("u_cli", "user", "lego", timestamp=5100), msg("b_cli", "assistant", "picks", timestamp=5100)])
        self.assertEqual(ids(self.session()), ["u_srv", "b_srv"])

    def test_old_build_keeps_welcome_first_and_creates_new_chats(self):
        self.legacy([msg("welcome", "assistant", "hi"), msg("u1", "user", "q")])
        self.turn("u2", "b2", "later", "something else", ts=9000)
        self.legacy([msg("welcome", "assistant", "hi"), msg("u1", "user", "q"), msg("b1", "assistant", "a")])
        self.assertEqual(ids(self.session())[0], "welcome")
        self.assertEqual(set(ids(self.session())), {"welcome", "u1", "b1", "u2", "b2"})

    def test_identical_text_far_apart_is_a_different_turn(self):
        self.turn("u1", "b1", "Show cheaper options", "cheaper", ts=1000)
        ten_minutes = 10 * 60 * 1000
        self.legacy([msg("c9", "user", "Show cheaper options", timestamp=1000 + ten_minutes)])
        self.assertEqual(ids(self.session()), ["u1", "b1", "c9"])

    def test_same_reply_text_with_different_products_is_not_folded(self):
        self.store.append_chat_turn(self.uid, "s1", "T", msg("u1", "user", "x", timestamp=1000),
                                    msg("b1", "assistant", "Here are 4 picks:", timestamp=1000, items=[{"item_id": "A"}]))
        self.legacy([msg("c1", "assistant", "Here are 4 picks:", timestamp=1000, items=[{"item_id": "B"}])])
        self.assertEqual(sorted(ids(self.session())), ["b1", "c1", "u1"])

    def test_one_stored_message_is_folded_into_at_most_one_old_build_message(self):
        self.turn("u1", "b1", "same", "same", ts=1000)
        self.legacy([msg("c1", "user", "same", timestamp=1000), msg("c2", "user", "same", timestamp=1001)])
        self.assertEqual(sorted(i for i in ids(self.session()) if i != "b1"), ["c2", "u1"])

    def test_old_build_retry_keeps_the_old_exchange_rather_than_deleting_blindly(self):
        # An old build cannot say which messages it dropped on purpose, so nothing is deleted. Worst case a retried
        # question shows twice in History; the answer is never lost.
        self.turn("u1", "b1", "lego", "one", ts=1000)
        self.legacy([msg("c2", "user", "lego", timestamp=900000), msg("c3", "assistant", "two", timestamp=900000)])
        self.assertTrue({"u1", "b1", "c2", "c3"} <= set(ids(self.session())))

    def test_two_current_tabs_interleaving_keep_every_turn(self):
        a = [msg("welcome", "assistant")]
        self.save(a, merge=True)
        self.turn("uB1", "bB1", "from tab B", ts=2000)
        a += [msg("uA1", "user", "from tab A", timestamp=3000), msg("bA1", "assistant", "a", timestamp=3000)]
        self.save(a, merge=True)  # tab A never saw tab B's turn
        self.turn("uB2", "bB2", "B again", ts=4000)
        a += [msg("uA2", "user", "A again", timestamp=5000), msg("bA2", "assistant", "a2", timestamp=5000)]
        self.save(a, merge=True)
        self.assertEqual(set(ids(self.session())), {"welcome", "uB1", "bB1", "uA1", "bA1", "uB2", "bB2", "uA2", "bA2"})
        self.assertEqual(len(ids(self.session())), 9)

    def test_stale_current_tab_retry_of_an_already_replaced_turn(self):
        self.turn("u1", "b1", "lego", "one", ts=1000)
        self.save([msg("u2", "user", "lego"), msg("b2", "assistant", "two")], merge=True, remove_ids=["u1", "b1"])  # tab B retried
        self.save([msg("u3", "user", "lego"), msg("b3", "assistant", "three")], merge=True, remove_ids=["u1", "b1"])  # stale tab A, same retry
        self.assertEqual(ids(self.session()), ["u2", "b2", "u3", "b3"])  # nothing erroring, nothing lost

    def test_stale_tab_cannot_bring_back_a_message_removed_by_retry(self):
        self.turn("u1", "b1", "lego", "one", ts=1000)
        self.save([msg("u2", "user", "lego"), msg("b2", "assistant", "two")], merge=True, remove_ids=["u1", "b1"])
        self.save([msg("u1", "user", "lego"), msg("b1", "assistant", "one")], merge=True, remove_ids=["u1", "b1"])
        self.assertNotIn("u1", ids(self.session()))


if __name__ == "__main__":
    unittest.main(verbosity=1)
