"""
Recoza FastAPI Backend Server
Personalized Recommendation & Conversational API powered by GraphRAG-MAR.
"""
import os
import re
import secrets
from functools import lru_cache
import time
from collections import defaultdict, deque
import sys
import json
from fastapi import FastAPI, HTTPException, Query, Body, Depends, Header, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, EmailStr
from typing import Optional, List, Dict, Any

try:
    from .engine.graph_engine import GraphEngine
    from .engine.memory import UserMemory
    from .engine.ranking import RecommenderRanker, preference_weights
    from .engine.explainer import RecommendationExplainer
    from .engine.conversational_agent import ConversationalAgent
    from .engine import web_search, link_check
    from .engine.assistant import KnowledgeBase, GroqAssistant, is_project_question, mentions_project, OFF_TOPIC_SUGGESTIONS
    from .auth import AuthStore
    from .storage import PersistentStore
    from . import config, supabase_auth
except (ImportError, ValueError):
    from engine.graph_engine import GraphEngine
    from engine.memory import UserMemory
    from engine.ranking import RecommenderRanker, preference_weights
    from engine.explainer import RecommendationExplainer
    from engine.conversational_agent import ConversationalAgent
    from engine import web_search, link_check
    from engine.assistant import KnowledgeBase, GroqAssistant, is_project_question, mentions_project, OFF_TOPIC_SUGGESTIONS
    from auth import AuthStore
    from storage import PersistentStore
    import config, supabase_auth

app = FastAPI(
    title="Recoza Recommendation API",
    description="Backend API for Recoza: Graph-grounded conversational multi-agent recommendations",
    version="1.0.0"
)

# Enable CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if request.url.path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")  # personal data must not be cached
    return response

# Initialize engines & storage
current_dir = os.path.dirname(os.path.abspath(__file__))
data_dir = os.path.join(current_dir, "data")

print(f"Initializing Recoza engines with data from: {data_dir}...")
graph_engine = GraphEngine(data_dir)
ranker = RecommenderRanker(graph_engine)
explainer = RecommendationExplainer(graph_engine)
agent = ConversationalAgent(graph_engine, ranker, explainer)
store = PersistentStore()
auth_store = AuthStore(graph_engine, load_state=store.get_memory_state)
knowledge = KnowledgeBase(os.path.join(current_dir, "knowledge"))
assistant = GroqAssistant(config.GROQ_API_KEY, config.GROQ_MODEL, knowledge)
# Requests the keyword rules cannot read are passed to the LLM, which only fills validated constraint fields.
agent.parser = assistant.parse_request
print("Recoza engines & persistent storage initialized successfully!")
print(f"Supabase auth: {'on' if config.SUPABASE_ENABLED else 'off (local accounts)'} | "
      f"Groq LLM: {'on, ' + config.GROQ_MODEL if config.GROQ_ENABLED else 'off (rule-based replies)'} | "
      f"Knowledge passages: {len(knowledge.passages)}")

# ----------------- AUTH HELPERS -----------------
# A login returns an opaque session token (storage.create_session). The browser sends it as
# "Authorization: Bearer <token>"; the user id is taken from the token, never from the request body.

SESSION_COOKIE = "recoza_session"


def session_token(request: Request) -> Optional[str]:
    """The session token from the HttpOnly cookie (browser), or a Bearer header (API clients / tests)."""
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        return token
    auth = request.headers.get("authorization", "")
    return auth[7:].strip() if auth.lower().startswith("bearer ") else None


def account_allowed(user_id: str) -> bool:
    """Only authorised account kinds may hold a session: Supabase accounts when Supabase is configured,
    demo profiles only when ENABLE_DEMO_ACCOUNTS is set."""
    kind = store.account_type(user_id)
    if kind == "demo":
        return config.DEMO_ACCOUNTS_ENABLED
    if kind == "local":
        return not config.SUPABASE_ENABLED
    return True


def token_user_id(request: Request) -> Optional[str]:
    uid = store.get_session_user_id(session_token(request) or "")
    return uid if uid and account_allowed(uid) else None


class RateLimiter:
    """Sliding-window counter per key. ponytail: in-process memory, per server instance; use Redis if scaled out."""

    def __init__(self):
        self.events = defaultdict(deque)

    def hit(self, key: str, limit: int, window_s: float) -> bool:
        now = time.time()
        q = self.events[key]
        while q and q[0] < now - window_s:
            q.popleft()
        if len(q) >= limit:
            return False
        q.append(now)
        return True

    def clear(self, key: str) -> None:
        self.events.pop(key, None)


limiter = RateLimiter()


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def check_login_rate(request: Request, email: str) -> None:
    ip, em = client_ip(request), email.strip().lower()
    if not limiter.hit(f"auth-ip:{ip}", 20, 600) or not limiter.hit(f"auth-email:{em}", 8, 600):
        raise HTTPException(status_code=429, detail="Too many sign-in attempts. Please wait 10 minutes and try again.")

def require_user(uid: Optional[str] = Depends(token_user_id)) -> str:
    if not uid:
        raise HTTPException(status_code=401, detail="Please sign in to continue.")
    return uid

def acting_user(claimed: Optional[str], uid: Optional[str]) -> str:
    """Signed-in users act as themselves; anonymous callers (landing demo) may only use guest ids."""
    if uid:
        return uid
    if claimed and store.is_registered(claimed):
        raise HTTPException(status_code=401, detail="Please sign in to continue.")
    return claimed or "guest"

def persist_memory(user_id: str) -> None:
    if store.is_registered(user_id):
        store.save_memory_state(user_id, auth_store.get_or_create_memory(user_id).to_state())

def sanitize_preferences(prefs: Dict[str, Any]) -> Dict[str, Any]:
    """Whitelist and clamp settings coming from the browser."""
    def clamp(v, lo, hi, cast=float):
        return max(lo, min(hi, cast(v)))
    out: Dict[str, Any] = {}
    try:
        if "interests" in prefs:
            out["interests"] = [str(i)[:80] for i in prefs["interests"]][:20]
        for key in ("relevance_weight", "familiarity_weight", "discovery_weight"):
            if key in prefs:
                out[key] = clamp(prefs[key], 0, 100, int)
        if "priority_mode" in prefs:
            out["priority_mode"] = bool(prefs["priority_mode"])
        if "price_range" in prefs:
            lo, hi = prefs["price_range"]
            out["price_range"] = [clamp(lo, 0, 100000), clamp(hi, 0, 100000)]
        if prefs.get("ai_mode") in ("llm", "rule"):
            out["ai_mode"] = prefs["ai_mode"]
        if prefs.get("results_count") in (3, 4, 6):
            out["results_count"] = prefs["results_count"]
        if "show_explanations" in prefs:
            out["show_explanations"] = bool(prefs["show_explanations"])
        if "memory_decay" in prefs:
            out["memory_decay"] = round(clamp(prefs["memory_decay"], 0.5, 0.99), 2)
        if "web_search" in prefs:
            out["web_search"] = bool(prefs["web_search"])
        if prefs.get("card_density") in ("comfortable", "compact"):
            out["card_density"] = prefs["card_density"]
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Invalid preference values.")
    return out

