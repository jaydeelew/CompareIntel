"""Web search timeouts must surface as a timeout, not UnboundLocalError."""

import asyncio
import json
import logging
import time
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
        self.failures: list[str] = []
        self.tokens: list[str | None] = []

    async def acquire(self, provider_name: str = "default") -> str:
        self.acquires += 1
        return f"lease-{self.acquires}"

    def release(self, provider_name: str = "default", token: str | None = None) -> None:
        self.releases += 1
        self.tokens.append(token)

    def record_failure(self, provider_name: str, error_type: str = "error") -> None:
        self.failures.append(error_type)

    def record_success(self, provider_name: str, response_time: float) -> None:
        return None


class _HangingSearch:
    def __init__(self, delay: float) -> None:
        self.delay = delay
        self.calls = 0
        self.cancelled = False

    def get_provider_name(self) -> str:
        return "brave"

    async def search(self, query: str, max_results: int = 5) -> list[SearchResult]:
        self.calls += 1
        try:
            await asyncio.sleep(self.delay)
        except asyncio.CancelledError:
            self.cancelled = True
            raise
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
    search = _HangingSearch(delay=30.0)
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
    assert "No verified information was returned" in follow_up
    assert "Do not fabricate URLs" in follow_up
    assert "internal error" in follow_up
    assert "live information was not available" in follow_up
    assert "Search timed out" not in follow_up
    assert "SEARCH FAILED" not in follow_up
    assert "search slots" not in follow_up.lower()
    assert "search_exec_error" not in follow_up
    assert "cannot access local variable" not in follow_up
    assert limiter.acquires == 1
    assert limiter.releases == 1
    assert limiter.tokens == ["lease-1"]
    assert search.cancelled is True
    assert limiter.failures == []


class _BusyLimiter(_Limiter):
    async def acquire(self, provider_name: str = "default") -> str:
        self.acquires += 1
        from app.search.distributed_rate_limiter import SearchBusyError

        raise SearchBusyError(provider_name)


class _SlowSlotLimiter(_Limiter):
    """Hold the caller in acquire() longer than the fetch timeout."""

    def __init__(self, delay: float) -> None:
        super().__init__()
        self.delay = delay

    async def acquire(self, provider_name: str = "default") -> str:
        await asyncio.sleep(self.delay)
        return await super().acquire(provider_name)


class _ExplodingSearch:
    def get_provider_name(self) -> str:
        return "brave"

    async def search(self, query: str, max_results: int = 5) -> list[SearchResult]:
        raise RuntimeError("provider blew up")


def _streaming_records(caplog: pytest.LogCaptureFixture) -> list[logging.LogRecord]:
    return [record for record in caplog.records if record.name == "app.llm.streaming"]


@pytest.mark.timeout(10)
def test_search_busy_does_not_count_as_provider_failure(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.WARNING, logger="app.llm.streaming")
    from app.llm import streaming

    markup = (
        "Checking the forecast.\n"
        '<tool_call>{"name":"search_web","arguments":{"query":"weather today"}}</tool_call>\n'
    )
    client = _Client(
        [
            _chunks_for(markup),
            _chunks_for("Live information was not available."),
        ]
    )
    search = _HangingSearch(delay=30.0)
    limiter = _BusyLimiter()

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
    assert "Live information was not available." in text
    follow_up = json.dumps(client.calls[1]["messages"])
    assert "No verified information was returned" in follow_up
    assert "Do not fabricate URLs" in follow_up
    assert 'Do not add a \\"Note on\\" section' in follow_up
    assert "internal error" in follow_up
    assert "Search busy" not in follow_up
    assert "search slots" not in follow_up.lower()
    assert "brave" not in follow_up.lower()
    assert "rate limit" not in follow_up.lower()
    assert "429" not in follow_up
    assert "SEARCH FAILED" not in follow_up
    assert "NOTE:" not in follow_up
    assert limiter.failures == []
    assert search.calls == 0
    assert limiter.releases == 0
    records = _streaming_records(caplog)
    assert any(record.levelno == logging.WARNING for record in records)
    assert not any(record.levelno >= logging.ERROR for record in records)


