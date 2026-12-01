"""Heuristic Help Me Choose category for a comparison prompt.

The client does not choose the category. This is the same keyword list as
``frontend/src/utils/verdictCategory.ts``, plus structural rules. It returns a
category and a confidence. ``cost-effective`` and ``fast`` are never assigned.
A non-empty prompt that matches nothing is ``general`` at low confidence so a
later model pass can still run. A blank prompt is not a category.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.config.verdict_categories import ATTRIBUTE_CATEGORY_IDS, CLASSIFIER_CATEGORY_IDS

# At or above this, the async model is not called.
MODEL_CONFIDENCE_THRESHOLD = 0.75

# More specific categories are listed first so equal keyword hits prefer them.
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
            # "draw a" is a structural pattern below so "draw a conclusion" is not a hit.
            "generate an image",
            "generate image",
            "text-to-image",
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

_EXCLUDED = ATTRIBUTE_CATEGORY_IDS

_FENCE = re.compile(r"```|~~~")
_STACK = re.compile(
    r"traceback \(most recent call last\)|"
    r"exception in thread|"
    r'^\s*File ".+", line \d+|'
    r"^\s*at .+\(.+:\d+:\d+\)",
    re.IGNORECASE | re.MULTILINE,
)
_LATEX_BLOCK = re.compile(
    r"\$\$[\s\S]{1,500}?\$\$|\\\[[\s\S]{1,500}?\\\]|\\\([\s\S]{1,500}?\\\)|"
    r"\\(?:frac|sum|int|sqrt|begin|alpha|beta|theta|cdot|mathrm)\b"
)
_MATH_DOLLARS = re.compile(r"(?<!\\)\$(?![\d\s])([^$\n]{1,120})\$")
_PRICE_ONLY = re.compile(r"\d+(?:\.\d+)?")
_IMAGE_GEN = re.compile(
    r"\b(?:generate an image|generate image|text-to-image|create an image|picture of)\b|"
    r"\b(?:draw|sketch|paint)\s+(?:me\s+)?(?:a|an|the|some)\b(?!\s+conclusions?\b)",
    re.IGNORECASE,
)
_COMPARE = re.compile(r"\bcompare\s+\S+(?:\s+\S+){0,8}\s+and\s+\S+", re.IGNORECASE)
_BUY = re.compile(r"\b(?:which|what)(?:\s+one)?\s+should\s+i\s+buy\b", re.IGNORECASE)
_PROS = re.compile(r"\bpros?\s*(?:and|&|/)\s*cons?\b", re.IGNORECASE)
_SPECS = re.compile(r"\b(?:specs|specifications)\b", re.IGNORECASE)
# "vs code" is an editor, not a product comparison. Require a word on both sides.
_VS = re.compile(
    r"\b([a-z0-9][a-z0-9.+-]{1,})\s+vs\.?\s+(?!code\b)([a-z0-9][a-z0-9.+-]{1,})\b",
    re.IGNORECASE,
)
_WEB = re.compile(
    r"\b(?:latest|today|this week|right now)\b|\bcurrent prices?\b|https?://|www\.\w+",
    re.IGNORECASE,
)

# Structural rules outrank keyword hits. Higher priority wins.
_PRIORITY_IMAGE_GEN = 100
_PRIORITY_ATTACHMENT = 95
_PRIORITY_CODE = 90
_PRIORITY_LATEX = 84
_PRIORITY_PRODUCT = 82
_PRIORITY_WEB = 78
_PRIORITY_SCRIPT = 76
_PRIORITY_KEYWORD = 60


@dataclass(frozen=True)
class CategoryGuess:
    """One category assignment. ``source`` is heuristic, model, or user."""

    category: str
    confidence: float
    source: str = "heuristic"

    def as_tuple(self) -> tuple[str, float]:
        return self.category, self.confidence


def _clamp(value: float) -> float:
    return round(max(0.0, min(1.0, value)), 2)


def _keyword_hits(haystack: str, keyword: str) -> int:
    needle = keyword.lower()
    if " " in needle:
        return 1 if needle in haystack else 0
    return len(re.findall(rf"\b{re.escape(needle)}\b", haystack))


def _has_latex(prompt: str) -> bool:
    if _LATEX_BLOCK.search(prompt):
        return True
    for match in _MATH_DOLLARS.finditer(prompt):
        inner = match.group(1).strip()
        if inner and _PRICE_ONLY.fullmatch(inner) is None:
            return True
    return False


def _is_product(haystack: str) -> bool:
    patterns = (_COMPARE, _BUY, _PROS, _SPECS, _VS)
    return any(pattern.search(haystack) for pattern in patterns)


def _latin_letter(char: str) -> bool:
    code = ord(char)
    return (
        0x0041 <= code <= 0x024F
        or 0x1E00 <= code <= 0x1EFF
        or 0x2C60 <= code <= 0x2C7F
        or 0xA720 <= code <= 0xA7FF
        or 0xAB30 <= code <= 0xAB6F
    )


def _non_latin_majority(prompt: str) -> bool:
    """True when letters are mostly outside the Latin script."""
    latin = 0
    other = 0
    for char in prompt:
        if not char.isalpha():
            continue
        if _latin_letter(char):
            latin += 1
        else:
            other += 1
    return other >= 4 and other > latin


def _keyword_candidate(haystack: str) -> tuple[int, float, str] | None:
    best_id: str | None = None
    best_score = 0
    best_phrase = False
    for category_id, keywords in _RULES:
        if category_id in _EXCLUDED or category_id not in CLASSIFIER_CATEGORY_IDS:
            continue
        score = 0
        phrase = False
        for keyword in keywords:
            hits = _keyword_hits(haystack, keyword)
            if hits:
                score += hits
                if " " in keyword:
                    phrase = True
        if score > best_score:
            best_score = score
            best_id = category_id
            best_phrase = phrase
    if best_id is None or best_score == 0:
        return None
    if best_phrase:
        confidence = 0.84
    elif best_score >= 2:
        confidence = 0.80
    else:
        confidence = 0.68
    return (_PRIORITY_KEYWORD + min(best_score, 5), confidence, best_id)


def classify_heuristic(
    prompt: str | None,
    *,
    web_search_available: bool = False,
    has_image_attachment: bool = False,
    image_generation_mode: bool = False,
) -> CategoryGuess:
    """Return ``(category, confidence)`` via :class:`CategoryGuess`.

    Blank text is ``general`` at confidence 1 so it does not spend a model call.
    Callers that store a vote should skip a blank prompt instead of storing it.
    """
    if prompt is None or not str(prompt).strip():
        return CategoryGuess("general", 1.0)

    text = str(prompt)
    haystack = text.lower()
    candidates: list[tuple[int, float, str]] = []

    if image_generation_mode or _IMAGE_GEN.search(haystack):
        candidates.append((_PRIORITY_IMAGE_GEN, 0.93, "image-generation"))
    if has_image_attachment:
        candidates.append((_PRIORITY_ATTACHMENT, 0.92, "images"))
    if _FENCE.search(text) or _STACK.search(text):
        candidates.append((_PRIORITY_CODE, 0.94, "coding"))
    if _has_latex(text):
        candidates.append((_PRIORITY_LATEX, 0.90, "math"))
    if _is_product(haystack):
        candidates.append((_PRIORITY_PRODUCT, 0.88, "product-comparison"))
    # Current-events wording is web-research only when search can actually run.
    # Otherwise the topic keyword, or general, is the category.
    if _WEB.search(haystack) and web_search_available:
        candidates.append((_PRIORITY_WEB, 0.86, "web-research"))
    if _non_latin_majority(text):
        candidates.append((_PRIORITY_SCRIPT, 0.87, "multilingual"))

    keyword = _keyword_candidate(haystack)
    if keyword is not None:
        candidates.append(keyword)

    if not candidates:
        return CategoryGuess("general", 0.40)

    _priority, confidence, category_id = max(candidates, key=lambda item: (item[0], item[1]))
    if category_id in _EXCLUDED or category_id not in CLASSIFIER_CATEGORY_IDS:
        return CategoryGuess("general", 0.40)
    return CategoryGuess(category_id, _clamp(confidence))


def cheap_category(prompt: str | None) -> str | None:
    """Category id for a stored vote, or None when the prompt is blank."""
    if prompt is None or not str(prompt).strip():
        return None
    return classify_heuristic(prompt).category
