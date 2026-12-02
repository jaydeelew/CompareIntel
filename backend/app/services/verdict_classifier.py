"""Async small-model category pass for Verdict v2.

Runs only when ``VERDICT_V2_ENABLED`` is on and the heuristic confidence is
below 0.75. The HTTP call happens after the comparison stream finishes. It
never blocks the response. A miss, a timeout, or an invalid label keeps the
heuristic result.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import re
import threading
import time
from collections import OrderedDict
from datetime import UTC, datetime
from typing import Any

import httpx

from ..config.settings import settings
from ..config.verdict_categories import CLASSIFIER_CATEGORY_IDS
from .verdict_category import (
    MODEL_CONFIDENCE_THRESHOLD,
    CategoryGuess,
    classify_heuristic,
)

logger = logging.getLogger(__name__)

CLASSIFIER_VERSION = "phase3-v1"
PROMPT_CHAR_LIMIT = 1500
MODEL_MIN_CONFIDENCE = 0.6
CALLS_PER_MINUTE = 20
CACHE_TTL_SECONDS = 30 * 24 * 60 * 60
SPEND_TTL_SECONDS = 40 * 24 * 60 * 60
LRU_MAX = 256
OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
_MICRO = 1_000_000
# Used only when OpenRouter omits usage.cost, so the monthly cap still moves.
_FALLBACK_INPUT_USD_PER_TOKEN = 0.10 / _MICRO
_FALLBACK_OUTPUT_USD_PER_TOKEN = 0.30 / _MICRO

_lock = threading.Lock()
_lru: OrderedDict[str, str] = OrderedDict()
_memory_spend: dict[str, int] = {}
_memory_calls: list[float] = []

_CATEGORY_LIST = ", ".join(
    category_id for category_id in CLASSIFIER_CATEGORY_IDS if category_id != "general"
)
_SYSTEM = "You label one prompt with one category. Reply with JSON only."


def reset_classifier_state_for_tests() -> None:
    """Drop the in-process cache, spend counter, and rate window."""
    with _lock:
        _lru.clear()
        _memory_spend.clear()
        _memory_calls.clear()


def set_classifier_spend_for_tests(usd: float) -> None:
    """Set this month's in-process classifier spend. Tests use this for the cap."""
    with _lock:
        _memory_spend[_month_stamp()] = int(round(max(0.0, usd) * _MICRO))


def normalize_prompt(prompt: str) -> str:
    """Lowercase and collapse whitespace. The cache key is a hash of this."""
    text = prompt.replace("\r\n", "\n").replace("\r", "\n").strip().lower()
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text


def prompt_cache_key(prompt: str) -> str:
    digest = hashlib.sha256(normalize_prompt(prompt).encode()).hexdigest()
    return f"prompt:{digest}"


def build_classifier_user_message(prompt: str) -> str:
    """Delimited, truncated prompt. No ids, history, or attachments."""
    body = normalize_prompt(prompt)[:PROMPT_CHAR_LIMIT]
    body = body.replace("<<<PROMPT>>>", "").replace("<<<END>>>", "")
    allowed = _CATEGORY_LIST + ", general"
    return (
        "Classify the prompt between the markers. "
        'Reply with JSON only: {"category":"<id>","confidence":0.0}\n'
        f"Allowed categories: {allowed}\n"
        "Never use cost-effective or fast.\n"
        "<<<PROMPT>>>\n"
        f"{body}\n"
        "<<<END>>>"
    )


def classifier_request_body(prompt: str) -> dict[str, Any]:
    """OpenRouter chat body. Provider routing refuses training use of the text."""
    return {
        "model": settings.verdict_classifier_model,
        "messages": [
            {"role": "system", "content": _SYSTEM},
            {"role": "user", "content": build_classifier_user_message(prompt)},
        ],
        "temperature": 0,
        "max_tokens": 80,
        "response_format": {"type": "json_object"},
        "provider": {"data_collection": "deny", "allow_fallbacks": False},
    }


