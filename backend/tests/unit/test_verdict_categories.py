"""The backend category enum stays aligned with Help Me Choose."""

import sys
from pathlib import Path

import pytest

pytestmark = pytest.mark.unit

BACKEND_DIR = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.config.verdict_categories import (  # noqa: E402
    ATTRIBUTE_CATEGORY_IDS,
    CATEGORY_IDS,
    CLASSIFIER_CATEGORY_IDS,
    is_classifier_assignable,
)
from scripts.research_model_benchmarks import parse_recommendations_ts  # noqa: E402

RECOMMENDATIONS = (
    BACKEND_DIR.parent / "frontend" / "src" / "data" / "helpMeChooseRecommendations.ts"
)


def test_backend_ids_match_help_me_choose_file_in_order():
    content = RECOMMENDATIONS.read_text(encoding="utf-8")
    parsed = tuple(category["id"] for category in parse_recommendations_ts(content))
    assert parsed == CATEGORY_IDS
    assert parsed[-1] == "general"


def test_attribute_categories_are_never_classifier_assignable():
    assert ATTRIBUTE_CATEGORY_IDS == frozenset({"cost-effective", "fast"})
    for category_id in ATTRIBUTE_CATEGORY_IDS:
        assert category_id in CATEGORY_IDS
        assert category_id not in CLASSIFIER_CATEGORY_IDS
        assert is_classifier_assignable(category_id) is False


def test_subject_categories_including_the_new_ones_are_assignable():
    for category_id in (
        "product-comparison",
        "web-research",
        "general",
        "coding",
        "reasoning",
    ):
        assert is_classifier_assignable(category_id) is True
    assert CLASSIFIER_CATEGORY_IDS == frozenset(CATEGORY_IDS) - ATTRIBUTE_CATEGORY_IDS
    assert is_classifier_assignable("not-a-category") is False
