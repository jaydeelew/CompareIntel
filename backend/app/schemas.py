"""
Pydantic schemas for request/response validation.

This module defines all data models for API requests and responses.
"""

from datetime import UTC, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_serializer, field_validator

# Hard cap for compare / token-estimate request bodies. Rejects oversized payloads
# with HTTP 422 before tokenization. Client limits must stay below this value.
# CompareRequest / EstimateTokensRequest live in app.routers.api.core (name clash
# with conversation response models in this module).
INPUT_DATA_MAX_LENGTH = 300_000


class UserRegister(BaseModel):
    """Schema for user registration request."""

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "email": "user@example.com",
                "password": "SecurePass123!",
                "recaptcha_token": "03AGdBq24...",
            }
        }
    )

    email: EmailStr
    password: str = Field(..., min_length=8)
    recaptcha_token: str | None = None

    @field_validator("password")
    @classmethod
    def password_strength(cls, v):
        """Validate password meets strength requirements."""
        if not any(char.isdigit() for char in v):
            raise ValueError("Password must contain at least one digit")
        if not any(char.isupper() for char in v):
            raise ValueError("Password must contain at least one uppercase letter")
        if not any(char.islower() for char in v):
            raise ValueError("Password must contain at least one lowercase letter")
        # Check for special character
        special_chars = "!@#$%^&*()_+-=[]{};':\"\\|,.<>/?"
        if not any(char in special_chars for char in v):
            raise ValueError(
                "Password must contain at least one special character (!@#$%^&*()_+-=[]{};':\"|,.<>/?)"
            )
        return v


class UserLogin(BaseModel):
    """Schema for user login request."""

    model_config = ConfigDict(
        json_schema_extra={"example": {"email": "user@example.com", "password": "SecurePass123!"}}
    )

    email: EmailStr
    password: str


class UserResponse(BaseModel):
    """Schema for user data response."""

    id: int
    email: str
    is_verified: bool
    is_active: bool
    role: str
    is_admin: bool
    subscription_tier: str
    subscription_status: str
    subscription_period: str
    monthly_overage_count: int
    mock_mode_enabled: bool | None = False  # Testing feature for admins
    created_at: datetime
    updated_at: datetime | None = None
    # Credit-based system fields
    monthly_credits_allocated: int | None = None
    credits_used_this_period: int | None = None
    total_credits_used: int | None = None
    billing_period_start: datetime | None = None
    billing_period_end: datetime | None = None
    credits_reset_at: datetime | None = None
    # 7-day trial fields - grants free users access to all premium models
    trial_ends_at: datetime | None = None
    is_trial_active: bool | None = False
    # Stripe (optional) — present after first successful Checkout; used for Customer Portal
    stripe_customer_id: str | None = None
    stripe_subscription_id: str | None = None
    # Overage settings
    overage_enabled: bool = False
    overage_spend_limit_cents: int | None = None
    overage_credits_used_this_period: int = 0

    model_config = ConfigDict(from_attributes=True)


class TokenResponse(BaseModel):
    """Schema for authentication token response."""

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
                "refresh_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
                "token_type": "bearer",
            }
        }
    )

    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class RefreshTokenRequest(BaseModel):
    """Schema for token refresh request."""

    refresh_token: str


class EmailVerification(BaseModel):
    """Schema for email verification request."""

    token: str


class ResendVerificationRequest(BaseModel):
    """Schema for resending verification email."""

    email: EmailStr


class PasswordResetRequest(BaseModel):
    """Schema for password reset request."""

    email: EmailStr


class PasswordReset(BaseModel):
    """Schema for completing password reset."""

    token: str
    new_password: str = Field(..., min_length=8)

    @field_validator("new_password")
    @classmethod
    def password_strength(cls, v):
        """Validate password meets strength requirements."""
        if not any(char.isdigit() for char in v):
            raise ValueError("Password must contain at least one digit")
        if not any(char.isupper() for char in v):
            raise ValueError("Password must contain at least one uppercase letter")
        if not any(char.islower() for char in v):
            raise ValueError("Password must contain at least one lowercase letter")
        # Check for special character
        special_chars = "!@#$%^&*()_+-=[]{};':\"\\|,.<>/?"
        if not any(char in special_chars for char in v):
            raise ValueError(
                "Password must contain at least one special character (!@#$%^&*()_+-=[]{};':\"|,.<>/?)"
            )
        return v


class SubscriptionUpdate(BaseModel):
    """Schema for updating subscription."""

    tier: Literal["free", "starter", "starter_plus", "pro", "pro_plus"] = Field(
        ..., description="Subscription tier"
    )
    period: Literal["monthly", "yearly"] = Field(..., description="Billing period")


