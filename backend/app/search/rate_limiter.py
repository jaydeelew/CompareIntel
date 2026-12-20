"""
Shared rate limiter for search API requests.

This module provides a provider-aware rate limiter to coordinate search requests
across multiple concurrent model requests, preventing API rate limit exhaustion.

Features:
- Provider-specific rate limits
- Request deduplication/caching
- Thread-safe for use from thread pools
- Configurable via environment variables
"""

import asyncio
import hashlib
import json
import logging
import os
import threading
import time
from collections import deque
from dataclasses import dataclass
from typing import Any

from ..cache import SimpleCache
from ..config.settings import settings

logger = logging.getLogger(__name__)


@dataclass
class ProviderRateLimitConfig:
    """Rate limit configuration for a specific provider."""

    max_requests_per_minute: int
    max_concurrent: int
    delay_between_requests: float


class SearchResultCache:
    """Thread-safe cache for search results to enable request deduplication.

    Redis (via SimpleCache) shares one entry across workers. The key is the
    provider plus the lowercased, trimmed query. When Redis is unavailable,
    each instance keeps its own in-memory copy.
    """

    def __init__(self, ttl_seconds: int = 300):
        """
        Initialize the cache.

        Args:
            ttl_seconds: Time-to-live for cached results in seconds
        """
        self.ttl_seconds = ttl_seconds
        self._lock = threading.Lock()
        self._cache: dict[str, tuple[float, Any]] = {}  # query_hash -> (expiry_time, results)
        self._shared_keys: set[str] = set()
        # Per-instance memory fallback. Redis itself is process-wide.
        self._shared = SimpleCache()

    def _hash_query(self, provider_name: str, query: str) -> str:
        """Key on provider plus the lowercased, trimmed query."""
        combined = f"{provider_name}:{query.lower().strip()}"
        digest = hashlib.sha256(combined.encode()).hexdigest()
        return f"search_result:{digest}"

    def _get_local(self, query_hash: str) -> Any | None:
        now = time.time()
        with self._lock:
            if query_hash not in self._cache:
                return None
            expiry_time, results = self._cache[query_hash]
            if now < expiry_time:
                return results
            del self._cache[query_hash]
            return None

    def _store_local(self, query_hash: str, results: Any) -> None:
        expiry_time = time.time() + self.ttl_seconds
        with self._lock:
            self._cache[query_hash] = (expiry_time, results)
            self._shared_keys.add(query_hash)
            # Clean up expired entries periodically (every 100 additions)
            if len(self._cache) % 100 == 0:
                self._cleanup_expired()

    def get(self, provider_name: str, query: str) -> Any | None:
        """
        Get cached results for a query.

        Returns:
            Cached results if available and not expired, None otherwise
        """
        if not settings.search_cache_enabled:
            return None

        query_hash = self._hash_query(provider_name, query)
        local = self._get_local(query_hash)
        if local is not None:
            logger.debug(f"Cache hit for query: {query[:50]}... (provider: {provider_name})")
            return local

        shared = self._shared.get(query_hash)
        if shared is None:
            return None
        self._store_local(query_hash, shared)
        logger.debug(f"Cache hit (shared) for query: {query[:50]}... (provider: {provider_name})")
        return shared

    def set(self, provider_name: str, query: str, results: Any) -> None:
        """Cache search results locally and in Redis when it is available."""
        if not settings.search_cache_enabled:
            return

        query_hash = self._hash_query(provider_name, query)
        self._store_local(query_hash, results)
        self._shared.set(query_hash, results, ttl_seconds=self.ttl_seconds)

    def _cleanup_expired(self) -> None:
        """Remove expired cache entries. Caller holds self._lock."""
        now = time.time()
        expired_keys = [key for key, (expiry_time, _) in self._cache.items() if now >= expiry_time]
        for key in expired_keys:
            del self._cache[key]

    def clear(self) -> None:
        """Clear local entries and the Redis keys this instance wrote."""
        with self._lock:
            keys = list(self._shared_keys)
            self._shared_keys.clear()
            self._cache.clear()
        for key in keys:
            self._shared.delete(key)
        self._shared.clear()


