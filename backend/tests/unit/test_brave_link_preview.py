"""Brave Search metadata as a fallback for blocked link previews."""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import Request

from app.routers.api.link_preview import link_preview
from app.search.brave import BraveSearchProvider
from app.services.brave_link_preview import (
    apply_brave_preview,
    get_brave_preview,
    normalize_preview_url,
    remember_brave_web_results,
    thumbnail_candidates_from_brave_result,
    thumbnail_url_from_brave_result,
)
from app.services.link_preview_cache import get_cached_preview, set_cached_preview
from app.services.link_preview_fetch import LinkPreviewFetchError
from app.services.link_preview_metadata import fallback_preview_payload
from app.utils.ssrf import validate_outbound_url

pytestmark = pytest.mark.unit

BRAVE_THUMB = "https://imgs.search.brave.com/abc/rs:fit:200:200:1/g:ce/product.jpg"
ORIGIN_PHOTO = "https://cdn.retail.example/products/drill.jpg"
_seq = 0


def _page(path: str = "drill") -> str:
    global _seq
    _seq += 1
    return f"https://shop-{_seq}.example.com/p/{path}"


def _brave_item(
    url: str,
    *,
    title: str = "DEWALT 20V Drill",
    description: str = "Cordless drill with two batteries.",
    thumbnail: dict | None = None,
) -> dict:
    item = {"title": title, "url": url, "description": description}
    if thumbnail is not None:
        item["thumbnail"] = thumbnail
    return item


def _thumb(*, src: str = BRAVE_THUMB, original: str = ORIGIN_PHOTO, **extra: object) -> dict:
    data: dict = {"src": src, "original": original}
    data.update(extra)
    return data


class TestThumbnailExtraction:
    def test_prefers_original_over_the_resized_src(self) -> None:
        item = _brave_item(
            "https://www.homedepot.com/p/DEWALT-Drill/123",
            thumbnail=_thumb(),
        )
        assert thumbnail_candidates_from_brave_result(item) == [ORIGIN_PHOTO, BRAVE_THUMB]
        assert thumbnail_url_from_brave_result(item) == ORIGIN_PHOTO

    def test_src_is_last_resort_when_original_is_not_allowed(self) -> None:
        http_original = _brave_item(
            "https://example.com/http-original",
            thumbnail=_thumb(original="http://cdn.retail.example/drill.jpg"),
        )
        long_original = _brave_item(
            "https://example.com/long-original",
            thumbnail=_thumb(original="https://cdn.retail.example/" + ("a" * 2100)),
        )
        missing_original = _brave_item(
            "https://example.com/src-only",
            thumbnail={"src": BRAVE_THUMB},
        )
        assert thumbnail_candidates_from_brave_result(http_original) == [BRAVE_THUMB]
        assert thumbnail_url_from_brave_result(http_original) == BRAVE_THUMB
        assert thumbnail_candidates_from_brave_result(long_original) == [BRAVE_THUMB]
        assert thumbnail_url_from_brave_result(missing_original) == BRAVE_THUMB

    def test_uses_original_when_src_is_missing_or_not_https(self) -> None:
        missing_src = _brave_item("https://example.com/a", thumbnail={"original": ORIGIN_PHOTO})
        http_src = _brave_item(
            "https://example.com/b",
            thumbnail=_thumb(src="http://imgs.search.brave.com/insecure.jpg"),
        )
        assert thumbnail_url_from_brave_result(missing_src) == ORIGIN_PHOTO
        assert thumbnail_url_from_brave_result(http_src) == ORIGIN_PHOTO

    def test_skips_src_that_exceeds_the_image_proxy_limit(self) -> None:
        long_src = "https://imgs.search.brave.com/" + ("a" * 2100)
        item = _brave_item("https://example.com/c", thumbnail=_thumb(src=long_src))
        assert thumbnail_url_from_brave_result(item) == ORIGIN_PHOTO

    def test_skips_logo_favicon_and_tiny_thumbnails(self) -> None:
        logo_original = _brave_item(
            "https://example.com/logo",
            thumbnail=_thumb(original="https://cdn.example.com/logo.png"),
        )
        flagged = _brave_item(
            "https://example.com/flag",
            thumbnail=_thumb(logo=True),
        )
        tiny = _brave_item(
            "https://example.com/tiny",
            thumbnail=_thumb(width=32, height=32),
        )
        favicon_src = _brave_item(
            "https://example.com/fav",
            thumbnail={"src": "https://cdn.example.com/favicon.ico"},
        )
        assert thumbnail_url_from_brave_result(logo_original) is None
        assert thumbnail_url_from_brave_result(flagged) is None
        assert thumbnail_url_from_brave_result(tiny) is None
        assert thumbnail_url_from_brave_result(favicon_src) is None

    def test_remember_round_trip_matches_normalized_urls(self) -> None:
        cited = "https://WWW.HomeDepot.com/p/DEWALT-Drill/?utm_source=brave&utm_medium=search&gclid=abc#reviews"
        stored = "https://www.homedepot.com/p/DEWALT-Drill"
        assert normalize_preview_url(cited) == normalize_preview_url(stored)
        remember_brave_web_results(
            [
                _brave_item(
                    cited,
                    title="  DEWALT   20V Drill  ",
                    description="Cordless drill.",
                    thumbnail=_thumb(),
                )
            ]
        )
        found = get_brave_preview("https://www.homedepot.com/p/DEWALT-Drill/")
        assert found is not None
        assert found["thumbnail_url"] == ORIGIN_PHOTO
        assert found["thumbnail_fallback_url"] == BRAVE_THUMB
        assert found["title"] == "DEWALT 20V Drill"
        assert found["description"] == "Cordless drill."

    def test_query_order_does_not_change_the_key(self) -> None:
        left = normalize_preview_url("https://shop.example.com/item?sku=1&color=red&utm_campaign=x")
        right = normalize_preview_url("https://shop.example.com/item/?color=red&sku=1")
        assert left == right == "https://shop.example.com/item?color=red&sku=1"

    def test_default_port_is_dropped(self) -> None:
        assert normalize_preview_url("https://shop.example.com:443/item") == (
            "https://shop.example.com/item"
        )