class SubscriptionInfo(BaseModel):
    """Schema for subscription information response."""

    tier: str
    status: str
    period: str
    start_date: datetime | None
    end_date: datetime | None
    daily_limit: int
    daily_usage: int
    remaining_usage: int


class UsageStats(BaseModel):
    """Schema for user usage statistics."""

    daily_usage: int
    daily_limit: int
    remaining_usage: int
    subscription_tier: str
    usage_reset_date: str


class UsageHistory(BaseModel):
    """Schema for usage history item."""

    id: int
    models_used: list[str] = Field(..., min_length=1, description="List of model IDs used")
    input_length: int = Field(..., ge=0, description="Input text length in characters")
    models_successful: int = Field(..., ge=0, description="Number of successful model responses")
    models_failed: int = Field(..., ge=0, description="Number of failed model responses")
    processing_time_ms: int = Field(..., ge=0, description="Total processing time in milliseconds")
    estimated_cost: float = Field(..., ge=0, description="Estimated cost in USD")
    created_at: datetime

    @field_validator("models_used")
    @classmethod
    def validate_models_used(cls, v: list[str]) -> list[str]:
        """Validate models_used is not empty."""
        if not v:
            raise ValueError("models_used cannot be empty")
        return v

    model_config = ConfigDict(from_attributes=True)


class TextComposerAdvancedPayload(BaseModel):
    """Saved text-mode advanced settings for the comparison composer."""

    temperature: float = Field(..., ge=0, le=2)
    top_p: float = Field(..., ge=0, le=1)
    max_tokens: int | None = Field(None, ge=1, description="Output cap; null means model default")
    reasoning_effort: str | None = Field(
        None,
        description="off, low, medium, or high; null means Default",
    )

    @field_validator("reasoning_effort", mode="before")
    @classmethod
    def coerce_reasoning_effort(cls, v: object) -> str | None:
        from .llm.registry import normalize_user_reasoning_effort

        return normalize_user_reasoning_effort(v)


class ImageComposerAdvancedPayload(BaseModel):
    """Saved image-mode advanced settings for the comparison composer."""

    aspect_ratio: str = Field(..., min_length=1, max_length=64)
    image_size: str = Field(..., min_length=1, max_length=64)


class UserPreferencesUpdate(BaseModel):
    """Schema for updating user preferences."""

    preferred_models: list[str] | None = Field(None, description="List of preferred model IDs")
    theme: Literal["light", "dark"] | None = Field(None, description="UI theme preference")
    email_notifications: bool | None = Field(None, description="Enable email notifications")
    usage_alerts: bool | None = Field(None, description="Enable usage limit alerts")
    zipcode: str | None = Field(None, description="User's zipcode for location-based model results")
    remember_state_on_logout: bool | None = Field(
        None,
        description="Remember state (follow-up mode, responses, textarea, websearch) on logout",
    )
    hide_hero_utility_tiles: bool | None = Field(
        None,
        description="Hide the four capability cards below the page title and center the question box (registered users)",
    )
    remember_text_advanced_settings: bool | None = Field(
        None,
        description="Persist text composer advanced settings across logins and page refresh",
    )
    remember_image_advanced_settings: bool | None = Field(
        None,
        description="Persist image composer advanced settings across logins and page refresh",
    )
    text_composer_advanced: TextComposerAdvancedPayload | None = Field(
        None,
        description="Stored text advanced settings; omit to leave unchanged, null clears when allowed",
    )
    image_composer_advanced: ImageComposerAdvancedPayload | None = Field(
        None,
        description="Stored image advanced settings; omit to leave unchanged, null clears when allowed",
    )

    @field_validator("preferred_models")
    @classmethod
    def validate_preferred_models(cls, v: list[str] | None) -> list[str] | None:
        """Validate preferred_models list."""
        if v is not None and len(v) == 0:
            raise ValueError("preferred_models cannot be an empty list")
        return v

    @field_validator("zipcode")
    @classmethod
    def validate_zipcode(cls, v: str | None) -> str | None:
        """Validate zipcode format (US 5-digit or 9-digit with dash)."""
        import re

        if v is not None:
            v = v.strip()
            if v == "":
                return None
            # US zipcode: 5 digits or 5+4 format (12345 or 12345-6789)
            if not re.match(r"^\d{5}(-\d{4})?$", v):
                raise ValueError(
                    "Invalid zipcode format. Use 5 digits (12345) or ZIP+4 format (12345-6789)"
                )
        return v


