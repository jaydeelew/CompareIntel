"""
Model registry: JSON loading, tier filtering, OpenAI client.
"""

import json
import logging
import re
import sys
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from typing import Any

from openai import OpenAI

from ..config import settings

logger = logging.getLogger(__name__)

_REGISTRY_PATH = Path(__file__).resolve().parent.parent.parent / "data" / "models_registry.json"
_OPENROUTER_MODELS_PATH = Path(__file__).resolve().parent.parent.parent / "openrouter_models.json"

# Cache for model temperature support (model_id -> bool)
_temperature_support_cache: dict[str, bool] | None = None

# Cache for OpenRouter reasoning capability metadata (model_id -> capability dict)
_reasoning_capability_cache: dict[str, dict[str, Any]] | None = None

# OpenRouter /models: ids that appear in openrouter_models.json snapshot
_openrouter_known_ids_cache: frozenset[str] | None = None
# Subset: models that advertise reasoning / include_reasoning parameters (separable thinking traces)
_openrouter_thinking_model_ids_cache: frozenset[str] | None = None

# Cache for model vision support (model_id -> bool)
_vision_support_cache: dict[str, bool] | None = None

# Cache for probed vision support from models_registry.json (model_id -> bool)
_vision_probed_cache: dict[str, bool] | None = None

# Cache for image generation support (model_id -> bool)
_image_gen_support_cache: dict[str, bool] | None = None

# Cache for image-only output models (model ids whose OpenRouter output_modalities lack "text")
_image_only_output_cache: frozenset[str] | None = None

# Cache for pricing.image (model_id -> float, dollars per image)
_image_price_cache: dict[str, float] | None = None

# Cache for text pricing (model_id -> (prompt_usd_per_token, completion_usd_per_token))
_text_token_price_cache: dict[str, tuple[Decimal, Decimal]] | None = None

# Models that OpenRouter metadata incorrectly marks as vision-capable but the API rejects image input.
KNOWN_NON_VISION_MODEL_IDS: frozenset[str] = frozenset()

# Models that do not support the temperature parameter (provider returns 400 if passed).
KNOWN_NO_TEMPERATURE_MODEL_IDS: frozenset[str] = frozenset(
    {
        "openai/gpt-image-2.6-sunburst",
        "openai/gpt-image-2.6-flare",
        "openai/gpt-image-2.5-sunburst",
        "openai/gpt-image-2.5-flare",
        "black-forest-labs/flux-3-1-image",
        "openai/gpt-6.3-astra",
        "anthropic/claude-opus-5.6",
        "anthropic/claude-sonnet-5.6",
        "sourceful/riverflow-v2.7-pro",
        "recraft/recraft-v4.1-flash-v2",
    }
)


def openrouter_entry_supports_vision_input(entry: dict[str, Any]) -> bool:
    """Return True when OpenRouter metadata indicates the model accepts image input."""
    modality = entry.get("modality") or ""
    arch = entry.get("architecture") or {}
    arch_modality = (arch.get("modality") or "") if isinstance(arch, dict) else ""
    arch_vision = (arch.get("vision") or "") if isinstance(arch, dict) else ""
    input_mods = arch.get("input_modalities") if isinstance(arch, dict) else []
    input_mods_str = (
        " ".join(str(m) for m in input_mods).lower()
        if isinstance(input_mods, (list, tuple))
        else ""
    )
    return (
        "image" in modality.lower()
        or "image" in arch_modality.lower()
        or "image" in str(arch_vision).lower()
        or "image" in input_mods_str
    )


def _load_vision_support_map() -> dict[str, bool]:
    """Load model_id -> supports_vision from openrouter_models.json metadata."""
    global _vision_support_cache
    if _vision_support_cache is not None:
        return _vision_support_cache

    result: dict[str, bool] = {}
    try:
        if _OPENROUTER_MODELS_PATH.exists():
            with _OPENROUTER_MODELS_PATH.open() as f:
                data = json.load(f)
            for model in data.get("data", []):
                model_id = model.get("id")
                if model_id:
                    result[model_id] = openrouter_entry_supports_vision_input(model)
    except Exception:
        pass

    _vision_support_cache = result
    return result


def _load_vision_probed_map() -> dict[str, bool]:
    """Load model_id -> probed vision result from models_registry.json."""
    global _vision_probed_cache
    if _vision_probed_cache is not None:
        return _vision_probed_cache

    result: dict[str, bool] = {}
    for models in MODELS_BY_PROVIDER.values():
        for model in models:
            mid = model.get("id")
            if mid and "supports_vision_probed" in model:
                result[mid] = bool(model["supports_vision_probed"])
    _vision_probed_cache = result
    return result


def invalidate_vision_probed_cache() -> None:
    """Clear the in-memory cache of probed vision results (after registry changes)."""
    global _vision_probed_cache
    _vision_probed_cache = None


def get_model_supports_vision(model_id: str) -> bool:
    """Return True if the model supports image/vision inputs.

    Resolution order: probed registry result, known non-vision overrides, OpenRouter metadata.
    """
    probed = _load_vision_probed_map().get(model_id)
    if probed is not None:
        return probed
    if model_id in KNOWN_NON_VISION_MODEL_IDS:
        return False
    return _load_vision_support_map().get(model_id, False)


def _load_temperature_support_map() -> dict[str, bool]:
    """Load model_id -> supports_temperature from openrouter_models.json."""
    global _temperature_support_cache
    if _temperature_support_cache is not None:
        return _temperature_support_cache

    result: dict[str, bool] = {}
    try:
        if _OPENROUTER_MODELS_PATH.exists():
            with _OPENROUTER_MODELS_PATH.open() as f:
                data = json.load(f)
            for model in data.get("data", []):
                model_id = model.get("id")
                if model_id:
                    params = model.get("supported_parameters", [])
                    result[model_id] = (
                        "temperature" in params if isinstance(params, list) else False
                    )
    except Exception:
        pass

    _temperature_support_cache = result
    return result


