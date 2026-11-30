"""Cheap keyword category for a stored Best Response vote.

This is a placeholder for the later classifier. It never assigns the attribute
categories ``cost-effective`` or ``fast``, and it never receives anything but
the prompt text the caller already has. Unmatched prompts stay unset.
"""

from __future__ import annotations

import re

from app.config.verdict_categories import ATTRIBUTE_CATEGORY_IDS

# More specific categories are listed first so equal hit counts prefer them.
# ``cost-effective`` and ``fast`` are intentionally absent.
_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    (
        "coding",
        (
            "code",
            "coding",
            "programmer",
            "programming",
            "function",
            "python",
            "javascript",
            "typescript",
            "bug",
            "debug",
            "refactor",
            "compile",
            "regex",
            "algorithm",
            "leetcode",
            "sql",
        ),
    ),
    (
        "math",
        (
            "math",
            "calculate",
            "equation",
            "algebra",
            "integral",
            "derivative",
            "arithmetic",
            "geometry",
            "theorem",
        ),
    ),
    (
        "legal",
        ("legal", "lawyer", "contract", "statute", "clause", "lawsuit", "attorney", "court"),
    ),
    (
        "medical",
        ("medical", "clinical", "diagnosis", "symptom", "patient", "disease", "treatment"),
    ),
    (
        "image-generation",
        (
            "generate an image",
            "generate image",
            "text-to-image",
            "draw a",
            "picture of",
            "create an image",
        ),
    ),
    (
        "images",
        ("photo", "screenshot", "diagram", "chart", "vision", "image understanding"),
    ),
    (
        "writing",
        ("write", "essay", "story", "poem", "rewrite", "prose", "blog post", "narrative"),
    ),
    (
        "multilingual",
        (
            "translate",
            "translation",
            "spanish",
            "french",
            "german",
            "chinese",
            "japanese",
            "multilingual",
        ),
    ),
    (
        "long-context",
        ("summarize this", "long document", "transcript", "entire book", "long context"),
    ),
    (
        "reasoning",
        ("reason through", "logic puzzle", "step by step", "riddle"),
    ),
)

# Price and speed are attributes, not prompt subjects. Shared with the fixed enum.
_EXCLUDED = ATTRIBUTE_CATEGORY_IDS


def _keyword_hits(haystack: str, keyword: str) -> int:
    needle = keyword.lower()
    if " " in needle:
        return 1 if needle in haystack else 0
    return len(re.findall(rf"\b{re.escape(needle)}\b", haystack))


def cheap_category(prompt: str | None) -> str | None:
    """Return a Help Me Choose category id, or None when nothing matches."""
    if not prompt:
        return None
    haystack = prompt.lower()
    if not haystack.strip():
        return None

    best_id: str | None = None
    best_score = 0
    for category_id, keywords in _RULES:
        if category_id in _EXCLUDED:
            continue
        score = sum(_keyword_hits(haystack, keyword) for keyword in keywords)
        if score > best_score:
            best_score = score
            best_id = category_id

    if best_id in _EXCLUDED:
        return None
    return best_id
