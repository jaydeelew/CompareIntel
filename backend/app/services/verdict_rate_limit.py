"""In-memory rate limits for Best Response reads and writes.

Matches the link-preview limiter: a process-local window with no Redis
requirement. Writes are capped per minute and per day. Reads have a wider
per-minute budget so history restore can run without eating the write cap.
"""

from __future__ import annotations

import threading
import time

WRITES_PER_MINUTE = 30
WRITES_PER_DAY = 300
READS_PER_MINUTE = 120
READS_PER_DAY = 3000

_MINUTE = 60.0
_DAY = 86400.0
_lock = threading.Lock()
_buckets: dict[str, list[float]] = {}


def reset_verdict_rate_limits() -> None:
    """Drop every window. Tests call this between cases."""
    with _lock:
        _buckets.clear()


def check_verdict_limit(keys: list[str], *, write: bool) -> None:
    """Raise ValueError when any key is over its window.

    A passing call records one hit on each key. A rejection records nothing.
    """
    if not keys:
        return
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