def parse_model_content(content: str) -> tuple[str, float] | None:
    """Return a valid ``(category, confidence)`` or None when the payload is unusable."""
    text = content.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text, flags=re.IGNORECASE).strip()
    start = text.find("{")
    end = text.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        data = json.loads(text[start : end + 1])
    except json.JSONDecodeError:
        return None
    if not isinstance(data, dict):
        return None
    category = data.get("category")
    confidence = data.get("confidence")
    if not isinstance(category, str) or category not in CLASSIFIER_CATEGORY_IDS:
        return None
    if isinstance(confidence, bool) or not isinstance(confidence, (int, float)):
        return None
    value = float(confidence)
    if value < 0.0 or value > 1.0:
        return None
    return category, value


def interpret_model_result(
    content: str,
    heuristic: CategoryGuess,
    *,
    web_search_available: bool,
) -> CategoryGuess | None:
    """Map model JSON onto a guess.

    None means the output was invalid and the heuristic stands. Confidence
    under 0.6 becomes ``general``. ``web-research`` is kept only when search
    can run; otherwise the heuristic (already applied that rule) stands.
    """
    parsed = parse_model_content(content)
    if parsed is None:
        return None
    category, confidence = parsed
    if confidence < MODEL_MIN_CONFIDENCE:
        return CategoryGuess("general", round(confidence, 2), "model")
    if category == "web-research" and not web_search_available:
        return None
    return CategoryGuess(category, round(confidence, 2), "model")


def _month_stamp() -> str:
    return datetime.now(UTC).strftime("%Y-%m")


def _spend_redis_key() -> str:
    return f"verdict:classifier:spend:{_month_stamp()}"


def _redis():
    if not settings.redis_enabled:
        return None
    from ..redis_client import get_redis_client

    client = get_redis_client()
    if client is None or not client.is_available:
        return None
    try:
        return client.get_sync_client()
    except Exception as exc:
        logger.warning("Verdict classifier Redis client unavailable: %s", exc)
        return None


def _cache_get(key: str) -> str | None:
    conn = _redis()
    if conn is not None:
        try:
            raw = conn.get(f"verdict:classify:{key}")
            if isinstance(raw, str) and raw:
                return raw
        except Exception as exc:
            logger.warning("Verdict classifier cache read failed: %s", exc)
    with _lock:
        raw_local = _lru.get(key)
        if raw_local is None:
            return None
        _lru.move_to_end(key)
        return raw_local


def _cache_set(key: str, raw: str) -> None:
    with _lock:
        _lru[key] = raw
        _lru.move_to_end(key)
        while len(_lru) > LRU_MAX:
            _lru.popitem(last=False)
    conn = _redis()
    if conn is None:
        return
    try:
        conn.setex(f"verdict:classify:{key}", CACHE_TTL_SECONDS, raw)
    except Exception as exc:
        logger.warning("Verdict classifier cache write failed: %s", exc)


def _encode_guess(guess: CategoryGuess, *, billed_fallback: bool) -> str:
    return json.dumps(
        {
            "category": guess.category,
            "confidence": guess.confidence,
            "source": guess.source,
            "version": CLASSIFIER_VERSION,
            "billed_fallback": billed_fallback,
        },
        separators=(",", ":"),
    )


def _decode_guess(raw: str) -> CategoryGuess | None:
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return None
    if not isinstance(data, dict) or data.get("version") != CLASSIFIER_VERSION:
        return None
    category = data.get("category")
    confidence = data.get("confidence")
    source = data.get("source")
    if not isinstance(category, str) or category not in CLASSIFIER_CATEGORY_IDS:
        return None
    if source not in {"heuristic", "model", "user"}:
        return None
    if isinstance(confidence, bool) or not isinstance(confidence, (int, float)):
        return None
    return CategoryGuess(category, float(confidence), source)


def cached_model_category(comparison_id: str) -> CategoryGuess | None:
    """Model result for one anonymous comparison, if the background pass finished."""
    raw = _cache_get(f"cmp:{comparison_id}")
    guess = _decode_guess(raw) if raw else None
    if guess is None or guess.source != "model":
        return None
    return guess


def classifier_spend_usd() -> float:
    conn = _redis()
    if conn is not None:
        try:
            raw = conn.get(_spend_redis_key())
            return int(raw or 0) / _MICRO
        except Exception as exc:
            logger.warning("Verdict classifier spend read failed: %s", exc)
    with _lock:
        return _memory_spend.get(_month_stamp(), 0) / _MICRO