class UserPreferencesResponse(BaseModel):
    """Schema for user preferences response."""

    preferred_models: list[str] | None
    theme: str
    email_notifications: bool
    usage_alerts: bool
    zipcode: str | None = None
    remember_state_on_logout: bool = False
    hide_hero_utility_tiles: bool = False
    remember_text_advanced_settings: bool = False
    remember_image_advanced_settings: bool = False
    text_composer_advanced: dict | None = None
    image_composer_advanced: dict | None = None

    model_config = ConfigDict(from_attributes=True)


class ConversationListItem(BaseModel):
    """Schema for conversation list item."""

    id: int
    title: str | None
    input_data: str
    models_used: list[str]
    conversation_type: str = Field(
        default="comparison", description="Type of conversation: 'comparison' or 'breakout'"
    )
    parent_conversation_id: int | None = Field(
        None, description="ID of parent comparison (for breakout conversations)"
    )
    breakout_model_id: str | None = Field(
        None, description="Model ID that was broken out (for breakout conversations)"
    )
    created_at: datetime
    message_count: int
    saved: bool = False

    model_config = ConfigDict(from_attributes=True)


class ConversationMessage(BaseModel):
    """Schema for a single conversation message."""

    id: int
    model_id: str | None = None
    role: Literal["user", "assistant"] = Field(
        ..., description="Message role: 'user' or 'assistant'"
    )
    content: str = Field(..., description="Message content")
    images: list[str] | None = Field(
        None, description="Generated image URLs (for image-generation responses)"
    )
    search_metadata: dict[str, Any] | None = Field(
        None, description="Web search queries, sources, and searched_at for this assistant turn"
    )
    input_tokens: int | None = Field(
        None, ge=0, description="Input tokens for user messages (from OpenRouter)"
    )
    output_tokens: int | None = Field(
        None, ge=0, description="Output tokens for assistant messages (from OpenRouter)"
    )
    success: bool = Field(
        default=True, description="Whether the message was successfully processed"
    )
    processing_time_ms: int | None = Field(
        None, ge=0, description="Processing time in milliseconds"
    )
    created_at: datetime

    @field_validator("role")
    @classmethod
    def validate_role(cls, v: str) -> str:
        """Validate role is either 'user' or 'assistant'."""
        if v not in ("user", "assistant"):
            raise ValueError("Role must be either 'user' or 'assistant'")
        return v

    model_config = ConfigDict(from_attributes=True)


class ConversationSummary(BaseModel):
    """Schema for conversation list summary."""

    id: int
    input_data: str
    models_used: list[str]
    conversation_type: str = Field(
        default="comparison", description="Type of conversation: 'comparison' or 'breakout'"
    )
    parent_conversation_id: int | None = Field(
        None, description="ID of parent comparison (for breakout conversations)"
    )
    breakout_model_id: str | None = Field(
        None, description="Model ID that was broken out (for breakout conversations)"
    )
    created_at: datetime
    message_count: int
    composer_temperature: float | None = None
    composer_top_p: float | None = None
    composer_max_tokens: int | None = None
    composer_reasoning_effort: str | None = None
    composer_aspect_ratio: str | None = None
    composer_image_size: str | None = None
    composer_web_search_enabled: bool | None = None
    composer_web_search_mode: str | None = None
    client_source: str = Field(default="web")
    saved: bool = False

    model_config = ConfigDict(from_attributes=True)


class StoredFileContent(BaseModel):
    """Persisted attachment for conversation follow-ups (text and/or vision images)."""

    name: str
    placeholder: str
    content: str | None = None
    mime_type: str | None = None
    base64_data: str | None = None


class ConversationDetail(BaseModel):
    """Schema for detailed conversation with messages."""

    id: int
    title: str | None
    input_data: str
    models_used: list[str]
    file_contents: list[StoredFileContent] = Field(
        default_factory=list,
        description="Original attachments (text extracts and vision images) for follow-ups",
    )
    conversation_type: str = Field(
        default="comparison", description="Type of conversation: 'comparison' or 'breakout'"
    )
    parent_conversation_id: int | None = Field(
        None, description="ID of parent comparison (for breakout conversations)"
    )
    breakout_model_id: str | None = Field(
        None, description="Model ID that was broken out (for breakout conversations)"
    )
    already_broken_out_models: list[str] = Field(
        default_factory=list,
        description="List of model IDs that have already been broken out from this conversation",
    )
    created_at: datetime
    messages: list[ConversationMessage]
    composer_temperature: float | None = None
    composer_top_p: float | None = None
    composer_max_tokens: int | None = None
    composer_reasoning_effort: str | None = None
    composer_aspect_ratio: str | None = None
    composer_image_size: str | None = None
    composer_web_search_enabled: bool | None = None
    composer_web_search_mode: str | None = None
    client_source: str = Field(default="web")
    saved: bool = False

    model_config = ConfigDict(from_attributes=True)


