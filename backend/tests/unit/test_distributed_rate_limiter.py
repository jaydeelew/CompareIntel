"""Unit tests for the distributed search rate limiter.

Covers the production failure where one web search stalled for 120s:
a shared asyncio Redis client crossed event loops, acquire retried until
the search timed out, and release decremented a slot that was never taken.
"""

import asyncio
import re
import threading
import time
from typing import Any

import pytest

from app.search.distributed_rate_limiter import (
    REDIS_ACQUIRE_MAX_RETRIES,
    RELEASE_CONCURRENCY_SCRIPT,
    DistributedSearchRateLimiter,
    ProviderRateLimitConfig,
)

pytestmark = pytest.mark.unit

_RELEASE_SCRIPT_PATTERN = re.compile(
    r"local current = tonumber\(redis\.call\('GET', KEYS\[1\]\) or '0'\) or 0\s+"
    r"if current > 0 then\s+"
    r"return redis\.call\('DECR', KEYS\[1\]\)\s+"
    r"end\s+"
    r"return 0\s*\Z",
    re.S,
)


def _apply_release_script(script: str, store: dict[str, str], key: str) -> int:
    """Run the production release script against an in-memory Redis."""
    if _RELEASE_SCRIPT_PATTERN.search(script.strip()) is None:
        raise AssertionError(f"release script no longer floors at zero:\n{script}")
    raw = store.get(key)
    current = int(raw) if raw is not None else 0
    if current > 0:
        current -= 1
        store[key] = str(current)
        return current
    return 0


class _PoolConnection:
    def __init__(self, owner: Any) -> None:
        self._owner = owner

    def _close(self) -> None:
        self._owner.sync_closed = True


class _Pool:
    def __init__(self, owner: Any) -> None:
        self._owner = owner
        self._available_connections = [_PoolConnection(owner)]
        self._in_use_connections: list[_PoolConnection] = []


class LoopBoundClient:
    """Async Redis stand-in that rejects use from any other event loop."""

    def __init__(self, loop: asyncio.AbstractEventLoop, store: dict[str, str] | None = None):
        self.loop = loop
        self.store = store
        self.pings = 0
        self.evals = 0
        self.sync_closed = False
        self.connection_pool = _Pool(self)

    def _check_loop(self) -> None:
        if asyncio.get_running_loop() is not self.loop:
            raise RuntimeError("got Future attached to a different loop")

    async def ping(self) -> bool:
        self._check_loop()
        self.pings += 1
        return True

    async def eval(self, script: str, numkeys: int, *args: Any) -> list[int]:
        self._check_loop()
        self.evals += 1
        if self.store is not None and "INCR" in script:
            concurrent_key = args[1]
            self.store[concurrent_key] = str(int(self.store.get(concurrent_key, "0")) + 1)
            return [1, 1, int(self.store[concurrent_key])]
        if self.store is not None and "DECR" in script:
            key = args[0]
            return [_apply_release_script(script, self.store, key)]
        return [1, 1, 1]

    async def aclose(self, close_connection_pool: bool | None = None) -> None:
        self.sync_closed = True


class ForeignClient:
    """Client that is not bound to either search thread's loop."""

    def __init__(self) -> None:
        self.pings = 0
        self.evals = 0

    async def ping(self) -> bool:
        self.pings += 1
        raise RuntimeError("got Future attached to a different loop")

    async def eval(self, *_args: Any, **_kwargs: Any) -> list[int]:
        self.evals += 1
        raise RuntimeError("got Future attached to a different loop")

    async def aclose(self, close_connection_pool: bool | None = None) -> None:
        return None


class FakeSyncRedis:
    """Synchronous Redis client used by the thread release path."""

    def __init__(self, store: dict[str, str]):
        self.store = store
        self.evals: list[str] = []
        self.closed = False

    def eval(self, script: str, numkeys: int, key: str) -> int:
        self.evals.append(script)
        return _apply_release_script(script, self.store, key)

    def decr(self, key: str) -> int:
        raise AssertionError(f"bare DECR of {key}")

    def close(self) -> None:
        self.closed = True


def _config() -> ProviderRateLimitConfig:
    return ProviderRateLimitConfig(
        max_requests_per_minute=100,
        max_concurrent=10,
        delay_between_requests=0.0,
    )


def _limiter(redis_url: str | None = "redis://localhost:6379/0") -> DistributedSearchRateLimiter:
    return DistributedSearchRateLimiter(
        default_config=_config(),
        redis_url=redis_url,
        enable_circuit_breaker=False,
    )


