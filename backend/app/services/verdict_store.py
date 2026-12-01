"""Persist Best Response picks.

One row per comparison turn and voter. Within a turn, the latest write wins
and clearing the winner stores a null pick. Across turns of one conversation,
only the latest turn's non-null pick has ``counts_for_ranking`` set. Clearing
that latest pick does not bring an older pick back into the ranking set.
"""

from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy.exc import IntegrityError

from ..config.verdict_categories import CLASSIFIER_CATEGORY_IDS
from ..models import ComparisonVerdict, Conversation, ConversationMessage, User

if TYPE_CHECKING:
    from sqlalchemy.orm import Session

from .verdict_category import classify_heuristic
from .verdict_tokens import anon_key_for, comparison_id_for

# Subject categories only. cost-effective and fast stay out of stored votes.
_ALLOWED_CATEGORIES = CLASSIFIER_CATEGORY_IDS


class VerdictRequestError(Exception):
    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def _utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def voter_key_for_user(user_id: int) -> str:
    return f"u:{user_id}"


def voter_key_for_anon(anon_token: str) -> str:
    return f"a:{anon_key_for(anon_token)}"


def verdict_payload(row: ComparisonVerdict, *, persisted: bool = True) -> dict[str, Any]:
    return {
        "comparison_id": row.comparison_id,
        "conversation_id": row.conversation_id,
        "turn_index": row.turn_index,
        "winner_model_id": row.winner_model_id,
        "category": row.category,
        "category_source": row.category_source,
        "category_confidence": row.category_confidence,
        "counts_for_ranking": bool(row.counts_for_ranking),
        "is_anonymous": bool(row.is_anonymous),
        "selection_changes": int(row.selection_changes or 0),
        "model_count": int(row.model_count or 0),
        "persisted": persisted,
    }


def empty_verdict_payload(
    *,
    comparison_id: str,
    conversation_id: int | None,
    turn_index: int,
    is_anonymous: bool,
) -> dict[str, Any]:
    return {
        "comparison_id": comparison_id,
        "conversation_id": conversation_id,
        "turn_index": turn_index,
        "winner_model_id": None,
        "category": None,
        "category_source": None,
        "category_confidence": None,
        "counts_for_ranking": False,
        "is_anonymous": is_anonymous,
        "selection_changes": 0,
        "model_count": 0,
        "persisted": False,
    }


def _assistant_succeeded(message: ConversationMessage) -> bool:
    if message.role != "assistant" or not message.model_id:
        return False
    if message.success is False:
        return False
    content = (message.content or "").strip()
    if content.startswith("Error:"):
        return False
    if content:
        return True
    raw_images = message.images
    if not raw_images:
        return False
    try:
        parsed = json.loads(raw_images)
    except json.JSONDecodeError:
        return bool(str(raw_images).strip())
    return isinstance(parsed, list) and len(parsed) > 0


def _turns(messages: list[ConversationMessage]) -> list[list[ConversationMessage]]:
    ordered = sorted(
        messages, key=lambda message: (message.created_at or datetime.min, message.id or 0)
    )
    turns: list[list[ConversationMessage]] = []
    current: list[ConversationMessage] | None = None
    for message in ordered:
        if message.role == "user":
            current = []
            turns.append(current)
        elif message.role == "assistant" and current is not None:
            current.append(message)
    return turns


def successful_models_for_turn(messages: list[ConversationMessage], turn_index: int) -> list[str]:
    turns = _turns(messages)
    if turn_index < 0 or turn_index >= len(turns):
        raise VerdictRequestError(422, "Turn not found on this conversation")
    ids: list[str] = []
    seen: set[str] = set()
    for message in turns[turn_index]:
        if _assistant_succeeded(message) and message.model_id not in seen:
            seen.add(message.model_id)
            ids.append(message.model_id)
    return ids


def _apply_category(
    row: ComparisonVerdict,
    category: str | None,
    source: str | None,
    confidence: float | None = None,
) -> None:
    if row.category or not category or category not in _ALLOWED_CATEGORIES:
        return
    row.category = category
    row.category_source = source
    if confidence is not None:
        row.category_confidence = float(confidence)


def _category_from_conversation(
    conversation: Conversation,
) -> tuple[str | None, str | None, float | None]:
    """Prefer the label stored on the conversation. User re-tag is already there."""
    stored = conversation.category
    if isinstance(stored, str) and stored in _ALLOWED_CATEGORIES:
        source = conversation.category_source
        if source not in {"heuristic", "model", "user"}:
            source = "heuristic"
        confidence = conversation.category_confidence
        try:
            confidence_value = None if confidence is None else float(confidence)
        except (TypeError, ValueError):
            confidence_value = None
        return stored, source, confidence_value
    text = conversation.input_data or ""
    if not text.strip():
        return None, None, None
    guess = classify_heuristic(text)
    return guess.category, "heuristic", guess.confidence


