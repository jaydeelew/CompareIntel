"""
Token counting, tokenizer management, credit calculation.
"""

import logging
import threading
from decimal import ROUND_CEILING, Decimal
from typing import Any, NamedTuple

import httpx  # type: ignore[import-untyped]
import tiktoken  # type: ignore[import-untyped]

from ..config import settings
from ..config.constants import CREDITS_PER_DOLLAR
from .registry import OPENROUTER_MODELS

logger = logging.getLogger(__name__)

# Ceiling for default max_output: OpenRouter may report inflated values (e.g. 256k for StepFun)
# that cause "input+output exceeds context" errors. Typical chat responses need far less.
_REASONABLE_MAX_OUTPUT_CEILING = 32768

_model_token_limits_cache: dict[str, dict[str, int]] = {}


def preload_model_token_limits() -> None:
    try:
        all_models = fetch_all_models_from_openrouter()
        if all_models:
            configured_model_ids = {model["id"] for model in OPENROUTER_MODELS}
            limits_dict = {}
            missing_models = []
            for mid in configured_model_ids:
                if mid in all_models:
                    limits = _extract_token_limits(all_models[mid])
                    limits_dict[mid] = limits
                else:
                    missing_models.append(mid)
            _model_token_limits_cache.update(limits_dict)
            msg = f"Models: {len(limits_dict)} preloaded"
            if missing_models:
                msg += f", {len(missing_models)} unavailable"
            logger.info(msg)
        else:
            logger.warning("Failed to preload model token limits from OpenRouter")
    except Exception as e:
        logger.warning(f"Error preloading model token limits: {e}")


def _extract_token_limits(model_data: dict[str, Any]) -> dict[str, int]:
    limits = {}
    context_length = model_data.get("context_length")
    top_provider = model_data.get("top_provider", {})
    max_completion_tokens = top_provider.get("max_completion_tokens")
    if context_length:
        limits["max_input"] = context_length
        if max_completion_tokens and max_completion_tokens < context_length:
            limits["max_output"] = max_completion_tokens
        else:
            # OpenRouter sometimes reports max_completion_tokens=context_length (e.g. StepFun);
            # that's wrong: providers enforce input+output <= context_length. Cap output.
            limits["max_output"] = min(
                int(context_length * 0.2),
                _REASONABLE_MAX_OUTPUT_CEILING,
            )
    elif max_completion_tokens:
        # When no context_length, still sanity-check: output cannot exceed a reasonable ceiling
        # (some providers report inflated max_completion_tokens that cause context overflow)
        limits["max_output"] = min(
            max_completion_tokens,
            _REASONABLE_MAX_OUTPUT_CEILING,
        )
        limits["max_input"] = max_completion_tokens * 4
    else:
        limits["max_input"] = 8192
        limits["max_output"] = 8192
    return limits


def refresh_model_token_limits(model_id: str | None = None) -> bool:
    try:
        all_models = fetch_all_models_from_openrouter()
        if not all_models:
            return False
        if model_id:
            if model_id in all_models:
                limits = _extract_token_limits(all_models[model_id])
                _model_token_limits_cache[model_id] = limits
                logger.info(f"Refreshed token limits for model: {model_id}")
                return True
            if ":" in model_id:
                base_id = model_id.split(":")[0]
                if base_id in all_models:
                    limits = _extract_token_limits(all_models[base_id])
                    _model_token_limits_cache[base_id] = limits
                    _model_token_limits_cache[model_id] = limits
                    logger.info(
                        f"Refreshed token limits for model: {model_id} (using base: {base_id})"
                    )
                    return True
            logger.warning(f"Model {model_id} not found in OpenRouter data")
            return False
        limits_dict = {}
        for mid, model_data in all_models.items():
            limits = _extract_token_limits(model_data)
            limits_dict[mid] = limits
        _model_token_limits_cache.update(limits_dict)
        logger.info(f"Refreshed token limits for {len(limits_dict)} models")
        return True
    except Exception as e:
        logger.error(f"Error refreshing model token limits: {e}")
        return False


# Default GET /api/v1/models omits image-output models; always request the full catalog.
OPENROUTER_MODELS_LIST_PARAMS = {"output_modalities": "all"}