def get_model_supports_temperature(model_id: str) -> bool:
    """Return True if the model supports the temperature parameter."""
    if model_id in KNOWN_NO_TEMPERATURE_MODEL_IDS:
        return False
    return _load_temperature_support_map().get(model_id, True)  # Default True if unknown


def is_thinking_model_from_openrouter_entry(model_data: dict[str, Any] | None) -> bool | None:
    """True if OpenRouter lists ``reasoning`` / ``include_reasoning`` in ``supported_parameters``.

    Use with a single object from the live ``/api/v1/models`` ``data[]`` list or the local snapshot.
    Returns ``None`` if the payload does not include a usable ``supported_parameters`` list.
    """
    if not model_data or not isinstance(model_data, dict):
        return None
    params = model_data.get("supported_parameters")
    if not isinstance(params, list):
        return None
    return "reasoning" in params or "include_reasoning" in params


# OpenRouter may list reasoning parameters even when the provider does not return stream chunks
# (``delta.reasoning`` / ``reasoning_content``) to the client.
_REASONING_NOT_EXPOSED_DESCRIPTION_MARKERS: tuple[str, ...] = (
    "reasoning is not exposed",
    "thinking traces are not exposed",
    "thinking trace is not exposed",
)

STREAMING_REASONING_MODEL_IDS_BLOCKED: frozenset[str] = frozenset()

# Bundled ``openrouter_models.json`` can lag; these CompareIntel registry ids stream separable
# reasoning via OpenRouter but are missing from the snapshot — keep in sync when refreshing data.
STREAMING_REASONING_MODEL_IDS_NOT_IN_SNAPSHOT: frozenset[str] = frozenset()


def _openrouter_description_denies_exposed_reasoning(description: str) -> bool:
    d = (description or "").lower()
    return any(marker in d for marker in _REASONING_NOT_EXPOSED_DESCRIPTION_MARKERS)


def streams_separable_reasoning_from_openrouter_entry(
    model_data: dict[str, Any] | None,
) -> bool | None:
    """Whether OpenRouter metadata suggests separable reasoning text is returned in the stream.

    This is stricter than :func:`is_thinking_model_from_openrouter_entry`: some models advertise
    ``reasoning`` parameters while documentation states traces are not exposed.

    Returns ``None`` if ``supported_parameters`` is missing from the payload; otherwise ``bool``.
    """
    base = is_thinking_model_from_openrouter_entry(model_data)
    if base is None:
        return None
    if not base:
        return False
    if not model_data or not isinstance(model_data, dict):
        return False
    mid = model_data.get("id")
    if isinstance(mid, str) and mid in STREAMING_REASONING_MODEL_IDS_BLOCKED:
        return False
    desc = model_data.get("description") or ""
    if _openrouter_description_denies_exposed_reasoning(str(desc)):
        return False
    return True


def _load_openrouter_model_ids_and_thinking() -> tuple[frozenset[str], frozenset[str]]:
    """Parse openrouter_models.json once: all ids, and ids that stream separable reasoning."""
    global _openrouter_known_ids_cache, _openrouter_thinking_model_ids_cache
    if _openrouter_known_ids_cache is not None and _openrouter_thinking_model_ids_cache is not None:
        return _openrouter_known_ids_cache, _openrouter_thinking_model_ids_cache

    known: set[str] = set()
    thinking: set[str] = set()
    try:
        if _OPENROUTER_MODELS_PATH.exists():
            with _OPENROUTER_MODELS_PATH.open() as f:
                data = json.load(f)
            for model in data.get("data", []):
                model_id = model.get("id")
                if not model_id:
                    continue
                known.add(model_id)
                if streams_separable_reasoning_from_openrouter_entry(model) is True:
                    thinking.add(model_id)
    except Exception:
        pass

    _openrouter_known_ids_cache = frozenset(known)
    _openrouter_thinking_model_ids_cache = frozenset(thinking)
    return _openrouter_known_ids_cache, _openrouter_thinking_model_ids_cache


def get_openrouter_thinking_model_flag(model_id: str) -> bool | None:
    """If ``model_id`` is in the local OpenRouter snapshot, return whether it streams separable reasoning.

    Uses ``supported_parameters`` plus description / id exclusions (see
    :func:`streams_separable_reasoning_from_openrouter_entry`). When the id is missing from the
    snapshot, returns ``None``.
    """
    known, thinking = _load_openrouter_model_ids_and_thinking()
    if model_id not in known:
        return None
    return model_id in thinking


def resolve_is_thinking_model_for_ui(
    model_id: str, registry_entry: dict[str, Any] | None = None
) -> bool:
    """Whether to show the thinking-model (T) indicator and request OpenRouter reasoning stream params."""
    flag = get_openrouter_thinking_model_flag(model_id)
    if flag is not None:
        return flag
    if model_id in STREAMING_REASONING_MODEL_IDS_NOT_IN_SNAPSHOT:
        return True
    reg = registry_entry or {}
    return reg.get("is_thinking_model") is True


def is_thinking_model_registry_file_value(model_id: str) -> bool:
    """Value to persist in ``models_registry.json`` when syncing flags (no legacy key carryover)."""
    flag = get_openrouter_thinking_model_flag(model_id)
    if flag is not None:
        return flag
    return model_id in STREAMING_REASONING_MODEL_IDS_NOT_IN_SNAPSHOT


