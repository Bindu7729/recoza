"""
Minimal Supabase Auth client over REST (stdlib only).
Sign-up, password sign-in, password change and email password recovery.
"""
import json
import urllib.error
import urllib.parse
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


def _post(path: str, body: dict, method: str = "POST", bearer: str = None, api_key: str = None) -> dict:
    headers = {"apikey": api_key or config.SUPABASE_KEY, "Content-Type": "application/json"}
    if bearer:
        headers["Authorization"] = f"Bearer {bearer}"
    req = urllib.request.Request(
        f"{config.SUPABASE_URL}/auth/v1/{path}",
        data=json.dumps(body).encode("utf-8") if body is not None else None,
        headers=headers,
        method=method,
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


def change_password(email: str, current_password: str, new_password: str) -> None:
    """Re-authenticates with the current password, then updates it (Supabase PUT /user)."""
    token = sign_in(email, current_password)["access_token"]
    _post("user", {"password": new_password}, method="PUT", bearer=token)


def send_recovery_email(email: str, redirect_to: str) -> None:
    """Asks Supabase to email a password-reset link that opens `redirect_to` (it must be in the project's
    allowed redirect URLs). Supabase answers the same whether or not the account exists."""
    _post(f"recover?redirect_to={urllib.parse.quote(redirect_to, safe='')}", {"email": email})


def set_password_with_recovery_token(access_token: str, new_password: str) -> dict:
    """Sets a new password with the access token from the reset link; returns the Supabase user."""
    return _post("user", {"password": new_password}, method="PUT", bearer=access_token)


def admin_delete_user(supabase_user_id: str) -> bool:
    """Deletes the Supabase Auth user. Needs SUPABASE_SERVICE_ROLE_KEY; returns False when it is not configured."""
    if not config.SUPABASE_SERVICE_ROLE_KEY:
        return False
    _post(f"admin/users/{supabase_user_id}", None, method="DELETE",
          bearer=config.SUPABASE_SERVICE_ROLE_KEY, api_key=config.SUPABASE_SERVICE_ROLE_KEY)
    return True


def display_name(user: dict, fallback_email: str) -> str:
    meta = user.get("user_metadata") or {}
    return meta.get("full_name") or meta.get("name") or fallback_email.split("@")[0]
