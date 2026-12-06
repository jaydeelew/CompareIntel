"""Unit tests for link preview metadata, SSRF, and caching."""

from __future__ import annotations

import pytest

pytestmark = pytest.mark.unit

from unittest.mock import patch

from app.services.link_preview_cache import (
    get_cached_preview,
    negative_preview_payload,
    set_cached_preview,
)
from app.services.link_preview_fetch import (
    fetch_html_for_preview,
    html_prefix_complete,
    is_bot_challenge_html,
)
from app.services.link_preview_metadata import parse_link_preview_metadata, truncate_html_head
from app.utils.ssrf import (
    SSRFError,
    assert_hostname_resolves_public,
    is_blocked_ip,
    validate_http_url_scheme,
)


class TestBlockedIps:
    def test_blocks_private_ipv4(self) -> None:
        assert is_blocked_ip("10.0.0.1")
        assert is_blocked_ip("192.168.0.1")
        assert is_blocked_ip("127.0.0.1")

    def test_blocks_link_local_and_metadata(self) -> None:
        assert is_blocked_ip("169.254.169.254")
        assert is_blocked_ip("fe80::1")

    def test_allows_public_ipv4(self) -> None:
        assert not is_blocked_ip("8.8.8.8")


class TestUrlValidation:
    def test_rejects_non_http_schemes(self) -> None:
        with pytest.raises(SSRFError):
            validate_http_url_scheme("file:///etc/passwd")

    def test_rejects_localhost_host(self) -> None:
        with pytest.raises(SSRFError):
            validate_http_url_scheme("http://localhost/test")

    def test_resolved_private_ip_blocked(self) -> None:
        with patch("app.utils.ssrf.resolve_hostname_ips", return_value=["127.0.0.1"]):
            with pytest.raises(SSRFError):
                assert_hostname_resolves_public("example.com")


PRODUCT_HTML = """
<html><head>
<title>Shop Item</title>
<meta property="og:title" content="Cool Gadget" />
<meta property="og:site_name" content="Example Shop" />
<meta property="og:image" content="https://cdn.example.com/gadget.jpg" />
<meta property="product:price:amount" content="29.99" />
<meta property="product:price:currency" content="USD" />
<script type="application/ld+json">
{"@context":"https://schema.org","@type":"Product","name":"Cool Gadget","image":"https://cdn.example.com/gadget.jpg","offers":{"@type":"Offer","price":"29.99","priceCurrency":"USD"}}
</script>
</head><body></body></html>
"""


