"""Streaming tests for search modes, plugin fallback, SSE metadata, and iteration cap."""

from types import SimpleNamespace
from unittest.mock import patch

import pytest

from app.llm import streaming
from app.llm.streaming import MAX_TOOL_CALL_ITERATIONS
from app.search.base import SearchResult

pytestmark = pytest.mark.unit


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
        if not self.streams:
            raise AssertionError("unexpected extra completion")
        return self.streams.pop(0)


def _delta_chunk(content=None, tool_calls=None, finish_reason=None, annotations=None):
    delta = SimpleNamespace(
        content=content,
        tool_calls=tool_calls,
        reasoning=None,
        reasoning_content=None,
        reasoning_details=None,
        annotations=annotations,
    )
    choice = SimpleNamespace(
        delta=delta,
        finish_reason=finish_reason,
        message=None,
        reasoning_details=None,
        annotations=annotations,
    )
    return SimpleNamespace(choices=[choice], usage=None, annotations=annotations)


def _text_stream(text: str, annotations=None):
    return _Stream(
        [
            _delta_chunk(content=text, finish_reason="stop", annotations=annotations),
        ]
    )


def _tool_call_stream(query: str, call_id: str = "call_1"):
    tool_call = SimpleNamespace(
        index=0,
        id=call_id,
        type="function",
        function=SimpleNamespace(name="search_web", arguments=f'{{"query":"{query}"}}'),
    )
    return _Stream(
        [
            _delta_chunk(tool_calls=[tool_call], finish_reason="tool_calls"),
        ]
    )


class _Search:
    def get_provider_name(self):
        return "brave"

    async def search(self, query: str, max_results: int = 5):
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


def _run(**kwargs):
    defaults = {
        "prompt": "best laptop 2026",
        "model_id": "deepseek/deepseek-v4.1-flash-1017",
        "_client": kwargs.pop("_client"),
    }
    defaults.update(kwargs)
    with (
        patch("app.llm.streaming.require_configured_openrouter_api_key", return_value="sk-test"),
        patch("app.llm.streaming.get_rate_limiter", return_value=_Limiter()),
    ):
        return list(streaming.call_openrouter_streaming(**defaults))


class TestToolModes:
    def test_off_does_not_attach_tools(self):
        client = _Client([_text_stream("No search.")])
        chunks = _run(
            _client=client,
            enable_web_search=False,
            web_search_mode="off",
            search_provider=_Search(),
        )
        assert "tools" not in client.calls[0]
        assert not any(isinstance(c, dict) and c.get("type") == "search_status" for c in chunks)

    def test_auto_attaches_tools_without_forcing_search(self):
        client = _Client([_text_stream("I already know this.")])
        _run(
            _client=client,
            web_search_mode="auto",
            enable_web_search=True,
            search_provider=_Search(),
        )
        assert client.calls[0]["tools"]
        system = client.calls[0]["messages"][0]["content"]
        assert "Search the web with search_web before answering" not in system

    def test_always_on_nudges_model_to_search(self):
        client = _Client([_text_stream("Searching first.")])
        _run(
            _client=client,
            web_search_mode="always_on",
            enable_web_search=True,
            search_provider=_Search(),
        )
        system = client.calls[0]["messages"][0]["content"]
        assert "Search the web with search_web before answering this question." in system

    def test_legacy_enable_web_search_still_attaches_tools(self):
        client = _Client([_text_stream("Legacy path.")])
        _run(
            _client=client,
            enable_web_search=True,
            search_provider=_Search(),
        )
        assert client.calls[0]["tools"]


class TestSearchEventsAndCap:
    def test_emits_status_and_metadata_for_brave_search(self):
        client = _Client(
            [
                _tool_call_stream("best laptop 2026"),
                _text_stream("Here is a cited review."),
            ]
        )
        chunks = _run(
            _client=client,
            enable_web_search=True,
            search_provider=_Search(),
        )
        statuses = [c for c in chunks if isinstance(c, dict) and c.get("type") == "search_status"]
        metadata = [c for c in chunks if isinstance(c, dict) and c.get("type") == "search_metadata"]
        assert any(s.get("query") == "best laptop 2026" for s in statuses)
        assert metadata
        assert metadata[0]["provider"] == "brave"
        assert metadata[0]["sources"][0]["url"] == "https://example.com/review"
        assert metadata[0]["sources"][0]["domain"] == "example.com"
        assert metadata[0]["searched_at"].endswith("Z")

    def test_iteration_cap_is_three(self):
        assert MAX_TOOL_CALL_ITERATIONS == 3
        streams = [_tool_call_stream(f"query {i}", call_id=f"call_{i}") for i in range(4)]
        streams.append(_text_stream("Final answer after cap."))
        client = _Client(streams)
        chunks = _run(
            _client=client,
            enable_web_search=True,
            search_provider=_Search(),
        )
        text = "".join(c for c in chunks if isinstance(c, str))
        assert "Final answer after cap." in text
        # Initial call + 3 tool iterations + forced completion without tools.
        assert len(client.calls) <= 5


class TestPluginFallback:
    def test_plugin_enabled_for_non_tool_model(self):
        annotations = [
            {
                "type": "url_citation",
                "url_citation": {
                    "url": "https://docs.example.com/api",
                    "title": "API Docs",
                },
            }
        ]
        client = _Client([_text_stream("See the docs.", annotations=annotations)])
        chunks = _run(
            prompt="FastAPI docs for routing",
            model_id="cohere/command-a",
            _client=client,
            web_search_mode="always_on",
            plugin_search_enabled=True,
        )
        extra = client.calls[0].get("extra_body") or {}
        assert extra.get("plugins") == [{"id": "web"}]
        assert "tools" not in client.calls[0]
        metadata = [c for c in chunks if isinstance(c, dict) and c.get("type") == "search_metadata"]
        assert metadata
        assert metadata[0]["provider"] == "openrouter_web"
        assert metadata[0]["sources"][0]["url"] == "https://docs.example.com/api"

    def test_native_plugin_labels_provider_native(self):
        chunks = _run(
            prompt="latest OpenAI news",
            model_id="openai/gpt-4o-mini",
            _client=_Client([_text_stream("Native search answer.")]),
            web_search_mode="always_on",
            plugin_search_enabled=True,
        )
        metadata = [c for c in chunks if isinstance(c, dict) and c.get("type") == "search_metadata"]
        assert metadata
        assert metadata[0]["provider"] == "native"

    def test_image_model_skips_plugin_and_tools(self):
        client = _Client([_text_stream("image")])
        _run(
            prompt="draw a cat",
            model_id="black-forest-labs/flux-3-1-image",
            _client=client,
            web_search_mode="always_on",
            enable_web_search=True,
            plugin_search_enabled=True,
            search_provider=_Search(),
            is_image_generation=True,
        )
        assert "tools" not in client.calls[0]
        extra = client.calls[0].get("extra_body") or {}
        assert "plugins" not in extra
