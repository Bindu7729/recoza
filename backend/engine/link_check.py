"""
Checks product links found by web search, so users can see whether a link is real before trusting it.

For each URL the server fetches the page (safely) and reports:
  status        'verified'  page loads and mentions the product
                'reachable' page loads, product name not found on it
                'blocked'   site refuses automated checks (common for big retailers); open it to verify
                'broken'    404 / DNS failure / timeout
                'unsafe'    not http(s), or points at a private/internal address (never fetched)
  site_type     'official' (brand's own domain), 'retailer', 'review', or 'other'

Safety: only http(s); every hostname (including each redirect target) must resolve to public IP addresses;
6 s timeout; at most 400 KB read; results cached for an hour.
"""
import html
import ipaddress
import re
import socket
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

RETAILERS = ("amazon.in", "amazon.com", "flipkart.com", "croma.com", "reliancedigital.in", "vijaysales.com", "tatacliq.com",
             "jiomart.com", "myntra.com", "bestbuy.com", "walmart.com", "samsung.com/in/shop")
REVIEW_SITES = ("91mobiles.com", "smartprix.com", "gadgets360.com", "gsmarena.com", "beebom.com", "cashify.in", "digit.in",
                "rtings.com", "theverge.com", "techradar.com", "gizmochina.com", "indianexpress.com", "ndtv.com")
TIMEOUT_S = 6
MAX_BYTES = 400_000
CACHE_TTL_S = 3600
_cache: dict = {}
TOKEN = re.compile(r"[a-z0-9]+")


def _host(url: str) -> str:
    try:
        return (urllib.parse.urlsplit(url).hostname or "").lower()
    except ValueError:
        return ""


def is_public_host(host: str) -> bool:
    """True only if every address the host resolves to is a public, routable IP."""
    if not host:
        return False
    try:
        infos = socket.getaddrinfo(host, None)
    except (socket.gaierror, UnicodeError):
        return False
    for info in infos:
        ip = ipaddress.ip_address(info[4][0].split("%")[0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast or ip.is_unspecified:
            return False
    return True


class _SafeRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not newurl.startswith(("http://", "https://")) or not is_public_host(_host(newurl)):
            raise urllib.error.URLError("redirect to a non-public address blocked")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_opener = urllib.request.build_opener(_SafeRedirects)


def site_type(url: str, brand: str = "") -> str:
    host = _host(url).removeprefix("www.")
    brand_key = re.sub(r"[^a-z0-9]", "", brand.lower())
    if brand_key and len(brand_key) >= 3 and brand_key in host.replace("-", "").replace(".", ""):
        return "official"
    full = host + urllib.parse.urlsplit(url).path.lower()
    if any(full == r or full.startswith(r) or host.endswith("." + r.split("/")[0]) or host == r.split("/")[0] for r in RETAILERS):
        return "retailer"
    if any(host == r or host.endswith("." + r) for r in REVIEW_SITES):
        return "review"
    return "other"


def _mentions(text: str, name: str) -> bool:
    want = {t for t in TOKEN.findall(name.lower()) if len(t) >= 2 and t not in {"gb", "the", "and", "with"}}
    if not want:
        return False
    have = set(TOKEN.findall(text))
    return len(want & have) / len(want) >= 0.6


def check_link(url: str, name: str = "", brand: str = "") -> dict:
    key = (url, name.lower())
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < CACHE_TTL_S:
        return hit[1]
    result = {"url": url, "host": _host(url).removeprefix("www."), "site_type": site_type(url, brand),
              "https": url.startswith("https://"), "status": "broken", "http_status": None, "title": "", "final_url": url}
    if not url.startswith(("http://", "https://")) or not is_public_host(_host(url)):
        result["status"] = "unsafe"
        return result
    req = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (compatible; RecozaLinkCheck/1.0; +product link verification)",
        "Accept": "text/html,application/xhtml+xml", "Accept-Language": "en-IN,en;q=0.8"})
    try:
        with _opener.open(req, timeout=TIMEOUT_S) as res:
            result["http_status"] = res.status
            result["final_url"] = res.geturl()
            body = res.read(MAX_BYTES).decode(res.headers.get_content_charset() or "utf-8", "replace")
        m = re.search(r"<title[^>]*>(.*?)</title>", body, re.I | re.S)
        result["title"] = html.unescape(re.sub(r"\s+", " ", m.group(1))).strip()[:160] if m else ""
        text = html.unescape(re.sub(r"<[^>]+>", " ", body)).lower()
        result["status"] = "verified" if _mentions(text, name) else "reachable"
    except urllib.error.HTTPError as e:
        result["http_status"] = e.code
        result["status"] = "blocked" if e.code in (401, 403, 405, 429, 503, 999) else "broken"
    except (urllib.error.URLError, TimeoutError, OSError, ValueError):
        result["status"] = "broken"
    _cache[key] = (time.time(), result)
    return result


def check_links(links: list) -> list:
    """links: [{"url", "name", "brand"}] -> results in the same order (checked in parallel)."""
    with ThreadPoolExecutor(max_workers=6) as pool:
        return list(pool.map(lambda l: check_link(str(l.get("url", "")), str(l.get("name", "")), str(l.get("brand", ""))), links))


if __name__ == "__main__":
    # Self-check without network: unsafe targets are never fetched, site types are classified.
    assert check_link("http://127.0.0.1/admin")["status"] == "unsafe"
    assert check_link("http://localhost:8000/api")["status"] == "unsafe"
    assert check_link("file:///etc/passwd")["status"] == "unsafe"
    assert not is_public_host("10.0.0.5") and not is_public_host("169.254.169.254")
    assert site_type("https://shop.iqoo.com/in/product/2063", "iQOO") == "official"
    assert site_type("https://www.amazon.in/dp/B0X", "iQOO") == "retailer"
    assert site_type("https://www.91mobiles.com/iqoo-neo-10", "iQOO") == "review"
    assert _mentions("buy the iqoo neo 10 8gb 256gb today", "iQOO Neo 10 8GB + 256GB")
    assert not _mentions("samsung galaxy s24", "iQOO Neo 10")
    print("link_check self-check passed")
