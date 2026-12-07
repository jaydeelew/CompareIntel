"""Shared Redis URL for the rate-limiter probes."""

import os
from urllib.parse import urlsplit, urlunsplit


def probe_redis_url() -> str:
    """DB 14 on the CI Redis, so probes can flushdb without touching db 15."""
    raw = os.environ.get("TEST_REDIS_URL", "redis://127.0.0.1:6379/15")
    parts = urlsplit(raw)
    return urlunsplit(parts._replace(path="/14"))