class SearchRateLimiter:
    """
    Provider-aware rate limiter for search API requests.

    Uses a sliding window algorithm to limit the rate of search requests
    per provider. Thread-safe for use from thread pools.
    """

    def __init__(
        self,
        default_max_requests_per_minute: int = 20,
        default_max_concurrent: int = 3,
        default_delay_between_requests: float = 1.0,
        provider_configs: dict[str, ProviderRateLimitConfig] | None = None,
    ):
        """
        Initialize the rate limiter.

        Args:
            default_max_requests_per_minute: Default max requests per minute
            default_max_concurrent: Default max concurrent requests
            default_delay_between_requests: Default delay between requests
            provider_configs: Optional provider-specific configurations
        """
        self.default_config = ProviderRateLimitConfig(
            max_requests_per_minute=default_max_requests_per_minute,
            max_concurrent=default_max_concurrent,
            delay_between_requests=default_delay_between_requests,
        )

        # Provider-specific configurations
        self.provider_configs: dict[str, ProviderRateLimitConfig] = provider_configs or {}

        # Thread-safe locks and state per provider
        self._state_lock = threading.Lock()  # Lock for creating new provider states
        self._locks: dict[str, threading.Lock] = {}
        self._request_times: dict[str, deque] = {}
        self._concurrent_counts: dict[str, int] = {}

        # Cache for request deduplication
        self.cache = SearchResultCache(ttl_seconds=settings.search_cache_ttl_seconds)

        # Monitoring: Track rate limit events
        self._rate_limit_events: dict[str, int] = {}  # provider -> count of rate limit hits

    def _get_provider_config(self, provider_name: str) -> ProviderRateLimitConfig:
        """Get rate limit configuration for a provider."""
        return self.provider_configs.get(provider_name, self.default_config)

    def _get_provider_state(self, provider_name: str) -> tuple[threading.Lock, deque, int]:
        """Get or create thread-safe state for a provider."""
        if provider_name not in self._locks:
            with self._state_lock:
                if provider_name not in self._locks:
                    self._locks[provider_name] = threading.Lock()
                    self._request_times[provider_name] = deque()
                    self._concurrent_counts[provider_name] = 0
                    logger.debug(f"Created rate limiter state for provider: {provider_name}")
        return (
            self._locks[provider_name],
            self._request_times[provider_name],
            self._concurrent_counts[provider_name],
        )

    async def acquire(self, provider_name: str = "default") -> None:
        """
        Acquire permission to make a search request for a provider.

        Args:
            provider_name: Name of the search provider (e.g., "brave", "tavily")

        This method will wait if necessary to respect rate limits.
        """
        config = self._get_provider_config(provider_name)
        lock, request_times, concurrent_count_ref = self._get_provider_state(provider_name)

        # Wait for concurrent request slot and check rate limit
        while True:
            with lock:
                now = time.time()

                # Remove old requests from sliding window (older than 1 minute)
                while request_times and (now - request_times[0]) > 60:
                    request_times.popleft()

                # Check concurrent limit
                if self._concurrent_counts[provider_name] >= config.max_concurrent:
                    # Wait a bit before checking again
                    wait_time = 0.1
                # Check rate limit
                elif len(request_times) >= config.max_requests_per_minute:
                    # Calculate wait time until oldest request expires
                    oldest_request_time = request_times[0]
                    wait_time = 60 - (now - oldest_request_time) + 0.1  # Add small buffer

                    # Track rate limit events for monitoring
                    self._rate_limit_events[provider_name] = (
                        self._rate_limit_events.get(provider_name, 0) + 1
                    )

                    logger.warning(
                        f"⏸️ Search rate limit reached for {provider_name} "
                        f"({len(request_times)}/{config.max_requests_per_minute}). "
                        f"Waiting {wait_time:.2f}s before next request. "
                        f"(Total rate limit hits for {provider_name}: {self._rate_limit_events[provider_name]})"
                    )
                else:
                    # We can proceed - acquire slot and record request
                    self._concurrent_counts[provider_name] += 1
                    request_times.append(now)
                    logger.warning(
                        f"✅ Acquired search rate limiter slot for {provider_name} "
                        f"({len(request_times)}/{config.max_requests_per_minute} requests in window, "
                        f"{self._concurrent_counts[provider_name]}/{config.max_concurrent} concurrent)"
                    )
                    break

            # Wait before checking again
            await asyncio.sleep(wait_time)

        try:
            # Held while the slot is taken, same as the distributed limiter, so
            # a worker cannot recycle a slot faster than delay_between_requests.
            # This in-memory limiter waits out a full minute bucket instead of
            # raising SearchBusyError; only the Redis limiter fails closed at
            # REDIS_ACQUIRE_MAX_SECONDS.
            if config.delay_between_requests > 0:
                await asyncio.sleep(config.delay_between_requests)
        except BaseException:
            # Release concurrent slot on error, including cancellation.
            with lock:
                self._concurrent_counts[provider_name] = max(
                    0, self._concurrent_counts[provider_name] - 1
                )
            raise

    def release(self, provider_name: str = "default", token: str | None = None) -> None:
        """Release the concurrent request slot after request completes.

        `token` is accepted so callers can use the same signature as the
        distributed limiter. The in-memory limiter does not track tokens.
        """
        lock, _, _ = self._get_provider_state(provider_name)
        with lock:
            self._concurrent_counts[provider_name] = max(
                0, self._concurrent_counts[provider_name] - 1
            )

    def get_stats(self) -> dict[str, Any]:
        """
        Get monitoring statistics for the rate limiter.

        Returns:
            Dictionary with statistics including rate limit events, cache stats, etc.
        """
        stats = {
            "rate_limit_events": dict(self._rate_limit_events),
            "cache_enabled": settings.search_cache_enabled,
            "cache_size": len(self.cache._cache) if hasattr(self.cache, "_cache") else 0,
            "providers": {},
        }

        # Get per-provider stats
        for provider_name in self._locks.keys():
            lock, request_times, concurrent_count = self._get_provider_state(provider_name)
            config = self._get_provider_config(provider_name)
            with lock:
                stats["providers"][provider_name] = {
                    "requests_in_window": len(request_times),
                    "max_requests_per_minute": config.max_requests_per_minute,
                    "current_concurrent": self._concurrent_counts[provider_name],
                    "max_concurrent": config.max_concurrent,
                    "delay_between_requests": config.delay_between_requests,
                    "rate_limit_hits": self._rate_limit_events.get(provider_name, 0),
                }

        return stats


