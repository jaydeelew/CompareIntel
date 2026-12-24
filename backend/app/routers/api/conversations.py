"""Conversation routes."""

import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from ...attachment_storage import parse_file_contents
from ...config import get_history_entry_limit
from ...database import get_db
from ...dependencies import get_current_user
from ...models import Conversation, User
from ...models import ConversationMessage as ConversationMessageModel
from ...schemas import (
    BreakoutConversationCreate,
    ConversationDetail,
    ConversationSavedUpdate,
    ConversationSummary,
    ImportConversationsRequest,
    ImportConversationsResponse,
    StoredFileContent,
)
from ...services.conversation_history import enforce_history_limit
from ...utils.datetime_utils import to_naive_utc

router = APIRouter(tags=["API - Conversations"])


def _parse_search_metadata(raw: str | None) -> dict | None:
    if not raw:
        return None
    try:
        parsed = json.loads(raw)
    except (json.JSONDecodeError, TypeError):
        return None
    return parsed if isinstance(parsed, dict) else None


@router.get("/conversations", response_model=list[ConversationSummary])
async def get_conversations(
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user),
):
    """Get the current user's conversations."""
    if not current_user:
        raise HTTPException(status_code=401, detail="Authentication required")

    tier = current_user.subscription_tier or "free"
    history_limit = get_history_entry_limit(tier)
    deleted = enforce_history_limit(db, current_user.id, history_limit)
    if deleted:
        db.commit()

    conversations = (
        db.query(Conversation)
        .filter(Conversation.user_id == current_user.id)
        .order_by(Conversation.created_at.desc())
        .all()
    )

    conversation_ids = [conv.id for conv in conversations]
    message_counts = {}
    if conversation_ids:
        count_results = (
            db.query(
                ConversationMessageModel.conversation_id,
                func.count(ConversationMessageModel.id).label("count"),
            )
            .filter(ConversationMessageModel.conversation_id.in_(conversation_ids))
            .group_by(ConversationMessageModel.conversation_id)
            .all()
        )
        message_counts = {conv_id: count for conv_id, count in count_results}

    summaries = []
    for conv in conversations:
        try:
            models_used = json.loads(conv.models_used) if conv.models_used else []
        except (json.JSONDecodeError, TypeError):
            models_used = []

        message_count = message_counts.get(conv.id, 0)
        summaries.append(
            ConversationSummary(
                id=conv.id,
                input_data=conv.input_data,
                models_used=models_used,
                conversation_type=conv.conversation_type or "comparison",
                parent_conversation_id=conv.parent_conversation_id,
                breakout_model_id=conv.breakout_model_id,
                created_at=conv.created_at,
                message_count=message_count,
                composer_temperature=conv.composer_temperature,
                composer_top_p=conv.composer_top_p,
                composer_max_tokens=conv.composer_max_tokens,
                composer_reasoning_effort=getattr(conv, "composer_reasoning_effort", None),
                composer_aspect_ratio=conv.composer_aspect_ratio,
                composer_image_size=conv.composer_image_size,
                composer_web_search_enabled=conv.composer_web_search_enabled,
                composer_web_search_mode=getattr(conv, "composer_web_search_mode", None),
                client_source=conv.client_source or "web",
                saved=bool(conv.saved),
            )
        )

    return summaries


