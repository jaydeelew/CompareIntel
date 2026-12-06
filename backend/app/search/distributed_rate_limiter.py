"""
Distributed rate limiter with Redis backend and in-memory fallback.

This module provides a production-ready distributed rate limiting solution
that works across multiple Gunicorn workers using Redis, with graceful
fallback to in-memory rate limiting if Redis is unavailable.

Features:
- Token bucket algorithm (better burst handling than sliding window)
- Redis-based distributed coordination across workers
- Circuit breaker pattern for API failures
- Adaptive rate limiting based on API responses
- Graceful degradation to in-memory if Redis unavailable
"""

import asyncio
import logging
import threading
import time
import weakref
from collections import deque
from dataclasses import dataclass
from enum import Enum
from typing import Any

try:
    import redis  # Synchronous Redis client for release operations
    import redis.asyncio as aioredis

    REDIS_AVAILABLE = True
except ImportError:
    REDIS_AVAILABLE = False
    aioredis = None
    redis = None

from ..config.settings import settings

# Import cache from the original rate limiter
from .rate_limiter import SearchResultCache

logger = logging.getLogger(__name__)

# Stop retrying Redis once either bound is hit. 100 immediate refusals, or a
# long per-attempt wait, used to stall a search for the full 120s timeout.
REDIS_ACQUIRE_MAX_RETRIES = 100
REDIS_ACQUIRE_MAX_SECONDS = 10.0

# Decrement a concurrency slot only when it is still positive. A bare DECR on a
# slot this request never acquired drives the counter below zero and weakens
# the provider limit for everyone else.
RELEASE_CONCURRENCY_SCRIPT = """
local current = tonumber(redis.call('GET', KEYS[1]) or '0') or 0
if current > 0 then
    return redis.call('DECR', KEYS[1])
end
return 0
"""


