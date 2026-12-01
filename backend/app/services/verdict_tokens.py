"""Signed comparison tokens for anonymous Best Response votes.

The token proves a finished comparison and lists the successful model ids.
It does not contain the prompt. Registered votes are checked against stored
messages instead, so history restore still works after the token expires.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import time
import uuid
from typing import Any

from ..config.settings import settings
from .verdict_category import classify_heuristic

logger = logging.getLogger(__name__)

TOKEN_TTL_SECONDS = 24 * 60 * 60
_TOKEN_VERSION = 1
_MAX_DB_INT = 2_147_483_647
_MAX_TURN_INDEX = 10_000


class VerdictTokenError(Exception):
    """A verdict token failed validation. ``detail`` is safe to return."""

    def __init__(self, detail: str) -> None:
        super().__init__(detail)
        self.detail = detail


def comparison_id_for(conversation_id: int, turn_index: int) -> str:
    """Stable id for a registered user's turn. The frontend derives the same value."""
    digest = hashlib.sha256(
        f"compareintel-verdict:{conversation_id}:{turn_index}".encode()
    ).hexdigest()
    return str(uuid.UUID(digest[:32]))


def anon_key_for(anon_token: str) -> str:
    """Store the hash of the client token, not the token itself."""
    return hashlib.sha256(anon_token.encode()).hexdigest()


def _b64encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def _b64decode(data: str) -> bytes:
    pad = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + pad)


def _verdict_token_key() -> bytes:
    """HMAC key derived from the app secret so the two secrets are not the same."""
    return hmac.new(settings.secret_key.encode(), b"verdict-token-v1", hashlib.sha256).digest()


def warn_if_verdict_enabled_in_production() -> None:
    """Log when the dev-only vote API is switched on in production. Do not crash."""
    if settings.environment == "production" and settings.verdict_v2_enabled:
        logger.error(
            "VERDICT_V2_ENABLED is set while ENVIRONMENT is production. "
            "Best Response vote storage is dev-only until launch."
        )


def _sign(body: str) -> str:
    return hmac.new(_verdict_token_key(), body.encode(), hashlib.sha256).hexdigest()


def mint_verdict_token(
    *,
    comparison_id: str,
    conversation_id: int | None,
    turn_index: int,
    models: list[str],
    category: str | None,
    category_source: str | None = None,
    category_confidence: float | None = None,
    ttl_seconds: int = TOKEN_TTL_SECONDS,
) -> str:
    if category_source is None and category is not None:
        category_source = "heuristic"
    confidence: float | None
    if category_confidence is None or isinstance(category_confidence, bool):
        confidence = None
    else:
        confidence = round(float(category_confidence), 4)
    payload = {
        "v": _TOKEN_VERSION,
        "comparison_id": comparison_id,
        "conversation_id": conversation_id,
        "turn_index": turn_index,
        "models": models,
        "category": category,
        "category_source": category_source,
        "category_confidence": confidence,
        "exp": int(time.time()) + ttl_seconds,
    }
    body = _b64encode(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode())
    return f"{body}.{_sign(body)}"


