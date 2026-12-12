"""
Distributed rate limiter with Redis backend and in-memory fallback.

Redis coordinates a global per-minute budget and a concurrency limit across
workers. Concurrency is a sorted set of leases (`rate_limit:{provider}:leases`),
not an integer counter: a worker that dies mid-search loses its slot when the
lease expires. Lease scores and the minute bucket come from Redis TIME, so
worker clock skew cannot expire someone else's lease.

The in-memory limiter is used only while Redis refuses connections or cannot
be resolved. A slow Redis (any timeout) and a full global limit both raise
SearchBusyError instead of running the provider call unthrottled.

A release that cannot reach Redis is queued and retried before the next
acquire or release on this process, so one stall does not pin a slot for the
whole lease TTL.
"""

import asyncio
import logging
import threading
import time
import uuid
import weakref
from collections import deque
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from enum import Enum
from typing import Any

try:
    import redis  # Synchronous Redis client for release operations
    import redis.asyncio as aioredis
    import redis.exceptions as redis_exceptions

    REDIS_AVAILABLE = True
except ImportError:
    REDIS_AVAILABLE = False
    aioredis = None  # type: ignore[assignment]
    redis = None  # type: ignore[assignment]
    redis_exceptions = None  # type: ignore[assignment]

from ..config.settings import settings

# Import cache from the original rate limiter
from .rate_limiter import SearchResultCache

logger = logging.getLogger(__name__)

# Total time one acquire may wait (Redis and in-memory paths together) before it
# raises SearchBusyError. This is the only cap on the acquire loop.
#
# 10s was shorter than both a full minute-bucket wait and a peer search that
# was inside the provider timeout or a retry. Two models in one comparison
# then collided: the 4th search gave up and the model quoted the busy error.
# 25s covers the 1s spacing delay plus a slow-but-live provider call and one
# short retry, and stays under the 55s model inactivity timeout. The stream
# yields keepalives while the worker waits. A holder that sits for the whole
# 30s HTTP timeout still fails this waiter closed — the limiter does not bypass.
# Lease TTL is a different knob and stays at DEFAULT_LEASE_TTL_SECONDS so a
# slot cannot expire while a search is still inside WEB_SEARCH_TIMEOUT_SECONDS.
REDIS_ACQUIRE_MAX_SECONDS = 25.0
# How often a waiter re-checks a full concurrency limit.
REDIS_ACQUIRE_POLL_SECONDS = 0.05
# Pause after a slow or failed Redis call before trying again.
REDIS_ACQUIRE_ERROR_BACKOFF_SECONDS = 0.2

# PING timeouts for a client already open on this loop, and for a new client.
REDIS_PING_TIMEOUT_SECONDS = 1.0
REDIS_CONNECT_PING_TIMEOUT_SECONDS = 2.0

# After a connection failure, use the local limiter briefly, then try Redis again.
REDIS_UNREACHABLE_COOLDOWN_SECONDS = 30.0

# Pool wait, connect, and socket timeout of the shared sync release client.
RELEASE_TIMEOUT_SECONDS = 2.0
# A failed release ZREM is retried, but no new attempt starts after
# RELEASE_RETRY_MAX_SECONDS. Whatever is still unreleased stays queued.
RELEASE_MAX_ATTEMPTS = 3
RELEASE_RETRY_BACKOFF_SECONDS = 0.1
RELEASE_RETRY_MAX_SECONDS = 2.5

# 90s was requested, but a search may hold its lease until
# WEB_SEARCH_TIMEOUT_SECONDS (120s) and a URL fetch until
# WEB_FETCH_TIMEOUT_SECONDS (20s). The default is that sum plus a margin so the
# slot cannot expire while either call is still allowed to run. The margin also
# covers the 1s inter-request delay and the 5s worker join. Do not shorten this
# to free slots faster: a live search would lose its lease and a second caller
# could run the provider beside it. Idle occupancy is tuned with the delay and
# the acquire wait, not with this TTL.
LEASE_TTL_MARGIN_SECONDS = 15.0
DEFAULT_LEASE_TTL_SECONDS = 155.0

# Keep the lease key around slightly longer than the newest member's score.
LEASE_KEY_GRACE_SECONDS = 60

# Per-minute counters name the minute bucket, so the key only needs to outlive it.
MINUTE_KEY_TTL_SECONDS = 120

