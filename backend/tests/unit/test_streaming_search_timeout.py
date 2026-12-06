"""Web search timeouts must surface as a timeout, not UnboundLocalError."""

import asyncio
import json
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from app.search.base import SearchResult

pytestmark = pytest.mark.unit


class _Stream:
    def __init__(self, chunks: list[SimpleNamespace]) -> None:
        self._chunks = chunks

    def __iter__(self):
        return iter(self._chunks)


class _Client:
    def __init__(self, streams: list[_Stream]) -> None:
        self.streams = streams
        self.calls: list[dict] = []
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self.create))

    def create(self, **kwargs):
        self.calls.append(kwargs)
        if not self.streams:
            raise AssertionError("unexpected extra completion")
        return self.streams.pop(0)


class _Limiter:
    cache = None

    def __init__(self) -> None:
        self.acquires = 0
        self.releases = 0

    async def acquire(self, provider_name: str) -> None:
        self.acquires += 1

    def release(self, provider_name: str) -> None:
        self.releases += 1


class _HangingSearch:
    def __init__(self, delay: float) -> None:
        self.delay = delay
        self.calls = 0

    def get_provider_name(self) -> str:
        return "brave"

    async def search(self, query: str, max_results: int = 5) -> list[SearchResult]:
        self.calls += 1
        await asyncio.sleep(self.delay)
        return [
            SearchResult(
                title="Weather",
                url="https://example.com/weather",
                snippet="Sunny",
                source="brave",
            )
        ]


def _chunk(content: str | None, finish: str | None = None) -> SimpleNamespace:
    delta = SimpleNamespace(content=content, tool_calls=None)
    choice = SimpleNamespace(delta=delta, finish_reason=finish, message=None)
    return SimpleNamespace(choices=[choice], usage=None)


def _chunks_for(text: str) -> _Stream:
    return _Stream([_chunk(text, finish="stop")])


@pytest.mark.timeout(10)
def test_search_timeout_surfaces_timeout_and_ends_the_stream(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.llm import streaming

    monkeypatch.setattr(streaming, "WEB_SEARCH_KEEPALIVE_SECONDS", 0.02)
    monkeypatch.setattr(streaming, "WEB_SEARCH_TIMEOUT_SECONDS", 0.05)

    markup = (
        "Checking the forecast.\n"
        '<tool_call>{"name":"search_web","arguments":{"query":"weather today"}}</tool_call>\n'
    )
    client = _Client(
        [
            _chunks_for(markup),
            _chunks_for("I could not retrieve live weather."),
        ]
    )
    search = _HangingSearch(delay=0.6)
    limiter = _Limiter()

    with (
        patch(
            "app.llm.streaming.require_configured_openrouter_api_key",
            return_value="sk-test",
        ),
        patch("app.llm.streaming.get_rate_limiter", return_value=limiter),
    ):
        chunks = list(
            streaming.call_openrouter_streaming(
                prompt="What is the weather today?",
                model_id="deepseek/deepseek-v4.1-flash-1017",
                enable_web_search=True,
                search_provider=search,
                _client=client,
            )
        )

    text = "".join(chunk for chunk in chunks if isinstance(chunk, str))
    assert "I could not retrieve live weather." in text
    assert "search_exec_error" not in text
    assert "UnboundLocal" not in text
    assert search.calls == 1
    assert len(client.calls) == 2

    follow_up = json.dumps(client.calls[1]["messages"])
    assert "Search timed out" in follow_up
    assert "SEARCH FAILED" in follow_up
    assert "search_exec_error" not in follow_up
    assert "cannot access local variable" not in follow_up
    assert limiter.acquires == 1
