"""Parse Open Graph, Twitter Card, and schema.org Product JSON-LD from HTML."""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime
from html import unescape
from typing import Any
from urllib.parse import parse_qs, unquote, urljoin, urlparse

from bs4 import BeautifulSoup


def _meta_content(
    soup: BeautifulSoup, *, prop: str | None = None, name: str | None = None
) -> str | None:
    """Read meta tag content from Open Graph property and/or name attributes."""
    attrs_to_try: list[tuple[str, str]] = []
    if prop:
        attrs_to_try.append(("property", prop))
        attrs_to_try.append(("name", prop))
    if name:
        attrs_to_try.append(("name", name))
    seen: set[tuple[str, str]] = set()
    for attr, val in attrs_to_try:
        key = (attr, val)
        if key in seen:
            continue
        seen.add(key)
        tag = soup.find("meta", attrs={attr: val})
        if tag and tag.get("content"):
            return str(tag["content"]).strip()
    return None


def _flatten_json_ld(data: Any) -> list[dict[str, Any]]:
    if isinstance(data, list):
        nodes: list[dict[str, Any]] = []
        for item in data:
            nodes.extend(_flatten_json_ld(item))
        return nodes
    if isinstance(data, dict):
        graph = data.get("@graph")
        if isinstance(graph, list):
            return _flatten_json_ld(graph)
        return [data]
    return []


def _json_ld_nodes(soup: BeautifulSoup) -> list[dict[str, Any]]:
    nodes: list[dict[str, Any]] = []
    for script in soup.find_all("script", type="application/ld+json"):
        raw = script.string or script.get_text()
        if not raw or not raw.strip():
            continue
        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            continue
        nodes.extend(_flatten_json_ld(data))
    return nodes


def _is_schema_type(item: dict[str, Any], expected: str) -> bool:
    raw = item.get("@type")
    names: list[str]
    if isinstance(raw, str):
        names = [raw]
    elif isinstance(raw, list):
        names = [str(value) for value in raw]
    else:
        return False
    for name in names:
        tail = name.lower().rsplit("/", 1)[-1]
        if tail == expected:
            return True
    return False


def _first_json_ld_product(soup: BeautifulSoup) -> dict[str, Any] | None:
    for item in _json_ld_nodes(soup):
        if _is_schema_type(item, "product"):
            return item
    return None


def _json_ld_product_image(soup: BeautifulSoup, page_url: str) -> str | None:
    """First schema.org Product image, including the first item of an ItemList."""
    for item in _json_ld_nodes(soup):
        candidates: list[dict[str, Any]] = []
        if _is_schema_type(item, "product"):
            candidates.append(item)
        elif _is_schema_type(item, "itemlist"):
            elements = item.get("itemListElement") or []
            if isinstance(elements, dict):
                elements = [elements]
            if isinstance(elements, list):
                for element in elements:
                    if not isinstance(element, dict):
                        continue
                    node = element.get("item") if isinstance(element.get("item"), dict) else element
                    if isinstance(node, dict) and _is_schema_type(node, "product"):
                        candidates.append(node)
        for product in candidates:
            if not product.get("image"):
                continue
            resolved = _image_from_json_ld(product["image"], page_url)
            if resolved and not looks_like_brand_asset(resolved) and not _is_tiny_image(resolved):
                return resolved
    return None


def _price_from_product(product: dict[str, Any]) -> tuple[str | None, str | None]:
    offers = product.get("offers")
    if isinstance(offers, list):
        offers = offers[0] if offers else None
    if not isinstance(offers, dict):
        return None, None
    price = offers.get("price")
    currency = offers.get("priceCurrency")
    if price is not None:
        price_str = str(price).strip()
    else:
        price_str = None
    currency_str = str(currency).strip() if currency else None
    return price_str, currency_str


def _site_name_from_url(url: str) -> str | None:
    host = urlparse(url).hostname
    if not host:
        return None
    if host.startswith("www."):
        host = host[4:]
    return host


def _resolve_preview_url(page_url: str, raw: str | None) -> str | None:
    if not raw:
        return None
    cleaned = unescape(raw.strip())
    if not cleaned:
        return None
    if cleaned.startswith("//"):
        cleaned = "https:" + cleaned
    if cleaned.startswith(("http://", "https://")):
        return cleaned
    return urljoin(page_url, cleaned)


