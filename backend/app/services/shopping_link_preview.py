"""Optional Google Shopping fallback for product link previews.

Serper.dev's ``/shopping`` endpoint returns Merchant Center thumbnails for
retailers that block server-side HTML fetches (Home Depot, Global Industrial,
Grainger, Tractor Supply, Zoro, and similar catalogs).

The fallback is off unless ``SERPER_API_KEY`` is set. An empty or missing key
returns immediately: no cache lookup, no HTTP, no error.
"""

from __future__ import annotations

import asyncio
import hashlib
import ipaddress
import logging
import re
import time
from dataclasses import dataclass
from html import unescape
from typing import Any, Literal
from urllib.parse import parse_qs, unquote, urlparse

import httpx

from ..cache import cache
from ..config.settings import settings
from ..utils.ssrf import SSRFError, is_blocked_ip, validate_http_url_scheme

logger = logging.getLogger(__name__)

SHOPPING_ENDPOINT = "https://google.serper.dev/shopping"
SHOPPING_TIMEOUT_SECONDS = 4.5
SHOPPING_RESULT_LIMIT = 5
HIT_TTL_SECONDS = 86_400
MISS_TTL_SECONDS = 3_600
MAX_CONCURRENT_SHOPPING_LOOKUPS = 3
MAX_SHOPPING_LOOKUPS_PER_MINUTE = 8
SHOPPING_BUDGET_WINDOW_SECONDS = 60.0
_MAX_QUERY_CHARS = 180

LookupOutcome = Literal["hit", "miss", "deferred", "skip"]

# Hosts that are never product catalogs. Suffix match, so docs and language
# subdomains are included.
_BLOCKED_HOST_SUFFIXES = (
    "wikipedia.org",
    "wikimedia.org",
    "wiktionary.org",
    "github.com",
    "gitlab.com",
    "bitbucket.org",
    "githubusercontent.com",
    "stackoverflow.com",
    "stackexchange.com",
    "reddit.com",
    "youtube.com",
    "youtu.be",
    "twitter.com",
    "x.com",
    "facebook.com",
    "instagram.com",
    "linkedin.com",
    "tiktok.com",
    "medium.com",
    "substack.com",
    "nytimes.com",
    "washingtonpost.com",
    "bbc.com",
    "bbc.co.uk",
    "cnn.com",
    "reuters.com",
    "theguardian.com",
    "wsj.com",
    "apnews.com",
    "developer.mozilla.org",
    "readthedocs.io",
    "docs.python.org",
    "pypi.org",
    "npmjs.com",
    "google.com",
    "bing.com",
    "duckduckgo.com",
    "arxiv.org",
    "news.ycombinator.com",
)

_RETAILERS: dict[str, str] = {
    "homedepot.com": "Home Depot",
    "homedepot.ca": "Home Depot",
    "globalindustrial.com": "Global Industrial",
    "grainger.com": "Grainger",
    "tractorsupply.com": "Tractor Supply",
    "zoro.com": "Zoro",
    "amazon.com": "Amazon",
    "amazon.ca": "Amazon",
    "amazon.co.uk": "Amazon",
    "walmart.com": "Walmart",
    "lowes.com": "Lowe's",
    "target.com": "Target",
    "ebay.com": "eBay",
    "mcmaster.com": "McMaster-Carr",
    "uline.com": "ULINE",
    "acehardware.com": "Ace Hardware",
    "menards.com": "Menards",
    "northerntool.com": "Northern Tool",
    "fastenal.com": "Fastenal",
    "mscdirect.com": "MSC",
    "officedepot.com": "Office Depot",
    "staples.com": "Staples",
    "wayfair.com": "Wayfair",
    "bestbuy.com": "Best Buy",
    "costco.com": "Costco",
    "samsclub.com": "Sam's Club",
}

_MULTI_PART_SUFFIXES = ("co.uk", "com.au", "co.nz", "com.mx", "com.br")

