"""
Recoza Persistent Storage Module
Manages users, authentication, preferences, saved items, and chat history
persisted in JSON format.
"""
import os
import json
import time
import base64
import hashlib
import hmac
import secrets
import threading
import functools
import uuid
from typing import Optional, List, Dict, Any

# RECOZA_STORE_PATH lets tests (and deployments) keep user data somewhere other than the repo checkout.
STORAGE_PATH = os.environ.get("RECOZA_STORE_PATH") or os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "data", "user_store.json")

PREFERENCE_DEFAULTS = {
    "interests": [],
    "relevance_weight": 75,
    "familiarity_weight": 60,
    "discovery_weight": 70,
    "priority_mode": True,
    "price_range": [0, 200],
    # Settings page
    "ai_mode": "llm",            # 'llm' (Groq phrasing) or 'rule' (rule-based replies only)
    "results_count": 4,          # cards per chat reply: 3, 4 or 6
    "show_explanations": True,   # show the "Why recommended" box on chat cards
    "memory_decay": 0.85,        # alpha in w = alpha^delta
    "card_density": "comfortable",  # or 'compact'
    "web_search": True,          # search the web when the catalog has nothing relevant
}

_clock_lock = threading.Lock()
_last_stamp = 0.0


def _chat_clock() -> float:
    """time.time(), but never the same value twice. The Windows clock ticks about every 15 ms, so two chats saved
    back to back could share an updated_at and the "most recent first" order of the chat list was undefined."""
    global _last_stamp
    with _clock_lock:
        now = time.time()
        _last_stamp = now if now > _last_stamp else _last_stamp + 1e-6
        return _last_stamp


def _locked(method):
    """Runs a store method under the store's lock: requests run on a thread pool, and every write rewrites the whole file."""
    @functools.wraps(method)
    def wrapper(self, *args, **kwargs):
        with self._lock:
            return method(self, *args, **kwargs)
    return wrapper


# Passwords are stored as scrypt (memory-hard) with a random 16-byte salt per password:
#   scrypt$<n>$<r>$<p>$<salt, base64>$<hash, base64>
# The parameters travel with each hash, so they can be raised later without locking anyone out.
SCRYPT_N, SCRYPT_R, SCRYPT_P = 2 ** 14, 8, 1
_SCRYPT_MAXMEM = 128 * 1024 * 1024


def _b64(raw: bytes) -> str:
    return base64.b64encode(raw).decode("ascii")


def hash_password(password: str, salt: Optional[bytes] = None) -> str:
    salt = salt if salt is not None else secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=SCRYPT_N, r=SCRYPT_R, p=SCRYPT_P,
                            dklen=32, maxmem=_SCRYPT_MAXMEM)
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${_b64(salt)}${_b64(digest)}"


def _legacy_hash(password: str) -> str:
    """The original scheme: one SHA-256 pass with a fixed, shared salt. Only used to recognise old accounts."""
    return hashlib.sha256(f"recoza_salt_2026_{password}".encode("utf-8")).hexdigest()


def is_legacy_hash(stored: str) -> bool:
    return bool(stored) and not stored.startswith("scrypt$")


def verify_password(password: str, stored: str) -> bool:
    """Constant-time check against either format. Legacy hashes still verify so existing accounts can sign in
    once; authenticate_user then replaces them with a scrypt hash."""
    if not stored:
        return False
    if is_legacy_hash(stored):
        return hmac.compare_digest(_legacy_hash(password), stored)
    try:
        _, n, r, p, salt, digest = stored.split("$")
        expected = base64.b64decode(digest)
        actual = hashlib.scrypt(password.encode("utf-8"), salt=base64.b64decode(salt), n=int(n), r=int(r), p=int(p),
                                dklen=len(expected), maxmem=_SCRYPT_MAXMEM)
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(actual, expected)


def needs_rehash(stored: str) -> bool:
    return is_legacy_hash(stored) or not stored.startswith(f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}$")