class BreakoutConversationCreate(BaseModel):
    """Schema for creating a breakout conversation from a comparison."""

    parent_conversation_id: int = Field(
        ..., description="ID of the original comparison conversation"
    )
    model_id: str = Field(..., description="Model ID to break out into a separate conversation")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {"parent_conversation_id": 123, "model_id": "openai/gpt-4o-mini"}
        }
    )


class ConversationSavedUpdate(BaseModel):
    saved: bool


class ImportedConversationMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., max_length=200_000)
    model_id: str | None = Field(None, max_length=255)
    created_at: datetime | None = None


class ImportedConversation(BaseModel):
    input_data: str = Field(..., max_length=50_000)
    models_used: list[str] = Field(..., max_length=20)
    messages: list[ImportedConversationMessage] = Field(..., max_length=80)
    client_source: str = Field(default="web", max_length=32)
    created_at: datetime | None = None
    saved: bool = False


class ImportConversationsRequest(BaseModel):
    conversations: list[ImportedConversation] = Field(..., max_length=20)


class ImportConversationsResponse(BaseModel):
    imported_ids: list[int | None]
    skipped: int = 0


class AdminUserResponse(BaseModel):
    """Schema for admin user data response."""

    id: int
    email: str
    is_verified: bool
    is_active: bool
    role: str
    is_admin: bool
    subscription_tier: str
    subscription_status: str
    subscription_period: str
    monthly_overage_count: int
    monthly_credits_allocated: int | None = 0
    credits_used_this_period: int | None = 0
    mock_mode_enabled: bool | None = False  # Testing feature for admins
    created_at: datetime
    updated_at: datetime | None = None
    last_access: datetime | None = None  # Last time user accessed the website

    model_config = ConfigDict(from_attributes=True)

    @field_serializer("created_at", "updated_at", "last_access")
    def serialize_datetime_utc(self, dt: datetime | None) -> str | None:
        """Serialize datetimes as ISO8601 with explicit UTC (Z) so the frontend parses correctly."""
        if dt is None:
            return None
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=UTC)
        return dt.isoformat().replace("+00:00", "Z")


class AdminUserCreate(BaseModel):
    """Schema for creating a user via admin panel."""

    email: EmailStr
    password: str = Field(..., min_length=8)
    role: str = Field(default="user", pattern="^(user|moderator|admin|super_admin)$")
    subscription_tier: str = Field(
        default="free", pattern="^(free|starter|starter_plus|pro|pro_plus)$"
    )
    subscription_period: str = Field(default="monthly", pattern="^(monthly|yearly)$")
    is_active: bool = Field(default=True)
    is_verified: bool = Field(default=False)

    @field_validator("password")
    @classmethod
    def password_strength(cls, v):
        if len(v) < 8:
            raise ValueError("Password must be at least 8 characters long")
        if not any(char.isdigit() for char in v):
            raise ValueError("Password must contain at least one digit")
        if not any(char.isupper() for char in v):
            raise ValueError("Password must contain at least one uppercase letter")
        if not any(char.islower() for char in v):
            raise ValueError("Password must contain at least one lowercase letter")
        special_chars = "!@#$%^&*()_+-=[]{};':\"\\|,.<>/?"
        if not any(char in special_chars for char in v):
            raise ValueError(
                "Password must contain at least one special character (!@#$%^&*()_+-=[]{};':\"\\|,.<>/?)"
            )
        return v


class AdminUserUpdate(BaseModel):
    """Schema for updating a user via admin panel."""

    email: EmailStr | None = None
    role: str | None = Field(None, pattern="^(user|moderator|admin|super_admin)$")
    subscription_tier: str | None = Field(
        None, pattern="^(free|starter|starter_plus|pro|pro_plus)$"
    )
    subscription_status: str | None = Field(None, pattern="^(active|cancelled|expired)$")
    subscription_period: str | None = Field(None, pattern="^(monthly|yearly)$")
    is_active: bool | None = None
    is_verified: bool | None = None
    monthly_overage_count: int | None = Field(None, ge=0)


