"""
SQLAlchemy models for CompareIntel authentication and user management.

This module defines all database models including users, preferences,
conversations, and usage tracking.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    DECIMAL,
    BigInteger,
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    event,
    select,
    text,
    update,
)
from sqlalchemy.orm import object_session, relationship
from sqlalchemy.sql import func

from .database import Base


class User(Base):
    """User account model with subscription and authentication details."""

    __tablename__ = "users"

    # Primary key
    id = Column(Integer, primary_key=True, index=True)

    # Authentication
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)

    # Email verification
    is_verified = Column(Boolean, default=False)
    is_active = Column(Boolean, default=True)
    verification_token = Column(String(255), index=True)
    verification_token_expires = Column(DateTime)

    # Password reset
    reset_token = Column(String(255), index=True)
    reset_token_expires = Column(DateTime)

    # Subscription details
    subscription_tier = Column(
        String(50), default="free"
    )  # 'free', 'starter', 'starter_plus', 'pro', 'pro_plus'
    subscription_status = Column(String(50), default="active")  # 'active', 'cancelled', 'expired'
    subscription_period = Column(String(20), default="monthly")  # 'monthly', 'yearly'
    subscription_start_date = Column(DateTime)
    subscription_end_date = Column(DateTime)

    # 7-day trial for new free users - grants access to all premium models
    trial_ends_at = Column(DateTime, nullable=True)  # NULL means no trial or trial not applicable

    # Admin roles and permissions
    role = Column(String(50), default="user")  # 'user', 'moderator', 'admin', 'super_admin'
    is_admin = Column(Boolean, default=False)
    admin_permissions = Column(Text)  # JSON string of specific permissions

    # Testing features (admin/super_admin only)
    mock_mode_enabled = Column(
        Boolean, default=False
    )  # Use mock responses instead of real API calls

    # Payment integration
    stripe_customer_id = Column(String(255), index=True)
    stripe_subscription_id = Column(String(255), index=True, nullable=True)

    # Overage settings (user-controlled)
    overage_enabled = Column(Boolean, default=False, nullable=False)
    overage_spend_limit_cents = Column(Integer, nullable=True)
    overage_credits_used_this_period = Column(Integer, default=0, nullable=False)

    # Usage tracking
    monthly_overage_count = Column(Integer, default=0)  # Track overage model responses for billing
    overage_reset_date = Column(Date, default=func.current_date())  # Reset monthly

    # Credit-based system tracking
    monthly_credits_allocated = Column(
        Integer, default=0
    )  # Credits allocated for current billing period
    credits_used_this_period = Column(Integer, default=0)  # Credits used in current billing period
    total_credits_used = Column(Integer, default=0)  # Lifetime total credits used
    billing_period_start = Column(DateTime)  # Start of current billing period (for paid tiers)
    billing_period_end = Column(DateTime)  # End of current billing period (for paid tiers)
    credits_reset_at = Column(
        DateTime
    )  # When credits reset (daily for free/anonymous, monthly for paid)

    # Timestamps
    # Indexed for the ops-stats signup window counts (ix_users_created_at).
    created_at = Column(DateTime, default=func.now(), index=True)
    updated_at = Column(DateTime, default=func.now(), onupdate=func.now())
    last_access = Column(DateTime)  # Last time user accessed the website

    # Relationships
    preferences = relationship(
        "UserPreference", back_populates="user", cascade="all, delete-orphan", uselist=False
    )
    conversations = relationship(
        "Conversation", back_populates="user", cascade="all, delete-orphan"
    )
    usage_logs = relationship("UsageLog", back_populates="user")
    subscription_history = relationship(
        "SubscriptionHistory", back_populates="user", cascade="all, delete-orphan"
    )
    payment_transactions = relationship(
        "PaymentTransaction", back_populates="user", cascade="all, delete-orphan"
    )
    credit_transactions = relationship(
        "CreditTransaction", back_populates="user", cascade="all, delete-orphan"
    )

    @property
    def credits_remaining(self) -> int:
        """Remaining subscription credits for the current billing period."""
        return max(0, (self.monthly_credits_allocated or 0) - (self.credits_used_this_period or 0))

    @property
    def is_trial_active(self) -> bool:
        """
        Check if the user's 7-day trial is currently active.
        Trial is active if trial_ends_at is set and in the future.
        """
        if self.trial_ends_at is None:
            return False
        from datetime import datetime

        now = datetime.now(UTC)
        # Handle both timezone-aware and naive datetimes
        trial_end = self.trial_ends_at
        if trial_end.tzinfo is None:
            trial_end = trial_end.replace(tzinfo=UTC)
        return now < trial_end


class UserPreference(Base):
    """User preferences and settings."""

    __tablename__ = "user_preferences"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True
    )

    # Preferences stored as JSON strings
    preferred_models = Column(Text)  # JSON array of model IDs
    theme = Column(String(50), default="light")  # 'light', 'dark'

    # Notification settings
    email_notifications = Column(Boolean, default=True)
    usage_alerts = Column(Boolean, default=True)

    # Timezone preference (IANA timezone string, e.g., "America/Chicago")
    # Auto-detected from browser, defaults to UTC if not set
    timezone = Column(String(50), default="UTC")

    # Location settings - zipcode for precise location-based model results
    zipcode = Column(String(10), nullable=True)  # US zipcode format (5 or 9 digits)

    # Session state preservation settings
    # When enabled, preserves follow-up mode, model responses, textarea text, and web search state on logout
    remember_state_on_logout = Column(Boolean, default=False)

    # Home page: hide capability cards row and center the question box (registered users)
    hide_hero_utility_tiles = Column(Boolean, default=False)

    # When enabled, persist text composer advanced settings (temperature, top_p, max_tokens) across sessions
    remember_text_advanced_settings = Column(Boolean, default=False)
    # When enabled, persist image composer advanced settings (aspect ratio, size) across sessions
    remember_image_advanced_settings = Column(Boolean, default=False)
    text_composer_advanced = Column(Text, nullable=True)  # JSON object
    image_composer_advanced = Column(Text, nullable=True)  # JSON object

    # Timestamps
    created_at = Column(DateTime, default=func.now())
    updated_at = Column(DateTime, default=func.now(), onupdate=func.now())

    # Relationships
    user = relationship("User", back_populates="preferences")


class Conversation(Base):
    """Conversation/comparison history for users."""

    __tablename__ = "conversations"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )

    # Conversation details
    title = Column(String(255))  # Optional user-defined title
    input_data = Column(Text, nullable=False)  # The prompt/input
    models_used = Column(Text, nullable=False)  # JSON array of model IDs

    # Breakout conversation support
    conversation_type = Column(
        String(20), default="comparison", nullable=False
    )  # 'comparison' or 'breakout'
    parent_conversation_id = Column(
        Integer, ForeignKey("conversations.id", ondelete="SET NULL"), nullable=True, index=True
    )
    breakout_model_id = Column(
        String(255), nullable=True
    )  # The specific model that was broken out (for breakout type)

    # Text composer Advanced (temperature / top_p / max_tokens); updated on text-mode compare-stream saves
    composer_temperature = Column(Float, nullable=True)
    composer_top_p = Column(Float, nullable=True)
    composer_max_tokens = Column(Integer, nullable=True)
    # off | low | medium | high; null = Default
    composer_reasoning_effort = Column(String(16), nullable=True)
    # Web search toggle at first prompt; fixed for follow-ups
    composer_web_search_enabled = Column(Boolean, nullable=True)
    # 3-way mode: auto | always_on | off. Null on rows saved before this column existed.
    composer_web_search_mode = Column(String(16), nullable=True)

    # Verdict category for the first prompt. User re-tag wins over the classifier.
    category = Column(String(64), nullable=True)
    category_source = Column(String(32), nullable=True)  # heuristic, model, or user
    category_confidence = Column(Float, nullable=True)
    classifier_version = Column(String(32), nullable=True)

    # Image composer Advanced (aspect ratio / image size); updated when compare-stream sends image_config
    composer_aspect_ratio = Column(String(32), nullable=True)
    composer_image_size = Column(String(32), nullable=True)

    # JSON array: text extracts and/or vision images (base64) for follow-ups from history
    file_contents = Column(Text, nullable=True)

    # Timestamps
    created_at = Column(DateTime, default=func.now(), index=True)
    updated_at = Column(DateTime, default=func.now(), onupdate=func.now())
    client_source = Column(String(32), default="web", nullable=False)
    saved = Column(Boolean, default=False, nullable=False)

    # Relationships
    user = relationship("User", back_populates="conversations")
    messages = relationship(
        "ConversationMessage", back_populates="conversation", cascade="all, delete-orphan"
    )
    parent_conversation = relationship(
        "Conversation", remote_side=[id], backref="breakout_conversations"
    )


class ConversationMessage(Base):
    """Individual messages within a conversation (for follow-ups)."""

    __tablename__ = "conversation_messages"

    id = Column(Integer, primary_key=True, index=True)
    conversation_id = Column(
        Integer, ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False, index=True
    )

    # Message details
    model_id = Column(String(255))  # Which model generated this response (null for user messages)
    role = Column(String(20), nullable=False)  # 'user' or 'assistant'
    content = Column(Text, nullable=False)
    images = Column(
        Text, nullable=True
    )  # JSON array of image URLs (for image-generation responses)
    search_metadata = Column(
        Text, nullable=True
    )  # JSON: queries, sources, searched_at, provider for this assistant turn

    # Token usage (from OpenRouter API responses)
    input_tokens = Column(Integer)  # Input tokens for user messages (null for assistant messages)
    output_tokens = Column(Integer)  # Output tokens for assistant messages (null for user messages)

    # Metadata
    success = Column(Boolean, default=True)
    processing_time_ms = Column(Integer)

    # Timestamp
    created_at = Column(DateTime, default=func.now())

    # Relationships
    conversation = relationship("Conversation", back_populates="messages")


class UsageLog(Base):
    """Detailed usage tracking for analytics and cost analysis."""

    __tablename__ = "usage_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )  # NULL for unregistered users

    # Request details
    ip_address = Column(String(45))  # IPv4 or IPv6
    browser_fingerprint = Column(String(64))  # SHA-256 hash of browser fingerprint

    # Comparison details (MODEL-BASED: each model counts as one response)
    models_used = Column(Text)  # JSON array of model IDs
    input_length = Column(Integer)
    models_requested = Column(Integer)  # Number of model responses in this comparison
    models_successful = Column(Integer)
    models_failed = Column(Integer)
    processing_time_ms = Column(Integer)

    # Cost tracking (MODEL-BASED)
    estimated_cost = Column(DECIMAL(10, 4))  # Estimated cost in USD
    is_overage = Column(Boolean, default=False)  # Whether this included overage model responses
    overage_charge = Column(
        DECIMAL(10, 4), default=0
    )  # Charge for overage model responses (if applicable)

    # Token and credit tracking (CREDITS-BASED SYSTEM)
    input_tokens = Column(Integer)  # Input tokens used
    output_tokens = Column(Integer)  # Output tokens used
    total_tokens = Column(Integer)  # Total tokens (input + output)
    effective_tokens = Column(Integer)  # Legacy tally input + (output × 2.5); billing is cost-based
    credits_used = Column(
        DECIMAL(10, 4)
    )  # Whole credits charged (fractional USD × CREDITS_PER_DOLLAR, rounded)
    actual_cost = Column(DECIMAL(10, 4))  # Actual cost in USD from OpenRouter

    # Timestamp
    created_at = Column(DateTime, default=func.now(), index=True)

    # Relationships
    user = relationship("User", back_populates="usage_logs")
    credit_transactions = relationship("CreditTransaction", back_populates="usage_log")


class SubscriptionHistory(Base):
    """Track subscription changes (upgrades, downgrades, renewals)."""

    __tablename__ = "subscription_history"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )

    # Subscription change details
    previous_tier = Column(String(50))  # Previous tier (null for initial subscription)
    new_tier = Column(String(50), nullable=False)
    period = Column(String(20))  # 'monthly' or 'yearly'

    # Payment details
    amount_paid = Column(DECIMAL(10, 2))
    stripe_payment_id = Column(String(255))

    # Reason for change
    reason = Column(String(100))  # 'upgrade', 'downgrade', 'renewal', 'cancellation', 'initial'

    # Timestamp
    created_at = Column(DateTime, default=func.now(), index=True)

    # Relationships
    user = relationship("User", back_populates="subscription_history")


class PaymentTransaction(Base):
    """Track all payment transactions for audit and support."""

    __tablename__ = "payment_transactions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )

    # Stripe details
    stripe_payment_intent_id = Column(String(255), index=True)

    # Transaction details
    amount = Column(DECIMAL(10, 2), nullable=False)
    currency = Column(String(3), default="USD")
    status = Column(String(50))  # 'pending', 'succeeded', 'failed', 'refunded'
    description = Column(Text)

    # Timestamp
    created_at = Column(DateTime, default=func.now())

    # Relationships
    user = relationship("User", back_populates="payment_transactions")


class AdminActionLog(Base):
    """Audit log for all admin actions."""

    __tablename__ = "admin_action_logs"

    id = Column(Integer, primary_key=True, index=True)
    admin_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    target_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )

    # Action details
    action_type = Column(
        String(100), nullable=False
    )  # 'user_create', 'user_update', 'user_delete', etc.
    action_description = Column(Text, nullable=False)
    details = Column(Text)  # JSON string with action-specific data
    ip_address = Column(String(45))  # IPv4 or IPv6
    user_agent = Column(Text)

    # Timestamp
    created_at = Column(DateTime, default=func.now(), index=True)

    # Relationships
    admin_user = relationship(
        "User", foreign_keys=[admin_user_id], backref="admin_actions_performed"
    )
    target_user = relationship(
        "User", foreign_keys=[target_user_id], backref="admin_actions_received"
    )


class CreditTransaction(Base):
    """Track all credit transactions (allocations, usage, purchases, refunds, expirations)."""

    __tablename__ = "credit_transactions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )

    # Transaction details
    transaction_type = Column(
        String(50), nullable=False
    )  # 'allocation', 'usage', 'purchase', 'refund', 'expiration'
    credits_amount = Column(
        Integer, nullable=False
    )  # Positive for allocations/purchases/refunds, negative for usage/expiration
    description = Column(Text)  # Human-readable description of the transaction
    related_usage_log_id = Column(
        Integer, ForeignKey("usage_logs.id", ondelete="SET NULL"), nullable=True, index=True
    )

    # Timestamp
    created_at = Column(DateTime, default=func.now(), index=True)

    # Relationships
    user = relationship("User", back_populates="credit_transactions")
    usage_log = relationship("UsageLog", back_populates="credit_transactions")


class ProcessedStripeWebhook(Base):
    """One row per successfully handled Stripe webhook event (idempotency)."""

    __tablename__ = "processed_stripe_webhooks"

    id = Column(Integer, primary_key=True, index=True)
    stripe_event_id = Column(String(255), unique=True, nullable=False, index=True)
    created_at = Column(DateTime, default=func.now())


class UsageLogMonthlyAggregate(Base):
    """Monthly aggregated usage statistics for long-term analysis and data retention."""

    __tablename__ = "usage_log_monthly_aggregates"

    id = Column(Integer, primary_key=True, index=True)
    year = Column(Integer, nullable=False, index=True)
    month = Column(Integer, nullable=False, index=True)

    # Aggregated statistics
    total_comparisons = Column(Integer, default=0)
    total_models_requested = Column(Integer, default=0)
    total_models_successful = Column(Integer, default=0)
    total_models_failed = Column(Integer, default=0)

    # Token aggregates
    total_input_tokens = Column(BigInteger, default=0)
    total_output_tokens = Column(BigInteger, default=0)
    total_effective_tokens = Column(BigInteger, default=0)
    avg_input_tokens = Column(DECIMAL(10, 2), default=0)
    avg_output_tokens = Column(DECIMAL(10, 2), default=0)
    avg_output_ratio = Column(DECIMAL(10, 4), default=0)  # output/input ratio

    # Credit aggregates
    total_credits_used = Column(DECIMAL(12, 4), default=0)
    avg_credits_per_comparison = Column(DECIMAL(10, 4), default=0)

    # Cost aggregates
    total_actual_cost = Column(DECIMAL(12, 4), default=0)
    total_estimated_cost = Column(DECIMAL(12, 4), default=0)

    # Model breakdown (JSON: {"model_id": {"count": N, "avg_input_tokens": X, "avg_output_tokens": Y, "total_credits": Z}})
    model_breakdown = Column(Text)  # JSON

    created_at = Column(DateTime, default=func.now())
    updated_at = Column(DateTime, default=func.now(), onupdate=func.now())

    __table_args__ = (UniqueConstraint("year", "month", name="uq_usage_log_monthly_year_month"),)


class AppSettings(Base):
    """Global application settings managed by admins."""

    __tablename__ = "app_settings"

    # Single row table - only one settings row should exist
    id = Column(Integer, primary_key=True, default=1)

    # Mock mode settings
    anonymous_mock_mode_enabled = Column(
        Boolean, default=False
    )  # Enable mock mode for all unregistered users

    # Comma-separated IPv4/IPv6 addresses or CIDRs whose anonymous comparisons
    # are omitted from usage_logs (Visitor Analytics).
    excluded_anonymous_ips = Column(Text, nullable=True)

    # Web search provider settings
    active_search_provider = Column(String(50), default=None)  # e.g., "brave", "tavily"
    search_provider_config = Column(Text, default=None)  # JSON string for provider-specific config
    web_search_enabled = Column(Boolean, default=False)  # Global enable/disable flag

    # Timestamps
    created_at = Column(DateTime, default=func.now())
    updated_at = Column(DateTime, default=func.now(), onupdate=func.now())


class SharedComparison(Base):
    """Opt-in public snapshot of a completed comparison (no account PII)."""

    __tablename__ = "shared_comparisons"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(16), unique=True, nullable=False, index=True)
    prompt = Column(Text, nullable=False)
    snapshot_json = Column(Text, nullable=False)
    is_public = Column(Boolean, default=True, nullable=False, index=True)
    owner_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    revoke_token_hash = Column(String(64), nullable=False)
    created_at = Column(DateTime, default=func.now(), index=True)


class ComparisonVerdict(Base):
    """One Best Response pick for a comparison turn.

    Prompt text is never stored. Anonymous rows keep a hash of the client token
    and are excluded from public ranking (``counts_for_ranking`` is false).
    Account deletion nulls ``user_id`` and rewrites ``voter_key`` so the row
    stays as an anonymized aggregate. Only the latest non-cleared pick per
    conversation and voter has ``counts_for_ranking`` set.
    """

    __tablename__ = "comparison_verdicts"
    __table_args__ = (
        UniqueConstraint("comparison_id", "voter_key", name="uq_verdict_comparison_voter"),
        Index("ix_verdicts_category_created", "category", "created_at"),
        Index("ix_verdicts_winner_model_id", "winner_model_id"),
        Index("ix_verdicts_voter_created", "voter_key", "created_at"),
        Index("ix_verdicts_conversation_voter", "conversation_id", "voter_key"),
        Index(
            "uq_verdict_one_anon_comparison",
            "comparison_id",
            unique=True,
            sqlite_where=text("is_anonymous = 1"),
            postgresql_where=text("is_anonymous IS TRUE"),
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    comparison_id = Column(String(36), nullable=False, index=True)
    conversation_id = Column(
        Integer, ForeignKey("conversations.id", ondelete="SET NULL"), nullable=True, index=True
    )
    turn_index = Column(Integer, nullable=False)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    anon_key = Column(String(64), nullable=True)
    voter_key = Column(String(80), nullable=False)
    is_anonymous = Column(Boolean, nullable=False, default=False)
    category = Column(String(64), nullable=True)
    category_source = Column(String(32), nullable=True)
    category_confidence = Column(Float, nullable=True)
    winner_model_id = Column(String(255), nullable=True)
    successful_model_ids = Column(Text, nullable=False, default="[]")
    model_count = Column(Integer, nullable=False, default=0)
    counts_for_ranking = Column(Boolean, nullable=False, default=False)
    voter_weight = Column(Float, nullable=False, default=0.0)
    selection_changes = Column(Integer, nullable=False, default=0)
    client = Column(String(32), nullable=False, default="web")
    created_at = Column(DateTime, default=func.now(), index=True)
    updated_at = Column(DateTime, default=func.now(), onupdate=func.now())


def _rewrite_verdict_voter(row_id: int) -> str:
    return f"deleted:{row_id}"


def _start_of_day(value: datetime | str | None) -> datetime | None:
    """Drop the clock time so a stored vote cannot be matched to a request log."""
    if value is None:
        return None
    if isinstance(value, str):
        try:
            value = datetime.fromisoformat(value.replace("Z", ""))
        except ValueError:
            return None
    if not isinstance(value, datetime):
        return None
    return value.replace(hour=0, minute=0, second=0, microsecond=0)


@event.listens_for(User, "before_delete")
def _anonymize_comparison_verdicts(_mapper, connection, target) -> None:
    """Keep Best Response rows, drop the link to the deleted account.

    ``voter_key`` for a registered pick is ``u:<user id>``. Rewrite it before
    the user row goes away so the stored vote cannot be joined back to the
    person. ``ON DELETE SET NULL`` is the schema backstop for ``user_id``.
    """

    # Write through the connection. Attribute changes made on the session during
    # before_delete are not included in the flush that is already running, so
    # they are discarded when the delete commits. The raw UPDATE runs in the
    # same transaction, before the user row is removed.
    rows = connection.execute(
        select(
            ComparisonVerdict.id,
            ComparisonVerdict.created_at,
            ComparisonVerdict.updated_at,
        ).where(ComparisonVerdict.user_id == target.id)
    ).fetchall()
    for verdict_id, created_at, updated_at in rows:
        connection.execute(
            update(ComparisonVerdict)
            .where(ComparisonVerdict.id == verdict_id)
            .values(
                user_id=None,
                anon_key=None,
                voter_key=_rewrite_verdict_voter(int(verdict_id)),
                comparison_id=str(uuid.uuid4()),
                created_at=_start_of_day(created_at),
                updated_at=_start_of_day(updated_at),
            )
        )

    session = object_session(target)
    if session is None:
        return
    for obj in list(session.identity_map.values()):
        if isinstance(obj, ComparisonVerdict) and obj.user_id == target.id:
            session.expire(obj)