class TestApplyBravePreview:
    def test_blocked_fetch_uses_brave_thumbnail_and_title(self) -> None:
        page = _page("blocked")
        remember_brave_web_results(
            [_brave_item(page, thumbnail=_thumb(), description="Real description from Brave.")]
        )
        payload = apply_brave_preview(
            fallback_preview_payload(page),
            page,
            fetch_blocked=True,
        )
        assert payload["image"] == ORIGIN_PHOTO
        assert payload["image_fallback"] == BRAVE_THUMB
        assert payload["image_kind"] == "product"
        assert payload["title"] == "DEWALT 20V Drill"
        assert payload["description"] == "Real description from Brave."

    def test_direct_product_photo_wins_over_brave(self) -> None:
        page = _page("photo")
        remember_brave_web_results([_brave_item(page, thumbnail=_thumb(), title="Brave Title")])
        scraped = {
            "title": "Scraped Drill",
            "site_name": "shop.example",
            "image": "https://images.example.com/scraped-drill.jpg",
            "image_kind": "product",
            "description": "From the page.",
            "url": page,
        }
        payload = apply_brave_preview(scraped, page, fetch_blocked=False)
        assert payload["image"] == "https://images.example.com/scraped-drill.jpg"
        assert payload["title"] == "Scraped Drill"
        assert payload["description"] == "From the page."
        assert payload["image_kind"] == "product"
        assert "image_fallback" not in payload

    def test_logo_only_page_upgrades_image_and_keeps_scraped_title(self) -> None:
        page = _page("logo")
        remember_brave_web_results([_brave_item(page, thumbnail=_thumb(), title="Brave Title")])
        scraped = {
            "title": "Steel Workbench",
            "site_name": "shop.example",
            "image": "https://cdn.example.com/logo.png",
            "image_kind": "logo",
            "description": "From the retailer.",
            "url": page,
        }
        payload = apply_brave_preview(scraped, page, fetch_blocked=False)
        assert payload["image"] == ORIGIN_PHOTO
        assert payload["image_fallback"] == BRAVE_THUMB
        assert payload["image_kind"] == "product"
        assert payload["title"] == "Steel Workbench"
        assert payload["description"] == "From the retailer."

    def test_src_only_thumbnail_has_no_image_fallback(self) -> None:
        page = _page("src-only")
        remember_brave_web_results([_brave_item(page, thumbnail={"src": BRAVE_THUMB})])
        payload = apply_brave_preview(fallback_preview_payload(page), page, fetch_blocked=True)
        assert payload["image"] == BRAVE_THUMB
        assert payload["image_kind"] == "product"
        assert "image_fallback" not in payload