def should_request_openrouter_reasoning_traces(model_id: str) -> bool:
    """Whether the UI should expect separable reasoning traces for ``model_id``.

    This is the thinking-model display flag. Request mapping uses OpenRouter
    reasoning capability metadata instead of this flag.
    """
    reg_entry: dict[str, Any] | None = None
    for m in OPENROUTER_MODELS:
        if m.get("id") == model_id:
            reg_entry = m
            break
    return resolve_is_thinking_model_for_ui(model_id, reg_entry)


# OpenRouter effort vocabulary, lowest to highest. User-facing Off/Low/Medium/High
# map onto this scale; ties when snapping to a supported level break lower.
REASONING_EFFORT_RANK: dict[str, int] = {
    "none": 0,
    "minimal": 1,
    "low": 2,
    "medium": 3,
    "high": 4,
    "xhigh": 5,
    "max": 6,
}
USER_REASONING_EFFORTS: frozenset[str] = frozenset({"off", "low", "medium", "high"})

# Known metadata fixes when the bundled OpenRouter snapshot is wrong for a model.
# Empty unless a live catalog value needs a local override.
REASONING_CAPABILITY_OVERRIDES: dict[str, dict[str, Any]] = {}

_EMPTY_REASONING_CAPABILITY: dict[str, Any] = {
    "supports_reasoning": False,
    "supports_reasoning_effort": False,
    "supported_efforts": None,
    "mandatory": False,
    "default_effort": None,
    "default_enabled": None,
    "toggle_only": False,
}


def normalize_user_reasoning_effort(value: Any) -> str | None:
    """Return ``off`` / ``low`` / ``medium`` / ``high``, or ``None`` for Default.

    Unknown, empty, and non-string values fall back to Default instead of failing.
    ``auto`` and ``default`` are treated as Default.
    """
    if value is None:
        return None
    if not isinstance(value, str):
        return None
    normalized = value.strip().lower()
    if normalized in {"", "default", "auto"}:
        return None
    if normalized in USER_REASONING_EFFORTS:
        return normalized
    return None


def _supported_parameters_list(entry: dict[str, Any] | None) -> list[str]:
    if not entry or not isinstance(entry, dict):
        return []
    params = entry.get("supported_parameters")
    if not isinstance(params, list):
        return []
    return [str(p) for p in params]


def _capability_from_openrouter_entry(entry: dict[str, Any] | None) -> dict[str, Any]:
    """Build reasoning capability flags from one OpenRouter model object."""
    cap = dict(_EMPTY_REASONING_CAPABILITY)
    if not entry or not isinstance(entry, dict):
        return cap

    params = _supported_parameters_list(entry)
    reasoning = entry.get("reasoning") if isinstance(entry.get("reasoning"), dict) else {}
    raw_efforts = reasoning.get("supported_efforts") if isinstance(reasoning, dict) else None
    efforts: list[str] | None = None
    if isinstance(raw_efforts, list):
        cleaned = [str(item).strip().lower() for item in raw_efforts if str(item).strip()]
        efforts = cleaned or None

    supports_effort = "reasoning_effort" in params or bool(efforts)
    supports_reasoning = (
        "reasoning" in params or "include_reasoning" in params or supports_effort or bool(reasoning)
    )
    default_effort = reasoning.get("default_effort") if isinstance(reasoning, dict) else None
    if isinstance(default_effort, str):
        default_effort = default_effort.strip().lower() or None
    else:
        default_effort = None
    default_enabled = reasoning.get("default_enabled") if isinstance(reasoning, dict) else None
    if not isinstance(default_enabled, bool):
        default_enabled = None
    mandatory = bool(reasoning.get("mandatory")) if isinstance(reasoning, dict) else False

    cap.update(
        {
            "supports_reasoning": supports_reasoning,
            "supports_reasoning_effort": supports_effort,
            "supported_efforts": efforts if supports_effort else None,
            "mandatory": mandatory if supports_reasoning else False,
            "default_effort": default_effort,
            "default_enabled": default_enabled,
            "toggle_only": bool(supports_reasoning and not supports_effort),
        }
    )
    return cap


def _load_reasoning_capability_map() -> dict[str, dict[str, Any]]:
    """Load model_id -> reasoning capability from openrouter_models.json plus overrides."""
    global _reasoning_capability_cache
    if _reasoning_capability_cache is not None:
        return _reasoning_capability_cache

    result: dict[str, dict[str, Any]] = {}
    try:
        if _OPENROUTER_MODELS_PATH.exists():
            with _OPENROUTER_MODELS_PATH.open() as f:
                data = json.load(f)
            for model in data.get("data", []):
                if not isinstance(model, dict):
                    continue
                model_id = model.get("id")
                if model_id:
                    result[str(model_id)] = _capability_from_openrouter_entry(model)
    except Exception:
        pass

    for model_id, override in REASONING_CAPABILITY_OVERRIDES.items():
        base = dict(result.get(model_id) or _EMPTY_REASONING_CAPABILITY)
        base.update(override)
        if base.get("supports_reasoning_effort"):
            base["toggle_only"] = False
        elif base.get("supports_reasoning"):
            base["toggle_only"] = True
            base["supported_efforts"] = None
        result[model_id] = base

    _reasoning_capability_cache = result
    return result


def get_model_reasoning_capability(model_id: str) -> dict[str, Any]:
    """Return reasoning capability metadata for ``model_id``.

    Keys: ``supports_reasoning``, ``supports_reasoning_effort``, ``supported_efforts``,
    ``mandatory``, ``default_effort``, ``default_enabled``, ``toggle_only``.
    Unknown ids return the empty (non-reasoning) capability.
    """
    cached = _load_reasoning_capability_map().get(model_id)
    if cached is None:
        return dict(_EMPTY_REASONING_CAPABILITY)
    return dict(cached)


