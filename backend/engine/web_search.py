"""
Web product search for requests the Recoza catalog does not cover (phones, TVs, any brand...).

Uses Groq's built-in `browser_search` tool on the gpt-oss models, so it needs no extra API key.
Results are kept separate from catalog recommendations: they are not graph-verified, not ranked by
GraphRAG-MAR and do not feed memory. Links are only kept if they appeared in the search results.
"""
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request

# Product types the catalog does not carry. Mentioning one (without a catalog domain) routes to the web.
OUT_OF_CATALOG = re.compile(
    r"\b(phones?|smartphones?|mobiles?|iphone|android|tv|tvs|television|smart ?tv|tablets?|ipad|smart ?watch(es)?|"
    r"watch(es)?|earbuds|refrigerators?|fridge|washing machine|air conditioner|ac|microwave|vacuum|cars?|bikes?|"
    r"scooters?|shoes|sneakers|clothes|shirts?|jeans|perfume|monitor|printer|router|console|ps5|xbox|"
    r"oneplus|samsung|redmi|xiaomi|vivo|oppo|iqoo|realme|motorola|pixel|nothing phone|poco)\b",
    re.I,
)
WANTS_WEB = re.compile(r"\b(search (the )?(web|internet|online)|on the (web|internet)|google it|latest|newest|launched|launch price|current price)\b", re.I)

# Words that say nothing about *what* product is wanted; ignored by the relevance check.
GENERIC = set("""recommend recommendation suggest show find give best good great top cheap cheaper budget price under below
above less more than for with without want need looking buy get some any one two three four five six item items product
products thing things please also like similar new latest model models version year years old kid kids child children
gift gifts someone who loves love lover rs inr usd dollar dollars rupees the and you me my our your can could would
which what about from into this that these those just only really very""".split())

TOKEN = re.compile(r"[a-z0-9]+")

# Clearly not shopping (creative writing, homework, code): answer without spending a web search.
OFF_TOPIC = re.compile(r"\b(write|compose|poem|poetry|story|essay|joke|lyrics|translate|homework|summari[sz]e|debug|python code|javascript)\b", re.I)


# Words that make a request about products even when it also says "write" or "story" ("a toy to learn to write").
SHOPPING = re.compile(r"\b(recommend|suggest|buy|gift|gifts|toys?|games?|kits?|sets?|books?|under|budget|cheap|best|price)\b", re.I)


def looks_off_topic(message: str) -> bool:
    return bool(OFF_TOPIC.search(message)) and not OUT_OF_CATALOG.search(message) and not SHOPPING.search(message)


def _host(url: str) -> str:
    try:
        return urllib.parse.urlsplit(url).hostname.removeprefix("www.").lower()
    except (AttributeError, ValueError):
        return ""


def significant_tokens(text: str) -> set:
    return {t for t in TOKEN.findall(text.lower()) if len(t) >= 3 and t not in GENERIC and not t.isdigit()}


def catalog_matches_request(message: str, items: list, constraints: dict) -> bool:
    """True when catalog results plausibly answer the request: a catalog domain/category was understood,
    or a meaningful word from the request appears (as a whole word) in a returned item."""
    if constraints.get("domain_type") or constraints.get("category"):
        return True
    want = significant_tokens(message)
    if not want:
        return bool(items)
    for it in items:
        text = " ".join(str(it.get(k, "")) for k in ("title", "store", "category", "cluster_name", "community_name"))
        if want & set(TOKEN.findall(text.lower())):
            return True
    return False


def needs_web(message: str, items: list, constraints: dict) -> bool:
    if WANTS_WEB.search(message):
        return True
    if OUT_OF_CATALOG.search(message) and not (constraints.get("domain_type") or constraints.get("category")):
        return True
    return not catalog_matches_request(message, items, constraints)


WEB_SYSTEM = """You are Recoza's web product researcher. Use the browser_search tool, then answer.
Return ONLY a JSON object, no markdown, in exactly this shape:
{"summary": "2-3 plain sentences answering the user", "products": [{"name": "", "brand": "", "price": "", "highlights": [""], "why": "", "url": ""}]}
Rules:
- If the request is not about finding, comparing or buying a product (e.g. a poem, homework, coding, chit-chat),
  do not search; return {"summary": "[OFF_TOPIC] <one polite sentence saying you help with products>", "products": []}.
- Up to 5 real products that match the request. If the user names one product, put it first, then close alternatives.
- Use only facts found in the pages you searched. If a price was not found, use "" for price. Write prices with currency, e.g. "₹31,999".
- Prices and availability for India unless the user says otherwise.
- "url" must be a page you actually found in the search results.
- highlights: at most 4 short spec facts. why: one line on why it fits the request.
- Never invent products, prices or specs."""

