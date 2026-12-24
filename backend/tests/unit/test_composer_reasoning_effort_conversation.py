"""Persistence, restore schema, and validation for conversation reasoning effort."""

from datetime import UTC, datetime

from app.models import Conversation
from app.routers.api.core import CompareRequest
from app.schemas import ConversationDetail, ConversationSummary, TextComposerAdvancedPayload


def test_conversation_model_has_composer_reasoning_effort_column():
    assert hasattr(Conversation, "composer_reasoning_effort")


def test_conversation_detail_exposes_composer_reasoning_effort():
    detail = ConversationDetail(
        id=1,
        title=None,
        input_data="hello",
        models_used=["openai/gpt-5"],
        created_at=datetime.now(UTC),
        messages=[],
        composer_reasoning_effort="high",
    )
    assert detail.composer_reasoning_effort == "high"


def test_conversation_summary_exposes_composer_reasoning_effort():
    summary = ConversationSummary(
        id=1,
        input_data="hello",
        models_used=["openai/gpt-5"],
        created_at=datetime.now(UTC),
        message_count=2,
        composer_reasoning_effort="low",
    )
    assert summary.composer_reasoning_effort == "low"


def test_conversation_restore_defaults_reasoning_effort_to_none():
    detail = ConversationDetail(
        id=1,
        title=None,
        input_data="hello",
        models_used=["openai/gpt-5"],
        created_at=datetime.now(UTC),
        messages=[],
    )
    assert detail.composer_reasoning_effort is None


def test_compare_request_accepts_persisted_effort_values():
    for value in ("off", "low", "medium", "high"):
        req = CompareRequest(input_data="hello", models=["openai/gpt-5"], reasoning_effort=value)
        assert req.reasoning_effort == value


def test_compare_request_treats_none_and_unknown_as_default():
    none_req = CompareRequest.model_validate(
        {"input_data": "hello", "models": ["openai/gpt-5"], "reasoning_effort": "none"}
    )
    unknown_req = CompareRequest.model_validate(
        {"input_data": "hello", "models": ["openai/gpt-5"], "reasoning_effort": "ultra"}
    )
    omitted = CompareRequest(input_data="hello", models=["openai/gpt-5"])
    assert none_req.reasoning_effort is None
    assert unknown_req.reasoning_effort is None
    assert omitted.reasoning_effort is None


def test_text_composer_advanced_payload_persists_reasoning_effort():
    payload = TextComposerAdvancedPayload(
        temperature=0.7, top_p=1.0, max_tokens=None, reasoning_effort="medium"
    )
    assert payload.reasoning_effort == "medium"
    dumped = payload.model_dump()
    assert dumped["reasoning_effort"] == "medium"


def test_text_composer_advanced_payload_null_effort_is_default():
    payload = TextComposerAdvancedPayload(
        temperature=0.7, top_p=1.0, max_tokens=2048, reasoning_effort=None
    )
    assert payload.reasoning_effort is None
