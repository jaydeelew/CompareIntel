# Backend optimization notes

This is the Phase 5 write-up of four backend changes, with the behavior that is actually in the tree called out. The percentage improvements in the original note were expectations. They were not re-measured for this refresh.

## Current behavior

| Area | What the code does now |
| --- | --- |
| Conversation list | `get_conversations()` in `backend/app/routers/api/conversations.py` loads conversations, then one grouped `count()` of messages. It is not one count query per row. |
| Indexes | Migrations index `conversations.user_id` and `conversations.created_at` separately, and `conversation_messages.conversation_id`. There is no composite `(user_id, created_at)` index. |
| Cache | `backend/app/cache.py` caches AppSettings for 5 minutes, the model list for 1 hour (dropped when the registry mtime changes), and a user row for 1 minute. Redis is used when it is enabled. Otherwise the same TTLs sit in process memory. |
| Profiling | `ProfilingMiddleware` is registered in `backend/app/main.py`. It sets `X-Process-Time`. It logs `Slow request:` above 1 second and `VERY SLOW REQUEST:` above 3 seconds. `/health` and `/` are skipped. |
| Postgres pool | Defaults in `backend/app/config/settings.py`: `pool_size` 5, `max_overflow` 10, `pool_timeout` 30, `pool_recycle` 3600, `pool_pre_ping` true. Override with `DB_POOL_*`. With 2 workers that is 30 connections per replica. |
| SQLite | `NullPool` (no pool). `check_same_thread` is false, the lock timeout is 20 seconds, and each connection sets foreign keys and WAL. Pool settings are ignored. |

The older note's `pool_size=10` and `max_overflow=20`, the `backend/app/routers/api.py` path, and the SQLite `pool_pre_ping` line do not match this code. User caching is implemented. It is not a future stub. Redis is already the shared cache for more than one worker. See [SCALING_ASSUMPTIONS.md](./SCALING_ASSUMPTIONS.md).

## What was changed

### Conversation message counts

The list endpoint used to count messages once per conversation. It now runs the conversation query and one aggregated count. That is still the shape of `get_conversations()`.

### Cache helpers

```python
from app.cache import (
    get_cached_app_settings,
    invalidate_app_settings_cache,
    get_cached_models,
    get_cached_user,
    invalidate_user_cache,
)

settings = get_cached_app_settings(lambda: db.query(AppSettings).first())
invalidate_app_settings_cache()
invalidate_user_cache(user_id)
```

Call the invalidate helpers after a write. A process restart drops the in-memory copy. Redis keeps its keys until the TTL.

AppSettings goes through this cache for the anonymous mock-mode check (development compare-stream, and `GET /anonymous-mock-mode-status` when `ENVIRONMENT=development`) and for admin settings. It is not wrapped around every compare. Outside development, `/anonymous-mock-mode-status` returns `anonymous_mock_mode_enabled: false` without reading the cache. The model list cache is `get_cached_models` on the models endpoint in `backend/app/routers/api/core.py`.

### Profiling

The middleware is on for every request that is not skipped. Look for the two log lines above. The original note's "~0.1 ms overhead" was an estimate, not a measurement in this repo.

### Pooling

Postgres uses the settings above (`backend/app/database.py`). Size the pool with:

```
workers × (pool_size + max_overflow) × replicas ≤ database connection limit
```

Examples are in [SCALING_ASSUMPTIONS.md](./SCALING_ASSUMPTIONS.md#database-connection-pooling).

## Expectations from the original note

These were the hoped-for effects. They are not a current benchmark:

- Fewer settings and model-list queries because of the TTLs.
- A shorter `/conversations` response when a user has many conversations, because the per-row counts went away.
- Less connection setup on Postgres because of the pool.

## Checking it

1. Set `echo=True` on the engine in `database.py` temporarily and count SQL lines for `GET /api/conversations`.
2. The `cached` decorator logs `Cache hit` and `Cache miss`. The AppSettings, model, and user helpers do not log each hit. Redis hits log `Cache hit (Redis)`.
3. Read `X-Process-Time` and the slow-request log lines.

## What is already done, and what is not

Redis shared cache, anonymous rate limits, and search rate limits are in the tree. They fall back to memory when Redis is off. Read replicas, a second cache of conversation summaries, and adaptive OpenRouter batching are not implemented.
