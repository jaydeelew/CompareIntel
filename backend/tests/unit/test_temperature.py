"""
Unit tests for temperature feature.

Tests cover:
- Temperature parameter in streaming calls (mock mode)
- Temperature support detection from model metadata
- Temperature clamping behavior
"""

import pytest

pytestmark = pytest.mark.unit


from app.llm.registry import get_model_supports_temperature
from app.model_runner import call_openrouter_streaming


class TestTemperatureStreaming:
    """Tests for temperature parameter in streaming calls."""

    def test_streaming_with_temperature(self):
        """Test streaming works with temperature parameter."""
        chunks = list(
            call_openrouter_streaming(
                prompt="Test prompt", model_id="gpt-4", use_mock=True, temperature=0.7
            )
        )
        assert len(chunks) > 0
        text = "".join(c for c in chunks if isinstance(c, str))
        assert len(text) > 0

    def test_streaming_with_temperature_zero(self):
        """Test streaming with temperature=0.0 (fully deterministic)."""
        chunks = list(
            call_openrouter_streaming(
                prompt="Test prompt", model_id="gpt-4", use_mock=True, temperature=0.0
            )
        )
        assert len(chunks) > 0

    def test_streaming_with_temperature_max(self):
        """Test streaming with temperature=2.0 (maximum creativity)."""
        chunks = list(
            call_openrouter_streaming(
                prompt="Test prompt", model_id="gpt-4", use_mock=True, temperature=2.0
            )
        )
        assert len(chunks) > 0

    def test_streaming_without_temperature(self):
        """Test streaming without temperature parameter (None)."""
        chunks = list(
            call_openrouter_streaming(
                prompt="Test prompt", model_id="gpt-4", use_mock=True, temperature=None
            )
        )
        assert len(chunks) > 0


class TestTemperatureSupport:
    """Tests for temperature support detection."""

    def test_model_with_temperature_support(self):
        """Test that a model with temperature in supported_parameters returns True."""
        result = get_model_supports_temperature("qwen/qwen3-next-80b-a3b-instruct")
        assert result is True

    def test_model_without_temperature_gpt5(self):
        """Test that GPT-5 reports no temperature support."""
        result = get_model_supports_temperature("openai/gpt-5")
        assert result is False

    def test_claude_opus_5_has_no_temperature_support(self):
        """Live OpenRouter no longer lists temperature for Claude Opus 5."""
        assert get_model_supports_temperature("anthropic/claude-opus-5") is False

    def test_claude_5_6_models_have_no_temperature_support(self):
        """OpenRouter supported_parameters omit temperature for Claude Opus 5.6 and Sonnet 5.6."""
        assert get_model_supports_temperature("anthropic/claude-opus-5.6") is False
        assert get_model_supports_temperature("anthropic/claude-sonnet-5.6") is False
        assert get_model_supports_temperature("anthropic/claude-opus-5.5") is False
        assert get_model_supports_temperature("anthropic/claude-sonnet-5.5") is False

    def test_kimi_k31_pro_supports_temperature(self):
        """Live OpenRouter lists temperature for Kimi K3.1 Pro."""
        assert get_model_supports_temperature("moonshotai/kimi-k3.1-pro") is True

    def test_known_no_temperature_image_override(self):
        """Image models listed in KNOWN_NO_TEMPERATURE_MODEL_IDS report no temperature support."""
        assert get_model_supports_temperature("openai/gpt-image-2.6-sunburst") is False

    def test_unknown_model_defaults_to_true(self):
        """Test that an unknown model ID defaults to True (safe assumption)."""
        result = get_model_supports_temperature("nonexistent/model-xyz")
        assert result is True
