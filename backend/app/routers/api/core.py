"""Core API routes: models, compare-stream, estimate-tokens, rate-limit."""

import logging
import os
from datetime import datetime

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy.orm import Session

from ...config import (
    ANONYMOUS_MODEL_LIMIT,
    get_model_limit,
    unregistered_model_limit_upgrade_message,
)
from ...config.settings import settings
from ...credit_manager import (
    check_and_reset_credits_if_needed,
    ensure_credits_allocated,
)
from ...database import get_db
from ...dependencies import get_current_user
from ...model_runner import (
    estimate_token_count,
    get_min_max_input_tokens,
    get_model_max_input_tokens,
    is_model_available_for_tier,
)
from ...models import AppSettings, User
from ...rate_limiting import check_anonymous_credits, check_user_credits
from ...schemas import INPUT_DATA_MAX_LENGTH
from ...utils.cookies import get_token_from_cookies
from ...utils.geo import get_location_from_ip, get_timezone_from_request
from ...utils.request import get_client_ip
from .dev import model_stats

router = APIRouter(tags=["API"])
logger = logging.getLogger(__name__)


def _staff_has_full_model_access(user: User | None) -> bool:
    """Staff may have a non-paid subscription_tier in DB but still need access to all catalog models."""
    if user is None:
        return False
    if user.is_admin:
        return True
    role = getattr(user, "role", None) or ""
    return role in ("admin", "super_admin")


class ConversationMessage(BaseModel):
    role: str
    content: str
    model_id: str | None = None

    model_config = ConfigDict(
        json_schema_extra={"example": {"role": "user", "content": "What is AI?"}}
    )


class AttachedImage(BaseModel):
    """Base64-encoded image for vision-capable models."""

    mime_type: str  # e.g., image/png, image/jpeg, image/webp
    base64_data: str
    filename: str | None = None
    placeholder: str | None = None  # e.g., [image: photo.png] - used to order images in prompt


class CompareRequest(BaseModel):
    input_data: str = Field(..., max_length=INPUT_DATA_MAX_LENGTH)
    models: list[str]
    conversation_history: list[ConversationMessage] = []
    attached_images: list[
        AttachedImage
    ] = []  # Images for vision models (base64, interleaved by placeholder)
    browser_fingerprint: str | None = None
    conversation_id: int | None = None
    estimated_input_tokens: int | None = None
    timezone: str | None = None
    location: str | None = None
    enable_web_search: bool = False
    web_search_mode: str | None = (
        None  # auto | always_on | off; omitted maps from enable_web_search
    )
    temperature: float | None = None  # 0.0-2.0, controls response randomness
    top_p: float | None = None  # 0.0-1.0, nucleus sampling
    max_tokens: int | None = None  # cap on output length, None = use model default
    reasoning_effort: str | None = None  # off | low | medium | high; None / unknown = Default
    image_config: dict | None = (
        None  # {"aspect_ratio": "16:9", "image_size": "2K"} for image models
    )
    client_source: str | None = None  # e.g. "extension" for analytics

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "input_data": "Explain quantum computing",
                "models": ["openai/gpt-5", "anthropic/claude-opus-5.5"],
                "conversation_history": [],
                "conversation_id": 123,
            }
        }
    )

    @field_validator("reasoning_effort", mode="before")
    @classmethod
    def validate_reasoning_effort(cls, v: object) -> str | None:
        from ...llm.registry import normalize_user_reasoning_effort

        return normalize_user_reasoning_effort(v)

    @field_validator("web_search_mode")
    @classmethod
    def validate_web_search_mode(cls, v: str | None) -> str | None:
        if v is None or v == "":
            return None
        normalized = str(v).strip().lower()
        if normalized not in {"auto", "always_on", "off"}:
            raise ValueError("web_search_mode must be auto, always_on, or off")
        return normalized

    @model_validator(mode="after")
    def resolve_legacy_web_search_mode(self):
        from ...llm.web_search import resolve_web_search_mode

        resolved = resolve_web_search_mode(self.web_search_mode, self.enable_web_search)
        self.web_search_mode = resolved
        self.enable_web_search = resolved != "off"
        return self


class EstimateTokensRequest(BaseModel):
    input_data: str = Field(..., max_length=INPUT_DATA_MAX_LENGTH)
    model_id: str | None = None
    conversation_history: list[ConversationMessage] = []

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "input_data": "Explain quantum computing",
                "model_id": "openai/gpt-5",
                "conversation_history": [],
            }
        }
    )