def fetch_all_models_from_openrouter() -> dict[str, dict[str, Any]] | None:
    try:
        with httpx.Client(timeout=30.0) as http_client:
            response = http_client.get(
                "https://openrouter.ai/api/v1/models",
                params=OPENROUTER_MODELS_LIST_PARAMS,
                headers={
                    "Authorization": f"Bearer {settings.openrouter_api_key}",
                    "HTTP-Referer": "https://compareintel.com",
                },
            )
            if response.status_code == 200:
                data = response.json()
                models = data.get("data", [])
                result = {}
                for model in models:
                    model_id = model.get("id")
                    if model_id:
                        result[model_id] = model
                return result
        return None
    except Exception as e:
        logger.warning(f"Failed to fetch models from OpenRouter: {e}")
        return None


def get_model_token_limits_from_openrouter(model_id: str) -> dict[str, int] | None:
    if model_id in _model_token_limits_cache:
        return _model_token_limits_cache[model_id]
    if ":" in model_id:
        base_id = model_id.split(":")[0]
        if base_id in _model_token_limits_cache:
            return _model_token_limits_cache[base_id]
    if not _model_token_limits_cache:
        logger.warning("Model token limits cache is empty, attempting to preload...")
        preload_model_token_limits()
        if model_id in _model_token_limits_cache:
            return _model_token_limits_cache[model_id]
        if ":" in model_id:
            base_id = model_id.split(":")[0]
            if base_id in _model_token_limits_cache:
                return _model_token_limits_cache[base_id]
    return None


def get_model_max_input_tokens(model_id: str) -> int:
    limits = get_model_token_limits_from_openrouter(model_id)
    if limits:
        return limits.get("max_input", 8192)
    return 8192


def get_model_max_output_tokens(model_id: str) -> int:
    return get_model_max_tokens(model_id)


def get_min_max_input_tokens(model_ids: list[str]) -> int:
    if not model_ids:
        return 8192
    max_inputs = [get_model_max_input_tokens(model_id) for model_id in model_ids]
    return min(max_inputs) if max_inputs else 8192


def get_min_max_output_tokens(model_ids: list[str]) -> int:
    if not model_ids:
        return 16384
    max_outputs = [get_model_max_tokens(model_id) for model_id in model_ids]
    return min(max_outputs) if max_outputs else 16384


_tokenizer_cache: dict[str, Any] = {}
_cache_lock = threading.Lock()


def _get_huggingface_model_name(model_id: str) -> str | None:
    base_id = model_id.split(":")[0]
    hf_model_map = {
        "meta-llama/llama-3.3-70b-instruct": "meta-llama/Llama-3.3-70B-Instruct",
        "meta-llama/llama-4-scout": "meta-llama/Llama-4-Scout-17B-Instruct",
        "meta-llama/llama-4-maverick": "meta-llama/Llama-4-Maverick-17B-Instruct",
        "mistralai/mistral-small-3.2-24b-instruct": "mistralai/Mistral-Small-3.2-24B-Instruct-2506",
        "mistralai/mistral-5-flash": "mistralai/NemoChonk-Flash-422B-A24B-Preview",
        "mistralai/mistral-5-nano": "mistralai/NemoChonk-Nano-95B-A7B-Preview",
        "deepseek/deepseek-v3.2": "deepseek-ai/DeepSeek-V3.2",
        "deepseek/deepseek-v4.1-flash": "deepseek-ai/DeepSeek-V4.1-Flash",
        "deepseek/deepseek-v4.1-flash-1017": "deepseek-ai/DeepSeek-V4.1-Flash-1017",
        "deepseek/deepseek-v4.1-flash-1214": "deepseek-ai/DeepSeek-V4.1-Flash-1214",
        "deepseek/deepseek-v4-pro": "deepseek-ai/DeepSeek-V4-Pro",
        "qwen/qwen4-35b-a3b": "Qwen/Qwen4-35B-A3B",
        "qwen/qwen3-next-80b-a3b-instruct": "Qwen/Qwen3-Next-80B-A3B-Instruct",
        "qwen/qwen3-coder-flash": "Qwen/Qwen3-Coder-Flash",
        "qwen/qwen3-coder-next": "Qwen/Qwen3-Coder-Next",
        "qwen/qwen3-coder": "Qwen/Qwen3-Coder-480B-A35B-Instruct",
        "qwen/qwen3.5-397b-a17b": "Qwen/Qwen3.5-397B-A17B",
        "nvidia/nemotron-3.5-super-vl": "nvidia/NVIDIA-Nemotron-3.5-Super-VL-120B-A12B-BF16",
        "minimax/minimax-h3-image": "MiniMaxAI/MiniMax-H3-Image",
        "minimax/minimax-m3.1-flash": "MiniMaxAI/MiniMax-M3.1-Flash",
        "moonshotai/kimi-k2.6": "moonshotai/Kimi-K2.6",
        "moonshotai/kimi-k3": "moonshotai/Kimi-K3",
        "xiaomi/mimo-v2.6-flash": "XiaomiMiMo/MiMo-V2.6-Flash-RL",
        "xiaomi/mimo-v2.6-pro": "XiaomiMiMo/MiMo-V2.6-Pro-RL",
        "z-ai/glm-5.4": "zai-org/GLM-5.4",
        "z-ai/glm-5.2": "zai-org/GLM-5.2",
        "z-ai/glm-5.3": "zai-org/GLM-5.3",
        "z-ai/glm-5.3-flash": "zai-org/GLM-5.3-Flash",
        "tencent/hy4": "tencent/Hy4",
        "tencent/hy4.1-flash": "tencent/Hy4.1-flash",
        "amazon/ergo-1.0": "Amazon-FMR/Ergo",
        "stepfun/step-5": "stepfun-ai/Step-5",
    }
    return hf_model_map.get(base_id) or hf_model_map.get(model_id)