_PRODUCT_PATH_RE = re.compile(
    r"/(?:p|product|products|dp|ip|item|items|sku|pd|gp/product)(?:/|$)",
    re.I,
)
_PRODUCT_QUERY_KEYS = frozenset(
    {
        "q",
        "k",
        "query",
        "searchquery",
        "search",
        "keyword",
        "keywords",
        "term",
        "text",
        "ntt",
    }
)
_SKU_QUERY_KEYS = frozenset({"sku", "pid", "productid", "product_id", "itemid", "internetnumber"})
_GENERIC_PATH_SEGMENTS = frozenset(
    {
        "search",
        "searchresult",
        "s",
        "b",
        "p",
        "dp",
        "ip",
        "i",
        "c",
        "product",
        "products",
        "item",
        "items",
        "sku",
        "pd",
        "gp",
        "index.html",
        "index.htm",
        "index.php",
    }
)
_INFO_SEGMENTS = frozenset(
    {
        "about",
        "about-us",
        "blog",
        "news",
        "help",
        "support",
        "careers",
        "cart",
        "login",
        "signin",
        "sign-in",
        "account",
        "myaccount",
        "stores",
        "store-locator",
        "locations",
        "contact",
        "privacy",
        "terms",
        "jobs",
        "faq",
        "customer-service",
    }
)
_STOPWORDS = frozenset(
    {
        "the",
        "and",
        "for",
        "with",
        "from",
        "www",
        "com",
        "a",
        "an",
        "of",
        "to",
        "in",
        "on",
        "by",
        "at",
        "new",
        "pack",
    }
)
_PRICE_RE = re.compile(
    r"(?:(?P<code>USD|EUR|GBP|CAD|AUD)\s*)?"
    r"(?P<symbol>CA\$|C\$|A\$|US\$|\$|€|£)?\s*"
    r"(?P<amount>\d{1,3}(?:,\d{3})+|\d+)(?:\.(?P<cents>\d{2}))?",
    re.I,
)
_SYMBOL_CURRENCY = {
    "$": "USD",
    "US$": "USD",
    "€": "EUR",
    "£": "GBP",
    "C$": "CAD",
    "CA$": "CAD",
    "A$": "AUD",
}


@dataclass(frozen=True)
class ShoppingPreview:
    """Product photo (and optional price/title) taken from a Shopping hit."""

    image_url: str
    title: str | None = None
    price: str | None = None
    currency: str | None = None


@dataclass(frozen=True)
class ShoppingFallback:
    """Payload to return, plus whether the link-preview cache should stay short."""

    payload: dict[str, Any]
    retry_soon: bool = False


class _LookupGuard:
    """Refuse extra Shopping calls instead of queueing them.

    A comparison can request a dozen previews at once. Three may be in flight,
    and eight may start per minute. The rest keep the site icon and are not
    negative-cached, so a later request can try again.
    """

    def __init__(self) -> None:
        self.in_flight = 0
        self.started_at: list[float] = []
        self._lock: asyncio.Lock | None = None

    def reset(self) -> None:
        self.in_flight = 0
        self.started_at.clear()
        self._lock = None

    def _async_lock(self) -> asyncio.Lock:
        if self._lock is None:
            self._lock = asyncio.Lock()
        return self._lock

    async def reserve(self) -> bool:
        async with self._async_lock():
            now = time.monotonic()
            window_start = now - SHOPPING_BUDGET_WINDOW_SECONDS
            self.started_at = [stamp for stamp in self.started_at if stamp >= window_start]
            if self.in_flight >= MAX_CONCURRENT_SHOPPING_LOOKUPS:
                return False
            if len(self.started_at) >= MAX_SHOPPING_LOOKUPS_PER_MINUTE:
                return False
            self.in_flight += 1
            self.started_at.append(now)
            return True

    async def release(self) -> None:
        async with self._async_lock():
            self.in_flight = max(0, self.in_flight - 1)


_guard = _LookupGuard()


