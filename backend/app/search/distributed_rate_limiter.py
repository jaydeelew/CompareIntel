"""
Distributed rate limiter with Redis backend and in-memory fallback.

Redis coordinates a global per-minute budget and a concurrency limit across
workers. Concurrency is a sorted set of leases (`rate_limit:{provider}:leases`),
not an integer counter: a worker that dies mid-search loses its slot when the
lease expires. The in-memory limiter is used only while Redis cannot be
reached. A full global limit raises SearchBusyError instead of running the
provider call unthrottled.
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

# Stop waiting on a full global limit once either bound is hit, then tell the
# caller the search is busy. Do not switch that worker to an unthrottled path.
REDIS_ACQUIRE_MAX_RETRIES = 100
REDIS_ACQUIRE_MAX_SECONDS = 10.0

# After a connection failure, use the local limiter briefly, then try Redis again.
REDIS_UNREACHABLE_COOLDOWN_SECONDS = 30.0

# 90s was requested, but a search may hold its lease until
# WEB_SEARCH_TIMEOUT_SECONDS (120s) and a URL fetch until
# WEB_FETCH_TIMEOUT_SECONDS (20s). The default is that sum plus a margin so the
# slot cannot expire while either call is still allowed to run. It also covers
# the 3s inter-request delay and the 5s worker join on a single search (~128s).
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
ACQUIRE_LEASE_SCRIPT = """
local leases_key = KEYS[1]
local minute_key = KEYS[2]
local legacy_key = KEYS[3]

local now = tonumber(ARGV[1])
local lease_ttl = tonumber(ARGV[2])
local concurrent_limit = tonumber(ARGV[3])
local minute_limit = tonumber(ARGV[4])
local minute_ttl = tonumber(ARGV[5])
local token = ARGV[6]

redis.call('DEL', legacy_key)
redis.call('ZREMRANGEBYSCORE', leases_key, '-inf', now)

if redis.call('ZSCORE', leases_key, token) then
  local minute_count = tonumber(redis.call('GET', minute_key) or '0') or 0
  local concurrent = redis.call('ZCARD', leases_key)
  return {1, minute_count, concurrent, 'held', 0}
end

local minute_count = tonumber(redis.call('GET', minute_key) or '0') or 0
local concurrent = redis.call('ZCARD', leases_key)

local next_expiry = 0
local head = redis.call('ZRANGE', leases_key, 0, 0, 'WITHSCORES')
if head[2] ~= nil then
  next_expiry = tonumber(head[2]) or 0
end

if minute_count >= minute_limit then
  return {0, minute_count, concurrent, 'minute', next_expiry}
end

if concurrent >= concurrent_limit then
  return {0, minute_count, concurrent, 'concurrent', next_expiry}
end

local new_minute = redis.call('INCR', minute_key)
local ttl = redis.call('TTL', minute_key)
if ttl < 0 then
  redis.call('EXPIRE', minute_key, minute_ttl)
end

