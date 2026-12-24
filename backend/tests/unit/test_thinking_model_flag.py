"""Thinking-model (T) flag: separable streamed reasoning, not raw OpenRouter reasoning params."""

import pytest

pytestmark = pytest.mark.unit


from app.llm.registry import (
    get_openrouter_thinking_model_flag,
    is_thinking_model_from_openrouter_entry,
    is_thinking_model_registry_file_value,
    openrouter_reasoning_request_body,
    resolve_is_thinking_model_for_ui,
    should_request_openrouter_reasoning_traces,
    streams_separable_reasoning_from_openrouter_entry,
)


def test_anthropic_opus_and_sonnet_flagged_when_in_snapshot() -> None:
    assert get_openrouter_thinking_model_flag("anthropic/claude-opus-5.5") is True
    assert get_openrouter_thinking_model_flag("anthropic/claude-sonnet-5.5") is True
    assert get_openrouter_thinking_model_flag("anthropic/claude-fable-5.2") is True
    assert get_openrouter_thinking_model_flag("google/gemini-4-carbon") is True
    assert get_openrouter_thinking_model_flag("google/gemini-4-hydrogen") is True
    assert get_openrouter_thinking_model_flag("qwen/qwen4-max") is True
    assert get_openrouter_thinking_model_flag("tencent/hy4-flash") is True
    assert get_openrouter_thinking_model_flag("anthropic/claude-fable-5") is None
    assert get_openrouter_thinking_model_flag("anthropic/claude-fable-5.1") is None


def test_unknown_model_id_returns_none() -> None:
    assert get_openrouter_thinking_model_flag("definitely/not-in-openrouter-snapshot-xyz") is None


def test_qwen_thinking_variant_in_snapshot() -> None:
    assert get_openrouter_thinking_model_flag("qwen/qwen3.8-max-0902") is True


def test_qwen_instruct_not_thinking_in_snapshot() -> None:
    assert get_openrouter_thinking_model_flag("qwen/qwen3-next-80b-a3b-instruct") is False


def test_registry_file_value_includes_snapshot_overrides() -> None:
    assert is_thinking_model_registry_file_value("anthropic/claude-opus-5.5") is True
    assert is_thinking_model_registry_file_value("anthropic/claude-fable-5.2") is True
    assert is_thinking_model_registry_file_value("qwen/qwen3-next-80b-a3b-instruct") is False


def test_kimi_k3_flagged_in_bundled_snapshot() -> None:
    """Kimi K3 is in openrouter_models.json with reasoning params (no NOT_IN_SNAPSHOT override)."""
    assert get_openrouter_thinking_model_flag("moonshotai/kimi-k3") is True
    assert resolve_is_thinking_model_for_ui("moonshotai/kimi-k3", {}) is True
    assert is_thinking_model_registry_file_value("moonshotai/kimi-k3") is True
    assert should_request_openrouter_reasoning_traces("moonshotai/kimi-k3") is True


def test_openrouter_reasoning_body_moonshot_uses_enabled() -> None:
    assert openrouter_reasoning_request_body("moonshotai/kimi-k3") == {"enabled": True}


def test_openrouter_reasoning_body_openai_gpt5_uses_effort() -> None:
    body = openrouter_reasoning_request_body("openai/gpt-5")
    assert body == {"effort": "medium"}


def test_openrouter_reasoning_body_anthropic_default_uses_effort() -> None:
    body = openrouter_reasoning_request_body("anthropic/claude-opus-5")
    assert body == {"effort": "high"}


def test_is_thinking_model_from_openrouter_entry_live_shape() -> None:
    assert (
        is_thinking_model_from_openrouter_entry(
            {"supported_parameters": ["max_tokens", "reasoning", "include_reasoning"]}
        )
        is True
    )
    assert (
        is_thinking_model_from_openrouter_entry({"supported_parameters": ["max_tokens"]}) is False
    )
    assert is_thinking_model_from_openrouter_entry({}) is None
    assert is_thinking_model_from_openrouter_entry(None) is None


def test_streams_separable_false_when_description_denies_exposure() -> None:
    entry = {
        "id": "vendor/model-x",
        "supported_parameters": ["reasoning", "max_tokens"],
        "description": "Great model. Note that reasoning is not exposed to the client.",
    }
    assert streams_separable_reasoning_from_openrouter_entry(entry) is False