def reasoning_capability_api_fields(model_id: str) -> dict[str, Any]:
    """Fields exposed on ``GET /api/models`` for the Advanced reasoning control."""
    cap = get_model_reasoning_capability(model_id)
    efforts = cap.get("supported_efforts")
    return {
        "reasoning_efforts": list(efforts) if isinstance(efforts, list) and efforts else None,
        "reasoning_mandatory": bool(cap.get("mandatory")),
        "supports_reasoning_effort": bool(cap.get("supports_reasoning_effort")),
        "supports_reasoning_toggle": bool(cap.get("toggle_only")),
        "reasoning_default_effort": cap.get("default_effort"),
    }


def _effective_reasoning_max_tokens(max_tokens: int | None) -> int:
    if isinstance(max_tokens, int) and max_tokens > 0:
        return max_tokens
    cap = int(getattr(settings, "openrouter_max_output_tokens", 8192) or 8192)
    return cap if cap > 0 else 8192


def _anthropic_haiku_budget_body(max_tokens: int | None) -> dict[str, Any]:
    """Legacy Claude Haiku 4.5 token-budget payload that stays under the output cap."""
    effective = _effective_reasoning_max_tokens(max_tokens)
    if effective > 2048:
        return {"max_tokens": min(4096, effective - 1024)}
    return {"enabled": True}


def _ranked_supported_efforts(supported: list[str] | None) -> list[str]:
    if not supported:
        return []
    ranked = [effort for effort in supported if effort in REASONING_EFFORT_RANK]
    ranked.sort(key=lambda effort: REASONING_EFFORT_RANK[effort])
    return ranked


def _nearest_supported_effort(
    requested: str,
    supported: list[str] | None,
    *,
    allow_none: bool,
) -> str | None:
    candidates = [
        effort for effort in _ranked_supported_efforts(supported) if allow_none or effort != "none"
    ]
    if not candidates:
        return None
    requested_rank = REASONING_EFFORT_RANK.get(requested, REASONING_EFFORT_RANK["medium"])
    return min(
        candidates,
        key=lambda effort: (
            abs(REASONING_EFFORT_RANK[effort] - requested_rank),
            REASONING_EFFORT_RANK[effort],
        ),
    )


def _lowest_supported_effort(supported: list[str] | None, *, allow_none: bool) -> str | None:
    candidates = [
        effort for effort in _ranked_supported_efforts(supported) if allow_none or effort != "none"
    ]
    return candidates[0] if candidates else None


def _default_anthropic_effort(cap: dict[str, Any]) -> str:
    supported = (
        cap.get("supported_efforts") if isinstance(cap.get("supported_efforts"), list) else []
    )
    default_effort = cap.get("default_effort")
    if isinstance(default_effort, str) and default_effort in supported and default_effort != "none":
        return default_effort
    nearest = _nearest_supported_effort("high", supported, allow_none=False)
    if nearest:
        return nearest
    return "high"


def _legacy_default_effort_for_prefix(model_id: str) -> bool:
    """Today's Default path sent ``effort: medium`` for these OpenAI / xAI ids."""
    mid = model_id.lower()
    if mid.startswith("x-ai/"):
        return True
    return mid.startswith("openai/") and ("/o" in mid or "gpt-5" in mid or "gpt-6" in mid)


def _default_reasoning_request_body(
    model_id: str,
    cap: dict[str, Any],
    max_tokens: int | None,
) -> dict[str, Any] | None:
    """Default (Auto) reasoning payload. Preserves prior behavior except Anthropic."""
    if not cap.get("supports_reasoning"):
        # Snapshot miss: keep the old prefix heuristic so probes of unlisted ids still work.
        mid = model_id.lower()
        if mid.startswith("anthropic/"):
            if mid == "anthropic/claude-haiku-4.5":
                return _anthropic_haiku_budget_body(max_tokens)
            return {"effort": "high"}
        if _legacy_default_effort_for_prefix(model_id):
            return {"effort": "medium"}
        return None

    if model_id.lower().startswith("anthropic/"):
        if cap.get("supports_reasoning_effort"):
            return {"effort": _default_anthropic_effort(cap)}
        return _anthropic_haiku_budget_body(max_tokens)

    if cap.get("supports_reasoning_effort") and _legacy_default_effort_for_prefix(model_id):
        supported = cap.get("supported_efforts")
        if isinstance(supported, list) and "medium" in supported:
            return {"effort": "medium"}
        nearest = _nearest_supported_effort(
            "medium",
            supported if isinstance(supported, list) else None,
            allow_none=False,
        )
        if nearest:
            return {"effort": nearest}
        return {"effort": "medium"}

    return {"enabled": True}


def _explicit_effort_request_body(
    requested: str,
    cap: dict[str, Any],
) -> dict[str, Any] | None:
    """Map Off / Low / Medium / High onto one model's OpenRouter reasoning object."""
    if not cap.get("supports_reasoning"):
        return None

    mandatory = bool(cap.get("mandatory"))
    if cap.get("supports_reasoning_effort"):
        supported = cap.get("supported_efforts")
        supported_list = supported if isinstance(supported, list) else []
        if requested == "off":
            if not mandatory and "none" in supported_list:
                return {"effort": "none"}
            lowest = _lowest_supported_effort(supported_list, allow_none=False)
            return {"effort": lowest or "low"}
        if requested in supported_list:
            return {"effort": requested}
        nearest = _nearest_supported_effort(requested, supported_list, allow_none=False)
        return {"effort": nearest or requested}

    # Toggle-only: Off disables reasoning unless the model requires it.
    if requested == "off":
        return {"enabled": True} if mandatory else {"enabled": False}
    return {"enabled": True}


