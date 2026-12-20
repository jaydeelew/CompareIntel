"""Unit tests for the optional Serper Shopping link-preview fallback."""

from __future__ import annotations

import time
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest

from app.config.settings import Settings
from app.services import shopping_link_preview as shopping
from app.services.link_preview_fetch import LinkPreviewFetchError

pytestmark = pytest.mark.unit

HOME_DEPOT = "https://www.homedepot.com/p/DEWALT-20V-MAX-Cordless-Drill/312548910"
GRAINGER = "https://www.grainger.com/product/Steel-Casters/3AB99"
GLOBAL_SEARCH = "https://www.globalindustrial.com/searchResult?q=steel+workbench+casters"
THUMB = "https://encrypted-tbn0.gstatic.com/shopping?q=tbn:ANd9GcQdrill"
OTHER_THUMB = "https://encrypted-tbn1.gstatic.com/shopping?q=tbn:ANd9GcQother"
CDN_THUMB = "https://images.homedepot-static.com/productImages/drill.jpg"


@pytest.fixture(autouse=True)
def _reset_shopping_guard():
    shopping._guard.reset()
    yield
    shopping._guard.reset()


def _enable(monkeypatch: pytest.MonkeyPatch, key: str | None = "test-serper-key") -> None:
    monkeypatch.setattr(shopping.settings, "serper_api_key", key)


def _hd_item(**overrides: object) -> dict[str, object]:
    item: dict[str, object] = {
        "title": "DEWALT 20V MAX Cordless Drill",
        "source": "The Home Depot",
        "link": "https://www.homedepot.com/p/DEWALT-20V-MAX-Cordless-Drill/312548910",
        "price": "$129.00",
        "imageUrl": THUMB,
        "position": 1,
    }
    item.update(overrides)
    return item


def _response(items: list[dict[str, object]]) -> MagicMock:
    response = MagicMock()
    response.raise_for_status.return_value = None
    response.json.return_value = {"shopping": items}
    return response


def _patch_client(
    monkeypatch: pytest.MonkeyPatch,
    *,
    response: MagicMock | None = None,
    side_effect: Exception | None = None,
) -> tuple[MagicMock, AsyncMock]:
    client = AsyncMock()
    if side_effect is not None:
        client.post = AsyncMock(side_effect=side_effect)
    else:
        client.post = AsyncMock(return_value=response)
    client.__aenter__ = AsyncMock(return_value=client)
    client.__aexit__ = AsyncMock(return_value=None)
    factory = MagicMock(return_value=client)
    monkeypatch.setattr(shopping.httpx, "AsyncClient", factory)
    return factory, client


def _record_ttls(monkeypatch: pytest.MonkeyPatch) -> list[tuple[bool, int]]:
    recorded: list[tuple[bool, int]] = []
    original = shopping.cache.set

    def wrapped(key: str, value: object, ttl_seconds: int = 300) -> None:
        ok = bool(value.get("ok")) if isinstance(value, dict) else False
        recorded.append((ok, ttl_seconds))
        original(key, value, ttl_seconds)

    monkeypatch.setattr(shopping.cache, "set", wrapped)
    return recorded