class TestMetadataParsing:
    def test_parses_og_and_json_ld_product(self) -> None:
        data = parse_link_preview_metadata(PRODUCT_HTML, "https://shop.example.com/item")
        assert data["title"] == "Cool Gadget"
        assert data["site_name"] == "Example Shop"
        assert data["image"] == "https://cdn.example.com/gadget.jpg"
        assert data["price"] == "29.99"
        assert data["currency"] == "USD"
        assert data["fetched_at"]

    def test_parses_og_image_on_name_attribute(self) -> None:
        html = """
        <html><head>
        <meta name="og:image" content="/static/preview.png" />
        <meta name="og:title" content="MDN Example" />
        </head></html>
        """
        data = parse_link_preview_metadata(
            html, "https://developer.mozilla.org/en-US/docs/Web/HTML"
        )
        assert data["title"] == "MDN Example"
        assert data["image"] == "https://developer.mozilla.org/static/preview.png"

    def test_resolves_relative_json_ld_image_object(self) -> None:
        html = """
        <html><head>
        <script type="application/ld+json">
        {"@context":"https://schema.org","@type":"Product","name":"Trail Bottle",
         "image":{"@type":"ImageObject","contentUrl":"//cdn.shop.example/assets/bottle.webp"},
         "offers":{"@type":"Offer","price":"24.00","priceCurrency":"USD"}}
        </script>
        </head></html>
        """
        data = parse_link_preview_metadata(html, "https://shop.example.com/p/trail-bottle")
        assert data["image"] == "https://cdn.shop.example/assets/bottle.webp"
        assert data["price"] == "24.00"

    def test_parses_amazon_product_image_and_price_from_body(self) -> None:
        html = """
        <html><head><title>Amazon.com: White Tissue Paper, 1000 Sheets</title></head>
        <body>
          <img id="landingImage" data-a-dynamic-image='{"https://m.media-amazon.com/images/I/71abc._AC_SX425_.jpg":[425,425],"https://m.media-amazon.com/images/I/71abc._AC_SX679_.jpg":[679,679]}' />
          <span class="a-price"><span class="a-offscreen">$12.49</span></span>
        </body></html>
        """
        data = parse_link_preview_metadata(html, "https://www.amazon.com/dp/B0TEST")
        assert data["title"].startswith("Amazon.com: White Tissue Paper")
        assert data["image"] == "https://m.media-amazon.com/images/I/71abc._AC_SX679_.jpg"
        assert data["price"] == "12.49"
        assert data["currency"] == "USD"
        assert "error" not in data

    def test_parses_amazon_search_result_image(self) -> None:
        html = """
        <html><head><title>Amazon.com : tissue paper</title></head>
        <body>
          <img class="s-image" src="https://m.media-amazon.com/images/I/71search.jpg" />
          <span class="a-offscreen">$4.00</span>
        </body></html>
        """
        data = parse_link_preview_metadata(html, "https://www.amazon.com/s?k=tissue+paper")
        assert data["image"] == "https://m.media-amazon.com/images/I/71search.jpg"
        assert data["price"] == "4.00"

    def test_truncate_keeps_body_product_markup(self) -> None:
        html = "<html><head><title>Shop</title></head><body><img id='landingImage' /></body></html>"
        kept = truncate_html_head(html)
        assert "landingImage" in kept

    def test_prefers_og_image_secure_url_and_unescapes_ampersands(self) -> None:
        html = """
        <html><head>
        <meta property="og:image:secure_url" content="https://cdn.example.com/a.jpg?v=1&amp;w=2" />
        </head></html>
        """
        data = parse_link_preview_metadata(html, "https://example.com/product")
        assert data["image"] == "https://cdn.example.com/a.jpg?v=1&w=2"


class TestLinkPreviewCache:
    def test_round_trip_cache(self) -> None:
        url = "https://unique-cache-test.example/foo"
        payload = negative_preview_payload(url, "test")
        set_cached_preview(url, payload, success=False)
        cached = get_cached_preview(url)
        assert cached is not None
        assert cached.get("url") == url


@pytest.mark.asyncio
async def test_link_preview_route_uses_cache() -> None:
    from fastapi import Request

    from app.routers.api.link_preview import link_preview

    url = "https://cached-route.example/product"
    payload = {
        "title": "Cached",
        "site_name": "cached-route.example",
        "image": None,
        "description": None,
        "price": None,
        "currency": None,
        "fetched_at": "2026-01-01T00:00:00+00:00",
        "url": url,
    }
    set_cached_preview(url, payload, success=True)

    scope = {"type": "http", "headers": [], "method": "GET", "path": "/"}
    request = Request(scope)
    with (
        patch("app.routers.api.link_preview.check_rate_limit"),
        patch("app.routers.api.link_preview._validate_target_url", return_value=url),
    ):
        result = await link_preview(request=request, url=url, user=None)
    assert result["title"] == "Cached"


def test_html_prefix_waits_for_body_when_head_has_no_image() -> None:
    head_only = b"<html><head><title>Amazon</title></head>" + b"x" * 5000
    assert html_prefix_complete(head_only, max_bytes=50_000) is False
    with_og = head_only + b'<meta property="og:image" content="https://cdn.example/a.jpg" />'
    assert html_prefix_complete(with_og, max_bytes=50_000) is True
    assert html_prefix_complete(head_only, max_bytes=len(head_only)) is True


def test_bot_challenge_page_is_not_a_preview() -> None:
    assert is_bot_challenge_html("<html><head><title>Robot or human?</title></head></html>")
    assert not is_bot_challenge_html("<html><head><title>Tissue Paper</title></head></html>")


@pytest.mark.asyncio
async def test_fetch_html_for_preview_allows_httpx_client() -> None:
    """Regression: AsyncClient(cookies=False) broke all outbound fetches on httpx 0.28+."""
    html, final_url = await fetch_html_for_preview("https://example.com")
    assert "example" in final_url
    assert "<html" in html.lower() or "<title" in html.lower()
