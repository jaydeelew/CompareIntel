"""Rate limits for Best Response reads and writes.

Uses Redis fixed windows when REDIS_ENABLED and a client is available.
Otherwise a process-local window is used, capped so the key map cannot grow
without bound. Writes are capped per minute and per day. Reads have a wider
budget so history restore does not eat the write cap. A rejection records
nothing.
"""

from __future__ import annotations

import logging
import threading
import time

from ..config.settings import settings

logger = logging.getLogger(__name__)

WRITES_PER_MINUTE = 30
WRITES_PER_DAY = 300
READS_PER_MINUTE = 120
READS_PER_DAY = 3000

_MINUTE = 60.0
_DAY = 86400.0
_MAX_BUCKETS = 4096
_lock = threading.Lock()
_buckets: dict[str, list[float]] = {}

# Check every key, then increment. A rejected call leaves the counters unchanged.
_REDIS_SCRIPT = """
local per_minute = tonumber(ARGV[1])
local per_day = tonumber(ARGV[2])
local minute_ttl = tonumber(ARGV[3])
local day_ttl = tonumber(ARGV[4])
local pairs = #KEYS / 2
for i = 1, pairs do
  local minute = tonumber(redis.call('GET', KEYS[i * 2 - 1]) or '0')
  local day = tonumber(redis.call('GET', KEYS[i * 2]) or '0')
  if minute >= per_minute or day >= per_day then
    return 0
  end
end
for i = 1, pairs do
  local minute_count = redis.call('INCR', KEYS[i * 2 - 1])
  local day_count = redis.call('INCR', KEYS[i * 2])
  if minute_count == 1 then
    redis.call('EXPIRE', KEYS[i * 2 - 1], minute_ttl)
  end
  if day_count == 1 then
    redis.call('EXPIRE', KEYS[i * 2], day_ttl)
  end
end
return 1
"""


def reset_verdict_rate_limits() -> None:
    """Drop every in-memory window. Tests call this between cases."""
    with _lock:
        _buckets.clear()


def _evict_buckets(now: float) -> None:
    """Drop expired windows, then the oldest keys, until the map fits."""
    day_start = now - _DAY
    expired = [
        key for key, stamps in _buckets.items() if not any(stamp >= day_start for stamp in stamps)
    ]
    for key in expired:
        del _buckets[key]
    overflow = len(_buckets) - _MAX_BUCKETS
    if overflow <= 0:
        return
    oldest = sorted(_buckets, key=lambda key: _buckets[key][-1] if _buckets[key] else 0)
    for key in oldest[:overflow]:
        del _buckets[key]


def _memory_allow(keys: list[str], *, write: bool) -> None:
    now = time.time()
    prefix = "w" if write else "r"
    per_minute = WRITES_PER_MINUTE if write else READS_PER_MINUTE
    per_day = WRITES_PER_DAY if write else READS_PER_DAY
    minute_start = now - _MINUTE
    day_start = now - _DAY

    with _lock:
        snapshots: list[tuple[str, list[float]]] = []
        for key in keys:
            bucket_key = f"{prefix}:{key}"
            bucket = [stamp for stamp in _buckets.get(bucket_key, []) if stamp >= day_start]
            minute_hits = sum(1 for stamp in bucket if stamp >= minute_start)
            if minute_hits >= per_minute or len(bucket) >= per_day:
                raise ValueError("rate_limit")
            snapshots.append((bucket_key, bucket))
        for bucket_key, bucket in snapshots:
            bucket.append(now)
            _buckets[bucket_key] = bucket
        if len(_buckets) > _MAX_BUCKETS:
            _evict_buckets(now)


def _redis_allow(keys: list[str], *, write: bool) -> bool:
    """Return True when Redis recorded the hit. False when a window is full."""
    from ..redis_client import get_redis_client

    client = get_redis_client()
    if client is None or not client.is_available:
        raise RuntimeError("redis unavailable")
    conn = client.get_sync_client()
    if conn is None:
        raise RuntimeError("redis unavailable")

    now = time.time()
    prefix = "w" if write else "r"
    per_minute = WRITES_PER_MINUTE if write else READS_PER_MINUTE
    per_day = WRITES_PER_DAY if write else READS_PER_DAY
    minute_id = int(now // _MINUTE)
    day_id = int(now // _DAY)
    redis_keys: list[str] = []
    for key in keys:
        redis_keys.append(f"verdict:{prefix}:m:{minute_id}:{key}")
        redis_keys.append(f"verdict:{prefix}:d:{day_id}:{key}")
    allowed = conn.eval(
        _REDIS_SCRIPT,
        len(redis_keys),
        *redis_keys,
        per_minute,
        per_day,
        120,
        90_000,
    )
    return int(allowed) == 1


def check_verdict_limit(keys: list[str], *, write: bool) -> None:
    """Raise ValueError when any key is over its window.

    A passing call records one hit on each key. A rejection records nothing.
    Redis is used when it is enabled and reachable. Any Redis error falls
    back to the in-memory window.
    """
    if not keys:
        return
    if settings.redis_enabled:
        try:
            if _redis_allow(keys, write=write):
                return
            raise ValueError("rate_limit")
        except ValueError:
            raise
        except Exception:
            logger.warning("Verdict rate limit fell back to memory", exc_info=True)
    _memory_allow(keys, write=write)
