"""Reasoning-effort mapping, request coercion, and /api/models capability fields."""

from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.llm.registry import (
    get_model_reasoning_capability,
    normalize_user_reasoning_effort,
    openrouter_reasoning_request_body,
    reasoning_capability_api_fields,
)
from app.llm.streaming import call_openrouter_streaming
from app.routers.api.core import CompareRequest
from app.schemas import TextComposerAdvancedPayload

pytestmark = pytest.mark.unit

_REGISTRY_PATH = Path(__file__).resolve().parents[2] / "data" / "models_registry.json"
_USER_LEVELS: tuple[str | None, ...] = (None, "off", "low", "medium", "high")
_OUTPUT_CAPS: tuple[int, ...] = (2048, 3000, 8192)


def _active_text_model_ids() -> list[str]:
    registry = json.loads(_REGISTRY_PATH.read_text(encoding="utf-8"))
    ids: list[str] = []
    for models in registry.get("models_by_provider", {}).values():
        for model in models:
            if model.get("category") != "Image" and model.get("id"):
                ids.append(str(model["id"]))
    return ids


def _assert_no_disabled_mandatory(model_id: str, body: dict | None) -> None:
    cap = get_model_reasoning_capability(model_id)
    if not cap["mandatory"] or body is None:
        return
    assert body.get("effort") != "none", f"{model_id} mandatory model received effort none"
    assert body.get("enabled") is not False, f"{model_id} mandatory model received enabled false"


def _assert_anthropic_budget(model_id: str, body: dict | None, max_tokens: int) -> None:
    if not model_id.startswith("anthropic/") or body is None:
        return
    budget = body.get("max_tokens")
    if budget is None:
        return
    assert isinstance(budget, int)
    assert budget < max_tokens, (
        f"{model_id} reasoning budget {budget} is not below max_tokens {max_tokens}"
    )


class TestNormalizeUserReasoningEffort:
    @pytest.mark.parametrize(
        ("raw", "expected"),
        [
            (None, None),
            ("", None),
            ("default", None),
            ("Auto", None),
            ("off", "off"),
            ("LOW", "low"),
            (" medium ", "medium"),
            ("high", "high"),
            ("xhigh", None),
            ("max", None),
            ("none", None),
            ("ultra", None),
            (1, None),
            (True, None),
        ],
    )
    def test_unknown_values_fall_back_to_default(self, raw, expected):
        assert normalize_user_reasoning_effort(raw) == expected


class TestCompareRequestReasoningEffort:
    def test_omitted_is_default(self):
        req = CompareRequest(input_data="hello", models=["openai/gpt-5"])
        assert req.reasoning_effort is None

    @pytest.mark.parametrize("value", ["off", "low", "medium", "high"])
    def test_accepts_user_levels(self, value):
        req = CompareRequest(input_data="hello", models=["openai/gpt-5"], reasoning_effort=value)
        assert req.reasoning_effort == value

    @pytest.mark.parametrize("value", ["xhigh", "none", "turbo", "", 3, False])
    def test_invalid_values_do_not_422(self, value):
        req = CompareRequest.model_validate(
            {
                "input_data": "hello",
                "models": ["openai/gpt-5"],
                "reasoning_effort": value,
            }
        )
        assert req.reasoning_effort is None

    def test_compare_stream_schema_includes_optional_field(self, client):
        schema = client.get("/openapi.json").json()
        props = schema["components"]["schemas"]["CompareRequest"]["properties"]
        assert "reasoning_effort" in props


class TestTextComposerAdvancedPayload:
    def test_legacy_payload_without_effort_still_validates(self):
        payload = TextComposerAdvancedPayload(temperature=0.7, top_p=1.0, max_tokens=2048)
        assert payload.reasoning_effort is None

    def test_invalid_effort_falls_back_to_default(self):
        payload = TextComposerAdvancedPayload(
            temperature=0.7, top_p=1.0, max_tokens=None, reasoning_effort="nope"
        )
        assert payload.reasoning_effort is None


