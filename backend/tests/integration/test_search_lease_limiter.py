"""Real-Redis coverage for search lease limits. Skips when Redis is down."""

import asyncio
import os
import threading
import time
from collections.abc import Callable, Coroutine
from types import SimpleNamespace
from typing import Any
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


def _control_client() -> Any:
    import redis

    return redis.Redis.from_url(REDIS_URL, decode_responses=True, socket_connect_timeout=2)


def _delete_provider_keys(client: Any, provider: str) -> None:
    keys = list(client.scan_iter(f"rate_limit:{provider}:*"))
    if keys:
        client.delete(*keys)


def _in_search_thread(limiter: Any, make: Callable[[], Coroutine[Any, Any, Any]]) -> Any:
    """Run one coroutine the way a search worker does: own thread, own loop."""
    box: dict[str, Any] = {}

    def target() -> None:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        try:
            box["value"] = loop.run_until_complete(make())
        except BaseException as exc:  # noqa: BLE001 - re-raised on the test thread
            box["error"] = exc
        finally:
            try:
                loop.run_until_complete(limiter.aclose_loop_client())
            finally:
                loop.close()
                asyncio.set_event_loop(None)

    thread = threading.Thread(target=target)
    thread.start()
    thread.join(timeout=20)
    assert not thread.is_alive()
    if "error" in box:
        raise box["error"]
    return box.get("value")