def add_classifier_spend(usd: float) -> float:
    """Add USD to this month's classifier counter. Returns the new total."""
    if usd <= 0:
        return classifier_spend_usd()
    micro = int(round(usd * _MICRO))
    if micro <= 0:
        return classifier_spend_usd()
    conn = _redis()
    if conn is not None:
        try:
            new_val = int(conn.incrby(_spend_redis_key(), micro))
            conn.expire(_spend_redis_key(), SPEND_TTL_SECONDS)
            return new_val / _MICRO
        except Exception as exc:
            logger.warning("Verdict classifier spend write failed: %s", exc)
    with _lock:
        key = _month_stamp()
        new_val = _memory_spend.get(key, 0) + micro
        _memory_spend[key] = new_val
        return new_val / _MICRO


def classifier_cap_reached() -> bool:
    """True when this month's classifier spend is at the cap. Zero cap means off."""
    cap = float(settings.verdict_classifier_monthly_usd_cap)
    if cap <= 0:
        return True
    return classifier_spend_usd() >= cap


def global_spend_blocks_classifier() -> bool:
    """True when an existing OpenRouter spend cap is already reached.

    The classifier uses the same counters as other OpenRouter calls. When no
    cap is configured this returns False. When the counters cannot be read and
    fail-closed is on, the model call is skipped.
    """
    from ..spend_cap import current_spend_usd, spend_caps_enabled

    if not spend_caps_enabled():
        return False
    daily, monthly, storage = current_spend_usd()
    if storage == "unavailable" and settings.openrouter_spend_fail_closed:
        return True
    pairs = (
        (daily, settings.openrouter_daily_spend_cap_usd),
        (daily, settings.openrouter_paid_daily_spend_cap_usd),
        (monthly, settings.openrouter_monthly_spend_cap_usd),
        (monthly, settings.openrouter_paid_monthly_spend_cap_usd),
    )
    return any(cap > 0 and spent >= cap for spent, cap in pairs)