class EstimateTokensResponse(BaseModel):
    input_tokens: int
    conversation_history_tokens: int
    total_input_tokens: int
    model_id: str | None = None


@router.get("/models")
async def get_available_models(
    current_user: User | None = Depends(get_current_user),
) -> dict:
    """Get list of all AI models with tier_access field."""
    from ...model_runner import (
        filter_models_by_tier,
        get_model_max_tokens,
        get_model_supports_image_generation,
        get_model_supports_temperature,
        get_model_supports_vision,
        get_model_token_limits_from_openrouter,
        reasoning_capability_api_fields,
        resolve_is_thinking_model_for_ui,
    )

    if current_user:
        tier = current_user.subscription_tier or "free"
        is_trial_active = current_user.is_trial_active
    else:
        tier = "unregistered"
        is_trial_active = False

    def get_models():
        # Reload registry from disk and read via model_runner — `from model_runner import
        # MODELS_BY_PROVIDER` in this module would stay bound to the initial dict after
        # reload_registry() reassigns the module globals (admin/UI desync).
        from ... import model_runner as mr
        from ...llm.registry import reload_registry

        reload_registry()
        openrouter_models = mr.OPENROUTER_MODELS
        models_by_provider = mr.MODELS_BY_PROVIDER

        all_models = filter_models_by_tier(openrouter_models, tier, is_trial_active)
        for model in all_models:
            model["supports_temperature"] = get_model_supports_temperature(model["id"])
            model["supports_vision"] = get_model_supports_vision(model["id"])
            model["supports_image_generation"] = model.get(
                "supports_image_generation"
            ) or get_model_supports_image_generation(model["id"])
            if model.get("supports_image_generation"):
                model["image_aspect_ratios"] = model.get("image_aspect_ratios") or [
                    "9:16",
                    "2:3",
                    "3:4",
                    "4:5",
                    "1:1",
                    "5:4",
                    "4:3",
                    "3:2",
                    "16:9",
                    "21:9",
                ]
                model["image_sizes"] = model.get("image_sizes") or ["1K", "2K"]
            limits = get_model_token_limits_from_openrouter(model["id"])
            if limits:
                model["max_input_tokens"] = limits["max_input"]
            else:
                model["max_input_tokens"] = 8192
            model["max_output_tokens"] = get_model_max_tokens(model["id"])
            model["is_thinking_model"] = resolve_is_thinking_model_for_ui(model["id"], model)
            model.update(reasoning_capability_api_fields(model["id"]))

        from ...model_runner import sort_models_by_tier_and_version

        models_by_provider_out = {}
        for provider, models in models_by_provider.items():
            sorted_models = sort_models_by_tier_and_version(models)
            provider_models = filter_models_by_tier(sorted_models, tier, is_trial_active)
            if provider_models:
                seen_ids: set[str] = set()
                deduped_models = []
                for model in provider_models:
                    mid = model.get("id")
                    if mid and mid in seen_ids:
                        continue
                    if mid:
                        seen_ids.add(mid)
                    model["supports_temperature"] = get_model_supports_temperature(model["id"])
                    model["supports_vision"] = get_model_supports_vision(model["id"])
                    model["supports_image_generation"] = model.get(
                        "supports_image_generation"
                    ) or get_model_supports_image_generation(model["id"])
                    if model.get("supports_image_generation"):
                        model["image_aspect_ratios"] = model.get("image_aspect_ratios") or [
                            "9:16",
                            "2:3",
                            "3:4",
                            "4:5",
                            "1:1",
                            "5:4",
                            "4:3",
                            "3:2",
                            "16:9",
                            "21:9",
                        ]
                        model["image_sizes"] = model.get("image_sizes") or ["1K", "2K"]
                    limits = get_model_token_limits_from_openrouter(model["id"])
                    if limits:
                        model["max_input_tokens"] = limits["max_input"]
                    else:
                        model["max_input_tokens"] = 8192
                    model["max_output_tokens"] = get_model_max_tokens(model["id"])
                    model["is_thinking_model"] = resolve_is_thinking_model_for_ui(
                        model["id"], model
                    )
                    model.update(reasoning_capability_api_fields(model["id"]))
                    deduped_models.append(model)
                if deduped_models:
                    models_by_provider_out[provider] = deduped_models

        return {
            "models": all_models,
            "models_by_provider": models_by_provider_out,
            "user_tier": tier,
            "is_trial_active": is_trial_active,
        }

    if is_trial_active:
        return get_models()

    from ...cache import get_cached_models

    return get_cached_models(get_models)


