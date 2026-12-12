"""Cache Brave Web Search thumbnails and page text for link previews.

Retailers that block our HTML fetch still appear in Brave results with a real
title, description, and thumbnail. Those fields are stored per normalized URL
and reused when a direct preview has no product photo.

Thumbnails are served to the browser through the same-origin
``/api/link-preview/image`` proxy (``img-src 'self'``). ``imgs.search.brave.com``
does not need to be added to the frontend Content-Security-Policy. The image
proxy only requires a public https URL; there is no host allowlist that would
reject Brave's thumbnail CDN.
"""

from __future__ import annotations

import hashlib
import logging
import re
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from ..cache import cache
from .link_preview_metadata import _is_tiny_image, looks_like_brand_asset, title_from_url

logger = logging.getLogger(__name__)

BRAVE_PREVIEW_TTL_SECONDS = 86_400  # 24h, aligned with positive link-preview cache
# Image proxy query param cap. Longer URLs cannot be loaded by the card.
PREVIEW_IMAGE_URL_MAX_LENGTH = 2048
_TITLE_MAX = 300
_DESCRIPTION_MAX = 500
_TRACKING_KEYS = frozenset(
    {
        "gclid",
        "gclsrc",
        "dclid",
        "gbraid",
        "wbraid",
        "fbclid",
        "msclkid",
        "mc_cid",
        "mc_eid",
        "igshid",
        "igsh",
        "yclid",
        "twclid",
        "_ga",
        "_gl",
        "srsltid",
        "vero_conv",
        "vero_id",
        "mkt_tok",
    }
)
_WHITESPACE_RE = re.compile(r"\s+")


def normalize_preview_url(url: str) -> str | None:
    """Key form shared by Brave result URLs and URLs cited in model answers.

    Lowercases the scheme and host, drops the fragment, strips ``utm_*`` and
    other click-id query params, and removes a trailing slash (except that an
    empty path and ``/`` collapse to the same origin URL).
    """
    parsed = urlparse(url.strip())
    scheme = parsed.scheme.lower()
    if scheme not in ("http", "https") or not parsed.hostname:
        return None
    host = parsed.hostname.lower().rstrip(".")
    try:
        port = parsed.port
    except ValueError:
        return None
    if port and not ((scheme == "https" and port == 443) or (scheme == "http" and port == 80)):
        netloc = f"{host}:{port}"
    else:
        netloc = host

    path = parsed.path or ""
    if path != "/" and path.endswith("/"):
        path = path.rstrip("/")
    if path == "/":
        path = ""

    pairs = [
        (key, value)
        for key, value in parse_qsl(parsed.query, keep_blank_values=False)
        if not _is_tracking_param(key)
    ]
    pairs.sort()
    query = urlencode(pairs)
    return urlunparse((scheme, netloc, path, "", query, ""))


def thumbnail_url_from_brave_result(item: dict[str, Any]) -> str | None:
    """Prefer ``thumbnail.src``, then ``thumbnail.original``, when it is a real photo."""
    thumb = item.get("thumbnail")
    if not isinstance(thumb, dict):
        return None
    if thumb.get("logo") is True or _thumbnail_dimensions_are_tiny(thumb):
        return None
    original = _https_thumbnail(thumb.get("original"))
    # ``src`` is often a Brave CDN resize of ``original``. Skip both when the
    # origin asset is a favicon or logo.
    if original and _is_unusable_thumbnail(original):
        return None
    src = _https_thumbnail(thumb.get("src"))
    if src and not _is_unusable_thumbnail(src):
        return src
    if original and not _is_unusable_thumbnail(original):
        return original
    return None


def remember_brave_web_results(results: list[Any]) -> None:
    """Store title, description, and thumbnail for each Brave web result."""
    for item in results:
        if not isinstance(item, dict):
            continue
        raw_url = item.get("url")
        if not isinstance(raw_url, str):
            continue
        normalized = normalize_preview_url(raw_url)
        if not normalized:
            continue
        record = {
            "thumbnail_url": thumbnail_url_from_brave_result(item),
            "title": _clean_text(item.get("title"), _TITLE_MAX),
            "description": _clean_text(item.get("description"), _DESCRIPTION_MAX),
        }
        if not any(record.values()):
            continue
        cache.set(_cache_key(normalized), record, ttl_seconds=BRAVE_PREVIEW_TTL_SECONDS)