class TestModelsApiReasoningFields:
    def test_models_include_reasoning_capability_fields(self, client):
        response = client.get("/api/models")
        assert response.status_code == 200
        models = response.json()["models"]
        text_ids = set(_active_text_model_ids())
        seen = 0
        for model in models:
            if model.get("id") not in text_ids:
                continue
            seen += 1
            assert "reasoning_efforts" in model
            assert "reasoning_mandatory" in model
            assert isinstance(model["reasoning_mandatory"], bool)
            assert "supports_reasoning_effort" in model
            assert "supports_reasoning_toggle" in model
            expected = reasoning_capability_api_fields(model["id"])
            assert model["reasoning_efforts"] == expected["reasoning_efforts"]
            assert model["reasoning_mandatory"] is expected["reasoning_mandatory"]
            assert model["supports_reasoning_effort"] is expected["supports_reasoning_effort"]
            assert model["supports_reasoning_toggle"] is expected["supports_reasoning_toggle"]
        assert seen > 0

    def test_capability_is_not_keyed_off_thinking_flag(self):
        # Command A is a non-reasoning text model; Haiku 4.5 is toggle-only.
        command = reasoning_capability_api_fields("cohere/command-a")
        haiku = reasoning_capability_api_fields("anthropic/claude-haiku-4.5")
        gpt5 = reasoning_capability_api_fields("openai/gpt-5")
        assert command["supports_reasoning_effort"] is False
        assert command["supports_reasoning_toggle"] is False
        assert command["reasoning_efforts"] is None
        assert haiku["supports_reasoning_toggle"] is True
        assert haiku["supports_reasoning_effort"] is False
        assert gpt5["supports_reasoning_effort"] is True
        assert gpt5["reasoning_mandatory"] is True
        assert "medium" in (gpt5["reasoning_efforts"] or [])


class TestReasoningRequestMapping:
    def test_active_text_lineup_has_83_models(self):
        assert len(_active_text_model_ids()) == 83

    @pytest.mark.parametrize("model_id", _active_text_model_ids())
    @pytest.mark.parametrize("effort", _USER_LEVELS)
    @pytest.mark.parametrize("max_tokens", _OUTPUT_CAPS)
    def test_mapping_across_all_text_models(self, model_id, effort, max_tokens):
        cap = get_model_reasoning_capability(model_id)
        body = openrouter_reasoning_request_body(model_id, effort=effort, max_tokens=max_tokens)
        if not cap["supports_reasoning"]:
            assert body is None
            return

        assert isinstance(body, dict)
        _assert_no_disabled_mandatory(model_id, body)
        _assert_anthropic_budget(model_id, body, max_tokens)

        if effort is None:
            if model_id.startswith("anthropic/") and cap["supports_reasoning_effort"]:
                assert "effort" in body
                assert body["effort"] != "none"
            elif model_id == "anthropic/claude-haiku-4.5":
                if max_tokens > 2048:
                    assert body == {"max_tokens": min(4096, max_tokens - 1024)}
                else:
                    assert body == {"enabled": True}
            return

        if cap["supports_reasoning_effort"]:
            assert "effort" in body
            supported = cap["supported_efforts"] or []
            if effort == "off":
                if not cap["mandatory"] and "none" in supported:
                    assert body["effort"] == "none"
                else:
                    assert body["effort"] != "none"
                    assert body["effort"] in supported
            elif effort in supported:
                assert body["effort"] == effort
            else:
                assert body["effort"] in supported
                assert body["effort"] != "none"
        elif cap["toggle_only"]:
            if effort == "off" and not cap["mandatory"]:
                assert body == {"enabled": False}
            else:
                assert body == {"enabled": True}

    def test_unknown_effort_matches_default_for_every_text_model(self):
        for model_id in _active_text_model_ids():
            default_body = openrouter_reasoning_request_body(model_id, max_tokens=8192)
            unknown_body = openrouter_reasoning_request_body(
                model_id, effort="not-a-real-level", max_tokens=8192
            )
            assert unknown_body == default_body

    def test_nearest_effort_breaks_ties_lower(self):
        # Kimi K3 supports low/high/max, so Medium is equally far from Low and High.
        body = openrouter_reasoning_request_body("moonshotai/kimi-k3", effort="medium")
        assert body == {"effort": "low"}

    def test_mandatory_pro_off_uses_lowest_supported_effort(self):
        body = openrouter_reasoning_request_body("openai/gpt-5.2-pro", effort="off")
        assert body == {"effort": "medium"}
        body = openrouter_reasoning_request_body("openai/gpt-5.4-pro", effort="off")
        assert body == {"effort": "medium"}

    def test_ergo_off_keeps_mandatory_toggle_enabled(self):
        body = openrouter_reasoning_request_body("amazon/ergo-1.0", effort="off")
        assert body == {"enabled": True}

    def test_toggle_only_low_enables_reasoning(self):
        body = openrouter_reasoning_request_body("deepseek/deepseek-v3.2", effort="low")
        assert body == {"enabled": True}

    def test_non_reasoning_model_sends_no_payload(self):
        assert openrouter_reasoning_request_body("openai/gpt-4o-mini", effort="high") is None
        assert openrouter_reasoning_request_body("openai/gpt-4o-mini") is None

    def test_anthropic_default_never_sends_legacy_31999_budget(self):
        for model_id in _active_text_model_ids():
            if not model_id.startswith("anthropic/"):
                continue
            body = openrouter_reasoning_request_body(model_id, max_tokens=8192)
            assert body != {"max_tokens": 31999}


