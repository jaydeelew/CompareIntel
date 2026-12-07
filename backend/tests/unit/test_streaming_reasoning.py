"""Unit tests for streaming reasoning payloads (UI channel, not persisted)."""

import pytest

pytestmark = pytest.mark.unit


from unittest.mock import MagicMock

from app.llm.streaming import (
    REASONING_STREAM_TYPE,
    _reasoning_stream_payload,
    reasoning_only_answer_notice,
)


def test_reasoning_stream_payload_from_delta_reasoning() -> None:
    delta = MagicMock()
    delta.reasoning = "think step"
    choice = MagicMock()
    assert _reasoning_stream_payload(delta, choice) == {
        "type": REASONING_STREAM_TYPE,
        "content": "think step",
    }


def test_reasoning_stream_payload_reasoning_content_attr() -> None:
    delta = MagicMock(spec=[])
    choice = MagicMock()
    choice.reasoning_content = "alt field"
    assert _reasoning_stream_payload(delta, choice) == {
        "type": REASONING_STREAM_TYPE,
        "content": "alt field",
    }


def test_reasoning_stream_payload_empty() -> None:
    delta = MagicMock(spec=[])
    choice = MagicMock(spec=[])
    assert _reasoning_stream_payload(delta, choice) is None


def test_reasoning_stream_type_constant() -> None:
    assert REASONING_STREAM_TYPE == "reasoning"


def test_reasoning_only_length_finish_is_an_error() -> None:
    notice = reasoning_only_answer_notice(
        "",
        saw_reasoning=True,
        finish_reason="length",
        has_image=False,
    )
    assert notice is not None
    assert notice.startswith("Error:")
    assert "output limit" in notice


def test_reasoning_only_stop_finish_is_an_error() -> None:
    notice = reasoning_only_answer_notice(
        "   ",
        saw_reasoning=True,
        finish_reason="stop",
        has_image=False,
    )
    assert notice is not None
    assert "without a visible answer" in notice


def test_reasoning_with_visible_answer_has_no_notice() -> None:
    assert (
        reasoning_only_answer_notice(
            "Here are some links.",
            saw_reasoning=True,
            finish_reason="stop",
            has_image=False,
        )
        is None
    )
