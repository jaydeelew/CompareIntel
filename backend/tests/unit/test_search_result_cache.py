"""Search results are shared across workers when Redis is up."""

import hashlib
from contextlib import contextmanager

import pytest

from app.search.base import SearchResult
from app.search.rate_limiter import SearchRateLimiter, SearchResultCache

pytestmark = pytest.mark.unit


class _Conn:
    def __init__(self, store: dict[str, str], ttls: dict[str, int | None]) -> None:
        self.store = store
        self.ttls = ttls

    def get(self, key: str) -> str | None:
        return self.store.get(key)

    def set(self, key: str, value: str, ex: int | None = None) -> bool:
        self.store[key] = value
        self.ttls[key] = ex
        return True

    def delete(self, key: str) -> None:
        self.store.pop(key, None)
        self.ttls.pop(key, None)


class _Redis:
    is_available = True

    def __init__(self, store: dict[str, str], ttls: dict[str, int | None]) -> None:
        self.store = store
        self.ttls = ttls

    @contextmanager
    def get_sync_connection(self):
        yield _Conn(self.store, self.ttls)


def _patch_cache(monkeypatch: pytest.MonkeyPatch, client: object | None) -> None:
    from app.search import rate_limiter as rate_limiter_module

    monkeypatch.setattr("app.cache.get_redis_client", lambda: client)
    monkeypatch.setattr(rate_limiter_module.settings, "search_cache_enabled", True)
    monkeypatch.setattr(rate_limiter_module.settings, "search_cache_ttl_seconds", 300)


def _result() -> SearchResult:
    return SearchResult(
        title="Weather",
        url="https://example.com/weather",
        snippet="Sunny",
        source="brave",
    )


def test_default_ttl_stays_five_minutes() -> None:
    assert SearchResultCache().ttl_seconds == 300


def test_redis_cache_is_reused_across_limiter_instances(monkeypatch: pytest.MonkeyPatch) -> None:
    store: dict[str, str] = {}
    ttls: dict[str, int | None] = {}
    _patch_cache(monkeypatch, _Redis(store, ttls))

    first = SearchRateLimiter()
    second = SearchRateLimiter()
    assert first.cache is not second.cache
    assert first.cache.ttl_seconds == 300

    payload = [_result()]
    first.cache.set("brave", "  Weather Today ", payload)

    assert second.cache.get("brave", "weather today") == payload
    assert second.cache.get("tavily", "weather today") is None
    assert second.cache.get("Brave", "weather today") is None

    digest = hashlib.sha256(b"brave:weather today").hexdigest()
    redis_key = f"cache:search_result:{digest}"
    assert redis_key in store
    assert ttls[redis_key] == 300


def test_cache_falls_back_to_process_memory_without_redis(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _patch_cache(monkeypatch, None)

    first = SearchResultCache(ttl_seconds=300)
    second = SearchResultCache(ttl_seconds=300)
    payload = [_result()]
    first.set("brave", "Weather Today", payload)

    assert first.get("brave", "weather today") == payload
    assert second.get("brave", "weather today") is None
