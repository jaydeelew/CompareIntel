"""History persistence for web search metadata."""

import json

import pytest

from app.models import Conversation, ConversationMessage
from app.routers.api.conversations import _parse_search_metadata

pytestmark = pytest.mark.unit


def test_parse_search_metadata_round_trip():
    payload = {
        "queries": ["best laptop 2026"],
        "sources": [
            {
                "title": "Review",
                "url": "https://example.com/review",
                "domain": "example.com",
                "searched_at": "2026-12-22T00:00:00Z",
                "provider": "brave",
            }
        ],
        "searched_at": "2026-12-22T00:00:00Z",
        "provider": "brave",
    }
    parsed = _parse_search_metadata(json.dumps(payload))
    assert parsed["sources"][0]["domain"] == "example.com"
    assert parsed["searched_at"] == "2026-12-22T00:00:00Z"


def test_models_expose_search_columns():
    assert hasattr(Conversation, "composer_web_search_mode")
    assert hasattr(ConversationMessage, "search_metadata")
