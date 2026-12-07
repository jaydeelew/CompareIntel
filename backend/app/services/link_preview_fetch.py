"""SSRF-safe HTTP fetch for link previews."""

from __future__ import annotations

import logging
import re

import httpx

from ..utils.ssrf import (
    SSRFError,
    browser_user_agent,
    normalize_redirect_url,
    validate_outbound_url,
)

logger = logging.getLogger(__name__)

MAX_REDIRECTS = 5
FETCH_TIMEOUT_SECONDS = 10.0
MAX_HTML_BYTES = 524_288
MAX_IMAGE_BYTES = 2_097_152
_HEAD_CLOSE_RE = re.compile(rb"</head>", re.I)
_NAVIGATE_HEADERS = {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Upgrade-Insecure-Requests": "1",
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "none",
    "Sec-Fetch-User": "?1",
}
_CHALLENGE_TITLE_RE = re.compile(
    r"robot or human|just a moment|access denied|attention required|pardon our interruption",
    re.I,
)


def html_prefix_complete(body: bytes, max_bytes: int = MAX_HTML_BYTES) -> bool:
    """Whether the HTML prefix is enough to stop reading.

    Open Graph images usually sit in ``<head>``. Retailer product pages often
    put the photo and price in the body and omit ``og:image``, so stopping at
    ``</head>`` drops the only metadata the card can use. Keep reading until
    the size cap unless a preview image is already in the prefix.
    """
    if len(body) >= max_bytes:
        return True
    if len(body) < 4096 or not _HEAD_CLOSE_RE.search(body):
        return False
    lowered = body.lower()
    return b"og:image" in lowered or b"twitter:image" in lowered


def is_bot_challenge_html(html: str) -> bool:
    """True for interstitial pages that are not the linked document."""
    head = html[:12_000]
    title_match = re.search(r"<title[^>]*>(.*?)</title>", head, re.I | re.S)
    title = title_match.group(1) if title_match else ""
    if _CHALLENGE_TITLE_RE.search(title):
        return True
    lowered = head.lower()
    return (
        "px-captcha" in lowered
        or "cf-challenge" in lowered
        or "/cdn-cgi/challenge-platform" in lowered
    )


class LinkPreviewFetchError(Exception):
    """Non-SSRF fetch failure."""


async def _request(
    client: httpx.AsyncClient,
    method: str,
    url: str,
    *,
    max_bytes: int,
    stop_after_head: bool = False,
    navigate: bool = False,
) -> tuple[bytes, str, str | None]:
    """
    Perform one HTTP request with byte cap.

    Returns: (body_bytes, final_url, content_type)
    """
    validate_outbound_url(url)
    headers = {
        "User-Agent": browser_user_agent(),
        "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
    }
    if navigate:
        headers.update(_NAVIGATE_HEADERS)
    async with client.stream(method, url, headers=headers, follow_redirects=False) as response:
        if response.is_redirect:
            location = response.headers.get("location")
            if not location:
                raise LinkPreviewFetchError("Redirect without Location header")
            next_url = normalize_redirect_url(url, location)
            raise _RedirectFollowError(next_url)

        body = bytearray()
        async for chunk in response.aiter_bytes():
            body.extend(chunk)
            if stop_after_head and html_prefix_complete(body, max_bytes):
                break
            if len(body) > max_bytes:
                if stop_after_head:
                    break
                raise LinkPreviewFetchError("Response exceeds size limit")
        content_type = response.headers.get("content-type")
        if response.status_code >= 400:
            raise LinkPreviewFetchError(f"HTTP {response.status_code}")
        return bytes(body), str(response.url), content_type


class _RedirectFollowError(Exception):
    def __init__(self, url: str) -> None:
        self.url = url
        super().__init__(url)


async def fetch_html_for_preview(url: str) -> tuple[str, str]:
    """
    Fetch page HTML for metadata extraction.

    Returns: (html_text, final_url)
    """
    current = url.strip()
    async with httpx.AsyncClient(timeout=FETCH_TIMEOUT_SECONDS) as client:
        for _ in range(MAX_REDIRECTS + 1):
            try:
                body, final_url, _ctype = await _request(
                    client,
                    "GET",
                    current,
                    max_bytes=MAX_HTML_BYTES,
                    stop_after_head=True,
                    navigate=True,
                )
                charset = "utf-8"
                html = body.decode(charset, errors="replace")
                if is_bot_challenge_html(html):
                    raise LinkPreviewFetchError("Bot challenge page")
                return html, final_url
            except _RedirectFollowError as redirect:
                current = redirect.url
                validate_outbound_url(current)
                continue
            except SSRFError:
                raise
            except httpx.RequestError as exc:
                raise LinkPreviewFetchError(f"Network error: {exc}") from exc
    raise LinkPreviewFetchError("Too many redirects")


async def fetch_image_bytes(url: str) -> tuple[bytes, str | None]:
    """Fetch image bytes through the same SSRF protections."""
    current = url.strip()
    async with httpx.AsyncClient(timeout=FETCH_TIMEOUT_SECONDS) as client:
        for _ in range(MAX_REDIRECTS + 1):
            try:
                body, _final, content_type = await _request(
                    client, "GET", current, max_bytes=MAX_IMAGE_BYTES
                )
                if content_type and not content_type.lower().startswith("image/"):
                    # Some CDNs omit type; allow when empty
                    if content_type.split(";")[0].strip().lower() not in (
                        "",
                        "application/octet-stream",
                    ):
                        raise LinkPreviewFetchError("URL did not return an image")
                return body, content_type
            except _RedirectFollowError as redirect:
                current = redirect.url
                validate_outbound_url(current)
                continue
            except SSRFError:
                raise
            except httpx.RequestError as exc:
                raise LinkPreviewFetchError(f"Network error: {exc}") from exc
    raise LinkPreviewFetchError("Too many redirects")