def _category_from_token(payload: dict[str, Any]) -> tuple[str | None, str | None, float | None]:
    """Copy the token label. A finished model pass wins over a heuristic token."""
    category = payload.get("category")
    if not isinstance(category, str) or category not in _ALLOWED_CATEGORIES:
        category = None
    source = payload.get("category_source")
    if source not in {"heuristic", "model", "user"}:
        source = "heuristic" if category else None
    confidence = payload.get("category_confidence")
    if isinstance(confidence, bool) or not isinstance(confidence, (int, float)):
        confidence_value = None
    else:
        confidence_value = float(confidence)
    comparison_id = payload.get("comparison_id")
    if source == "heuristic" and isinstance(comparison_id, str):
        from .verdict_classifier import cached_model_category

        cached = cached_model_category(comparison_id)
        if cached is not None and cached.category in _ALLOWED_CATEGORIES:
            return cached.category, "model", cached.confidence
    return category, source, confidence_value


def stored_turn_index(conversation_id: int) -> int:
    """Turn index from stored user messages, not from client-sent history.

    The stream used to count user roles in the request body. A client can pad
    that list, so the id written on the complete event would not match the
    turn ``successful_models_for_turn`` reads back. The saved transcript is
    the source of truth: the new turn is the last user message.
    """
    from ..database import SessionLocal

    db = SessionLocal()
    try:
        count = (
            db.query(ConversationMessage)
            .filter(
                ConversationMessage.conversation_id == conversation_id,
                ConversationMessage.role == "user",
            )
            .count()
        )
    finally:
        db.close()
    return max(0, count - 1)


def refresh_ranking_flags(db: Session, conversation_id: int | None, voter_key: str) -> None:
    """Mark only the latest turn's current pick as the one that counts.

    A cleared latest turn counts for nothing. Older picks stay stored so that
    turn can still restore its own highlight, and they do not become the
    ranking pick again.
    """
    if conversation_id is None:
        return
    # Sessions are created with autoflush off, so a just-added row is invisible
    # until it is flushed. Ranking must see that row or the first pick never counts.
    db.flush()
    rows = (
        db.query(ComparisonVerdict)
        .filter(
            ComparisonVerdict.conversation_id == conversation_id,
            ComparisonVerdict.voter_key == voter_key,
        )
        .all()
    )
    if not rows:
        return
    latest_turn = max(int(row.turn_index) for row in rows)
    for row in rows:
        if row.is_anonymous:
            row.counts_for_ranking = False
            row.voter_weight = 0.0
            continue
        row.voter_weight = 1.0
        row.counts_for_ranking = row.turn_index == latest_turn and row.winner_model_id is not None


def _upsert_row(
    db: Session,
    *,
    comparison_id: str,
    conversation_id: int | None,
    turn_index: int,
    user_id: int | None,
    anon_key: str | None,
    voter_key: str,
    is_anonymous: bool,
    winner_model_id: str | None,
    model_ids: list[str],
    category: str | None,
    category_source: str | None,
    client: str,
    category_confidence: float | None = None,
) -> ComparisonVerdict | None:
    row = (
        db.query(ComparisonVerdict)
        .filter(
            ComparisonVerdict.comparison_id == comparison_id,
            ComparisonVerdict.voter_key == voter_key,
        )
        .first()
    )
    if row is None and winner_model_id is None:
        return None

    now = _utcnow()
    if row is None:
        row = ComparisonVerdict(
            comparison_id=comparison_id,
            conversation_id=conversation_id,
            turn_index=turn_index,
            user_id=user_id,
            anon_key=anon_key,
            voter_key=voter_key,
            is_anonymous=is_anonymous,
            winner_model_id=winner_model_id,
            successful_model_ids=json.dumps(model_ids),
            model_count=len(model_ids),
            selection_changes=0,
            client=client,
            voter_weight=0.0 if is_anonymous or conversation_id is None else 1.0,
            counts_for_ranking=False,
            created_at=now,
            updated_at=now,
        )
        _apply_category(row, category, category_source, category_confidence)
        if is_anonymous and _anonymous_comparison_taken(db, comparison_id, voter_key):
            raise VerdictRequestError(409, "This comparison already has an anonymous vote")
        db.add(row)
    else:
        if row.winner_model_id != winner_model_id:
            row.selection_changes = int(row.selection_changes or 0) + 1
        row.winner_model_id = winner_model_id
        row.successful_model_ids = json.dumps(model_ids)
        row.model_count = len(model_ids)
        row.turn_index = turn_index
        row.conversation_id = conversation_id
        row.user_id = user_id
        row.anon_key = anon_key
        row.is_anonymous = is_anonymous
        row.client = client or row.client
        row.updated_at = now
        _apply_category(row, category, category_source, category_confidence)

    if is_anonymous or conversation_id is None:
        row.counts_for_ranking = False
        row.voter_weight = 0.0
    else:
        refresh_ranking_flags(db, conversation_id, voter_key)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return _retry_upsert_after_conflict(
            db,
            comparison_id=comparison_id,
            conversation_id=conversation_id,
            turn_index=turn_index,
            user_id=user_id,
            anon_key=anon_key,
            voter_key=voter_key,
            is_anonymous=is_anonymous,
            winner_model_id=winner_model_id,
            model_ids=model_ids,
            category=category,
            category_source=category_source,
            category_confidence=category_confidence,
            client=client,
        )
    db.refresh(row)
    return row


