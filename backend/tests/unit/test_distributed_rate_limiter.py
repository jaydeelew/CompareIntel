"""Unit tests for the distributed search rate limiter.

Covers the production failure where one web search stalled for 120s:
a shared asyncio Redis client crossed event loops, acquire retried until
the search timed out, and release decremented a slot that was never taken.
"""

import asyncio
import threading
import time
from typing import Any

import pytest

from app.llm.streaming import WEB_FETCH_TIMEOUT_SECONDS, WEB_SEARCH_TIMEOUT_SECONDS
from app.search.distributed_rate_limiter import (
    DEFAULT_LEASE_TTL_SECONDS,
    LEASE_TTL_MARGIN_SECONDS,
    REDIS_ACQUIRE_MAX_RETRIES,
    CircuitState,
    DistributedSearchRateLimiter,
    ProviderRateLimitConfig,
    SearchBusyError,
)

pytestmark = pytest.mark.unit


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

    def __init__(self, loop: asyncio.AbstractEventLoop, store: dict[str, Any] | None = None):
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
        if self.store is not None and "ZADD" in script:
            self.store.setdefault("leases", set()).add(args[-1])
            return [1, 1, len(self.store["leases"])]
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

    def __init__(self) -> None:
        self.evals: list[tuple[str, str]] = []
        self.removed: set[str] = set()

    def eval(self, script: str, numkeys: int, key: str, token: str) -> int:
        assert "ZREM" in script
        self.evals.append((key, token))
        if token in self.removed:
            return 0
        self.removed.add(token)
        return 1

    def close(self) -> None:
        return None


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
        assert first is second
        assert len(created) == 1
        loop.run_until_complete(limiter.aclose_loop_client())
    finally:
        loop.close()

    assert created[0].sync_closed is True
    assert list(limiter._redis_clients_by_loop.items()) == []

    limiter._redis_clients_by_loop[loop] = created[0]
    limiter._evict_closed_loop_clients()
    assert list(limiter._redis_clients_by_loop.items()) == []


async def _open_twice(
    limiter: DistributedSearchRateLimiter,
) -> tuple[LoopBoundClient, LoopBoundClient]:
    first = await limiter._ensure_redis_connection()
    second = await limiter._ensure_redis_connection()
    return first, second