def _serper_api_key() -> str | None:
    raw = settings.serper_api_key
    if raw is None:
        return None
    text = str(raw).strip()
    return text or None


def _host_is_blocked(host: str) -> bool:
    return any(host == suffix or host.endswith("." + suffix) for suffix in _BLOCKED_HOST_SUFFIXES)


def registrable_domain(host: str) -> str:
    """eTLD+1, enough to tell homedepot.com from a docs host."""
    cleaned = host.lower().strip(".")
    if cleaned.startswith("www."):
        cleaned = cleaned[4:]
    for suffix in _MULTI_PART_SUFFIXES:
        if cleaned == suffix:
            return cleaned
        tail = "." + suffix
        if cleaned.endswith(tail):
            label = cleaned[: -len(tail)].split(".")[-1]
            return f"{label}.{suffix}" if label else cleaned
    parts = cleaned.split(".")
    if len(parts) >= 2:
        return ".".join(parts[-2:])
    return cleaned


def _brand_for_domain(domain: str) -> str:
    known = _RETAILERS.get(domain)
    if known:
        return known
    label = domain.split(".")[0].replace("-", " ")
    return label


def _path_segments(parsed: Any) -> list[str]:
    return [unquote(part) for part in (parsed.path or "").split("/") if part]


def _sku_from_segment(segment: str) -> str | None:
    token = segment.strip()
    if not token or len(token) > 24:
        return None
    if re.fullmatch(r"\d{5,14}", token):
        return token
    if re.fullmatch(r"[A-Za-z]{1,3}\d{5,12}", token):
        return token
    if re.fullmatch(r"\d[A-Za-z]{1,3}\d{2,6}", token):
        return token
    if re.fullmatch(r"B0[A-Za-z0-9]{8}", token):
        return token.upper()
    return None


def _skus_from_url(url: str) -> list[str]:
    parsed = urlparse(url)
    found: list[str] = []
    seen: set[str] = set()

    def add(value: str | None) -> None:
        if not value:
            return
        key = value.lower()
        if key in seen:
            return
        seen.add(key)
        found.append(value)

    for segment in _path_segments(parsed):
        add(_sku_from_segment(segment))
    for key, values in parse_qs(parsed.query).items():
        if key.lower() not in _SKU_QUERY_KEYS:
            continue
        for value in values:
            add(_sku_from_segment(value.strip()))
    return found


def _has_product_query(parsed: Any) -> bool:
    for key, values in parse_qs(parsed.query).items():
        if key.lower() in _PRODUCT_QUERY_KEYS and any(value.strip() for value in values):
            return True
    return False


def _slug_phrase(parsed: Any) -> str:
    for segment in reversed(_path_segments(parsed)):
        if segment.lower() in _GENERIC_PATH_SEGMENTS:
            continue
        if _sku_from_segment(segment):
            continue
        cleaned = re.sub(r"\.(html?|php|aspx)$", "", segment, flags=re.I)
        cleaned = cleaned.replace("-", " ").replace("_", " ")
        cleaned = re.sub(r"\s+", " ", cleaned).strip()
        if len(cleaned) < 3:
            continue
        if re.fullmatch(r"[a-f0-9 ]+", cleaned, flags=re.I) and re.search(r"\d", cleaned):
            continue
        return cleaned[:140]
    return ""


def _query_phrase(parsed: Any) -> str:
    params = parse_qs(parsed.query)
    for key, values in params.items():
        if key.lower() not in _PRODUCT_QUERY_KEYS or not values:
            continue
        text = re.sub(r"\s+", " ", values[0]).strip()
        if text:
            return text[:140]
    return ""


def _display_host(page_url: str) -> str:
    host = (urlparse(page_url).hostname or "").lower().strip(".")
    if host.startswith("www."):
        host = host[4:]
    return host