def note_interaction(memory: UserMemory, item_id: str, window_s: float = 600) -> bool:
    """Adds an interaction unless it repeats the most recent one within `window_s` (page reloads, view-then-like)."""
    last = memory.history[-1] if memory.history else None
    if last and last["item_id"] == item_id and time.time() - last.get("timestamp", 0) < window_s:
        return False
    memory.add_interaction(item_id, graph_engine.items_meta.get(item_id, {}).get("title", ""))
    return True

def memory_for(user_id: str) -> UserMemory:
    """User memory with the user's own decay factor (alpha) applied."""
    memory = auth_store.get_or_create_memory(user_id)
    if store.is_registered(user_id):
        memory.decay_factor = float(store.get_preferences(user_id).get("memory_decay", 0.85))
    return memory

def session_response(user: dict, message: str, response: Response) -> dict:
    """Starts a session: the token goes into an HttpOnly cookie, never into the JSON body or JavaScript."""
    auth_store.get_or_create_memory(user["user_id"])
    response.set_cookie(
        SESSION_COOKIE, store.create_session(user["user_id"]),
        max_age=store.SESSION_TTL, httponly=True, samesite="lax", secure=config.COOKIE_SECURE, path="/",
    )
    return {"success": True, "message": message, "user": user}


def end_session_cookie(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/", samesite="lax", secure=config.COOKIE_SECURE)

# Pydantic schemas
class RecommendRequest(BaseModel):
    user_id: Optional[str] = "guest"
    query: Optional[str] = ""
    category: Optional[str] = None
    limit: Optional[int] = 6

class ChatRequest(BaseModel):
    user_id: Optional[str] = "guest"
    message: str
    session_id: Optional[str] = "default"
    # Landing-page widgets only need the products: skip the LLM (and web search) to save quota and time.
    skip_llm: bool = False
    # The landing page's anonymous demo: answered as a guest even when the browser carries a signed-in session
    # cookie, so a visitor's demo questions never land in (or read from) the signed-in user's history and settings.
    demo: bool = False
    # "Ask about it in chat" on a product page: answer about this exact catalog item, not a new search for its title.
    about_item_id: Optional[str] = None
    # How many products this one reply should list (1-6). The landing widgets render three rows and ask for three,
    # so the reply's own "N picks" text matches what is on screen. Saved settings are the default when absent.
    count: Optional[int] = None
    # Message ids the browser uses for this exchange, so the server's own save of the turn and the browser's save
    # of the same turn are one message, not two. `replaces`: ids of the exchange a Retry supersedes.
    user_message_id: Optional[str] = None
    reply_id: Optional[str] = None
    replaces: Optional[List[str]] = None

class FeedbackRequest(BaseModel):
    user_id: Optional[str] = "guest"
    item_id: str
    feedback_type: str  # 'like', 'dislike', 'save', 'dismiss', 'irrelevant'
    reason: Optional[str] = ""
    note: Optional[str] = ""
    session_id: Optional[str] = "default"

class InteractionRequest(BaseModel):
    user_id: Optional[str] = "guest"
    item_id: str

class LegacyLoginRequest(BaseModel):
    username: str

class RegisterRequest(BaseModel):
    name: str
    email: str
    password: str

class AuthLoginRequest(BaseModel):
    email: str
    password: str

class ForgotPasswordRequest(BaseModel):
    email: str

class ResetPasswordRequest(BaseModel):
    access_token: str
    password: str

class PreferencesUpdateRequest(BaseModel):
    user_id: Optional[str] = None
    preferences: Dict[str, Any]

class SaveItemRequest(BaseModel):
    user_id: Optional[str] = None
    item_id: str

class SaveSessionRequest(BaseModel):
    user_id: Optional[str] = None
    session_id: Optional[str] = None
    title: Optional[str] = None
    messages: List[Dict[str, Any]]
    # merge=True: write by message id and delete only `remove_ids`. Default (False) keeps the old behaviour of
    # replacing the whole chat, for browser tabs still running an older build.
    merge: bool = False
    remove_ids: List[str] = []

# ----------------- BASE & STATS ENDPOINTS -----------------

@app.get("/api/health")
def health_check():
    stats = graph_engine.get_stats()
    return {
        "status": "healthy",
        "service": "Recoza Recommendation API",
        "dataset": stats['catalog_domain'],
        "items_count": stats['total_items'],
        "communities": stats['unique_communities'],
        "graph_edges": stats['graph_edges'],
        "modularity_q": stats['modularity_q'],
        "supabase_auth": config.SUPABASE_ENABLED,
        "llm": {"enabled": config.GROQ_ENABLED, "model": config.GROQ_MODEL if config.GROQ_ENABLED else None}
    }

@app.get("/api/stats")
def get_stats():
    return graph_engine.get_stats()

@app.get("/api/categories")
def get_categories(_: str = Depends(require_user)):
    return {"categories": graph_engine.get_categories()}

@app.get("/api/communities")
def get_communities(_: str = Depends(require_user)):
    """Groups of products people buy together that are big enough to browse (Discover's group filter)."""
    return {"communities": graph_engine.list_communities(min_size=20)}

@app.get("/api/catalog")
def get_catalog(
    _: str = Depends(require_user),
    q: Optional[str] = "",
    category: Optional[str] = None,
    community_id: Optional[int] = None,
    min_rating: Optional[float] = 0.0,
    sort: str = "relevance",
    limit: int = 18,
    offset: int = 0
):
    if sort not in ("relevance", "rating", "reviews", "price_low", "price_high"):
        raise HTTPException(status_code=400, detail="Unknown sort order.")
    return graph_engine.search_items(
        query=q,
        category=category,
        community_id=community_id,
        min_rating=min_rating,
        sort=sort,
        limit=min(max(limit, 1), 60),
        offset=max(offset, 0)
    )

@app.get("/api/catalog/{item_id}")
def get_item_detail(item_id: str, user_id: str = Depends(require_user)):
    if item_id not in graph_engine.items_meta:
        raise HTTPException(status_code=404, detail="Item not found")
    item = graph_engine.get_item(item_id)
    # The page's "Why Recoza suggests it" box: built from this user's history, brand, rating and price.
    item["explanation"] = explainer.explain_item(item, memory_for(user_id))
    neighbors = graph_engine.get_neighbors(item_id, limit=6)
    return {
        "item": item,
        "co_occurrence_neighbors": neighbors
    }

# ----------------- RECOMMENDATION & CHAT ENDPOINTS -----------------

@app.post("/api/recommend")
def get_recommendations(req: RecommendRequest, user_id: str = Depends(require_user)):
    memory = memory_for(user_id)
    recs = ranker.recommend(
        memory=memory,
        query=req.query,
        top_k=req.limit,
        category_filter=req.category,
        **preference_weights(store.get_preferences(user_id) if store.is_registered(user_id) else None)
    )
    
    # Attach explanations
    results = []
    for it in recs:
        exp = explainer.explain_item(it, memory)
        it_copy = dict(it)
        it_copy['explanation'] = exp
        results.append(it_copy)
        
    return {
        "user_id": user_id,
        "recommendations": results,
        "memory_summary": memory.to_dict(graph_engine.item_to_comm)
    }

@app.post("/api/chat")
def chat_with_assistant(req: ChatRequest, request: Request, token_uid: Optional[str] = Depends(token_user_id)):
    # Signed-in users, or the landing page's guest demo (guest ids only, rate-limited to protect the LLM quota).
    if req.demo:
        token_uid = None
        req = req.model_copy(update={"user_id": "guest", "session_id": f"demo_{req.session_id or 'default'}"[:80]})
    if not token_uid and not limiter.hit(f"guest-chat:{client_ip(request)}", 15, 60):
        raise HTTPException(status_code=429, detail="The demo is busy. Please wait a minute, or sign in.")
    user_id, session_id, message = chat_inputs(req, token_uid)
    response, kb_hits, rule_mode = run_pipeline(user_id, session_id, message, about_item_id=req.about_item_id, count=req.count)
    if req.skip_llm:
        return {**response, "needs_web": False}
    if response.get("needs_web"):
        final = web_response(user_id, session_id, message, response)
    elif rule_mode:
        final = response
    else:
        final = assistant.respond(user_id, session_id, message, response, kb_hits)
    record_turn(user_id, session_id, message, final, **turn_ids(req))
    return final


TOY_COUNT = sum(1 for m in graph_engine.items_meta.values() if (m.get("category") or "Toys & Games") == "Toys & Games")
CATALOG_SCOPE = (f"That isn't in the Recoza catalog, which covers toys and games ({TOY_COUNT:,} items) plus a small set of "
                 "laptops, movies, creator gear and audio products.")

WEB_SUGGESTIONS = ["Show cheaper alternatives", "Compare the top two", "Recommend a STEM kit under $50"]


MESSAGE_ID = re.compile(r"[A-Za-z0-9_-]{1,64}")


def clean_message_id(value) -> Optional[str]:
    return value if isinstance(value, str) and MESSAGE_ID.fullmatch(value) else None


def turn_ids(req: "ChatRequest") -> dict:
    """The browser's message ids for this exchange (invalid ones are ignored), as record_turn keyword arguments."""
    replaces = [i for i in (clean_message_id(v) for v in (req.replaces or [])[:10]) if i]
    return {"user_id_": clean_message_id(req.user_message_id), "reply_id": clean_message_id(req.reply_id), "replaces": replaces}


def record_turn(user_id: str, session_id: str, message: str, final: dict, user_id_: Optional[str] = None,
                reply_id: Optional[str] = None, replaces: Optional[List[str]] = None) -> None:
    """Saves the exchange to the user's chat history and search log on the server (signed-in users only).
    Message ids come from the browser when it sent them, so its later save of the same turn replaces these in place."""
    if not store.is_registered(user_id):
        return
    # A greeting or "what are you looking for?" prompt is a chat turn, not a failed search: it must not count as "No match".
    mode = final.get("mode") or ("project" if final.get("project_question") else "catalog" if final.get("items")
                                 else "chat" if final.get("clarification_needed") else "none")
    now = time.time()
    store.add_search_event(user_id, {
        "query": message[:300], "mode": mode, "session_id": session_id, "timestamp": now,
        "results": len(final.get("items") or final.get("web_results") or []),
    })
    user_msg = {"id": user_id_ or f"u_{int(now * 1000)}_{secrets.token_hex(3)}", "sender": "user", "text": message, "timestamp": int(now * 1000)}
    assistant_msg = {
        "id": reply_id or f"b_{int(now * 1000)}_{secrets.token_hex(3)}", "sender": "assistant", "text": final.get("reply", ""), "timestamp": int(now * 1000),
        "items": final.get("items") or [], "suggested_replies": final.get("suggested_replies") or [],
        "sources": final.get("sources") or [], "llm": final.get("llm"), "mode": final.get("mode"),
        "constraints": final.get("extracted_constraints"),
        "web_results": final.get("web_results") or [], "web_sources": final.get("web_sources") or [],
    }
    store.append_chat_turn(user_id, session_id, final.get("title") or message[:40], user_msg, assistant_msg, replaces=replaces or ())


def web_response(user_id: str, session_id: str, message: str, base: dict) -> dict:
    """Answers an out-of-catalog request from web search. Results are labelled as web data: not graph-verified."""
    key = (user_id or "guest", session_id or "default")
    try:
        data = web_search.search_products(config.GROQ_API_KEY, config.GROQ_WEB_MODEL, message, list(assistant.history[key]))
    except Exception as e:  # network, rate limit, unexpected payload: fall back to the honest catalog answer
        print(f"[web] search failed: {e}")
        return {**base, "needs_web": False,
                "reply": CATALOG_SCOPE + " Web search is unavailable right now, so please try again in a moment."}
    products = data["products"]
    if data["summary"].startswith("[OFF_TOPIC]"):
        reply = data["summary"].replace("[OFF_TOPIC]", "").strip() or "I can help you find products or explain how Recoza works."
        assistant.history[key].extend([{"role": "user", "content": message}, {"role": "assistant", "content": reply}])
        return {"reply": reply, "items": [], "title": base.get("title"), "sources": [],
                "suggested_replies": ["Recommend a STEM kit under $50", "Best phone under ₹30,000", "How does Recoza work?"],
                "llm": {"used": True, "model": config.GROQ_WEB_MODEL, "mode": "web"}}
    reply = data["summary"] or (
        f"Here is what I found on the web for “{message}”." if products
        else "I searched the web but could not find reliable product details. Try adding the brand or model name.")
    assistant.history[key].extend([{"role": "user", "content": message}, {"role": "assistant", "content": reply}])
    return {
        "reply": reply, "items": [], "mode": "web",
        "web_results": products, "web_sources": data["sources"],
        "title": base.get("title"), "suggested_replies": WEB_SUGGESTIONS if products else base.get("suggested_replies", []),
        "sources": [], "llm": {"used": True, "model": config.GROQ_WEB_MODEL, "mode": "web"},
    }


def chat_inputs(req: ChatRequest, token_uid: Optional[str]):
    if not req.message or not req.message.strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty")
    return acting_user(req.user_id, token_uid), req.session_id or "default", req.message.strip()[:1000]


DOMAIN_LABELS = {"toys": "Toys", "games": "Games & puzzles", "laptops": "Laptops", "movies": "Movies",
                 "photography": "Creator gear", "audio_tech": "Audio & tech"}

def suggest_title(message: str, response: dict) -> str:
    """Short chat title from the understood constraints, e.g. 'Laptops under ₹70,000'; falls back to the message."""
    c = response.get("extracted_constraints") or {}
    parts = []
    label = (c.get("category")
             or ("Educational building sets" if c.get("is_building") and c.get("is_educational") else None)
             or ("Building sets" if c.get("is_building") else None)
             or ("STEM toys" if c.get("is_educational") else None)
             or DOMAIN_LABELS.get(c.get("domain_type") or "")
             or title_subject(message))
    if label:
        parts.append(label)
    budget = c.get("max_budget")
    if budget:
        parts.append(f"under ₹{budget:,.0f}" if budget >= 1000 else f"under ${budget:,.0f}")
    if c.get("target_audience") and not c.get("category"):
        parts.append(f"for {c['target_audience'].split(' & ')[0].lower()}")
    if parts:
        title = " ".join(parts)[:60]
    else:
        words = message.split()
        title = (" ".join(words[:7]) + ("…" if len(words) > 7 else ""))[:60]
    return title[:1].upper() + title[1:]


TITLE_FILLER = set("""provide give show find get recommend suggest me us my a an the some any best good great top cheap new please
i want need looking for something""".split())


def title_subject(message: str) -> str:
    """The thing asked about, from the words before the budget: "provide me best phone under 50K" -> "phone"."""
    head = re.split(r"\b(?:under|below|within|less than|around|budget|for|with)\b", message, maxsplit=1, flags=re.I)[0]
    words = [w for w in re.findall(r"[A-Za-z][A-Za-z0-9'+-]*", head) if w.lower() not in TITLE_FILLER]
    return " ".join(words[-3:])


def run_pipeline(user_id: str, session_id: str, message: str, refresh: bool = False, about_item_id: Optional[str] = None,
                 count: Optional[int] = None):
    """Runs retrieval/verification/ranking for one chat turn. Returns (response, kb_hits, rule_mode);
    rule_mode means the user chose rule-based replies, so the response is final without the LLM."""
    memory = memory_for(user_id)
    kb_hits = knowledge.search(message, k=3)

    about = agent.describe_item(about_item_id, message, memory, session_id) if about_item_id and not refresh else None
    if about is not None:
        # A question about one product: no constraint parsing, relevance gate or web routing; the catalog item is the answer.
        persist_memory(user_id)
        about["title"] = about["items"][0]["title"].split(",")[0].strip()[:60]
        rule_mode = (store.is_registered(user_id) and store.get_preferences(user_id).get("ai_mode") == "rule") or not assistant.enabled
        if rule_mode:
            about["sources"] = []
            about["llm"] = {"used": False, "model": None, "mode": "rule"}
        return about, [], rule_mode

    if not refresh and is_project_question(message, kb_hits):
        # Questions about Recoza itself: answer from the knowledge base, leave shopping constraints untouched.
        response = {
            'reply': kb_hits[0]['text'],
            'items': [],
            'clarification_needed': False,
            'suggested_replies': ["How are recommendations explained?", "What dataset do you use?", "Recommend a STEM kit under $50"],
            'project_question': True,
            'memory_summary': memory.to_dict(graph_engine.item_to_comm),
        }
        kb_hits = knowledge.ranked_all(message, k=5)
    else:
        prefs = store.get_preferences(user_id) if store.is_registered(user_id) else None
        if count:
            prefs = {**(prefs or {}), "results_count": max(1, min(6, int(count)))}
        response = agent.process_message(message, memory, session_id=session_id, preferences=prefs, refresh=refresh)
        if response.get('items'):
            # Product replies cite the knowledge base only when the user also asked about how Recoza works.
            kb_hits = [h for h in kb_hits if h['score'] >= 3.0][:1] if mentions_project(message) else []
        else:
            # Nothing to recommend: give the LLM the knowledge base in case this was really a project question.
            kb_hits = knowledge.ranked_all(message, k=5)

    persist_memory(user_id)
    response["title"] = suggest_title(message, response)

    # Relevance gate: never present unrelated catalog items. Out-of-catalog requests go to web search instead.
    constraints = response.get("extracted_constraints") or {}
    # Checked before catalog relevance: with ~2,400 real product titles, some word of almost any request
    # ("write", "cricket") matches a toy, so a poem request would otherwise get product cards.
    if not refresh and not response.get("project_question") and web_search.looks_off_topic(message):
        return {
            "reply": "I can help you find products, compare them, or explain how Recoza works, but not with that.",
            "items": [], "title": response["title"],
            "suggested_replies": ["Recommend a STEM kit under $50", "Best phone under ₹30,000", "How does Recoza work?"],
            "llm": {"used": False, "model": None, "mode": "rule"},
        }, [], True
    if not refresh and not response.get("project_question") and not response.get("clarification_needed") and \
            not response.get("follow_up") and web_search.needs_web(message, response.get("items") or [], constraints):
        prefs = store.get_preferences(user_id) if store.is_registered(user_id) else {}
        allowed = assistant.enabled and prefs.get("web_search", True)
        if allowed:
            why = " Searching the web instead."
        elif not assistant.enabled:
            # Not the user's choice: the server has no GROQ_API_KEY, so no web search exists to switch on.
            why = " Web search isn't available because this server has no GROQ_API_KEY set."
        else:
            why = " Web search is turned off in Settings, so I can't look it up."
        return {
            "reply": CATALOG_SCOPE + why,
            "items": [], "needs_web": allowed, "title": response["title"],
            "suggested_replies": ["Recommend a STEM kit under $50", "Laptop for programming under ₹70,000"],
            "llm": {"used": False, "model": None, "mode": "rule"},
        }, [], not allowed

    rule_mode = (store.is_registered(user_id) and store.get_preferences(user_id).get("ai_mode") == "rule") or not assistant.enabled
    if rule_mode:
        # Rule-based reply (chosen in Settings, or no LLM configured): same evidence fields, no LLM call.
        response["sources"] = [h["title"] for h in kb_hits if h["score"] > 0][:3]
        response["llm"] = {"used": False, "model": None, "mode": "rule"}
    return response, kb_hits, rule_mode


def sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, default=list)}\n\n"