def test_each_event_loop_gets_its_own_redis_client(monkeypatch: pytest.MonkeyPatch) -> None:
    """Two search threads must not share an asyncio client."""
    import app.search.distributed_rate_limiter as module

    limiter = _limiter()
    poison = ForeignClient()
    created: list[LoopBoundClient] = []
    barrier = threading.Barrier(2)

    def from_url(*_args: Any, **_kwargs: Any) -> LoopBoundClient:
        client = LoopBoundClient(asyncio.get_running_loop())
        created.append(client)
        # The old code published the latest client on the shared attribute and
        # the other thread then issued commands on it.
        limiter.redis_client = poison
        return client

    monkeypatch.setattr(module.aioredis, "from_url", from_url)

    real_eval = LoopBoundClient.eval

    async def eval_and_wait(self: LoopBoundClient, script: str, numkeys: int, *args: Any):
        self._check_loop()
        barrier.wait(timeout=2)
        return await real_eval(self, script, numkeys, *args)

    monkeypatch.setattr(LoopBoundClient, "eval", eval_and_wait)

    class TrackingLimiter(module.RedisRateLimiter):
        def __init__(self, redis_client: Any, provider_name: str, config: Any) -> None:
            # acquire() must pass the client opened on this loop, not the
            # shared attribute (which the test pins to a foreign client).
            assert redis_client is not poison
            assert redis_client is not limiter.redis_client
            assert redis_client.loop is asyncio.get_running_loop()
            super().__init__(redis_client, provider_name, config)

    monkeypatch.setattr(module, "RedisRateLimiter", TrackingLimiter)

    errors: list[BaseException] = []

    def worker() -> None:
        loop = asyncio.new_event_loop()
        try:
            asyncio.set_event_loop(loop)
            loop.run_until_complete(limiter.acquire("brave"))
        except BaseException as exc:  # noqa: BLE001 - collect and re-raise on the test thread
            errors.append(exc)
        finally:
            loop.close()
            asyncio.set_event_loop(None)

    threads = [threading.Thread(target=worker) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=5)

    assert not any(thread.is_alive() for thread in threads)
    assert errors == []
    assert poison.pings == 0
    assert poison.evals == 0
    assert len(created) == 2
    assert created[0] is not created[1]
    assert created[0].loop is not created[1].loop
    assert all(client.evals == 1 for client in created)
    assert limiter._redis_clients_by_loop[created[0].loop] is created[0]
    assert limiter._redis_clients_by_loop[created[1].loop] is created[1]


