"""Inactivity clock for comparison streams."""

import pytest

pytestmark = pytest.mark.unit

from app.services.comparison_stream import record_model_activity


def test_worker_output_refreshes_inactivity_clock() -> None:
    activity = {"openai/gpt-5.2": 10.0}
    record_model_activity(activity, "openai/gpt-5.2", 20.0)
    assert activity["openai/gpt-5.2"] == 20.0


def test_synthetic_keepalive_does_not_refresh_inactivity_clock() -> None:
    activity = {"openai/gpt-5.2": 10.0}
    record_model_activity(
        activity,
        "openai/gpt-5.2",
        70.0,
        synthetic_keepalive=True,
    )
    assert activity["openai/gpt-5.2"] == 10.0