def _parse_provider_configs() -> dict[str, ProviderRateLimitConfig]:
    """Parse provider-specific rate limit configurations from settings."""
    if not settings.search_provider_rate_limits:
        return {}

    try:
        config_dict = json.loads(settings.search_provider_rate_limits)
        provider_configs = {}

        for provider_name, config in config_dict.items():
            provider_configs[provider_name] = ProviderRateLimitConfig(
                max_requests_per_minute=config.get(
                    "max_requests_per_minute", settings.search_rate_limit_per_minute
                ),
                max_concurrent=config.get("max_concurrent", settings.search_max_concurrent),
                delay_between_requests=config.get(
                    "delay_between_requests", settings.search_delay_between_requests
                ),
            )

        return provider_configs
    except (json.JSONDecodeError, KeyError, TypeError) as e:
        logger.warning(f"Failed to parse provider rate limit config: {e}. Using defaults.")
        return {}


# Global rate limiter instance
_global_rate_limiter: SearchRateLimiter | None = None
_global_rate_limiter_lock = threading.Lock()


def get_rate_limiter():
    """
    Get the global search rate limiter instance (thread-safe).

    Returns distributed rate limiter if Redis is enabled, otherwise in-memory.
    """
    global _global_rate_limiter
    if _global_rate_limiter is None:
        with _global_rate_limiter_lock:
            if _global_rate_limiter is None:
                # Try to use distributed rate limiter if Redis is enabled
                if settings.redis_enabled and settings.redis_url:
                    try:
                        from .distributed_rate_limiter import (
                            DistributedSearchRateLimiter,
                            ProviderRateLimitConfig,
                        )

                        provider_configs = _parse_provider_configs_distributed()
                        default_config = ProviderRateLimitConfig(
                            max_requests_per_minute=settings.search_rate_limit_per_minute,
                            max_concurrent=settings.search_max_concurrent,
                            delay_between_requests=settings.search_delay_between_requests,
                        )

                        _global_rate_limiter = DistributedSearchRateLimiter(
                            default_config=default_config,
                            provider_configs=provider_configs,
                            redis_url=settings.redis_url,
                            enable_circuit_breaker=settings.search_circuit_breaker_enabled,
                        )

                        logger.info(
                            f"Search rate limiter: Redis ({settings.search_rate_limit_per_minute} req/min)"
                        )
                        return _global_rate_limiter
                    except Exception as e:
                        logger.warning(
                            f"Failed to initialize distributed rate limiter: {e}. "
                            f"Falling back to in-memory rate limiter."
                        )

                # Fallback to in-memory rate limiter
                provider_configs = _parse_provider_configs()
                _global_rate_limiter = SearchRateLimiter(
                    default_max_requests_per_minute=settings.search_rate_limit_per_minute,
                    default_max_concurrent=settings.search_max_concurrent,
                    default_delay_between_requests=settings.search_delay_between_requests,
                    provider_configs=provider_configs,
                )
                worker_count = os.getenv("WEB_CONCURRENCY") or os.getenv("GUNICORN_WORKERS", "2")
                total_capacity = settings.search_rate_limit_per_minute * int(worker_count)
                logger.info(
                    f"Search rate limiter: in-memory ({settings.search_rate_limit_per_minute} req/min, "
                    f"{worker_count} workers)"
                )
    return _global_rate_limiter


def _parse_provider_configs_distributed() -> dict[str, Any]:
    """Parse provider configs for distributed rate limiter."""
    from .distributed_rate_limiter import ProviderRateLimitConfig

    if not settings.search_provider_rate_limits:
        return {}

    try:
        config_dict = json.loads(settings.search_provider_rate_limits)
        provider_configs = {}

        for provider_name, config in config_dict.items():
            provider_configs[provider_name] = ProviderRateLimitConfig(
                max_requests_per_minute=config.get(
                    "max_requests_per_minute", settings.search_rate_limit_per_minute
                ),
                max_concurrent=config.get("max_concurrent", settings.search_max_concurrent),
                delay_between_requests=config.get(
                    "delay_between_requests", settings.search_delay_between_requests
                ),
                bucket_capacity=config.get("bucket_capacity"),
                refill_rate=config.get("refill_rate"),
            )

        return provider_configs
    except (json.JSONDecodeError, KeyError, TypeError) as e:
        logger.warning(f"Failed to parse provider rate limit config: {e}. Using defaults.")
        return {}


def reset_rate_limiter() -> None:
    """Reset the global rate limiter (useful for testing)."""
    global _global_rate_limiter
    with _global_rate_limiter_lock:
        if _global_rate_limiter:
            _global_rate_limiter.cache.clear()
        _global_rate_limiter = None
