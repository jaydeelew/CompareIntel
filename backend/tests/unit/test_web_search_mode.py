"""Unit tests for web_search_mode resolution, heuristics, and citation parsing."""

import pytest
from pydantic import ValidationError

from app.llm.streaming import WEB_SEARCH_TOOL, is_time_sensitive_query
from app.llm.web_search import (
    comparison_needs_plugin_router,
    extract_url_citations,
    model_has_native_web_search,
    model_is_image_generation,
    model_supports_tool_web_search,
    resolve_web_search_mode,
    should_search_web,
)
from app.routers.api.core import CompareRequest

pytestmark = pytest.mark.unit


class TestResolveWebSearchMode:
    def test_explicit_mode_wins(self):
        assert resolve_web_search_mode("always_on", False) == "always_on"
        assert resolve_web_search_mode("off", True) == "off"
        assert resolve_web_search_mode("auto", False) == "auto"

    def test_legacy_true_maps_to_auto(self):
        assert resolve_web_search_mode(None, True) == "auto"

    def test_legacy_false_or_omitted_maps_to_off(self):
        assert resolve_web_search_mode(None, False) == "off"
        assert resolve_web_search_mode(None, None) == "off"


class TestCompareRequestCompat:
    def test_omitted_fields_stay_off_for_legacy_clients(self):
        req = CompareRequest(input_data="hello", models=["openai/gpt-4o-mini"])
        assert req.enable_web_search is False
        assert req.web_search_mode == "off"

    def test_legacy_true_enables_auto(self):
        req = CompareRequest(
            input_data="hello",
            models=["openai/gpt-4o-mini"],
            enable_web_search=True,
        )
        assert req.web_search_mode == "auto"
        assert req.enable_web_search is True

    def test_explicit_always_on(self):
        req = CompareRequest(
            input_data="hello",
            models=["openai/gpt-4o-mini"],
            web_search_mode="always_on",
        )
        assert req.web_search_mode == "always_on"
        assert req.enable_web_search is True

    def test_invalid_mode_rejected(self):
        with pytest.raises(ValidationError):
            CompareRequest(
                input_data="hello",
                models=["openai/gpt-4o-mini"],
                web_search_mode="sometimes",
            )


class TestSearchHeuristics:
    def test_time_sensitive_still_matches(self):
        assert is_time_sensitive_query("What is the weather today?")
        assert should_search_web("What is the weather today?")

    def test_reviews_comparisons_and_docs_match(self):
        assert should_search_web("best laptop for college 2026")
        assert should_search_web("iPhone vs Pixel camera comparison")
        assert should_search_web("recommend a Python library for HTTP")
        assert should_search_web("FastAPI docs for dependency injection")
        assert should_search_web("product reviews for Sony WH-1000XM5")

    def test_timeless_prompt_does_not_match(self):
        assert should_search_web("Explain recursion with a short example") is False

    def test_tool_description_mentions_reviews_and_docs(self):
        description = WEB_SEARCH_TOOL["function"]["description"].lower()
        assert "product reviews" in description
        assert "comparisons" in description
        assert "api docs" in description


class TestModelCapabilities:
    def test_tool_capable_registry_model(self):
        assert model_supports_tool_web_search("openai/gpt-4o-mini") is True

    def test_image_model_skips_search(self):
        assert model_is_image_generation("black-forest-labs/flux-3-1-image") is True

    def test_native_search_detects_openai(self):
        assert model_has_native_web_search("openai/gpt-4o-mini") is True

    def test_router_only_when_non_tool_text_model_selected(self):
        assert comparison_needs_plugin_router(["openai/gpt-4o-mini"], "auto") is False
        assert (
            comparison_needs_plugin_router(["openai/gpt-4o-mini", "cohere/command-a"], "auto")
            is True
        )
        assert comparison_needs_plugin_router(["cohere/command-a"], "always_on") is False
        assert comparison_needs_plugin_router(["black-forest-labs/flux-3-1-image"], "auto") is False


class TestCitationParsing:
    def test_parses_openrouter_url_citation_annotations(self):
        payload = {
            "choices": [
                {
                    "message": {
                        "annotations": [
                            {
                                "type": "url_citation",
                                "url_citation": {
                                    "url": "https://www.example.com/review",
                                    "title": "Example Review",
                                },
                            }
                        ]
                    }
                }
            ]
        }
        sources = extract_url_citations(payload)
        assert len(sources) == 1
        assert sources[0]["url"] == "https://www.example.com/review"
        assert sources[0]["title"] == "Example Review"
        assert sources[0]["domain"] == "example.com"
        assert sources[0]["provider"] == "openrouter_web"
        assert sources[0]["searched_at"].endswith("Z")