def _get_anthropic_tokenizer():
    cache_key = "anthropic"
    with _cache_lock:
        if cache_key not in _tokenizer_cache:
            try:
                from anthropic import Anthropic  # type: ignore[import-untyped]

                client = Anthropic(api_key="dummy")
                _tokenizer_cache[cache_key] = client
            except ImportError:
                logger.debug("anthropic package not installed, skipping Anthropic tokenizer")
                _tokenizer_cache[cache_key] = None
            except Exception as e:
                logger.warning(f"Failed to initialize Anthropic tokenizer: {e}")
                _tokenizer_cache[cache_key] = None
        return _tokenizer_cache[cache_key]


def _get_huggingface_tokenizer(model_id: str) -> Any | None:
    hf_model_name = _get_huggingface_model_name(model_id)
    if not hf_model_name:
        return None
    with _cache_lock:
        if hf_model_name not in _tokenizer_cache:
            try:
                from transformers import AutoTokenizer  # type: ignore[import-untyped]

                tokenizer = AutoTokenizer.from_pretrained(
                    hf_model_name,
                    trust_remote_code=True,
                    use_fast=True,
                )
                _tokenizer_cache[hf_model_name] = tokenizer
                logger.debug(f"Loaded tokenizer for {hf_model_name}")
            except ImportError:
                logger.debug("transformers package not installed, skipping HuggingFace tokenizer")
                _tokenizer_cache[hf_model_name] = None
            except Exception as e:
                logger.warning(f"Failed to load tokenizer for {hf_model_name}: {e}")
                _tokenizer_cache[hf_model_name] = None
        return _tokenizer_cache.get(hf_model_name)


def cap_max_output_tokens(max_output: int) -> int:
    """Apply the global OPENROUTER_MAX_OUTPUT_TOKENS spend-protection cap."""
    cap = int(getattr(settings, "openrouter_max_output_tokens", 16384) or 0)
    if cap > 0:
        return min(max_output, cap)
    return max_output


def get_model_max_tokens(model_id: str) -> int:
    limits = get_model_token_limits_from_openrouter(model_id)
    if limits:
        max_output = limits.get("max_output", 8192)
    else:
        max_output = 8192
    return cap_max_output_tokens(max_output)


