"""
Auth hardening: which accounts may hold a session, rate limiting, demo gate.
Run from backend/: python tests/test_security.py
"""
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import _isolated_store  # noqa: F401,E402
import main  # noqa: E402
from fastapi import HTTPException  # noqa: E402


class FakeRequest:
    def __init__(self, cookies=None, headers=None, host="1.2.3.4"):
        self.cookies = cookies or {}
        self.headers = headers or {}
        self.client = type("C", (), {"host": host})()


class SecurityTest(unittest.TestCase):
    def test_account_policy(self):
        with mock.patch.object(main.config, "DEMO_ACCOUNTS_ENABLED", False), mock.patch.object(main.config, "SUPABASE_ENABLED", True):
            self.assertFalse(main.account_allowed("u_demo_alex"))
            with mock.patch.object(main.store, "account_type", return_value="local"):
                self.assertFalse(main.account_allowed("user_x"))  # local accounts are not allowed once Supabase is on
            with mock.patch.object(main.store, "account_type", return_value="supabase"):
                self.assertTrue(main.account_allowed("sb_x"))
        with mock.patch.object(main.config, "DEMO_ACCOUNTS_ENABLED", True):
            self.assertTrue(main.account_allowed("u_demo_alex"))

    def test_session_token_sources(self):
        self.assertEqual(main.session_token(FakeRequest(cookies={"recoza_session": "c"})), "c")
        self.assertEqual(main.session_token(FakeRequest(headers={"authorization": "Bearer h"})), "h")
        self.assertIsNone(main.session_token(FakeRequest()))

    def test_disabled_demo_session_is_rejected(self):
        token = main.store.create_session("u_demo_alex")
        try:
            req = FakeRequest(cookies={"recoza_session": token})
            with mock.patch.object(main.config, "DEMO_ACCOUNTS_ENABLED", False):
                self.assertIsNone(main.token_user_id(req))
            with mock.patch.object(main.config, "DEMO_ACCOUNTS_ENABLED", True):
                self.assertEqual(main.token_user_id(req), "u_demo_alex")
        finally:
            main.store.delete_session(token)

    def test_rate_limiter(self):
        rl = main.RateLimiter()
        self.assertTrue(all(rl.hit("k", 3, 60) for _ in range(3)))
        self.assertFalse(rl.hit("k", 3, 60))
        rl.clear("k")
        self.assertTrue(rl.hit("k", 3, 60))

    def test_demo_login_refused_when_disabled(self):
        req = main.AuthLoginRequest(email="alex@recoza.io", password="recoza123")
        with mock.patch.object(main.config, "DEMO_ACCOUNTS_ENABLED", False):
            with self.assertRaises(HTTPException) as ctx:
                main.login_with_email(req, FakeRequest(host="9.9.9.9"), main.Response())
        self.assertEqual(ctx.exception.status_code, 403)

    def test_login_sets_httponly_cookie_not_body_token(self):
        req = main.AuthLoginRequest(email="alex@recoza.io", password="recoza123")
        resp = main.Response()
        with mock.patch.object(main.config, "DEMO_ACCOUNTS_ENABLED", True):
            body = main.login_with_email(req, FakeRequest(host="8.8.8.8"), resp)
        cookie = resp.headers.get("set-cookie", "")
        self.assertNotIn("token", body)
        self.assertIn("recoza_session=", cookie)
        self.assertIn("HttpOnly", cookie)
        self.assertIn("SameSite=lax", cookie)
        main.store.delete_session(cookie.split("recoza_session=")[1].split(";")[0])


if __name__ == "__main__":
    unittest.main(verbosity=1)