@app.post("/api/chat/stream")
def chat_stream(req: ChatRequest, token_uid: str = Depends(require_user)):
    """Server-sent events: 'meta' (products, constraints, sources) first, then 'delta' text chunks while
    the LLM writes, an optional 'off_topic', and 'done' with the final cleaned reply."""
    user_id, session_id, message = chat_inputs(req, token_uid)
    response, kb_hits, rule_mode = run_pipeline(user_id, session_id, message, about_item_id=req.about_item_id, count=req.count)
    ids = turn_ids(req)

    def events():
        if response.get("needs_web"):
            yield sse("status", {"text": "Not in the catalog. Searching the web…"})
            web = web_response(user_id, session_id, message, response)
            record_turn(user_id, session_id, message, web, **ids)
            yield sse("meta", {k: v for k, v in web.items() if k != "reply"})
            yield sse("done", {"reply": web["reply"], "llm": web["llm"], "items": [], "suggested_replies": web["suggested_replies"]})
            return
        if rule_mode:
            record_turn(user_id, session_id, message, response, **ids)
            yield sse("meta", {k: v for k, v in response.items() if k != "reply"})
            yield sse("done", {"reply": response["reply"], "llm": response["llm"]})
            return
        # Send products and evidence right away; the reply text follows as the LLM writes it.
        meta = {k: v for k, v in response.items() if k != "reply"}
        meta["sources"] = [h["title"] for h in kb_hits if h["score"] > 0][:3]
        meta["llm"] = {"used": True, "model": assistant.model, "streaming": True}
        yield sse("meta", meta)
        for step in assistant.stream(user_id, session_id, message, response, kb_hits):
            if step[0] == "delta":
                yield sse("delta", {"text": step[1]})
            elif step[0] == "off_topic":
                yield sse("off_topic", {"suggested_replies": OFF_TOPIC_SUGGESTIONS})
            else:
                record_turn(user_id, session_id, message, response, **ids)
                yield sse("done", {"reply": response["reply"], "llm": response["llm"], "items": response.get("items", []),
                                   "suggested_replies": response.get("suggested_replies", [])})

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


