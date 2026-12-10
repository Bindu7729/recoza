"""
Loads backend/.env into os.environ (stdlib only) and exposes settings.
Accepts both SUPABASE_* and NEXT_PUBLIC_SUPABASE_* names.
"""
import os

_ENV_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")


def _load_env_file(path: str = _ENV_PATH) -> None:
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            # Real environment variables win over the file.
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def _first(*names: str) -> str:
    for n in names:
        v = os.environ.get(n, "").strip()
        if v:
            return v
    return ""


_load_env_file()

SUPABASE_URL = _first("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL").rstrip("/")
SUPABASE_KEY = _first(
    "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY",
)
# Optional, server-only: lets "Delete account" also remove the Supabase Auth user.
SUPABASE_SERVICE_ROLE_KEY = _first("SUPABASE_SERVICE_ROLE_KEY")
GROQ_API_KEY = _first("GROQ_API_KEY")
GROQ_MODEL = _first("GROQ_MODEL") or "openai/gpt-oss-120b"
# Web search sends large search results to the model; the 20b model has more free-tier headroom.
GROQ_WEB_MODEL = _first("GROQ_WEB_MODEL") or "openai/gpt-oss-20b"
ALLOWED_ORIGINS = [o.strip() for o in _first("ALLOWED_ORIGINS").split(",") if o.strip()] or ["http://localhost:5173"]
# Where the frontend lives: password-reset emails link to {APP_URL}/reset-password (add that URL to the
# Supabase project's allowed redirect URLs). Defaults to the first allowed origin.
APP_URL = (_first("APP_URL") or ALLOWED_ORIGINS[0]).rstrip("/")

SUPABASE_ENABLED = bool(SUPABASE_URL and SUPABASE_KEY)

# Shared demo profiles (alex@ / sarah@recoza.io) have a public password: keep them off unless you are demoing.
DEMO_ACCOUNTS_ENABLED = _first("ENABLE_DEMO_ACCOUNTS").lower() in ("1", "true", "yes")
# Set COOKIE_SECURE=true when serving over HTTPS so the session cookie is never sent over plain HTTP.
COOKIE_SECURE = _first("COOKIE_SECURE").lower() in ("1", "true", "yes")
GROQ_ENABLED = bool(GROQ_API_KEY)
