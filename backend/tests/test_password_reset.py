"""
Forgot / reset password: no account probing, sessions end after a reset, bad links get a clear message.
Run from backend/: python tests/test_password_reset.py
"""
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import _isolated_store  # noqa: F401,E402
import main  # noqa: E402
import supabase_auth  # noqa: E402
from fastapi import HTTPException, Response  # noqa: E402


class FakeRequest:
    def __init__(self, host="5.6.7.8"):
        self.cookies, self.headers = {}, {}
        self.client = type("C", (), {"host": host})()


def forgot(email, host="5.6.7.8"):
    return main.forgot_password(main.ForgotPasswordRequest(email=email), FakeRequest(host))


def reset(token, password, host="5.6.7.8"):
    return main.reset_password(main.ResetPasswordRequest(access_token=token, password=password), FakeRequest(host), Response())


class PasswordResetTest(unittest.TestCase):
    def setUp(self):
        main.limiter.events.clear()
        self.sb = mock.patch.object(main.config, "SUPABASE_ENABLED", True)
        self.sb.start()

    def tearDown(self):
        self.sb.stop()

    def test_forgot_sends_link_to_reset_page(self):
        with mock.patch.object(supabase_auth, "send_recovery_email") as send:
            res = forgot(" Someone@Example.com ")
        send.assert_called_once_with("someone@example.com", f"{main.config.APP_URL}/reset-password")
        self.assertTrue(res["success"])

    def test_forgot_same_answer_for_unknown_email(self):
        with mock.patch.object(supabase_auth, "send_recovery_email", side_effect=supabase_auth.SupabaseAuthError("User not found", 404)):
            res = forgot("nobody@example.com")
        self.assertTrue(res["success"])  # no hint that the account is missing

    def test_forgot_rejects_bad_email_and_rate_limits(self):
        with self.assertRaises(HTTPException) as e:
            forgot("not-an-email")
        self.assertEqual(e.exception.status_code, 400)
        with mock.patch.object(supabase_auth, "send_recovery_email"):
            for _ in range(8):
                forgot("spam@example.com", host="9.9.9.9")
            with self.assertRaises(HTTPException) as e:
                forgot("spam@example.com", host="9.9.9.9")
        self.assertEqual(e.exception.status_code, 429)

    def test_reset_updates_password_and_ends_sessions(self):
        token = main.store.create_session("sb_reset-test")
        main.store.data["users"].setdefault("sb_reset-test", {"user_id": "sb_reset-test"})
        with mock.patch.object(supabase_auth, "set_password_with_recovery_token", return_value={"id": "reset-test"}) as put:
            res = reset("tok", "new-password-1")
        put.assert_called_once_with("tok", "new-password-1")
        self.assertTrue(res["success"])
        self.assertIsNone(main.store.get_session_user_id(token))
        main.store.data["users"].pop("sb_reset-test", None)
        main.store._save()  # leave the real store as it was

    def test_reset_short_password_and_expired_link(self):
        with self.assertRaises(HTTPException) as e:
            reset("tok", "short")
        self.assertEqual(e.exception.status_code, 400)
        with mock.patch.object(supabase_auth, "set_password_with_recovery_token", side_effect=supabase_auth.SupabaseAuthError("expired", 401)):
            with self.assertRaises(HTTPException) as e:
                reset("old", "new-password-1")
        self.assertEqual(e.exception.status_code, 400)
        self.assertIn("expired", e.exception.detail)


if __name__ == "__main__":
    unittest.main()