_BRAND_NAME_RE = re.compile(
    r"logo|favicon|sprite|badge|placeholder|spinner|spacer|pixel|glyph|icon",
    re.I,
)
_PROMO_OR_UI_RE = re.compile(
    r"banner|hero|promo|homepage|feature\d|sprite|placeholder|spinner|spacer|"
    r"pixel|catalog|icon|logo|favicon|badge|glyph",
    re.I,
)
_PRODUCT_CLASS_TOKENS = frozenset(
    {
        "itemresultimage",
        "s-image",
        "product-image",
        "productimage",
        "product_image",
        "gallery-image",
        "primary-image",
        "product-photo",
    }
)
_PRODUCT_PATH_RE = re.compile(
    r"/images/products/|/product-images/|/products/images/|"
    r"media-amazon\.com/images/i/|/is/image/",
    re.I,
)
_TINY_DIM_RE = re.compile(
    r"(?:^|[?&])(?:wid|width|hei|height|w|h)=(\d+)\b",
    re.I,
)
_PREVIEW_IMAGE_NAMES = frozenset(
    {
        "og:image",
        "og:image:secure_url",
        "og:image:url",
        "twitter:image",
        "twitter:image:src",
    }
)
_META_TAG_RE = re.compile(rb"<meta\b[^>]*>", re.I)
_META_ATTR_RE = re.compile(
    rb"""(property|name|content)\s*=\s*["']([^"']*)["']""",
    re.I,
)
_QUERY_TITLE_KEYS = (
    "q",
    "k",
    "query",
    "searchquery",
    "search",
    "keyword",
    "keywords",
    "term",
    "text",
)
_GENERIC_PATH_SEGMENTS = frozenset(
    {
        "search",
        "searchresult",
        "s",
        "b",
        "p",
        "dp",
        "index.html",
        "index.htm",
        "index.php",
    }
)
# Lowercase words that stay lowercase in the middle of a fallback title.
_TITLE_MINOR_WORDS = frozenset(
    {
        "a",
        "an",
        "and",
        "as",
        "at",
        "but",
        "by",
        "for",
        "from",
        "in",
        "nor",
        "of",
        "on",
        "or",
        "per",
        "the",
        "to",
        "vs",
        "via",
        "with",
    }
)
# Product acronyms that URL slugs store in lowercase (cnc, led) and should stay uppercase.
_TITLE_ACRONYMS = frozenset(
    {
        "ac",
        "ansi",
        "awg",
        "btu",
        "cfm",
        "cnc",
        "dc",
        "diy",
        "gfci",
        "gps",
        "hdd",
        "hdmi",
        "hp",
        "hvac",
        "iso",
        "lcd",
        "led",
        "nema",
        "oem",
        "osha",
        "pdf",
        "poe",
        "psi",
        "pvc",
        "ram",
        "sae",
        "sku",
        "ssd",
        "tv",
        "ul",
        "usb",
        "uv",
        "vga",
    }
)
# A model/SKU token contains a digit. Hyphens stay inside codes such as H-4995.
_MODEL_CODE_RE = re.compile(r"^(?=.*\d)[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*$")


def looks_like_brand_asset(url: str) -> bool:
    """True for logos, favicons, sprites, and other site chrome images."""
    path = unquote(urlparse(url).path).lower()
    if path.endswith(".svg"):
        return True
    name = path.rsplit("/", 1)[-1]
    return _BRAND_NAME_RE.search(name) is not None


def _is_tiny_image(url: str) -> bool:
    dims = [int(value) for value in _TINY_DIM_RE.findall(url)]
    return bool(dims) and max(dims) <= 64


def _is_promo_or_ui(url: str) -> bool:
    name = unquote(urlparse(url).path).rsplit("/", 1)[-1]
    # Uline's homepage tiles are ``HOME_...`` scene art, not the linked product.
    if name.lower().startswith("home_"):
        return True
    return _PROMO_OR_UI_RE.search(name) is not None


def declared_preview_image_is_product(body: bytes) -> bool:
    """True when the HTML prefix already declares a non-logo preview image."""
    for tag in _META_TAG_RE.findall(body):
        name: str | None = None
        content: str | None = None
        for match in _META_ATTR_RE.finditer(tag):
            attr = match.group(1).decode("utf-8", "ignore").lower()
            value = match.group(2).decode("utf-8", "ignore").strip()
            if attr in ("property", "name") and value.lower() in _PREVIEW_IMAGE_NAMES:
                name = value.lower()
            elif attr == "content" and value:
                content = value
        if name and content and not looks_like_brand_asset(content):
            return True
    return False


