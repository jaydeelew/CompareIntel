"""Anonymous access and 1K cap for google/gemini-3.1-flash-lite-image."""

from decimal import Decimal
from unittest.mock import patch

import pytest

from app.llm.registry import enforce_unregistered_image_resolution
from app.spend_cap import SpendCheckResult

pytestmark = pytest.mark.unit

LITE = "google/gemini-3.1-flash-lite-image"
SIBLING_UNREGISTERED = "google/gemini-2.5-flash-image"
SIBLING_FREE = "google/gemini-3.1-flash-image"


def test_unregistered_cap_rejects_sizes_above_1k():
    for size in ("2K", "4K", "2k", " 4k "):
        _config, error = enforce_unregistered_image_resolution(
            [LITE],
            {"aspect_ratio": "1:1", "image_size": size},
            "unregistered",
        )
        assert error is not None
        assert "1K" in error
        assert LITE in error


def test_unregistered_cap_accepts_1k_and_fills_a_missing_size():
    config, error = enforce_unregistered_image_resolution(
        [LITE],
        {"aspect_ratio": "16:9", "image_size": "1k"},
        "unregistered",
    )
    assert error is None
    assert config == {"aspect_ratio": "16:9", "image_size": "1K"}

    filled, filled_error = enforce_unregistered_image_resolution(
        [LITE],
        None,
        "unregistered",
    )
    assert filled_error is None
    assert filled == {"image_size": "1K"}


def test_free_and_paid_keep_the_requested_size():
    original = {"aspect_ratio": "1:1", "image_size": "2K"}
    for tier in ("free", "starter", "pro", "pro_plus"):
        config, error = enforce_unregistered_image_resolution([LITE], original, tier)
        assert error is None
        assert config == original
        assert config is original


def test_other_models_are_not_capped_for_anonymous_callers():
    original = {"aspect_ratio": "1:1", "image_size": "2K"}
    config, error = enforce_unregistered_image_resolution(
        [SIBLING_UNREGISTERED],
        original,
        "unregistered",
    )
    assert error is None
    assert config is original


def _allow_compare_to_reach_stream(captured: dict):
    def _stream(ctx):
        captured["image_config"] = ctx.req.image_config
        captured["models"] = list(ctx.req.models)
        return iter(())

    spend = SpendCheckResult(
        allowed=True,
        blocked_by=None,
        retry_after_seconds=0,
        spent_daily_usd=0.0,
        spent_monthly_usd=0.0,
        message="",
        storage="memory",
    )
    return (
        patch(
            "app.llm.tokens.estimate_reserved_credits_for_compare",
            return_value=Decimal("1"),
        ),
        patch("app.utils.geo.get_location_from_ip", return_value=None),
        patch("app.spend_cap.check_openrouter_spend_allowed", return_value=spend),
        patch("app.services.comparison_stream.generate_stream", side_effect=_stream),
    )


def test_compare_stream_rejects_anonymous_lite_image_above_1k(client):
    with patch("app.services.comparison_stream.generate_stream") as stream:
        response = client.post(
            "/api/compare-stream",
            json={
                "input_data": "Draw a red circle",
                "models": [LITE],
                "image_config": {"aspect_ratio": "1:1", "image_size": "4K"},
            },
        )
    assert response.status_code == 400
    assert "limited to 1K" in response.json()["detail"]
    stream.assert_not_called()


def test_compare_stream_allows_anonymous_lite_image_at_1k(client):
    captured: dict = {}
    patches = _allow_compare_to_reach_stream(captured)
    with patches[0], patches[1], patches[2], patches[3]:
        response = client.post(
            "/api/compare-stream",
            json={
                "input_data": "Draw a red circle",
                "models": [LITE],
                "image_config": {"aspect_ratio": "1:1", "image_size": "1K"},
            },
        )
    assert response.status_code == 200
    assert captured["models"] == [LITE]
    assert captured["image_config"]["image_size"] == "1K"


def test_compare_stream_keeps_2k_for_a_free_account(authenticated_client):
    client, _user, _access, _refresh = authenticated_client
    captured: dict = {}
    patches = _allow_compare_to_reach_stream(captured)
    with patches[0], patches[1], patches[2], patches[3]:
        response = client.post(
            "/api/compare-stream",
            json={
                "input_data": "Draw a red circle",
                "models": [LITE],
                "image_config": {"aspect_ratio": "1:1", "image_size": "2K"},
            },
        )
    assert response.status_code == 200
    assert captured["image_config"]["image_size"] == "2K"


def test_compare_stream_does_not_cap_other_anonymous_image_models(client):
    captured: dict = {}
    patches = _allow_compare_to_reach_stream(captured)
    with patches[0], patches[1], patches[2], patches[3]:
        response = client.post(
            "/api/compare-stream",
            json={
                "input_data": "Draw a red circle",
                "models": [SIBLING_UNREGISTERED],
                "image_config": {"aspect_ratio": "1:1", "image_size": "2K"},
            },
        )
    assert response.status_code == 200
    assert captured["image_config"]["image_size"] == "2K"


def test_compare_stream_still_blocks_anonymous_free_tier_image_models(client):
    response = client.post(
        "/api/compare-stream",
        json={
            "input_data": "Draw a red circle",
            "models": [SIBLING_FREE],
            "image_config": {"aspect_ratio": "1:1", "image_size": "1K"},
        },
    )
    assert response.status_code == 402
    assert "image generation" in response.json()["detail"]


def test_models_endpoint_reports_lite_image_as_unregistered(client):
    response = client.get("/api/models")
    assert response.status_code == 200
    payload = response.json()
    models = payload["models"]
    lite = next(model for model in models if model["id"] == LITE)
    sibling = next(model for model in models if model["id"] == SIBLING_FREE)
    nano = next(model for model in models if model["id"] == SIBLING_UNREGISTERED)
    assert lite["tier_access"] == "unregistered"
    assert lite["image_sizes"] == ["1K"]
    assert sibling["tier_access"] == "free"
    assert nano["tier_access"] == "unregistered"