def title_is_weak(title: str | None, page_url: str) -> bool:
    """True when the card title is the URL, the host, a bare SKU, or empty."""
    if title is None:
        return True
    text = re.sub(r"\s+", " ", title).strip()
    if len(text) < 3:
        return True
    lowered = text.lower()
    if lowered.startswith(("http://", "https://")) or text == page_url:
        return True
    host = _display_host(page_url)
    if host and lowered in {host, f"www.{host}"}:
        return True
    domain = registrable_domain(host) if host else ""
    brand = _brand_for_domain(domain) if domain else ""
    if brand and lowered == brand.lower():
        return True
    return bool(_sku_from_segment(text) and " " not in text)


def _strip_brand_suffix(phrase: str, brand: str) -> str:
    if not brand:
        return phrase
    pattern = re.compile(
        rf"\s*(?:\||-|–|—)\s*(?:the\s+)?{re.escape(brand)}\.?$",
        re.I,
    )
    return pattern.sub("", phrase).strip()


def _clean_phrase(text: str, brand: str) -> str:
    cleaned = unescape(text)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" -|")
    cleaned = _strip_brand_suffix(cleaned, brand)
    if len(cleaned) <= 120:
        return cleaned
    trimmed = cleaned[:120].rsplit(" ", 1)[0].strip()
    return trimmed or cleaned[:120].strip()


def _best_phrase(url: str, title: str | None, brand: str) -> str:
    parsed = urlparse(url)
    if title and not title_is_weak(title, url):
        return _clean_phrase(title, brand)
    from_query = _query_phrase(parsed)
    if from_query and not title_is_weak(from_query, url):
        return _clean_phrase(from_query, brand)
    slug = _slug_phrase(parsed)
    if slug and not title_is_weak(slug, url):
        return _clean_phrase(slug, brand)
    return ""


def _is_info_page(parsed: Any) -> bool:
    segments = [segment.lower() for segment in _path_segments(parsed)]
    if not segments:
        return not _has_product_query(parsed)
    return segments[0] in _INFO_SEGMENTS


def looks_like_retail_product_url(url: str) -> bool:
    """False for docs, news, social, homepages, and account pages.

    Known retailers match a product path, a SKU, a search query, or a
    multi-word slug. Other hosts need a product path, or a SKU plus a slug,
    so a Wikipedia or GitHub link never spends a Shopping credit.
    """
    parsed = urlparse((url or "").strip())
    if parsed.scheme not in ("http", "https"):
        return False
    host = (parsed.hostname or "").lower().strip(".")
    if not host or _host_is_blocked(host):
        return False
    if _is_info_page(parsed):
        return False
    domain = registrable_domain(host)
    known = domain in _RETAILERS
    if known and _has_product_query(parsed):
        return True
    if _PRODUCT_PATH_RE.search(parsed.path or ""):
        return True
    skus = _skus_from_url(url)
    slug = _slug_phrase(parsed)
    slug_words = len(slug.split()) if slug else 0
    if known and skus:
        return True
    if skus and slug_words >= 2:
        return True
    return bool(known and slug_words >= 2)


def build_shopping_query(url: str, title: str | None) -> str | None:
    """Retailer-focused Shopping query, or None when there is nothing to search."""
    parsed = urlparse((url or "").strip())
    host = (parsed.hostname or "").lower().strip(".")
    if not host:
        return None
    domain = registrable_domain(host)
    brand = _brand_for_domain(domain)
    phrase = _best_phrase(url, title, brand)
    sku = ""
    for candidate in _skus_from_url(url):
        if candidate.lower() not in phrase.lower():
            sku = candidate
            break
    if not phrase and not sku:
        return None
    return _assemble_query(phrase, sku, brand, domain)