class ConstraintEditRequest(BaseModel):
    user_id: Optional[str] = "guest"
    session_id: str
    key: str
    value: Optional[str] = None

# Chip key -> how to clear it in the session state (engine/memory.py session_states).
CLEARABLE = {
    "domain_type": ("domain_type", None), "category": ("category_constraint", None),
    "is_educational": ("is_educational", False), "is_building": ("is_building", False),
    "max_budget": ("max_budget", None), "min_rating": ("min_rating", 0.0), "target_audience": ("target_audience", None),
}

@app.post("/api/chat/constraints")
def remove_constraint(req: ConstraintEditRequest, user_id: str = Depends(require_user)):
    """Removes one active constraint from a chat and re-runs its last search without it."""
    memory = memory_for(user_id)
    session = memory.get_session(req.session_id)
    if req.key == "exclusion" and req.value:
        session["exclusions"].discard(req.value.lower())
    elif req.key in CLEARABLE:
        field, empty = CLEARABLE[req.key]
        session[field] = empty
    else:
        raise HTTPException(status_code=400, detail="Unknown constraint.")
    last_query = session.get("last_query")
    if not last_query:
        return {"reply": "This conversation's context has expired, so there is nothing to refresh. Ask again and I'll start fresh.",
                "items": [], "expired": True}
    response, kb_hits, rule_mode = run_pipeline(user_id, req.session_id, last_query, refresh=True)
    if rule_mode:
        return response
    note = f"(The user removed the constraint '{req.key}{': ' + req.value if req.value else ''}'. Briefly confirm and present the updated results.)"
    return assistant.respond(user_id, req.session_id, f"{last_query} {note}", response, kb_hits)

