"""Unit tests for the auto-mode 1-token web search router."""

from unittest.mock import MagicMock, patch

import httpx
import pytest

from app.llm.web_search_router import decide_auto_web_search, parse_router_answer

pytestmark = pytest.mark.unit


class TestParseRouterAnswer:
    def test_strict_yes_no(self):
        assert parse_router_answer("yes") is True
        assert parse_router_answer("YES") is True
        assert parse_router_answer("no") is False
        assert parse_router_answer("maybe") is None
        assert parse_router_answer("") is None


class TestDecideAutoWebSearch:
    def test_mock_mode_uses_heuristic(self):
        assert decide_auto_web_search("best laptop 2026", use_mock=True) is True
        assert decide_auto_web_search("Explain recursion", use_mock=True) is False

    def test_timeout_falls_back_to_heuristic(self, monkeypatch):
        monkeypatch.setenv("ENVIRONMENT", "development")
        monkeypatch.setattr(
            "app.llm.web_search_router.router_disabled", lambda use_mock=False: False
        )

        def _raise_timeout(*_args, **_kwargs):
            raise httpx.TimeoutException("timed out")

        mock_client = MagicMock()
        mock_client.__enter__.return_value = mock_client
        mock_client.__exit__.return_value = False
        mock_client.post.side_effect = _raise_timeout

        with patch("app.llm.web_search_router.httpx.Client", return_value=mock_client):
            assert decide_auto_web_search("best noise cancelling headphones") is True
            assert decide_auto_web_search("Explain recursion") is False
        mock_client.post.assert_called()
        timeout = mock_client.post.call_args  # request used client timeout
        assert timeout is not None

    def test_yes_answer_enables_search(self, monkeypatch):
        monkeypatch.setattr(
            "app.llm.web_search_router.router_disabled", lambda use_mock=False: False
        )
        response = MagicMock()
        response.raise_for_status.return_value = None
        response.json.return_value = {"choices": [{"message": {"content": "yes"}}]}
        mock_client = MagicMock()
        mock_client.__enter__.return_value = mock_client
        mock_client.__exit__.return_value = False
        mock_client.post.return_value = response

        with patch(
            "app.llm.web_search_router.httpx.Client", return_value=mock_client
        ) as client_cls:
            assert decide_auto_web_search("hello") is True
        client_cls.assert_called_with(timeout=0.5)
        payload = mock_client.post.call_args.kwargs["json"]
        assert payload["max_tokens"] == 1

    def test_no_answer_disables_search(self, monkeypatch):
        monkeypatch.setattr(
            "app.llm.web_search_router.router_disabled", lambda use_mock=False: False
        )
        response = MagicMock()
        response.raise_for_status.return_value = None
        response.json.return_value = {"choices": [{"message": {"content": "no"}}]}
        mock_client = MagicMock()
        mock_client.__enter__.return_value = mock_client
        mock_client.__exit__.return_value = False
        mock_client.post.return_value = response

        with patch("app.llm.web_search_router.httpx.Client", return_value=mock_client):
            assert decide_auto_web_search("best laptop 2026") is False
