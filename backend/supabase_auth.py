"""
Minimal Supabase Auth client over REST (stdlib only).
Sign-up and password sign-in; returns the Supabase user and access token.
"""
import json
import urllib.error
import urllib.request

try:
    from . import config
except ImportError:
    import config


class SupabaseAuthError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


# Supabase error codes → messages a user can act on.
_FRIENDLY = {
    "invalid_credentials": "Incorrect email or password.",
    "email_not_confirmed": "Please confirm your email first. Check your inbox for the link from Supabase.",
    "user_already_exists": "An account with this email already exists. Try signing in.",
    "weak_password": "That password is too weak. Use at least 6 characters.",
    "over_email_send_rate_limit": "Too many sign-up emails were sent. Please wait a minute and try again.",
    "over_request_rate_limit": "Too many attempts. Please wait a minute and try again.",
}


def _post(path: str, body: dict) -> dict:
    req = urllib.request.Request(
        f"{config.SUPABASE_URL}/auth/v1/{path}",
        data=json.dumps(body).encode("utf-8"),
        headers={"apikey": config.SUPABASE_KEY, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as res:
            return json.loads(res.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as e:
        try:
            payload = json.loads(e.read().decode("utf-8") or "{}")
        except ValueError:
            payload = {}
        code = payload.get("error_code") or payload.get("code") or ""
        msg = _FRIENDLY.get(code) or payload.get("msg") or payload.get("error_description") or "Authentication failed."
        raise SupabaseAuthError(msg, 401 if code == "invalid_credentials" else e.code)
    except urllib.error.URLError:
        raise SupabaseAuthError("Could not reach the authentication service. Check your internet connection.", 503)


def sign_up(email: str, password: str, name: str) -> dict:
    """Returns {'user': {...}, 'access_token': str|None}. No token means email confirmation is pending."""
    data = _post("signup", {"email": email, "password": password, "data": {"full_name": name}})
    user = data.get("user") or (data if data.get("id") else None)
    if not user:
        raise SupabaseAuthError("Sign-up failed. Please try again.")
    return {"user": user, "access_token": data.get("access_token")}


def sign_in(email: str, password: str) -> dict:
    data = _post("token?grant_type=password", {"email": email, "password": password})
    if not data.get("access_token") or not data.get("user"):
        raise SupabaseAuthError("Sign-in failed. Please try again.")
    return {"user": data["user"], "access_token": data["access_token"]}


def display_name(user: dict, fallback_email: str) -> str:
    meta = user.get("user_metadata") or {}
    return meta.get("full_name") or meta.get("name") or fallback_email.split("@")[0]