@app.post("/api/feedback")
def submit_feedback(req: FeedbackRequest, user_id: str = Depends(require_user)):
    if req.item_id not in graph_engine.items_meta:
        raise HTTPException(status_code=404, detail="Item not found in catalog")
    memory = auth_store.get_or_create_memory(user_id)
    record = memory.add_feedback(req.item_id, req.feedback_type, reason=req.reason or "", note=req.note or "")
    if req.feedback_type in ("like", "save"):
        # Positive feedback is an interaction too: it feeds long-term memory (decay-weighted history).
        note_interaction(memory, req.item_id)
    
    # Enrich with item metadata for display and persistence
    item = graph_engine.get_item(req.item_id)
    persisted_record = {
        "item_id": req.item_id,
        "title": item.get("title", ""),
        "category": item.get("category", ""),
        "community_id": item.get("community_id", 0),
        "community_name": item.get("community_name", ""),
        "image_url": item.get("image_url", ""),
        "type": req.feedback_type,
        "reason": req.reason or "",
        "note": req.note or "",
        "timestamp": record.get("timestamp")
    }
    if store.is_registered(user_id):
        store.add_user_feedback(user_id, persisted_record)
        # If saved, also sync with persistent saved items
        if req.feedback_type == "save":
            store.toggle_saved_item(user_id, req.item_id)
        elif req.feedback_type == "unsave":
            saved = store.get_saved_items(user_id)
            if req.item_id in saved:
                store.toggle_saved_item(user_id, req.item_id)
        persist_memory(user_id)

    return {
        "success": True,
        "message": f"Feedback '{req.feedback_type}' recorded successfully.",
        "record": persisted_record,
        "memory_state": memory.to_dict(graph_engine.item_to_comm)
    }

@app.get("/api/user/feedback")
def get_user_feedback(user_id: str = Depends(require_user)):
    history = store.get_user_feedback(user_id)
    memory = auth_store.get_or_create_memory(user_id)
    return {
        "user_id": user_id,
        "total_feedback": len(history),
        "feedback_history": list(reversed(history)),
        "disliked_count": len(memory.disliked_items),
        "liked_count": len(memory.liked_items),
        "saved_count": len(memory.saved_items)
    }

def _load_json(name: str) -> dict:
    path = os.path.join(data_dir, name)
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _pct(new: float, old: float) -> str:
    return f"{(new - old) / old * 100:+.0f}%" if old else "n/a"


@app.get("/api/evaluate")
def get_evaluation_benchmarks():
    """Benchmark results re-run by tests/run_offline_benchmark.py (see its docstring for the protocol), next to the
    originally reported numbers, which that script could not reproduce."""
    sampled = _load_json("benchmark_results_reproduced.json")       # test item vs 99 sampled items
    full = _load_json("benchmark_results_reproduced_full.json")      # test item vs the whole catalog
    reported = _load_json("benchmark_results_verified.json")         # numbers from the original, unpublished script
    protocol = sampled.pop("_protocol", {})
    full.pop("_protocol", None)

    base, ours, no_decay = (sampled.get(k, {}) for k in ("CG-MAR (Base)", "GraphRAG-MAR (Proposed)", "GraphRAG-MAR w/o decay"))
    ablations = []
    if ours and base:
        ablations = [
            {"configuration": "GraphRAG-MAR (memory decay + MMR)", "hr_10": ours["HR@10"], "ndcg_10": ours["NDCG@10"],
             "comm_ild_10": ours["Comm_ILD@10"], "diversity_delta": None,
             "description": f"The app's ranker as configured: decay α = {protocol.get('memory_decay', 0.85)}, MMR λ = {protocol.get('mmr_lambda', 0.65)}."},
            {"configuration": "Without MMR (λ = 1.0)", "hr_10": base["HR@10"], "ndcg_10": base["NDCG@10"],
             "comm_ild_10": base["Comm_ILD@10"], "diversity_delta": _pct(base["Comm_ILD@10"], ours["Comm_ILD@10"]),
             "description": "Same ranker without diversity re-ranking (the CG-MAR base row). Similar accuracy, far less variety across communities."},
        ]
        if no_decay:
            ablations.append({"configuration": "Without memory decay (α = 1.0)", "hr_10": no_decay["HR@10"], "ndcg_10": no_decay["NDCG@10"],
                              "comm_ild_10": no_decay["Comm_ILD@10"], "diversity_delta": _pct(no_decay["Comm_ILD@10"], ours["Comm_ILD@10"]),
                              "description": "Every past interaction counts equally. No measurable change in accuracy on this data."})

    takeaways = []
    if ours and base:
        ci_o, ci_b = ours.get("HR@10_95CI", [0, 0]), base.get("HR@10_95CI", [0, 0])
        overlap = ci_o[0] <= ci_b[1] and ci_b[0] <= ci_o[1]
        takeaways = [
            f"MMR re-ranking raises community diversity (Comm-ILD@10) from {base['Comm_ILD@10']:.3f} to {ours['Comm_ILD@10']:.3f} "
            f"({_pct(ours['Comm_ILD@10'], base['Comm_ILD@10'])}).",
            f"Accuracy: HR@10 is {ours['HR@10']:.3f} with MMR and {base['HR@10']:.3f} without"
            + (" — the 95% intervals overlap, so there is no measurable accuracy difference." if overlap else "."),
            f"Ranking takes about {ours['Latency_ms']:.0f} ms per user on the benchmark machine.",
            "The originally reported numbers (HR@10 0.220 vs 0.200) could not be reproduced with this protocol.",
        ]

    stats = graph_engine.get_stats()
    return {
        "dataset": "Amazon Toys & Games (Amazon Reviews 2023): chronological leave-one-out",
        "catalog_items": stats['total_items'],
        "graph_edges": stats['graph_edges'],
        "communities": stats['unique_communities'],
        "modularity_q": stats['modularity_q'],
        "protocol": protocol,
        "benchmarks": sampled,
        "benchmarks_full_catalog": full,
        "benchmarks_reported": reported,
        "ablation_study": ablations,
        "key_takeaways": takeaways,
    }