def _assemble_query(phrase: str, sku: str, brand: str, domain: str) -> str:
    site = f"site:{domain}"
    parts: list[str] = []
    if phrase:
        parts.append(phrase)
    if sku:
        parts.append(sku)
    if brand and brand.lower() not in phrase.lower():
        parts.append(brand)
    parts.append(site)
    query = " ".join(part for part in parts if part)
    if len(query) <= _MAX_QUERY_CHARS:
        return query
    tail_parts = parts[1:] if phrase else parts
    tail = " ".join(tail_parts)
    if not phrase:
        return tail[:_MAX_QUERY_CHARS]
    budget = _MAX_QUERY_CHARS - len(tail) - 1
    if budget < 8:
        return tail[:_MAX_QUERY_CHARS]
    trimmed = phrase[:budget].rsplit(" ", 1)[0].strip() or phrase[:budget].strip()
    return f"{trimmed} {tail}".strip()


def shopping_image_is_proxyable(url: str) -> bool:
    """True when ``/api/link-preview/image`` can accept this https URL.

    Hostnames are checked again (including DNS) by the image proxy. Literal
    private IPs are rejected here so a bad Shopping thumbnail is not cached.
    """
    if not url or len(url) > 2048:
        return False
    if any(ord(char) < 32 or ord(char) == 127 for char in url):
        return False
    parsed = urlparse(url)
    if parsed.scheme != "https" or not parsed.hostname:
        return False
    if parsed.username or parsed.password:
        return False
    if parsed.port not in (None, 443):
        return False
    try:
        validate_http_url_scheme(url)
    except SSRFError:
        return False
    host = parsed.hostname.lower().strip(".")
    try:
        literal = ipaddress.ip_address(host)
    except ValueError:
        return True
    return not is_blocked_ip(str(literal))


def _normalize_image_url(raw: object) -> str | None:
    if not isinstance(raw, str):
        return None
    text = raw.strip()
    if text.startswith("//"):
        text = "https:" + text
    if not shopping_image_is_proxyable(text):
        return None
    return text


def parse_shopping_price(raw: object) -> tuple[str | None, str | None]:
    """Split a Shopping price like ``$1,299.00`` into ``(1299.00, USD)``."""
    if raw is None or isinstance(raw, bool):
        return None, None
    if isinstance(raw, int | float):
        text = str(raw)
    elif isinstance(raw, str):
        text = raw.strip()
    else:
        return None, None
    if not text:
        return None, None
    match = _PRICE_RE.search(text)
    if not match:
        return None, None
    amount = match.group("amount").replace(",", "")
    cents = match.group("cents")
    price = f"{amount}.{cents}" if cents else amount
    code = (match.group("code") or "").upper()
    symbol = match.group("symbol") or ""
    if code in {"USD", "EUR", "GBP", "CAD", "AUD"}:
        return price, code
    if symbol:
        return price, _SYMBOL_CURRENCY.get(symbol.upper(), _SYMBOL_CURRENCY.get(symbol))
    return price, None


def _tokens(text: str, brand: str) -> set[str]:
    brand_tokens = set(re.findall(r"[a-z0-9]+", brand.lower()))
    kept: set[str] = set()
    for word in re.findall(r"[a-z0-9]+", text.lower()):
        if word in _STOPWORDS or word in brand_tokens:
            continue
        if len(word) >= 3 or (len(word) >= 2 and any(char.isdigit() for char in word)):
            kept.add(word)
    return kept


def _result_image(item: dict[str, Any]) -> str | None:
    for key in ("imageUrl", "image_url", "thumbnail", "image"):
        normalized = _normalize_image_url(item.get(key))
        if normalized:
            return normalized
    return None


def _source_matches(source: str, domain: str, brand: str) -> bool:
    compact = re.sub(r"[^a-z0-9]", "", source.lower())
    if not compact:
        return False
    brand_compact = re.sub(r"[^a-z0-9]", "", brand.lower())
    if brand_compact and brand_compact in compact:
        return True
    label = re.sub(r"[^a-z0-9]", "", domain.split(".")[0])
    return bool(label) and len(label) >= 4 and label in compact


def _link_matches(link: str, domain: str) -> bool:
    host = urlparse(link).hostname or ""
    if not host:
        return False
    return registrable_domain(host) == domain