def get_brave_preview(url: str) -> dict[str, Any] | None:
    """Return cached Brave metadata for ``url``, if the normalized key hits."""
    normalized = normalize_preview_url(url)
    if not normalized:
        return None
    value = cache.get(_cache_key(normalized))
    if isinstance(value, dict):
        return value
    return None


def cached_payload_was_blocked_fetch(payload: dict[str, Any], page_url: str) -> bool:
    """True when a cached card is still the slug fallback from a failed fetch.

    A page we actually parsed keeps ``image_kind`` of ``logo`` or ``product``,
    or a title that is not the URL slug. Those cards keep their scraped text.
    """
    if payload.get("image_kind") != "fallback":
        return False
    title = payload.get("title")
    if not isinstance(title, str) or not title.strip():
        return True
    slug, _site = title_from_url(page_url)
    return title.strip() == slug


def apply_brave_preview(
    payload: dict[str, Any],
    page_url: str,
    *,
    fetch_blocked: bool,
) -> dict[str, Any]:
    """Fill a weak preview from cached Brave metadata.

    A direct product photo always wins. A logo, favicon, or missing image is
    replaced by a Brave thumbnail and marked ``product`` so the card uses photo
    framing. Brave's title and description replace the URL-slug fallback only
    when the direct fetch was blocked or returned an error page.
    """
    brave = get_brave_preview(page_url)
    if not brave:
        return payload

    updated = dict(payload)
    changed = False
    thumb = brave.get("thumbnail_url")
    if (
        not _has_direct_product_photo(updated)
        and isinstance(thumb, str)
        and not _is_unusable_thumbnail(thumb)
    ):
        updated["image"] = thumb
        updated["image_kind"] = "product"
        changed = True
        logger.debug("Link preview image from Brave thumbnail for %s", page_url)

    if fetch_blocked:
        title = brave.get("title")
        if isinstance(title, str) and title.strip():
            updated["title"] = title.strip()
            changed = True
        description = brave.get("description")
        if isinstance(description, str) and description.strip():
            updated["description"] = description.strip()
            changed = True

    if not changed:
        return payload
    return updated


def _cache_key(normalized_url: str) -> str:
    digest = hashlib.sha256(normalized_url.encode()).hexdigest()[:32]
    return f"brave_link_preview:v1:{digest}"


def _is_tracking_param(key: str) -> bool:
    lowered = key.lower()
    return lowered.startswith("utm_") or lowered in _TRACKING_KEYS


def _clean_text(value: Any, limit: int) -> str | None:
    if not isinstance(value, str):
        return None
    collapsed = _WHITESPACE_RE.sub(" ", value).strip()
    if not collapsed:
        return None
    return collapsed[:limit]


def _https_thumbnail(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    cleaned = value.strip()
    if not cleaned.startswith("https://") or len(cleaned) > PREVIEW_IMAGE_URL_MAX_LENGTH:
        return None
    parsed = urlparse(cleaned)
    if parsed.scheme != "https" or not parsed.hostname:
        return None
    return cleaned


def _thumbnail_dimensions_are_tiny(thumb: dict[str, Any]) -> bool:
    dims: list[int] = []
    for key in ("width", "height"):
        raw = thumb.get(key)
        if raw is None:
            continue
        try:
            dims.append(int(raw))
        except (TypeError, ValueError):
            continue
    return bool(dims) and max(dims) <= 64


def _is_unusable_thumbnail(url: str) -> bool:
    """True for favicons, logos, sprites, and tiny assets — not product photos."""
    if not url.startswith("https://"):
        return True
    return looks_like_brand_asset(url) or _is_tiny_image(url)


def _has_direct_product_photo(payload: dict[str, Any]) -> bool:
    image = payload.get("image")
    if not isinstance(image, str) or not image.strip():
        return False
    if payload.get("image_kind") in ("logo", "fallback"):
        return False
    return not _is_unusable_thumbnail(image)
