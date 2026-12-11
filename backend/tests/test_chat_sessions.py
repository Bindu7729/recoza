"""
Rename and pin a chat: pinned chats list first, a renamed chat keeps its name when the chat page saves again.
Run from backend/: python tests/test_chat_sessions.py
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import _isolated_store  # noqa: F401,E402
import main  # noqa: E402
from fastapi import HTTPException  # noqa: E402

UID = "test-chat-sessions"


def save(sid, title):
    main.store.save_chat_session(UID, sid, title, [{"sender": "user", "text": "hi"}])


def patch(sid, **kw):
    return main.update_chat_session(sid, main.UpdateSessionRequest(**kw), UID)


class ChatSessionTest(unittest.TestCase):
    def setUp(self):
        main.store.data["chat_sessions"][UID] = []
        save("a", "First")
        save("b", "Second")  # newer, so listed first

    def tearDown(self):
        main.store.data["chat_sessions"].pop(UID, None)
        main.store._save()

    def ids(self):
        return [s["session_id"] for s in main.store.get_chat_sessions(UID)]

    def test_pin_moves_chat_to_top(self):
        self.assertEqual(self.ids(), ["b", "a"])
        self.assertTrue(patch("a", pinned=True)["pinned"])
        self.assertEqual(self.ids(), ["a", "b"])
        patch("a", pinned=False)
        self.assertEqual(self.ids(), ["b", "a"])

    def test_rename_survives_autosave(self):
        self.assertEqual(patch("a", title="  My laptops  ")["title"], "My laptops")
        save("a", "Auto title from chat page")
        self.assertEqual(main.store.get_chat_session(UID, "a")["title"], "My laptops")

    def test_bad_requests(self):
        with self.assertRaises(HTTPException) as e:
            patch("a", title="   ")
        self.assertEqual(e.exception.status_code, 400)
        with self.assertRaises(HTTPException) as e:
            patch("missing", pinned=True)
        self.assertEqual(e.exception.status_code, 404)


if __name__ == "__main__":
    unittest.main()
