"""Sequential and burst searches must not leak Redis clients or leases.

Adapted from the review probe. Each search thread closes its per-loop client
with aclose_loop_client() before the loop stops.
"""

from __future__ import annotations

import asyncio
import gc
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


def _clients_beyond_self(client: redis.Redis) -> int:
    listed = client.client_list()
    return len([row for row in listed if row.get("cmd") != "client|list"])


def main() -> None:
    url = probe_redis_url()
    sync = redis.Redis.from_url(url, decode_responses=True, socket_connect_timeout=2)
    sync.ping()
    sync.flushdb()
    limiter = DistributedSearchRateLimiter(
        ProviderRateLimitConfig(1000, 1000, 0.0),
        redis_url=url,
        enable_circuit_breaker=False,
    )

    def run_search() -> None:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)

        async def go() -> None:
            token = await limiter.acquire("brave")
            try:
                await asyncio.sleep(0.01)
            finally:
                limiter.release("brave", token)

        try:
            loop.run_until_complete(go())
        finally:
            try:
                loop.run_until_complete(limiter.aclose_loop_client())
            finally:
                loop.close()
                asyncio.set_event_loop(None)

    baseline = _clients_beyond_self(sync)
    sequential = 30
    for _ in range(sequential):
        thread = threading.Thread(target=run_search)
        thread.start()
        thread.join()
    gc.collect()
    time.sleep(0.3)
    after_sequential = _clients_beyond_self(sync) - baseline
    assert after_sequential <= 2, after_sequential
    assert len(limiter._redis_clients_by_loop) == 0
    assert limiter.use_redis is True
    assert sync.zcard("rate_limit:brave:leases") == 0
    assert sync.get("rate_limit:brave:concurrent") is None

    threads = [threading.Thread(target=run_search) for _ in range(20)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    gc.collect()
    time.sleep(0.3)
    after_burst = _clients_beyond_self(sync) - baseline
    assert after_burst <= 2, after_burst
    assert len(limiter._redis_clients_by_loop) == 0
    assert limiter.use_redis is True
    assert sync.zcard("rate_limit:brave:leases") == 0
    sync.close()


if __name__ == "__main__":
    main()