def openrouter_reasoning_request_body(
    model_id: str,
    effort: Any = None,
    max_tokens: int | None = None,
) -> dict[str, Any] | None:
    """Value for ``extra_body["reasoning"]``, or ``None`` when the model has no reasoning API.

    ``effort`` is the user Advanced setting: ``None`` (Default), ``off``, ``low``,
    ``medium``, or ``high``. Unknown values are treated as Default.
    ``max_tokens`` is the completion cap used to size legacy Anthropic budgets.
    """
    cap = get_model_reasoning_capability(model_id)
    normalized = normalize_user_reasoning_effort(effort)
    if normalized is None:
        return _default_reasoning_request_body(model_id, cap, max_tokens)
    return _explicit_effort_request_body(normalized, cap)


def _load_image_gen_support_map() -> dict[str, bool]:
    global _image_gen_support_cache
    if _image_gen_support_cache is not None:
        return _image_gen_support_cache
    result: dict[str, bool] = {}
    try:
        if _OPENROUTER_MODELS_PATH.exists():
            with _OPENROUTER_MODELS_PATH.open() as f:
                data = json.load(f)
            for model in data.get("data", []):
                model_id = model.get("id")
                if model_id:
                    arch = model.get("architecture") or {}
                    out_mods = arch.get("output_modalities") if isinstance(arch, dict) else []
                    out_str = (
                        " ".join(str(m) for m in out_mods).lower()
                        if isinstance(out_mods, (list, tuple))
                        else ""
                    )
                    result[model_id] = "image" in out_str
    except Exception:
        pass
    _image_gen_support_cache = result
    return result


def get_model_supports_image_generation(model_id: str) -> bool:
    return _load_image_gen_support_map().get(model_id, False)


def _load_image_only_output_ids() -> frozenset[str]:
    """Ids whose OpenRouter ``output_modalities`` include ``image`` but not ``text``."""
    global _image_only_output_cache
    if _image_only_output_cache is not None:
        return _image_only_output_cache
    ids: set[str] = set()
    try:
        if _OPENROUTER_MODELS_PATH.exists():
            with _OPENROUTER_MODELS_PATH.open() as f:
                data = json.load(f)
            for model in data.get("data", []):
                model_id = model.get("id")
                arch = model.get("architecture") or {}
                out_mods = arch.get("output_modalities") if isinstance(arch, dict) else None
                if not model_id or not isinstance(out_mods, (list, tuple)):
                    continue
                lowered = {str(m).lower() for m in out_mods}
                if "image" in lowered and "text" not in lowered:
                    ids.add(model_id)
    except Exception:
        pass
    _image_only_output_cache = frozenset(ids)
    return _image_only_output_cache


def get_model_outputs_image_only(model_id: str) -> bool:
    """True when the model returns images without text (request ``modalities`` must be ``["image"]``)."""
    return model_id in _load_image_only_output_ids()


def _load_image_price_map() -> dict[str, float]:
    global _image_price_cache
    if _image_price_cache is not None:
        return _image_price_cache
    result: dict[str, float] = {}
    try:
        if _OPENROUTER_MODELS_PATH.exists():
            with _OPENROUTER_MODELS_PATH.open() as f:
                data = json.load(f)
            for model in data.get("data", []):
                model_id = model.get("id")
                if model_id:
                    pricing = model.get("pricing") or {}
                    img_val = pricing.get("image") if isinstance(pricing, dict) else None
                    if img_val is not None:
                        try:
                            result[model_id] = float(img_val)
                        except (ValueError, TypeError):
                            pass
    except Exception:
        pass
    _image_price_cache = result
    return result


def get_model_image_price_per_image(model_id: str) -> float | None:
    price = _load_image_price_map().get(model_id)
    return price if price and price > 0 else None


def _load_text_token_price_map() -> dict[str, tuple[Decimal, Decimal]]:
    global _text_token_price_cache
    if _text_token_price_cache is not None:
        return _text_token_price_cache
    result: dict[str, tuple[Decimal, Decimal]] = {}
    try:
        if _OPENROUTER_MODELS_PATH.exists():
            with _OPENROUTER_MODELS_PATH.open() as f:
                data = json.load(f)
            for model in data.get("data", []):
                mid = model.get("id")
                if not mid:
                    continue
                pricing = model.get("pricing") or {}
                if not isinstance(pricing, dict):
                    continue
                try:
                    p_raw = pricing.get("prompt")
                    c_raw = pricing.get("completion")
                    if p_raw is None and c_raw is None:
                        continue
                    p = Decimal(str(p_raw or 0))
                    c = Decimal(str(c_raw or 0))
                except Exception as exc:
                    logger.debug("Skipping model %r pricing row: %s", mid, exc)
                    continue
                if p > 0 or c > 0:
                    result[mid] = (p, c)
    except Exception:
        pass
    _text_token_price_cache = result
    return result


def get_model_text_prices_per_token(model_id: str) -> tuple[Decimal, Decimal] | None:
    """OpenRouter list prices as USD per input token and USD per output token."""
    m = _load_text_token_price_map()
    if model_id in m:
        return m[model_id]
    if ":" in model_id:
        base = model_id.split(":")[0]
        if base in m:
            return m[base]
    return None


def get_model_returns_multiple_images(model_id: str) -> bool:
    """True if image_config_test_results.json showed this model returns 2+ images.

    When True, we only show the first image to the user.
    """
    for m in OPENROUTER_MODELS:
        if m.get("id") == model_id:
            return m.get("returns_multiple_images", False)
    return False


def get_registry_path() -> Path:
    return _REGISTRY_PATH


def load_registry() -> dict[str, Any]:
    with _REGISTRY_PATH.open() as f:
        return json.load(f)


def save_registry(data: dict[str, Any]) -> None:
    from app.utils.atomic_json import atomic_write_json

    atomic_write_json(_REGISTRY_PATH, data)


def get_openrouter_models_json_path() -> Path:
    return _OPENROUTER_MODELS_PATH


