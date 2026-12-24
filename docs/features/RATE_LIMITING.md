# Rate Limiting and Launch Caps

CompareIntel limits two different kinds of traffic:

1. **User compares** (OpenRouter spend) — credits, models-per-compare, IP/fingerprint identity, and the global spend cap.
2. **Search API calls** (Brave today; the limiter is provider-aware) — with Redis, one shared per-minute budget and a concurrency limit. `bucket_capacity` and `refill_rate` apply only to the in-memory fallback. Without Redis, each worker has its own limiter so workers do not stampede the search provider.

This page is the reviewed source of truth for anonymous/free-tier compare limits (issue #39, building on #21). Spend-cap operations live in [OPENROUTER_SPEND_CAP.md](../ops/OPENROUTER_SPEND_CAP.md).

---

## Compare limits (per user / per IP)

Usage is **credit-based**. There is no separate daily “number of Compare clicks” counter: a compare that uses more models or more expensive models burns more credits. Output length is also capped per request (`OPENROUTER_MAX_OUTPUT_TOKENS`, default 16384).

### Anonymous / unregistered

| Limit | Value | How it is keyed |
|-------|--------|-----------------|
| Daily credits | 50 | Resets on the client timezone day |
| Models per compare | 3 (`ANONYMOUS_MODEL_LIMIT`) | Request body |
| Identity | Client IP, and browser fingerprint when the client sends one | Redis keys `rate_limit:anon:ip:{addr}` and `rate_limit:anon:fp:{fingerprint}`. With a fingerprint, the compare runs only when **both** buckets still have credits, and the balance shown is the smaller of the two. With no fingerprint, only the IP bucket is checked. |
| Global OpenRouter USD | `OPENROUTER_DAILY_SPEND_CAP_USD` | Shared across all free/anonymous traffic |

Anonymous image models that are **not** on the unregistered allow-list are rejected with HTTP 402 (sign-up wall). Image models on that allow-list can run without an account. Registered free users may use image models within daily credits and the 3-model cap. See [IMAGE_GENERATION.md](./IMAGE_GENERATION.md#tier-limits).

### Registered free

| Limit | Value | How it is keyed |
|-------|--------|-----------------|
| Daily credits | 100 | User row; timezone-local day |
| Models per compare | 3 | Same as anonymous |
| Identity | Authenticated user id | Database, not IP |
| Global OpenRouter USD | same free/global cap | Redis spend keys |

Free users cannot enable metered overage.

### Paid tiers

Paid users keep their monthly credit pools and models-per-compare (6 / 6 / 9 / 12). They are **not** blocked by the free OpenRouter spend cap unless `OPENROUTER_PAID_*_SPEND_CAP_USD` is set.

Credit tables: [CREDIT_SYSTEM.md](./CREDIT_SYSTEM.md). Constants: `backend/app/config/constants.py`.

### Redis vs in-memory (#21)

Anonymous credit counters use Redis when `REDIS_ENABLED=true` so all Gunicorn workers share one budget. If Redis is down, the app falls back to per-worker memory for **credits**. The **spend cap** does the opposite when `openrouter_spend_fail_closed` is true (the default): free compares are blocked if Redis cannot be read, so an outage does not leave that traffic uncapped. Paid users are still allowed when no paid cap is set.

---

## Search Rate Limiting

CompareIntel uses distributed rate limiting for search API calls across Gunicorn workers. Without Redis, each worker had independent limits; total capacity exceeded provider limits (e.g., Brave Search). The solution uses Redis when available and falls back to in-memory per-worker limiting.

### Architecture

**With Redis:** `DistributedSearchRateLimiter` shares a per-minute counter and a concurrency lease set across Gunicorn workers, plus a circuit breaker. The Redis limiter enforces only those per-minute and concurrency limits.
**Without Redis:** `SearchRateLimiter` uses a per-worker sliding window, with a lower limit so workers do not stampede the provider. `bucket_capacity` and `refill_rate` apply only when that distributed limiter falls back to its in-memory token bucket because Redis is unavailable.

### Features

- **Per-minute and concurrency limits:** What the Redis limiter enforces. `bucket_capacity` and `refill_rate` apply only to the in-memory fallback, not to the Redis path.
- **Circuit breaker:** states in code are `closed`, `open`, and `half_open` (reject, probe, normal).
- **Provider-specific limits:** optional JSON. Unset by default (`search_provider_rate_limits` is `None`). Brave and any future provider otherwise use the defaults above.
- **Request deduplication:** `SearchResultCache`, TTL 300 seconds, keyed on provider plus the lowercased, trimmed query. Redis shares one entry across workers; each instance keeps an in-memory copy when Redis is unavailable.
- **Retry logic:** `backend/app/search/retry.py` reads `Retry-After` and backs off with jitter.

## Configuration

```bash
REDIS_ENABLED=true
REDIS_URL=redis://localhost:6379/0

SEARCH_RATE_LIMIT_PER_MINUTE=20
SEARCH_MAX_CONCURRENT=4
SEARCH_DELAY_BETWEEN_REQUESTS=1.0
SEARCH_CIRCUIT_BREAKER_ENABLED=true
SEARCH_CACHE_ENABLED=true
SEARCH_CACHE_TTL_SECONDS=300

# Optional override. Omitted in the default settings (the field is None).
# SEARCH_PROVIDER_RATE_LIMITS='{"brave":{"max_requests_per_minute":20,"max_concurrent":4}}'
```

The `SEARCH_*` environment variables override the code defaults in `backend/app/config/settings.py`. A process that still sets `SEARCH_RATE_LIMIT_PER_MINUTE`, `SEARCH_MAX_CONCURRENT`, `SEARCH_DELAY_BETWEEN_REQUESTS`, `SEARCH_CACHE_ENABLED`, `SEARCH_CACHE_TTL_SECONDS`, or `SEARCH_PROVIDER_RATE_LIMITS` keeps those values after the defaults in code change.

A comparison runs models in parallel, and each model may call `search_web` more than once. Brave Search's free plan allows about 1 request/second. The defaults above stay under that: 20 requests/minute (global when Redis is on, per worker when it is not), 4 in-flight calls, and a 1 second delay held on the lease so a slot is not recycled faster than that. The Redis acquire wait is `REDIS_ACQUIRE_MAX_SECONDS` (25s) in `distributed_rate_limiter.py`. That is long enough for one peer search to finish and still fails closed instead of running the provider with no limit. The lease TTL stays at 155 seconds so a slot cannot expire while a search is inside the 120 second search timeout.

The previous budget (3/minute, 2 concurrent, a 3 second delay, and a 10 second acquire wait) raised `SearchBusyError` on a 2-model comparison. On the in-memory fallback, the token bucket bursts `max(2, per_minute // 30)` calls and refills at `per_minute / 60`, so 3/minute meant a burst of 2 and a 20 second wait for the third search. The Redis limiter does not use that bucket: it counts the current clock minute and in-flight leases. The 10 second acquire budget gave up first. The error text always says "search slots", including when the bucket or the minute window is what filled. That exception is for logs only. Tool results use `format_unverified_lookup_for_model` and do not include the limiter message.

## Key Files

- `backend/app/rate_limiting.py` — anonymous IP/fingerprint credits, paid/free user credits
- `backend/app/spend_cap.py` — global OpenRouter USD cap
- `backend/app/search/distributed_rate_limiter.py` — Redis-backed distributed limiter
- `backend/app/search/rate_limiter.py` — Provider awareness, caching, get_rate_limiter()
- `backend/app/search/retry.py` — Retry-After parsing, backoff

## Monitoring

```python
stats = rate_limiter.get_stats()
```

With Redis, `DistributedSearchRateLimiter.get_stats()` includes `redis_enabled`, `circuit_breaker_enabled`, `rate_limit_events`, and a `providers` map (`circuit_state`, `tokens_available`, and related counters).

The in-memory `SearchRateLimiter.get_stats()` does not include `redis_enabled` or `circuit_breaker_enabled`. It returns `cache_enabled`, `cache_size`, `rate_limit_events`, and `providers`.
