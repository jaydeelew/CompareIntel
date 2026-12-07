"""Unit tests for the distributed search rate limiter.

Covers the production failure where one web search stalled for 120s:
a shared asyncio Redis client crossed event loops, acquire retried until
the search timed out, and release decremented a slot that was never taken.
"""

import asyncio
import socket
import threading
import time
from typing import Any

import pytest
import redis.exceptions as redis_exceptions

from app.llm.streaming import WEB_FETCH_TIMEOUT_SECONDS, WEB_SEARCH_TIMEOUT_SECONDS
from app.search.distributed_rate_limiter import (
    DEFAULT_LEASE_TTL_SECONDS,
    LEASE_TTL_MARGIN_SECONDS,
    RELEASE_MAX_ATTEMPTS,
    CircuitState,
    DistributedSearchRateLimiter,
    ProviderRateLimitConfig,
    SearchBusyError,
    _is_redis_connection_failure,
    _is_redis_timeout,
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
    """Synchronous Redis client used by the thread release path.

    `failures` ZREM calls time out before any succeed. `store` stands in for
    the lease set so a test can see what a release actually removed.
    """

    def __init__(self, failures: int = 0, store: set[str] | None = None) -> None:
        self.calls: list[tuple[str, tuple[str, ...]]] = []
        self.removed: set[str] = set()
        self.failures = failures
        self.store = store

    def zrem(self, key: str, *tokens: str) -> int:
        self.calls.append((key, tokens))
        if self.failures > 0:
            self.failures -= 1
            raise redis_exceptions.TimeoutError("Timeout reading from socket")
        removed = 0
        for token in tokens:
            if token not in self.removed:
                self.removed.add(token)
                removed += 1
            if self.store is not None:
                self.store.discard(token)
        return removed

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
            assert sync.calls == []
            limiter.release("brave", token)
            assert sync.calls == [("rate_limit:brave:leases", (token,))]
            limiter.release("brave", token)
            assert sync.calls == [
                ("rate_limit:brave:leases", (token,)),
                ("rate_limit:brave:leases", (token,)),
            ]
            assert sync.removed == {token}
            assert limiter.pending_release_count() == 0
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


def _caused_by(exc: BaseException, cause: BaseException) -> BaseException:
    exc.__cause__ = cause
    return exc


@pytest.mark.parametrize(
    ("exc", "is_timeout", "is_failure"),
    [
        # asyncio.wait_for and socket timeouts are the builtin on Python 3.11+.
        (TimeoutError(), True, False),
        (redis_exceptions.TimeoutError("Timeout reading from socket"), True, False),
        (redis_exceptions.TimeoutError("Timeout connecting to server"), True, False),
        (
            _caused_by(
                redis_exceptions.ConnectionError("Error while reading from localhost:6379"),
                TimeoutError(110, "Connection timed out"),
            ),
            True,
            False,
        ),
        (
            _caused_by(
                redis_exceptions.ConnectionError("Error 111 connecting to localhost:6391."),
                ConnectionRefusedError(111, "Connection refused"),
            ),
            False,
            True,
        ),
        (ConnectionRefusedError(111, "Connection refused"), False, True),
        (ConnectionResetError(104, "Connection reset by peer"), False, True),
        (socket.gaierror(-2, "Name or service not known"), False, True),
        (RuntimeError("got Future attached to a different loop"), False, False),
    ],
)
def test_only_non_timeout_connection_errors_count_as_unreachable(
    exc: BaseException, is_timeout: bool, is_failure: bool
) -> None:
    assert _is_redis_timeout(exc) is is_timeout
    assert _is_redis_connection_failure(exc) is is_failure


@pytest.mark.timeout(10)
@pytest.mark.parametrize("warm_client", [False, True])
@pytest.mark.parametrize("slow_reply", ["hang", "redis_timeout"])
def test_slow_ping_reports_busy_and_never_uses_the_memory_limiter(
    monkeypatch: pytest.MonkeyPatch, warm_client: bool, slow_reply: str
) -> None:
    import app.search.distributed_rate_limiter as module

    monkeypatch.setattr(module, "REDIS_ACQUIRE_MAX_SECONDS", 0.6)
    monkeypatch.setattr(module, "REDIS_PING_TIMEOUT_SECONDS", 0.05)
    monkeypatch.setattr(module, "REDIS_CONNECT_PING_TIMEOUT_SECONDS", 0.05)
    monkeypatch.setattr(module, "REDIS_ACQUIRE_ERROR_BACKOFF_SECONDS", 0.05)
    state = {"slow": False, "evals": 0}

    def from_url(*_args: Any, **_kwargs: Any) -> LoopBoundClient:
        client = LoopBoundClient(asyncio.get_running_loop())

        async def ping() -> bool:
            client._check_loop()
            if state["slow"]:
                if slow_reply == "hang":
                    await asyncio.sleep(10)
                raise redis_exceptions.TimeoutError("Timeout reading from socket")
            return True

        async def eval(script: str, numkeys: int, *args: Any) -> list[Any]:
            state["evals"] += 1
            return [1, 1, 1, "ok", "0", str(time.time())]

        client.ping = ping  # type: ignore[method-assign]
        client.eval = eval  # type: ignore[method-assign]
        return client

    monkeypatch.setattr(module.aioredis, "from_url", from_url)
    limiter = _limiter()

    async def run() -> None:
        if warm_client:
            assert await limiter._ensure_redis_connection() is not None
        state["slow"] = True
        with pytest.raises(SearchBusyError):
            await limiter.acquire("brave")

    asyncio.run(run())

    assert state["evals"] == 0
    assert not limiter._redis_temporarily_down()
    assert limiter._concurrent_counts.get("brave", 0) == 0
    assert limiter._leases == {}


@pytest.mark.timeout(10)
def test_time_budget_not_a_retry_count_caps_the_wait(monkeypatch: pytest.MonkeyPatch) -> None:
    import app.search.distributed_rate_limiter as module

    monkeypatch.setattr(module, "REDIS_ACQUIRE_MAX_SECONDS", 0.5)
    monkeypatch.setattr(module, "REDIS_ACQUIRE_POLL_SECONDS", 0.001)
    evals = {"count": 0}

    def from_url(*_args: Any, **_kwargs: Any) -> LoopBoundClient:
        client = LoopBoundClient(asyncio.get_running_loop())

        async def eval(script: str, numkeys: int, *args: Any) -> list[Any]:
            evals["count"] += 1
            now = time.time()
            return [0, 1, 1, "concurrent", str(now + 30), str(now)]

        client.eval = eval  # type: ignore[method-assign]
        return client

    monkeypatch.setattr(module.aioredis, "from_url", from_url)
    limiter = _limiter()

    started = time.monotonic()
    with pytest.raises(SearchBusyError):
        asyncio.run(limiter.acquire("brave"))
    elapsed = time.monotonic() - started

    assert elapsed >= 0.45
    # The old loop stopped after 100 polls, well inside the time budget.
    assert evals["count"] > 100


@pytest.mark.timeout(10)
def test_in_memory_wait_is_capped_by_the_same_budget(monkeypatch: pytest.MonkeyPatch) -> None:
    import app.search.distributed_rate_limiter as module

    monkeypatch.setattr(module, "REDIS_ACQUIRE_MAX_SECONDS", 0.3)
    limiter = DistributedSearchRateLimiter(
        default_config=ProviderRateLimitConfig(100, 1, 0.0),
        redis_url=None,
        enable_circuit_breaker=False,
    )

    async def run() -> None:
        held = await limiter.acquire("memory")
        started = time.monotonic()
        with pytest.raises(SearchBusyError):
            await limiter.acquire("memory")
        assert 0.25 <= time.monotonic() - started < 2.0
        assert limiter._concurrent_counts["memory"] == 1
        limiter.release("memory", held)
        assert limiter._concurrent_counts["memory"] == 0

    asyncio.run(run())


@pytest.mark.timeout(10)
def test_cancelling_an_in_flight_eval_removes_its_token(monkeypatch: pytest.MonkeyPatch) -> None:
    import app.search.distributed_rate_limiter as module

    store: set[str] = set()

    def from_url(*_args: Any, **_kwargs: Any) -> LoopBoundClient:
        client = LoopBoundClient(asyncio.get_running_loop())

        async def eval(script: str, numkeys: int, *args: Any) -> list[Any]:
            # Redis ran the script, but the reply never comes back.
            store.add(args[-1])
            await asyncio.Event().wait()
            raise AssertionError("unreachable")

        client.eval = eval  # type: ignore[method-assign]
        return client

    monkeypatch.setattr(module.aioredis, "from_url", from_url)
    limiter = _limiter()
    sync = FakeSyncRedis(store=store)
    monkeypatch.setattr(limiter, "_get_sync_redis", lambda: sync)

    async def run() -> None:
        task = asyncio.create_task(limiter.acquire("brave"))
        while not store:
            await asyncio.sleep(0.01)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task

    asyncio.run(run())

    assert store == set()
    assert len(sync.calls) == 1
    assert limiter.pending_release_count() == 0
    assert limiter._leases == {}


@pytest.mark.timeout(10)
def test_token_from_a_timed_out_eval_is_removed_when_acquire_gives_up(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import app.search.distributed_rate_limiter as module

    monkeypatch.setattr(module, "REDIS_ACQUIRE_MAX_SECONDS", 0.4)
    monkeypatch.setattr(module, "REDIS_ACQUIRE_ERROR_BACKOFF_SECONDS", 0.01)
    store: set[str] = set()
    calls = {"count": 0}

    def from_url(*_args: Any, **_kwargs: Any) -> LoopBoundClient:
        client = LoopBoundClient(asyncio.get_running_loop())

        async def eval(script: str, numkeys: int, *args: Any) -> list[Any]:
            calls["count"] += 1
            if calls["count"] == 1:
                raise redis_exceptions.TimeoutError("Timeout reading from socket")
            if calls["count"] == 3:
                # The timed-out EVAL lands late, after a clean "full" reply.
                store.add(args[-1])
            now = time.time()
            return [0, 1, 1, "concurrent", str(now + 30), str(now)]

        client.eval = eval  # type: ignore[method-assign]
        return client

    monkeypatch.setattr(module.aioredis, "from_url", from_url)
    limiter = _limiter()
    sync = FakeSyncRedis(store=store)
    monkeypatch.setattr(limiter, "_get_sync_redis", lambda: sync)

    with pytest.raises(SearchBusyError):
        asyncio.run(limiter.acquire("brave"))

    assert calls["count"] >= 3
    assert store == set()
    assert not limiter._redis_temporarily_down()
    assert limiter.pending_release_count() == 0


def test_release_retries_a_failed_zrem(monkeypatch: pytest.MonkeyPatch) -> None:
    import app.search.distributed_rate_limiter as module

    monkeypatch.setattr(module, "RELEASE_RETRY_BACKOFF_SECONDS", 0.01)
    limiter = _limiter()
    sync = FakeSyncRedis(failures=1)
    monkeypatch.setattr(limiter, "_get_sync_redis", lambda: sync)
    limiter._remember_lease("lease-1", "brave", "redis")

    limiter.release("brave", "lease-1")

    assert sync.calls == [
        ("rate_limit:brave:leases", ("lease-1",)),
        ("rate_limit:brave:leases", ("lease-1",)),
    ]
    assert sync.removed == {"lease-1"}
    assert limiter.pending_release_count() == 0


def test_a_release_that_keeps_failing_is_queued_and_sent_first_next_time(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import app.search.distributed_rate_limiter as module

    monkeypatch.setattr(module, "RELEASE_RETRY_BACKOFF_SECONDS", 0.01)
    limiter = _limiter()
    sync = FakeSyncRedis(failures=RELEASE_MAX_ATTEMPTS)
    monkeypatch.setattr(limiter, "_get_sync_redis", lambda: sync)
    limiter._remember_lease("lost", "brave", "redis")

    limiter.release("brave", "lost")

    assert len(sync.calls) == RELEASE_MAX_ATTEMPTS
    assert sync.removed == set()
    assert limiter.pending_release_count() == 1
    assert limiter.get_stats()["pending_lease_releases"] == 1

    limiter._remember_lease("next", "brave", "redis")
    limiter.release("brave", "next")

    assert sync.calls[-1] == ("rate_limit:brave:leases", ("lost", "next"))
    assert sync.removed == {"lost", "next"}
    assert limiter.pending_release_count() == 0

    limiter.release("brave", "lost")
    assert sync.calls[-1] == ("rate_limit:brave:leases", ("lost",))
    assert limiter.pending_release_count() == 0


def test_a_memory_release_also_sends_queued_redis_releases(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    limiter = _limiter()
    sync = FakeSyncRedis()
    monkeypatch.setattr(limiter, "_get_sync_redis", lambda: sync)
    limiter._queue_release("brave", "lost")
    limiter._get_provider_state("brave")
    limiter._concurrent_counts["brave"] = 1
    limiter._memory_tokens["brave"] = {"memory-lease"}
    limiter._remember_lease("memory-lease", "brave", "memory")

    limiter.release("brave", "memory-lease")

    assert sync.calls == [("rate_limit:brave:leases", ("lost",))]
    assert limiter.pending_release_count() == 0
    assert limiter._concurrent_counts["brave"] == 0


def test_next_acquire_sends_queued_releases_before_its_eval(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import app.search.distributed_rate_limiter as module

    events: list[tuple[Any, ...]] = []

    def from_url(*_args: Any, **_kwargs: Any) -> LoopBoundClient:
        client = LoopBoundClient(asyncio.get_running_loop())

        async def zrem(key: str, *tokens: str) -> int:
            client._check_loop()
            events.append(("zrem", key, tokens))
            return len(tokens)

        async def eval(script: str, numkeys: int, *args: Any) -> list[Any]:
            client._check_loop()
            events.append(("eval", args[-1]))
            return [1, 1, 1, "ok", "0", str(time.time())]

        client.zrem = zrem  # type: ignore[attr-defined]
        client.eval = eval  # type: ignore[method-assign]
        return client

    monkeypatch.setattr(module.aioredis, "from_url", from_url)
    limiter = _limiter()
    limiter._queue_release("brave", "lost-search")
    limiter._queue_release("default", "lost-fetch")

    token = asyncio.run(limiter.acquire("brave"))

    assert events == [
        ("zrem", "rate_limit:brave:leases", ("lost-search",)),
        ("zrem", "rate_limit:default:leases", ("lost-fetch",)),
        ("eval", token),
    ]
    assert limiter.pending_release_count() == 0


def test_queued_release_is_dropped_once_the_lease_has_expired() -> None:
    limiter = _limiter()
    limiter._queue_release("brave", "old")
    limiter._pending_releases["old"] = ("brave", time.monotonic() - 1.0)

    assert limiter._pending_release_batches() == {}
    assert limiter.pending_release_count() == 0


def test_busy_message_does_not_read_as_a_provider_rate_limit() -> None:
    message = str(SearchBusyError("brave"))
    assert message.startswith("Search busy for brave")
    assert "rate limit" not in message.lower()
