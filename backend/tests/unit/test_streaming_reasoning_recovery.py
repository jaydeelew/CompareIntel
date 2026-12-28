"""Reasoning-only recovery, non-standard tool calls, and diagnostic logging."""

from __future__ import annotations

import logging
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from app.llm import streaming
from app.llm.streaming import (
    REASONING_ONLY_RECOVERY_USER_MESSAGE,
    assign_tool_call_id,
    fallback_tool_call_id,
)
from app.search.base import SearchResult

pytestmark = pytest.mark.unit

NOTICE = "Error: This model finished reasoning without a visible answer."
LENGTH_NOTICE = "Error: This model used its output limit on reasoning and did not return an answer."
ERGO = "amazon/ergo-1.0"


class _Stream:
    def __init__(self, chunks):
        self._chunks = chunks

    def __iter__(self):
        return iter(self._chunks)


class _Client:
    def __init__(self, streams):
        self.streams = list(streams)
        self.calls = []
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self.create))

    def create(self, **kwargs):
        self.calls.append(kwargs)
        if not self.streams:
            raise AssertionError("unexpected extra completion")
        return self.streams.pop(0)


class _Search:
    def __init__(self) -> None:
        self.calls = 0

    def get_provider_name(self):
        return "brave"

    async def search(self, query: str, max_results: int = 5):
        self.calls += 1
        return [
            SearchResult(
                title="Review",
                url="https://example.com/review",
                snippet="A solid product.",
                source="brave",
            )
        ]


class _Limiter:
    cache = None

    async def acquire(self, provider_name: str = "default") -> str:
        return "lease-1"

    def release(self, provider_name: str = "default", token: str | None = None) -> None:
        return None

    def record_failure(self, provider_name: str, error_type: str = "error") -> None:
        return None

    def record_success(self, provider_name: str, response_time: float) -> None:
        return None


def _delta_chunk(
    content=None,
    tool_calls=None,
    finish_reason=None,
    reasoning=None,
):
    delta = SimpleNamespace(
        content=content,
        tool_calls=tool_calls,
        reasoning=reasoning,
        reasoning_content=None,
        reasoning_details=None,
        annotations=None,
    )
    choice = SimpleNamespace(
        delta=delta,
        finish_reason=finish_reason,
        message=None,
        reasoning_details=None,
        annotations=None,
    )
    return SimpleNamespace(choices=[choice], usage=None, annotations=None)


def _reasoning_only_stream(finish_reason: str = "stop"):
    return _Stream(
        [
            _delta_chunk(
                reasoning="I should fetch the remaining source before answering.",
                finish_reason=finish_reason,
            )
        ]
    )


def _text_stream(text: str):
    return _Stream([_delta_chunk(content=text, finish_reason="stop")])


def _tool_call(
    *,
    name: str = "search_web",
    arguments: str = '{"query":"best laptop 2026"}',
    call_id: str | None = "call_1",
    include_id: bool = True,
):
    payload = {
        "index": 0,
        "type": "function",
        "function": SimpleNamespace(name=name, arguments=arguments),
    }
    if include_id:
        payload["id"] = call_id
    return SimpleNamespace(**payload)


def _tool_call_stream(
    *, finish_reason: str = "tool_calls", call_id: str | None = "call_1", include_id: bool = True
):
    return _Stream(
        [
            _delta_chunk(
                tool_calls=[_tool_call(call_id=call_id, include_id=include_id)],
                finish_reason=finish_reason,
                reasoning="Searching for current reviews.",
            )
        ]
    )


def _run(client: _Client, search: _Search | None = None, **kwargs):
    defaults = {
        "prompt": "best laptop 2026",
        "model_id": ERGO,
        "_client": client,
        "enable_web_search": True,
        "search_provider": search or _Search(),
    }
    defaults.update(kwargs)
    with (
        patch("app.llm.streaming.require_configured_openrouter_api_key", return_value="sk-test"),
        patch("app.llm.streaming.get_rate_limiter", return_value=_Limiter()),
    ):
        return list(streaming.call_openrouter_streaming(**defaults))


def _visible_text(chunks) -> str:
    return "".join(c for c in chunks if isinstance(c, str))


def test_fallback_tool_call_id_is_deterministic_and_unique() -> None:
    first = fallback_tool_call_id(
        model_id=ERGO,
        iteration=1,
        index=0,
        name="fetch_url",
        arguments='{"url":"https://example.com"}',
        taken_ids=set(),
    )
    second = fallback_tool_call_id(
        model_id=ERGO,
        iteration=1,
        index=0,
        name="fetch_url",
        arguments='{"url":"https://example.com"}',
        taken_ids=set(),
    )
    collided = fallback_tool_call_id(
        model_id=ERGO,
        iteration=1,
        index=0,
        name="fetch_url",
        arguments='{"url":"https://example.com"}',
        taken_ids={first},
    )
    assert first == second
    assert first.startswith("call_fb_")
    assert collided != first
    assert collided.startswith(first)


def test_assign_tool_call_id_keeps_provider_id() -> None:
    tool_call = {"id": " call_keep ", "function": {"name": "search_web", "arguments": "{}"}}
    assigned = assign_tool_call_id(
        tool_call,
        model_id=ERGO,
        iteration=1,
        index=0,
        taken_ids=set(),
    )
    assert assigned == "call_keep"
    assert tool_call["id"] == "call_keep"