CITATION = re.compile(r"【[^】]*】")


def _extract_json(text: str):
    text = CITATION.sub("", text or "").strip()
    text = re.sub(r"^```(?:json)?|```$", "", text, flags=re.M).strip()
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end <= start:
        return None
    try:
        return json.loads(text[start:end + 1])
    except ValueError:
        return None


def _clean(value, limit=200) -> str:
    return CITATION.sub("", str(value or "")).strip()[:limit]


def search_products(api_key: str, model: str, message: str, history: list = None, timeout: int = 45) -> dict:
    """Returns {"summary", "products": [...], "sources": [{"title","url"}]}. Raises on network/API failure."""
    messages = [{"role": "system", "content": WEB_SYSTEM}, *(history or [])[-4:], {"role": "user", "content": message}]
    body = {"model": model, "messages": messages, "tools": [{"type": "browser_search"}], "tool_choice": "auto",
            "temperature": 0.2, "max_tokens": 1800}
    if "gpt-oss" in model:
        body["reasoning_effort"] = "low"
    req = urllib.request.Request(
        "https://api.groq.com/openai/v1/chat/completions", data=json.dumps(body).encode("utf-8"), method="POST",
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json", "User-Agent": "recoza-backend/1.0"},
    )
    try:
        res = urllib.request.urlopen(req, timeout=timeout)
    except urllib.error.HTTPError as e:
        if e.code != 429:
            raise
        # Web search is token-heavy, so the free tier rate-limits it quickly: wait once (capped), then retry.
        time.sleep(min(float(e.headers.get("retry-after") or 3), 12))
        res = urllib.request.urlopen(req, timeout=timeout)
    with res:
        msg = json.loads(res.read().decode("utf-8"))["choices"][0]["message"]

    sources, seen = [], set()
    for tool in msg.get("executed_tools") or []:
        sr = tool.get("search_results") or {}
        for r in (sr.get("results") if isinstance(sr, dict) else sr) or []:
            url = str(r.get("url", ""))
            if url.startswith(("http://", "https://")) and url not in seen:
                seen.add(url)
                sources.append({"title": _clean(r.get("title"), 140) or url, "url": url})

    searched_hosts = {_host(s["url"]) for s in sources}
    data = _extract_json(msg.get("content", "")) or {}
    products = []
    for p in (data.get("products") or [])[:5]:
        if not isinstance(p, dict) or not _clean(p.get("name")):
            continue
        url = str(p.get("url", ""))
        products.append({
            "name": _clean(p.get("name"), 120),
            "brand": _clean(p.get("brand"), 60),
            "price": _clean(p.get("price"), 40),
            "highlights": [_clean(h, 90) for h in (p.get("highlights") or [])[:4] if _clean(h)],
            "why": _clean(p.get("why"), 200),
            # Only links to sites that actually appeared in the search results (exact URLs often differ slightly).
            "url": url if url.startswith(("http://", "https://")) and (url in seen or _host(url) in searched_hosts) else "",
        })
    summary = _clean(data.get("summary"), 600) or (CITATION.sub("", msg.get("content", "")).strip()[:600] if not data else "")
    return {"summary": summary, "products": products, "sources": sources[:8]}


if __name__ == "__main__":
    # Self-check for routing (no network). Run from backend/: python -m engine.web_search
    toys = [{"title": "LEGO Classic Bricks", "category": "Toys & Games"}]
    assert needs_web("iqoo neo 10 mobile", [{"title": "Parasite (2019 Film)"}], {})
    assert needs_web("best 55 inch tv", toys, {})
    assert not needs_web("lego bricks for a 6 year old", toys, {})
    assert not needs_web("no LEGO please", [{"title": "Magnetic tiles"}], {"domain_type": "toys"})
    assert not needs_web("laptop for programming under 70000", [], {"domain_type": "laptops"})
    assert needs_web("search the web for lego deals", toys, {"domain_type": "toys"})
    assert looks_off_topic("Write me a poem about cricket") and not looks_off_topic("write a review of the iphone 16")
    assert _extract_json('```json\n{"summary": "x【1†L2】", "products": []}\n```') == {"summary": "x", "products": []}
    print("web_search self-check passed")