local expiry = now + lease_ttl
redis.call('ZADD', leases_key, expiry, token)
redis.call('EXPIRE', leases_key, math.ceil(lease_ttl) + __LEASE_KEY_GRACE__)
return {1, new_minute, concurrent + 1, 'ok', expiry}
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
    """

    def __init__(self, provider_name: str) -> None:
        self.provider_name = provider_name
        super().__init__(
            f"Search busy for {provider_name}: the shared rate limit is full. Try again shortly."
        )


def _is_redis_connection_failure(exc: BaseException) -> bool:
    """True when Redis cannot be reached.

    A command timeout is not a connection failure: the EVAL may already have
    applied, and treating it as "Redis is down" would bypass the global limit.
    """
    if redis_exceptions is not None and isinstance(exc, redis_exceptions.TimeoutError):
        return False
    if redis_exceptions is not None and isinstance(exc, redis_exceptions.ConnectionError):
        return True
    # asyncio.wait_for on connect/ping, DNS failures, and refused connections.
    return isinstance(exc, (TimeoutError, ConnectionError, OSError))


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
            # Allow burst of up to 2x the per-minute limit
            self.bucket_capacity = max(2, self.max_requests_per_minute // 30)
        if self.refill_rate is None:
            # Refill at rate to allow max_requests_per_minute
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

    def _keys(self, now: float) -> tuple[str, str, str]:
        minute_bucket = int(now // 60)
        return (
            f"{self.key_prefix}:leases",
            f"{self.key_prefix}:minute:{minute_bucket}",
            f"{self.key_prefix}:concurrent",
        )

    def _interpret(self, result: Any, token: str, now: float) -> tuple[bool, float, str]:
        success = int(result[0]) == 1
        minute_count = int(result[1])
        reason = ""
        if len(result) > 3 and result[3] is not None:
            reason = _decode_redis_value(result[3])
        next_expiry = 0.0
        if len(result) > 4 and result[4] is not None:
            next_expiry = float(result[4])
        if success:
            return True, 0.0, token
        if not reason:
            if minute_count >= self.config.max_requests_per_minute:
                reason = "minute"
            else:
                reason = "concurrent"
        if reason == "minute":
            wait = 60 - (now % 60) + 0.05
        else:
            # Lease scores are the dead-holder expiry (often minutes away), not
            # the moment a live holder will release. Poll briefly so a release
            # is noticed inside the acquire budget instead of sleeping the TTL.
            if 0 < next_expiry - now < 0.05:
                wait = max(0.01, next_expiry - now)
            else:
                wait = 0.05
        return False, wait, token

    async def acquire(self, token: str | None = None) -> tuple[bool, float, str]:
        """
        Try to take a concurrency lease and one minute-budget unit.

        Returns:
            (success, wait_time_seconds, token). The same token is reused on
            retry so a lost reply cannot double-apply the script.
        """
        lease_token = token or str(uuid.uuid4())
        now = time.time()
        leases_key, minute_key, legacy_key = self._keys(now)
        result = await self.redis.eval(
            self.ACQUIRE_SCRIPT,
            3,
            leases_key,
            minute_key,
            legacy_key,
            f"{now:.6f}",
            f"{float(self.config.lease_ttl_seconds):.3f}",
            str(int(self.config.max_concurrent)),
            str(int(self.config.max_requests_per_minute)),
            str(MINUTE_KEY_TTL_SECONDS),
            lease_token,
        )
        return self._interpret(result, lease_token, now)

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

    async def _ensure_redis_connection(self) -> Any:
        """Return an async Redis client bound to the running event loop."""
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
                await asyncio.wait_for(client.ping(), timeout=1.0)
                return client
            except Exception as exc:
                await self._discard_loop_client(loop, client)
                if _is_redis_connection_failure(exc):
                    self._mark_redis_unreachable(exc)
                    return None
                client = None

        opened: Any = None
        try:
            opened = aioredis.from_url(self._redis_url, **self._redis_client_kwargs())
            await asyncio.wait_for(opened.ping(), timeout=2.0)
        except Exception as exc:
            if opened is not None:
                try:
                    await self._aclose_client(opened)
                except Exception:
                    logger.debug(
                        "Failed to close a Redis client that did not connect", exc_info=True
                    )
            self._mark_redis_unreachable(exc)
            return None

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
        if not self._redis_url or not REDIS_AVAILABLE or redis is None:
            raise RuntimeError("Redis sync client is unavailable")
        with self._redis_lock:
            if self._sync_client is None:
                pool = redis.BlockingConnectionPool.from_url(
                    self._redis_url,
                    max_connections=1,
                    timeout=2,
                    decode_responses=True,
                    socket_connect_timeout=2,
                    socket_timeout=2,
                    retry_on_timeout=False,
                )
                self._sync_client = redis.Redis(connection_pool=pool)
            return self._sync_client

    def _release_redis_token(self, provider_name: str, token: str) -> None:
        """ZREM the lease. Safe to call more than once."""
        try:
            client = self._get_sync_redis()
            leases_key = f"rate_limit:{provider_name}:leases"
            client.eval(RELEASE_LEASE_SCRIPT, 1, leases_key, token)
        except Exception as exc:
            logger.warning(
                "Redis lease release failed for %s: %s",
                provider_name,
                exc,
                exc_info=True,
            )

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

    async def _sleep_budget(self, started: float, wait_time: float) -> bool:
        """Sleep up to the remaining acquire budget. False when the cap is spent."""
        remaining = REDIS_ACQUIRE_MAX_SECONDS - (time.monotonic() - started)
        if remaining <= 0:
            return False
        sleep_for = min(max(wait_time, 0.0), remaining)
        if sleep_for > 0:
            await asyncio.sleep(sleep_for)
        return time.monotonic() - started < REDIS_ACQUIRE_MAX_SECONDS

    async def _acquire_redis_or_fallback(
        self, provider_name: str, config: ProviderRateLimitConfig
    ) -> str | None:
        """Return a Redis lease token, None when Redis is unreachable, or raise busy."""
        token = str(uuid.uuid4())
        started = time.monotonic()
        retries = 0
        saw_connection_failure = False
        maybe_applied = False

        while retries < REDIS_ACQUIRE_MAX_RETRIES:
            if time.monotonic() - started >= REDIS_ACQUIRE_MAX_SECONDS:
                break
            client = await self._ensure_redis_connection()
            if client is None:
                saw_connection_failure = True
                break
            redis_limiter = RedisRateLimiter(client, provider_name, config)
            try:
                success, wait_time, token = await redis_limiter.acquire(token)
            except Exception as exc:
                # A client-side loop mismatch is raised before Redis runs the script.
                client_side = "different loop" in str(exc)
                maybe_applied = maybe_applied or not client_side
                try:
                    loop = asyncio.get_running_loop()
                except RuntimeError:
                    loop = None
                if _is_redis_connection_failure(exc):
                    saw_connection_failure = True
                    self._mark_redis_unreachable(exc)
                    if loop is not None:
                        await self._discard_loop_client(loop, client)
                    break
                if client_side and loop is not None:
                    await self._discard_loop_client(loop, client)
                logger.warning(
                    "Redis acquire error for %s (%s); not bypassing the global limit",
                    provider_name,
                    exc,
                )
                retries += 1
                if not await self._sleep_budget(started, 0.2):
                    break
                continue

            if success:
                self._mark_redis_healthy()
                self._remember_lease(token, provider_name, "redis")
                self._record_request_time(provider_name)
                try:
                    if config.delay_between_requests > 0:
                        await asyncio.sleep(config.delay_between_requests)
                except BaseException:
                    self.release(provider_name, token)
                    raise
                return token

            logger.warning(
                "Redis rate limit reached for %s. Waiting %.2fs (retry %s/%s)",
                provider_name,
                wait_time,
                retries,
                REDIS_ACQUIRE_MAX_RETRIES,
            )
            if not await self._sleep_budget(started, max(wait_time, 0.05)):
                break
            retries += 1

        if maybe_applied:
            # A timed-out EVAL may have inserted this token. Drop it before we
            # refuse the call or fall back, so the slot cannot stick.
            self._release_redis_token(provider_name, token)

        if saw_connection_failure and self._redis_temporarily_down():
            return None

        logger.warning(
            "Search busy for %s after %.1fs; the global rate limit stays in force.",
            provider_name,
            time.monotonic() - started,
        )
        raise SearchBusyError(provider_name)

    async def _acquire_memory(self, provider_name: str, config: ProviderRateLimitConfig) -> str:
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
            await asyncio.sleep(wait_time)

        try:
            if config.delay_between_requests > 0:
                await asyncio.sleep(config.delay_between_requests)
        except BaseException:
            self.release(provider_name, token)
            raise
        return token

    async def acquire(self, provider_name: str = "default") -> str:
        """
        Acquire permission to make a request.

        Returns the lease token. Pass it to release(). When Redis is reachable,
        a full limit raises SearchBusyError instead of using the local limiter.
        """
        config = self._get_provider_config(provider_name)
        await self._await_circuit(provider_name, config)

        if self._should_try_redis():
            token = await self._acquire_redis_or_fallback(provider_name, config)
            if token is not None:
                return token

        return await self._acquire_memory(provider_name, config)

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
        remove someone else's slot. Redis release is a ZREM of this token.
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