@pytest.mark.timeout(8)
def test_acquire_time_budget_raises_search_busy_without_bypass(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import app.search.distributed_rate_limiter as module

    monkeypatch.setattr(module, "REDIS_ACQUIRE_MAX_SECONDS", 0.25)
    evals = {"count": 0}

    def from_url(*_args: Any, **_kwargs: Any) -> LoopBoundClient:
        client = LoopBoundClient(asyncio.get_running_loop())

        async def eval(script: str, numkeys: int, *args: Any) -> list[int]:
            evals["count"] += 1
            client._check_loop()
            return [0, 10_000, 1, "minute", 0]

        client.eval = eval  # type: ignore[method-assign]
        return client

    monkeypatch.setattr(module.aioredis, "from_url", from_url)
    limiter = _limiter()

    async def run() -> None:
        await limiter.acquire("brave")

    started = time.monotonic()
    with pytest.raises(SearchBusyError, match="Search busy"):
        asyncio.run(run())
    elapsed = time.monotonic() - started

    assert elapsed < 2.0
    assert evals["count"] < REDIS_ACQUIRE_MAX_RETRIES
    assert evals["count"] >= 1
    assert limiter.use_redis is True
    assert not limiter._redis_temporarily_down()
    assert limiter._concurrent_counts.get("brave", 0) == 0


def test_release_without_acquire_does_not_touch_redis_or_other_slots(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import app.search.distributed_rate_limiter as module

    opened: list[FakeSyncRedis] = []

    def from_url(*_args: Any, **_kwargs: Any) -> FakeSyncRedis:
        client = FakeSyncRedis()
        opened.append(client)
        return client

    monkeypatch.setattr(module.redis.Redis, "from_url", from_url)
    limiter = _limiter()
    limiter._get_provider_state("brave")
    limiter._concurrent_counts["brave"] = 3

    limiter.release("brave")

    assert limiter._concurrent_counts["brave"] == 3
    assert opened == []


def test_only_the_acquiring_thread_releases_and_a_second_release_is_idempotent(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import app.search.distributed_rate_limiter as module

    sync = FakeSyncRedis()

    def from_url(*_args: Any, **_kwargs: Any) -> LoopBoundClient:
        return LoopBoundClient(asyncio.get_running_loop())

    monkeypatch.setattr(module.aioredis, "from_url", from_url)
    limiter = _limiter()
    monkeypatch.setattr(limiter, "_get_sync_redis", lambda: sync)
    acquired = threading.Event()
    other_finished = threading.Event()
    errors: list[BaseException] = []
    tokens: list[str] = []

    def owner() -> None:
        loop = asyncio.new_event_loop()
        try:
            asyncio.set_event_loop(loop)
            token = loop.run_until_complete(limiter.acquire("brave"))
            tokens.append(token)
            acquired.set()
            assert other_finished.wait(timeout=2)
            assert sync.evals == []
            limiter.release("brave", token)
            assert sync.evals == [("rate_limit:brave:leases", token)]
            limiter.release("brave", token)
            assert sync.evals == [
                ("rate_limit:brave:leases", token),
                ("rate_limit:brave:leases", token),
            ]
            assert sync.removed == {token}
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
    assert len(tokens) == 1


def test_sync_client_preserves_auth_and_tls_url() -> None:
    url = "rediss://alice:s3cret@redis.example:6380/3"
    limiter = DistributedSearchRateLimiter(
        default_config=_config(),
        redis_url=url,
        enable_circuit_breaker=False,
    )
    client = limiter._get_sync_redis()
    try:
        assert limiter._get_sync_redis() is client
        pool = client.connection_pool
        assert pool.connection_kwargs["username"] == "alice"
        assert pool.connection_kwargs["password"] == "s3cret"
        assert pool.connection_kwargs["host"] == "redis.example"
        assert pool.connection_kwargs["port"] == 6380
        assert pool.connection_kwargs["db"] == 3
        assert pool.connection_class.__name__ == "SSLConnection"
        assert pool.max_connections == 1
        assert type(pool).__name__ == "BlockingConnectionPool"
    finally:
        client.close()


def test_default_lease_ttl_exceeds_search_timeout() -> None:
    """90s is shorter than the 120s search timeout, so the default is the safe floor."""
    floor = WEB_SEARCH_TIMEOUT_SECONDS + WEB_FETCH_TIMEOUT_SECONDS + LEASE_TTL_MARGIN_SECONDS
    assert floor > 90.0
    assert DEFAULT_LEASE_TTL_SECONDS == floor
    assert DEFAULT_LEASE_TTL_SECONDS > WEB_SEARCH_TIMEOUT_SECONDS
    config = ProviderRateLimitConfig(
        max_requests_per_minute=3,
        max_concurrent=2,
        delay_between_requests=0.0,
    )
    assert config.lease_ttl_seconds == DEFAULT_LEASE_TTL_SECONDS


def test_in_memory_release_matches_acquires() -> None:
    limiter = _limiter(redis_url=None)

    async def run() -> None:
        token = await limiter.acquire("memory")
        assert limiter._concurrent_counts["memory"] == 1
        limiter.release("memory", token)
        assert limiter._concurrent_counts["memory"] == 0
        limiter.release("memory", token)
        assert limiter._concurrent_counts["memory"] == 0

    asyncio.run(run())


def test_connection_failure_uses_memory_then_retries_redis_after_cooldown(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import app.search.distributed_rate_limiter as module

    state = {"fail_ping": True}
    evals = {"count": 0}

    def from_url(*_args: Any, **_kwargs: Any) -> LoopBoundClient:
        client = LoopBoundClient(asyncio.get_running_loop())

        async def ping() -> bool:
            client._check_loop()
            if state["fail_ping"]:
                raise ConnectionError("redis refused")
            client.pings += 1
            return True

        async def eval(script: str, numkeys: int, *args: Any) -> list[int]:
            client._check_loop()
            evals["count"] += 1
            return [1, 1, 1, "ok", 0]

        client.ping = ping  # type: ignore[method-assign]
        client.eval = eval  # type: ignore[method-assign]
        return client

    monkeypatch.setattr(module.aioredis, "from_url", from_url)
    limiter = _limiter()

    async def run() -> None:
        token = await limiter.acquire("brave")
        assert limiter.use_redis is True
        assert limiter._redis_temporarily_down()
        assert limiter._concurrent_counts["brave"] == 1
        limiter.release("brave", token)
        assert limiter._concurrent_counts["brave"] == 0

        state["fail_ping"] = False
        token = await limiter.acquire("brave")
        assert limiter._concurrent_counts["brave"] == 1
        assert evals["count"] == 0
        limiter.release("brave", token)

        limiter._redis_cooldown_until = 0.0
        token = await limiter.acquire("brave")
        assert limiter._concurrent_counts["brave"] == 0
        assert evals["count"] == 1
        assert limiter.use_redis is True
        limiter.release("brave", token)

    asyncio.run(run())


def test_mutating_clients_do_not_retry_on_timeout() -> None:
    limiter = _limiter()
    assert limiter._redis_client_kwargs()["retry_on_timeout"] is False


def test_search_busy_does_not_open_the_circuit_breaker(monkeypatch: pytest.MonkeyPatch) -> None:
    import app.search.distributed_rate_limiter as module

    monkeypatch.setattr(module, "REDIS_ACQUIRE_MAX_SECONDS", 0.2)

    def from_url(*_args: Any, **_kwargs: Any) -> LoopBoundClient:
        client = LoopBoundClient(asyncio.get_running_loop())

        async def eval(script: str, numkeys: int, *args: Any) -> list[int]:
            client._check_loop()
            return [0, 1, 2, "concurrent", time.time() + 30]

        client.eval = eval  # type: ignore[method-assign]
        return client

    monkeypatch.setattr(module.aioredis, "from_url", from_url)
    limiter = DistributedSearchRateLimiter(
        default_config=_config(),
        redis_url="redis://localhost:6379/0",
        enable_circuit_breaker=True,
    )

    with pytest.raises(SearchBusyError):
        asyncio.run(limiter.acquire("brave"))

    breaker = limiter._circuit_breakers["brave"]
    assert breaker.failure_count == 0
    assert breaker.state == CircuitState.CLOSED


def test_memory_slot_context_manager_releases() -> None:
    limiter = _limiter(redis_url=None)

    async def run() -> None:
        async with limiter.slot("memory") as token:
            assert token
            assert limiter._concurrent_counts["memory"] == 1
        assert limiter._concurrent_counts["memory"] == 0

    asyncio.run(run())