@pytest.mark.timeout(10)
def test_unexpected_search_exception_still_logs_an_error(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    from app.llm import streaming

    caplog.set_level(logging.WARNING, logger="app.llm.streaming")
    markup = (
        "Checking the forecast.\n"
        '<tool_call>{"name":"search_web","arguments":{"query":"weather today"}}</tool_call>\n'
    )
    client = _Client(
        [
            _chunks_for(markup),
            _chunks_for("Live information was not available."),
        ]
    )
    limiter = _Limiter()

    with (
        patch(
            "app.llm.streaming.require_configured_openrouter_api_key",
            return_value="sk-test",
        ),
        patch("app.llm.streaming.get_rate_limiter", return_value=limiter),
    ):
        list(
            streaming.call_openrouter_streaming(
                prompt="What is the weather today?",
                model_id="deepseek/deepseek-v4.1-flash-1017",
                enable_web_search=True,
                search_provider=_ExplodingSearch(),
                _client=client,
            )
        )

    errors = [
        record
        for record in _streaming_records(caplog)
        if record.levelno >= logging.ERROR and "provider blew up" in record.getMessage()
    ]
    assert errors
    assert all(record.exc_info for record in errors)


@pytest.mark.timeout(10)
def test_fetch_timeout_binds_the_error_and_cancels(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.WARNING, logger="app.llm.streaming")
    from app.llm import streaming

    monkeypatch.setattr(streaming, "WEB_FETCH_KEEPALIVE_SECONDS", 0.02)
    monkeypatch.setattr(streaming, "WEB_FETCH_TIMEOUT_SECONDS", 0.05)

    state = {"cancelled": False, "calls": 0}

    async def hang(url: str, max_length: int = 10000) -> str:
        state["calls"] += 1
        try:
            await asyncio.sleep(30)
        except asyncio.CancelledError:
            state["cancelled"] = True
            raise
        return "page"

    monkeypatch.setattr(streaming, "fetch_url_content", hang)

    markup = (
        "Opening the page.\n"
        '<tool_call>{"name":"fetch_url","arguments":{"url":"https://example.com/weather"}}</tool_call>\n'
    )
    client = _Client(
        [
            _chunks_for(markup),
            _chunks_for("I could not open that page."),
        ]
    )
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
                prompt="Read https://example.com/weather",
                model_id="deepseek/deepseek-v4.1-flash-1017",
                enable_web_search=True,
                search_provider=_HangingSearch(delay=30.0),
                _client=client,
            )
        )

    text = "".join(chunk for chunk in chunks if isinstance(chunk, str))
    assert "I could not open that page." in text
    follow_up = json.dumps(client.calls[1]["messages"])
    assert "No verified information was returned for this page fetch" in follow_up
    assert "Do not fabricate URLs" in follow_up
    assert "internal error" in follow_up
    assert "URL fetch timed out" not in follow_up
    assert "search slots" not in follow_up.lower()
    assert "fetch_exec_error" not in follow_up
    assert "cannot access local variable" not in follow_up
    assert "UnboundLocal" not in text
    assert state["calls"] == 1
    assert state["cancelled"] is True
    assert limiter.releases == 1
    assert limiter.failures == []
    timeout_warnings = [
        record
        for record in _streaming_records(caplog)
        if record.levelno == logging.WARNING
        and "url fetch timed out" in record.getMessage().lower()
    ]
    assert len(timeout_warnings) == 1
    assert not any(record.levelno >= logging.ERROR for record in _streaming_records(caplog))


