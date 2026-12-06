"""Real-Redis coverage for search lease limits. Skips when Redis is down."""

import asyncio
import os
from urllib.parse import urlsplit

import pytest

REDIS_URL = os.environ.get("TEST_REDIS_URL", "redis://localhost:6379/15")


def redis_available() -> bool:
    try:
        import redis

        client = redis.from_url(REDIS_URL, socket_connect_timeout=2)
        client.ping()
        client.close()
        return True
    except Exception:
        return False


pytestmark = pytest.mark.skipif(
    not redis_available(),
    reason="Redis not available (set TEST_REDIS_URL or start Redis on localhost:6379)",
)


def test_leak_probe() -> None:
    from tests.probes.leak_probe import main

    main()


def test_race_probe() -> None:
    from tests.probes.race_probe import main

    main()


def test_limits_probe() -> None:
    from tests.probes.limits_probe import main

    main()


def test_connection_failure_then_retries_real_redis() -> None:
    from app.search.distributed_rate_limiter import (
        DistributedSearchRateLimiter,
        ProviderRateLimitConfig,
    )

    config = ProviderRateLimitConfig(10, 2, 0.0, lease_ttl_seconds=30.0)
    limiter = DistributedSearchRateLimiter(
        config,
        redis_url="redis://127.0.0.1:6391/0",
        enable_circuit_breaker=False,
    )

    async def take_memory() -> str:
        return await limiter.acquire("cooldown-provider")

    token = asyncio.run(take_memory())
    assert limiter.use_redis is True
    assert limiter._redis_temporarily_down()
    assert limiter._concurrent_counts["cooldown-provider"] == 1
    limiter.release("cooldown-provider", token)
    assert limiter._concurrent_counts["cooldown-provider"] == 0

    limiter._redis_url = REDIS_URL
    limiter._redis_cooldown_until = 0.0
    limiter._sync_client = None

    async def take_redis() -> str:
        return await limiter.acquire("cooldown-provider")

    import redis

    token = asyncio.run(take_redis())
    sync = redis.from_url(REDIS_URL, decode_responses=True)
    try:
        assert sync.zcard("rate_limit:cooldown-provider:leases") == 1
        db = int(urlsplit(REDIS_URL).path.lstrip("/") or "0")
        pool = limiter._get_sync_redis().connection_pool
        assert pool.connection_kwargs["db"] == db
    finally:
        limiter.release("cooldown-provider", token)
        sync.delete("rate_limit:cooldown-provider:leases")
        sync.close()
    assert limiter.use_redis is True
    assert not limiter._redis_temporarily_down()