def _clean_result_title(raw: object) -> str | None:
    if not isinstance(raw, str):
        return None
    text = re.sub(r"\s+", " ", unescape(raw)).strip()
    if not text:
        return None
    return text[:140]


def select_shopping_result(
    items: list[dict[str, Any]],
    url: str,
    title: str | None,
) -> ShoppingPreview | None:
    """Best Shopping row for this retailer and product, or None.

    The row must carry an https image the preview proxy can fetch, and its
    source or link must be the target retailer. Title overlap or a shared SKU
    keeps a different product from the same store from winning.
    """
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower().strip(".")
    if not host:
        return None
    domain = registrable_domain(host)
    brand = _brand_for_domain(domain)
    phrase = _best_phrase(url, title, brand)
    tokens = _tokens(phrase, brand)
    skus = [sku.lower() for sku in _skus_from_url(url)]

    best: ShoppingPreview | None = None
    best_score = -1
    best_position = 10**9

    for index, item in enumerate(items[:10]):
        if not isinstance(item, dict):
            continue
        image_url = _result_image(item)
        if not image_url:
            continue
        result_title = _clean_result_title(item.get("title")) or ""
        source = item.get("source") if isinstance(item.get("source"), str) else ""
        link = item.get("link") if isinstance(item.get("link"), str) else ""
        domain_ok = bool(link) and _link_matches(link, domain)
        source_ok = bool(source) and _source_matches(source, domain, brand)
        if not domain_ok and not source_ok:
            continue
        blob = f"{result_title} {link} {source}".lower()
        sku_ok = any(sku in blob for sku in skus)
        overlap = len(tokens & _tokens(result_title, brand))
        if (tokens or skus) and overlap == 0 and not sku_ok:
            continue
        score = (10 if domain_ok else 0) + (6 if source_ok else 0)
        score += 12 if sku_ok else 0
        score += overlap * 2
        position = index
        raw_position = item.get("position")
        if isinstance(raw_position, int):
            position = raw_position
        if score < best_score or (score == best_score and position >= best_position):
            continue
        price, currency = parse_shopping_price(item.get("price"))
        best = ShoppingPreview(
            image_url=image_url,
            title=result_title or None,
            price=price,
            currency=currency,
        )
        best_score = score
        best_position = position
    return best


def _cache_key(url: str) -> str:
    digest = hashlib.sha256(url.strip().lower().encode()).hexdigest()[:32]
    return f"shopping_preview:v1:{digest}"


def _preview_from_cache(value: dict[str, Any]) -> ShoppingPreview | None:
    image = value.get("image_url")
    if not isinstance(image, str) or not shopping_image_is_proxyable(image):
        return None
    title = value.get("title") if isinstance(value.get("title"), str) else None
    price = value.get("price") if isinstance(value.get("price"), str) else None
    currency = value.get("currency") if isinstance(value.get("currency"), str) else None
    return ShoppingPreview(image_url=image, title=title, price=price, currency=currency)


def _load_cached(url: str) -> tuple[ShoppingPreview | None, bool]:
    """Return ``(preview, found)``. ``found`` means do not call Serper."""
    value = cache.get(_cache_key(url))
    if not isinstance(value, dict) or "ok" not in value:
        return None, False
    if value.get("ok") is True:
        preview = _preview_from_cache(value)
        if preview is None:
            return None, False
        return preview, True
    return None, True


def _store_hit(url: str, preview: ShoppingPreview) -> None:
    cache.set(
        _cache_key(url),
        {
            "ok": True,
            "image_url": preview.image_url,
            "title": preview.title,
            "price": preview.price,
            "currency": preview.currency,
        },
        ttl_seconds=HIT_TTL_SECONDS,
    )


def _store_miss(url: str) -> None:
    cache.set(_cache_key(url), {"ok": False}, ttl_seconds=MISS_TTL_SECONDS)