def _request() -> Request:
    scope = {"type": "http", "headers": [], "method": "GET", "path": "/"}
    return Request(scope)


@pytest.mark.asyncio
async def test_route_uses_brave_metadata_when_the_retailer_blocks_the_fetch() -> None:
    page = _page("route-blocked")
    remember_brave_web_results(
        [
            _brave_item(
                page + "?utm_source=model",
                title="Global Industrial Caster",
                description="Swivel caster, 4 inch.",
                thumbnail=_thumb(),
            )
        ]
    )
    with (
        patch("app.routers.api.link_preview.check_rate_limit"),
        patch("app.routers.api.link_preview._validate_target_url", return_value=page),
        patch(
            "app.routers.api.link_preview.fetch_html_for_preview",
            side_effect=LinkPreviewFetchError("HTTP 403"),
        ),
    ):
        result = await link_preview(request=_request(), url=page, user=None)
    assert result["title"] == "Global Industrial Caster"
    assert result["description"] == "Swivel caster, 4 inch."
    assert result["image"] == ORIGIN_PHOTO
    assert result["image_fallback"] == BRAVE_THUMB
    assert result["image_kind"] == "product"


@pytest.mark.asyncio
async def test_route_keeps_scraped_product_photo() -> None:
    page = _page("route-photo")
    remember_brave_web_results([_brave_item(page, thumbnail=_thumb(), title="Brave Title")])
    html = """
    <html><head>
    <meta property="og:title" content="Scraped Drill" />
    <meta property="og:image" content="https://cdn.example.com/scraped-drill.jpg" />
    <meta property="og:description" content="On-page description" />
    </head></html>
    """
    with (
        patch("app.routers.api.link_preview.check_rate_limit"),
        patch("app.routers.api.link_preview._validate_target_url", return_value=page),
        patch(
            "app.routers.api.link_preview.fetch_html_for_preview",
            new=AsyncMock(return_value=(html, page)),
        ),
    ):
        result = await link_preview(request=_request(), url=page, user=None)
    assert result["title"] == "Scraped Drill"
    assert result["description"] == "On-page description"
    assert result["image"] == "https://cdn.example.com/scraped-drill.jpg"
    assert result["image_kind"] == "product"
    assert "image_fallback" not in result


@pytest.mark.asyncio
async def test_route_upgrades_logo_only_page_to_brave_thumbnail() -> None:
    page = _page("route-logo")
    remember_brave_web_results([_brave_item(page, thumbnail=_thumb(), title="Brave Title")])
    html = """
    <html><head>
    <meta property="og:title" content="Steel Workbench" />
    <meta property="og:description" content="Retailer copy" />
    <meta property="og:image" content="https://cdn.example.com/logo.png" />
    </head><body></body></html>
    """
    with (
        patch("app.routers.api.link_preview.check_rate_limit"),
        patch("app.routers.api.link_preview._validate_target_url", return_value=page),
        patch(
            "app.routers.api.link_preview.fetch_html_for_preview",
            new=AsyncMock(return_value=(html, page)),
        ),
    ):
        result = await link_preview(request=_request(), url=page, user=None)
    assert result["title"] == "Steel Workbench"
    assert result["description"] == "Retailer copy"
    assert result["image"] == ORIGIN_PHOTO
    assert result["image_fallback"] == BRAVE_THUMB
    assert result["image_kind"] == "product"


