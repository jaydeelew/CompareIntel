"""Tiny OpenRouter yes/no router for auto web search on non-tool models."""

from __future__ import annotations

import logging
import os
from typing import Any

import httpx

from ..config import settings
from .web_search import should_search_web

logger = logging.getLogger(__name__)

OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions"
DEFAULT_ROUTER_MODEL = "openai/gpt-5-nano"
ROUTER_TIMEOUT_SECONDS = 0.5

_ROUTER_SYSTEM = (
    "You decide whether a user prompt needs live web search. "
    "Reply with exactly yes or no. "
    "Answer yes for weather, news, prices, product reviews, comparisons, "
    "recommendations, buying advice, library or API docs, versions, recent years, "
    "and factual claims that benefit from live sources. "
    "Answer no for timeless explanations, math, creative writing, and coding that "
    "does not need current docs."
)


def router_disabled(*, use_mock: bool = False) -> bool:
    if use_mock:
        return True
    if os.environ.get("WEB_SEARCH_ROUTER_DISABLED", "").strip().lower() in {"1", "true", "yes"}:
        return True
    environment = (os.environ.get("ENVIRONMENT") or settings.environment or "").lower()
    if environment in {"test", "testing"}:
        return True
    if os.environ.get("PYTEST_CURRENT_TEST"):
        return True
    if not (settings.openrouter_api_key or "").strip():
        return True
    return False


def parse_router_answer(text: str | None) -> bool | None:
    if not text:
        return None
    token = text.strip().split()[0].strip(".,!?:;\"'").lower()
    if token == "yes":
        return True
    if token == "no":
        return False
    return None


def decide_auto_web_search(prompt: str, *, use_mock: bool = False) -> bool:
    """Return whether auto mode should enable plugin/native search.

    Uses a 1-token OpenRouter call with a 500ms timeout. On timeout, error,
    mock/test mode, or a non yes/no answer, falls back to ``should_search_web``.
    """
    if router_disabled(use_mock=use_mock):
        return should_search_web(prompt)

    model = (settings.web_search_router_model or DEFAULT_ROUTER_MODEL).strip()
    timeout = float(settings.web_search_router_timeout_seconds or ROUTER_TIMEOUT_SECONDS)
    payload: dict[str, Any] = {
        "model": model,
        "messages": [
            {"role": "system", "content": _ROUTER_SYSTEM},
            {"role": "user", "content": prompt[:4000]},
        ],
        "max_tokens": 1,
        "temperature": 0,
    }
    headers = {
        "Authorization": f"Bearer {settings.openrouter_api_key}",
        "HTTP-Referer": "https://compareintel.com",
        "X-Title": "CompareIntel",
        "Content-Type": "application/json",
    }
    try:
        with httpx.Client(timeout=timeout) as client:
            response = client.post(OPENROUTER_CHAT_URL, json=payload, headers=headers)
            response.raise_for_status()
            data = response.json()
        content = (
            ((data.get("choices") or [{}])[0].get("message") or {}).get("content")
            if isinstance(data, dict)
            else None
        )
        parsed = parse_router_answer(content if isinstance(content, str) else None)
        if parsed is None:
            logger.info("Web search router returned a non yes/no answer; using heuristic")
            return should_search_web(prompt)
        return parsed
    except Exception as exc:
        logger.info("Web search router failed (%s); using heuristic", exc)
        return should_search_web(prompt)
