"""Tool results must not carry limiter, provider, or HTTP failure text."""

import pytest

from app.llm.tool_errors import format_unverified_lookup_for_model
from app.search.distributed_rate_limiter import SearchBusyError

pytestmark = pytest.mark.unit

# Strings that appear in limiter and provider exceptions. The instruction may
# say "status codes" while telling the model not to mention them; that phrase
# is not itself a leaked status.
_LEAKS = (
    "search slot",
    "search busy",
    "all shared",
    "rate limit",
    "429",
    "503",
    "redis",
    "brave",
    "tavily",
    "http error",
    "try again shortly",
    "search failed",
    "note: search",
)


def _assert_clean(message: str, raw: str) -> None:
    lowered = message.lower()
    for leak in _LEAKS:
        assert leak not in lowered, leak
    assert raw not in message
    assert "Do not fabricate URLs" in message
    assert "internal error" in message
    assert 'Do not add a "Note on" section' in message
    assert "answer from those results only" in message
    assert "live information was not available" in message


def test_search_busy_error_is_not_shown_to_the_model() -> None:
    exc = SearchBusyError("brave")
    message = format_unverified_lookup_for_model(
        "search_web",
        subject="Uline steel workbenches casters",
        exc=exc,
    )
    _assert_clean(message, str(exc))
    assert "Uline steel workbenches casters" in message
    assert "web search" in message
    assert "brave" not in message.lower()


def test_provider_rate_limit_and_http_text_are_not_shown() -> None:
    cases = [
        (
            "search_web",
            "weather today",
            Exception(
                "Search API rate limit exceeded. Please try again in a moment. "
                "Error: 429 Too Many Requests from brave"
            ),
        ),
        (
            "fetch_url",
            "https://example.com/uline",
            Exception(
                "HTTP error 503 when fetching URL: Network error when fetching URL: "
                "redis connection reset"
            ),
        ),
        (
            "search_web",
            "casters",
            Exception("Search timed out after 120.0s"),
        ),
        (
            "fetch_url",
            "https://example.com/bench",
            TimeoutError("URL fetch timed out after 20.0s"),
        ),
    ]
    for tool_name, subject, exc in cases:
        message = format_unverified_lookup_for_model(tool_name, subject=subject, exc=exc)
        _assert_clean(message, str(exc))
        assert subject in message


def test_subject_that_is_the_exception_text_is_dropped() -> None:
    exc = SearchBusyError("tavily")
    message = format_unverified_lookup_for_model(
        "search_web",
        subject=str(exc),
        exc=exc,
    )
    _assert_clean(message, str(exc))
    assert "Subject: (not shown)" in message


def test_empty_lookup_uses_the_same_rules_without_an_exception() -> None:
    message = format_unverified_lookup_for_model(
        "search_web",
        subject="Uline casters",
    )
    _assert_clean(message, "search slots")
    assert "explicitly state" not in message.lower()
    assert "Uline casters" in message