def decode_verdict_token(token: str) -> dict[str, Any]:
    """Return the payload or raise VerdictTokenError."""
    if not token or token.count(".") != 1:
        raise VerdictTokenError("Invalid verdict token")
    body, signature = token.split(".", 1)
    expected = _sign(body)
    if not hmac.compare_digest(expected, signature):
        raise VerdictTokenError("Invalid verdict token")
    try:
        payload = json.loads(_b64decode(body))
    except (ValueError, json.JSONDecodeError) as exc:
        raise VerdictTokenError("Invalid verdict token") from exc
    if not isinstance(payload, dict) or payload.get("v") != _TOKEN_VERSION:
        raise VerdictTokenError("Invalid verdict token")
    exp = payload.get("exp")
    if not isinstance(exp, int):
        raise VerdictTokenError("Invalid verdict token")
    if exp < int(time.time()):
        raise VerdictTokenError("Verdict token expired")
    comparison_id = payload.get("comparison_id")
    if not isinstance(comparison_id, str):
        raise VerdictTokenError("Invalid verdict token")
    models = payload.get("models")
    if not isinstance(models, list) or not all(isinstance(item, str) for item in models):
        raise VerdictTokenError("Invalid verdict token")
    turn_index = payload.get("turn_index")
    if not isinstance(turn_index, int) or turn_index < 0 or turn_index > _MAX_TURN_INDEX:
        raise VerdictTokenError("Invalid verdict token")
    conversation_id = payload.get("conversation_id")
    if conversation_id is not None and (
        not isinstance(conversation_id, int) or conversation_id < 1 or conversation_id > _MAX_DB_INT
    ):
        raise VerdictTokenError("Invalid verdict token")
    category = payload.get("category")
    if category is not None and not isinstance(category, str):
        raise VerdictTokenError("Invalid verdict token")
    source = payload.get("category_source")
    if source is not None and source not in {"heuristic", "model", "user"}:
        payload["category_source"] = None
    confidence = payload.get("category_confidence")
    if isinstance(confidence, bool) or (
        confidence is not None and not isinstance(confidence, (int, float))
    ):
        raise VerdictTokenError("Invalid verdict token")
    if isinstance(confidence, (int, float)) and not 0 <= float(confidence) <= 1:
        payload["category_confidence"] = None
    return payload


def successful_model_ids(results: dict[str, Any], images: dict[str, Any] | None) -> list[str]:
    """Model ids that produced text or images and are not error placeholders."""
    images = images or {}
    found: list[str] = []
    for model_id, content in results.items():
        text = content if isinstance(content, str) else ""
        has_images = bool(images.get(model_id))
        if text.startswith("Error:") and not has_images:
            continue
        if text.strip() or has_images:
            found.append(str(model_id))
    return sorted(set(found))


def attach_verdict_metadata(
    metadata: dict[str, Any],
    *,
    results: dict[str, Any],
    images: dict[str, Any] | None,
    conversation_id: int | None,
    turn_index: int,
    prompt: str,
    web_search_available: bool = False,
    has_image_attachment: bool = False,
    image_generation_mode: bool = False,
) -> None:
    """Add comparison_id and verdict_token when the flag is on and 2+ models succeeded.

    No-op when the flag is off, so the complete event stays unchanged in production.
    A stored conversation category wins over a fresh heuristic. Anonymous tokens
    carry the heuristic (or a later model label, once that pass has finished and
    the vote copies the cache).
    """
    if not settings.verdict_v2_enabled:
        return
    models = successful_model_ids(results, images)
    if len(models) < 2:
        return
    category, source, confidence = _category_for_token(
        prompt,
        conversation_id=conversation_id,
        web_search_available=web_search_available,
        has_image_attachment=has_image_attachment,
        image_generation_mode=image_generation_mode,
    )
    if conversation_id is not None:
        comparison_id = comparison_id_for(conversation_id, turn_index)
    else:
        comparison_id = str(uuid.uuid4())
    metadata["comparison_id"] = comparison_id
    metadata["verdict_category"] = category
    metadata["verdict_category_source"] = source
    metadata["verdict_category_confidence"] = confidence
    metadata["verdict_token"] = mint_verdict_token(
        comparison_id=comparison_id,
        conversation_id=conversation_id,
        turn_index=turn_index,
        models=models,
        category=category,
        category_source=source,
        category_confidence=confidence,
    )


def _category_for_token(
    prompt: str,
    *,
    conversation_id: int | None,
    web_search_available: bool,
    has_image_attachment: bool,
    image_generation_mode: bool,
) -> tuple[str | None, str | None, float | None]:
    """Stored label when this conversation was already classified, else the heuristic."""
    try:
        from .verdict_classifier import load_conversation_category

        stored = load_conversation_category(conversation_id)
    except Exception:
        logger.warning("Skipping stored verdict category", exc_info=True)
        stored = None
    if stored is not None:
        return stored
    if not prompt or not prompt.strip():
        return None, None, None
    guess = classify_heuristic(
        prompt,
        web_search_available=web_search_available,
        has_image_attachment=has_image_attachment,
        image_generation_mode=image_generation_mode,
    )
    return guess.category, "heuristic", guess.confidence