@pytest.mark.asyncio
async def test_route_error_page_prefers_brave_title_over_the_slug() -> None:
    page = "https://www.grainger.com/product/steel-workbench-casters"
    remember_brave_web_results(
        [
            _brave_item(
                page,
                title="Steel Workbench Casters - Grainger",
                description="Set of four casters.",
                thumbnail=_thumb(),
            )
        ]
    )
    html = "<html><head><title>Whoops, we couldn't find that.</title></head><body></body></html>"
    with (
        patch("app.routers.api.link_preview.check_rate_limit"),
        patch("app.routers.api.link_preview._validate_target_url", return_value=page),
        patch(
            "app.routers.api.link_preview.fetch_html_for_preview",
            new=AsyncMock(return_value=(html, page)),
        ),
    ):
        result = await link_preview(request=_request(), url=page, user=None)
    assert result["title"] == "Steel Workbench Casters - Grainger"
    assert result["description"] == "Set of four casters."
    assert result["image"] == ORIGIN_PHOTO
    assert result["image_fallback"] == BRAVE_THUMB
    assert result["image_kind"] == "product"
    assert result["title"] != "steel workbench casters"


@pytest.mark.asyncio
async def test_search_caches_thumbnail_metadata_from_the_brave_payload() -> None:
    page = _page("from-search")
    provider = BraveSearchProvider("test_api_key")
    mock_response = {
        "web": {
            "results": [
                _brave_item(page, thumbnail=_thumb(), description="Indexed by Brave."),
            ]
        }
    }
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock) as mock_get:
        mock_response_obj = MagicMock()
        mock_response_obj.status_code = 200
        mock_response_obj.json.return_value = mock_response
        mock_response_obj.raise_for_status = MagicMock()
        mock_get.return_value = mock_response_obj
        results = await provider.search("dewalt drill", max_results=5)

    assert results[0].url == page
    assert results[0].snippet == "Indexed by Brave."
    found = get_brave_preview(page)
    assert found is not None
    assert found["thumbnail_url"] == ORIGIN_PHOTO
    assert found["thumbnail_fallback_url"] == BRAVE_THUMB
    assert found["title"] == "DEWALT 20V Drill"


SHOPPING_THUMB = "https://encrypted-tbn0.gstatic.com/shopping?q=tbn:ANd9GcQpriority"
_RETAIL = "https://www.homedepot.com/p/DEWALT-Drill/312548910"


def _enable_serper(monkeypatch: pytest.MonkeyPatch) -> AsyncMock:
    from app.services import shopping_link_preview as shopping

    monkeypatch.setattr(shopping.settings, "serper_api_key", "test-serper-key")
    shopping._guard.reset()
    response = MagicMock()
    response.raise_for_status.return_value = None
    response.json.return_value = {
        "shopping": [
            {
                "title": "Serper Drill",
                "source": "The Home Depot",
                "link": _RETAIL,
                "imageUrl": SHOPPING_THUMB,
                "price": "$99.00",
            }
        ]
    }
    client = AsyncMock()
    client.post = AsyncMock(return_value=response)
    client.__aenter__ = AsyncMock(return_value=client)
    client.__aexit__ = AsyncMock(return_value=None)
    monkeypatch.setattr(shopping.httpx, "AsyncClient", MagicMock(return_value=client))
    return client