@router.get("/conversations/{conversation_id}", response_model=ConversationDetail)
async def get_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user),
):
    """Get full conversation with all messages."""
    if not current_user:
        raise HTTPException(status_code=401, detail="Authentication required")

    conversation = (
        db.query(Conversation)
        .filter(
            Conversation.id == conversation_id,
            Conversation.user_id == current_user.id,
        )
        .first()
    )

    if not conversation:
        raise HTTPException(status_code=404, detail="Conversation not found")

    try:
        models_used = json.loads(conversation.models_used) if conversation.models_used else []
    except (json.JSONDecodeError, TypeError):
        models_used = []

    messages = (
        db.query(ConversationMessageModel)
        .filter(ConversationMessageModel.conversation_id == conversation.id)
        .order_by(ConversationMessageModel.created_at.asc())
        .all()
    )

    already_broken_out_models: list[str] = []
    if conversation.conversation_type != "breakout":
        existing_breakouts = (
            db.query(Conversation)
            .filter(
                Conversation.parent_conversation_id == conversation.id,
                Conversation.conversation_type == "breakout",
                Conversation.user_id == current_user.id,
            )
            .all()
        )
        already_broken_out_models = [
            breakout.breakout_model_id
            for breakout in existing_breakouts
            if breakout.breakout_model_id is not None
        ]

    from ...schemas import ConversationMessage as ConversationMessageSchema

    message_schemas = [
        ConversationMessageSchema(
            id=msg.id,
            model_id=msg.model_id,
            role=msg.role,
            content=msg.content,
            input_tokens=msg.input_tokens,
            output_tokens=msg.output_tokens,
            success=msg.success,
            processing_time_ms=msg.processing_time_ms,
            created_at=msg.created_at,
            images=json.loads(msg.images) if msg.images else None,
            search_metadata=_parse_search_metadata(getattr(msg, "search_metadata", None)),
        )
        for msg in messages
    ]

    file_contents = [
        StoredFileContent(
            name=item.get("name") or "attachment",
            placeholder=item.get("placeholder") or "",
            content=item.get("content"),
            mime_type=item.get("mime_type"),
            base64_data=item.get("base64_data"),
        )
        for item in parse_file_contents(conversation.file_contents)
    ]

    return ConversationDetail(
        id=conversation.id,
        title=conversation.title,
        input_data=conversation.input_data,
        models_used=models_used,
        conversation_type=conversation.conversation_type or "comparison",
        parent_conversation_id=conversation.parent_conversation_id,
        breakout_model_id=conversation.breakout_model_id,
        already_broken_out_models=already_broken_out_models,
        created_at=conversation.created_at,
        messages=message_schemas,
        file_contents=file_contents,
        composer_temperature=conversation.composer_temperature,
        composer_top_p=conversation.composer_top_p,
        composer_max_tokens=conversation.composer_max_tokens,
        composer_reasoning_effort=getattr(conversation, "composer_reasoning_effort", None),
        composer_aspect_ratio=conversation.composer_aspect_ratio,
        composer_image_size=conversation.composer_image_size,
        composer_web_search_enabled=conversation.composer_web_search_enabled,
        composer_web_search_mode=getattr(conversation, "composer_web_search_mode", None),
        client_source=conversation.client_source or "web",
        saved=bool(conversation.saved),
    )


@router.patch("/conversations/{conversation_id}", response_model=ConversationSummary)
async def update_conversation_saved(
    conversation_id: int,
    payload: ConversationSavedUpdate,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user),
):
    if not current_user:
        raise HTTPException(status_code=401, detail="Authentication required")

    conversation = (
        db.query(Conversation)
        .filter(
            Conversation.id == conversation_id,
            Conversation.user_id == current_user.id,
        )
        .first()
    )
    if not conversation:
        raise HTTPException(status_code=404, detail="Conversation not found")

    conversation.saved = payload.saved
    db.commit()
    db.refresh(conversation)

    message_count = (
        db.query(func.count(ConversationMessageModel.id))
        .filter(ConversationMessageModel.conversation_id == conversation.id)
        .scalar()
        or 0
    )
    try:
        models_used = json.loads(conversation.models_used) if conversation.models_used else []
    except (json.JSONDecodeError, TypeError):
        models_used = []

    return ConversationSummary(
        id=conversation.id,
        input_data=conversation.input_data,
        models_used=models_used,
        conversation_type=conversation.conversation_type or "comparison",
        parent_conversation_id=conversation.parent_conversation_id,
        breakout_model_id=conversation.breakout_model_id,
        created_at=conversation.created_at,
        message_count=message_count,
        composer_temperature=conversation.composer_temperature,
        composer_top_p=conversation.composer_top_p,
        composer_max_tokens=conversation.composer_max_tokens,
        composer_reasoning_effort=getattr(conversation, "composer_reasoning_effort", None),
        composer_aspect_ratio=conversation.composer_aspect_ratio,
        composer_image_size=conversation.composer_image_size,
        composer_web_search_enabled=conversation.composer_web_search_enabled,
        composer_web_search_mode=getattr(conversation, "composer_web_search_mode", None),
        client_source=conversation.client_source or "web",
        saved=bool(conversation.saved),
    )


