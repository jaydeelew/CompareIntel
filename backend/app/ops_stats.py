"""Cheap, read-only ops counters. No emails, names, ids, or prompts."""

from __future__ import annotations

import logging
import os
import threading
import time
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING, Any

from sqlalchemy import func, text

from .anonymous_log_exclusions import collect_anonymous_comparison_metrics
from .models import Conversation, ConversationMessage, User
from .redis_client import get_redis_client

if TYPE_CHECKING:
    from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

# A few requests per minute per IP. In-process only (each worker has its own window).
# There is no shared HTTP limiter in this app; link-preview and verdict limits are
# separate budgets and must not be reused here.
OPS_STATS_PER_MINUTE = 6
_WINDOW_SECONDS = 60.0
_MAX_BUCKETS = 1024

_REDIS_FIELDS = (
    "used_memory",
    "used_memory_peak",
    "maxmemory",
    "evicted_keys",
    "connected_clients",
)

_lock = threading.Lock()
_buckets: dict[str, list[float]] = {}


def reset_ops_stats_rate_limits() -> None:
    """Drop every in-memory window. Tests call this between cases."""
    with _lock:
        _buckets.clear()


def _evict_buckets(now: float) -> None:
    window_start = now - _WINDOW_SECONDS
    stale = [key for key, stamps in _buckets.items() if not stamps or stamps[-1] <= window_start]
    for key in stale:
        del _buckets[key]
    overflow = len(_buckets) - _MAX_BUCKETS
    if overflow <= 0:
        return
    oldest = sorted(_buckets, key=lambda key: _buckets[key][-1] if _buckets[key] else 0.0)
    for key in oldest[:overflow]:
        del _buckets[key]


def consume_ops_stats_rate_limit(client_ip: str, *, now: float | None = None) -> bool:
    """Return True when this IP is still inside the per-minute budget.

    A rejected call does not add a hit. ``now`` is seconds on a monotonic clock;
    tests pass it to move the window without sleeping.
    """
    moment = time.monotonic() if now is None else now
    window_start = moment - _WINDOW_SECONDS
    key = client_ip or "unknown"
    with _lock:
        # Half-open window: a hit exactly 60s old has expired.
        bucket = [stamp for stamp in _buckets.get(key, []) if stamp > window_start]
        if len(bucket) >= OPS_STATS_PER_MINUTE:
            _buckets[key] = bucket
            return False
        bucket.append(moment)
        _buckets[key] = bucket
        if len(_buckets) > _MAX_BUCKETS:
            _evict_buckets(moment)
        return True


def _empty_redis(error: str) -> dict[str, Any]:
    payload: dict[str, Any] = dict.fromkeys(_REDIS_FIELDS)
    payload["error"] = error
    return payload


def parse_redis_info(info: dict[str, Any] | str) -> dict[str, int | None]:
    """Pull integer INFO fields. Nested sections (keyspace) are ignored."""
    raw: dict[str, Any] = {}
    if isinstance(info, str):
        for line in info.splitlines():
            if not line or line.startswith("#") or ":" not in line:
                continue
            key, _, value = line.partition(":")
            raw[key.strip()] = value.strip()
    elif isinstance(info, dict):
        raw = {str(key): value for key, value in info.items() if not isinstance(value, dict)}
    parsed: dict[str, int | None] = {}
    for name in _REDIS_FIELDS:
        value = raw.get(name)
        if isinstance(value, bool) or value is None:
            parsed[name] = None
            continue
        try:
            parsed[name] = int(value)
        except (TypeError, ValueError):
            parsed[name] = None
    return parsed


def collect_redis_stats() -> dict[str, Any]:
    """INFO memory/clients/stats. Redis down returns null fields and an error string."""
    try:
        client = get_redis_client()
        if client is None or not client.is_available:
            return _empty_redis("redis unavailable")
        conn = client.get_sync_client()
        if conn is None:
            return _empty_redis("redis unavailable")
        info = conn.info()
    except Exception as exc:
        logger.warning("ops stats: redis info failed (%s)", type(exc).__name__)
        return _empty_redis("redis unavailable")

    try:
        parsed = parse_redis_info(info)
    except Exception as exc:
        logger.warning("ops stats: redis info parse failed (%s)", type(exc).__name__)
        return _empty_redis("redis unavailable")

    if all(parsed[name] is None for name in _REDIS_FIELDS):
        return _empty_redis("redis unavailable")
    return {**parsed, "error": None}


def database_size_bytes(db: Session) -> int | None:
    """Database size in bytes. Postgres uses pg_database_size; SQLite uses page_count * page_size."""
    dialect = db.get_bind().dialect.name
    if dialect == "postgresql":
        value = db.execute(text("SELECT pg_database_size(current_database())")).scalar()
        return int(value) if value is not None else None
    if dialect == "sqlite":
        page_count = db.execute(text("PRAGMA page_count")).scalar()
        page_size = db.execute(text("PRAGMA page_size")).scalar()
        return int(page_count or 0) * int(page_size or 0)
    return None


def _count(db: Session, model: type[Any], *, since: datetime | None = None) -> int:
    query = db.query(func.count()).select_from(model)
    if since is not None:
        query = query.filter(model.created_at >= since)
    value = query.scalar()
    return int(value or 0)


def _naive_utc_now() -> datetime:
    """users.created_at is TIMESTAMP WITHOUT TIME ZONE, stored as UTC."""
    return datetime.now(UTC).replace(tzinfo=None)


def collect_user_counts(db: Session, *, now: datetime | None = None) -> dict[str, int]:
    """Total users and signups in the last 24h / 7d.

    ``users.created_at`` is indexed (``ix_users_created_at``) so these are
    range counts, not sequential scans.
    """
    moment = now or _naive_utc_now()
    return {
        "total": _count(db, User),
        "signups_24h": _count(db, User, since=moment - timedelta(hours=24)),
        "signups_7d": _count(db, User, since=moment - timedelta(days=7)),
    }


def _app_version() -> str:
    try:
        from .main import app as fastapi_app

        version = getattr(fastapi_app, "version", None)
        if isinstance(version, str) and version:
            return version
    except Exception as exc:
        logger.warning("ops stats: app version unavailable (%s)", type(exc).__name__)
    return "1.0.0"


def _git_commit(app_version: str) -> str | None:
    commit = os.getenv("GIT_SHA", "").strip()
    if commit:
        return commit
    release = os.getenv("SENTRY_RELEASE", "").strip()
    if release and release != app_version:
        return release
    return None


def collect_ops_stats(db: Session) -> dict[str, Any]:
    """Aggregate the ops snapshot. Callers have already authenticated."""
    app_version = _app_version()
    metrics = collect_anonymous_comparison_metrics(db)
    return {
        "redis": collect_redis_stats(),
        "database": {"size_bytes": database_size_bytes(db)},
        "tables": {
            "conversations": _count(db, Conversation),
            "conversation_messages": _count(db, ConversationMessage),
        },
        "users": collect_user_counts(db),
        "anonymous_comparisons": {
            key: metrics[key]
            for key in (
                "runs_24h",
                "unique_ips_24h",
                "runs_7d",
                "unique_ips_7d",
                "runs_30d",
                "unique_ips_30d",
                "runs_all",
                "unique_ips_all",
                "unique_devices_all",
            )
        },
        "version": {
            "app": app_version,
            "git_commit": _git_commit(app_version),
            "server_time": datetime.now(UTC).isoformat(),
        },
    }