def _close_async_redis_client_sync(client: Any) -> None:
    """Close an asyncio Redis client's sockets without a running event loop.

    Search threads close their loop before the cached client can be awaited.
    redis-py only exposes an async close, so drop the pool the same way the
    client does when it is collected outside a task.
    """
    pool = getattr(client, "connection_pool", None)
    if pool is None:
        return
    connections: list[Any] = []
    for attr in ("_available_connections", "_in_use_connections"):
        bucket = getattr(pool, attr, None)
        if not bucket:
            continue
        try:
            connections.extend(list(bucket))
        except Exception:
            logger.debug("Failed to snapshot Redis pool connections", exc_info=True)
    for conn in connections:
        closer = getattr(conn, "_close", None)
        if closer is None:
            continue
        try:
            closer()
        except Exception:
            logger.debug("Failed to close Redis connection", exc_info=True)
    for attr in ("_available_connections", "_in_use_connections"):
        bucket = getattr(pool, attr, None)
        if bucket is not None and hasattr(bucket, "clear"):
            try:
                bucket.clear()
            except Exception:
                logger.debug("Failed to clear Redis connection pool", exc_info=True)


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
    bucket_capacity: int = None  # Max tokens (burst capacity)
    refill_rate: float = None  # Tokens per second

    def __post_init__(self):
        """Set defaults for token bucket if not provided."""
        if self.bucket_capacity is None:
            # Allow burst of up to 2x the per-minute limit
            self.bucket_capacity = max(2, self.max_requests_per_minute // 30)
        if self.refill_rate is None:
            # Refill at rate to allow max_requests_per_minute
            self.refill_rate = self.max_requests_per_minute / 60.0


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
        self.last_failure_time = None
        self._lock = threading.Lock()

    def record_success(self):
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

    def record_failure(self):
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
    """Redis-based distributed rate limiter with atomic operations."""

    # Lua script for atomic rate limit check and increment
    # This ensures no race conditions between workers
    ACQUIRE_SCRIPT = """
    local minute_key = KEYS[1]
    local concurrent_key = KEYS[2]
    local minute_limit = tonumber(ARGV[1])
    local concurrent_limit = tonumber(ARGV[2])
    local expire_seconds = tonumber(ARGV[3])
    
    -- Increment counters first (atomic operation)
    local minute_count = redis.call('INCR', minute_key)
    redis.call('EXPIRE', minute_key, expire_seconds)
    local concurrent_count = redis.call('INCR', concurrent_key)
    
    -- Check limits AFTER incrementing (prevents race conditions)
    if minute_count > minute_limit then
        -- Exceeded limit, decrement and return failure
        redis.call('DECR', minute_key)
        redis.call('DECR', concurrent_key)
        return {0, minute_count - 1, concurrent_count - 1}  -- Rate limit exceeded
    end
    
    if concurrent_count > concurrent_limit then
        -- Exceeded limit, decrement and return failure
        redis.call('DECR', minute_key)
        redis.call('DECR', concurrent_key)
        return {0, minute_count - 1, concurrent_count - 1}  -- Concurrent limit exceeded
    end
    
    return {1, minute_count, concurrent_count}  -- Success
    """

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
        # Load Lua script once for efficiency
        self._acquire_script_sha = None

    async def _ensure_script_loaded(self):
        """Ensure Lua script is loaded in Redis (skipped - using EVAL directly to avoid event loop issues)."""
        # Skip script loading optimization - use EVAL directly to avoid event loop mismatches
        # The performance difference is minimal and this avoids complex event loop handling
        self._acquire_script_sha = None

    async def acquire(self) -> tuple[bool, float]:
        """
        Try to acquire permission for a request atomically.

        Returns:
            Tuple of (success, wait_time_seconds)
        """
        now = time.time()
        minute_key = f"{self.key_prefix}:minute:{int(now // 60)}"
        concurrent_key = f"{self.key_prefix}:concurrent"

        try:
            # Use EVAL directly (skipping script loading to avoid event loop issues)
            result = await self.redis.eval(
                self.ACQUIRE_SCRIPT,
                2,  # Number of keys
                minute_key,
                concurrent_key,
                str(self.config.max_requests_per_minute),
                str(self.config.max_concurrent),
                "60",  # Expire seconds
            )

            success = result[0] == 1
            minute_count = result[1]
            concurrent_count = result[2]

            if not success:
                # Calculate wait time
                if minute_count >= self.config.max_requests_per_minute:
                    wait_time = 60 - (now % 60) + 0.1
                else:
                    wait_time = 0.1  # Retry quickly for concurrent limit
                return False, wait_time

            return True, 0.0

        except Exception as e:
            logger.error(f"Redis acquire error: {e}")
            # Fallback: try simple increment and check (non-atomic but better than nothing)
            try:
                pipe = self.redis.pipeline()
                pipe.get(minute_key)
                pipe.get(concurrent_key)
                pipe.incr(minute_key)
                pipe.expire(minute_key, 60)
                pipe.incr(concurrent_key)
                results = await pipe.execute()

                # results[0] = minute_count (before increment), results[1] = concurrent_count (before increment)
                # results[2] = minute_count (after increment), results[3] = expire result, results[4] = concurrent_count (after increment)
                minute_count_after = results[2] or 1
                concurrent_count_after = results[4] or 1

                if minute_count_after > self.config.max_requests_per_minute:
                    await self.redis.decr(minute_key)
                    await self.redis.decr(concurrent_key)
                    wait_time = 60 - (now % 60) + 0.1
                    return False, wait_time

                if concurrent_count_after > self.config.max_concurrent:
                    await self.redis.decr(minute_key)
                    await self.redis.decr(concurrent_key)
                    return False, 0.1

                return True, 0.0
            except Exception as e2:
                logger.error(f"Redis fallback acquire also failed: {e2}")
                raise

    async def release(self):
        """Release concurrent slot, never driving the counter below zero."""
        concurrent_key = f"{self.key_prefix}:concurrent"
        try:
            new_value = await self.redis.eval(RELEASE_CONCURRENCY_SCRIPT, 1, concurrent_key)
            logger.debug(
                f"Redis release for {self.provider_name}: "
                f"counter -> {new_value} (key: {concurrent_key})"
            )
        except Exception as e:
            logger.warning(f"Redis release error for {self.provider_name}: {e}", exc_info=True)
            # Don't raise - release is best-effort


class DistributedSearchRateLimiter:
    """
    Production-ready distributed rate limiter.

    Uses Redis for coordination across workers, with in-memory fallback.
    Implements token bucket algorithm and circuit breaker pattern.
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

        # Redis setup. Async clients are not stored in self.redis_client for
        # command use: each search thread runs its own event loop, and a shared
        # client raises "Future attached to a different loop".
        self.redis_client = None
        self.use_redis = False
        self._redis_lock = threading.Lock()
        self._redis_url = redis_url
        self._redis_connection_verified = False
        self._redis_clients_by_loop: weakref.WeakKeyDictionary[Any, Any] = (
            weakref.WeakKeyDictionary()
        )
        self._redis_clients_lock = threading.Lock()
        # Slots acquired by the calling thread. release() on a timeout thread
        # must not DECR a concurrency key this thread never incremented.
        self._held_slots = threading.local()

        if redis_url and REDIS_AVAILABLE:
            try:
                self._init_redis(redis_url)
            except Exception as e:
                logger.warning(f"Failed to initialize Redis: {e}. Using in-memory fallback.")

        # In-memory fallback (per-worker)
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
        # Import here to avoid circular import with rate_limiter.py
        self.cache = SearchResultCache(ttl_seconds=settings.search_cache_ttl_seconds)

    def _init_redis(self, redis_url: str):
        """Enable Redis. Clients are opened later on the running event loop."""
        if not REDIS_AVAILABLE:
            return

        self._redis_url = redis_url
        self.use_redis = True
        self.redis_client = None
        logger.debug("Redis enabled; async clients are created per event loop")

    def _redis_client_kwargs(self) -> dict[str, Any]:
        return {
            "encoding": "utf-8",
            "decode_responses": True,
            "socket_connect_timeout": 5,
            "socket_timeout": 5,
            "retry_on_timeout": True,
            "health_check_interval": 30,
        }

    def _attach_loop_client(self, loop: asyncio.AbstractEventLoop, client: Any) -> None:
        """Cache `client` for `loop` and close it when the loop is collected."""
        finalizer = weakref.finalize(loop, _close_async_redis_client_sync, client)
        try:
            client._compareintel_finalizer = finalizer
        except Exception:
            logger.debug("Could not attach Redis client finalizer", exc_info=True)
        self._redis_clients_by_loop[loop] = client

    def _evict_closed_loop_clients(self) -> None:
        """Drop clients whose event loop has already been closed."""
        stale: list[Any] = []
        with self._redis_clients_lock:
            for loop, client in list(self._redis_clients_by_loop.items()):
                is_closed = getattr(loop, "is_closed", None)
                if callable(is_closed) and is_closed():
                    self._redis_clients_by_loop.pop(loop, None)
                    stale.append(client)
        for client in stale:
            finalizer = getattr(client, "_compareintel_finalizer", None)
            if finalizer is not None:
                try:
                    finalizer.detach()
                except Exception:
                    logger.debug("Could not detach Redis client finalizer", exc_info=True)
            _close_async_redis_client_sync(client)

    async def _aclose_client(self, client: Any) -> None:
        finalizer = getattr(client, "_compareintel_finalizer", None)
        if finalizer is not None:
            try:
                finalizer.detach()
            except Exception:
                logger.debug("Could not detach Redis client finalizer", exc_info=True)
        try:
            await client.aclose(close_connection_pool=True)
        except Exception:
            logger.debug("Async Redis close failed; closing sockets directly", exc_info=True)
            _close_async_redis_client_sync(client)

    async def _discard_loop_client(self, loop: asyncio.AbstractEventLoop, client: Any) -> None:
        with self._redis_clients_lock:
            if self._redis_clients_by_loop.get(loop) is client:
                self._redis_clients_by_loop.pop(loop, None)
        await self._aclose_client(client)

    async def _ensure_redis_connection(self) -> Any:
        """Return an async Redis client bound to the running event loop.

        A client cached on the limiter instance is bound to the loop that first
        used it. The next search thread then fails with "Future attached to a
        different loop". Callers must use the returned client and must not read
        a shared `self.redis_client` after another thread may have replaced it.
        """
        if not self.use_redis or not self._redis_url or not REDIS_AVAILABLE or aioredis is None:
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
            except Exception:
                await self._discard_loop_client(loop, client)

        client = None
        try:
            client = aioredis.from_url(self._redis_url, **self._redis_client_kwargs())
            await asyncio.wait_for(client.ping(), timeout=2.0)
        except Exception as e:
            logger.warning(f"Redis connection failed: {e}. Falling back to in-memory.")
            if client is not None:
                await self._aclose_client(client)
            return None

        with self._redis_clients_lock:
            existing = self._redis_clients_by_loop.get(loop)
            if existing is not None:
                winner = existing
                spare = client
            else:
                self._attach_loop_client(loop, client)
                winner = client
                spare = None
                if not self._redis_connection_verified:
                    logger.info("✅ Redis connection verified")
                    self._redis_connection_verified = True
        if spare is not None:
            await self._aclose_client(spare)
        return winner

    def _mark_slot(self, provider_name: str, via_redis: bool) -> None:
        """Remember that this thread acquired a slot."""
        held = getattr(self._held_slots, "stack", None)
        if held is None:
            held = []
            self._held_slots.stack = held
        held.append((provider_name, via_redis))

    def _take_slot(self, provider_name: str) -> bool | None:
        """Pop this thread's newest slot for `provider_name`.

        Returns True for a Redis slot, False for an in-memory slot, and None
        when this thread never acquired one.
        """
        held = getattr(self._held_slots, "stack", None)
        if not held:
            return None
        for index in range(len(held) - 1, -1, -1):
            name, via_redis = held[index]
            if name == provider_name:
                held.pop(index)
                return via_redis
        return None

    def _get_provider_config(self, provider_name: str) -> ProviderRateLimitConfig:
        """Get configuration for provider."""
        return self.provider_configs.get(provider_name, self.default_config)

    def _release_redis_sync(self, provider_name: str):
        """Release Redis counter synchronously (for use when no event loop available or in threads)."""
        if not self._redis_url or not REDIS_AVAILABLE or redis is None:
            logger.warning(
                f"Cannot use synchronous Redis release for {provider_name}: "
                f"redis_url={bool(self._redis_url)}, REDIS_AVAILABLE={REDIS_AVAILABLE}, redis={redis is not None}"
            )
            return

        try:
            # Parse Redis URL to get connection details
            from urllib.parse import urlparse

            parsed = urlparse(self._redis_url)

            # Create synchronous Redis client
            sync_client = redis.Redis(
                host=parsed.hostname or "localhost",
                port=parsed.port or 6379,
                db=int(parsed.path.lstrip("/")) if parsed.path else 0,
                decode_responses=True,
                socket_connect_timeout=2,
                socket_timeout=2,
            )

            # Floor at zero. A bare DECR creates a negative counter when this
            # request never acquired the slot (search timeout, or a second
            # release from a finally block).
            concurrent_key = f"rate_limit:{provider_name}:concurrent"
            new_value = sync_client.eval(RELEASE_CONCURRENCY_SCRIPT, 1, concurrent_key)

            logger.debug(
                f"🔓 Synchronous Redis release for {provider_name}: "
                f"counter -> {new_value} (key: {concurrent_key})"
            )

            sync_client.close()
        except Exception as e:
            logger.warning(
                f"Synchronous Redis release error for {provider_name}: {e}", exc_info=True
            )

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
        return (
            self._locks[provider_name],
            self._buckets[provider_name],
            self._request_times[provider_name],
            self._concurrent_counts[provider_name],
        )

    async def acquire(self, provider_name: str = "default") -> None:
        """
        Acquire permission to make a request.

        Uses Redis if available, otherwise falls back to in-memory.
        """
        config = self._get_provider_config(provider_name)

        # Check circuit breaker
        if self.enable_circuit_breaker:
            lock, _, _, _ = self._get_provider_state(provider_name)
            with lock:
                circuit_breaker = self._circuit_breakers[provider_name]
                if not circuit_breaker.can_proceed():
                    wait_time = config.delay_between_requests * 2
                    logger.warning(
                        f"🚫 Circuit breaker OPEN for {provider_name}. "
                        f"Waiting {wait_time:.1f}s before retry."
                    )
                    await asyncio.sleep(wait_time)
                    # Try again
                    with lock:
                        if not circuit_breaker.can_proceed():
                            raise Exception(
                                f"Circuit breaker is OPEN for {provider_name}. "
                                f"API is currently unavailable."
                            )

        # Try Redis first if available. Hold the client returned for THIS loop;
        # self.redis_client is shared and may belong to another thread's loop.
        redis_client = await self._ensure_redis_connection()
        if redis_client is not None:
            retry_count = 0
            started = time.monotonic()
            gave_up = False

            while retry_count < REDIS_ACQUIRE_MAX_RETRIES:
                if time.monotonic() - started >= REDIS_ACQUIRE_MAX_SECONDS:
                    gave_up = True
                    break
                try:
                    redis_limiter = RedisRateLimiter(redis_client, provider_name, config)
                    success, wait_time = await redis_limiter.acquire()
                    if success:
                        self._mark_slot(provider_name, via_redis=True)
                        # Also update local state for monitoring
                        lock, _bucket, request_times, _ = self._get_provider_state(provider_name)
                        with lock:
                            request_times.append(time.time())
                        logger.debug(
                            f"✅ Acquired rate limiter slot for {provider_name} via Redis "
                            f"(retry {retry_count})"
                        )
                        if config.delay_between_requests > 0:
                            await asyncio.sleep(config.delay_between_requests)
                        return
                    # Rate limit reached - wait and retry, but not past the budget.
                    remaining = REDIS_ACQUIRE_MAX_SECONDS - (time.monotonic() - started)
                    if remaining <= 0:
                        gave_up = True
                        break
                    sleep_for = min(max(wait_time, 0.0), remaining)
                    logger.warning(
                        f"⏸️ Redis rate limit reached for {provider_name}. "
                        f"Waiting {sleep_for:.2f}s "
                        f"(retry {retry_count}/{REDIS_ACQUIRE_MAX_RETRIES})"
                    )
                    await asyncio.sleep(sleep_for)
                    retry_count += 1
                    continue
                except Exception as e:
                    logger.warning(f"Redis error ({e}), falling back to in-memory rate limiting")
                    self.use_redis = False
                    self._redis_connection_verified = False
                    break  # Exit loop and fall back to in-memory

            if gave_up or retry_count >= REDIS_ACQUIRE_MAX_RETRIES:
                logger.error(
                    f"Max retries ({REDIS_ACQUIRE_MAX_RETRIES}) or "
                    f"{REDIS_ACQUIRE_MAX_SECONDS:.0f}s exceeded for {provider_name}. "
                    f"Falling back to in-memory rate limiting."
                )
                self.use_redis = False

        # In-memory fallback (token bucket + sliding window)
        lock, bucket, request_times, concurrent_count_ref = self._get_provider_state(provider_name)

        while True:
            with lock:
                now = time.time()

                # Clean old requests from sliding window
                while request_times and (now - request_times[0]) > 60:
                    request_times.popleft()

                # Check concurrent limit
                if self._concurrent_counts[provider_name] >= config.max_concurrent:
                    wait_time = 0.1
                # Check per-minute limit
                elif len(request_times) >= config.max_requests_per_minute:
                    oldest = request_times[0]
                    wait_time = 60 - (now - oldest) + 0.1
                    self._rate_limit_events[provider_name] = (
                        self._rate_limit_events.get(provider_name, 0) + 1
                    )
                    logger.warning(
                        f"⏸️ Rate limit reached for {provider_name} "
                        f"({len(request_times)}/{config.max_requests_per_minute}). "
                        f"Waiting {wait_time:.2f}s"
                    )
                # Check token bucket
                elif not bucket.consume(1):
                    wait_time = bucket.get_wait_time(1)
                    logger.warning(
                        f"⏸️ Token bucket empty for {provider_name}. Waiting {wait_time:.2f}s"
                    )
                else:
                    # Success - acquire slot
                    self._concurrent_counts[provider_name] += 1
                    request_times.append(now)
                    self._mark_slot(provider_name, via_redis=False)
                    logger.warning(
                        f"✅ Acquired rate limiter slot for {provider_name} "
                        f"({len(request_times)}/{config.max_requests_per_minute} in window, "
                        f"{self._concurrent_counts[provider_name]}/{config.max_concurrent} concurrent)"
                    )
                    break

            await asyncio.sleep(wait_time)

        # Add delay between requests
        if config.delay_between_requests > 0:
            await asyncio.sleep(config.delay_between_requests)

    def release(self, provider_name: str = "default"):
        """
        Release concurrent slot (synchronous for compatibility).

        This method is synchronous for compatibility with the old rate limiter interface.
        Redis release is handled asynchronously in the background when possible.

        A release from a thread that did not acquire (the search-timeout path,
        or a second release from a finally/except pair) is a no-op. Releasing
        anyway decrements another request's concurrency slot.
        """
        via_redis = self._take_slot(provider_name)
        if via_redis is None:
            logger.debug(
                f"Skipping rate limiter release for {provider_name}; "
                f"this thread holds no acquired slot"
            )
            return

        if not via_redis:
            lock, _, _, _ = self._get_provider_state(provider_name)
            with lock:
                old_count = self._concurrent_counts[provider_name]
                self._concurrent_counts[provider_name] = max(
                    0, self._concurrent_counts[provider_name] - 1
                )
                logger.debug(
                    f"🔓 Released rate limiter slot for {provider_name} "
                    f"(in-memory: {old_count} -> {self._concurrent_counts[provider_name]})"
                )
            return

        # This thread acquired a Redis slot. Release that slot only.
        if self._redis_url and REDIS_AVAILABLE:
            # Check if we're in a thread (threading.current_thread() != threading.main_thread())
            # or if there's no reliable event loop - use synchronous release for reliability
            import threading as threading_module

            current_thread = threading_module.current_thread()
            is_main_thread = current_thread == threading_module.main_thread()

            # Use synchronous release when:
            # 1. Not in main thread (background thread)
            # 2. No event loop available
            # 3. Or as a reliable fallback
            use_sync = not is_main_thread

            if use_sync:
                # Use synchronous Redis client for thread contexts
                logger.warning(
                    f"🔓 Using synchronous Redis release for {provider_name} "
                    f"(thread: {current_thread.name})"
                )
                try:
                    self._release_redis_sync(provider_name)
                except Exception as sync_error:
                    logger.warning(
                        f"Synchronous Redis release failed for {provider_name}: {sync_error}",
                        exc_info=True,
                    )
            else:
                # Try async release in main thread
                try:
                    # Try to get the current event loop
                    try:
                        loop = asyncio.get_running_loop()

                        # We're in an async context, schedule the release
                        async def _async_release():
                            try:
                                client = await self._ensure_redis_connection()
                                if client is not None:
                                    redis_limiter = RedisRateLimiter(
                                        client,
                                        provider_name,
                                        self._get_provider_config(provider_name),
                                    )
                                    await redis_limiter.release()
                                    logger.debug(f"✅ Redis release completed for {provider_name}")
                                else:
                                    logger.warning(
                                        f"⚠️ Redis connection failed during release for {provider_name}"
                                    )
                            except Exception as e:
                                logger.warning(
                                    f"Redis release error for {provider_name} (non-critical): {e}",
                                    exc_info=True,
                                )

                        # Schedule but don't await (fire-and-forget)
                        task = loop.create_task(_async_release())

                        # Add error callback to catch any unhandled exceptions
                        def handle_task_exception(task):
                            try:
                                task.result()  # This will raise if task failed
                            except Exception as e:
                                logger.warning(
                                    f"Redis release task failed for {provider_name}: {e}. "
                                    f"Falling back to synchronous release.",
                                    exc_info=True,
                                )
                                # Fallback to synchronous if async fails
                                try:
                                    self._release_redis_sync(provider_name)
                                except Exception:
                                    pass

                        task.add_done_callback(handle_task_exception)
                    except RuntimeError:
                        # No running event loop, use synchronous Redis client as fallback
                        logger.warning(
                            f"⚠️ No event loop available for Redis release of {provider_name}, "
                            f"using synchronous Redis client fallback"
                        )
                        try:
                            self._release_redis_sync(provider_name)
                        except Exception as sync_error:
                            logger.warning(
                                f"Synchronous Redis release failed for {provider_name}: {sync_error}",
                                exc_info=True,
                            )
                except Exception as e:
                    logger.warning(
                        f"Could not schedule async Redis release for {provider_name}: {e}. "
                        f"Trying synchronous fallback.",
                        exc_info=True,
                    )
                    try:
                        self._release_redis_sync(provider_name)
                    except Exception as sync_error:
                        logger.warning(
                            f"Synchronous Redis release fallback also failed for {provider_name}: {sync_error}",
                            exc_info=True,
                        )

    def record_success(self, provider_name: str, response_time: float):
        """Record successful API call for adaptive rate limiting."""
        lock, _, _, _ = self._get_provider_state(provider_name)
        with lock:
            circuit_breaker = self._circuit_breakers[provider_name]
            circuit_breaker.record_success()
            self._api_response_times[provider_name].append(response_time)

    def record_failure(self, provider_name: str, error_type: str = "rate_limit"):
        """Record failed API call."""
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
            "circuit_breaker_enabled": self.enable_circuit_breaker,
            "rate_limit_events": dict(self._rate_limit_events),
            "providers": {},
        }

        for provider_name in self._locks.keys():
            lock, bucket, request_times, concurrent_count = self._get_provider_state(provider_name)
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