@router.get("/anonymous-mock-mode-status")
async def get_anonymous_mock_mode_status(db: Session = Depends(get_db)):
    """Public endpoint to check if anonymous mock mode is enabled."""
    is_development = os.environ.get("ENVIRONMENT") == "development"

    if not is_development:
        return {"anonymous_mock_mode_enabled": False, "is_development": False}

    from ...cache import get_cached_app_settings, invalidate_app_settings_cache

    def get_settings():
        return db.query(AppSettings).first()

    app_settings = get_cached_app_settings(get_settings)

    if not app_settings:
        app_settings = AppSettings(anonymous_mock_mode_enabled=False)
        db.add(app_settings)
        db.commit()
        db.refresh(app_settings)
        invalidate_app_settings_cache()

    return {
        "anonymous_mock_mode_enabled": app_settings.anonymous_mock_mode_enabled,
        "is_development": True,
    }


@router.get("/rate-limit-status")
async def get_rate_limit_status(
    request: Request,
    fingerprint: str | None = None,
    current_user: User | None = Depends(get_current_user),
    db: Session = Depends(get_db),
    timezone: str | None = None,
):
    """Get current rate limit status for the client."""
    from ...rate_limiting import get_anonymous_usage_stats, get_user_usage_stats

    if current_user:
        db.refresh(current_user)
        usage_stats = get_user_usage_stats(current_user)
        return {
            **usage_stats,
            "authenticated": True,
            "email": current_user.email,
            "subscription_status": current_user.subscription_status,
        }

    client_ip = get_client_ip(request)
    import pytz

    user_timezone = "UTC"
    if timezone:
        try:
            pytz.timezone(timezone)
            user_timezone = timezone
        except (pytz.exceptions.UnknownTimeZoneError, AttributeError):
            pass
    else:
        header_tz = request.headers.get("X-Timezone")
        if header_tz:
            try:
                pytz.timezone(header_tz)
                user_timezone = header_tz
            except (pytz.exceptions.UnknownTimeZoneError, AttributeError):
                pass

    usage_stats = get_anonymous_usage_stats(f"ip:{client_ip}", user_timezone)
    result = {**usage_stats, "authenticated": False, "ip_address": client_ip}

    if fingerprint:
        fp_stats = get_anonymous_usage_stats(f"fp:{fingerprint}", user_timezone)
        result["fingerprint_usage"] = fp_stats["daily_usage"]
        result["fingerprint_remaining"] = fp_stats["remaining_usage"]

    return result


@router.post("/estimate-tokens", response_model=EstimateTokensResponse)
async def estimate_tokens(
    req: EstimateTokensRequest,
    current_user: User | None = Depends(get_current_user),
) -> EstimateTokensResponse:
    """Estimate token count for input text and optional conversation history."""
    from ...model_runner import count_conversation_tokens

    input_tokens = estimate_token_count(req.input_data, model_id=req.model_id)
    conversation_history_tokens = 0
    if req.conversation_history:
        conversation_history_tokens = count_conversation_tokens(
            req.conversation_history, model_id=req.model_id
        )
    total_input_tokens = input_tokens + conversation_history_tokens

    return EstimateTokensResponse(
        input_tokens=input_tokens,
        conversation_history_tokens=conversation_history_tokens,
        total_input_tokens=total_input_tokens,
        model_id=req.model_id,
    )