def _anonymous_comparison_taken(db: Session, comparison_id: str, voter_key: str) -> bool:
    """True when a different anonymous voter already claimed this comparison."""
    taken = (
        db.query(ComparisonVerdict.id)
        .filter(
            ComparisonVerdict.comparison_id == comparison_id,
            ComparisonVerdict.is_anonymous.is_(True),
            ComparisonVerdict.voter_key != voter_key,
        )
        .first()
    )
    return taken is not None


def _retry_upsert_after_conflict(
    db: Session,
    *,
    comparison_id: str,
    conversation_id: int | None,
    turn_index: int,
    user_id: int | None,
    anon_key: str | None,
    voter_key: str,
    is_anonymous: bool,
    winner_model_id: str | None,
    model_ids: list[str],
    category: str | None,
    category_source: str | None,
    client: str,
    category_confidence: float | None = None,
) -> ComparisonVerdict | None:
    """Apply the write once more when two requests inserted the same voter.

    A unique conflict for a different anonymous voter means the first claim
    already won. That request is rejected instead of overwritten.
    """
    existing = (
        db.query(ComparisonVerdict)
        .filter(
            ComparisonVerdict.comparison_id == comparison_id,
            ComparisonVerdict.voter_key == voter_key,
        )
        .first()
    )
    if existing is None:
        if is_anonymous:
            raise VerdictRequestError(409, "This comparison already has an anonymous vote")
        raise VerdictRequestError(409, "Could not save Best Response vote")
    if existing.winner_model_id != winner_model_id:
        existing.selection_changes = int(existing.selection_changes or 0) + 1
    existing.winner_model_id = winner_model_id
    existing.successful_model_ids = json.dumps(model_ids)
    existing.model_count = len(model_ids)
    existing.turn_index = turn_index
    existing.conversation_id = conversation_id
    existing.user_id = user_id
    existing.anon_key = anon_key
    existing.is_anonymous = is_anonymous
    existing.client = client or existing.client
    existing.updated_at = _utcnow()
    _apply_category(existing, category, category_source, category_confidence)
    if is_anonymous or conversation_id is None:
        existing.counts_for_ranking = False
        existing.voter_weight = 0.0
    else:
        refresh_ranking_flags(db, conversation_id, voter_key)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise VerdictRequestError(409, "Could not save Best Response vote") from exc
    db.refresh(existing)
    return existing


def _require_winner_in_models(winner_model_id: str | None, model_ids: list[str]) -> None:
    if len(model_ids) < 2:
        raise VerdictRequestError(422, "Best Response needs at least two successful models")
    if winner_model_id is not None and winner_model_id not in model_ids:
        raise VerdictRequestError(422, "Model is not a successful response on this turn")


def upsert_registered_verdict(
    db: Session,
    user: User,
    *,
    conversation_id: int,
    turn_index: int,
    winner_model_id: str | None,
    client: str = "web",
) -> ComparisonVerdict | None:
    conversation = (
        db.query(Conversation)
        .filter(Conversation.id == conversation_id, Conversation.user_id == user.id)
        .with_for_update()
        .first()
    )
    if conversation is None:
        raise VerdictRequestError(404, "Conversation not found")
    if (conversation.conversation_type or "comparison") == "breakout":
        raise VerdictRequestError(422, "Breakout conversations do not accept Best Response votes")

    messages = (
        db.query(ConversationMessage)
        .filter(ConversationMessage.conversation_id == conversation.id)
        .all()
    )
    model_ids = successful_models_for_turn(messages, turn_index)
    if winner_model_id is not None:
        _require_winner_in_models(winner_model_id, model_ids)
    elif len(model_ids) < 2:
        raise VerdictRequestError(422, "Best Response needs at least two successful models")

    category, source, confidence = _category_from_conversation(conversation)
    return _upsert_row(
        db,
        comparison_id=comparison_id_for(conversation.id, turn_index),
        conversation_id=conversation.id,
        turn_index=turn_index,
        user_id=user.id,
        anon_key=None,
        voter_key=voter_key_for_user(user.id),
        is_anonymous=False,
        winner_model_id=winner_model_id,
        model_ids=model_ids,
        category=category,
        category_source=source,
        category_confidence=confidence,
        client=client,
    )