class TestSerperSetting:
    def test_missing_key_defaults_to_none(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.delenv("SERPER_API_KEY", raising=False)
        monkeypatch.setenv("SECRET_KEY", "s" * 40)
        cfg = Settings(_env_file=None)
        assert cfg.serper_api_key is None

    def test_blank_key_is_none(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setenv("SERPER_API_KEY", "   ")
        monkeypatch.setenv("SECRET_KEY", "s" * 40)
        cfg = Settings(_env_file=None)
        assert cfg.serper_api_key is None

    def test_key_is_read(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setenv("SERPER_API_KEY", " serper-test ")
        monkeypatch.setenv("SECRET_KEY", "s" * 40)
        cfg = Settings(_env_file=None)
        assert cfg.serper_api_key == "serper-test"


class TestProductUrlHeuristics:
    @pytest.mark.parametrize(
        "url",
        [
            "https://en.wikipedia.org/wiki/Power_drill",
            "https://github.com/jaydeelew/CompareIntel",
            "https://www.nytimes.com/2024/01/01/business/home-depot.html",
            "https://developer.mozilla.org/en-US/docs/Web/HTML",
            "https://www.homedepot.com/",
            "https://www.homedepot.com/c/about",
            "https://www.grainger.com/account/orders",
        ],
    )
    def test_skips_docs_news_homepages_and_account_pages(self, url: str) -> None:
        assert shopping.looks_like_retail_product_url(url) is False

    @pytest.mark.parametrize(
        "url",
        [
            HOME_DEPOT,
            GRAINGER,
            GLOBAL_SEARCH,
            "https://www.zoro.com/i/G1234567/dewalt-20v-max-drill",
            "https://www.tractorsupply.com/tsc/product/steel-workbench-casters",
            "https://shop.example.com/products/blue-widget-kit",
        ],
    )
    def test_accepts_retail_product_and_search_urls(self, url: str) -> None:
        assert shopping.looks_like_retail_product_url(url) is True


class TestQueryConstruction:
    def test_query_uses_slug_sku_brand_and_site(self) -> None:
        query = shopping.build_shopping_query(HOME_DEPOT, None)
        assert query is not None
        assert "DEWALT 20V MAX Cordless Drill" in query
        assert "312548910" in query
        assert "Home Depot" in query
        assert "site:homedepot.com" in query

    def test_scraped_title_wins_and_brand_suffix_is_not_repeated(self) -> None:
        query = shopping.build_shopping_query(GRAINGER, "Steel Workbench Casters - Grainger")
        assert query is not None
        assert query.startswith("Steel Workbench Casters")
        assert "3AB99" in query
        assert "site:grainger.com" in query
        assert query.count("Grainger") == 1

    def test_search_query_includes_the_retailer(self) -> None:
        query = shopping.build_shopping_query(GLOBAL_SEARCH, "steel workbench casters")
        assert query == "steel workbench casters Global Industrial site:globalindustrial.com"

    def test_sku_only_path_still_searches(self) -> None:
        query = shopping.build_shopping_query("https://www.homedepot.com/p/312548910", None)
        assert query is not None
        assert query.startswith("312548910 ")
        assert "site:homedepot.com" in query

    def test_homepage_has_nothing_to_search(self) -> None:
        assert shopping.build_shopping_query("https://www.homedepot.com/", "Home Depot") is None


class TestShoppingMatch:
    def test_prefers_same_retailer_and_sku_over_another_store(self) -> None:
        items = [
            {
                "title": "DEWALT 20V MAX Cordless Drill Driver Kit",
                "source": "Walmart",
                "link": "https://www.walmart.com/ip/DEWALT-20V/999",
                "price": "$99.00",
                "imageUrl": OTHER_THUMB,
                "position": 1,
            },
            _hd_item(position=2),
        ]
        hit = shopping.select_shopping_result(items, HOME_DEPOT, "DEWALT 20V MAX Cordless Drill")
        assert hit is not None
        assert hit.image_url == THUMB
        assert hit.price == "129.00"
        assert hit.currency == "USD"
        assert hit.title == "DEWALT 20V MAX Cordless Drill"

    def test_source_match_accepts_a_google_shopping_link(self) -> None:
        items = [
            _hd_item(
                link="https://www.google.com/shopping/product/123",
                imageUrl=THUMB,
            )
        ]
        hit = shopping.select_shopping_result(items, HOME_DEPOT, "DEWALT 20V MAX Cordless Drill")
        assert hit is not None
        assert hit.image_url == THUMB

    def test_rejects_a_different_product_from_the_same_store(self) -> None:
        items = [
            _hd_item(
                title="Garden Hose 50 ft",
                link="https://www.homedepot.com/p/hose/111111111",
                price="$19.00",
            )
        ]
        assert (
            shopping.select_shopping_result(items, HOME_DEPOT, "DEWALT 20V MAX Cordless Drill")
            is None
        )

    def test_skips_http_images_and_keeps_an_https_thumbnail(self) -> None:
        items = [
            _hd_item(imageUrl="http://images.example.com/drill.jpg", position=1),
            _hd_item(imageUrl=CDN_THUMB, position=2, price="$1,299.00"),
        ]
        hit = shopping.select_shopping_result(items, HOME_DEPOT, "DEWALT 20V MAX Cordless Drill")
        assert hit is not None
        assert hit.image_url == CDN_THUMB
        assert hit.price == "1299.00"
        assert hit.currency == "USD"

    def test_sku_match_when_the_card_title_is_only_the_host(self) -> None:
        url = "https://www.homedepot.com/p/312548910"
        hit = shopping.select_shopping_result([_hd_item()], url, "homedepot.com")
        assert hit is not None
        assert hit.image_url == THUMB

    @pytest.mark.parametrize(
        ("raw", "expected"),
        [
            ("$1,299.00", ("1299.00", "USD")),
            ("€19.50", ("19.50", "EUR")),
            ("USD 12.99", ("12.99", "USD")),
            ("no price", (None, None)),
            (None, (None, None)),
        ],
    )
    def test_price_parsing(self, raw: object, expected: tuple[str | None, str | None]) -> None:
        assert shopping.parse_shopping_price(raw) == expected


class TestProxyableImages:
    def test_gstatic_and_retailer_cdn_pass_the_image_proxy_gate(self) -> None:
        from app.routers.api.link_preview import _validate_target_url

        assert shopping.shopping_image_is_proxyable(THUMB)
        assert shopping.shopping_image_is_proxyable(CDN_THUMB)
        with patch("app.utils.ssrf.resolve_hostname_ips", return_value=["142.250.190.78"]):
            assert _validate_target_url(THUMB) == THUMB
            assert _validate_target_url(CDN_THUMB) == CDN_THUMB

    def test_rejects_urls_the_proxy_would_refuse(self) -> None:
        assert (
            shopping.shopping_image_is_proxyable("http://encrypted-tbn0.gstatic.com/a.jpg") is False
        )
        assert shopping.shopping_image_is_proxyable("https://127.0.0.1/a.jpg") is False
        assert shopping.shopping_image_is_proxyable("https://localhost/a.jpg") is False
        assert (
            shopping.shopping_image_is_proxyable("https://cdn.example.com/" + ("a" * 2100)) is False
        )


class TestLookupCacheAndErrors:
    @pytest.mark.asyncio
    async def test_unset_key_makes_no_calls(self, monkeypatch: pytest.MonkeyPatch) -> None:
        _enable(monkeypatch, None)
        with (
            patch("app.services.shopping_link_preview.httpx.AsyncClient") as client,
            patch("app.services.shopping_link_preview.cache.get") as get_cache,
            patch("app.services.shopping_link_preview.cache.set") as set_cache,
        ):
            result = await shopping.lookup_shopping_preview(HOME_DEPOT, title="Cordless drill")
        assert result is None
        client.assert_not_called()
        get_cache.assert_not_called()
        set_cache.assert_not_called()

    @pytest.mark.asyncio
    async def test_blank_key_makes_no_calls(self, monkeypatch: pytest.MonkeyPatch) -> None:
        _enable(monkeypatch, "  ")
        with patch("app.services.shopping_link_preview.httpx.AsyncClient") as client:
            result = await shopping.lookup_shopping_preview(HOME_DEPOT, title="Cordless drill")
        assert result is None
        client.assert_not_called()

    @pytest.mark.asyncio
    async def test_non_product_url_makes_no_calls(self, monkeypatch: pytest.MonkeyPatch) -> None:
        _enable(monkeypatch)
        with patch("app.services.shopping_link_preview.httpx.AsyncClient") as client:
            wiki = await shopping.lookup_shopping_preview(
                "https://en.wikipedia.org/wiki/Drill", title="Drill"
            )
            repo = await shopping.lookup_shopping_preview(
                "https://github.com/jaydeelew/CompareIntel", title="CompareIntel"
            )
        assert wiki is None
        assert repo is None
        client.assert_not_called()

    @pytest.mark.asyncio
    async def test_hit_is_cached_for_a_day(self, monkeypatch: pytest.MonkeyPatch) -> None:
        _enable(monkeypatch)
        url = HOME_DEPOT + "?ci=hit-cache"
        ttls = _record_ttls(monkeypatch)
        factory, client = _patch_client(monkeypatch, response=_response([_hd_item()]))

        first = await shopping.lookup_shopping_preview(url, title="DEWALT 20V MAX Cordless Drill")
        second = await shopping.lookup_shopping_preview(url, title="DEWALT 20V MAX Cordless Drill")

        assert first is not None
        assert first.image_url == THUMB
        assert second is not None
        assert second.image_url == THUMB
        assert client.post.await_count == 1
        assert ttls == [(True, shopping.HIT_TTL_SECONDS)]
        posted = client.post.await_args
        assert posted is not None
        assert posted.args[0] == shopping.SHOPPING_ENDPOINT
        assert posted.kwargs["headers"]["X-API-KEY"] == "test-serper-key"
        assert posted.kwargs["json"]["num"] == shopping.SHOPPING_RESULT_LIMIT
        assert "site:homedepot.com" in posted.kwargs["json"]["q"]
        assert "DEWALT 20V MAX Cordless Drill" in posted.kwargs["json"]["q"]
        assert factory.call_args.kwargs["timeout"] == shopping.SHOPPING_TIMEOUT_SECONDS
        assert factory.call_args.kwargs["follow_redirects"] is False

    @pytest.mark.asyncio
    async def test_miss_is_cached_for_an_hour(self, monkeypatch: pytest.MonkeyPatch) -> None:
        _enable(monkeypatch)
        url = HOME_DEPOT + "?ci=miss-cache"
        ttls = _record_ttls(monkeypatch)
        _factory, client = _patch_client(
            monkeypatch,
            response=_response(
                [
                    {
                        "title": "Garden Hose",
                        "source": "Walmart",
                        "link": "https://www.walmart.com/ip/hose/1",
                        "imageUrl": OTHER_THUMB,
                        "price": "$9.00",
                    }
                ]
            ),
        )

        first = await shopping.lookup_shopping_preview(url, title="DEWALT 20V MAX Cordless Drill")
        second = await shopping.lookup_shopping_preview(url, title="DEWALT 20V MAX Cordless Drill")

        assert first is None
        assert second is None
        assert client.post.await_count == 1
        assert ttls == [(False, shopping.MISS_TTL_SECONDS)]

    @pytest.mark.asyncio
    @pytest.mark.parametrize(
        "exc",
        [
            httpx.ReadTimeout("timed out"),
            httpx.HTTPStatusError(
                "server error",
                request=httpx.Request("POST", shopping.SHOPPING_ENDPOINT),
                response=httpx.Response(
                    500, request=httpx.Request("POST", shopping.SHOPPING_ENDPOINT)
                ),
            ),
        ],
    )
    async def test_timeout_and_http_errors_degrade_and_cache_the_miss(
        self, monkeypatch: pytest.MonkeyPatch, exc: Exception
    ) -> None:
        _enable(monkeypatch)
        url = HOME_DEPOT + "?ci=" + exc.__class__.__name__
        ttls = _record_ttls(monkeypatch)
        _factory, client = _patch_client(monkeypatch, side_effect=exc)

        first = await shopping.lookup_shopping_preview(url, title="DEWALT 20V MAX Cordless Drill")
        second = await shopping.lookup_shopping_preview(url, title="DEWALT 20V MAX Cordless Drill")

        assert first is None
        assert second is None
        assert client.post.await_count == 1
        assert ttls == [(False, shopping.MISS_TTL_SECONDS)]

    @pytest.mark.asyncio
    async def test_concurrency_cap_skips_without_caching_a_miss(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        _enable(monkeypatch)
        url = HOME_DEPOT + "?ci=budget"
        shopping._guard.in_flight = shopping.MAX_CONCURRENT_SHOPPING_LOOKUPS
        _factory, client = _patch_client(monkeypatch, response=_response([_hd_item()]))

        skipped = await shopping.lookup_shopping_preview(url, title="DEWALT 20V MAX Cordless Drill")
        assert skipped is None
        client.post.assert_not_called()

        shopping._guard.reset()
        allowed = await shopping.lookup_shopping_preview(url, title="DEWALT 20V MAX Cordless Drill")
        assert allowed is not None
        assert allowed.image_url == THUMB
        assert client.post.await_count == 1

    @pytest.mark.asyncio
    async def test_per_minute_cap_skips_without_a_call(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        _enable(monkeypatch)
        shopping._guard.started_at = [time.monotonic()] * shopping.MAX_SHOPPING_LOOKUPS_PER_MINUTE
        _factory, client = _patch_client(monkeypatch, response=_response([_hd_item()]))
        result = await shopping.lookup_shopping_preview(
            HOME_DEPOT + "?ci=minute", title="DEWALT 20V MAX Cordless Drill"
        )
        assert result is None
        client.post.assert_not_called()


class TestApplyAndLinkPreviewRoute:
    @pytest.mark.asyncio
    async def test_apply_keeps_a_real_product_photo(self, monkeypatch: pytest.MonkeyPatch) -> None:
        _enable(monkeypatch)
        payload = {
            "title": "DEWALT Drill",
            "image": "https://cdn.example.com/drill.jpg",
            "image_kind": "product",
            "price": "10.00",
            "currency": "USD",
        }
        with patch("app.services.shopping_link_preview.httpx.AsyncClient") as client:
            applied = await shopping.maybe_apply_shopping_fallback(HOME_DEPOT, payload)
        assert applied.retry_soon is False
        assert applied.payload["image"] == "https://cdn.example.com/drill.jpg"
        assert applied.payload["price"] == "10.00"
        client.assert_not_called()

    @pytest.mark.asyncio
    async def test_apply_fills_photo_and_price_but_keeps_a_real_title(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        _enable(monkeypatch)
        url = HOME_DEPOT + "?ci=apply-title"
        _patch_client(monkeypatch, response=_response([_hd_item(price="$49.99")]))
        payload = {
            "title": "DEWALT 20V MAX Cordless Drill",
            "site_name": "homedepot.com",
            "image": "https://www.homedepot.com/logo.png",
            "image_kind": "logo",
            "description": None,
            "price": None,
            "currency": None,
            "url": url,
        }
        applied = await shopping.maybe_apply_shopping_fallback(url, payload)
        assert applied.payload["image"] == THUMB
        assert applied.payload["image_kind"] == "product"
        assert applied.payload["price"] == "49.99"
        assert applied.payload["currency"] == "USD"
        assert applied.payload["title"] == "DEWALT 20V MAX Cordless Drill"
        assert applied.retry_soon is False

    @pytest.mark.asyncio
    async def test_apply_replaces_a_weak_title(self, monkeypatch: pytest.MonkeyPatch) -> None:
        _enable(monkeypatch)
        url = "https://www.homedepot.com/p/312548910?ci=weak-title"
        _patch_client(monkeypatch, response=_response([_hd_item()]))
        payload = {
            "title": "homedepot.com",
            "image": None,
            "image_kind": "fallback",
            "price": None,
            "currency": None,
            "url": url,
        }
        applied = await shopping.maybe_apply_shopping_fallback(url, payload)
        assert applied.payload["title"] == "DEWALT 20V MAX Cordless Drill"
        assert applied.payload["image_kind"] == "product"

    @pytest.mark.asyncio
    async def test_route_uses_shopping_when_the_retailer_blocks_the_fetch(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from fastapi import Request

        from app.routers.api.link_preview import link_preview

        _enable(monkeypatch)
        url = GLOBAL_SEARCH + "&ci=route-blocked"
        _factory, client = _patch_client(
            monkeypatch,
            response=_response(
                [
                    {
                        "title": "Steel Workbench Casters",
                        "source": "Global Industrial",
                        "link": "https://www.globalindustrial.com/p/steel-workbench-casters",
                        "imageUrl": THUMB,
                        "price": "$48.50",
                    }
                ]
            ),
        )
        scope = {"type": "http", "headers": [], "method": "GET", "path": "/"}
        request = Request(scope)
        with (
            patch("app.routers.api.link_preview.check_rate_limit"),
            patch("app.routers.api.link_preview._validate_target_url", return_value=url),
            patch(
                "app.routers.api.link_preview.fetch_html_for_preview",
                side_effect=LinkPreviewFetchError("HTTP 403"),
            ),
        ):
            result = await link_preview(request=request, url=url, user=None)

        assert result["title"] == "Steel Workbench Casters"
        assert result["image"] == THUMB
        assert result["image_kind"] == "product"
        assert result["price"] == "48.50"
        assert result["currency"] == "USD"
        assert result["site_name"] == "globalindustrial.com"
        assert client.post.await_count == 1
        assert _factory.call_count == 1

    @pytest.mark.asyncio
    async def test_route_keeps_a_scraped_product_photo(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from fastapi import Request

        from app.routers.api.link_preview import link_preview

        _enable(monkeypatch)
        url = "https://www.homedepot.com/p/DEWALT-Drill/312548910?ci=route-product"
        _factory, client = _patch_client(monkeypatch, response=_response([_hd_item()]))
        html = """
        <html><head>
        <meta property="og:title" content="DEWALT Drill" />
        <meta property="og:image" content="https://cdn.example.com/dewalt-drill.jpg" />
        <meta property="product:price:amount" content="119.00" />
        <meta property="product:price:currency" content="USD" />
        </head></html>
        """
        scope = {"type": "http", "headers": [], "method": "GET", "path": "/"}
        request = Request(scope)
        with (
            patch("app.routers.api.link_preview.check_rate_limit"),
            patch("app.routers.api.link_preview._validate_target_url", return_value=url),
            patch(
                "app.routers.api.link_preview.fetch_html_for_preview",
                return_value=(html, url),
            ),
        ):
            result = await link_preview(request=request, url=url, user=None)

        assert result["image"] == "https://cdn.example.com/dewalt-drill.jpg"
        assert result["image_kind"] == "product"
        assert result["price"] == "119.00"
        client.post.assert_not_called()

    @pytest.mark.asyncio
    async def test_route_logo_page_upgrades_to_the_shopping_photo(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from fastapi import Request

        from app.routers.api.link_preview import link_preview

        _enable(monkeypatch)
        url = HOME_DEPOT + "?ci=route-logo"
        _factory, client = _patch_client(monkeypatch, response=_response([_hd_item()]))
        html = """
        <html><head>
        <meta property="og:title" content="DEWALT 20V MAX Cordless Drill" />
        <meta property="og:image" content="https://www.homedepot.com/favicon.ico" />
        </head></html>
        """
        scope = {"type": "http", "headers": [], "method": "GET", "path": "/"}
        request = Request(scope)
        with (
            patch("app.routers.api.link_preview.check_rate_limit"),
            patch("app.routers.api.link_preview._validate_target_url", return_value=url),
            patch(
                "app.routers.api.link_preview.fetch_html_for_preview",
                return_value=(html, url),
            ),
        ):
            result = await link_preview(request=request, url=url, user=None)

        assert result["image"] == THUMB
        assert result["image_kind"] == "product"
        assert result["title"] == "DEWALT 20V MAX Cordless Drill"
        assert client.post.await_count == 1

    @pytest.mark.asyncio
    async def test_route_without_a_key_keeps_the_site_icon(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from fastapi import Request

        from app.routers.api.link_preview import link_preview

        _enable(monkeypatch, None)
        url = "https://www.zoro.com/i/G9999999/caster-set?ci=route-off"
        with (
            patch("app.routers.api.link_preview.check_rate_limit"),
            patch("app.routers.api.link_preview._validate_target_url", return_value=url),
            patch(
                "app.routers.api.link_preview.fetch_html_for_preview",
                side_effect=LinkPreviewFetchError("HTTP 403"),
            ),
            patch("app.services.shopping_link_preview.httpx.AsyncClient") as client,
        ):
            scope = {"type": "http", "headers": [], "method": "GET", "path": "/"}
            result = await link_preview(request=Request(scope), url=url, user=None)

        assert result["image_kind"] == "fallback"
        assert result["image"] == "https://www.google.com/s2/favicons?domain=www.zoro.com&sz=128"
        assert result["title"] == "Caster Set"
        client.assert_not_called()

    @pytest.mark.asyncio
    async def test_route_budget_skip_keeps_a_short_cache(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from fastapi import Request

        from app.routers.api.link_preview import link_preview

        _enable(monkeypatch)
        url = "https://www.tractorsupply.com/tsc/product/steel-casters?ci=route-budget"
        shopping._guard.in_flight = shopping.MAX_CONCURRENT_SHOPPING_LOOKUPS
        _factory, client = _patch_client(monkeypatch, response=_response([_hd_item()]))
        scope = {"type": "http", "headers": [], "method": "GET", "path": "/"}
        with (
            patch("app.routers.api.link_preview.check_rate_limit"),
            patch("app.routers.api.link_preview._validate_target_url", return_value=url),
            patch(
                "app.routers.api.link_preview.fetch_html_for_preview",
                side_effect=LinkPreviewFetchError("HTTP 403"),
            ),
            patch("app.routers.api.link_preview.set_cached_preview") as set_cache,
        ):
            result = await link_preview(request=Request(scope), url=url, user=None)

        assert result["image_kind"] == "fallback"
        assert "favicons" in result["image"]
        client.post.assert_not_called()
        assert set_cache.call_args.kwargs["success"] is False