def get_registry_model_ids(registry: dict[str, Any] | None = None) -> set[str]:
    """Return all model ids listed in models_registry.json."""
    data = registry if registry is not None else load_registry()
    ids: set[str] = set()
    for models in data.get("models_by_provider", {}).values():
        if not isinstance(models, list):
            continue
        for m in models:
            if isinstance(m, dict) and (mid := m.get("id")):
                ids.add(str(mid))
    return ids


def _active_registry_model_ids() -> set[str]:
    """Ids in the in-memory lineup (updated by ``reload_registry``)."""
    ids: set[str] = set()
    for models in MODELS_BY_PROVIDER.values():
        if not isinstance(models, list):
            continue
        for model in models:
            if isinstance(model, dict) and (mid := model.get("id")):
                ids.add(str(mid))
    return ids


def omit_unregistered_model_ids(model_ids: list[str]) -> list[str]:
    """Drop ids that are not in the active registry.

    A saved comparison can name a model that has since left the lineup for any
    reason. Those ids are removed before tier checks and before OpenRouter.
    Returns the same list object when every id is still registered.
    """
    if not model_ids:
        return model_ids
    registered = _active_registry_model_ids()
    if all(model_id in registered for model_id in model_ids):
        return model_ids
    return [model_id for model_id in model_ids if model_id in registered]


def _load_openrouter_snapshot_file() -> dict[str, Any]:
    if not _OPENROUTER_MODELS_PATH.is_file():
        return {"data": []}
    with _OPENROUTER_MODELS_PATH.open(encoding="utf-8") as f:
        root = json.load(f)
    if not isinstance(root, dict):
        return {"data": []}
    listing = root.get("data")
    if not isinstance(listing, list):
        root["data"] = []
    return root


def _write_openrouter_snapshot_file(root: dict[str, Any]) -> None:
    with _OPENROUTER_MODELS_PATH.open("w", encoding="utf-8") as f:
        json.dump(root, f, indent=2, ensure_ascii=False)
        f.write("\n")


@dataclass(frozen=True)
class OpenRouterSnapshotRefreshResult:
    """Outcome of refreshing or upserting backend/openrouter_models.json."""

    written: int
    added: int
    removed: int
    missing_from_api: tuple[str, ...]
    dry_run: bool


def upsert_openrouter_snapshot_entries(entries: list[dict[str, Any]]) -> int:
    """Merge OpenRouter model objects into the bundled snapshot by ``id``.

    Returns the number of entries upserted. Invalid rows (no ``id``) are skipped.
    """
    valid = [e for e in entries if isinstance(e, dict) and e.get("id")]
    if not valid:
        return 0

    root = _load_openrouter_snapshot_file()
    listing = root.get("data", [])
    by_id: dict[str, dict[str, Any]] = {}
    for row in listing:
        if isinstance(row, dict) and (mid := row.get("id")):
            by_id[str(mid)] = row

    for entry in valid:
        by_id[str(entry["id"])] = entry

    root["data"] = sorted(by_id.values(), key=lambda m: str(m.get("id", "")))
    _write_openrouter_snapshot_file(root)
    invalidate_openrouter_models_json_caches()
    return len(valid)


def refresh_openrouter_snapshot_from_live_api(
    *,
    dry_run: bool = False,
    only_model_ids: set[str] | None = None,
) -> OpenRouterSnapshotRefreshResult:
    """Replace bundled snapshot rows with live OpenRouter metadata for registry models.

    Fetches ``GET /api/v1/models?output_modalities=all`` and writes one row per registry
    id found in the response. The default ``/api/v1/models`` list omits image-output models.
    Rows for registry ids absent from the API are omitted; ids missing from the API are
    reported in :attr:`OpenRouterSnapshotRefreshResult.missing_from_api`.
    """
    from .tokens import fetch_all_models_from_openrouter

    registry_ids = get_registry_model_ids()
    if only_model_ids is not None:
        registry_ids = registry_ids.intersection({str(m) for m in only_model_ids})

    live = fetch_all_models_from_openrouter()
    if live is None:
        raise RuntimeError("Failed to fetch models from OpenRouter API")

    previous = _load_openrouter_snapshot_file()
    previous_ids = {
        str(m["id"]) for m in previous.get("data", []) if isinstance(m, dict) and m.get("id")
    }

    filtered = [live[mid] for mid in sorted(registry_ids) if mid in live]
    new_ids = {str(m["id"]) for m in filtered if isinstance(m, dict) and m.get("id")}
    missing = tuple(sorted(registry_ids - live.keys()))

    if only_model_ids is not None:
        added = len(new_ids - previous_ids)
        removed = 0
        if dry_run:
            written = len(filtered)
        else:
            written = upsert_openrouter_snapshot_entries(filtered)
        return OpenRouterSnapshotRefreshResult(
            written=written,
            added=added,
            removed=removed,
            missing_from_api=missing,
            dry_run=dry_run,
        )

    added = len(new_ids - previous_ids)
    removed = len(previous_ids - new_ids)

    if not dry_run:
        _write_openrouter_snapshot_file({"data": filtered})
        invalidate_openrouter_models_json_caches()

    return OpenRouterSnapshotRefreshResult(
        written=len(filtered),
        added=added,
        removed=removed,
        missing_from_api=missing,
        dry_run=dry_run,
    )


def _deduplicate_models_by_provider(
    mbp: dict[str, list[dict[str, Any]]],
) -> dict[str, list[dict[str, Any]]]:
    """Remove duplicate models (by id) within each provider. Keeps first occurrence."""
    result = {}
    for provider, models in mbp.items():
        seen_ids: set[str] = set()
        deduped = []
        for m in models:
            mid = m.get("id")
            if mid and mid not in seen_ids:
                seen_ids.add(mid)
                deduped.append(m)
        result[provider] = deduped
    return result