def test_same_loop_reuses_one_client_and_closed_loops_are_dropped(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import app.search.distributed_rate_limiter as module

    created: list[LoopBoundClient] = []

    def from_url(*_args: Any, **_kwargs: Any) -> LoopBoundClient:
        client = LoopBoundClient(asyncio.get_running_loop())
        created.append(client)
        return client

    monkeypatch.setattr(module.aioredis, "from_url", from_url)
    limiter = _limiter()

    loop = asyncio.new_event_loop()
    try:
        first, second = loop.run_until_complete(_open_twice(limiter))
    finally:
        loop.close()

    assert first is second
    assert len(created) == 1

    limiter._evict_closed_loop_clients()
    assert created[0].sync_closed is True
    assert list(limiter._redis_clients_by_loop.items()) == []


async def _open_twice(
    limiter: DistributedSearchRateLimiter,
) -> tuple[LoopBoundClient, LoopBoundClient]:
    first = await limiter._ensure_redis_connection()
    second = await limiter._ensure_redis_connection()
    return first, second


@pytest.mark.timeout(8)
def test_acquire_falls_back_when_the_time_budget_is_exhausted(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    import app.search.distributed_rate_limiter as module

    monkeypatch.setattr(module, "REDIS_ACQUIRE_MAX_SECONDS", 0.25)
    evals = {"count": 0}

    def from_url(*_args: Any, **_kwargs: Any) -> LoopBoundClient:
        client = LoopBoundClient(asyncio.get_running_loop())

        async def eval(script: str, numkeys: int, *args: Any) -> list[int]:
            evals["count"] += 1
            client._check_loop()
            return [0, 10_000, 1]

        client.eval = eval  # type: ignore[method-assign]
        return client

    monkeypatch.setattr(module.aioredis, "from_url", from_url)
    limiter = _limiter()

    async def run() -> None:
        await limiter.acquire("brave")

    started = time.monotonic()
    with caplog.at_level("ERROR"):
        asyncio.run(run())
    elapsed = time.monotonic() - started

    assert elapsed < 2.0
    assert evals["count"] < REDIS_ACQUIRE_MAX_RETRIES
    assert evals["count"] >= 1
    assert limiter.use_redis is False
    assert limiter._concurrent_counts["brave"] == 1
    assert any("Falling back to in-memory" in record.message for record in caplog.records)


def test_release_without_acquire_does_not_touch_redis_or_other_slots(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import app.search.distributed_rate_limiter as module

    store = {"rate_limit:brave:concurrent": "4"}
    opened: list[FakeSyncRedis] = []

    def build_sync(*_args: Any, **_kwargs: Any) -> FakeSyncRedis:
        client = FakeSyncRedis(store)
        opened.append(client)
        return client

    monkeypatch.setattr(module.redis, "Redis", build_sync)
    limiter = _limiter()
    limiter._get_provider_state("brave")
    limiter._concurrent_counts["brave"] = 3

    limiter.release("brave")

    assert store["rate_limit:brave:concurrent"] == "4"
    assert limiter._concurrent_counts["brave"] == 3
    assert opened == []


def test_only_the_acquiring_thread_releases_and_the_counter_cannot_go_negative(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import app.search.distributed_rate_limiter as module

    store = {"rate_limit:brave:concurrent": "4"}

    def from_url(*_args: Any, **_kwargs: Any) -> LoopBoundClient:
        return LoopBoundClient(asyncio.get_running_loop(), store)

    monkeypatch.setattr(module.aioredis, "from_url", from_url)
    monkeypatch.setattr(
        module.redis,
        "Redis",
        lambda *_args, **_kwargs: FakeSyncRedis(store),
    )
    limiter = _limiter()
    acquired = threading.Event()
    other_finished = threading.Event()
    errors: list[BaseException] = []

    def owner() -> None:
        loop = asyncio.new_event_loop()
        try:
            asyncio.set_event_loop(loop)
            loop.run_until_complete(limiter.acquire("brave"))
            acquired.set()
            assert other_finished.wait(timeout=2)
            # The other thread's release must leave this request's slot held.
            assert store["rate_limit:brave:concurrent"] == "5"
            limiter.release("brave")
            assert store["rate_limit:brave:concurrent"] == "4"
            limiter.release("brave")
            assert store["rate_limit:brave:concurrent"] == "4"
        except BaseException as exc:  # noqa: BLE001
            errors.append(exc)
        finally:
            loop.close()
            asyncio.set_event_loop(None)

    def other() -> None:
        try:
            assert acquired.wait(timeout=2)
            limiter.release("brave")
        except BaseException as exc:  # noqa: BLE001
            errors.append(exc)
        finally:
            other_finished.set()

    threads = [threading.Thread(target=owner), threading.Thread(target=other)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=5)

    assert not any(thread.is_alive() for thread in threads)
    assert errors == []
    assert store["rate_limit:brave:concurrent"] == "4"


def test_sync_release_floors_at_zero(monkeypatch: pytest.MonkeyPatch) -> None:
    import app.search.distributed_rate_limiter as module

    store: dict[str, str] = {}
    monkeypatch.setattr(
        module.redis,
        "Redis",
        lambda *_args, **_kwargs: FakeSyncRedis(store),
    )
    limiter = _limiter()

    limiter._release_redis_sync("brave")
    assert "rate_limit:brave:concurrent" not in store

    store["rate_limit:brave:concurrent"] = "0"
    limiter._release_redis_sync("brave")
    assert store["rate_limit:brave:concurrent"] == "0"

    store["rate_limit:brave:concurrent"] = "2"
    limiter._release_redis_sync("brave")
    assert store["rate_limit:brave:concurrent"] == "1"
    assert _RELEASE_SCRIPT_PATTERN.search(RELEASE_CONCURRENCY_SCRIPT.strip())


def test_in_memory_release_matches_acquires() -> None:
    limiter = _limiter(redis_url=None)

    async def run() -> None:
        await limiter.acquire("memory")
        assert limiter._concurrent_counts["memory"] == 1
        limiter.release("memory")
        assert limiter._concurrent_counts["memory"] == 0
        limiter.release("memory")
        assert limiter._concurrent_counts["memory"] == 0

    asyncio.run(run())
