"""Dead leases expire, a full limit does not bypass Redis, and a negative counter is ignored.

Adapted from the review probe.
"""

from __future__ import annotations

import asyncio
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import redis

import app.search.distributed_rate_limiter as limiter_module  # noqa: E402
from app.search.distributed_rate_limiter import (  # noqa: E402
    DistributedSearchRateLimiter,
    ProviderRateLimitConfig,
    SearchBusyError,
)
from tests.probes.support import probe_redis_url  # noqa: E402

LEASES = "rate_limit:brave:leases"
LEGACY = "rate_limit:brave:concurrent"


def _run(limiter: DistributedSearchRateLimiter, function):
    box: dict[str, object] = {}

    def target() -> None:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        try:
            box["value"] = loop.run_until_complete(function())
        except BaseException as exc:  # noqa: BLE001
            box["error"] = exc
        finally:
            try:
                loop.run_until_complete(limiter.aclose_loop_client())
            finally:
                loop.close()
                asyncio.set_event_loop(None)

    thread = threading.Thread(target=target)
    thread.start()
    thread.join()
    if "error" in box:
        raise box["error"]  # type: ignore[misc]
    return box.get("value")


def main() -> None:
    url = probe_redis_url()
    sync = redis.Redis.from_url(url, decode_responses=True, socket_connect_timeout=2)
    sync.ping()
    previous_cap = limiter_module.REDIS_ACQUIRE_MAX_SECONDS
    try:
        _dead_lease_expires_and_cap_does_not_bypass(sync, url)
        _per_minute_limit_is_global(sync, url)
        _legacy_negative_counter_is_ignored(sync, url)
    finally:
        limiter_module.REDIS_ACQUIRE_MAX_SECONDS = previous_cap
        sync.flushdb()
        sync.close()


def _dead_lease_expires_and_cap_does_not_bypass(sync: redis.Redis, url: str) -> None:
    sync.flushdb()
    ttl = 0.8
    holder = DistributedSearchRateLimiter(
        ProviderRateLimitConfig(100, 1, 0.0, lease_ttl_seconds=ttl),
        redis_url=url,
        enable_circuit_breaker=False,
    )
    _run(holder, lambda: holder.acquire("brave"))
    assert sync.zcard(LEASES) == 1
    assert sync.get(LEGACY) is None
    assert sync.ttl(LEASES) > 0

    limiter_module.REDIS_ACQUIRE_MAX_SECONDS = 0.25
    waiter = DistributedSearchRateLimiter(
        ProviderRateLimitConfig(100, 1, 0.0, lease_ttl_seconds=ttl),
        redis_url=url,
        enable_circuit_breaker=False,
    )
    started = time.monotonic()
    try:
        _run(waiter, lambda: waiter.acquire("brave"))
    except SearchBusyError:
        pass
    else:
        raise AssertionError("a live lease must not be bypassed when the cap is hit")
    assert time.monotonic() - started < 2.0
    assert waiter.use_redis is True
    assert not waiter._redis_temporarily_down()
    assert sync.zcard(LEASES) == 1

    score = float(sync.zrange(LEASES, 0, 0, withscores=True)[0][1])
    time.sleep(max(0.0, score - time.time()) + 0.15)
    limiter_module.REDIS_ACQUIRE_MAX_SECONDS = 2.0
    fresh = DistributedSearchRateLimiter(
        ProviderRateLimitConfig(100, 1, 0.0, lease_ttl_seconds=ttl),
        redis_url=url,
        enable_circuit_breaker=False,
    )
    started = time.monotonic()
    token = _run(fresh, lambda: fresh.acquire("brave"))
    assert time.monotonic() - started < 2.0, "expired lease did not free the slot"
    assert fresh.use_redis is True
    assert isinstance(token, str)
    fresh.release("brave", token)
    fresh.release("brave", token)
    assert sync.zcard(LEASES) == 0


def _per_minute_limit_is_global(sync: redis.Redis, url: str) -> None:
    sync.flushdb()
    limiter_module.REDIS_ACQUIRE_MAX_SECONDS = 0.4
    config = ProviderRateLimitConfig(1, 5, 0.0)
    first = DistributedSearchRateLimiter(config, redis_url=url, enable_circuit_breaker=False)
    second = DistributedSearchRateLimiter(config, redis_url=url, enable_circuit_breaker=False)

    async def once(limiter: DistributedSearchRateLimiter) -> None:
        token = await limiter.acquire("brave")
        limiter.release("brave", token)

    _run(first, lambda: once(first))
    started = time.monotonic()
    try:
        _run(second, lambda: once(second))
    except SearchBusyError:
        pass
    else:
        raise AssertionError("second worker got a search inside a 1/minute global limit")
    assert time.monotonic() - started < 2.0
    assert first.use_redis is True
    assert second.use_redis is True
    minute_keys = list(sync.scan_iter("rate_limit:brave:minute:*"))
    assert [sync.get(key) for key in minute_keys] == ["1"]
    assert sync.zcard(LEASES) == 0


def _legacy_negative_counter_is_ignored(sync: redis.Redis, url: str) -> None:
    sync.flushdb()
    sync.set(LEGACY, -5)
    limiter_module.REDIS_ACQUIRE_MAX_SECONDS = 0.4
    limiter = DistributedSearchRateLimiter(
        ProviderRateLimitConfig(100, 2, 0.0, lease_ttl_seconds=30.0),
        redis_url=url,
        enable_circuit_breaker=False,
    )
    held: list[str] = []
    busy: list[str] = []
    release = threading.Event()

    def holder() -> None:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        token: str | None = None
        try:
            token = loop.run_until_complete(limiter.acquire("brave"))
            held.append(token)
            release.wait(timeout=3)
        except SearchBusyError:
            busy.append("busy")
        finally:
            if token is not None:
                limiter.release("brave", token)
            try:
                loop.run_until_complete(limiter.aclose_loop_client())
            finally:
                loop.close()
                asyncio.set_event_loop(None)

    threads = [threading.Thread(target=holder) for _ in range(6)]
    for thread in threads:
        thread.start()
    deadline = time.monotonic() + 3
    while time.monotonic() < deadline and len(held) + len(busy) < 6:
        time.sleep(0.02)
    assert len(held) == 2, (len(held), len(busy))
    assert len(busy) == 4
    assert sync.zcard(LEASES) == 2
    assert sync.get(LEGACY) is None
    assert limiter.use_redis is True
    release.set()
    for thread in threads:
        thread.join(timeout=3)
    assert sync.zcard(LEASES) == 0


if __name__ == "__main__":
    main()