def _image_from_json_ld(value: Any, page_url: str) -> str | None:
    if isinstance(value, str):
        return _resolve_preview_url(page_url, value)
    if isinstance(value, list):
        for item in value:
            resolved = _image_from_json_ld(item, page_url)
            if resolved:
                return resolved
        return None
    if isinstance(value, dict):
        for key in ("contentUrl", "url", "@id"):
            if value.get(key):
                resolved = _resolve_preview_url(page_url, str(value[key]))
                if resolved:
                    return resolved
        if value.get("image"):
            return _image_from_json_ld(value["image"], page_url)
    return None


_PRICE_TEXT_RE = re.compile(r"^(?:(USD|EUR|GBP|CAD)|([$€£]))\s?([\d,]+(?:\.\d{2})?)$")
_CURRENCY_BY_SYMBOL = {"$": "USD", "€": "EUR", "£": "GBP"}


def _largest_dynamic_image(raw: str, page_url: str) -> str | None:
    """Amazon ``data-a-dynamic-image`` is a JSON map of URL to [width, height]."""
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return None
    if not isinstance(data, dict) or not data:
        return None
    best_url: str | None = None
    best_area = -1
    for url, dims in data.items():
        area = 0
        if isinstance(dims, (list, tuple)) and len(dims) >= 2:
            try:
                area = int(dims[0]) * int(dims[1])
            except (TypeError, ValueError):
                area = 0
        if area >= best_area and isinstance(url, str):
            best_area = area
            best_url = url
    return _resolve_preview_url(page_url, best_url)


def _class_tokens(img: Any) -> set[str]:
    classes = img.get("class") or []
    text = " ".join(str(part) for part in classes) if isinstance(classes, list) else str(classes)
    return set(text.lower().split())


def _img_sources(img: Any) -> list[str]:
    sources: list[str] = []
    for attr in ("src", "data-src", "data-original", "data-lazy-src", "data-zoom-image"):
        raw = img.get(attr)
        if raw and not str(raw).startswith("data:"):
            sources.append(str(raw))
    return sources


def _usable_product_url(url: str | None) -> str | None:
    if not url or url.startswith("data:"):
        return None
    if looks_like_brand_asset(url) or _is_tiny_image(url):
        return None
    return url


def _retail_product_image(soup: BeautifulSoup, page_url: str) -> str | None:
    """Product photo from page markup when Open Graph only has a logo, or none.

    Amazon puts the photo on ``#landingImage`` or ``img.s-image``. Uline uses
    ``img.itemResultImage``. Other retailers expose ``/images/products/`` or
    ``/is/image/`` files. Logos, sprites, promo banners, and tiny UI icons are
    skipped so a homepage favicon is not replaced by a holiday banner.
    """
    landing = soup.find("img", id="landingImage")
    if landing is not None:
        dynamic = landing.get("data-a-dynamic-image")
        if dynamic:
            usable = _usable_product_url(_largest_dynamic_image(str(dynamic), page_url))
            if usable:
                return usable
        for raw in _img_sources(landing):
            usable = _usable_product_url(_resolve_preview_url(page_url, raw))
            if usable:
                return usable

    class_hits: list[str] = []
    path_hits: list[str] = []
    for img in soup.find_all("img"):
        if img.get("id") == "landingImage":
            continue
        tokens = _class_tokens(img)
        image_id = str(img.get("id") or "").lower()
        product_class = bool(tokens & _PRODUCT_CLASS_TOKENS) or image_id in {
            "product-image",
            "productimage",
            "main-image",
        }
        for raw in _img_sources(img):
            resolved = _resolve_preview_url(page_url, raw)
            usable = _usable_product_url(resolved)
            if not usable or not resolved:
                continue
            if product_class:
                if "s-image" in tokens and (
                    "media-amazon.com/images/" not in resolved
                    and "ssl-images-amazon.com" not in resolved
                ):
                    continue
                class_hits.append(usable)
                break
            if _PRODUCT_PATH_RE.search(resolved) and not _is_promo_or_ui(resolved):
                path_hits.append(usable)
                break
    if class_hits:
        return class_hits[0]
    if path_hits:
        return path_hits[0]
    return None


def _retail_product_price(soup: BeautifulSoup) -> tuple[str | None, str | None]:
    """First on-screen price such as Amazon's ``span.a-offscreen``."""
    for span in soup.find_all("span", class_="a-offscreen"):
        text = span.get_text(strip=True)
        match = _PRICE_TEXT_RE.match(text)
        if not match:
            continue
        word, symbol, amount = match.group(1), match.group(2), match.group(3)
        currency = word or _CURRENCY_BY_SYMBOL.get(symbol or "")
        cleaned = amount.replace(",", "")
        if cleaned:
            return cleaned, currency
    return None, None


