"""Concurrent acquires must stay within the limit and must not cross event loops.

Adapted from the review probe. The concurrency key is the lease sorted set.
"""

from __future__ import annotations

import asyncio
import logging
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import redis

from app.search.distributed_rate_limiter import (  # noqa: E402
    DistributedSearchRateLimiter,
    ProviderRateLimitConfig,
)
from tests.probes.support import probe_redis_url  # noqa: E402

LEASES = "rate_limit:brave:leases"


def main() -> None:
    errors: list[str] = []

    class Handler(logging.Handler):
        def emit(self, record: logging.LogRecord) -> None:
            message = record.getMessage()
            lowered = message.lower()
            if (
                "different loop" in lowered
                or "falling back" in lowered
                or "in-memory limiter" in lowered
            ):
                errors.append(message[:160])

    log = logging.getLogger("app.search.distributed_rate_limiter")
    handler = Handler()
    log.addHandler(handler)
    url = probe_redis_url()
    sync = redis.Redis.from_url(url, decode_responses=True, socket_connect_timeout=2)
    sync.ping()
    sync.flushdb()
    limiter = DistributedSearchRateLimiter(
        ProviderRateLimitConfig(100000, 2, 0.0),
        redis_url=url,
        enable_circuit_breaker=False,
    )
    failures: list[BaseException] = []
    samples: list[int] = []
    stop = threading.Event()

    def sample() -> None:
        while not stop.is_set():
            samples.append(int(sync.zcard(LEASES)))
            time.sleep(0.005)

    def run_search() -> None:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)

        async def go() -> None:
            for _ in range(5):
                token = await limiter.acquire("brave")
                try:
                    await asyncio.sleep(0.05)
                finally:
                    limiter.release("brave", token)

        try:
            loop.run_until_complete(go())
        except BaseException as exc:  # noqa: BLE001
            failures.append(exc)
        finally:
            try:
                loop.run_until_complete(limiter.aclose_loop_client())
            finally:
                loop.close()
                asyncio.set_event_loop(None)

    sampler = threading.Thread(target=sample)
    sampler.start()
    threads = [threading.Thread(target=run_search) for _ in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    stop.set()
    sampler.join()

    try:
        assert failures == [], failures
        assert errors == [], errors
        assert limiter.use_redis is True
        assert sync.zcard(LEASES) == 0
        assert sync.get("rate_limit:brave:concurrent") is None
        assert samples, "sampler saw no lease counts"
        assert min(samples) >= 0
        assert max(samples) <= 2, max(samples)
        assert max(samples) >= 1
    finally:
        log.removeHandler(handler)
        sync.close()


if __name__ == "__main__":
    main()
