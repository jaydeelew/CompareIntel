"""Output-cap notices and the penalty that broke the Phi 4 math demo."""

from pathlib import Path

import pytest

from app.llm.text_processing import truncation_notice

pytestmark = pytest.mark.unit

STREAMING = Path(__file__).resolve().parents[2] / "app" / "llm" / "streaming.py"


def test_length_finish_explains_the_cap():
    notice = truncation_notice("length", repetition_detected=False, credits_limited=False)
    assert notice is not None
    assert "maximum output length" in notice


def test_provider_max_tokens_finish_is_the_same_cap():
    notice = truncation_notice("max_tokens", repetition_detected=False, credits_limited=False)
    assert notice is not None
    assert "maximum output length" in notice


def test_credit_limit_uses_its_own_notice():
    notice = truncation_notice("length", repetition_detected=False, credits_limited=True)
    assert notice is not None
    assert "credits exhausted" in notice


def test_repetition_stop_is_not_reported_as_a_token_cap():
    assert truncation_notice("length", repetition_detected=True, credits_limited=False) is None


def test_a_normal_stop_is_not_truncation():
    assert truncation_notice("stop", repetition_detected=False, credits_limited=False) is None


def test_streaming_does_not_send_repetition_penalties():
    """0.7/0.5 frequency and presence penalties made Phi 4 drop a LaTeX proof mid-formula."""
    source = STREAMING.read_text()
    assert "frequency_penalty" not in source
    assert "presence_penalty" not in source