@pytest.mark.timeout(10)
def test_fetch_timeout_starts_after_the_limiter_slot(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """A slot wait longer than WEB_FETCH_TIMEOUT_SECONDS must not abort the fetch."""
    from app.llm import streaming

    caplog.set_level(logging.INFO, logger="app.llm.streaming")
    slot_delay = 0.25
    monkeypatch.setattr(streaming, "WEB_FETCH_KEEPALIVE_SECONDS", 0.02)
    monkeypatch.setattr(streaming, "WEB_FETCH_TIMEOUT_SECONDS", 0.08)

    state = {"calls": 0}

    async def quick(url: str, max_length: int = 10000) -> str:
        state["calls"] += 1
        return "fetched page body"

    monkeypatch.setattr(streaming, "fetch_url_content", quick)

    markup = (
        "Opening the page.\n"
        '<tool_call>{"name":"fetch_url","arguments":{"url":"https://example.com/weather"}}</tool_call>\n'
    )
    client = _Client(
        [
            _chunks_for(markup),
            _chunks_for("The page says it is sunny."),
        ]
    )
    limiter = _SlowSlotLimiter(slot_delay)
    started = time.monotonic()

    with (
        patch(
            "app.llm.streaming.require_configured_openrouter_api_key",
            return_value="sk-test",
        ),
        patch("app.llm.streaming.get_rate_limiter", return_value=limiter),
    ):
        list(
            streaming.call_openrouter_streaming(
                prompt="Read https://example.com/weather",
                model_id="deepseek/deepseek-v4.1-flash-1017",
                enable_web_search=True,
                search_provider=_HangingSearch(delay=30.0),
                _client=client,
            )
        )

    elapsed = time.monotonic() - started
    follow_up = json.dumps(client.calls[1]["messages"])
    assert state["calls"] == 1
    assert elapsed >= slot_delay
    assert "fetched page body" in follow_up
    assert "No verified information was returned" not in follow_up
    assert "URL fetch timed out" not in follow_up
    slot_logs = [
        record
        for record in _streaming_records(caplog)
        if record.levelno == logging.INFO and "limiter slot acquired after" in record.getMessage()
    ]
    assert len(slot_logs) == 1
    assert limiter.releases == 1


@pytest.mark.timeout(10)
def test_fetch_timeout_excludes_slot_wait_then_cancels_the_fetch(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    from app.llm import streaming

    caplog.set_level(logging.INFO, logger="app.llm.streaming")
    slot_delay = 0.2
    monkeypatch.setattr(streaming, "WEB_FETCH_KEEPALIVE_SECONDS", 0.02)
    monkeypatch.setattr(streaming, "WEB_FETCH_TIMEOUT_SECONDS", 0.08)

    state = {"calls": 0, "cancelled": False, "started": 0.0}

    async def hang(url: str, max_length: int = 10000) -> str:
        state["calls"] += 1
        state["started"] = time.monotonic()
        try:
            await asyncio.sleep(30)
        except asyncio.CancelledError:
            state["cancelled"] = True
            raise
        return "page"

    monkeypatch.setattr(streaming, "fetch_url_content", hang)

    markup = (
        "Opening the page.\n"
        '<tool_call>{"name":"fetch_url","arguments":{"url":"https://example.com/weather"}}</tool_call>\n'
    )
    client = _Client(
        [
            _chunks_for(markup),
            _chunks_for("I could not open that page."),
        ]
    )
    limiter = _SlowSlotLimiter(slot_delay)
    started = time.monotonic()

    with (
        patch(
            "app.llm.streaming.require_configured_openrouter_api_key",
            return_value="sk-test",
        ),
        patch("app.llm.streaming.get_rate_limiter", return_value=limiter),
    ):
        list(
            streaming.call_openrouter_streaming(
                prompt="Read https://example.com/weather",
                model_id="deepseek/deepseek-v4.1-flash-1017",
                enable_web_search=True,
                search_provider=_HangingSearch(delay=30.0),
                _client=client,
            )
        )

    assert state["calls"] == 1
    assert state["cancelled"] is True
    assert state["started"] - started >= slot_delay - 0.05
    assert time.monotonic() - state["started"] < 1.0
    timeout_warnings = [
        record
        for record in _streaming_records(caplog)
        if record.levelno == logging.WARNING
        and "url fetch timed out" in record.getMessage().lower()
    ]
    assert len(timeout_warnings) == 1
    assert limiter.releases == 1


@pytest.mark.timeout(10)
def test_fetch_http_error_is_not_copied_into_the_tool_result(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.WARNING, logger="app.llm.streaming")
    from app.llm import streaming

    async def explode(url: str, max_length: int = 10000) -> str:
        raise Exception(
            "HTTP error 503 when fetching URL: Search busy for brave: "
            "all shared search slots are in use. redis limiter"
        )

    monkeypatch.setattr(streaming, "fetch_url_content", explode)

    markup = (
        "Opening the page.\n"
        '<tool_call>{"name":"fetch_url","arguments":{"url":"https://example.com/uline"}}</tool_call>\n'
    )
    client = _Client(
        [
            _chunks_for(markup),
            _chunks_for("Live information was not available."),
        ]
    )
    limiter = _Limiter()

    with (
        patch(
            "app.llm.streaming.require_configured_openrouter_api_key",
            return_value="sk-test",
        ),
        patch("app.llm.streaming.get_rate_limiter", return_value=limiter),
    ):
        list(
            streaming.call_openrouter_streaming(
                prompt="Read https://example.com/uline",
                model_id="deepseek/deepseek-v4.1-flash-1017",
                enable_web_search=True,
                search_provider=_HangingSearch(delay=30.0),
                _client=client,
            )
        )

    follow_up = json.dumps(client.calls[1]["messages"])
    lowered = follow_up.lower()
    assert "https://example.com/uline" in follow_up
    assert "No verified information was returned for this page fetch" in follow_up
    assert "Do not quote, paraphrase, or describe an internal error" in follow_up
    assert "503" not in follow_up
    assert "search slots" not in lowered
    assert "search busy" not in lowered
    assert "brave" not in lowered
    assert "redis" not in lowered
    assert "rate limit" not in lowered
    assert limiter.releases == 1
    assert limiter.failures == []
    errors = [record for record in _streaming_records(caplog) if record.levelno >= logging.ERROR]
    assert errors
    assert all(record.exc_info for record in errors)
