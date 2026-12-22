"""Web search mode resolution, heuristics, source metadata, and OpenRouter plugin helpers."""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime
from typing import Any, Literal
from urllib.parse import urlparse

WebSearchMode = Literal["auto", "always_on", "off"]
SearchProviderName = Literal["brave", "openrouter_web", "native"]

WEB_SEARCH_MODES: frozenset[str] = frozenset({"auto", "always_on", "off"})
SEARCH_STATUS_STREAM_TYPE = "search_status"
SEARCH_METADATA_STREAM_TYPE = "search_metadata"

# OpenRouter documents native web search for these provider families.
_NATIVE_SEARCH_PREFIXES = ("openai/", "anthropic/", "perplexity/", "x-ai/")

_BROAD_SEARCH_KEYWORDS = (
    "review",
    "reviews",
    "recommend",
    "recommendation",
    "recommendations",
    "best ",
    " vs ",
    " vs. ",
    "versus",
    "compare",
    "comparison",
    "buying",
    "buy ",
    "docs",
    "documentation",
    "changelog",
    "release notes",
    "api ",
    "library",
    "version",
    "according to",
    "cite",
    "citation",
    "source",
)

_YEAR_PATTERN = re.compile(r"\b20(2[4-9]|[3-9]\d)\b")
_VS_PATTERN = re.compile(r"\bvs\.?\b", re.IGNORECASE)
_BEST_PATTERN = re.compile(r"\bbest\b", re.IGNORECASE)


def utc_now_iso() -> str:
    """Return an ISO-8601 UTC timestamp with a trailing Z."""
    return datetime.now(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def resolve_web_search_mode(
    web_search_mode: str | None,
    enable_web_search: bool | None,
) -> WebSearchMode:
    """Resolve the 3-way mode from the new field or the legacy boolean.

    Explicit ``web_search_mode`` wins. Otherwise legacy ``enable_web_search=True``
    maps to ``auto`` (tools offered, the model decides), matching current clients.
    ``enable_web_search=False`` or omitted maps to ``off``.
    """
    if isinstance(web_search_mode, str):
        normalized = web_search_mode.strip().lower()
        if normalized in WEB_SEARCH_MODES:
            return normalized  # type: ignore[return-value]
    if enable_web_search:
        return "auto"
    return "off"


def mode_enables_search(mode: WebSearchMode) -> bool:
    return mode != "off"


def is_time_sensitive_query(prompt: str) -> bool:
    """Return True if the query appears time-sensitive and may need web search."""
    prompt_lower = prompt.lower()
    time_sensitive_keywords = [
        "today",
        "now",
        "current",
        "latest",
        "recent",
        "live",
        "right now",
        "what is",
        "what's",
        "how is",
        "how's",
        "weather",
        "temperature",
        "news",
        "score",
        "price",
        "stock",
        "forecast",
        "prediction",
        "happening",
        "going on",
        "update",
        "status",
        "condition",
    ]
    has_time_keyword = any(keyword in prompt_lower for keyword in time_sensitive_keywords)
    time_sensitive_patterns = [
        r"\bweather\b.*\btoday\b",
        r"\bcurrent\b.*\bweather\b",
        r"\bwhat.*\bweather\b",
        r"\bhow.*\bweather\b",
        r"\bweather.*\blike\b",
        r"\bnews\b.*\btoday\b",
        r"\bcurrent\b.*\bnews\b",
        r"\blatest\b.*\bnews\b",
        r"\bstock\b.*\bprice\b",
        r"\bcurrent\b.*\bprice\b",
        r"\bscore\b.*\btoday\b",
        r"\blive\b.*\bscore\b",
    ]
    has_time_pattern = any(re.search(p, prompt_lower) for p in time_sensitive_patterns)
    return has_time_keyword or has_time_pattern


def should_search_web(prompt: str) -> bool:
    """Broad heuristic used when the 1-token router is unavailable.

    Keeps ``is_time_sensitive_query`` as a subset and also matches product
    reviews, comparisons, recommendations, docs/versions, and recent years.
    """
    if not prompt or not prompt.strip():
        return False
    if is_time_sensitive_query(prompt):
        return True
    prompt_lower = f" {prompt.lower()} "
    if any(keyword in prompt_lower for keyword in _BROAD_SEARCH_KEYWORDS):
        return True
    if _VS_PATTERN.search(prompt) or _BEST_PATTERN.search(prompt):
        return True
    if _YEAR_PATTERN.search(prompt):
        return True
    return False


def registry_model_entry(model_id: str) -> dict[str, Any] | None:
    from .registry import MODELS_BY_PROVIDER

    for models in MODELS_BY_PROVIDER.values():
        for model in models:
            if model.get("id") == model_id:
                return model
    return None


def model_supports_tool_web_search(model_id: str) -> bool:
    """True when the registry marks the model as tool-calling / Brave-search capable."""
    entry = registry_model_entry(model_id)
    return bool(entry and entry.get("supports_web_search") is True)


def model_is_image_generation(model_id: str) -> bool:
    entry = registry_model_entry(model_id)
    if entry and entry.get("supports_image_generation"):
        return True
    from .registry import get_model_supports_image_generation

    return bool(get_model_supports_image_generation(model_id))


def _openrouter_snapshot_entry(model_id: str) -> dict[str, Any] | None:
    from .registry import _OPENROUTER_MODELS_PATH

    try:
        if not _OPENROUTER_MODELS_PATH.exists():
            return None
        with _OPENROUTER_MODELS_PATH.open() as handle:
            data = json.load(handle)
        for model in data.get("data", []):
            if model.get("id") == model_id:
                return model
    except Exception:
        return None
    return None


def model_has_native_web_search(model_id: str) -> bool:
    """Detect native provider search from the registry or OpenRouter snapshot."""
    entry = registry_model_entry(model_id) or {}
    if entry.get("supports_native_web_search") is True:
        return True
    snapshot = _openrouter_snapshot_entry(model_id)
    if snapshot:
        params = snapshot.get("supported_parameters") or []
        if isinstance(params, list) and "web_search_options" in params:
            return True
    return model_id.startswith(_NATIVE_SEARCH_PREFIXES)


def domain_from_url(url: str) -> str:
    try:
        host = urlparse(url).hostname or ""
    except Exception:
        return ""
    if host.startswith("www."):
        host = host[4:]
    return host


def normalize_source(
    *,
    title: str | None,
    url: str | None,
    provider: SearchProviderName,
    searched_at: str | None = None,
    domain: str | None = None,
) -> dict[str, str] | None:
    if not url or not str(url).strip():
        return None
    clean_url = str(url).strip()
    clean_domain = (domain or domain_from_url(clean_url)).strip()
    clean_title = (title or clean_domain or clean_url).strip()
    return {
        "title": clean_title,
        "url": clean_url,
        "domain": clean_domain,
        "searched_at": searched_at or utc_now_iso(),
        "provider": provider,
    }


def dedupe_sources(sources: list[dict[str, str]]) -> list[dict[str, str]]:
    seen: set[str] = set()
    unique: list[dict[str, str]] = []
    for source in sources:
        key = (source.get("url") or "").split("#")[0].rstrip("/").lower()
        if not key or key in seen:
            continue
        seen.add(key)
        unique.append(source)
    return unique


def empty_search_metadata(provider: SearchProviderName | None = None) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "queries": [],
        "sources": [],
        "searched_at": None,
        "provider": provider,
    }
    return payload