@pytest.mark.asyncio
async def test_brave_thumbnail_beats_serper_when_the_fetch_is_blocked(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    page = _RETAIL + "?ci=brave-before-serper"
    remember_brave_web_results([_brave_item(page, thumbnail=_thumb(), title="Brave Drill")])
    client = _enable_serper(monkeypatch)
    with (
        patch("app.routers.api.link_preview.check_rate_limit"),
        patch("app.routers.api.link_preview._validate_target_url", return_value=page),
        patch(
            "app.routers.api.link_preview.fetch_html_for_preview",
            side_effect=LinkPreviewFetchError("HTTP 403"),
        ),
    ):
        result = await link_preview(request=_request(), url=page, user=None)
    assert result["image"] == ORIGIN_PHOTO
    assert result["image_fallback"] == BRAVE_THUMB
    assert result["image_kind"] == "product"
    assert result["title"] == "Brave Drill"
    client.post.assert_not_called()


@pytest.mark.asyncio
async def test_serper_photo_is_used_when_brave_has_no_thumbnail(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    page = _RETAIL + "?ci=serper-after-brave"
    remember_brave_web_results(
        [_brave_item(page, title="Brave Drill", description="From Brave.", thumbnail=None)]
    )
    client = _enable_serper(monkeypatch)
    with (
        patch("app.routers.api.link_preview.check_rate_limit"),
        patch("app.routers.api.link_preview._validate_target_url", return_value=page),
        patch(
            "app.routers.api.link_preview.fetch_html_for_preview",
            side_effect=LinkPreviewFetchError("HTTP 403"),
        ),
    ):
        result = await link_preview(request=_request(), url=page, user=None)
    assert result["image"] == SHOPPING_THUMB
    assert result["image_kind"] == "product"
    assert result["title"] == "Brave Drill"
    assert result["description"] == "From Brave."
    assert client.post.await_count == 1


@pytest.mark.asyncio
async def test_scraped_product_photo_beats_brave_and_serper(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    page = _RETAIL + "?ci=scrape-wins"
    remember_brave_web_results([_brave_item(page, thumbnail=_thumb(), title="Brave Drill")])
    client = _enable_serper(monkeypatch)
    html = """
    <html><head>
    <meta property="og:title" content="Scraped Drill" />
    <meta property="og:image" content="https://cdn.example.com/scraped-drill.jpg" />
    <meta property="og:description" content="On-page description" />
    </head></html>
    """
    with (
        patch("app.routers.api.link_preview.check_rate_limit"),
        patch("app.routers.api.link_preview._validate_target_url", return_value=page),
        patch(
            "app.routers.api.link_preview.fetch_html_for_preview",
            new=AsyncMock(return_value=(html, page)),
        ),
    ):
        result = await link_preview(request=_request(), url=page, user=None)
    assert result["image"] == "https://cdn.example.com/scraped-drill.jpg"
    assert result["title"] == "Scraped Drill"
    assert result["image_kind"] == "product"
    assert "image_fallback" not in result
    client.post.assert_not_called()


def test_cached_brave_resize_upgrades_to_the_original_source() -> None:
    page = _page("cached-resize")
    remember_brave_web_results([_brave_item(page, thumbnail=_thumb(), title="Brave Drill")])
    cached = {
        "title": "DEWALT DXL3010",
        "site_name": "lowes.com",
        "image": BRAVE_THUMB,
        "image_kind": "product",
        "description": "12 ft fiberglass ladder.",
        "url": page,
    }
    payload = apply_brave_preview(cached, page, fetch_blocked=False)
    assert payload["image"] == ORIGIN_PHOTO
    assert payload["image_fallback"] == BRAVE_THUMB
    assert payload["title"] == "DEWALT DXL3010"
    assert payload["image_kind"] == "product"


@pytest.mark.asyncio
async def test_route_persists_the_upgraded_original_on_a_cache_hit() -> None:
    page = _page("cached-route")
    remember_brave_web_results([_brave_item(page, thumbnail=_thumb())])
    set_cached_preview(
        page,
        {
            "title": "Cached ladder",
            "site_name": "lowes.com",
            "image": BRAVE_THUMB,
            "image_kind": "product",
            "description": "Stored before the sharper source was cached.",
            "url": page,
        },
        success=True,
    )
    with (
        patch("app.routers.api.link_preview.check_rate_limit"),
        patch("app.routers.api.link_preview._validate_target_url", return_value=page),
    ):
        result = await link_preview(request=_request(), url=page, user=None)
    assert result["image"] == ORIGIN_PHOTO
    assert result["image_fallback"] == BRAVE_THUMB
    assert result["title"] == "Cached ladder"
    stored = get_cached_preview(page)
    assert stored is not None
    assert stored["image"] == ORIGIN_PHOTO
    assert stored["image_fallback"] == BRAVE_THUMB


def test_brave_thumbnail_host_passes_the_image_proxy_checks() -> None:
    """CSP img-src stays 'self' because the card loads this URL via the proxy."""
    url = "https://imgs.search.brave.com/abc/rs:fit:200:200:1/g:ce/aGVsbG8.jpg"
    with patch("app.utils.ssrf.resolve_hostname_ips", return_value=["151.101.1.1"]):
        assert validate_outbound_url(url) == url