# Atomic lease acquire. The token is chosen by the client so a retry of a
# timed-out EVAL that actually ran does not insert a second lease or increment
# the minute counter twice. Expired leases (score <= now) are removed first.
# The legacy integer counter is deleted and never read.
#
# `now` is Redis TIME, never a worker clock. The minute key is derived from it
# inside the script, so it is not in KEYS. That needs a standalone Redis; the
# keys share no hash tag, so Redis Cluster is unsupported regardless. Times are
# returned as strings because Lua numbers in a reply are truncated to integers.
ACQUIRE_LEASE_SCRIPT = """
local leases_key = KEYS[1]
local legacy_key = KEYS[2]

local lease_ttl = tonumber(ARGV[1])
local concurrent_limit = tonumber(ARGV[2])
local minute_limit = tonumber(ARGV[3])
local minute_ttl = tonumber(ARGV[4])
local minute_prefix = ARGV[5]
local token = ARGV[6]

local clock = redis.call('TIME')
local seconds = tonumber(clock[1])
local now = seconds + tonumber(clock[2]) / 1000000
local now_text = string.format('%.6f', now)
local minute_key = minute_prefix .. string.format('%d', math.floor(seconds / 60))

redis.call('DEL', legacy_key)
redis.call('ZREMRANGEBYSCORE', leases_key, '-inf', now_text)

local minute_count = tonumber(redis.call('GET', minute_key) or '0') or 0
local concurrent = redis.call('ZCARD', leases_key)

if redis.call('ZSCORE', leases_key, token) then
  return {1, minute_count, concurrent, 'held', '0', now_text}
end

local next_expiry = '0'
local head = redis.call('ZRANGE', leases_key, 0, 0, 'WITHSCORES')
if head[2] ~= nil then
  next_expiry = head[2]
end

if minute_count >= minute_limit then
  return {0, minute_count, concurrent, 'minute', next_expiry, now_text}
end

if concurrent >= concurrent_limit then
  return {0, minute_count, concurrent, 'concurrent', next_expiry, now_text}
end

local new_minute = redis.call('INCR', minute_key)
local ttl = redis.call('TTL', minute_key)
if ttl < 0 then
  redis.call('EXPIRE', minute_key, minute_ttl)
end

local expiry = string.format('%.6f', now + lease_ttl)
redis.call('ZADD', leases_key, expiry, token)
redis.call('EXPIRE', leases_key, math.ceil(lease_ttl) + __LEASE_KEY_GRACE__)
return {1, new_minute, concurrent + 1, 'ok', expiry, now_text}
""".replace("__LEASE_KEY_GRACE__", str(LEASE_KEY_GRACE_SECONDS))

# ZREM is idempotent: releasing a token twice, or a token that already expired,
# does not drive the concurrency count negative.
RELEASE_LEASE_SCRIPT = """
return redis.call('ZREM', KEYS[1], ARGV[1])
"""


class SearchBusyError(Exception):
    """The shared search limit is full.

    This is backpressure, not a Brave/provider failure. Callers must not record
    it against the provider circuit breaker, and must not run the search anyway.

    The message is for logs. Do not copy it into a tool result: it names the
    provider and the limiter. Model-facing copy lives in
    app.llm.tool_errors.format_unverified_lookup_for_model.
    """

    def __init__(self, provider_name: str) -> None:
        self.provider_name = provider_name
        # Callers match "rate limit" to mean a provider 429, so this text must not.
        super().__init__(
            f"Search busy for {provider_name}: all shared search slots are in use. "
            "Try again shortly."
        )


def _cause_chain(exc: BaseException) -> list[BaseException]:
    chain: list[BaseException] = []
    current: BaseException | None = exc
    while current is not None and all(current is not seen for seen in chain):
        chain.append(current)
        current = current.__cause__
    return chain


def _is_redis_timeout(exc: BaseException) -> bool:
    """True when Redis was reached too slowly: a PING, connect, or command timeout.

    Includes asyncio.wait_for timeouts (builtin TimeoutError) and redis-py
    ConnectionErrors raised from an OS-level ETIMEDOUT.
    """
    for item in _cause_chain(exc):
        if isinstance(item, TimeoutError):
            return True
        if redis_exceptions is not None and isinstance(item, redis_exceptions.TimeoutError):
            return True
    return False


def _is_redis_connection_failure(exc: BaseException) -> bool:
    """True only when Redis cannot be reached: refused, reset, or DNS/host failure.

    A timeout is never a connection failure. A slow Redis still holds every
    other worker's leases, so this worker must wait or report busy rather
    than switch to its own in-memory limit.
    """
    if _is_redis_timeout(exc):
        return False
    if redis_exceptions is not None and isinstance(exc, redis_exceptions.ConnectionError):
        return True
    # Builtin ConnectionError (refused, reset) and socket.gaierror are OSErrors.
    return isinstance(exc, OSError)


def _leases_key(provider_name: str) -> str:
    return f"rate_limit:{provider_name}:leases"


def _decode_redis_value(value: Any) -> str:
    if isinstance(value, bytes):
        return value.decode()
    return str(value)


class CircuitState(Enum):
    """Circuit breaker states."""

    CLOSED = "closed"  # Normal operation
    OPEN = "open"  # Failing, reject requests
    HALF_OPEN = "half_open"  # Testing if service recovered