@router.delete("/conversations/all", status_code=200)
async def delete_all_conversations(
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user),
):
    """Delete all conversations for the current user."""
    if not current_user:
        raise HTTPException(status_code=401, detail="Authentication required")

    deleted_count = db.query(Conversation).filter(Conversation.user_id == current_user.id).delete()
    db.commit()

    return {
        "message": f"Successfully deleted {deleted_count} conversation(s)",
        "deleted_count": deleted_count,
    }


@router.post("/conversations/import", response_model=ImportConversationsResponse)
async def import_conversations(
    payload: ImportConversationsRequest,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user),
):
    if not current_user:
        raise HTTPException(status_code=401, detail="Authentication required")

    imported_ids: list[int | None] = []
    skipped = 0
    for item in payload.conversations:
        user_messages = [msg for msg in item.messages if msg.role == "user" and msg.content.strip()]
        if not user_messages:
            skipped += 1
            imported_ids.append(None)
            continue

        conversation = Conversation(
            user_id=current_user.id,
            input_data=item.input_data.strip() or user_messages[0].content,
            models_used=json.dumps(item.models_used),
            client_source=item.client_source or "web",
            saved=bool(item.saved),
        )
        if item.created_at is not None:
            # Client-supplied timestamps may be timezone-aware (e.g. ISO
            # strings ending in "Z"), while DB columns store naive
            # datetimes that are implicitly UTC. Normalize here so later
            # datetime comparisons (e.g. history-limit enforcement) never
            # mix aware and naive values (Sentry COMPAREINTEL-BACKEND-3..7).
            created_at = to_naive_utc(item.created_at)
            conversation.created_at = created_at
            conversation.updated_at = created_at
        db.add(conversation)
        db.flush()

        for msg in item.messages:
            if not msg.content.strip() and msg.role == "assistant":
                continue
            row = ConversationMessageModel(
                conversation_id=conversation.id,
                role=msg.role,
                content=msg.content,
                model_id=msg.model_id,
            )
            if msg.created_at is not None:
                row.created_at = to_naive_utc(msg.created_at)
            db.add(row)
        imported_ids.append(conversation.id)

    history_limit = get_history_entry_limit(current_user.subscription_tier or "free")
    deleted_ids = set(enforce_history_limit(db, current_user.id, history_limit))
    if deleted_ids:
        imported_ids = [None if conv_id in deleted_ids else conv_id for conv_id in imported_ids]
    db.commit()
    return ImportConversationsResponse(imported_ids=imported_ids, skipped=skipped)


@router.delete("/conversations/{conversation_id}", status_code=200)
async def delete_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user),
):
    """Delete a conversation and all its messages."""
    if not current_user:
        raise HTTPException(status_code=401, detail="Authentication required")

    conversation = (
        db.query(Conversation)
        .filter(
            Conversation.id == conversation_id,
            Conversation.user_id == current_user.id,
        )
        .first()
    )

    if not conversation:
        raise HTTPException(status_code=404, detail="Conversation not found")

    db.delete(conversation)
    db.commit()

    return {"message": "Conversation deleted successfully"}