class PersistentStore:
    def __init__(self, filepath: str = STORAGE_PATH):
        self.filepath = filepath
        self._lock = threading.RLock()
        self.data = {
            "users": {},         # user_id -> user_dict
            "email_to_id": {},   # email -> user_id
            "saved_items": {},   # user_id -> list of item_ids
            "chat_sessions": {}, # user_id -> list of session_dicts
            "feedback": {},      # user_id -> list of feedback_dicts
        }
        self._load()
        self._seed_demo_accounts()

    def _load(self):
        if os.path.exists(self.filepath):
            try:
                with open(self.filepath, 'r', encoding='utf-8') as f:
                    saved = json.load(f)
                    self.data.update(saved)
            except Exception as e:
                print(f"Warning: Failed to load storage from {self.filepath}: {e}")

    def _save(self):
        """Writes to a temp file, then swaps it in, so a crash or a concurrent reader never sees a half-written store."""
        with self._lock:
            tmp = f"{self.filepath}.{os.getpid()}.tmp"
            try:
                os.makedirs(os.path.dirname(self.filepath), exist_ok=True)
                with open(tmp, 'w', encoding='utf-8') as f:
                    json.dump(self.data, f, indent=2)
                for attempt in range(5):
                    try:
                        os.replace(tmp, self.filepath)
                        break
                    except PermissionError:
                        # Windows: an antivirus scan or indexer may briefly hold the file.
                        if attempt == 4:
                            raise
                        time.sleep(0.05 * (attempt + 1))
            except Exception as e:
                print(f"Error saving persistent store: {e}")
                try:
                    os.remove(tmp)
                except OSError:
                    pass

    def _seed_demo_accounts(self):
        demo_accounts = [
            {
                "user_id": "u_demo_alex",
                "name": "Alex Rivera",
                "email": "alex@recoza.io",
                "password": "recoza123",
                "is_first_time": False,
                "role": "Creative Builder",
                "created_at": time.time() - 86400 * 5,
                "preferences": {
                    "interests": ["Building & Construction Sets", "STEM & Learning Toys"],
                    "relevance_weight": 85,
                    "familiarity_weight": 60,
                    "discovery_weight": 75,
                    "priority_mode": True,
                    "price_range": [10, 120]
                },
                "saved_items": ["B00NHQF65S", "B07BMH5L8B"]
            },
            {
                "user_id": "u_demo_sarah",
                "name": "Sarah Jenkins",
                "email": "sarah@recoza.io",
                "password": "recoza123",
                "is_first_time": False,
                "role": "Collector & Educator",
                "created_at": time.time() - 86400 * 3,
                "preferences": {
                    "interests": ["Puzzles & Family Board Games", "Arts & Creative Crafts"],
                    "relevance_weight": 90,
                    "familiarity_weight": 70,
                    "discovery_weight": 65,
                    "priority_mode": True,
                    "price_range": [15, 80]
                },
                "saved_items": ["B09M7XZ33P", "B0BVKDKNDH"]
            }
        ]

        for acc in demo_accounts:
            uid = acc["user_id"]
            if uid not in self.data["users"]:
                self.data["users"][uid] = {
                    "user_id": uid,
                    "name": acc["name"],
                    "email": acc["email"],
                    "password_hash": hash_password(acc["password"]),
                    "is_first_time": acc["is_first_time"],
                    "role": acc["role"],
                    "created_at": acc["created_at"],
                    "preferences": acc["preferences"]
                }
                self.data["email_to_id"][acc["email"].lower()] = uid
                self.data["saved_items"][uid] = acc["saved_items"]
                self.data["chat_sessions"][uid] = [
                    {
                        "session_id": f"sess_{uid}_1",
                        "title": f"Initial {acc['role']} Exploration",
                        "created_at": acc["created_at"],
                        "updated_at": acc["created_at"] + 3600,
                        "messages": [
                            {
                                "id": "m1",
                                "sender": "user",
                                "text": "Looking for high quality sets with good reviews",
                                "timestamp": acc["created_at"]
                            },
                            {
                                "id": "m2",
                                "sender": "assistant",
                                "text": "Found verified items in your primary interest communities with verified graph co-occurrences.",
                                "timestamp": acc["created_at"] + 2,
                                "items": []
                            }
                        ]
                    }
                ]
        self._save()

    @_locked
    def register_user(self, name: str, email: str, password: str) -> Dict[str, Any]:
        email_clean = email.strip().lower()
        if email_clean in self.data["email_to_id"]:
            raise ValueError("An account with this email already exists.")

        user_id = f"user_{uuid.uuid4().hex[:10]}"
        now = time.time()
        user_record = {
            "user_id": user_id,
            "name": name.strip(),
            "email": email_clean,
            "password_hash": hash_password(password),
            "is_first_time": True,  # Flag for onboarding preference setup
            "role": "Member",
            "created_at": now,
            "preferences": {
                "interests": [],
                "relevance_weight": 75,
                "familiarity_weight": 60,
                "discovery_weight": 70,
                "priority_mode": True,
                "price_range": [0, 200]
            }
        }

        self.data["users"][user_id] = user_record
        self.data["email_to_id"][email_clean] = user_id
        self.data["saved_items"][user_id] = []
        self.data["chat_sessions"][user_id] = []
        self._save()

        # Return safe user profile without password_hash
        safe_user = dict(user_record)
        del safe_user["password_hash"]
        return safe_user

    @_locked
    def authenticate_user(self, email: str, password: str) -> Optional[Dict[str, Any]]:
        email_clean = email.strip().lower()
        user_id = self.data["email_to_id"].get(email_clean)
        if not user_id or user_id not in self.data["users"]:
            return None

        user = self.data["users"][user_id]
        if not verify_password(password, user.get("password_hash") or ""):
            return None
        if needs_rehash(user["password_hash"]):
            # Signed in with an old single-pass SHA-256 hash (or older scrypt settings): upgrade it now,
            # while the plain password is in hand.
            user["password_hash"] = hash_password(password)
            self._save()

        safe_user = dict(user)
        del safe_user["password_hash"]
        return safe_user

    # Login sessions: opaque random tokens; only their SHA-256 is stored on disk.
    SESSION_TTL = 7 * 86400

    @staticmethod
    def _token_key(token: str) -> str:
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    @_locked
    def create_session(self, user_id: str) -> str:
        token = secrets.token_urlsafe(32)
        sessions = self.data.setdefault("sessions", {})
        now = time.time()
        # Drop expired sessions while we are here.
        for k in [k for k, v in sessions.items() if v.get("expires", 0) < now]:
            del sessions[k]
        sessions[self._token_key(token)] = {"user_id": user_id, "expires": now + self.SESSION_TTL}
        self._save()
        return token

    def get_session_user_id(self, token: str) -> Optional[str]:
        if not token:
            return None
        rec = self.data.get("sessions", {}).get(self._token_key(token))
        if not rec or rec.get("expires", 0) < time.time() or rec["user_id"] not in self.data["users"]:
            return None
        return rec["user_id"]

    @_locked
    def delete_session(self, token: str) -> None:
        if self.data.get("sessions", {}).pop(self._token_key(token), None):
            self._save()

    def is_registered(self, user_id: str) -> bool:
        return user_id in self.data["users"]

    # ---------- Settings: account, data controls ----------
    def account_type(self, user_id: str) -> str:
        """'demo' (seeded personas), 'supabase' (Supabase Auth) or 'local' (password stored here)."""
        if user_id.startswith("u_demo_"):
            return "demo"
        return "supabase" if self.data["users"].get(user_id, {}).get("auth_provider") == "supabase" else "local"

    @_locked
    def update_profile(self, user_id: str, fields: Dict[str, str]) -> Dict[str, Any]:
        user = self.data["users"][user_id]
        for key in ("name", "role", "bio"):
            if key in fields and fields[key] is not None:
                user[key] = fields[key]
        self._save()
        return self.get_user(user_id)

    @_locked
    def set_local_password(self, user_id: str, new_password: str) -> None:
        self.data["users"][user_id]["password_hash"] = hash_password(new_password)
        self._save()

    def count_sessions(self, user_id: str) -> int:
        now = time.time()
        return sum(1 for v in self.data.get("sessions", {}).values() if v["user_id"] == user_id and v.get("expires", 0) > now)

    @_locked
    def delete_user_sessions(self, user_id: str) -> int:
        sessions = self.data.setdefault("sessions", {})
        keys = [k for k, v in sessions.items() if v["user_id"] == user_id]
        for k in keys:
            del sessions[k]
        self._save()
        return len(keys)

    @_locked
    def clear_chat_sessions(self, user_id: str) -> int:
        n = len(self.data["chat_sessions"].get(user_id, []))
        self.data["chat_sessions"][user_id] = []
        self._save()
        return n

    @_locked
    def clear_saved_items(self, user_id: str) -> int:
        n = len(self.data["saved_items"].get(user_id, []))
        self.data["saved_items"][user_id] = []
        self._save()
        return n

    @_locked
    def clear_feedback(self, user_id: str) -> None:
        self.data.setdefault("feedback", {})[user_id] = []
        self.data.setdefault("memory", {}).pop(user_id, None)
        self.data.setdefault("search_log", {}).pop(user_id, None)
        self._save()

    def export_user(self, user_id: str) -> Dict[str, Any]:
        return {
            "exported_at": time.time(),
            "profile": self.get_user(user_id),
            "saved_items": self.get_saved_items(user_id),
            "chat_sessions": self.data["chat_sessions"].get(user_id, []),
            "feedback": self.get_user_feedback(user_id),
            "memory": self.get_memory_state(user_id),
            "search_log": self.get_search_log(user_id),
        }

    @_locked
    def delete_user(self, user_id: str) -> None:
        user = self.data["users"].pop(user_id, None)
        if user:
            self.data["email_to_id"].pop(user.get("email", "").lower(), None)
        for key in ("saved_items", "chat_sessions", "feedback", "memory", "search_log"):
            self.data.setdefault(key, {}).pop(user_id, None)
        self.delete_user_sessions(user_id)  # also saves

    # Long-term recommendation memory (history, likes, dislikes, feedback) survives restarts.
    def get_memory_state(self, user_id: str) -> Optional[Dict[str, Any]]:
        return self.data.get("memory", {}).get(user_id)

    @_locked
    def save_memory_state(self, user_id: str, state: Dict[str, Any]) -> None:
        self.data.setdefault("memory", {})[user_id] = state
        self._save()

    def has_local_password(self, email: str) -> bool:
        """True for demo personas and accounts created before Supabase was connected."""
        uid = self.data["email_to_id"].get(email.strip().lower())
        return bool(uid and self.data["users"].get(uid, {}).get("password_hash"))

    @_locked
    def upsert_supabase_user(self, supabase_id: str, email: str, name: str) -> Dict[str, Any]:
        """Creates (on first sign-in) or returns the local profile for a Supabase user.
        Preferences, saved items and chats stay in this store, keyed by the Supabase user id."""
        user_id = f"sb_{supabase_id}"
        email_clean = email.strip().lower()
        if user_id not in self.data["users"]:
            self.data["users"][user_id] = {
                "user_id": user_id,
                "name": name.strip() or email_clean.split("@")[0],
                "email": email_clean,
                "is_first_time": True,
                "role": "Member",
                "auth_provider": "supabase",
                "created_at": time.time(),
                "preferences": {
                    "interests": [],
                    "relevance_weight": 75,
                    "familiarity_weight": 60,
                    "discovery_weight": 70,
                    "priority_mode": True,
                    "price_range": [0, 200]
                }
            }
            self.data["saved_items"].setdefault(user_id, [])
            self.data["chat_sessions"].setdefault(user_id, [])
        self.data["email_to_id"][email_clean] = user_id
        self._save()
        return self.get_user(user_id)

    def get_user(self, user_id: str) -> Optional[Dict[str, Any]]:
        user = self.data["users"].get(user_id)
        if not user:
            return None
        safe = dict(user)
        safe.pop("password_hash", None)
        return safe

    @_locked
    def save_preferences(self, user_id: str, preferences: Dict[str, Any]) -> Dict[str, Any]:
        if user_id not in self.data["users"]:
            raise ValueError("User not found.")

        # Update preferences and mark first-time setup as complete
        self.data["users"][user_id]["preferences"].update(preferences)
        self.data["users"][user_id]["is_first_time"] = False
        self._save()

        safe = dict(self.data["users"][user_id])
        safe.pop("password_hash", None)
        return safe

    def get_preferences(self, user_id: str) -> Dict[str, Any]:
        user = self.data["users"].get(user_id)
        if not user:
            return dict(PREFERENCE_DEFAULTS)
        # Older accounts predate some settings: fill them with defaults.
        return {**PREFERENCE_DEFAULTS, **user.get("preferences", {})}

    # Saved Items
    def get_saved_items(self, user_id: str) -> List[str]:
        return self.data["saved_items"].get(user_id, [])

    @_locked
    def toggle_saved_item(self, user_id: str, item_id: str) -> Dict[str, Any]:
        if user_id not in self.data["saved_items"]:
            self.data["saved_items"][user_id] = []

        current = self.data["saved_items"][user_id]
        if item_id in current:
            current.remove(item_id)
            is_saved = False
        else:
            current.append(item_id)
            is_saved = True

        self._save()
        return {"item_id": item_id, "is_saved": is_saved, "total_saved": len(current)}

    # Chat Sessions
    def get_chat_sessions(self, user_id: str) -> List[Dict[str, Any]]:
        sessions = self.data["chat_sessions"].get(user_id, [])
        # Return summary without full message payload for fast sidebar display
        return [
            {
                "session_id": s["session_id"],
                "title": s.get("title", "New Conversation"),
                "created_at": s.get("created_at", time.time()),
                "updated_at": s.get("updated_at", time.time()),
                "message_count": len(s.get("messages", [])),
                "pinned": bool(s.get("pinned")),
            }
            # Pinned chats first, then most recent.
            for s in sorted(sessions, key=lambda x: (bool(x.get("pinned")), x.get("updated_at", 0)), reverse=True)
        ]

    @_locked
    def update_chat_session(self, user_id: str, session_id: str, title: Optional[str] = None,
                            pinned: Optional[bool] = None) -> Optional[Dict[str, Any]]:
        """Rename and/or pin a chat. A renamed chat keeps its name: the chat page's automatic title no longer replaces it."""
        for s in self.data["chat_sessions"].get(user_id, []):
            if s["session_id"] == session_id:
                if title is not None:
                    s["title"], s["title_locked"] = title, True
                if pinned is not None:
                    s["pinned"] = pinned
                self._save()
                return s
        return None

    def get_chat_session(self, user_id: str, session_id: str) -> Optional[Dict[str, Any]]:
        sessions = self.data["chat_sessions"].get(user_id, [])
        for s in sessions:
            if s["session_id"] == session_id:
                return s
        return None

    @_locked
    def save_chat_session(self, user_id: str, session_id: str, title: str, messages: List[Dict[str, Any]]) -> Dict[str, Any]:
        if user_id not in self.data["chat_sessions"]:
            self.data["chat_sessions"][user_id] = []

        sessions = self.data["chat_sessions"][user_id]
        now = _chat_clock()
        for s in sessions:
            if s["session_id"] == session_id:
                if not s.get("title_locked"):
                    s["title"] = title or s["title"]
                s["messages"] = messages
                s["updated_at"] = now
                self._save()
                return s

        # Create new session
        new_session = {
            "session_id": session_id or f"sess_{uuid.uuid4().hex[:8]}",
            "title": title or (messages[0]["text"][:30] + "..." if messages else "New Chat"),
            "created_at": now,
            "updated_at": now,
            "messages": messages
        }
        sessions.append(new_session)
        self._save()
        return new_session

    @_locked
    def merge_chat_messages(self, user_id: str, session_id: str, title: Optional[str], messages: List[Dict[str, Any]],
                            remove_ids=(), update_title: bool = True) -> Dict[str, Any]:
        """Writes messages into a chat by message id, never by replacing the whole list.

        A message whose id is already stored replaces that one in place; a new one is inserted before the next
        stored message it precedes (so a leading welcome message stays first), or appended at the end. Nothing is
        deleted except the ids in `remove_ids` (a retried question and answer). This makes the server's own
        per-turn save and the browser's save of the same turn idempotent, and stops a stale tab from dropping
        turns another tab or the server already saved."""
        sessions = self.data["chat_sessions"].setdefault(user_id, [])
        now = _chat_clock()
        session = next((s for s in sessions if s["session_id"] == session_id), None)
        if session is None:
            first = next((m.get("text", "") for m in messages if m.get("sender") == "user"), "")
            session = {"session_id": session_id, "title": title or first[:40] or "New chat",
                       "created_at": now, "updated_at": now, "messages": []}
            sessions.append(session)
        elif update_title and title and not session.get("title_locked"):
            session["title"] = title

        stored = session["messages"]
        remove = set(remove_ids or ())
        if remove:
            stored[:] = [m for m in stored if m.get("id") not in remove]
        pending: List[Dict[str, Any]] = []
        for m in messages:
            mid = m.get("id")
            if mid is not None and mid in remove:
                continue
            pos = next((i for i, x in enumerate(stored) if mid is not None and x.get("id") == mid), None)
            if pos is None:
                pending.append(m)
                continue
            stored[pos] = m
            if pending:
                stored[pos:pos] = pending
                pending = []
        stored.extend(pending)
        session["updated_at"] = now
        self._save()
        return session

    LEGACY_MATCH_WINDOW_MS = 120_000

    @staticmethod
    def _same_turn_message(x: Dict[str, Any], m: Dict[str, Any]) -> bool:
        """True when m is an old build's own copy of the stored message x: same sender, same text, same products
        (a templated reply such as "Here are 4 picks" can repeat with different products), sent within two minutes."""
        if x.get("sender") != m.get("sender") or x.get("text") != m.get("text"):
            return False
        def products(msg):
            return [i.get("item_id") for i in (msg.get("items") or []) if isinstance(i, dict)]
        if products(x) != products(m):
            return False
        xts, ts = x.get("timestamp"), m.get("timestamp")
        if isinstance(ts, (int, float)) and isinstance(xts, (int, float)) and abs(ts - xts) > PersistentStore.LEGACY_MATCH_WINDOW_MS:
            return False
        return True

    @_locked
    def save_chat_session_legacy(self, user_id: str, session_id: str, title: str,
                                 messages: List[Dict[str, Any]]) -> Dict[str, Any]:
        """The save an older browser build makes: it sends its whole list and expects it to replace the chat.
        That would erase every turn another tab or the server saved after the old tab last loaded, so this
        never deletes. It merges by id, and a message that is only the old tab's own copy of a turn the server
        already stored (same sender and text, within two minutes: the old build gave it a different id) is folded
        into that stored message instead of being added a second time. Deleting a retried exchange needs
        merge/remove_ids, which only the current build sends."""
        session = next((s for s in self.data["chat_sessions"].get(user_id, []) if s["session_id"] == session_id), None)
        incoming = [dict(m) for m in messages]
        if session is not None:
            client_ids = {m.get("id") for m in incoming if m.get("id") is not None}
            taken = set()
            for m in incoming:
                mid = m.get("id")
                if mid is None or any(x.get("id") == mid for x in session["messages"]):
                    continue
                for x in session["messages"]:
                    xid = x.get("id")
                    if xid in client_ids or xid in taken or not self._same_turn_message(x, m):
                        continue
                    taken.add(xid)
                    m["id"] = xid
                    break
        return self.merge_chat_messages(user_id, session_id, title, incoming)

    def append_chat_turn(self, user_id: str, session_id: str, title: str, user_msg: Dict[str, Any], assistant_msg: Dict[str, Any],
                         replaces=()) -> None:
        """Server-side save of one exchange, so history survives even if the browser closes mid-reply.
        Idempotent by message id; `replaces` lists the ids of a retried exchange this one supersedes."""
        self.merge_chat_messages(user_id, session_id, title, [user_msg, assistant_msg], remove_ids=replaces, update_title=False)

    # Search activity (every chat request and how it was answered), shown on the Insights page.
    @_locked
    def add_search_event(self, user_id: str, event: Dict[str, Any]) -> None:
        log = self.data.setdefault("search_log", {}).setdefault(user_id, [])
        log.append(event)
        del log[:-300]  # keep the latest 300
        self._save()

    def get_search_log(self, user_id: str) -> List[Dict[str, Any]]:
        return self.data.get("search_log", {}).get(user_id, [])

    @_locked
    def delete_chat_session(self, user_id: str, session_id: str) -> bool:
        if user_id in self.data["chat_sessions"]:
            self.data["chat_sessions"][user_id] = [
                s for s in self.data["chat_sessions"][user_id] if s["session_id"] != session_id
            ]
            self._save()
            return True
        return False

    # Feedback Log
    @_locked
    def add_user_feedback(self, user_id: str, record: Dict[str, Any]):
        if "feedback" not in self.data:
            self.data["feedback"] = {}
        if user_id not in self.data["feedback"]:
            self.data["feedback"][user_id] = []
        self.data["feedback"][user_id].append(record)
        self._save()

    def get_user_feedback(self, user_id: str) -> List[Dict[str, Any]]:
        if "feedback" not in self.data:
            return []
        return self.data["feedback"].get(user_id, [])