def build_search_metadata(
    *,
    queries: list[str],
    sources: list[dict[str, str]],
    provider: SearchProviderName | None,
    searched_at: str | None = None,
) -> dict[str, Any]:
    unique_queries: list[str] = []
    seen_queries: set[str] = set()
    for query in queries:
        cleaned = (query or "").strip()
        if not cleaned:
            continue
        key = cleaned.lower()
        if key in seen_queries:
            continue
        seen_queries.add(key)
        unique_queries.append(cleaned)
    unique_sources = dedupe_sources(sources)
    stamp = searched_at
    if unique_sources and not stamp:
        stamp = unique_sources[0].get("searched_at")
    if (unique_queries or unique_sources) and not stamp:
        stamp = utc_now_iso()
    return {
        "queries": unique_queries,
        "sources": unique_sources,
        "searched_at": stamp,
        "provider": provider,
    }


def search_status_event(
    *,
    status: str,
    query: str | None = None,
    url: str | None = None,
    domain: str | None = None,
) -> dict[str, Any]:
    event: dict[str, Any] = {"type": SEARCH_STATUS_STREAM_TYPE, "status": status}
    if query:
        event["query"] = query
    if url:
        event["url"] = url
        event["domain"] = domain or domain_from_url(url)
    elif domain:
        event["domain"] = domain
    return event


def search_metadata_event(metadata: dict[str, Any]) -> dict[str, Any]:
    return {"type": SEARCH_METADATA_STREAM_TYPE, **metadata}


def openrouter_web_plugin(*, native: bool) -> dict[str, Any]:
    plugin: dict[str, Any] = {"id": "web"}
    if native:
        plugin["engine"] = "native"
    return plugin


def extract_url_citations(payload: Any) -> list[dict[str, str]]:
    """Parse OpenRouter ``url_citation`` annotations from a stream chunk or message."""
    found: list[dict[str, str]] = []
    if payload is None:
        return found

    annotations: list[Any] = []
    if isinstance(payload, dict):
        annotations.extend(payload.get("annotations") or [])
        message = payload.get("message") or payload.get("delta") or {}
        if isinstance(message, dict):
            annotations.extend(message.get("annotations") or [])
        for choice in payload.get("choices") or []:
            if not isinstance(choice, dict):
                continue
            annotations.extend(choice.get("annotations") or [])
            for key in ("message", "delta"):
                nested = choice.get(key) or {}
                if isinstance(nested, dict):
                    annotations.extend(nested.get("annotations") or [])
    else:
        annotations.extend(getattr(payload, "annotations", None) or [])
        choices = getattr(payload, "choices", None) or []
        if choices:
            choice = choices[0]
            delta = getattr(choice, "delta", None)
            message = getattr(choice, "message", None)
            if delta is not None:
                annotations.extend(getattr(delta, "annotations", None) or [])
            if message is not None:
                annotations.extend(getattr(message, "annotations", None) or [])
            annotations.extend(getattr(choice, "annotations", None) or [])

    searched_at = utc_now_iso()
    for annotation in annotations:
        if isinstance(annotation, dict):
            annotation_type = annotation.get("type")
            citation = annotation.get("url_citation") or annotation
        else:
            annotation_type = getattr(annotation, "type", None)
            citation = getattr(annotation, "url_citation", None) or annotation
        if annotation_type and annotation_type != "url_citation":
            continue
        if isinstance(citation, dict):
            url = citation.get("url")
            title = citation.get("title")
        else:
            url = getattr(citation, "url", None)
            title = getattr(citation, "title", None)
        source = normalize_source(
            title=title,
            url=url,
            provider="openrouter_web",
            searched_at=searched_at,
        )
        if source:
            found.append(source)
    return found


def comparison_needs_plugin_router(model_ids: list[str], mode: WebSearchMode) -> bool:
    """True when auto mode should run the 1-token router once for this comparison."""
    if mode != "auto":
        return False
    for model_id in model_ids:
        if model_is_image_generation(model_id):
            continue
        if not model_supports_tool_web_search(model_id):
            return True
    return False