@app.post("/api/user/interaction")
def record_interaction(req: InteractionRequest, user_id: str = Depends(require_user)):
    if req.item_id not in graph_engine.items_meta:
        raise HTTPException(status_code=404, detail="Item not found")
    memory = auth_store.get_or_create_memory(user_id)
    item_title = graph_engine.items_meta[req.item_id].get('title', '')
    note_interaction(memory, req.item_id)
    persist_memory(user_id)
    return {
        "success": True,
        "history_count": len(memory.history),
        "recent": memory.history[-5:]
    }

# ----------------- REAL AUTHENTICATION & PROFILE ENDPOINTS -----------------

@app.post("/api/auth/register")
def register_user(req: RegisterRequest, request: Request, response: Response):
    if not req.name or not req.email or not req.password:
        raise HTTPException(status_code=400, detail="All fields are required.")
    check_login_rate(request, req.email)
    if len(req.password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters.")
    if config.SUPABASE_ENABLED:
        if store.has_local_password(req.email):
            raise HTTPException(status_code=400, detail="An account with this email already exists. Try signing in.")
        try:
            res = supabase_auth.sign_up(req.email.strip(), req.password, req.name.strip())
        except supabase_auth.SupabaseAuthError as e:
            raise HTTPException(status_code=e.status, detail=str(e))
        if not res["access_token"]:
            return {
                "success": True,
                "needs_confirmation": True,
                "message": f"Account created. We sent a confirmation link to {req.email.strip()}. Confirm it, then sign in."
            }
        user = store.upsert_supabase_user(res["user"]["id"], req.email, req.name)
        return session_response(user, "Account created successfully.", response)
    try:
        user = store.register_user(req.name, req.email, req.password)
        return session_response(user, "Account created successfully.", response)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/auth/login-email")
def login_with_email(req: AuthLoginRequest, request: Request, response: Response):
    check_login_rate(request, req.email)
    uid = store.data["email_to_id"].get(req.email.strip().lower(), "")
    is_demo = store.account_type(uid) == "demo" if uid else False
    if is_demo and not config.DEMO_ACCOUNTS_ENABLED:
        raise HTTPException(status_code=403, detail="Demo profiles are disabled on this server. Sign in with your own account.")
    if config.SUPABASE_ENABLED and not is_demo:
        # With Supabase configured, Supabase is the only identity provider for real accounts.
        try:
            res = supabase_auth.sign_in(req.email.strip(), req.password)
        except supabase_auth.SupabaseAuthError as e:
            raise HTTPException(status_code=e.status, detail=str(e))
        sb_user = res["user"]
        user = store.upsert_supabase_user(sb_user["id"], sb_user.get("email") or req.email,
                                          supabase_auth.display_name(sb_user, req.email))
        limiter.clear(f"auth-email:{req.email.strip().lower()}")
        return session_response(user, "Login successful.", response)
    user = store.authenticate_user(req.email, req.password)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    limiter.clear(f"auth-email:{req.email.strip().lower()}")
    return session_response(user, "Login successful.", response)

@app.get("/api/auth/me")
def get_current_user(user_id: str = Depends(require_user)):
    user = store.get_user(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    user["preferences"] = store.get_preferences(user_id)
    return {
        "user": user,
        "account": {
            "type": store.account_type(user_id),
            "active_sessions": store.count_sessions(user_id),
            "llm_available": config.GROQ_ENABLED,
            "web_search_available": config.GROQ_ENABLED,  # web search runs on the same Groq key
            "supabase_admin_delete": bool(config.SUPABASE_SERVICE_ROLE_KEY),
        },
    }

@app.post("/api/auth/logout")
def logout(request: Request, response: Response):
    token = session_token(request)
    if token:
        store.delete_session(token)
    end_session_cookie(response)
    return {"success": True}

@app.post("/api/auth/forgot-password")
def forgot_password(req: ForgotPasswordRequest, request: Request):
    """Emails a reset link. The reply is the same whether or not the account exists, so it can't be used to probe emails."""
    email = req.email.strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(status_code=400, detail="Enter a valid email address.")
    check_login_rate(request, email)
    if not config.SUPABASE_ENABLED:
        raise HTTPException(status_code=501, detail="Password reset by email is not set up on this server.")
    try:
        supabase_auth.send_recovery_email(email, f"{config.APP_URL}/reset-password")
    except supabase_auth.SupabaseAuthError as e:
        if e.status in (429, 503):  # the user can act on these: wait, or check the connection
            raise HTTPException(status_code=e.status, detail=str(e))
        # anything else (unknown email, unconfirmed account) gets the same answer as success
    return {"success": True, "message": f"If an account exists for {email}, a reset link is on its way."}

@app.post("/api/auth/reset-password")
def reset_password(req: ResetPasswordRequest, request: Request, response: Response):
    """Sets a new password with the token from the reset link, then signs that account out everywhere."""
    if not limiter.hit(f"auth-ip:{client_ip(request)}", 20, 600):
        raise HTTPException(status_code=429, detail="Too many attempts. Please wait 10 minutes and try again.")
    if len(req.password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters.")
    if not config.SUPABASE_ENABLED:
        raise HTTPException(status_code=501, detail="Password reset by email is not set up on this server.")
    if not req.access_token.strip():
        raise HTTPException(status_code=400, detail="This reset link is incomplete. Request a new one.")
    try:
        sb_user = supabase_auth.set_password_with_recovery_token(req.access_token.strip(), req.password)
    except supabase_auth.SupabaseAuthError as e:
        if e.status in (401, 403):
            raise HTTPException(status_code=400, detail="This reset link has expired or was already used. Request a new one.")
        raise HTTPException(status_code=e.status, detail=str(e))
    if sb_user.get("id"):
        store.delete_user_sessions(f"sb_{sb_user['id']}")
    end_session_cookie(response)
    return {"success": True, "message": "Password updated. Sign in with your new password."}

@app.get("/api/auth/config")
def auth_config():
    """Public: tells the login page which sign-in options exist."""
    return {"supabase": config.SUPABASE_ENABLED, "demo_accounts": config.DEMO_ACCOUNTS_ENABLED,
            # Forgot-password emails go through Supabase; without it /api/auth/forgot-password answers 501.
            "password_reset": config.SUPABASE_ENABLED}

# ----------------- PREFERENCES & ONBOARDING ENDPOINTS -----------------

# Each interest on the Personalization page seeds memory with the most-reviewed toy whose title matches it,
# so picking an interest moves ranking toward that part of the catalog graph.
INTEREST_KEYWORDS = {
    "Building & Construction Sets": r"\blego\b|building (set|blocks?|kit)|construction|magna-?tiles|bricks?",
    "Puzzles & Family Board Games": r"puzzle|board game|card game|family game|jigsaw",
    "STEM & Learning Toys": r"\bstem\b|science|coding|robot|educational|learning",
    "Arts & Creative Crafts": r"\bart\b|arts|craft|paint|drawing|crayon|marker|clay|bead",
    "Pretend Play & Dolls": r"doll|pretend|play kitchen|dress[- ]up|action figure|plush",
    "Vehicles & Action Playsets": r"\bcar\b|cars\b|truck|vehicle|train|hot wheels|race track|remote control|\brc\b",
    "Outdoor & Active Play": r"outdoor|bubble|water gun|kite|trampoline|scooter|ball\b|sandbox|swing",
}

@lru_cache(maxsize=None)
def interest_seed_item(interest: str) -> Optional[dict]:
    pattern = INTEREST_KEYWORDS.get(interest)
    if not pattern:
        return None
    rx = re.compile(pattern, re.I)
    matches = [m for m in graph_engine.items_meta.values()
               if m.get("category") == "Toys & Games" and rx.search(m.get("title", ""))]
    return max(matches, key=lambda m: m.get("rating_number") or 0) if matches else None

@app.get("/api/user/preferences")
def get_user_preferences(user_id: str = Depends(require_user)):
    prefs = store.get_preferences(user_id)
    memory = auth_store.get_or_create_memory(user_id)
    return {
        "user_id": user_id,
        "preferences": prefs,
        "memory_affinity": (aff := memory.get_community_affinity(graph_engine.item_to_comm)),
        "community_labels": {str(c): graph_engine.get_community_name(c) for c in aff}
    }

@app.post("/api/user/preferences")
def save_user_preferences(req: PreferencesUpdateRequest, user_id: str = Depends(require_user)):
    try:
        clean = sanitize_preferences(req.preferences)
        updated_user = store.save_preferences(user_id, clean)
        updated_user["preferences"] = store.get_preferences(user_id)
        memory = auth_store.get_or_create_memory(user_id)

        # Chosen interests steer ranking for a new user through interest seeds. They are kept apart from
        # memory.history: picking an interest is not an interaction, so it must not show up in Insights,
        # "in your history" explanations or the seen-items penalty. Seeds follow the current list of interests.
        if "interests" in clean:
            seeds = []
            for interest in clean["interests"]:
                seed = interest_seed_item(interest)
                if seed:
                    seeds.append({"item_id": seed["parent_asin"], "interest": interest})
            memory.set_interest_seeds(seeds)
        persist_memory(user_id)

        return {
            "success": True,
            "message": "Preferences saved successfully.",
            "user": updated_user,
            "preferences": updated_user["preferences"],
            "memory_affinity": (aff := memory.get_community_affinity(graph_engine.item_to_comm)),
        "community_labels": {str(c): graph_engine.get_community_name(c) for c in aff}
        }
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))

# ----------------- SAVED ITEMS ENDPOINTS -----------------

@app.get("/api/user/saved-items")
def get_saved_items(user_id: str = Depends(require_user)):
    item_ids = store.get_saved_items(user_id)
    items = []
    for it in item_ids:
        if it in graph_engine.items_meta:
            items.append(graph_engine.get_item(it))
    return {
        "user_id": user_id,
        "total_saved": len(items),
        "items": items
    }

@app.post("/api/user/saved-items/toggle")
def toggle_save_item(req: SaveItemRequest, user_id: str = Depends(require_user)):
    result = store.toggle_saved_item(user_id, req.item_id)
    # Sync with memory
    memory = auth_store.get_or_create_memory(user_id)
    if result["is_saved"]:
        memory.add_feedback(req.item_id, "save")
    persist_memory(user_id)
    return result

# ----------------- CHAT SESSIONS & HISTORY ENDPOINTS -----------------

@app.get("/api/chat/sessions")
def get_chat_sessions(user_id: str = Depends(require_user)):
    sessions = store.get_chat_sessions(user_id)
    return {"user_id": user_id, "sessions": sessions}

@app.get("/api/chat/sessions/{session_id}")
def get_chat_session(session_id: str, user_id: str = Depends(require_user)):
    session = store.get_chat_session(user_id, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Chat session not found.")
    return session

@app.post("/api/chat/sessions")
def save_chat_session(req: SaveSessionRequest, user_id: str = Depends(require_user)):
    if req.merge:
        remove = [i for i in (clean_message_id(v) for v in req.remove_ids[:10]) if i]
        session = store.merge_chat_messages(user_id, req.session_id or f"sess_{int(time.time() * 1000)}", req.title,
                                            req.messages, remove_ids=remove)
        return {"success": True, "session": session}
    # No merge flag = an older browser build (a tab left open from before the update). Its list can be stale, so it
    # may add and update messages but never deletes the ones it doesn't know about.
    session = store.save_chat_session_legacy(user_id, req.session_id or f"sess_{int(time.time() * 1000)}",
                                             req.title, req.messages)
    return {"success": True, "session": session}

class UpdateSessionRequest(BaseModel):
    title: Optional[str] = None
    pinned: Optional[bool] = None

@app.patch("/api/chat/sessions/{session_id}")
def update_chat_session(session_id: str, req: UpdateSessionRequest, user_id: str = Depends(require_user)):
    title = req.title.strip()[:80] if req.title is not None else None
    if title == "":
        raise HTTPException(status_code=400, detail="A chat name can't be empty.")
    session = store.update_chat_session(user_id, session_id, title=title, pinned=req.pinned)
    if not session:
        raise HTTPException(status_code=404, detail="Chat session not found.")
    return {"success": True, "title": session["title"], "pinned": bool(session.get("pinned"))}

@app.delete("/api/chat/sessions/{session_id}")
def delete_chat_session(session_id: str, user_id: str = Depends(require_user)):
    success = store.delete_chat_session(user_id, session_id)
    return {"success": success}


# ----------------- SETTINGS: PROFILE, SECURITY, DATA CONTROLS -----------------

class ProfileUpdateRequest(BaseModel):
    name: Optional[str] = None
    role: Optional[str] = None
    bio: Optional[str] = None

class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str

class DeleteAccountRequest(BaseModel):
    confirm: str

@app.patch("/api/user/profile")
def update_profile(req: ProfileUpdateRequest, user_id: str = Depends(require_user)):
    fields = {}
    if req.name is not None:
        name = req.name.strip()
        if not 1 <= len(name) <= 60:
            raise HTTPException(status_code=400, detail="Name must be 1 to 60 characters.")
        fields["name"] = name
    if req.role is not None:
        fields["role"] = req.role.strip()[:40]
    if req.bio is not None:
        fields["bio"] = req.bio.strip()[:280]
    user = store.update_profile(user_id, fields)
    user["preferences"] = store.get_preferences(user_id)
    return {"success": True, "user": user}

@app.post("/api/auth/change-password")
def change_password(req: ChangePasswordRequest, user_id: str = Depends(require_user)):
    kind = store.account_type(user_id)
    if kind == "demo":
        raise HTTPException(status_code=403, detail="Demo profiles are shared, so their password can't be changed.")
    if len(req.new_password) < 8:
        raise HTTPException(status_code=400, detail="New password must be at least 8 characters.")
    if req.new_password == req.current_password:
        raise HTTPException(status_code=400, detail="New password must be different from the current one.")
    email = store.get_user(user_id)["email"]
    if kind == "supabase":
        try:
            supabase_auth.change_password(email, req.current_password, req.new_password)
        except supabase_auth.SupabaseAuthError as e:
            msg = "Current password is incorrect." if e.status == 401 else str(e)
            raise HTTPException(status_code=400 if e.status == 401 else e.status, detail=msg)
    else:
        if not store.authenticate_user(email, req.current_password):
            raise HTTPException(status_code=400, detail="Current password is incorrect.")
        store.set_local_password(user_id, req.new_password)
    return {"success": True, "message": "Password updated."}

@app.post("/api/auth/logout-all")
def logout_everywhere(response: Response, user_id: str = Depends(require_user)):
    end_session_cookie(response)
    return {"success": True, "signed_out": store.delete_user_sessions(user_id)}

@app.get("/api/user/export")
def export_my_data(user_id: str = Depends(require_user)):
    return store.export_user(user_id)

@app.delete("/api/chat/sessions")
def clear_chat_history(user_id: str = Depends(require_user)):
    return {"success": True, "deleted": store.clear_chat_sessions(user_id)}

@app.delete("/api/user/saved-items")
def clear_saved_items(user_id: str = Depends(require_user)):
    memory = auth_store.get_or_create_memory(user_id)
    memory.saved_items.clear()
    persist_memory(user_id)
    return {"success": True, "deleted": store.clear_saved_items(user_id)}

@app.post("/api/user/memory/reset")
def reset_memory(user_id: str = Depends(require_user)):
    """Forget learned history, likes, dislikes and feedback. Profile, settings, saved items and chats stay."""
    store.clear_feedback(user_id)
    auth_store.sessions[user_id] = UserMemory(user_id)
    return {"success": True}

@app.delete("/api/user/account")
def delete_account(req: DeleteAccountRequest, response: Response, user_id: str = Depends(require_user)):
    if req.confirm != "DELETE":
        raise HTTPException(status_code=400, detail='Type DELETE to confirm.')
    kind = store.account_type(user_id)
    if kind == "demo":
        raise HTTPException(status_code=403, detail="Demo profiles can't be deleted.")
    supabase_removed = False
    if kind == "supabase":
        try:
            supabase_removed = supabase_auth.admin_delete_user(user_id[len("sb_"):])
        except supabase_auth.SupabaseAuthError as e:
            raise HTTPException(status_code=502, detail=f"Could not delete the Supabase login: {e}")
    store.delete_user(user_id)
    auth_store.sessions.pop(user_id, None)
    end_session_cookie(response)
    return {"success": True, "supabase_login_removed": supabase_removed}


# ----------------- INSIGHTS (memory & taste profile) -----------------

@app.get("/api/user/insights")
def get_insights(user_id: str = Depends(require_user)):
    """What Recoza has learned about the user: weighted history, community affinity, feedback, queries."""
    memory = memory_for(user_id)
    prefs = store.get_preferences(user_id)
    alpha = memory.decay_factor
    n = len(memory.history)
    history = []
    # Same weighting as UserMemory.get_weighted_history: alpha^(later interactions), liked x1.5, disliked 0.
    for idx, entry in enumerate(memory.history):
        it = entry["item_id"]
        w = 0.0 if it in memory.disliked_items else alpha ** (n - 1 - idx) * (1.5 if it in memory.liked_items else 1.0)
        cid = graph_engine.item_to_comm.get(it, -1)
        history.append({
            "item_id": it, "title": entry.get("title") or graph_engine.items_meta.get(it, {}).get("title", it),
            "timestamp": entry.get("timestamp"), "weight": round(w, 4),
            "liked": it in memory.liked_items, "disliked": it in memory.disliked_items,
            "community_id": cid, "community": graph_engine.get_community_name(cid),
        })
    affinity = memory.get_community_affinity(graph_engine.item_to_comm, include_seeds=False)  # real activity only
    feedback = store.get_user_feedback(user_id)
    search_log = store.get_search_log(user_id)
    return {
        "alpha": alpha,
        "lambda": preference_weights(prefs).get("diversity_lambda", 0.65),
        "counts": {
            "interactions": n,
            "liked": len(memory.liked_items),
            "disliked": len(memory.disliked_items),
            "saved": len(store.get_saved_items(user_id)),
            "feedback": len(feedback),
            "queries": len(memory.conversational_queries),
        },
        "history": history[-30:][::-1],  # newest first
        "affinity": sorted(
            [{"community_id": int(c), "community": graph_engine.get_community_name(int(c)), "weight": w} for c, w in affinity.items()],
            key=lambda a: a["weight"], reverse=True),
        "feedback": feedback[-20:][::-1],
        "recent_queries": [q["query"] for q in memory.conversational_queries[-8:]][::-1],
        "activity": {
            "total": len(search_log),
            "by_mode": {m: sum(1 for e in search_log if e.get("mode") == m) for m in ("catalog", "web", "project", "chat", "none")},
            "recent": search_log[-15:][::-1],
        },
        "interests": prefs.get("interests", []),  # declared in Settings; steers ranking but is not activity
        "generated_at": time.time(),
    }


# ----------------- LINK VERIFICATION (web results) -----------------

class VerifyLinksRequest(BaseModel):
    links: List[Dict[str, str]]

@app.post("/api/web/verify")
def verify_links(req: VerifyLinksRequest, user_id: str = Depends(require_user)):
    """Fetches each web-result link (safely) and reports whether it loads and mentions the product."""
    if not limiter.hit(f"verify:{user_id}", 30, 60):
        raise HTTPException(status_code=429, detail="Too many link checks. Please wait a minute.")
    links = [l for l in req.links if isinstance(l, dict) and l.get("url")][:12]
    return {"results": link_check.check_links(links)}