@pytest.mark.timeout(40)
def test_paused_redis_never_grants_a_second_slot(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """A PING slower than the 1 s / 2 s ping timeouts is slow Redis, not a dead one.

    Limit 1, the only lease is held, Redis is paused for longer than both ping
    timeouts. Workers with a fresh client and a worker with an already-open
    client must all end busy. None may take an in-memory slot.
    """
    import app.search.distributed_rate_limiter as module
    from app.search.distributed_rate_limiter import (
        DistributedSearchRateLimiter,
        ProviderRateLimitConfig,
        SearchBusyError,
    )

    provider = "pause-provider"
    leases = f"rate_limit:{provider}:leases"
    monkeypatch.setattr(module, "REDIS_ACQUIRE_MAX_SECONDS", 4.0)
    config = ProviderRateLimitConfig(100, 1, 0.0, lease_ttl_seconds=30.0)
    control = _control_client()
    _delete_provider_keys(control, provider)

    def new_worker() -> DistributedSearchRateLimiter:
        return DistributedSearchRateLimiter(
            config, redis_url=REDIS_URL, enable_circuit_breaker=False
        )

    holder = new_worker()
    held = _in_search_thread(holder, lambda: holder.acquire(provider))
    assert control.zrange(leases, 0, -1) == [held]

    workers = [new_worker() for _ in range(3)]
    warmed = threading.Event()
    go = threading.Event()
    outcomes: list[tuple[str, Any]] = []
    outcomes_lock = threading.Lock()

    def waiter(limiter: DistributedSearchRateLimiter, warm: bool) -> None:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        try:
            if warm:
                assert loop.run_until_complete(limiter._ensure_redis_connection()) is not None
                warmed.set()
            assert go.wait(timeout=5)
            token = loop.run_until_complete(limiter.acquire(provider))
            outcome: tuple[str, Any] = ("slot", token)
        except SearchBusyError:
            outcome = ("busy", None)
        except BaseException as exc:  # noqa: BLE001
            outcome = ("error", exc)
        finally:
            try:
                loop.run_until_complete(limiter.aclose_loop_client())
            finally:
                loop.close()
                asyncio.set_event_loop(None)
        with outcomes_lock:
            outcomes.append(outcome)

    threads = [
        threading.Thread(target=waiter, args=(workers[0], True)),
        threading.Thread(target=waiter, args=(workers[1], False)),
        threading.Thread(target=waiter, args=(workers[2], False)),
    ]
    for thread in threads:
        thread.start()
    assert warmed.wait(timeout=5)

    caplog.set_level("WARNING", logger="app.search.distributed_rate_limiter")
    control.execute_command("CLIENT", "PAUSE", "2500", "ALL")
    paused_at = time.monotonic()
    go.set()
    for thread in threads:
        thread.join(timeout=20)
    assert not any(thread.is_alive() for thread in threads)

    try:
        assert outcomes == [("busy", None)] * 3, outcomes
        # Each waiter kept waiting through the pause instead of giving up early.
        assert time.monotonic() - paused_at >= 2.5
        for worker in workers:
            assert not worker._redis_temporarily_down()
            assert worker._concurrent_counts.get(provider, 0) == 0
            assert worker.use_redis is True
        assert control.zrange(leases, 0, -1) == [held]
        assert "in-memory limiter" not in caplog.text
    finally:
        holder.release(provider, held)
        assert control.zcard(leases) == 0
        _delete_provider_keys(control, provider)
        control.close()


@pytest.mark.timeout(40)
def test_releases_lost_in_a_redis_stall_are_removed_by_the_next_acquire(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Releases that fail through a whole stall are queued, not dropped.

    Each release retries, gives up while Redis is still paused, and keeps its
    token. The next acquire on the same worker ZREMs them before its own EVAL.
    """
    import app.search.distributed_rate_limiter as module
    from app.search.distributed_rate_limiter import (
        DistributedSearchRateLimiter,
        ProviderRateLimitConfig,
    )

    provider = "stall-provider"
    leases = f"rate_limit:{provider}:leases"
    # Shrink the sync client's timeouts so every retry fails inside a 3 s pause.
    monkeypatch.setattr(module, "RELEASE_TIMEOUT_SECONDS", 0.4)
    monkeypatch.setattr(module, "RELEASE_RETRY_MAX_SECONDS", 0.8)
    monkeypatch.setattr(module, "RELEASE_RETRY_BACKOFF_SECONDS", 0.05)
    config = ProviderRateLimitConfig(100, 5, 0.0, lease_ttl_seconds=60.0)
    control = _control_client()
    _delete_provider_keys(control, provider)
    limiter = DistributedSearchRateLimiter(
        config, redis_url=REDIS_URL, enable_circuit_breaker=False
    )

    tokens = [_in_search_thread(limiter, lambda: limiter.acquire(provider)) for _ in range(5)]
    assert control.zcard(leases) == 5

    attempts: list[int] = []
    real_zrem = module.redis.Redis.zrem

    def counting_zrem(self: Any, name: str, *values: Any) -> Any:
        attempts.append(len(values))
        return real_zrem(self, name, *values)

    monkeypatch.setattr(module.redis.Redis, "zrem", counting_zrem)

    control.execute_command("CLIENT", "PAUSE", "3000", "ALL")
    paused_at = time.monotonic()
    releasers = [
        threading.Thread(target=limiter.release, args=(provider, token)) for token in tokens
    ]
    for thread in releasers:
        thread.start()
    for thread in releasers:
        thread.join(timeout=10)
    assert not any(thread.is_alive() for thread in releasers)

    try:
        assert time.monotonic() - paused_at < 3.0, "a release outlived the pause"
        assert len(attempts) > len(tokens), "a failed release was not retried"
        assert limiter.pending_release_count() == 5

        # Control commands queue behind the pause, so this reads post-recovery state.
        assert control.zcard(leases) == 5

        fresh = _in_search_thread(limiter, lambda: limiter.acquire(provider))
        assert control.zrange(leases, 0, -1) == [fresh]
        assert limiter.pending_release_count() == 0
        limiter.release(provider, fresh)
        limiter.release(provider, fresh)
        assert control.zcard(leases) == 0
        assert limiter.pending_release_count() == 0
    finally:
        _delete_provider_keys(control, provider)
        control.close()


@pytest.mark.timeout(20)
def test_lease_clock_is_redis_time_not_the_worker_clock(monkeypatch: pytest.MonkeyPatch) -> None:
    """A worker clock an hour fast must not purge live leases, and one an hour
    slow must still see an expired lease as expired."""
    import app.search.distributed_rate_limiter as module
    from app.search.distributed_rate_limiter import (
        DistributedSearchRateLimiter,
        ProviderRateLimitConfig,
        SearchBusyError,
    )

    provider = "clock-provider"
    leases = f"rate_limit:{provider}:leases"
    monkeypatch.setattr(module, "REDIS_ACQUIRE_MAX_SECONDS", 0.5)
    ttl = 30.0
    config = ProviderRateLimitConfig(100, 1, 0.0, lease_ttl_seconds=ttl)
    control = _control_client()
    _delete_provider_keys(control, provider)

    def redis_now() -> float:
        seconds, micros = control.time()
        return seconds + micros / 1_000_000

    def skewed_clock(offset: float) -> SimpleNamespace:
        return SimpleNamespace(
            time=lambda: time.time() + offset,
            monotonic=time.monotonic,
            sleep=time.sleep,
        )

    try:
        holder = DistributedSearchRateLimiter(
            config, redis_url=REDIS_URL, enable_circuit_breaker=False
        )
        monkeypatch.setattr(module, "time", skewed_clock(-3600.0))
        held = _in_search_thread(holder, lambda: holder.acquire(provider))
        score = control.zscore(leases, held)
        assert score is not None
        assert abs(score - (redis_now() + ttl)) < 2.0

        monkeypatch.setattr(module, "time", skewed_clock(3600.0))
        fast = DistributedSearchRateLimiter(
            config, redis_url=REDIS_URL, enable_circuit_breaker=False
        )
        with pytest.raises(SearchBusyError):
            _in_search_thread(fast, lambda: fast.acquire(provider))
        assert control.zrange(leases, 0, -1) == [held]
        holder.release(provider, held)

        control.zadd(leases, {"expired-by-redis-time": redis_now() - 1.0})
        monkeypatch.setattr(module, "time", skewed_clock(-3600.0))
        slow = DistributedSearchRateLimiter(
            config, redis_url=REDIS_URL, enable_circuit_breaker=False
        )
        token = _in_search_thread(slow, lambda: slow.acquire(provider))
        assert control.zrange(leases, 0, -1) == [token]
        slow.release(provider, token)
        assert control.zcard(leases) == 0
    finally:
        _delete_provider_keys(control, provider)
        control.close()
