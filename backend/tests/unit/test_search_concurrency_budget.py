"""Parallel model searches must share the search budget without a false busy.

A 2-model comparison used to hit SearchBusyError because the minute cap was 3
and the acquire wait was 10s. Two models that each search twice need 4 requests
in the same minute. The 4th waited for the 60s bucket to roll and gave up.
"""

import asyncio

import pytest

from app.config.settings import Settings
from app.search.distributed_rate_limiter import (
    DEFAULT_LEASE_TTL_SECONDS,
    REDIS_ACQUIRE_MAX_SECONDS,
    DistributedSearchRateLimiter,
    ProviderRateLimitConfig,
    SearchBusyError,
)

pytestmark = pytest.mark.unit


def _limiter(
    *,
    per_minute: int,
    concurrent: int,
    delay: float = 0.0,
) -> DistributedSearchRateLimiter:
    return DistributedSearchRateLimiter(
        default_config=ProviderRateLimitConfig(
            max_requests_per_minute=per_minute,
            max_concurrent=concurrent,
            delay_between_requests=delay,
        ),
        redis_url=None,
        enable_circuit_breaker=False,
    )


async def _search_round(
    limiter: DistributedSearchRateLimiter,
    searches: int,
    hold_seconds: float,
) -> int:
    """One model: acquire, hold the lease for the provider call, release."""
    completed = 0
    for _ in range(searches):
        token = await limiter.acquire("brave")
        try:
            if hold_seconds:
                await asyncio.sleep(hold_seconds)
        finally:
            limiter.release("brave", token)
        completed += 1
    return completed


def test_default_budget_covers_a_four_model_compare_and_keeps_the_lease() -> None:
    fields = Settings.model_fields
    assert fields["search_rate_limit_per_minute"].default == 20
    assert fields["search_max_concurrent"].default == 4
    assert fields["search_delay_between_requests"].default == 1.0
    # Long enough for one peer search. Still fails closed before a hung call
    # is allowed to skip the limiter. Lease TTL is unchanged on purpose.
    assert REDIS_ACQUIRE_MAX_SECONDS == 25.0
    assert REDIS_ACQUIRE_MAX_SECONDS > 10.0
    assert DEFAULT_LEASE_TTL_SECONDS >= 155.0
    # Two workers in memory stay under Brave's free-plan ~60 requests/minute.
    assert fields["search_rate_limit_per_minute"].default * 2 <= 60
    # 4 models × 3 searches fits in the minute cap.
    assert 4 * 3 <= fields["search_rate_limit_per_minute"].default


@pytest.mark.timeout(10)
def test_two_models_each_searching_twice_all_acquire() -> None:
    limiter = _limiter(per_minute=20, concurrent=4)

    async def run() -> list[int]:
        return list(
            await asyncio.gather(
                _search_round(limiter, 2, 0.02),
                _search_round(limiter, 2, 0.02),
            )
        )

    assert asyncio.run(run()) == [2, 2]
    assert limiter._concurrent_counts.get("brave", 0) == 0
    assert len(limiter._request_times["brave"]) == 4


@pytest.mark.timeout(10)
def test_four_models_can_search_at_once() -> None:
    limiter = _limiter(per_minute=20, concurrent=4)

    async def one() -> str:
        token = await limiter.acquire("brave")
        try:
            await asyncio.sleep(0.05)
        finally:
            limiter.release("brave", token)
        return "ok"

    async def run() -> list[str]:
        return list(await asyncio.gather(*[one() for _ in range(4)]))

    assert asyncio.run(run()) == ["ok", "ok", "ok", "ok"]
    assert limiter._concurrent_counts.get("brave", 0) == 0