def _load_registry() -> dict[str, Any]:
    data = load_registry()
    # Deduplicate models to prevent duplicate entries in UI
    if "models_by_provider" in data:
        data["models_by_provider"] = _deduplicate_models_by_provider(data["models_by_provider"])
    return data


def _tier_id_set(data: dict[str, Any], key: str) -> set[str]:
    raw = data.get(key) or []
    if not isinstance(raw, list):
        return set()
    return {str(item) for item in raw if item}


def unregistered_access_model_ids(data: dict[str, Any]) -> set[str]:
    """Model ids an anonymous visitor may select.

    ``unregistered_tier_models`` is the general allowlist. Image models approved
    for anonymous use live in ``image_unregistered_tier_models``. Both lists
    grant ``tier_access`` ``unregistered``. A model that is only on the image
    list must not be reported as free.
    """
    return _tier_id_set(data, "unregistered_tier_models") | _tier_id_set(
        data, "image_unregistered_tier_models"
    )


# Anonymous callers may request only this resolution. Free and paid callers keep
# the sizes stored on the model (``image_sizes``). Keyed by model id so other
# models are unchanged.
UNREGISTERED_IMAGE_RESOLUTION_CAP: dict[str, str] = {
    "google/gemini-3.1-flash-lite-image": "1K",
}


def _normalize_image_size(value: object) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None
    return text.upper()


def enforce_unregistered_image_resolution(
    model_ids: list[str],
    image_config: dict[str, Any] | None,
    tier: str,
) -> tuple[dict[str, Any] | None, str | None]:
    """Apply the anonymous 1K cap.

    Returns ``(image_config, error_detail)``. Free and paid tiers are returned
    unchanged, including a higher requested size. A missing size on a capped
    model is filled with the cap so the provider is not left to pick one.
    """
    if tier != "unregistered":
        return image_config, None

    capped_ids = [
        model_id for model_id in model_ids if model_id in UNREGISTERED_IMAGE_RESOLUTION_CAP
    ]
    if not capped_ids:
        return image_config, None

    caps = {UNREGISTERED_IMAGE_RESOLUTION_CAP[model_id].upper() for model_id in capped_ids}
    if len(caps) != 1:
        return (
            image_config,
            "The selected image models do not share a resolution available without an account.",
        )
    cap = next(iter(caps))
    canonical = UNREGISTERED_IMAGE_RESOLUTION_CAP[capped_ids[0]]

    cfg = dict(image_config) if isinstance(image_config, dict) else {}
    requested = _normalize_image_size(cfg.get("image_size"))
    if requested is not None and requested != cap:
        subject = capped_ids[0] if len(capped_ids) == 1 else ", ".join(capped_ids)
        verb = "is" if len(capped_ids) == 1 else "are"
        return (
            image_config,
            f"{subject} {verb} limited to {canonical} resolution for visitors who are not signed in.",
        )
    cfg["image_size"] = canonical
    return cfg, None


_registry = _load_registry()
MODELS_BY_PROVIDER = _registry["models_by_provider"]
UNREGISTERED_TIER_MODELS = unregistered_access_model_ids(_registry)
FREE_TIER_MODELS = UNREGISTERED_TIER_MODELS.union(_registry["free_tier_additional_models"])
OPENROUTER_MODELS = []
for provider, models in MODELS_BY_PROVIDER.items():
    OPENROUTER_MODELS.extend(models)


def invalidate_openrouter_models_json_caches() -> None:
    """Clear in-memory caches derived from backend/openrouter_models.json after it changes on disk."""
    global \
        _temperature_support_cache, \
        _reasoning_capability_cache, \
        _openrouter_known_ids_cache, \
        _openrouter_thinking_model_ids_cache, \
        _vision_support_cache, \
        _vision_probed_cache, \
        _image_gen_support_cache, \
        _image_only_output_cache, \
        _image_price_cache, \
        _text_token_price_cache
    _temperature_support_cache = None
    _reasoning_capability_cache = None
    _openrouter_known_ids_cache = None
    _openrouter_thinking_model_ids_cache = None
    _vision_support_cache = None
    _vision_probed_cache = None
    _image_gen_support_cache = None
    _image_only_output_cache = None
    _image_price_cache = None
    _text_token_price_cache = None
    try:
        from .reasoning_probe import invalidate_openrouter_snapshot_cache

        invalidate_openrouter_snapshot_cache()
    except Exception:
        pass


def reload_registry() -> None:
    """Reload model data from JSON (used after admin modifies registry)."""
    global \
        _registry, \
        MODELS_BY_PROVIDER, \
        UNREGISTERED_TIER_MODELS, \
        FREE_TIER_MODELS, \
        OPENROUTER_MODELS
    _registry = _load_registry()
    MODELS_BY_PROVIDER = _registry["models_by_provider"]
    UNREGISTERED_TIER_MODELS = unregistered_access_model_ids(_registry)
    FREE_TIER_MODELS = UNREGISTERED_TIER_MODELS.union(_registry["free_tier_additional_models"])
    OPENROUTER_MODELS = []
    for provider, models in MODELS_BY_PROVIDER.items():
        OPENROUTER_MODELS.extend(models)

    invalidate_vision_probed_cache()

    llm_mod = sys.modules.get("app.llm")
    if llm_mod:
        llm_mod.MODELS_BY_PROVIDER = MODELS_BY_PROVIDER
        llm_mod.UNREGISTERED_TIER_MODELS = UNREGISTERED_TIER_MODELS
        llm_mod.FREE_TIER_MODELS = FREE_TIER_MODELS
        llm_mod.OPENROUTER_MODELS = OPENROUTER_MODELS
    mr_mod = sys.modules.get("app.model_runner")
    if mr_mod:
        mr_mod.MODELS_BY_PROVIDER = MODELS_BY_PROVIDER
        mr_mod.UNREGISTERED_TIER_MODELS = UNREGISTERED_TIER_MODELS
        mr_mod.FREE_TIER_MODELS = FREE_TIER_MODELS
        mr_mod.OPENROUTER_MODELS = OPENROUTER_MODELS

    # Public /models response is cached; invalidate so new models appear without stale HTTP cache.
    try:
        from app.cache import invalidate_models_cache

        invalidate_models_cache()
    except Exception:
        pass