def _allow_call() -> bool:
    """Dedicated per-minute cap. A rejection does not record a hit past the cap."""
    conn = _redis()
    if conn is not None:
        try:
            bucket = int(time.time() // 60)
            key = f"verdict:classify:rate:{bucket}"
            count = int(conn.incr(key))
            if count == 1:
                conn.expire(key, 120)
            if count > CALLS_PER_MINUTE:
                return False
            return True
        except Exception as exc:
            logger.warning("Verdict classifier rate limit fell back to memory: %s", exc)
    now = time.time()
    with _lock:
        cutoff = now - 60.0
        _memory_calls[:] = [stamp for stamp in _memory_calls if stamp >= cutoff]
        if len(_memory_calls) >= CALLS_PER_MINUTE:
            return False
        _memory_calls.append(now)
        return True


def _cost_from_payload(payload: dict[str, Any]) -> float:
    usage = payload.get("usage")
    if not isinstance(usage, dict):
        return 0.0
    cost = usage.get("cost")
    if isinstance(cost, (int, float)) and not isinstance(cost, bool) and cost > 0:
        return float(cost)
    try:
        prompt_tokens = int(usage.get("prompt_tokens") or 0)
        completion_tokens = int(usage.get("completion_tokens") or 0)
    except (TypeError, ValueError):
        return 0.0
    estimate = (
        prompt_tokens * _FALLBACK_INPUT_USD_PER_TOKEN
        + completion_tokens * _FALLBACK_OUTPUT_USD_PER_TOKEN
    )
    return estimate if estimate > 0 else 0.0


def _message_content(payload: dict[str, Any]) -> str:
    choices = payload.get("choices")
    if not isinstance(choices, list) or not choices:
        return ""
    first = choices[0]
    if not isinstance(first, dict):
        return ""
    message = first.get("message")
    if not isinstance(message, dict):
        return ""
    content = message.get("content")
    return content if isinstance(content, str) else ""


def _post_classifier(body: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    """One OpenRouter call. No retries. Timeout is about 3 seconds."""
    headers = {
        "Authorization": f"Bearer {settings.openrouter_api_key}",
        "Content-Type": "application/json",
        "HTTP-Referer": settings.frontend_url,
        "X-Title": "CompareIntel",
    }
    timeout = httpx.Timeout(3.0)
    with httpx.Client(timeout=timeout) as client:
        response = client.post(OPENROUTER_URL, json=body, headers=headers)
    try:
        payload = response.json()
    except Exception:
        payload = {}
    if not isinstance(payload, dict):
        payload = {}
    return response.status_code, payload


def _record_cost(usd: float) -> None:
    if usd <= 0:
        return
    try:
        from ..spend_cap import record_openrouter_spend

        record_openrouter_spend(usd)
    except Exception as exc:
        logger.warning("Failed to record classifier spend on the global cap: %s", exc)
    add_classifier_spend(usd)


def maybe_classify_with_model(
    prompt: str,
    heuristic: CategoryGuess,
    *,
    web_search_available: bool,
) -> CategoryGuess:
    """Return the model label, or the heuristic when the model pass does not run.

    Cache hits do not bill again. The cap, the global spend cap, and the
    dedicated rate limit all skip the call and keep the heuristic.
    """
    if not settings.verdict_v2_enabled:
        return heuristic
    if heuristic.confidence >= MODEL_CONFIDENCE_THRESHOLD:
        return heuristic
    if not prompt or not prompt.strip():
        return heuristic

    cache_key = prompt_cache_key(prompt)
    cached_raw = _cache_get(cache_key)
    cached = _decode_guess(cached_raw) if cached_raw else None
    if cached is not None:
        blocked_web = (
            cached.source == "model"
            and cached.category == "web-research"
            and not web_search_available
        )
        if blocked_web:
            return heuristic
        return cached

    if classifier_cap_reached() or global_spend_blocks_classifier() or not _allow_call():
        return heuristic

    body = classifier_request_body(prompt)
    try:
        status, payload = _post_classifier(body)
    except (httpx.TimeoutException, httpx.TransportError, OSError) as exc:
        logger.warning("Verdict classifier call failed: %s", exc)
        return heuristic

    cost = _cost_from_payload(payload)
    if status == 200:
        _record_cost(cost)
    else:
        logger.warning("Verdict classifier HTTP %s", status)
        return heuristic

    interpreted = interpret_model_result(
        _message_content(payload),
        heuristic,
        web_search_available=web_search_available,
    )
    if interpreted is None:
        _cache_set(cache_key, _encode_guess(heuristic, billed_fallback=True))
        return heuristic
    _cache_set(cache_key, _encode_guess(interpreted, billed_fallback=False))
    return interpreted


def classify_prompt(
    prompt: str,
    *,
    web_search_available: bool = False,
    has_image_attachment: bool = False,
    image_generation_mode: bool = False,
    allow_model: bool = True,
) -> CategoryGuess:
    """Heuristic first. The model runs only when it is allowed and confidence is low."""
    guess = classify_heuristic(
        prompt,
        web_search_available=web_search_available,
        has_image_attachment=has_image_attachment,
        image_generation_mode=image_generation_mode,
    )
    if not allow_model:
        return guess
    return maybe_classify_with_model(
        prompt,
        guess,
        web_search_available=web_search_available,
    )


def _save_heuristic_if_empty(conversation_id: int, guess: CategoryGuess) -> bool:
    """Store the first label. False when the row is missing or already labeled."""
    from ..database import SessionLocal
    from ..models import Conversation

    if guess.category not in CLASSIFIER_CATEGORY_IDS:
        return False
    db = SessionLocal()
    try:
        conversation = db.get(Conversation, conversation_id)
        if conversation is None or conversation.category:
            return False
        conversation.category = guess.category
        conversation.category_source = "heuristic"
        conversation.category_confidence = guess.confidence
        conversation.classifier_version = CLASSIFIER_VERSION
        db.commit()
        return True
    except Exception:
        db.rollback()
        logger.warning("Failed to store heuristic verdict category", exc_info=True)
        return False
    finally:
        db.close()


def _apply_model_category(
    guess: CategoryGuess,
    *,
    conversation_id: int | None,
    comparison_id: str | None,
) -> None:
    """Write a model label unless the user already re-tagged the conversation."""
    from ..database import SessionLocal
    from ..models import ComparisonVerdict, Conversation

    if guess.source != "model":
        return
    db = SessionLocal()
    try:
        conversation = None
        if conversation_id is not None:
            conversation = db.get(Conversation, conversation_id)
            if conversation is not None and conversation.category_source == "user":
                return
        if conversation is not None:
            conversation.category = guess.category
            conversation.category_source = "model"
            conversation.category_confidence = guess.confidence
            conversation.classifier_version = CLASSIFIER_VERSION
        if conversation_id is not None:
            rows = (
                db.query(ComparisonVerdict)
                .filter(ComparisonVerdict.conversation_id == conversation_id)
                .all()
            )
        elif comparison_id:
            rows = (
                db.query(ComparisonVerdict)
                .filter(ComparisonVerdict.comparison_id == comparison_id)
                .all()
            )
        else:
            rows = []
        for row in rows:
            if row.category_source == "user":
                continue
            row.category = guess.category
            row.category_source = "model"
            row.category_confidence = guess.confidence
        db.commit()
        if comparison_id:
            _cache_set(f"cmp:{comparison_id}", _encode_guess(guess, billed_fallback=False))
    except Exception:
        db.rollback()
        logger.warning("Failed to store model verdict category", exc_info=True)
    finally:
        db.close()


def run_classifier_job(
    *,
    prompt: str,
    conversation_id: int | None,
    comparison_id: str | None,
    web_search_available: bool,
    has_image_attachment: bool,
    image_generation_mode: bool,
) -> None:
    """Background entry. Failures stay on the heuristic label."""
    if not settings.verdict_v2_enabled:
        return
    try:
        guess = classify_prompt(
            prompt,
            web_search_available=web_search_available,
            has_image_attachment=has_image_attachment,
            image_generation_mode=image_generation_mode,
        )
    except Exception:
        logger.warning("Verdict classifier job failed", exc_info=True)
        return
    if guess.source != "model":
        return
    _apply_model_category(
        guess,
        conversation_id=conversation_id,
        comparison_id=comparison_id,
    )


def load_conversation_category(conversation_id: int | None) -> tuple[str, str, float] | None:
    """Stored label for the token, or None when this conversation has none yet."""
    if conversation_id is None:
        return None
    from ..database import SessionLocal
    from ..models import Conversation

    db = SessionLocal()
    try:
        conversation = db.get(Conversation, conversation_id)
        if conversation is None or not conversation.category:
            return None
        if conversation.category not in CLASSIFIER_CATEGORY_IDS:
            return None
        source = conversation.category_source
        if source not in {"heuristic", "model", "user"}:
            source = "heuristic"
        try:
            confidence = float(conversation.category_confidence or 0.0)
        except (TypeError, ValueError):
            confidence = 0.0
        return conversation.category, source, confidence
    except Exception:
        logger.warning("Failed to read stored verdict category", exc_info=True)
        return None
    finally:
        db.close()


def begin_after_stream(
    *,
    prompt: str,
    conversation_id: int | None,
    comparison_id: str | None,
    web_search_available: bool = False,
    has_image_attachment: bool = False,
    image_generation_mode: bool = False,
) -> None:
    """Save the heuristic once, then schedule the model when confidence is low.

    A conversation that already has a category is left alone. The model task
    is not awaited.
    """
    if not settings.verdict_v2_enabled:
        return
    guess = classify_heuristic(
        prompt,
        web_search_available=web_search_available,
        has_image_attachment=has_image_attachment,
        image_generation_mode=image_generation_mode,
    )
    if conversation_id is not None and not _save_heuristic_if_empty(conversation_id, guess):
        return
    if guess.confidence >= MODEL_CONFIDENCE_THRESHOLD or not (prompt or "").strip():
        return
    _schedule_job(
        prompt=prompt,
        conversation_id=conversation_id,
        comparison_id=comparison_id,
        web_search_available=web_search_available,
        has_image_attachment=has_image_attachment,
        image_generation_mode=image_generation_mode,
    )


def _schedule_job(**kwargs: Any) -> None:
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return

    async def _run() -> None:
        await asyncio.to_thread(run_classifier_job, **kwargs)

    loop.create_task(_run())