def _choose_preview_image(
    declared: list[str | None],
    structured: str | None,
    retail: str | None,
    page_url: str,
) -> tuple[str | None, str]:
    """Prefer a real product photo over a logo, favicon, or empty image.

    A non-logo Open Graph / Twitter image wins, because that is the image the
    page chose to represent itself. Logos fall through to JSON-LD and in-page
    product photos. If nothing else exists, the logo is kept (contained in the
    card) and a missing image becomes the site favicon so the link still gets
    a thumbnail.
    """
    non_brand: list[str] = []
    brand: list[str] = []
    for raw in declared:
        resolved = _resolve_preview_url(page_url, raw)
        if not resolved:
            continue
        if looks_like_brand_asset(resolved):
            brand.append(resolved)
        else:
            non_brand.append(resolved)
    if non_brand:
        return non_brand[0], "product"
    for candidate in (structured, retail):
        usable = _usable_product_url(candidate)
        if usable:
            return usable, "product"
    if brand:
        return brand[0], "logo"
    favicon = favicon_preview_url(page_url)
    if favicon:
        return favicon, "fallback"
    return None, "fallback"


def parse_link_preview_metadata(html: str, page_url: str) -> dict[str, Any]:
    """Extract preview fields from HTML head metadata and product markup."""
    soup = BeautifulSoup(html, "html.parser")

    title = _meta_content(soup, prop="og:title") or _meta_content(soup, name="twitter:title")
    if not title and soup.title and soup.title.string:
        title = soup.title.string.strip()

    site_name = (
        _meta_content(soup, prop="og:site_name")
        or _meta_content(soup, name="application-name")
        or _site_name_from_url(page_url)
    )

    declared = [
        _meta_content(soup, prop="og:image:secure_url"),
        _meta_content(soup, prop="og:image:url"),
        _meta_content(soup, prop="og:image"),
        _meta_content(soup, name="twitter:image"),
        _meta_content(soup, name="twitter:image:src"),
    ]

    description = (
        _meta_content(soup, prop="og:description")
        or _meta_content(soup, name="twitter:description")
        or _meta_content(soup, name="description")
    )

    price = _meta_content(soup, prop="product:price:amount") or _meta_content(
        soup, prop="og:price:amount"
    )
    currency = _meta_content(soup, prop="product:price:currency") or _meta_content(
        soup, prop="og:price:currency"
    )

    product = _first_json_ld_product(soup)
    if product:
        if not title and product.get("name"):
            title = str(product["name"]).strip()
        if not price or not currency:
            p, c = _price_from_product(product)
            price = price or p
            currency = currency or c

    image, image_kind = _choose_preview_image(
        declared,
        _json_ld_product_image(soup, page_url),
        _retail_product_image(soup, page_url),
        page_url,
    )
    if not price:
        retail_price, retail_currency = _retail_product_price(soup)
        price = retail_price
        currency = currency or retail_currency

    fetched_at = datetime.now(UTC).isoformat()

    return {
        "title": title or _site_name_from_url(page_url) or page_url,
        "site_name": site_name,
        "image": image,
        "image_kind": image_kind,
        "description": description,
        "price": price,
        "currency": currency,
        "fetched_at": fetched_at,
        "url": page_url,
    }


def favicon_preview_url(page_url: str) -> str | None:
    """Same-origin-proxyable site icon when the page has no product photo."""
    host = urlparse(page_url).hostname
    if not host:
        return None
    return f"https://www.google.com/s2/favicons?domain={host}&sz=128"


def _display_host(page_url: str) -> str | None:
    host = urlparse(page_url).hostname
    if not host:
        return None
    host = host.lower().strip(".")
    if host.startswith("www."):
        host = host[4:]
    return host or None


def _tidy_title(text: str) -> str:
    collapsed = re.sub(r"\s+", " ", text).strip()
    return collapsed[:140]


def _has_mixed_case(text: str) -> bool:
    letters = [char for char in text if char.isalpha()]
    return any(char.isupper() for char in letters) and any(char.islower() for char in letters)


def _keep_code_separator(left: str, right: str) -> bool:
    """Keep a hyphen or underscore inside a model code, not between words."""
    if left.lower() in _TITLE_ACRONYMS or right.lower() in _TITLE_ACRONYMS:
        return False
    if left.lower() in _TITLE_MINOR_WORDS or right.lower() in _TITLE_MINOR_WORDS:
        return False
    left_digit = any(char.isdigit() for char in left)
    right_digit = any(char.isdigit() for char in right)
    if left_digit and right_digit:
        return True
    if left_digit and _is_short_code_prefix(right):
        return True
    return bool(right_digit and _is_short_code_prefix(left))