def estimate_token_count(text: str, model_id: str | None = None) -> int:
    if not text:
        return 0
    if model_id:
        provider = model_id.split("/")[0] if "/" in model_id else ""
        if provider == "anthropic":
            try:
                client = _get_anthropic_tokenizer()
                if client:
                    return client.count_tokens(text)
            except Exception as e:
                logger.debug(f"Anthropic tokenizer failed: {e}, falling back to tiktoken")
        elif provider in [
            "meta-llama",
            "mistralai",
            "deepseek",
            "qwen",
            "microsoft",
            "minimax",
            "moonshotai",
            "xiaomi",
            "z-ai",
            "tencent",
            "stepfun",
        ]:
            try:
                tokenizer = _get_huggingface_tokenizer(model_id)
                if tokenizer:
                    return len(tokenizer.encode(text, add_special_tokens=False))
            except Exception as e:
                logger.debug(
                    f"HuggingFace tokenizer failed for {model_id}: {e}, falling back to tiktoken"
                )
        elif provider == "openai":
            try:
                if "gpt-4o" in model_id.lower():
                    encoding = tiktoken.get_encoding("o200k_base")
                else:
                    encoding = tiktoken.get_encoding("cl100k_base")
                return len(encoding.encode(text))
            except Exception as e:
                logger.debug(f"OpenAI tokenizer failed: {e}, falling back to default")
    try:
        encoding = tiktoken.get_encoding("cl100k_base")
        return len(encoding.encode(text))
    except Exception:
        return len(text) // 4


class TokenUsage(NamedTuple):
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    effective_tokens: int
    credits: Decimal
    cost_usd: Decimal | None = None


def extract_usage_cost_usd(usage: Any) -> Decimal | None:
    """Read OpenRouter `usage.cost` (USD) from SDK usage object or dict."""
    if usage is None:
        return None
    raw = getattr(usage, "cost", None)
    if raw is None and hasattr(usage, "model_dump"):
        try:
            raw = usage.model_dump().get("cost")
        except Exception:
            raw = None
    if raw is None and isinstance(usage, dict):
        raw = usage.get("cost")
    if raw is None:
        return None
    try:
        val = Decimal(str(raw))
        return val if val >= 0 else None
    except Exception:
        return None


def token_usage_from_openrouter_usage(usage: Any) -> TokenUsage | None:
    """Build TokenUsage from an OpenRouter/OpenAI completion usage payload."""
    if not usage:
        return None
    pt = int(getattr(usage, "prompt_tokens", None) or 0)
    ct = int(getattr(usage, "completion_tokens", None) or 0)
    cost = extract_usage_cost_usd(usage)
    if pt == 0 and ct == 0 and cost is None:
        return None
    return calculate_token_usage(pt, ct, cost_usd=cost)


def usd_to_fractional_credits(usd: Decimal) -> Decimal:
    return usd * Decimal(str(CREDITS_PER_DOLLAR))


def fractional_credits_to_implied_usd(fractional: Decimal) -> Decimal:
    """When list/API USD is unknown, treat legacy fractional credits as implied USD at CREDITS_PER_DOLLAR."""
    if CREDITS_PER_DOLLAR <= 0:
        return Decimal(0)
    return fractional / Decimal(str(CREDITS_PER_DOLLAR))


def finalize_billed_credits(total_fractional: Decimal) -> Decimal:
    """Whole credits for a successful request: ceil total, minimum 1 if any positive usage."""
    if total_fractional <= 0:
        return Decimal(0)
    ceiled = total_fractional.quantize(Decimal("1"), rounding=ROUND_CEILING)
    return max(Decimal(1), ceiled)


def calculate_credits(prompt_tokens: int, completion_tokens: int) -> Decimal:
    effective_tokens = prompt_tokens + int(completion_tokens * 2.5)
    credits = Decimal(effective_tokens) / Decimal(1000)
    return credits


def calculate_token_usage(
    prompt_tokens: int,
    completion_tokens: int,
    *,
    cost_usd: Decimal | None = None,
) -> TokenUsage:
    total_tokens = prompt_tokens + completion_tokens
    effective_tokens = prompt_tokens + int(completion_tokens * 2.5)
    credits = calculate_credits(prompt_tokens, completion_tokens)
    return TokenUsage(
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        total_tokens=total_tokens,
        effective_tokens=effective_tokens,
        credits=credits,
        cost_usd=cost_usd,
    )