@router.post("/compare-stream")
async def compare_stream(
    req: CompareRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user),
):
    """Compare AI models using Server-Sent Events (SSE) streaming."""
    from decimal import Decimal

    from ...config.constants import DAILY_CREDIT_LIMITS, SUBSCRIPTION_CONFIG

    if not req.input_data.strip():
        raise HTTPException(status_code=400, detail="Input data cannot be empty")

    if not req.models:
        raise HTTPException(status_code=400, detail="At least one model must be selected")

    # Drop ids missing from the active registry (retired, renamed, or unknown).
    from ...llm.registry import omit_unregistered_model_ids

    active_models = omit_unregistered_model_ids(req.models)
    if len(active_models) != len(req.models):
        dropped = [model_id for model_id in req.models if model_id not in active_models]
        logger.info("Dropped model ids that are not in the active registry: %s", dropped)
        req.models = active_models
    if not req.models:
        raise HTTPException(
            status_code=400,
            detail="The selected models are no longer available. Choose another model and try again.",
        )

    from ... import model_runner as mr
    from ...model_runner import get_model_supports_image_generation

    def _model_supports_image_gen(mid: str) -> bool:
        for models in mr.MODELS_BY_PROVIDER.values():
            for m in models:
                if m.get("id") == mid and m.get("supports_image_generation"):
                    return True
        return get_model_supports_image_generation(mid)

    has_image_model = any(_model_supports_image_gen(mid) for mid in req.models)
    if has_image_model and current_user is None:
        # Allow image models that are in the unregistered tier; block
        # only when the request includes image models outside that tier.
        has_restricted_image = any(
            _model_supports_image_gen(mid) and not is_model_available_for_tier(mid, "unregistered")
            for mid in req.models
        )
        if has_restricted_image:
            raise HTTPException(
                status_code=402,
                detail="Sign up for a free account to use image generation with these models. Registered users use daily credits; you can run as many image comparisons as your balance allows (up to 3 image models per comparison on the free tier).",
            )

    if req.temperature is not None and (req.temperature < 0.0 or req.temperature > 2.0):
        raise HTTPException(status_code=400, detail="Temperature must be between 0.0 and 2.0")

    if req.top_p is not None and (req.top_p < 0.0 or req.top_p > 1.0):
        raise HTTPException(status_code=400, detail="top_p must be between 0.0 and 1.0")

    max_output_allowed = max(256, int(settings.openrouter_max_output_tokens))
    if req.max_tokens is not None and (req.max_tokens < 256 or req.max_tokens > max_output_allowed):
        raise HTTPException(
            status_code=400,
            detail=f"max_tokens must be between 256 and {max_output_allowed}",
        )

    min_max_input_tokens = get_min_max_input_tokens(req.models)

    if req.estimated_input_tokens is not None and req.estimated_input_tokens >= 0:
        input_tokens = req.estimated_input_tokens
    else:
        model_id = req.models[0] if req.models else None
        input_tokens = estimate_token_count(req.input_data, model_id=model_id)

    if input_tokens > min_max_input_tokens:
        problem_models = []
        for model_id in req.models:
            model_max_input = get_model_max_input_tokens(model_id)
            if model_max_input < input_tokens:
                model_name = None
                for provider_models in mr.MODELS_BY_PROVIDER.values():
                    for model in provider_models:
                        if model.get("id") == model_id:
                            model_name = model.get("name", model_id)
                            break
                    if model_name:
                        break
                if not model_name:
                    model_name = model_id.split("/")[-1].replace("-", " ").replace("_", " ").title()
                problem_models.append(model_name)

        approx_chars = input_tokens * 4
        max_chars = min_max_input_tokens * 4
        problem_models_text = ""
        if problem_models:
            problem_models_text = f" Problem model(s): {', '.join(problem_models)}."

        raise HTTPException(
            status_code=400,
            detail=f"Your input is too long for one or more of the selected models. "
            f"The maximum input length is approximately {max_chars:,} characters, "
            f"but your input is approximately {approx_chars:,} characters."
            f"{problem_models_text} Please shorten your input or select different models.",
        )

    token_present = False
    tier_model_limit = ANONYMOUS_MODEL_LIMIT
    tier_name = "unregistered"

    if current_user:
        subscription_tier = current_user.subscription_tier
        if not subscription_tier or subscription_tier not in [
            "free",
            "starter",
            "starter_plus",
            "pro",
            "pro_plus",
        ]:
            if settings.environment == "development":
                logger.warning(
                    f"User {current_user.id} has unexpected subscription_tier: "
                    f"{subscription_tier}. Defaulting to 'free'."
                )
            subscription_tier = "free"
        tier_model_limit = get_model_limit(subscription_tier)
        tier_name = subscription_tier
    else:
        token_present = get_token_from_cookies(request) is not None

        if token_present:
            from ...auth import verify_token

            try:
                token = get_token_from_cookies(request)
                if token:
                    try:
                        payload = verify_token(token, token_type="access")
                        if payload:
                            user_id_from_token = payload.get("sub")
                            if user_id_from_token:
                                try:
                                    user_id_int = int(user_id_from_token)
                                    user_from_token = (
                                        db.query(User).filter(User.id == user_id_int).first()
                                    )
                                    if user_from_token:
                                        db.refresh(user_from_token)
                                        if user_from_token.is_active:
                                            subscription_tier = user_from_token.subscription_tier
                                            valid_tiers = [
                                                "free",
                                                "starter",
                                                "starter_plus",
                                                "pro",
                                                "pro_plus",
                                            ]
                                            if (
                                                subscription_tier
                                                and subscription_tier in valid_tiers
                                            ):
                                                tier_model_limit = get_model_limit(
                                                    subscription_tier
                                                )
                                                tier_name = subscription_tier
                                                tier_recovered_from_token = True
                                    else:
                                        tier_model_limit = ANONYMOUS_MODEL_LIMIT
                                        tier_name = "unregistered"
                                except (ValueError, TypeError):
                                    pass
                        else:
                            tier_model_limit = ANONYMOUS_MODEL_LIMIT
                            tier_name = "unregistered"
                    except Exception as e:
                        logger.error(f"Auth recovery error: {e}")
                        tier_model_limit = ANONYMOUS_MODEL_LIMIT
                        tier_name = "unregistered"
                else:
                    tier_model_limit = ANONYMOUS_MODEL_LIMIT
                    tier_name = "unregistered"
            except Exception as e:
                logger.error(f"Token recovery error: {e}")
                tier_model_limit = ANONYMOUS_MODEL_LIMIT
                tier_name = "unregistered"
        else:
            tier_model_limit = ANONYMOUS_MODEL_LIMIT
            tier_name = "unregistered"

    normalized_tier_name = "unregistered" if tier_name == "anonymous" else tier_name
    is_trial_active = current_user.is_trial_active if current_user else False

    if current_user and _staff_has_full_model_access(current_user):
        restricted_models: list[str] = []
    else:
        restricted_models = [
            model_id
            for model_id in req.models
            if not is_model_available_for_tier(model_id, normalized_tier_name, is_trial_active)
        ]
    if restricted_models:
        upgrade_message = ""
        if normalized_tier_name == "unregistered":
            if token_present:
                upgrade_message = " It appears you are signed in, but authentication failed. Please try refreshing the page."
            else:
                upgrade_message = " Sign up for a free account to access more models!"
        elif normalized_tier_name == "free":
            upgrade_message = (
                " Subscribe to a paid plan from Account → Upgrade plan when billing is enabled."
            )
        else:
            upgrade_message = (
                " This model may require a higher tier or is not included in your current plan."
            )

        raise HTTPException(
            status_code=403,
            detail=f"The following models are not available for {normalized_tier_name} tier: "
            f"{', '.join(restricted_models)}.{upgrade_message}",
        )

    if len(req.models) > tier_model_limit:
        upgrade_message = ""
        if normalized_tier_name == "unregistered":
            upgrade_message = unregistered_model_limit_upgrade_message()
        elif normalized_tier_name == "free":
            upgrade_message = " Paid plans allow more models per comparison — use Account → Upgrade plan when billing is enabled."
        elif normalized_tier_name in ["starter", "starter_plus"]:
            upgrade_message = " Pro and Pro+ tiers allow more models per comparison."

        raise HTTPException(
            status_code=400,
            detail=f"Your {normalized_tier_name} tier allows maximum {tier_model_limit} models per comparison. "
            f"You selected {len(req.models)} models.{upgrade_message}",
        )

    from ...llm.registry import enforce_unregistered_image_resolution

    image_config, resolution_error = enforce_unregistered_image_resolution(
        req.models,
        req.image_config if isinstance(req.image_config, dict) else None,
        normalized_tier_name,
    )
    if resolution_error:
        raise HTTPException(status_code=400, detail=resolution_error)
    req.image_config = image_config

    num_models = len(req.models)
    client_ip = get_client_ip(request)
    user_timezone = get_timezone_from_request(req.timezone, current_user, db)

    if current_user and req.timezone:
        if not current_user.preferences:
            from ...models import UserPreference

            current_user.preferences = UserPreference(
                user_id=current_user.id, timezone=user_timezone
            )
            db.commit()
        elif current_user.preferences.timezone != user_timezone:
            current_user.preferences.timezone = user_timezone
            db.commit()

    user_location = None
    location_source = None

    if req.location and req.location.strip():
        user_location = req.location.strip()
        location_source = "user_provided"
    else:
        ip_location = await get_location_from_ip(client_ip)
        if ip_location:
            user_location = ip_location
            location_source = "ip_based"

    from ...llm.tokens import estimate_reserved_credits_for_compare

    is_image_by_model = {mid: _model_supports_image_gen(mid) for mid in req.models}
    tokenizer_mid = req.models[0] if req.models else None
    required_credits = estimate_reserved_credits_for_compare(
        req.input_data.strip(),
        req.models,
        req.conversation_history,
        tokenizer_mid,
        is_image_by_model,
    )

    credits_remaining = 0
    credits_allocated = 0

    if current_user:
        check_and_reset_credits_if_needed(current_user.id, db)
        ensure_credits_allocated(current_user.id, db)
        db.refresh(current_user)
        is_allowed, credits_remaining, credits_allocated = check_user_credits(
            current_user, required_credits, db
        )

        if not is_allowed:
            tier_name = current_user.subscription_tier or "free"
            need = int(required_credits.quantize(Decimal("1")))
            tier_cfg = SUBSCRIPTION_CONFIG.get(tier_name) or {}
            overage_hint = ""
            if tier_cfg.get("overage_allowed"):
                if current_user.overage_enabled:
                    overage_hint = (
                        " Your remaining overage budget isn't enough to cover this comparison. "
                        "Raise your spending limit in Settings → Billing & Overages, "
                        "select fewer models, shorten your input, or wait for your credits to reset."
                    )
                else:
                    overage_hint = (
                        " Enable pay-as-you-go overages in Settings → Billing & Overages, "
                        "or wait for your credits to reset."
                    )
            if tier_name in ["unregistered", "free"]:
                error_msg = (
                    f"Not enough credits for this comparison (need at least {need} credits). "
                    f"Daily credits reset to {DAILY_CREDIT_LIMITS.get(tier_name, 50)} tomorrow, "
                    f"or sign up for a free account to get more credits!"
                )
            elif tier_name == "pro_plus":
                reset_date = (
                    current_user.credits_reset_at.date().isoformat()
                    if current_user.credits_reset_at
                    else "N/A"
                )
                error_msg = (
                    f"Not enough credits for this comparison (need at least {need} credits). "
                    f"Credits reset on {reset_date}.{overage_hint}"
                )
            else:
                reset_date = (
                    current_user.credits_reset_at.date().isoformat()
                    if current_user.credits_reset_at
                    else "N/A"
                )
                error_msg = (
                    f"Not enough credits for this comparison (need at least {need} credits). "
                    f"Credits reset on {reset_date}.{overage_hint}"
                )
            raise HTTPException(status_code=402, detail=error_msg)
    else:
        ip_identifier = f"ip:{client_ip}"
        is_allowed_ip, ip_credits_remaining, ip_credits_allocated = check_anonymous_credits(
            ip_identifier, required_credits, user_timezone, db
        )
        fingerprint_credits_remaining = ip_credits_remaining
        is_allowed_fp = True
        if req.browser_fingerprint:
            fp_identifier = f"fp:{req.browser_fingerprint}"
            is_allowed_fp, fingerprint_credits_remaining, _ = check_anonymous_credits(
                fp_identifier, required_credits, user_timezone, db
            )
        credits_remaining = min(
            ip_credits_remaining,
            fingerprint_credits_remaining if req.browser_fingerprint else ip_credits_remaining,
        )
        credits_allocated = ip_credits_allocated

        if not (is_allowed_ip and is_allowed_fp):
            raise HTTPException(
                status_code=402,
                detail="Not enough credits for this comparison. Credits reset to 50 tomorrow, "
                "or sign up for a free account to get more credits!",
            )

    from ...spend_cap import check_openrouter_spend_allowed

    spend_check = check_openrouter_spend_allowed(current_user)
    if not spend_check.allowed:
        logger.warning(
            "OpenRouter spend cap blocked compare (user_id=%s blocked_by=%s daily=$%.4f monthly=$%.4f)",
            current_user.id if current_user else None,
            spend_check.blocked_by,
            spend_check.spent_daily_usd,
            spend_check.spent_monthly_usd,
        )
        raise HTTPException(
            status_code=429,
            detail=spend_check.message,
            headers={"Retry-After": str(spend_check.retry_after_seconds)},
        )

    credits_remaining_ref = [credits_remaining]
    start_time = datetime.now()
    user_id = current_user.id if current_user else None
    has_authenticated_user = current_user is not None

    from ...services.comparison_stream import StreamContext, generate_stream

    ctx = StreamContext(
        req=req,
        db=db,
        client_ip=client_ip,
        user_timezone=user_timezone,
        user_location=user_location,
        location_source=location_source,
        num_models=num_models,
        start_time=start_time,
        user_id=user_id,
        has_authenticated_user=has_authenticated_user,
        credits_remaining_ref=credits_remaining_ref,
        model_stats=model_stats,
    )

    return StreamingResponse(
        generate_stream(ctx),
        media_type="text/event-stream",
    )