def upsert_authenticated_token_verdict(
    db: Session,
    user: User,
    *,
    payload: dict[str, Any],
    winner_model_id: str | None,
    client: str = "web",
) -> ComparisonVerdict | None:
    """Vote from a stream token while signed in.

    When the token names a stored conversation, the messages on that turn are
    the source of truth. Otherwise the vote stays on the account and does not
    count toward a conversation ranking.
    """
    conversation_id = payload.get("conversation_id")
    if isinstance(conversation_id, int):
        return upsert_registered_verdict(
            db,
            user,
            conversation_id=conversation_id,
            turn_index=int(payload["turn_index"]),
            winner_model_id=winner_model_id,
            client=client,
        )
    models = list(
        dict.fromkeys(model_id for model_id in payload["models"] if isinstance(model_id, str))
    )
    if winner_model_id is not None:
        _require_winner_in_models(winner_model_id, models)
    elif len(models) < 2:
        raise VerdictRequestError(422, "Best Response needs at least two successful models")
    category, source, confidence = _category_from_token(payload)
    return _upsert_row(
        db,
        comparison_id=payload["comparison_id"],
        conversation_id=None,
        turn_index=int(payload["turn_index"]),
        user_id=user.id,
        anon_key=None,
        voter_key=voter_key_for_user(user.id),
        is_anonymous=False,
        winner_model_id=winner_model_id,
        model_ids=models,
        category=category,
        category_source=source,
        category_confidence=confidence,
        client=client,
    )


def upsert_anonymous_verdict(
    db: Session,
    *,
    anon_token: str,
    payload: dict[str, Any],
    winner_model_id: str | None,
    client: str = "web",
) -> ComparisonVerdict | None:
    models = [model_id for model_id in payload["models"] if isinstance(model_id, str)]
    models = list(dict.fromkeys(models))
    if winner_model_id is not None:
        _require_winner_in_models(winner_model_id, models)
    elif len(models) < 2:
        raise VerdictRequestError(422, "Best Response needs at least two successful models")

    category, source, confidence = _category_from_token(payload)
    conversation_id = payload.get("conversation_id")
    if conversation_id is not None:
        # Anonymous callers have no conversation row. Ignore any id in the token.
        conversation_id = None

    return _upsert_row(
        db,
        comparison_id=payload["comparison_id"],
        conversation_id=conversation_id,
        turn_index=int(payload["turn_index"]),
        user_id=None,
        anon_key=anon_key_for(anon_token),
        voter_key=voter_key_for_anon(anon_token),
        is_anonymous=True,
        winner_model_id=winner_model_id,
        model_ids=models,
        category=category,
        category_source=source,
        category_confidence=confidence,
        client=client,
    )


def get_own_verdict(
    db: Session,
    comparison_id: str,
    *,
    user: User | None,
    anon_token: str | None,
) -> ComparisonVerdict | None:
    query = db.query(ComparisonVerdict).filter(ComparisonVerdict.comparison_id == comparison_id)
    if user is not None:
        query = query.filter(ComparisonVerdict.user_id == user.id)
    elif anon_token:
        query = query.filter(
            ComparisonVerdict.voter_key == voter_key_for_anon(anon_token),
            ComparisonVerdict.is_anonymous.is_(True),
        )
    else:
        return None
    return query.first()


def category_payload(conversation: Conversation) -> dict[str, Any]:
    return {
        "conversation_id": conversation.id,
        "category": conversation.category,
        "category_source": conversation.category_source,
        "category_confidence": conversation.category_confidence,
        "classifier_version": conversation.classifier_version,
    }


def retag_conversation(
    db: Session,
    user: User,
    *,
    conversation_id: int,
    category: str,
) -> Conversation:
    """User re-tag wins over heuristic and model labels."""
    if category not in _ALLOWED_CATEGORIES:
        raise VerdictRequestError(422, "Unknown category")
    conversation = (
        db.query(Conversation)
        .filter(Conversation.id == conversation_id, Conversation.user_id == user.id)
        .first()
    )
    if conversation is None:
        raise VerdictRequestError(404, "Conversation not found")
    from .verdict_classifier import CLASSIFIER_VERSION

    conversation.category = category
    conversation.category_source = "user"
    conversation.category_confidence = 1.0
    conversation.classifier_version = CLASSIFIER_VERSION
    rows = (
        db.query(ComparisonVerdict)
        .filter(
            ComparisonVerdict.conversation_id == conversation.id,
            ComparisonVerdict.user_id == user.id,
        )
        .all()
    )
    for row in rows:
        row.category = category
        row.category_source = "user"
        row.category_confidence = 1.0
    db.commit()
    db.refresh(conversation)
    return conversation