@router.post("/conversations/breakout", response_model=ConversationDetail)
async def create_breakout_conversation(
    breakout_data: BreakoutConversationCreate,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user),
):
    """Create a breakout conversation from a multi-model comparison."""
    if not current_user:
        raise HTTPException(status_code=401, detail="Authentication required")

    parent_conversation = (
        db.query(Conversation)
        .filter(
            Conversation.id == breakout_data.parent_conversation_id,
            Conversation.user_id == current_user.id,
        )
        .first()
    )

    if not parent_conversation:
        raise HTTPException(status_code=404, detail="Parent conversation not found")

    try:
        parent_models_used = (
            json.loads(parent_conversation.models_used) if parent_conversation.models_used else []
        )
    except (json.JSONDecodeError, TypeError):
        parent_models_used = []

    if breakout_data.model_id not in parent_models_used:
        raise HTTPException(
            status_code=400,
            detail=f"Model {breakout_data.model_id} was not part of the parent conversation",
        )

    parent_messages = (
        db.query(ConversationMessageModel)
        .filter(ConversationMessageModel.conversation_id == parent_conversation.id)
        .order_by(ConversationMessageModel.created_at.asc())
        .all()
    )

    breakout_conversation = Conversation(
        user_id=current_user.id,
        title=parent_conversation.title,
        input_data=parent_conversation.input_data,
        models_used=json.dumps([breakout_data.model_id]),
        conversation_type="breakout",
        parent_conversation_id=parent_conversation.id,
        breakout_model_id=breakout_data.model_id,
        composer_temperature=parent_conversation.composer_temperature,
        composer_top_p=parent_conversation.composer_top_p,
        composer_max_tokens=parent_conversation.composer_max_tokens,
        composer_reasoning_effort=getattr(parent_conversation, "composer_reasoning_effort", None),
        composer_aspect_ratio=parent_conversation.composer_aspect_ratio,
        composer_image_size=parent_conversation.composer_image_size,
        composer_web_search_enabled=parent_conversation.composer_web_search_enabled,
        composer_web_search_mode=getattr(parent_conversation, "composer_web_search_mode", None),
        file_contents=parent_conversation.file_contents,
    )
    db.add(breakout_conversation)
    db.flush()

    for msg in parent_messages:
        if msg.role == "user" or (
            msg.role == "assistant" and msg.model_id == breakout_data.model_id
        ):
            new_message = ConversationMessageModel(
                conversation_id=breakout_conversation.id,
                model_id=msg.model_id,
                role=msg.role,
                content=msg.content,
                input_tokens=msg.input_tokens,
                output_tokens=msg.output_tokens,
                success=msg.success,
                processing_time_ms=msg.processing_time_ms,
                created_at=msg.created_at,
                images=msg.images,
                search_metadata=getattr(msg, "search_metadata", None),
            )
            db.add(new_message)

    db.commit()
    db.refresh(breakout_conversation)

    new_messages = (
        db.query(ConversationMessageModel)
        .filter(ConversationMessageModel.conversation_id == breakout_conversation.id)
        .order_by(ConversationMessageModel.created_at.asc())
        .all()
    )

    from ...schemas import ConversationMessage as ConversationMessageSchema

    message_schemas = [
        ConversationMessageSchema(
            id=msg.id,
            model_id=msg.model_id,
            role=msg.role,
            content=msg.content,
            input_tokens=msg.input_tokens,
            output_tokens=msg.output_tokens,
            success=msg.success,
            processing_time_ms=msg.processing_time_ms,
            created_at=msg.created_at,
            images=json.loads(msg.images) if msg.images else None,
            search_metadata=_parse_search_metadata(getattr(msg, "search_metadata", None)),
        )
        for msg in new_messages
    ]

    breakout_file_contents = [
        StoredFileContent(
            name=item.get("name") or "attachment",
            placeholder=item.get("placeholder") or "",
            content=item.get("content"),
            mime_type=item.get("mime_type"),
            base64_data=item.get("base64_data"),
        )
        for item in parse_file_contents(breakout_conversation.file_contents)
    ]

    return ConversationDetail(
        id=breakout_conversation.id,
        title=breakout_conversation.title,
        input_data=breakout_conversation.input_data,
        models_used=[breakout_data.model_id],
        conversation_type="breakout",
        parent_conversation_id=breakout_conversation.parent_conversation_id,
        breakout_model_id=breakout_conversation.breakout_model_id,
        created_at=breakout_conversation.created_at,
        messages=message_schemas,
        file_contents=breakout_file_contents,
        composer_temperature=breakout_conversation.composer_temperature,
        composer_top_p=breakout_conversation.composer_top_p,
        composer_max_tokens=breakout_conversation.composer_max_tokens,
        composer_reasoning_effort=getattr(breakout_conversation, "composer_reasoning_effort", None),
        composer_aspect_ratio=breakout_conversation.composer_aspect_ratio,
        composer_image_size=breakout_conversation.composer_image_size,
        composer_web_search_enabled=breakout_conversation.composer_web_search_enabled,
        composer_web_search_mode=getattr(breakout_conversation, "composer_web_search_mode", None),
    )