def _is_short_code_prefix(part: str) -> bool:
    return part.isalpha() and len(part) <= 2


def _humanize_slug(slug: str) -> str:
    """Turn a path slug into words, leaving model codes such as H-4995 intact."""
    slug = slug.replace("+", " ")
    parts = re.split(r"[-_]", slug)
    separators = re.findall(r"[-_]", slug)
    words: list[str] = []
    index = 0
    while index < len(parts):
        part = parts[index]
        if not part:
            index += 1
            continue
        chunk = part
        while (
            index + 1 < len(parts)
            and parts[index + 1]
            and _keep_code_separator(parts[index], parts[index + 1])
        ):
            separator = separators[index] if index < len(separators) else "-"
            chunk = f"{chunk}{separator}{parts[index + 1]}"
            index += 1
        words.append(chunk)
        index += 1
    return " ".join(words)


def _format_model_code(word: str) -> str:
    def repl(match: re.Match[str]) -> str:
        part = match.group(0)
        if part.isdigit() or _has_mixed_case(part):
            return part
        if part.isalpha() and part.isupper():
            return part
        if any(char.isdigit() for char in part):
            return "".join(char.upper() if char.isalpha() else char for char in part)
        if part.isalpha() and len(part) <= 2:
            return part.upper()
        return part[:1].upper() + part[1:].lower()

    return re.sub(r"[A-Za-z0-9]+", repl, word)


def _format_title_word(word: str, *, is_edge: bool) -> str:
    if _MODEL_CODE_RE.fullmatch(word):
        return _format_model_code(word)
    if _has_mixed_case(word):
        return word
    lower = word.lower()
    if lower in _TITLE_ACRONYMS or (word.isalpha() and word.isupper() and 2 <= len(word) <= 3):
        return lower.upper()
    if not is_edge and lower in _TITLE_MINOR_WORDS:
        return lower
    if not lower:
        return word
    return lower[:1].upper() + lower[1:]


def _smart_title_case(text: str) -> str:
    words = text.split()
    if not words:
        return ""
    last = len(words) - 1
    return " ".join(
        _format_title_word(word, is_edge=index == 0 or index == last)
        for index, word in enumerate(words)
    )


def _present_title(text: str) -> str:
    """Readable title case for a search query or URL slug used as a card title."""
    return _tidy_title(_smart_title_case(_humanize_slug(text)))


def title_from_url(page_url: str) -> tuple[str, str | None]:
    """Human title from a search query or the last meaningful path segment."""
    parsed = urlparse(page_url)
    site = _display_host(page_url)
    params = parse_qs(parsed.query)
    for key in _QUERY_TITLE_KEYS:
        for name, values in params.items():
            if name.lower() != key or not values:
                continue
            text = _present_title(values[0])
            if text:
                return text, site
    segments = [unquote(part) for part in parsed.path.split("/") if part]
    while segments and segments[-1].lower() in _GENERIC_PATH_SEGMENTS:
        segments.pop()
    if segments:
        last = re.sub(r"\.(html?|php|aspx)$", "", segments[-1], flags=re.I)
        if last and not re.fullmatch(r"[a-f0-9]{8,}", last, flags=re.I):
            text = _present_title(last)
            if text:
                return text, site
    return site or page_url, site


def fallback_preview_payload(page_url: str) -> dict[str, Any]:
    """Clickable card for a page we could not read (bot wall, soft 404, timeout)."""
    title, site = title_from_url(page_url)
    return {
        "title": title,
        "site_name": site,
        "image": favicon_preview_url(page_url),
        "image_kind": "fallback",
        "description": None,
        "price": None,
        "currency": None,
        "fetched_at": datetime.now(UTC).isoformat(),
        "url": page_url,
    }


def preview_from_html(html: str, page_url: str, requested_url: str | None = None) -> dict[str, Any]:
    """Parse a fetched document, or describe the requested link when it is a wall."""
    # Local import: fetch imports the prefix helper from this module.
    from .link_preview_fetch import is_error_page_html

    source = requested_url or page_url
    if is_error_page_html(html):
        return fallback_preview_payload(source)
    return parse_link_preview_metadata(html, page_url)


def truncate_html_head(html: str, max_bytes: int = 1_048_576) -> str:
    """Cap HTML before metadata parsing.

    The body is kept. Product photos and prices on retailer pages are not in
    ``<head>``, and cutting at ``</head>`` drops them.
    """
    encoded = html.encode("utf-8", errors="ignore")
    if len(encoded) <= max_bytes:
        return html
    return encoded[:max_bytes].decode("utf-8", errors="ignore")
