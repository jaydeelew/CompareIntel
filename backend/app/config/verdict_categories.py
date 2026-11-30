"""Fixed Help Me Choose category ids for Verdict v2.

The ids match ``HELP_ME_CHOOSE_CATEGORIES`` in
``frontend/src/data/helpMeChooseRecommendations.ts``. A unit test parses that
file and fails if the two lists drift.

``cost-effective`` and ``fast`` describe price and speed. They are not prompt
subjects. The classifier (Phase 3) must never assign them. Phase 4 may still
show their Help Me Choose rows as a benchmark-based fallback.
"""

from __future__ import annotations

# rating_site: a public leaderboard. user_votes: CompareIntel votes.
# model_judged: a CompareIntel evaluation. The research script writes rating_site.
SOURCE_TYPES: tuple[str, ...] = ("rating_site", "user_votes", "model_judged")

# Display order. General is last on purpose.
CATEGORY_IDS: tuple[str, ...] = (
    "cost-effective",
    "fast",
    "coding",
    "writing",
    "images",
    "image-generation",
    "math",
    "reasoning",
    "long-context",
    "multilingual",
    "legal",
    "medical",
    "product-comparison",
    "web-research",
    "general",
)

# Attribute categories. Never assignable by the classifier.
ATTRIBUTE_CATEGORY_IDS: frozenset[str] = frozenset({"cost-effective", "fast"})

CLASSIFIER_CATEGORY_IDS: frozenset[str] = frozenset(
    category_id for category_id in CATEGORY_IDS if category_id not in ATTRIBUTE_CATEGORY_IDS
)


def is_classifier_assignable(category_id: str) -> bool:
    """True when Phase 3 may store this id as a prompt's category."""
    return category_id in CLASSIFIER_CATEGORY_IDS