class _Stream:
    def __init__(self, chunks):
        self._chunks = chunks

    def __iter__(self):
        return iter(self._chunks)


class _Client:
    def __init__(self, streams):
        self.streams = streams
        self.calls = []
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self.create))

    def create(self, **kwargs):
        self.calls.append(kwargs)
        return self.streams.pop(0)


def _text_chunk(text: str):
    delta = SimpleNamespace(
        content=text,
        tool_calls=None,
        reasoning=None,
        reasoning_content=None,
        reasoning_details=None,
        annotations=None,
    )
    choice = SimpleNamespace(
        delta=delta,
        finish_reason="stop",
        message=None,
        reasoning_details=None,
        annotations=None,
    )
    return SimpleNamespace(choices=[choice], usage=None, annotations=None)


class TestStreamingReasoningEffortWiring:
    def test_streaming_passes_user_effort_and_max_tokens(self):
        client = _Client([_Stream([_text_chunk("Hello.")])])
        list(
            call_openrouter_streaming(
                prompt="Hi",
                model_id="openai/gpt-5",
                max_tokens_override=4096,
                reasoning_effort="low",
                _client=client,
            )
        )
        extra = client.calls[0].get("extra_body") or {}
        assert extra.get("reasoning") == {"effort": "low"}

    def test_streaming_haiku_default_uses_capped_budget(self):
        client = _Client([_Stream([_text_chunk("Hello.")])])
        list(
            call_openrouter_streaming(
                prompt="Hi",
                model_id="anthropic/claude-haiku-4.5",
                max_tokens_override=8192,
                _client=client,
            )
        )
        extra = client.calls[0].get("extra_body") or {}
        assert extra.get("reasoning") == {"max_tokens": 4096}

    def test_streaming_non_reasoning_model_omits_reasoning(self):
        client = _Client([_Stream([_text_chunk("Hello.")])])
        list(
            call_openrouter_streaming(
                prompt="Hi",
                model_id="openai/gpt-4o-mini",
                reasoning_effort="high",
                _client=client,
            )
        )
        extra = client.calls[0].get("extra_body") or {}
        assert "reasoning" not in extra