@dataclass
class ProviderRateLimitConfig:
    """Rate limit configuration for a specific provider."""

    max_requests_per_minute: int
    max_concurrent: int
    delay_between_requests: float
    # Token bucket parameters
    bucket_capacity: int | None = None  # Max tokens (burst capacity)
    refill_rate: float | None = None  # Tokens per second
    # How long a concurrency lease is valid if the holder never releases it.
    lease_ttl_seconds: float = DEFAULT_LEASE_TTL_SECONDS

    def __post_init__(self) -> None:
        """Set defaults for token bucket if not provided."""
        if self.bucket_capacity is None:
            # Burst floor is 2. per_minute // 30 stays 0 until 30/min, so the
            # default 20/min still bursts 2. That keeps a 4-model compare from
            # opening four provider calls in the same second (Brave's free plan
            # is about 1/s). Queued calls wait on refill_rate, which is
            # per_minute / 60. At the old 3/min that wait was 20s and the 10s
            # acquire budget gave up on the third search. At 20/min the wait is
            # about 3s and fits in REDIS_ACQUIRE_MAX_SECONDS.
            self.bucket_capacity = max(2, self.max_requests_per_minute // 30)
        if self.refill_rate is None:
            # Steady rate matching max_requests_per_minute.
            self.refill_rate = self.max_requests_per_minute / 60.0
        if self.lease_ttl_seconds <= 0:
            self.lease_ttl_seconds = DEFAULT_LEASE_TTL_SECONDS


@dataclass
class CircuitBreakerConfig:
    """Circuit breaker configuration."""

    failure_threshold: int = 5  # Open circuit after N failures
    success_threshold: int = 2  # Close circuit after N successes
    timeout_seconds: float = 60.0  # Time before attempting half-open


class TokenBucket:
    """Thread-safe token bucket implementation."""

    def __init__(self, capacity: int, refill_rate: float):
        """
        Initialize token bucket.

        Args:
            capacity: Maximum number of tokens
            refill_rate: Tokens added per second
        """
        self.capacity = capacity
        self.refill_rate = refill_rate
        self.tokens = float(capacity)
        self.last_refill = time.time()
        self._lock = threading.Lock()

    def consume(self, tokens: int = 1) -> bool:
        """
        Try to consume tokens from the bucket.

        Args:
            tokens: Number of tokens to consume

        Returns:
            True if tokens were consumed, False if insufficient tokens
        """
        with self._lock:
            now = time.time()
            elapsed = now - self.last_refill

            # Refill tokens based on elapsed time
            self.tokens = min(self.capacity, self.tokens + (elapsed * self.refill_rate))
            self.last_refill = now

            # Check if we have enough tokens
            if self.tokens >= tokens:
                self.tokens -= tokens
                return True
            return False

    def get_wait_time(self, tokens: int = 1) -> float:
        """Calculate how long to wait before tokens are available."""
        with self._lock:
            now = time.time()
            elapsed = now - self.last_refill
            current_tokens = min(self.capacity, self.tokens + (elapsed * self.refill_rate))

            if current_tokens >= tokens:
                return 0.0

            needed = tokens - current_tokens
            return needed / self.refill_rate


class CircuitBreaker:
    """Circuit breaker for API failure handling."""

    def __init__(self, config: CircuitBreakerConfig):
        """Initialize circuit breaker."""
        self.config = config
        self.state = CircuitState.CLOSED
        self.failure_count = 0
        self.success_count = 0
        self.last_failure_time: float | None = None
        self._lock = threading.Lock()

    def record_success(self) -> None:
        """Record a successful request."""
        with self._lock:
            if self.state == CircuitState.HALF_OPEN:
                self.success_count += 1
                if self.success_count >= self.config.success_threshold:
                    self.state = CircuitState.CLOSED
                    self.failure_count = 0
                    self.success_count = 0
                    logger.info("Circuit breaker: CLOSED (service recovered)")
            elif self.state == CircuitState.CLOSED:
                self.failure_count = 0

    def record_failure(self) -> None:
        """Record a failed request."""
        with self._lock:
            self.failure_count += 1
            self.last_failure_time = time.time()

            if self.state == CircuitState.CLOSED:
                if self.failure_count >= self.config.failure_threshold:
                    self.state = CircuitState.OPEN
                    logger.warning(
                        f"Circuit breaker: OPEN (failure threshold reached: {self.failure_count})"
                    )
            elif self.state == CircuitState.HALF_OPEN:
                self.state = CircuitState.OPEN
                self.success_count = 0
                logger.warning("Circuit breaker: OPEN (failure in half-open state)")

    def can_proceed(self) -> bool:
        """Check if requests can proceed."""
        with self._lock:
            if self.state == CircuitState.CLOSED:
                return True

            if self.state == CircuitState.OPEN:
                # Check if timeout has passed
                if self.last_failure_time:
                    elapsed = time.time() - self.last_failure_time
                    if elapsed >= self.config.timeout_seconds:
                        self.state = CircuitState.HALF_OPEN
                        self.success_count = 0
                        logger.info("Circuit breaker: HALF_OPEN (testing recovery)")
                        return True
                return False

            # HALF_OPEN: allow requests to test recovery
            return True


class RedisRateLimiter:
    """Redis lease limiter. Acquire and release run as one Lua script each."""

    ACQUIRE_SCRIPT = ACQUIRE_LEASE_SCRIPT
    RELEASE_SCRIPT = RELEASE_LEASE_SCRIPT

    def __init__(self, redis_client: Any, provider_name: str, config: ProviderRateLimitConfig):
        """
        Initialize Redis rate limiter.

        Args:
            redis_client: Redis async client
            provider_name: Provider identifier
            config: Rate limit configuration
        """
        self.redis = redis_client
        self.provider_name = provider_name
        self.config = config
        self.key_prefix = f"rate_limit:{provider_name}"

    def _keys(self) -> tuple[str, str, str]:
        """Leases key, legacy counter key, and the minute-key prefix."""
        return (
            f"{self.key_prefix}:leases",
            f"{self.key_prefix}:concurrent",
            f"{self.key_prefix}:minute:",
        )

    def _interpret(self, result: Any, token: str) -> tuple[bool, float, str]:
        success = int(result[0]) == 1
        minute_count = int(result[1])
        reason = ""
        if len(result) > 3 and result[3] is not None:
            reason = _decode_redis_value(result[3])
        next_expiry = 0.0
        if len(result) > 4 and result[4] is not None:
            next_expiry = float(result[4])
        # Waits are measured on the Redis clock that scored the leases.
        now = time.time()
        if len(result) > 5 and result[5] is not None:
            now = float(result[5])
        if success:
            return True, 0.0, token
        if not reason:
            if minute_count >= self.config.max_requests_per_minute:
                reason = "minute"
            else:
                reason = "concurrent"
        poll = REDIS_ACQUIRE_POLL_SECONDS
        if reason == "minute":
            wait = 60 - (now % 60) + 0.05
        else:
            # Lease scores are the dead-holder expiry (often minutes away), not
            # the moment a live holder will release. Poll briefly so a release
            # is noticed inside the acquire budget instead of sleeping the TTL.
            if 0 < next_expiry - now < poll:
                wait = max(0.01, next_expiry - now)
            else:
                wait = poll
        return False, wait, token

    async def acquire(self, token: str | None = None) -> tuple[bool, float, str]:
        """
        Try to take a concurrency lease and one minute-budget unit.

        Returns:
            (success, wait_time_seconds, token). The same token is reused on
            retry so a lost reply cannot double-apply the script.
        """
        lease_token = token or str(uuid.uuid4())
        leases_key, legacy_key, minute_prefix = self._keys()
        result = await self.redis.eval(
            self.ACQUIRE_SCRIPT,
            2,
            leases_key,
            legacy_key,
            f"{float(self.config.lease_ttl_seconds):.3f}",
            str(int(self.config.max_concurrent)),
            str(int(self.config.max_requests_per_minute)),
            str(MINUTE_KEY_TTL_SECONDS),
            minute_prefix,
            lease_token,
        )
        return self._interpret(result, lease_token)

    async def release(self, token: str | None = None) -> int:
        """Drop one lease. Missing tokens remove nothing."""
        if not token:
            return 0
        leases_key = f"{self.key_prefix}:leases"
        removed = await self.redis.eval(self.RELEASE_SCRIPT, 1, leases_key, token)
        return int(removed or 0)


class DistributedSearchRateLimiter:
    """
    Production-ready distributed rate limiter.

    Uses Redis for coordination across workers, with in-memory fallback only
    while Redis is unreachable. A full Redis limit raises SearchBusyError.
    """

    def __init__(
        self,
        default_config: ProviderRateLimitConfig,
        provider_configs: dict[str, ProviderRateLimitConfig] | None = None,
        redis_url: str | None = None,
        enable_circuit_breaker: bool = True,
    ):
        """
        Initialize distributed rate limiter.

        Args:
            default_config: Default rate limit configuration
            provider_configs: Provider-specific configurations
            redis_url: Redis connection URL (optional)
            enable_circuit_breaker: Enable circuit breaker pattern
        """
        self.default_config = default_config
        self.provider_configs = provider_configs or {}
        self.enable_circuit_breaker = enable_circuit_breaker

        # Async clients are stored per running event loop. A shared client
        # raises "Future attached to a different loop" when the next search
        # thread runs on its own loop.
        self.redis_client = None
        self.use_redis = False
        self._redis_lock = threading.Lock()
        self._redis_url = redis_url
        self._redis_connection_verified = False
        self._redis_clients_by_loop: weakref.WeakKeyDictionary[Any, Any] = (
            weakref.WeakKeyDictionary()
        )
        self._redis_clients_lock = threading.Lock()
        self._sync_client: Any = None
        self._redis_cooldown_until = 0.0
        self._redis_cooldown_lock = threading.Lock()
        # token -> (provider, "redis" | "memory")
        self._leases: dict[str, tuple[str, str]] = {}
        self._lease_lock = threading.Lock()
        self._memory_tokens: dict[str, set[str]] = {}
        # Redis leases whose ZREM has not succeeded yet.
        # token -> (provider, monotonic time after which the lease has expired anyway)
        self._pending_releases: dict[str, tuple[str, float]] = {}
        self._pending_lock = threading.Lock()

        if redis_url and REDIS_AVAILABLE:
            try:
                self._init_redis(redis_url)
            except Exception as e:
                logger.warning(f"Failed to initialize Redis: {e}. Using in-memory fallback.")

        # In-memory fallback (per-worker), used only while Redis is unreachable
        # or when no Redis URL is configured.
        self._buckets: dict[str, TokenBucket] = {}
        self._concurrent_counts: dict[str, int] = {}
        self._request_times: dict[str, deque] = {}
        self._locks: dict[str, threading.Lock] = {}
        self._state_lock = threading.Lock()

        # Circuit breakers per provider
        self._circuit_breakers: dict[str, CircuitBreaker] = {}

        # Adaptive rate limiting: track API responses
        self._api_response_times: dict[str, deque] = {}
        self._rate_limit_events: dict[str, int] = {}

        # Cache for request deduplication (shared with in-memory limiter)
        self.cache = SearchResultCache(ttl_seconds=settings.search_cache_ttl_seconds)

    def _init_redis(self, redis_url: str) -> None:
        """Enable Redis. Clients are opened later on the running event loop."""
        if not REDIS_AVAILABLE:
            return

        self._redis_url = redis_url
        self.use_redis = True
        self.redis_client = None
        logger.debug("Redis enabled; async clients are created per event loop")

    def _redis_client_kwargs(self) -> dict[str, Any]:
        # retry_on_timeout would re-send a mutating EVAL. Acquire is idempotent
        # via its token, but automatic retries are still disabled so a timeout
        # cannot apply the script twice before the token check runs.
        return {
            "encoding": "utf-8",
            "decode_responses": True,
            "socket_connect_timeout": 5,
            "socket_timeout": 5,
            "retry_on_timeout": False,
            "health_check_interval": 30,
        }

    def _redis_temporarily_down(self) -> bool:
        with self._redis_cooldown_lock:
            return time.monotonic() < self._redis_cooldown_until

    def _mark_redis_unreachable(self, exc: BaseException) -> None:
        """Start the cooldown. Leave use_redis enabled so the next window retries."""
        cooldown = REDIS_UNREACHABLE_COOLDOWN_SECONDS
        with self._redis_cooldown_lock:
            self._redis_cooldown_until = time.monotonic() + cooldown
        self._redis_connection_verified = False
        logger.warning(
            "Redis connection failed (%s). Using the in-memory limiter for %.0fs, "
            "then retrying Redis.",
            exc,
            cooldown,
        )

    def _mark_redis_healthy(self) -> None:
        with self._redis_cooldown_lock:
            self._redis_cooldown_until = 0.0
        if not self._redis_connection_verified:
            logger.info("Redis connection verified")
            self._redis_connection_verified = True

    def _should_try_redis(self) -> bool:
        return bool(
            self.use_redis
            and self._redis_url
            and REDIS_AVAILABLE
            and not self._redis_temporarily_down()
        )

    def _evict_closed_loop_clients(self) -> None:
        """Forget clients whose event loop has already been closed.

        Sockets are closed by aclose_loop_client() before the loop stops.
        This only drops leftover dict entries.
        """
        with self._redis_clients_lock:
            for loop in list(self._redis_clients_by_loop):
                is_closed = getattr(loop, "is_closed", None)
                if callable(is_closed) and is_closed():
                    self._redis_clients_by_loop.pop(loop, None)

    async def _aclose_client(self, client: Any) -> None:
        aclose = getattr(client, "aclose", None)
        if aclose is None:
            return
        await aclose(close_connection_pool=True)

    async def _discard_loop_client(self, loop: asyncio.AbstractEventLoop, client: Any) -> None:
        with self._redis_clients_lock:
            if self._redis_clients_by_loop.get(loop) is client:
                self._redis_clients_by_loop.pop(loop, None)
        try:
            await self._aclose_client(client)
        except Exception:
            logger.debug("Failed to close Redis client", exc_info=True)

    async def aclose_loop_client(self) -> None:
        """Close the async Redis client bound to the running event loop.

        Search threads must call this in a finally block before the loop is
        closed. The public aclose() path returns the pooled sockets.
        """
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return
        with self._redis_clients_lock:
            client = self._redis_clients_by_loop.pop(loop, None)
        if client is None:
            return
        try:
            await self._aclose_client(client)
        except Exception:
            logger.debug("Failed to aclose Redis client for the running loop", exc_info=True)

    async def _ensure_redis_connection(
        self, timeout: float = REDIS_CONNECT_PING_TIMEOUT_SECONDS
    ) -> Any:
        """Return an async Redis client bound to the running event loop.

        Returns None only when Redis cannot be reached (and starts the
        in-memory cooldown). A PING timeout is re-raised: Redis is slow, not
        gone, so the caller must keep waiting or report busy.
        """
        if not self._should_try_redis() or aioredis is None:
            return None

        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return None
        if loop.is_closed():
            return None

        self._evict_closed_loop_clients()

        with self._redis_clients_lock:
            client = self._redis_clients_by_loop.get(loop)

        if client is not None:
            try:
                await asyncio.wait_for(
                    client.ping(), timeout=min(REDIS_PING_TIMEOUT_SECONDS, timeout)
                )
                return client
            except Exception as exc:
                await self._discard_loop_client(loop, client)
                if _is_redis_timeout(exc):
                    raise
                if _is_redis_connection_failure(exc):
                    self._mark_redis_unreachable(exc)
                    return None
                # Anything else (e.g. a client bound to another loop): open a new one.
                client = None

        opened: Any = None
        try:
            opened = aioredis.from_url(self._redis_url, **self._redis_client_kwargs())
            await asyncio.wait_for(
                opened.ping(), timeout=min(REDIS_CONNECT_PING_TIMEOUT_SECONDS, timeout)
            )
        except Exception as exc:
            if opened is not None:
                try:
                    await self._aclose_client(opened)
                except Exception:
                    logger.debug(
                        "Failed to close a Redis client that did not connect", exc_info=True
                    )
            if _is_redis_connection_failure(exc):
                self._mark_redis_unreachable(exc)
                return None
            raise

        with self._redis_clients_lock:
            existing = self._redis_clients_by_loop.get(loop)
            if existing is not None:
                winner = existing
                spare = opened
            else:
                self._redis_clients_by_loop[loop] = opened
                winner = opened
                spare = None
        if spare is not None:
            await self._aclose_client(spare)
        return winner

    def _remember_lease(self, token: str, provider_name: str, backend: str) -> None:
        with self._lease_lock:
            self._leases[token] = (provider_name, backend)

    def _pop_lease(self, token: str) -> tuple[str, str] | None:
        with self._lease_lock:
            return self._leases.pop(token, None)

    def _get_sync_redis(self) -> Any:
        """One shared sync client. from_url keeps the password, username, and TLS.

        Releases run on many search threads at once. A normal pool keeps every
        connection it opens, so a burst leaves one idle Redis client per thread.
        One blocking connection is enough for ZREM and stays within that bound.
        """
        if not self._redis_release_configured() or redis is None:
            raise RuntimeError("Redis sync client is unavailable")
        with self._redis_lock:
            if self._sync_client is None:
                pool = redis.BlockingConnectionPool.from_url(
                    self._redis_url,
                    max_connections=1,
                    timeout=RELEASE_TIMEOUT_SECONDS,
                    decode_responses=True,
                    socket_connect_timeout=RELEASE_TIMEOUT_SECONDS,
                    socket_timeout=RELEASE_TIMEOUT_SECONDS,
                    retry_on_timeout=False,
                )
                self._sync_client = redis.Redis(connection_pool=pool)
            return self._sync_client

    def _redis_release_configured(self) -> bool:
        return bool(self._redis_url and REDIS_AVAILABLE)

    def _queue_release(self, provider_name: str, token: str) -> None:
        ttl = self._get_provider_config(provider_name).lease_ttl_seconds
        with self._pending_lock:
            self._pending_releases.setdefault(token, (provider_name, time.monotonic() + ttl))

    def _pending_release_batches(self) -> dict[str, list[str]]:
        """Queued tokens by provider, oldest first. Drops leases Redis has expired."""
        now = time.monotonic()
        batches: dict[str, list[str]] = {}
        with self._pending_lock:
            for token, (provider_name, expired_after) in list(self._pending_releases.items()):
                if now >= expired_after:
                    del self._pending_releases[token]
                    continue
                batches.setdefault(provider_name, []).append(token)
        return batches

    def _forget_pending_releases(self, tokens: list[str]) -> None:
        with self._pending_lock:
            for token in tokens:
                self._pending_releases.pop(token, None)

    def pending_release_count(self) -> int:
        """Redis leases released locally whose ZREM has not reached Redis yet."""
        with self._pending_lock:
            return len(self._pending_releases)

    def _flush_pending_releases(self) -> bool:
        """ZREM every queued lease with a short bounded retry.

        Returns True when the queue is empty. Tokens that still fail stay
        queued for the next acquire or release on this process.
        """
        started = time.monotonic()
        attempt = 0
        while True:
            batches = self._pending_release_batches()
            if not batches:
                return True
            attempt += 1
            try:
                client = self._get_sync_redis()
                for provider_name, tokens in batches.items():
                    client.zrem(_leases_key(provider_name), *tokens)
                    self._forget_pending_releases(tokens)
            except Exception as exc:
                backoff = RELEASE_RETRY_BACKOFF_SECONDS * attempt
                elapsed = time.monotonic() - started
                if (
                    attempt >= RELEASE_MAX_ATTEMPTS
                    or elapsed + backoff >= RELEASE_RETRY_MAX_SECONDS
                ):
                    logger.warning(
                        "Redis lease release failed after %s attempt(s) (%s); "
                        "%s lease(s) queued for the next acquire or release",
                        attempt,
                        exc,
                        self.pending_release_count(),
                    )
                    return False
                time.sleep(backoff)

    async def _flush_pending_releases_async(self, client: Any, started: float) -> None:
        """Retry queued releases on this loop's client before taking a new lease."""
        for provider_name, tokens in self._pending_release_batches().items():
            remaining = self._acquire_time_left(started)
            if remaining <= 0:
                return
            try:
                await asyncio.wait_for(
                    client.zrem(_leases_key(provider_name), *tokens),
                    timeout=min(RELEASE_TIMEOUT_SECONDS, remaining),
                )
            except Exception as exc:
                logger.warning(
                    "Retrying %s queued lease release(s) for %s failed (%s); still queued",
                    len(tokens),
                    provider_name,
                    exc,
                )
                return
            self._forget_pending_releases(tokens)

    def _release_redis_token(self, provider_name: str, token: str) -> None:
        """Queue the lease and ZREM the queue. Safe to call more than once."""
        if not self._redis_release_configured():
            return
        self._queue_release(provider_name, token)
        self._flush_pending_releases()

    def _get_provider_config(self, provider_name: str) -> ProviderRateLimitConfig:
        """Get configuration for provider."""
        return self.provider_configs.get(provider_name, self.default_config)

    def _get_provider_state(
        self, provider_name: str
    ) -> tuple[threading.Lock, TokenBucket, deque, int]:
        """Get or create state for provider."""
        if provider_name not in self._locks:
            with self._state_lock:
                if provider_name not in self._locks:
                    config = self._get_provider_config(provider_name)
                    self._locks[provider_name] = threading.Lock()
                    self._buckets[provider_name] = TokenBucket(
                        config.bucket_capacity, config.refill_rate
                    )
                    self._request_times[provider_name] = deque()
                    self._concurrent_counts[provider_name] = 0
                    self._circuit_breakers[provider_name] = CircuitBreaker(CircuitBreakerConfig())
                    self._api_response_times[provider_name] = deque(maxlen=100)
                    self._memory_tokens[provider_name] = set()
        return (
            self._locks[provider_name],
            self._buckets[provider_name],
            self._request_times[provider_name],
            self._concurrent_counts[provider_name],
        )

    def _record_request_time(self, provider_name: str) -> None:
        _lock, _bucket, request_times, _count = self._get_provider_state(provider_name)
        with _lock:
            request_times.append(time.time())

    async def _await_circuit(self, provider_name: str, config: ProviderRateLimitConfig) -> None:
        if not self.enable_circuit_breaker:
            return
        lock, _, _, _ = self._get_provider_state(provider_name)
        with lock:
            circuit_breaker = self._circuit_breakers[provider_name]
            if circuit_breaker.can_proceed():
                return
            wait_time = config.delay_between_requests * 2
        logger.warning(
            "Circuit breaker OPEN for %s. Waiting %.1fs before retry.",
            provider_name,
            wait_time,
        )
        await asyncio.sleep(wait_time)
        with lock:
            if not circuit_breaker.can_proceed():
                raise Exception(
                    f"Circuit breaker is OPEN for {provider_name}. API is currently unavailable."
                )

    def _acquire_time_left(self, started: float) -> float:
        return REDIS_ACQUIRE_MAX_SECONDS - (time.monotonic() - started)

    async def _sleep_budget(self, started: float, wait_time: float) -> bool:
        """Sleep up to the remaining acquire budget. False when nothing is left."""
        remaining = self._acquire_time_left(started)
        if remaining <= 0:
            return False
        sleep_for = min(max(wait_time, 0.0), remaining)
        if sleep_for > 0:
            await asyncio.sleep(sleep_for)
        return True

    def _busy(self, provider_name: str, started: float, limiter: str) -> SearchBusyError:
        logger.warning(
            "Search busy for %s after %.1fs on the %s limiter; not bypassing the limit.",
            provider_name,
            time.monotonic() - started,
            limiter,
        )
        return SearchBusyError(provider_name)

    async def _acquire_redis_or_fallback(
        self, provider_name: str, config: ProviderRateLimitConfig, started: float
    ) -> str | None:
        """Return a Redis lease token, None when Redis is unreachable, or raise busy.

        Only a genuine connection failure returns None. Timeouts and a full
        limit keep waiting until the acquire budget is spent, then raise
        SearchBusyError.
        """
        token = str(uuid.uuid4())
        # True while an EVAL with this token may have inserted it without us
        # seeing the reply: in flight, timed out, or cancelled. Sticky after an
        # error, because a stale EVAL can still land after a later clean reply.
        token_in_doubt = False
        eval_failed = False
        leased = False
        try:
            while True:
                remaining = self._acquire_time_left(started)
                if remaining <= 0:
                    break
                try:
                    client = await self._ensure_redis_connection(remaining)
                except Exception as exc:
                    logger.warning(
                        "Redis PING failed for %s (%s: %s); waiting, not bypassing the global limit",
                        provider_name,
                        type(exc).__name__,
                        exc,
                    )
                    if not await self._sleep_budget(started, REDIS_ACQUIRE_ERROR_BACKOFF_SECONDS):
                        break
                    continue
                if client is None:
                    return None

                await self._flush_pending_releases_async(client, started)
                remaining = self._acquire_time_left(started)
                if remaining <= 0:
                    break

                redis_limiter = RedisRateLimiter(client, provider_name, config)
                token_in_doubt = True
                try:
                    success, wait_time, token = await asyncio.wait_for(
                        redis_limiter.acquire(token), timeout=remaining
                    )
                except Exception as exc:
                    eval_failed = True
                    loop = asyncio.get_running_loop()
                    if _is_redis_connection_failure(exc):
                        self._mark_redis_unreachable(exc)
                        await self._discard_loop_client(loop, client)
                        return None
                    if _is_redis_timeout(exc) or "different loop" in str(exc):
                        await self._discard_loop_client(loop, client)
                    logger.warning(
                        "Redis acquire error for %s (%s: %s); not bypassing the global limit",
                        provider_name,
                        type(exc).__name__,
                        exc,
                    )
                    if not await self._sleep_budget(started, REDIS_ACQUIRE_ERROR_BACKOFF_SECONDS):
                        break
                    continue
                token_in_doubt = eval_failed

                if success:
                    leased = True
                    self._mark_redis_healthy()
                    self._remember_lease(token, provider_name, "redis")
                    self._record_request_time(provider_name)
                    return token

                logger.debug(
                    "Redis limit full for %s. Waiting %.2fs",
                    provider_name,
                    wait_time,
                )
                if not await self._sleep_budget(started, wait_time):
                    break
        finally:
            if token_in_doubt and not leased:
                # Runs on busy, fallback, and cancellation alike, so a lease an
                # unanswered EVAL inserted cannot stick for the whole TTL.
                self._release_redis_token(provider_name, token)

        raise self._busy(provider_name, started, "Redis")

    async def _acquire_memory(
        self, provider_name: str, config: ProviderRateLimitConfig, started: float
    ) -> str:
        """Per-worker limiter. Only used when Redis is not configured or is down."""
        lock, bucket, request_times, _concurrent = self._get_provider_state(provider_name)
        token = ""
        while True:
            with lock:
                now = time.time()
                while request_times and (now - request_times[0]) > 60:
                    request_times.popleft()

                if self._concurrent_counts[provider_name] >= config.max_concurrent:
                    wait_time = 0.1
                elif len(request_times) >= config.max_requests_per_minute:
                    oldest = request_times[0]
                    wait_time = 60 - (now - oldest) + 0.1
                    self._rate_limit_events[provider_name] = (
                        self._rate_limit_events.get(provider_name, 0) + 1
                    )
                    logger.warning(
                        "Rate limit reached for %s (%s/%s). Waiting %.2fs",
                        provider_name,
                        len(request_times),
                        config.max_requests_per_minute,
                        wait_time,
                    )
                elif not bucket.consume(1):
                    wait_time = bucket.get_wait_time(1)
                    logger.warning(
                        "Token bucket empty for %s. Waiting %.2fs",
                        provider_name,
                        wait_time,
                    )
                else:
                    token = str(uuid.uuid4())
                    self._concurrent_counts[provider_name] += 1
                    self._memory_tokens.setdefault(provider_name, set()).add(token)
                    request_times.append(now)
                    self._remember_lease(token, provider_name, "memory")
                    logger.warning(
                        "Acquired in-memory rate limiter slot for %s "
                        "(%s/%s in window, %s/%s concurrent)",
                        provider_name,
                        len(request_times),
                        config.max_requests_per_minute,
                        self._concurrent_counts[provider_name],
                        config.max_concurrent,
                    )
                    break
            if not await self._sleep_budget(started, wait_time):
                raise self._busy(provider_name, started, "in-memory")
        return token

    async def _delay_after_acquire(
        self, provider_name: str, config: ProviderRateLimitConfig, token: str
    ) -> None:
        # The sleep holds the lease so concurrency includes spacing and a slot
        # cannot be recycled faster than delay_between_requests. The default is
        # 1s (Brave's free plan is about 1 request/second). Parallel acquires
        # still start their provider calls together after this sleep; the
        # concurrent cap is what bounds that burst.
        if config.delay_between_requests <= 0:
            return
        try:
            await asyncio.sleep(config.delay_between_requests)
        except BaseException:
            self.release(provider_name, token)
            raise

    async def acquire(self, provider_name: str = "default") -> str:
        """
        Acquire permission to make a request.

        Returns the lease token. Pass it to release(). Raises SearchBusyError
        when no slot frees up within REDIS_ACQUIRE_MAX_SECONDS, or while Redis
        is reachable but slow. The in-memory limiter is used only when Redis
        is not configured or refuses connections.
        """
        config = self._get_provider_config(provider_name)
        await self._await_circuit(provider_name, config)
        started = time.monotonic()

        token: str | None = None
        if self._should_try_redis():
            token = await self._acquire_redis_or_fallback(provider_name, config, started)
        if token is None:
            token = await self._acquire_memory(provider_name, config, started)

        await self._delay_after_acquire(provider_name, config, token)
        return token

    @asynccontextmanager
    async def slot(self, provider_name: str = "default") -> AsyncIterator[str]:
        """Hold one lease for the duration of the block."""
        token = await self.acquire(provider_name)
        try:
            yield token
        finally:
            self.release(provider_name, token)

    def _release_memory_token(self, provider_name: str, token: str) -> None:
        lock, _, _, _ = self._get_provider_state(provider_name)
        with lock:
            tokens = self._memory_tokens.get(provider_name)
            if not tokens or token not in tokens:
                return
            tokens.discard(token)
            self._concurrent_counts[provider_name] = max(
                0, self._concurrent_counts[provider_name] - 1
            )

    def release(self, provider_name: str = "default", token: str | None = None) -> None:
        """
        Release one lease.

        A call with no token, or a second call with the same token, does not
        remove someone else's slot. Redis release is a ZREM of this token,
        sent together with any earlier releases still queued on this process.
        """
        if not token:
            logger.debug(
                "Skipping rate limiter release for %s; no lease token",
                provider_name,
            )
            return

        record = self._pop_lease(token)
        if record is None:
            # Local state was already cleared, or this process never recorded
            # the token. ZREM is still safe and does nothing if the member is gone.
            self._release_redis_token(provider_name, token)
            return

        name, backend = record
        if backend == "memory":
            if self.pending_release_count() and not self._redis_temporarily_down():
                self._flush_pending_releases()
            self._release_memory_token(name, token)
            return
        self._release_redis_token(name, token)

    def record_success(self, provider_name: str, response_time: float) -> None:
        """Record successful API call for adaptive rate limiting."""
        lock, _, _, _ = self._get_provider_state(provider_name)
        with lock:
            circuit_breaker = self._circuit_breakers[provider_name]
            circuit_breaker.record_success()
            self._api_response_times[provider_name].append(response_time)

    def record_failure(self, provider_name: str, error_type: str = "rate_limit") -> None:
        """Record a provider failure. Do not call this for SearchBusyError."""
        lock, _, _, _ = self._get_provider_state(provider_name)
        with lock:
            circuit_breaker = self._circuit_breakers[provider_name]
            circuit_breaker.record_failure()
            if error_type == "rate_limit":
                self._rate_limit_events[provider_name] = (
                    self._rate_limit_events.get(provider_name, 0) + 1
                )

    def get_stats(self) -> dict[str, Any]:
        """Get monitoring statistics."""
        stats = {
            "redis_enabled": self.use_redis,
            "redis_cooldown": self._redis_temporarily_down(),
            "pending_lease_releases": self.pending_release_count(),
            "circuit_breaker_enabled": self.enable_circuit_breaker,
            "rate_limit_events": dict(self._rate_limit_events),
            "providers": {},
        }

        for provider_name in self._locks.keys():
            lock, bucket, request_times, _concurrent_count = self._get_provider_state(provider_name)
            config = self._get_provider_config(provider_name)
            circuit_breaker = self._circuit_breakers.get(provider_name)

            with lock:
                stats["providers"][provider_name] = {
                    "requests_in_window": len(request_times),
                    "max_requests_per_minute": config.max_requests_per_minute,
                    "current_concurrent": self._concurrent_counts[provider_name],
                    "max_concurrent": config.max_concurrent,
                    "tokens_available": bucket.tokens if hasattr(bucket, "tokens") else 0,
                    "circuit_state": circuit_breaker.state.value if circuit_breaker else "unknown",
                    "rate_limit_hits": self._rate_limit_events.get(provider_name, 0),
                }

        return stats