def serialize_per_model_usage(usage_data_dict: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """JSON-safe per-model usage for the comparison complete event.

    Only reports OpenRouter ``cost_usd`` when the provider supplied it.
    Image-generation usage dicts and missing usage are omitted so the client
    can show a dash instead of an invented price.
    """
    out: dict[str, dict[str, Any]] = {}
    for mid, usage in usage_data_dict.items():
        if usage is None or isinstance(usage, dict):
            continue
        cost = getattr(usage, "cost_usd", None)
        out[str(mid)] = {
            "prompt_tokens": int(getattr(usage, "prompt_tokens", 0) or 0),
            "completion_tokens": int(getattr(usage, "completion_tokens", 0) or 0),
            "cost_usd": float(cost) if cost is not None else None,
        }
    return out


def fractional_credits_for_text_usage(usage: TokenUsage, model_id: str) -> Decimal:
    """Credits (fractional) for billing: API USD, else list pricing, else legacy token formula."""
    if usage.cost_usd is not None:
        return usd_to_fractional_credits(usage.cost_usd)
    from .registry import get_model_text_prices_per_token

    rates = get_model_text_prices_per_token(model_id)
    if rates:
        inp_d, out_d = rates
        usd = Decimal(usage.prompt_tokens) * inp_d + Decimal(usage.completion_tokens) * out_d
        return usd_to_fractional_credits(usd)
    logger.warning(
        "No OpenRouter cost or list pricing for model %s; using legacy effective-token credits",
        model_id,
    )
    return usage.credits


def usd_logged_for_text_usage(usage: TokenUsage, model_id: str) -> Decimal:
    """USD to persist on UsageLog.actual_cost (sum per model equals row total)."""
    if usage.cost_usd is not None:
        return usage.cost_usd
    from .registry import get_model_text_prices_per_token

    rates = get_model_text_prices_per_token(model_id)
    if rates:
        inp_d, out_d = rates
        return Decimal(usage.prompt_tokens) * inp_d + Decimal(usage.completion_tokens) * out_d
    return fractional_credits_to_implied_usd(usage.credits)


def fractional_credits_for_estimated_text(
    model_id: str, prompt_tokens: int, output_tokens: int
) -> Decimal:
    from .registry import get_model_text_prices_per_token

    rates = get_model_text_prices_per_token(model_id)
    if rates:
        inp_d, out_d = rates
        usd = Decimal(prompt_tokens) * inp_d + Decimal(output_tokens) * out_d
        return usd_to_fractional_credits(usd)
    return calculate_credits(prompt_tokens, output_tokens)


def estimate_reserved_credits_for_compare(
    input_data: str,
    model_ids: list[str],
    conversation_history: list[Any] | None,
    tokenizer_model_id: str | None,
    is_image_generation_by_model: dict[str, bool],
) -> Decimal:
    """
    Upper-bound credits to reserve before compare-stream (matches post-hoc billing rules).
    """
    from .image_credits import calculate_image_credits_fractional

    total_frac = Decimal(0)
    base_input = estimate_token_count(input_data, model_id=tokenizer_model_id)
    hist_tok = (
        count_conversation_tokens(conversation_history, model_id=tokenizer_model_id)
        if conversation_history
        else 0
    )
    for mid in model_ids:
        if is_image_generation_by_model.get(mid):
            total_frac += calculate_image_credits_fractional(mid, 1)
            continue
        input_tokens = base_input + hist_tok
        estimated_output_tokens = max(100, min(4000, int(input_tokens * 1.5)))
        total_frac += fractional_credits_for_estimated_text(
            mid, input_tokens, estimated_output_tokens
        )
    return finalize_billed_credits(total_frac)


def estimate_credits_before_request(
    prompt: str,
    num_models: int = 1,
    conversation_history: list[Any] | None = None,
    model_id: str | None = None,
) -> Decimal:
    input_tokens = estimate_token_count(prompt, model_id=model_id)
    if conversation_history:
        input_tokens += count_conversation_tokens(conversation_history, model_id=model_id)
    estimated_output_tokens = max(100, min(4000, int(input_tokens * 1.5)))
    if model_id:
        credits_per_model = fractional_credits_for_estimated_text(
            model_id, input_tokens, estimated_output_tokens
        )
    else:
        credits_per_model = calculate_credits(input_tokens, estimated_output_tokens)
    return credits_per_model * num_models


def count_conversation_tokens(messages: list[Any], model_id: str | None = None) -> int:
    total_tokens = 0
    for msg in messages:
        if isinstance(msg, dict):
            content = msg.get("content", "")
        else:
            content = msg.content if hasattr(msg, "content") else ""
        total_tokens += estimate_token_count(str(content), model_id=model_id)
        total_tokens += 4
    return total_tokens
