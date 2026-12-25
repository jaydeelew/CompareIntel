"""
Application settings loaded from environment variables.

This module uses Pydantic Settings v2 for type validation and environment variable loading.
All settings are loaded from environment variables with sensible defaults.
"""

from pathlib import Path

from dotenv import load_dotenv
from pydantic import AliasChoices, Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

env_path = Path(__file__).parent.parent.parent / ".env"
if env_path.exists():
    load_dotenv(env_path, override=False)


class Settings(BaseSettings):
    """
    Application settings loaded from environment variables.

    Uses Pydantic Settings v2 for type validation and environment variable loading.
    All fields can be overridden via environment variables.
    """

    # Database
    # Default path is now in backend/data/ directory for clean project structure
    database_url: str = "sqlite:///./data/compareintel.db"

    # Database Connection Pooling (PostgreSQL only)
    # These settings are ignored for SQLite, which uses NullPool.
    # Defaults are sized for production with 2 Gunicorn workers and free-tier Postgres (20-100 connections).
    # Formula: workers × (pool_size + max_overflow) × replicas ≤ database connection limit
    # With defaults: 2 workers × (5 + 10) × 1 replica = 30 total connections (safe for free-tier)
    db_pool_size: int = 5
    db_max_overflow: int = 10
    db_pool_timeout: int = 30
    db_pool_recycle: int = 3600
    db_pool_pre_ping: bool = True

    # Security
    secret_key: str

    # Bearer token for GET /internal/metrics/host (Pulse). Unset/empty disables the endpoint (404).
    metrics_token: str | None = None

    # Bearer token for GET /internal/ops-stats. Unset/empty disables the endpoint (404).
    ops_stats_token: str | None = None

    @field_validator("metrics_token", "ops_stats_token", mode="before")
    @classmethod
    def parse_optional_bearer_token(cls, v):
        """Treat empty env strings as unset so the endpoint stays disabled."""
        if v == "" or v is None:
            return None
        return v

    # API Keys
    # Optional in test environments (when SKIP_CONFIG_VALIDATION is set)
    # Validation function will check this in non-test environments
    openrouter_api_key: str = Field(default="")

    # Search Provider API Keys (Optional)
    brave_search_api_key: str | None = None
    tavily_api_key: str | None = None
    # Optional Google Shopping fallback for link previews (Serper.dev).
    # Unset or blank: the fallback is a no-op (no outbound calls, no errors).
    serper_api_key: str | None = None

    @field_validator("serper_api_key", mode="before")
    @classmethod
    def parse_serper_api_key(cls, v: object) -> object:
        """Treat empty env strings as unset so the shopping fallback stays off."""
        if v is None:
            return None
        if isinstance(v, str):
            stripped = v.strip()
            return stripped or None
        return v

    # reCAPTCHA v3 (Optional - for registration protection)
    recaptcha_secret_key: str | None = None

    # Email (Optional)
    mail_username: str | None = None
    mail_password: str | None = None
    mail_from: str | None = None
    mail_server: str | None = None
    mail_port: int | None = None

    @field_validator("mail_port", mode="before")
    @classmethod
    def parse_mail_port(cls, v):
        """Convert empty strings to None for mail_port."""
        if v == "" or v is None:
            return None
        return v

    @field_validator("recaptcha_secret_key", mode="before")
    @classmethod
    def parse_recaptcha_secret_key(cls, v):
        """Convert empty strings to None for recaptcha_secret_key."""
        if v == "" or v is None:
            return None
        return v

    # Frontend
    frontend_url: str = "http://localhost:5173"

    # Exact browser-extension origins allowed for credentialed CORS.
    # Comma-separated chrome-extension://<id> and/or moz-extension://<id>.
    # Empty/unset allows no extension origins (no wildcards).
    extension_cors_origins: str = ""

    @field_validator("extension_cors_origins", mode="before")
    @classmethod
    def parse_extension_cors_origins_setting(cls, v):
        """Treat missing/blank env as empty (no extension origins)."""
        if v is None:
            return ""
        return str(v).strip()

    # Environment
    environment: str = "development"

    # Optional comma-separated IPv4/IPv6 addresses or CIDRs. Anonymous
    # comparisons from these clients are omitted from usage_logs. Combined
    # with AppSettings.excluded_anonymous_ips at check time.
    anonymous_log_excluded_ips: str = ""

    @field_validator("anonymous_log_excluded_ips", mode="before")
    @classmethod
    def parse_anonymous_log_excluded_ips(cls, v):
        """Treat missing/blank env as empty (no env-based exclusions)."""
        if v is None:
            return ""
        return str(v).strip()

    # Best Response votes (Verdict v2 persistence). Off in every environment unless
    # VERDICT_V2_ENABLED is explicitly true. Endpoints 404 while this is false.
    # Leave unset in production; the votes table is inert until a later launch.
    verdict_v2_enabled: bool = False

    # Small-model category pass. Unused while VERDICT_V2_ENABLED is false.
    # After the monthly cap, classification stays on the local heuristic.
    verdict_classifier_model: str = "mistralai/mistral-small-3.2-24b-instruct"
    verdict_classifier_monthly_usd_cap: float = 5.0

    # Performance Configuration
    # These can be overridden via environment variables.
    individual_model_timeout: int = 120

    # Gunicorn worker count (production mode only)
    # Development mode uses uvicorn with --reload instead.
    # Prefer WEB_CONCURRENCY (standard); GUNICORN_WORKERS is an alias.
    # Consider database pool sizing when changing this: workers × (pool_size + max_overflow) × replicas
    gunicorn_workers: int = Field(
        default=2,
        validation_alias=AliasChoices("WEB_CONCURRENCY", "GUNICORN_WORKERS", "gunicorn_workers"),
    )

    # Backend per-model inactivity timeout (in seconds)
    # If a model doesn't send any chunks within this time, it's marked as timed out.
    # Set to 55s to give 5-second buffer before frontend's 60-second timeout.
    # User-facing message displays "1 minute" for cleaner UX.
    model_inactivity_timeout: int = 55

    # Search Rate Limiter Configuration
    # These settings control rate limiting for search API requests across all providers
    # Can be overridden via environment variables for provider-specific tuning

    # Default rate limits (applied to all providers unless provider-specific limits are set).
    #
    # A comparison runs one thread per model, and each model may call search_web
    # more than once. The previous budget rejected that pattern. The distributed
    # limiter's token bucket bursts only max(2, per_minute // 30) and refills at
    # per_minute / 60. At 3/min the burst is 2 and the third search waits 20s,
    # but REDIS_ACQUIRE_MAX_SECONDS was 10s, so the waiter raised SearchBusyError
    # (the message always says "search slots", including when the bucket or the
    # minute window is what filled). The minute cap of 3 would also reject a
    # fourth search for the rest of the minute. That error string was copied
    # into the tool result.
    #
    # Brave Search's free plan allows about 1 request/second (60/min). These
    # defaults stay under that without disabling the limiter:
    # - 20/min is the global cap when Redis is on, and the per-worker cap when
    #   it is not. Two workers therefore stay at or under 40/min.
    # - 4 concurrent is one in-flight search per model for a 2- to 4-model
    #   compare. A short burst above 1/s is absorbed by the provider retry in
    #   app.search.retry. The cap still refuses to run the provider unthrottled.
    # - The 1s delay is held on the lease (see DistributedSearchRateLimiter)
    #   so a slot cannot be recycled faster than about once a second. Callers
    #   that acquire in the same instant are not staggered by this delay.
    #
    # With Redis disabled, each Gunicorn worker has its own limiter, so total
    # capacity is workers * search_rate_limit_per_minute. With Redis enabled,
    # the same numbers apply once, globally.
    search_rate_limit_per_minute: int = 20  # Per-worker, or global when Redis is on
    search_max_concurrent: int = 4  # One in-flight search per model for a 4-model compare
    search_delay_between_requests: float = 1.0  # Held on the lease; about 1/s recycle

    # Provider-specific rate limits (optional, falls back to defaults above)
    # Format: JSON string like '{"brave": {"max_requests_per_minute": 20, "max_concurrent": 4}}'
    search_provider_rate_limits: str | None = None

    # Search result cache configuration
    search_cache_enabled: bool = True  # Enable request deduplication/caching
    search_cache_ttl_seconds: int = 300  # Cache results for 5 minutes

    # Auto-mode router for non-tool models. One 1-token call per comparison.
    web_search_router_model: str = "openai/gpt-5-nano"
    web_search_router_timeout_seconds: float = 0.5

    # Redis configuration for distributed rate limiting (optional)
    redis_url: str | None = None  # e.g., "redis://localhost:6379/0"
    redis_enabled: bool = False  # Set to True to enable Redis-based distributed rate limiting

    # OpenRouter spend protection (issue #39). 0 disables a cap.
    # Daily/monthly USD tracked in Redis; free/anonymous compares fail closed at the cap.
    openrouter_daily_spend_cap_usd: float = 0.0
    openrouter_monthly_spend_cap_usd: float = 0.0
    openrouter_paid_daily_spend_cap_usd: float = 0.0
    openrouter_paid_monthly_spend_cap_usd: float = 0.0
    # Hard cap on completion tokens sent to OpenRouter (also advertised on /api/models).
    openrouter_max_output_tokens: int = 16384
    # If Redis is down in production, block free compares rather than tracking per-worker.
    openrouter_spend_fail_closed: bool = True
    # Allow in-memory counters (dev/tests, or emergency production fallback).
    openrouter_spend_memory_fallback: bool = False
    spend_alert_email: str | None = None

    @field_validator("spend_alert_email", mode="before")
    @classmethod
    def parse_spend_alert_email(cls, v):
        if v == "" or v is None:
            return None
        return v

    # Stripe (optional until billing is live)
    stripe_secret_key: str | None = None
    stripe_webhook_secret: str | None = None
    stripe_price_starter: str | None = None
    stripe_price_starter_plus: str | None = None
    stripe_price_pro: str | None = None
    stripe_price_pro_plus: str | None = None
    stripe_overage_meter_id: str | None = None
    stripe_overage_product_id: str | None = None
    stripe_price_overage: str | None = None

    @field_validator(
        "stripe_secret_key",
        "stripe_webhook_secret",
        "stripe_price_starter",
        "stripe_price_starter_plus",
        "stripe_price_pro",
        "stripe_price_pro_plus",
        "stripe_overage_meter_id",
        "stripe_overage_product_id",
        "stripe_price_overage",
        mode="before",
    )
    @classmethod
    def stripe_optional_empty_to_none(cls, v):
        """Treat empty env strings as unset so STRIPE_*="" does not block dotenv values."""
        if v == "" or v is None:
            return None
        return v

    # Circuit breaker configuration
    search_circuit_breaker_enabled: bool = True  # Enable circuit breaker for API failures

    # Pydantic Settings v2 configuration
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


settings = Settings()