@pytest.mark.timeout(10)
def test_legacy_bucket_rejects_the_third_search_of_a_two_model_compare(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Old default: 3/min bursts 2 tokens and refills one every 20s.

    Two models that each search once consume the burst. Each model's second
    search waits ~20s. A short acquire budget (the old one was 10s) raises
    SearchBusyError. The log text still says "search slots".
    """
    import app.search.distributed_rate_limiter as module

    monkeypatch.setattr(module, "REDIS_ACQUIRE_MAX_SECONDS", 0.35)
    limiter = _limiter(per_minute=3, concurrent=2)
    config = limiter._get_provider_config("brave")
    assert config.bucket_capacity == 2
    assert config.refill_rate == pytest.approx(3 / 60)

    async def one_model() -> str:
        try:
            await _search_round(limiter, 2, 0.02)
        except SearchBusyError as exc:
            assert "search slots" in str(exc).lower()
            return "busy"
        return "ok"

    async def run() -> list[str]:
        return list(await asyncio.gather(one_model(), one_model()))

    assert asyncio.run(run()) == ["busy", "busy"]
    assert len(limiter._request_times["brave"]) == 2
    assert limiter._concurrent_counts["brave"] == 0


@pytest.mark.timeout(10)
def test_minute_window_rejects_the_search_past_the_cap_when_the_bucket_is_open(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The per-minute window is a second gate, behind the token bucket."""
    import app.search.distributed_rate_limiter as module

    monkeypatch.setattr(module, "REDIS_ACQUIRE_MAX_SECONDS", 0.25)
    limiter = DistributedSearchRateLimiter(
        default_config=ProviderRateLimitConfig(
            max_requests_per_minute=3,
            max_concurrent=4,
            delay_between_requests=0.0,
            bucket_capacity=100,
            refill_rate=100.0,
        ),
        redis_url=None,
        enable_circuit_breaker=False,
    )

    async def one_model() -> str:
        try:
            await _search_round(limiter, 2, 0.0)
        except SearchBusyError:
            return "busy"
        return "ok"

    async def run() -> list[str]:
        return list(await asyncio.gather(one_model(), one_model()))

    results = asyncio.run(run())
    assert results.count("busy") == 1
    assert results.count("ok") == 1
    assert len(limiter._request_times["brave"]) == 3
    assert limiter._concurrent_counts["brave"] == 0


@pytest.mark.timeout(10)
def test_two_slots_cannot_cover_four_simultaneous_searches(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import app.search.distributed_rate_limiter as module

    monkeypatch.setattr(module, "REDIS_ACQUIRE_MAX_SECONDS", 0.2)
    limiter = _limiter(per_minute=20, concurrent=2)

    async def one() -> str:
        try:
            token = await limiter.acquire("brave")
        except SearchBusyError:
            return "busy"
        try:
            await asyncio.sleep(0.5)
        finally:
            limiter.release("brave", token)
        return "ok"

    async def run() -> list[str]:
        return list(await asyncio.gather(*[one() for _ in range(4)]))

    results = asyncio.run(run())
    assert results.count("ok") == 2
    assert results.count("busy") == 2
    assert limiter._concurrent_counts["brave"] == 0


@pytest.mark.timeout(10)
def test_waiter_gets_a_slot_when_the_peer_releases_inside_the_budget(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import app.search.distributed_rate_limiter as module

    monkeypatch.setattr(module, "REDIS_ACQUIRE_MAX_SECONDS", 0.4)
    limiter = _limiter(per_minute=20, concurrent=1)

    async def succeeds() -> None:
        holder = await limiter.acquire("brave")
        waiter = asyncio.create_task(limiter.acquire("brave"))
        await asyncio.sleep(0.05)
        assert not waiter.done()
        limiter.release("brave", holder)
        token = await asyncio.wait_for(waiter, timeout=1.0)
        limiter.release("brave", token)
        assert limiter._concurrent_counts["brave"] == 0

    asyncio.run(succeeds())


@pytest.mark.timeout(10)
def test_waiter_fails_closed_when_the_peer_holds_past_the_budget(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import app.search.distributed_rate_limiter as module

    monkeypatch.setattr(module, "REDIS_ACQUIRE_MAX_SECONDS", 0.2)
    limiter = _limiter(per_minute=20, concurrent=1)

    async def fails_closed() -> None:
        holder = await limiter.acquire("brave")

        async def release_later() -> None:
            await asyncio.sleep(0.6)
            limiter.release("brave", holder)

        release_task = asyncio.create_task(release_later())
        with pytest.raises(SearchBusyError):
            await limiter.acquire("brave")
        await release_task
        assert limiter._concurrent_counts["brave"] == 0

    asyncio.run(fails_closed())