def _get_model_tier_for_sort(model_id: str) -> int:
    """Get tier classification for sorting: 0=unregistered, 1=free, 2=paid."""
    if model_id in UNREGISTERED_TIER_MODELS:
        return 0
    if model_id in FREE_TIER_MODELS:
        return 1
    return 2


def _extract_version_number(model_name: str) -> tuple[int, int, int]:
    """Extract version numbers from model name for sorting. Returns (major, minor, patch)."""
    version_patterns = [
        r"(\d+)\.(\d+)\.(\d+)",
        r"(\d+)\.(\d+)",
        r"(\d+)",
    ]
    for pattern in version_patterns:
        match = re.search(pattern, model_name)
        if match:
            groups = match.groups()
            if len(groups) == 3:
                return (int(groups[0]), int(groups[1]), int(groups[2]))
            if len(groups) == 2:
                return (int(groups[0]), int(groups[1]), 0)
            if len(groups) == 1:
                return (int(groups[0]), 0, 0)
    return (0, 0, 0)


def sort_models_by_tier_and_version(
    models: list[dict[str, Any]],
    tier_overrides: dict[str, str] | None = None,
) -> list[dict[str, Any]]:
    """Sort models by tier (Unregistered, Free, Premium) then by version ascending.

    tier_overrides: Optional map of model_id -> 'unregistered'|'free'|'paid' for models
    not yet in the registry (e.g., newly added).
    """
    tier_overrides = tier_overrides or {}
    tier_order = {"unregistered": 0, "free": 1, "paid": 2}

    def sort_key(model: dict[str, Any]) -> tuple:
        model_id = model.get("id", "")
        model_name = model.get("name", "")
        tier = tier_overrides.get(model_id)
        tier_num = tier_order[tier] if tier is not None else _get_model_tier_for_sort(model_id)
        version = _extract_version_number(model_name)
        return (tier_num, version, model_name)

    return sorted(models, key=sort_key)


def is_model_available_for_tier(model_id: str, tier: str, is_trial_active: bool = False) -> bool:
    if is_trial_active and tier == "free":
        return True
    if tier in ["starter", "starter_plus", "pro", "pro_plus"]:
        return True
    if tier == "unregistered":
        return model_id in UNREGISTERED_TIER_MODELS
    if tier == "free":
        return model_id in FREE_TIER_MODELS
    return False


def filter_models_by_tier(
    models: list[dict[str, Any]], tier: str, is_trial_active: bool = False
) -> list[dict[str, Any]]:
    result = []
    for model in models:
        model_id = model.get("id")
        if not model_id:
            continue
        model_with_access = model.copy()
        if model_id in UNREGISTERED_TIER_MODELS:
            model_with_access["tier_access"] = "unregistered"
        elif model_id in FREE_TIER_MODELS:
            model_with_access["tier_access"] = "free"
        else:
            model_with_access["tier_access"] = "paid"
        if is_trial_active and tier == "free" and model_with_access["tier_access"] == "paid":
            model_with_access["trial_unlocked"] = True
        result.append(model_with_access)
    return result


# openai 2.54+ raises OpenAIError when api_key is empty. API-contract CI and
# local/dev boots often start with OPENROUTER_API_KEY unset or "".
_MISSING_OPENROUTER_API_KEY = "missing-openrouter-api-key"

_OPENROUTER_KEY_NOT_CONFIGURED = (
    "OPENROUTER_API_KEY is not configured. Set OPENROUTER_API_KEY before making "
    "model requests. Get a key from https://openrouter.ai/keys"
)
_OPENROUTER_KEY_REQUIRED_IN_PRODUCTION = (
    "OPENROUTER_API_KEY is not set. Configure it before starting the production "
    "API. Get a key from https://openrouter.ai/keys"
)


class OpenRouterConfigError(RuntimeError):
    """Raised when OPENROUTER_API_KEY is missing or is the construction-only placeholder."""


def _configured_openrouter_api_key() -> str:
    return (settings.openrouter_api_key or "").strip()


def openrouter_api_key_for_client() -> str:
    """Return an api_key the OpenAI client will accept at construction time.

    Production fails immediately so an empty key cannot boot with a placeholder
    (which would later surface as an opaque OpenRouter 401). Development and
    test keep the placeholder so imports, unit tests, and API-contract CI work.
    """
    key = _configured_openrouter_api_key()
    if key:
        return key
    if settings.environment == "production":
        raise OpenRouterConfigError(_OPENROUTER_KEY_REQUIRED_IN_PRODUCTION)
    return _MISSING_OPENROUTER_API_KEY


def require_configured_openrouter_api_key() -> str:
    """Return the real OpenRouter key, or raise if only the placeholder would be used."""
    key = _configured_openrouter_api_key()
    if not key or key == _MISSING_OPENROUTER_API_KEY:
        raise OpenRouterConfigError(_OPENROUTER_KEY_NOT_CONFIGURED)
    return key


client = OpenAI(api_key=openrouter_api_key_for_client(), base_url="https://openrouter.ai/api/v1")
client_with_tool_headers = OpenAI(
    api_key=openrouter_api_key_for_client(),
    base_url="https://openrouter.ai/api/v1",
    default_headers={
        "HTTP-Referer": "https://compareintel.com",
        "X-Title": "CompareIntel",
    },
)