class AdminPasswordReset(BaseModel):
    """Schema for admin password reset request (must be in request body)."""

    new_password: str = Field(..., min_length=8)

    @field_validator("new_password")
    @classmethod
    def password_strength(cls, v):
        if len(v) < 8:
            raise ValueError("Password must be at least 8 characters long")
        if not any(char.isdigit() for char in v):
            raise ValueError("Password must contain at least one digit")
        if not any(char.isupper() for char in v):
            raise ValueError("Password must contain at least one uppercase letter")
        if not any(char.islower() for char in v):
            raise ValueError("Password must contain at least one lowercase letter")
        special_chars = "!@#$%^&*()_+-=[]{};':\"\\|,.<>/?"
        if not any(char in special_chars for char in v):
            raise ValueError(
                "Password must contain at least one special character (!@#$%^&*()_+-=[]{};':\"\\|,.<>/?)"
            )
        return v


class AdminUserListResponse(BaseModel):
    """Schema for paginated user list response."""

    users: list[AdminUserResponse]
    total: int
    page: int
    per_page: int
    total_pages: int


class AdminActionLogResponse(BaseModel):
    """Schema for admin action log response."""

    id: int
    admin_user_id: int | None = None
    admin_user_email: str | None = None
    target_user_id: int | None = None
    target_user_email: str | None = None
    action_type: str
    action_description: str
    details: str | None
    ip_address: str | None
    user_agent: str | None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AdminStatsResponse(BaseModel):
    """Schema for admin dashboard stats."""

    total_users: int
    active_users: int
    verified_users: int
    users_by_tier: dict[str, int]
    users_by_role: dict[str, int]
    recent_registrations: int  # Last 7 days
    total_usage_today: int
    admin_actions_today: int


class VisitorAnalyticsResponse(BaseModel):
    """Schema for visitor analytics stats."""

    # Overall stats
    total_unique_visitors: int  # Unique IPs all time
    total_unique_devices: int  # Unique browser fingerprints all time
    total_comparisons: int  # Total usage log entries

    # Time-based unique visitors
    unique_visitors_today: int
    unique_visitors_this_week: int
    unique_visitors_this_month: int

    # Authenticated vs anonymous breakdown
    authenticated_visitors: int  # Visitors with user_id
    anonymous_visitors: int  # Visitors without user_id

    # Daily breakdown (last 30 days)
    daily_breakdown: list[
        dict[str, Any]
    ]  # [{date, unique_visitors, total_comparisons, anonymous_comparisons, anonymous_unique_visitors}]

    # Recent activity
    comparisons_today: int
    comparisons_this_week: int
    comparisons_this_month: int

    # Anonymous-only breakdown (user_id IS NULL), excluding configured owner/test IPs
    anonymous_comparisons_today: int
    anonymous_unique_ips_today: int
    anonymous_comparisons_this_week: int
    anonymous_unique_ips_this_week: int
    anonymous_comparisons_this_month: int
    anonymous_unique_ips_this_month: int
    anonymous_comparisons_all: int
    anonymous_unique_ips_all: int
    anonymous_unique_devices_all: int


class ShareModelInfo(BaseModel):
    """Public model identity stored on a shared comparison snapshot."""

    id: str = Field(..., min_length=1, max_length=200)
    name: str = Field(..., min_length=1, max_length=120)


class ShareResponseItem(BaseModel):
    """One model's response text in a shared snapshot."""

    model_id: str = Field(..., min_length=1, max_length=200)
    model_name: str = Field(..., min_length=1, max_length=120)
    content: str = Field(..., min_length=1, max_length=64_000)


class CreateShareRequest(BaseModel):
    """Client-supplied comparison snapshot. Extra fields (email, user ids) are ignored."""

    model_config = ConfigDict(extra="ignore")

    prompt: str = Field(..., min_length=1, max_length=32_000)
    models: list[ShareModelInfo] = Field(..., min_length=1, max_length=12)
    responses: list[ShareResponseItem] = Field(..., min_length=1, max_length=12)


class CreateShareResponse(BaseModel):
    """Permalink returned after creating a public snapshot."""

    slug: str
    url: str
    revoke_token: str


class PublicShareResponse(BaseModel):
    """Public snapshot payload. Never includes account or owner fields."""

    slug: str
    prompt: str
    models: list[ShareModelInfo]
    responses: list[ShareResponseItem]
    created_at: datetime

    @field_serializer("created_at")
    def serialize_created_at(self, value: datetime) -> str:
        """Serialize created_at as ISO-8601 with UTC."""
        if value.tzinfo is None:
            value = value.replace(tzinfo=UTC)
        return value.isoformat().replace("+00:00", "Z")


class UnshareRequest(BaseModel):
    """Revoke a previously created share link."""

    revoke_token: str | None = None