def test_reasoning_only_stop_after_tool_rounds_recovers_visible_answer() -> None:
    search = _Search()
    client = _Client(
        [
            _tool_call_stream(),
            _reasoning_only_stream("stop"),
            _text_stream("The recovered answer cites the Brave results."),
        ]
    )
    chunks = _run(client, search)
    text = _visible_text(chunks)

    assert search.calls == 1
    assert "The recovered answer cites the Brave results." in text
    assert NOTICE not in text
    assert len(client.calls) == 3
    recovery = client.calls[2]
    assert "tools" not in recovery
    assert recovery["messages"][-1] == {
        "role": "user",
        "content": REASONING_ONLY_RECOVERY_USER_MESSAGE,
    }
    assert any(msg.get("role") == "tool" for msg in recovery["messages"])


def test_recovery_success_logs_diagnostic_fields(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.WARNING, logger="app.llm.streaming")
    client = _Client(
        [
            _tool_call_stream(),
            _reasoning_only_stream("stop"),
            _text_stream("Recovered visible answer."),
        ]
    )
    _run(client)
    joined = " ".join(record.getMessage() for record in caplog.records)
    assert "reasoning_only recovery triggered" in joined
    assert "reasoning_only recovery succeeded" in joined
    assert f"model={ERGO}" in joined
    assert "answer_empty=False" in joined


def test_recovery_pass_empty_still_returns_reasoning_only_notice(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.WARNING, logger="app.llm.streaming")
    client = _Client(
        [
            _tool_call_stream(),
            _reasoning_only_stream("stop"),
            _reasoning_only_stream("stop"),
        ]
    )
    chunks = _run(client)
    text = _visible_text(chunks)

    assert NOTICE in text
    assert len(client.calls) == 3
    assert "tools" not in client.calls[2]
    joined = " ".join(record.getMessage() for record in caplog.records)
    assert "reasoning_only recovery triggered" in joined
    assert "reasoning_only recovery failed" in joined
    assert "reasoning_only_answer_notice fired" in joined
    assert f"model={ERGO}" in joined
    assert "answer_empty=True" in joined


def test_collected_tool_calls_execute_when_finish_reason_is_not_tool_calls() -> None:
    search = _Search()
    client = _Client(
        [
            _tool_call_stream(finish_reason="stop"),
            _text_stream("Answer after executing the collected search."),
        ]
    )
    chunks = _run(client, search)
    text = _visible_text(chunks)

    assert search.calls == 1
    assert "Answer after executing the collected search." in text
    assert NOTICE not in text
    assert len(client.calls) == 2


def test_tool_call_with_empty_id_gets_fallback_and_executes() -> None:
    search = _Search()
    client = _Client(
        [
            _tool_call_stream(call_id="", include_id=True),
            _text_stream("Answer after the empty-id search ran."),
        ]
    )
    chunks = _run(client, search)
    text = _visible_text(chunks)

    assert search.calls == 1
    assert "Answer after the empty-id search ran." in text
    continuation = client.calls[1]
    assistant_tool_messages = [
        msg
        for msg in continuation["messages"]
        if msg.get("role") == "assistant" and msg.get("tool_calls")
    ]
    assert assistant_tool_messages
    generated_id = assistant_tool_messages[0]["tool_calls"][0]["id"]
    assert generated_id.startswith("call_fb_")
    tool_results = [msg for msg in continuation["messages"] if msg.get("role") == "tool"]
    assert tool_results
    assert tool_results[0]["tool_call_id"] == generated_id


def test_tool_call_with_missing_id_gets_fallback_and_executes() -> None:
    search = _Search()
    client = _Client(
        [
            _tool_call_stream(include_id=False),
            _text_stream("Answer after the missing-id search ran."),
        ]
    )
    chunks = _run(client, search)
    text = _visible_text(chunks)

    assert search.calls == 1
    assert "Answer after the missing-id search ran." in text
    continuation = client.calls[1]
    generated_id = next(
        msg["tool_calls"][0]["id"]
        for msg in continuation["messages"]
        if msg.get("role") == "assistant" and msg.get("tool_calls")
    )
    assert generated_id.startswith("call_fb_")


def test_repetition_stop_does_not_trigger_recovery_pass() -> None:
    repeating = "repeat this visible answer now " * 40
    client = _Client(
        [
            _Stream(
                [
                    _delta_chunk(reasoning="Looping instead of answering."),
                    _delta_chunk(content=repeating, finish_reason="stop"),
                ]
            )
        ]
    )
    chunks = _run(
        client,
        enable_web_search=False,
        search_provider=None,
    )
    text = _visible_text(chunks)

    assert "detected repetitive content" in text
    assert NOTICE not in text
    assert len(client.calls) == 1
    assert all(
        REASONING_ONLY_RECOVERY_USER_MESSAGE not in str(call.get("messages"))
        for call in client.calls
    )


def test_length_cutoff_does_not_trigger_recovery_pass() -> None:
    client = _Client([_reasoning_only_stream("length")])
    chunks = _run(
        client,
        enable_web_search=False,
        search_provider=None,
    )
    text = _visible_text(chunks)

    assert LENGTH_NOTICE in text
    assert NOTICE not in text
    assert len(client.calls) == 1