def _shopping_items(payload: Any) -> list[dict[str, Any]]:
    if not isinstance(payload, dict):
        return []
    raw = payload.get("shopping")
    if not isinstance(raw, list):
        raw = payload.get("shoppingResults")
    if not isinstance(raw, list):
        return []
    return [item for item in raw if isinstance(item, dict)]


async def _fetch_shopping(query: str, api_key: str) -> list[dict[str, Any]]:
    # follow_redirects stays off so the API key is not sent to another host.
    async with httpx.AsyncClient(
        timeout=SHOPPING_TIMEOUT_SECONDS,
        follow_redirects=False,
    ) as client:
        response = await client.post(
            SHOPPING_ENDPOINT,
            headers={
                "X-API-KEY": api_key,
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            json={
                "q": query,
                "num": SHOPPING_RESULT_LIMIT,
                "gl": "us",
                "hl": "en",
            },
        )
        response.raise_for_status()
        return _shopping_items(response.json())


async def _lookup(url: str, *, title: str | None) -> tuple[ShoppingPreview | None, LookupOutcome]:
    api_key = _serper_api_key()
    if not api_key:
        return None, "skip"
    if not looks_like_retail_product_url(url):
        return None, "skip"
    cached, found = _load_cached(url)
    if found:
        return cached, "hit" if cached is not None else "miss"
    query = build_shopping_query(url, title)
    if not query:
        return None, "skip"
    if not await _guard.reserve():
        logger.debug("shopping link preview skipped: lookup budget")
        return None, "deferred"
    try:
        try:
            items = await _fetch_shopping(query, api_key)
        except (httpx.HTTPError, ValueError):
            logger.info("shopping link preview lookup failed")
            _store_miss(url)
            return None, "miss"
        preview = select_shopping_result(items, url, title)
        if preview is None:
            _store_miss(url)
            return None, "miss"
        _store_hit(url, preview)
        return preview, "hit"
    finally:
        await _guard.release()


async def lookup_shopping_preview(url: str, *, title: str | None = None) -> ShoppingPreview | None:
    """Shopping thumbnail for ``url``, or None when unset, skipped, or unmatched."""
    preview, _outcome = await _lookup(url, title=title)
    return preview


def _needs_product_photo(payload: dict[str, Any]) -> bool:
    if payload.get("error"):
        return False
    image = payload.get("image")
    return not (payload.get("image_kind") == "product" and isinstance(image, str) and image.strip())


def _payload_title(payload: dict[str, Any]) -> str | None:
    title = payload.get("title")
    if isinstance(title, str) and title.strip():
        return title
    return None


async def maybe_apply_shopping_fallback(
    page_url: str,
    payload: dict[str, Any],
) -> ShoppingFallback:
    """Fill a missing product photo from Google Shopping when configured.

    A direct scrape that already found a product photo is left alone. Logo-only
    and favicon fallbacks may gain an image, price, and (when the current title
    is just the host or a SKU) a product title. ``retry_soon`` is set when the
    concurrency budget skipped the lookup, so the caller keeps a short cache.
    """
    if not _needs_product_photo(payload):
        return ShoppingFallback(payload=payload, retry_soon=False)
    preview, outcome = await _lookup(page_url, title=_payload_title(payload))
    if outcome == "deferred":
        return ShoppingFallback(payload=payload, retry_soon=True)
    if preview is None:
        return ShoppingFallback(payload=payload, retry_soon=False)

    updated = dict(payload)
    updated["image"] = preview.image_url
    updated["image_kind"] = "product"
    if preview.price and not str(updated.get("price") or "").strip():
        updated["price"] = preview.price
        if preview.currency and not str(updated.get("currency") or "").strip():
            updated["currency"] = preview.currency
    current = updated.get("title")
    current_title = current if isinstance(current, str) else None
    if (
        preview.title
        and title_is_weak(current_title, page_url)
        and not title_is_weak(preview.title, page_url)
    ):
        updated["title"] = preview.title
    return ShoppingFallback(payload=updated, retry_soon=False)
