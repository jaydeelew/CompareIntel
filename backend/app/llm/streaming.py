"""
OpenRouter streaming API calls, web search tools, URL fetching.
"""

import asyncio
import hashlib
import logging
import queue
import re
import threading
import time
from collections.abc import Generator
from datetime import datetime
from typing import Any

import httpx  # type: ignore[import-untyped]
from bs4 import BeautifulSoup  # type: ignore[import-untyped]

from ..config import settings
from ..mock_responses import stream_mock_response
from ..search.distributed_rate_limiter import SearchBusyError
from ..search.rate_limiter import get_rate_limiter
from ..utils.error_handling import (
    classify_api_error,
    format_streaming_error_message,
)
from .leaked_tool_markup import LeakStreamFilter, apply_leaked_tool_calls
from .registry import (
    client,
    client_with_tool_headers,
    get_model_outputs_image_only,
    get_model_returns_multiple_images,
    get_model_supports_temperature,
    get_model_supports_vision,
    openrouter_reasoning_request_body,
    require_configured_openrouter_api_key,
)
from .text_processing import clean_model_response, detect_repetition, truncation_notice
from .tokens import TokenUsage, get_model_max_tokens, token_usage_from_openrouter_usage
from .tool_errors import format_unverified_lookup_for_model
from .web_search import (
    build_search_metadata,
    extract_url_citations,
    is_time_sensitive_query,
    model_has_native_web_search,
    model_is_image_generation,
    normalize_source,
    openrouter_web_plugin,
    resolve_web_search_mode,
    search_metadata_event,
    search_status_event,
    utc_now_iso,
)

logger = logging.getLogger(__name__)

# Stream event shape for UI (also handled by comparison_stream SSE). Not persisted as assistant text.
REASONING_STREAM_TYPE = "reasoning"

# While a web search or URL fetch runs on a worker thread, yield a keepalive on
# this cadence and abandon the wait after the timeout. Module-level so tests
# can shorten them. The HTTP fetch client times out at 15s; the outer fetch
# bound is longer so parsing can finish, and still finite so the lease is released.
# WEB_FETCH_TIMEOUT_SECONDS starts after the limiter slot is acquired. Waiting
# for that slot uses the limiter's own acquire budget.
WEB_SEARCH_KEEPALIVE_SECONDS = 5.0
WEB_SEARCH_TIMEOUT_SECONDS = 120.0
WEB_FETCH_KEEPALIVE_SECONDS = 5.0
# Kept in lockstep with DEFAULT_LEASE_TTL_SECONDS: lease TTL must exceed
# WEB_SEARCH_TIMEOUT_SECONDS + this value + the limiter's margin.
WEB_FETCH_TIMEOUT_SECONDS = 20.0
_TOOL_THREAD_JOIN_SECONDS = 5.0
# Cap tool rounds per model (search_web + fetch_url). Tightened from 4 to 3.
MAX_TOOL_CALL_ITERATIONS = 3


def _is_search_busy(exc: BaseException) -> bool:
    """Limiter backpressure is not a Brave failure."""
    if isinstance(exc, SearchBusyError):
        return True
    return "search busy" in str(exc).lower()


def _is_url_fetch_timeout(exc: BaseException) -> bool:
    """The fetch wait gave up. Expected, and logged once as a warning."""
    return "url fetch timed out" in str(exc).lower()


def _release_rate_limit(rate_limiter: Any, provider_name: str, token: Any) -> None:
    """Release one lease. In-memory limiters ignore the token argument."""
    release = getattr(rate_limiter, "release", None)
    if release is None:
        return
    try:
        release(provider_name, token)
    except TypeError:
        release(provider_name)


def _cancel_loop_tasks(loop: asyncio.AbstractEventLoop) -> None:
    """Ask the worker loop to cancel its tasks so its finally block can release."""
    if loop.is_closed():
        return

    def _cancel() -> None:
        try:
            tasks = asyncio.all_tasks(loop)
        except RuntimeError:
            return
        for task in tasks:
            task.cancel()

    try:
        loop.call_soon_threadsafe(_cancel)
    except RuntimeError:
        return


def _close_worker_loop(loop: asyncio.AbstractEventLoop, rate_limiter: Any) -> None:
    """Cancel leftovers, close the per-loop Redis client, then close the loop."""
    try:
        if not loop.is_closed():
            pending = asyncio.all_tasks(loop)
            for task in pending:
                task.cancel()
            if pending:
                loop.run_until_complete(asyncio.gather(*pending, return_exceptions=True))
            closer = getattr(rate_limiter, "aclose_loop_client", None)
            if closer is not None:
                loop.run_until_complete(closer())
    except Exception:
        logger.debug("Worker loop cleanup failed", exc_info=True)
    finally:
        if not loop.is_closed():
            loop.close()


def _message_content_length(content: Any) -> int:
    """Length of message content without exposing the text itself."""
    if content is None:
        return 0
    if isinstance(content, str):
        return len(content)
    if isinstance(content, list):
        length = 0
        for part in content:
            if isinstance(part, str):
                length += len(part)
            elif isinstance(part, dict):
                text = part.get("text")
                if isinstance(text, str):
                    length += len(text)
        return length
    return 0


def content_free_message_structure(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Metadata-only view of chat messages (roles, counts, lengths). Never includes prompt/page text."""
    structure: list[dict[str, Any]] = []
    for i, msg in enumerate(messages):
        info: dict[str, Any] = {
            "index": i,
            "role": msg.get("role"),
            "content_length": _message_content_length(msg.get("content")),
        }
        if msg.get("role") == "assistant" and msg.get("tool_calls"):
            tool_calls = msg["tool_calls"]
            info["tool_calls_count"] = len(tool_calls)
            info["tool_call_ids"] = [tc.get("id") for tc in tool_calls if tc.get("id")]
            info["tool_call_functions"] = [tc.get("function", {}).get("name") for tc in tool_calls]
        elif msg.get("role") == "tool":
            info["tool_call_id"] = msg.get("tool_call_id")
        structure.append(info)
    return structure


def log_message_structure(messages: list[dict[str, Any]]) -> None:
    """Debug-log message metadata only; no-op in production even if DEBUG is enabled."""
    if settings.environment == "production":
        return
    logger.debug("Message structure: %s", content_free_message_structure(messages))


def _reasoning_text_delta(delta: Any, choice: Any) -> str | None:
    """Extract incremental reasoning/thinking text from a stream delta (OpenRouter / OpenAI-style APIs)."""
    for obj in (delta, choice):
        if obj is None:
            continue
        for attr in ("reasoning", "reasoning_content"):
            if hasattr(obj, attr):
                val = getattr(obj, attr, None)
                if isinstance(val, str) and val.strip():
                    return val
    return None


def _reasoning_stream_payload(delta: Any, choice: Any) -> dict[str, Any] | None:
    """Build a reasoning SSE payload, or None if this chunk has no reasoning text."""
    text = _reasoning_text_delta(delta, choice)
    if not text:
        return None
    return {"type": REASONING_STREAM_TYPE, "content": text}


LENGTH_CUTOFF_FINISH_REASONS = frozenset({"length", "max_tokens", "max_output_tokens"})
REASONING_ONLY_RECOVERY_USER_MESSAGE = (
    "Using the information already gathered, write your final answer to the user's question now."
)


def reasoning_only_answer_notice(
    content: str,
    *,
    saw_reasoning: bool,
    finish_reason: str | None,
    has_image: bool,
) -> str | None:
    """Visible error when a thinking model ends with no answer text.

    Reasoning tokens share the output budget. If that budget is spent, or the
    provider closes the stream after reasoning only, the card must finish with
    an error instead of staying on the reasoning panel with an empty reply.
    """
    if has_image or not saw_reasoning or content.strip():
        return None
    if finish_reason in LENGTH_CUTOFF_FINISH_REASONS:
        return "Error: This model used its output limit on reasoning and did not return an answer."
    return "Error: This model finished reasoning without a visible answer."


def fallback_tool_call_id(
    *,
    model_id: str,
    iteration: int,
    index: int | str,
    name: str,
    arguments: str,
    taken_ids: set[str],
) -> str:
    """Deterministic unique ID when a provider omits a tool-call id."""
    digest = hashlib.sha256(
        f"{model_id}\0{iteration}\0{index}\0{name}\0{arguments}".encode()
    ).hexdigest()[:12]
    candidate = f"call_fb_{digest}"
    suffix = 0
    while candidate in taken_ids:
        suffix += 1
        candidate = f"call_fb_{digest}_{suffix}"
    return candidate


def assign_tool_call_id(
    tool_call: dict[str, Any],
    *,
    model_id: str,
    iteration: int,
    index: int | str,
    taken_ids: set[str],
) -> str:
    """Return the provider ID, or generate and store a fallback when it is missing."""
    raw = tool_call.get("id")
    existing = raw.strip() if isinstance(raw, str) else ""
    if existing:
        tool_call["id"] = existing
        return existing
    function = tool_call.get("function") or {}
    generated = fallback_tool_call_id(
        model_id=model_id,
        iteration=iteration,
        index=index,
        name=str(function.get("name") or ""),
        arguments=str(function.get("arguments") or ""),
        taken_ids=taken_ids,
    )
    tool_call["id"] = generated
    logger.warning(
        "Model %s returned tool call with empty/missing ID at index %s; using fallback ID %s",
        model_id,
        index,
        generated,
    )
    return generated


def _reasoning_only_log_fields(
    *,
    model_id: str,
    finish_reason: str | None,
    tool_rounds: int,
    tool_calls_collected: int,
    answer_text: str,
) -> str:
    return (
        f"model={model_id} finish_reason={finish_reason} "
        f"tool_rounds={tool_rounds} tool_calls_collected={tool_calls_collected} "
        f"answer_empty={not answer_text.strip()}"
    )


def _normalize_image_url_key(url: str) -> str:
    """Return a canonical key for image URL deduplication.

    Some models (e.g. Gemini 3 Pro Image) return the same image multiple times
    with slightly different URL encodings (e.g. base64 padding, percent-encoding).
    This normalizes so duplicates are detected.
    """
    if not url or not isinstance(url, str):
        return url or ""
    url = url.strip()
    if url.startswith("data:") and "base64," in url:
        try:
            import hashlib
            from urllib.parse import unquote

            _, payload = url.split("base64,", 1)
            payload = unquote(payload)  # Handle %2B, %2F, etc.
            payload = payload.rstrip("=")  # Normalize base64 padding
            # Use hash for large payloads to avoid memory bloat
            return f"data:base64:{hashlib.sha256(payload.encode()).hexdigest()}"
        except Exception:
            return url
    return url


WEB_SEARCH_TOOL = {
    "type": "function",
    "function": {
        "name": "search_web",
        "description": "Search the Internet for live sources and citations. Use this for weather, news, events, prices, scores, and other time-sensitive facts, and also for product reviews, comparisons, recommendations, buying advice, library or API docs, version-specific behavior, and factual claims that benefit from current sources. Never guess or fabricate current information, URLs, or citations. After a successful search, cite the source URL. If this lookup returns no verified results, answer from other verified results already in the conversation. Only when nothing verified answers the question, say briefly that live information was not available. Do not describe how the lookup works.",
        "parameters": {
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "The search query to find current information on the Internet.",
                }
            },
            "required": ["query"],
        },
    },
}

FETCH_URL_TOOL = {
    "type": "function",
    "function": {
        "name": "fetch_url",
        "description": "Fetch the text of a webpage URL for more detail after a search. After the content is returned, answer from that text. If no page content is returned, answer from other verified results already in the conversation. Do not invent the page contents or describe how the fetch works.",
        "parameters": {
            "type": "object",
            "properties": {
                "url": {
                    "type": "string",
                    "description": "The full URL of the webpage to fetch content from (must start with http:// or https://)",
                }
            },
            "required": ["url"],
        },
    },
}


async def fetch_url_content(url: str, max_length: int = 10000) -> str:
    """Fetch and extract text content from a webpage URL."""
    try:
        if not url.startswith(("http://", "https://")):
            raise ValueError(f"Invalid URL format: {url}. URL must start with http:// or https://")
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as http_client:
            headers = {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"
            }
            response = await http_client.get(url, headers=headers)
            response.raise_for_status()
            soup = BeautifulSoup(response.text, "html.parser")
            for script in soup(["script", "style", "nav", "header", "footer", "aside"]):
                script.decompose()
            text = soup.get_text(separator=" ", strip=True)
            text = re.sub(r"\s+", " ", text)
            if len(text) > max_length:
                text = text[:max_length] + "... [content truncated]"
            return text.strip()
    except httpx.HTTPStatusError as e:
        raise Exception(f"HTTP error {e.response.status_code} when fetching URL: {str(e)}")
    except httpx.RequestError as e:
        raise Exception(f"Network error when fetching URL: {str(e)}")
    except Exception as e:
        raise Exception(f"Error fetching URL content: {str(e)}")


def _build_user_message_content(
    prompt: str,
    model_id: str,
    attached_images: list[dict[str, Any]] | None,
) -> str | list[dict[str, Any]]:
    """Build user message content: text only, or multimodal content for vision models.

    For vision models with images: splits prompt by [image: filename] placeholders and
    interleaves text with image_url parts. For non-vision models: replaces placeholders
    with a short note.
    """
    if not attached_images or len(attached_images) == 0:
        return prompt

    supports_vision = get_model_supports_vision(model_id)
    placeholder_to_image = {
        img.get("placeholder") or f"[image: {img.get('filename', 'image')}]": img
        for img in attached_images
    }
    placeholders = list(placeholder_to_image.keys())

    if supports_vision:
        # Build multimodal content: interleave text and images in prompt order
        content_parts: list[dict[str, Any]] = []
        remaining = prompt
        placed_placeholders: set[str] = set()
        while any(ph in remaining for ph in placeholders):
            # Find earliest placeholder occurrence to preserve order
            earliest_pos = len(remaining)
            earliest_ph = None
            for ph in placeholders:
                pos = remaining.find(ph)
                if pos >= 0 and pos < earliest_pos:
                    earliest_pos = pos
                    earliest_ph = ph
            if earliest_ph is None:
                break
            before = remaining[:earliest_pos]
            if before.strip():
                content_parts.append({"type": "text", "text": before})
            img = placeholder_to_image[earliest_ph]
            mime = img.get("mime_type") or "image/png"
            b64 = img.get("base64_data") or ""
            url = f"data:{mime};base64,{b64}"
            content_parts.append({"type": "image_url", "image_url": {"url": url}})
            placed_placeholders.add(earliest_ph)
            remaining = remaining[earliest_pos + len(earliest_ph) :]
        if remaining.strip():
            content_parts.append({"type": "text", "text": remaining})
        # Chip/paste attachments do not insert [image: …] into the prompt; still send images.
        for ph, img in placeholder_to_image.items():
            if ph in placed_placeholders:
                continue
            mime = img.get("mime_type") or "image/png"
            b64 = img.get("base64_data") or ""
            url = f"data:{mime};base64,{b64}"
            content_parts.append({"type": "image_url", "image_url": {"url": url}})
        if not content_parts:
            return prompt
        # When the user sends only images with no text, add a default instruction.
        # This avoids vision models (e.g. Gemini 2.0 Flash) defaulting to structured
        # detection output (bounding boxes with empty labels) instead of a natural
        # language description. See: https://discuss.ai.google.dev/t/bounding-box-detection-failing-with-gemini-2-0-flash/84175
        has_text = any(p.get("type") == "text" for p in content_parts)
        if not has_text:
            content_parts.insert(
                0,
                {
                    "type": "text",
                    "text": "Please describe what you see in this image in detail.",
                },
            )
        return content_parts
    else:
        # Non-vision: replace placeholders with note
        note = " (Image omitted - this model does not support image inputs)"
        result = prompt
        for ph in placeholders:
            result = result.replace(ph, note)
        return result


class _ModelTextTap:
    """One completion's text. Strips leaked tool markup before it is shown."""

    def __init__(self, enabled: bool) -> None:
        self.enabled = enabled
        self.filter = LeakStreamFilter() if enabled else None
        self.raw = ""

    def delta(self, chunk: str) -> str:
        if not chunk:
            return ""
        if self.filter is None:
            self.raw += chunk
            return chunk
        return self.filter.push(chunk)

    def message(self, content: str | None) -> str:
        if not content:
            return ""
        raw = self.filter.raw if self.filter is not None else self.raw
        if content.startswith(raw) or not raw:
            new = content[len(raw) :]
        elif len(content) > len(raw):
            new = content[len(raw) :]
        else:
            return ""
        return self.delta(new)

    def finish(self) -> str:
        if self.filter is None:
            return ""
        return self.filter.finish()

    def parse(self) -> Any:
        if self.filter is None:
            return None
        return self.filter.parse()


def call_openrouter_streaming(
    prompt: str,
    model_id: str,
    conversation_history: list[Any] | None = None,
    use_mock: bool = False,
    max_tokens_override: int | None = None,
    credits_limited: bool = False,
    enable_web_search: bool = False,
    web_search_mode: str | None = None,
    plugin_search_enabled: bool = False,
    search_provider: Any | None = None,  # SearchProvider instance
    user_timezone: str | None = None,  # Optional: IANA timezone string (e.g., "America/Chicago")
    user_location: str | None = None,  # Optional: Location string (e.g., "New York, NY, USA")
    location_source: str
    | None = None,  # Optional: Source of location - "user_provided" (accurate) or "ip_based" (approximate)
    temperature: float | None = None,  # Optional: 0.0-2.0, controls response randomness
    top_p: float | None = None,  # Optional: 0.0-1.0, nucleus sampling
    reasoning_effort: str | None = None,  # Optional: off | low | medium | high; None = Default
    attached_images: list[dict[str, Any]]
    | None = None,  # Images for vision models [{mime_type, base64_data, filename?, placeholder?}]
    is_image_generation: bool = False,  # When True, add modalities for image output
    image_config: dict[str, str] | None = None,  # {aspect_ratio, image_size} for image models
    _client: Any
    | None = None,  # Optional: use this OpenAI client instead of global (avoids connection contention in multi-model)
) -> Generator[Any, None, TokenUsage | dict | None]:
    """
    Stream OpenRouter responses token-by-token for faster perceived response time.
    Yields chunks of text as they arrive from the model.
    Returns usage data after streaming completes.

    Supports all OpenRouter providers that have streaming enabled:
    - OpenAI, Azure, Anthropic, Fireworks, Mancer, Recursal
    - AnyScale, Lepton, OctoAI, Novita, DeepInfra, Together
    - Cohere, Hyperbolic, Infermatic, Avian, XAI, Cloudflare
    - SFCompute, Nineteen, Liquid, Friendli, Chutes, DeepSeek

    Args:
        prompt: User prompt text
        model_id: Model identifier
        conversation_history: Optional conversation history
        use_mock: If True, return mock responses instead of calling API (admin testing feature)
        max_tokens_override: Optional override for max output tokens (uses model limit if not provided)
        credits_limited: If True, indicates max_tokens_override was reduced due to low credits
        enable_web_search: If True, enable web search tool calling for models that support it
        web_search_mode: Optional ``auto`` | ``always_on`` | ``off``. When omitted, derived from enable_web_search.
        plugin_search_enabled: When True, attach the OpenRouter web plugin for non-tool models
        search_provider: Optional SearchProvider instance for executing web searches
        user_timezone: Optional IANA timezone string (e.g., "America/Chicago") for context
        user_location: Optional location string (e.g., "New York, NY, USA") for context
        location_source: Optional source of location - "user_provided" (accurate) or "ip_based" (approximate)

    Yields:
        str: Answer content chunks as they arrive
        dict: ``{"type": "image", "url": ...}`` for image generation streams
        dict: ``{"type": "reasoning", "content": ...}`` for separable model reasoning (not persisted)

    Returns:
        Optional[TokenUsage]: Token usage data, or None if unavailable or in mock mode
    """
    resolved_mode = resolve_web_search_mode(web_search_mode, enable_web_search)
    if model_is_image_generation(model_id) or is_image_generation:
        resolved_mode = "off"
        enable_web_search = False
        plugin_search_enabled = False
    else:
        enable_web_search = resolved_mode != "off" and (
            enable_web_search or web_search_mode is not None or plugin_search_enabled
        )
        if resolved_mode == "off":
            enable_web_search = False
            plugin_search_enabled = False

    # Direct callers (unit tests) pass a search_provider to enable the Brave loop.
    # comparison_stream only supplies a provider for tool-capable models.
    use_brave_tools = bool(resolved_mode != "off" and search_provider)
    use_native_plugin = bool(
        resolved_mode != "off"
        and plugin_search_enabled
        and model_has_native_web_search(model_id)
        and not use_brave_tools
    )
    use_openrouter_plugin = bool(
        resolved_mode != "off" and plugin_search_enabled and not use_brave_tools
    )
    search_provider_label = None
    if use_brave_tools:
        search_provider_label = "brave"
    elif use_native_plugin:
        search_provider_label = "native"
    elif use_openrouter_plugin:
        search_provider_label = "openrouter_web"

    search_queries: list[str] = []
    search_sources: list[dict[str, str]] = []
    search_started_at: str | None = None

    def _record_search_start() -> str:
        nonlocal search_started_at
        if search_started_at is None:
            search_started_at = utc_now_iso()
        return search_started_at

    # Mock mode: return pre-defined responses for testing
    if use_mock:
        print(f"🎭 Mock mode enabled - returning mock response for {model_id}")
        yield {
            "type": REASONING_STREAM_TYPE,
            "content": "[Mock] Simulated planning step before answering.\n\n",
        }
        for chunk in stream_mock_response(chunk_size=50):
            yield chunk
        return None

    # Refuse the construction-only placeholder so callers get a config error,
    # not an opaque OpenRouter 401.
    require_configured_openrouter_api_key()

    messages: list[dict[str, Any]] = []

    # Debug logging for location/timezone
    logger.debug(
        f"[Model Runner] call_openrouter_streaming called with: user_timezone={user_timezone}, user_location={user_location}, location_source={location_source}, has_history={bool(conversation_history)}"
    )

    # Add a minimal system message only to encourage complete thoughts
    if not conversation_history:
        system_content = "Provide complete responses. Finish your thoughts and explanations fully."
        system_content += "\n\nAnswer questions directly without asking clarifying questions. If you need to make reasonable assumptions about context or details not specified, make those assumptions based on common practices and state them clearly in your response. Only ask follow-up questions if the request is fundamentally unclear or missing critical information that prevents any meaningful response."

        # Add timezone context if available
        if user_timezone:
            system_content += f"\n\nUser timezone: {user_timezone}. When providing time-sensitive information or referring to times, use this timezone as context."

        # Add location context if available
        if user_location:
            logger.debug(
                f"[Model Runner] Adding location to system message: user_location={user_location}, location_source={location_source}"
            )
            if location_source and location_source == "ip_based":
                # IP-based location is approximate - let model know
                system_content += f"\n\nUser approximate location (based on IP): {user_location}. Note: IP-based location may be inaccurate (e.g., VPN, carrier routing, corporate networks). When providing location-specific information (weather, local events, etc.), use this as approximate context, but acknowledge uncertainty if asked directly about location."
            else:
                # User-provided location is accurate (browser geolocation or manual entry)
                system_content += f"\n\nUser location: {user_location}. When providing location-specific information (weather, local events, time zones, regional details, etc.), use this location as context. If asked about your location, you can share this information."

        # If web search is enabled, include current date/time context so models know what "today" means
        if enable_web_search or use_openrouter_plugin:
            current_datetime = datetime.now()
            current_date_str = current_datetime.strftime("%A, %B %d, %Y")
            current_time_str = current_datetime.strftime("%I:%M %p %Z")
            system_content += f"\n\nCurrent date and time: {current_date_str} at {current_time_str}. When referring to 'today' or 'now', use this date and time."
            if use_brave_tools:
                system_content += (
                    "\n\nYou have access to web search tools. Use search_web for current information "
                    "(weather, news, events, prices, scores) and also for product reviews, comparisons, "
                    "recommendations, buying advice, library or API docs, versions, and factual claims "
                    "that benefit from live sources and citations. If search results need more detail, "
                    "use fetch_url to get full webpage content.\n\nIMPORTANT RULES:\n"
                    "1. Use search_web when live sources would improve the answer. Do not guess or make up current information.\n"
                    "2. After getting search results or webpage content, ALWAYS provide a complete answer. Never stop mid-response.\n"
                    "3. Keep your response natural and user-friendly. Don't mention technical details about how you searched.\n"
                    "4. Invoke tools only through the tool interface. Never print tool-call markup, DSML, or function-call syntax as the answer.\n"
                    "5. If a lookup returns no verified results, answer from other verified results already in the conversation. Do not add a note about the lookup. Only when you cannot answer at all, say briefly that live information was not available. Never fabricate URLs or facts."
                )
                if resolved_mode == "always_on":
                    system_content += (
                        "\n6. Search the web with search_web before answering this question."
                    )
            elif use_openrouter_plugin:
                system_content += (
                    "\n\nLive web results may be provided for this answer. Cite source URLs when you use them. "
                    "Never fabricate URLs or facts."
                )
                if resolved_mode == "always_on":
                    system_content += (
                        " Search-backed facts should be preferred over uncited guesses."
                    )

        messages.append(
            {
                "role": "system",
                "content": system_content,
            }
        )
    else:
        # For follow-up conversations, still include location/timezone context
        # This ensures models have access to this information even in follow-up messages
        if user_timezone or user_location or enable_web_search or use_openrouter_plugin:
            system_content_parts = []
            if user_timezone:
                system_content_parts.append(f"User timezone: {user_timezone}")
            if user_location:
                if location_source and location_source == "ip_based":
                    system_content_parts.append(
                        f"User approximate location (IP-based, may be inaccurate): {user_location}"
                    )
                else:
                    system_content_parts.append(
                        f"User location: {user_location}. If asked about your location, you can share this information."
                    )

            if enable_web_search or use_openrouter_plugin:
                if use_brave_tools:
                    system_content_parts.append(
                        "You have access to web search tools. Use search_web for current facts, product reviews, comparisons, recommendations, docs, and claims that benefit from live sources. Search before answering."
                        if resolved_mode == "always_on"
                        else "You have access to web search tools. Use search_web for current facts, product reviews, comparisons, recommendations, docs, and claims that benefit from live sources."
                    )
                elif use_openrouter_plugin:
                    system_content_parts.append(
                        "Live web results may be provided. Cite source URLs when you use them."
                    )

            if system_content_parts:
                system_content = (
                    ". ".join(system_content_parts)
                    + ". Use this information when providing location or time-sensitive context."
                )
                logger.debug(
                    f"[Model Runner] Adding system message for follow-up with location: user_location={user_location}, location_source={location_source}"
                )
                messages.append(
                    {
                        "role": "system",
                        "content": system_content,
                    }
                )

    if conversation_history:
        for msg in conversation_history:
            messages.append({"role": msg.role, "content": msg.content})

    # Workaround: OpenRouter may not correctly forward image_config.aspect_ratio to some image
    # backends. GPT-5 Image uses a different "size" parameter; Gemini 2.5 Flash Image often
    # returns 1:1 despite image_config. Inject aspect-ratio instruction into the prompt when
    # a non-1:1 ratio is requested.
    _needs_aspect_ratio_prompt = model_id.startswith("openai/") or (
        model_id.startswith("google/") and "image" in model_id
    )
    if (
        is_image_generation
        and _needs_aspect_ratio_prompt
        and image_config
        and image_config.get("aspect_ratio")
        and image_config["aspect_ratio"] != "1:1"
    ):
        ar = image_config["aspect_ratio"]
        prompt = f"{prompt}\n\nImportant: Generate this image in exactly {ar} aspect ratio format."

    user_content = _build_user_message_content(prompt, model_id, attached_images)
    messages.append({"role": "user", "content": user_content})

    # Prepare tools if web search is enabled for a tool-capable model
    tools = None
    if use_brave_tools:
        tools = [WEB_SEARCH_TOOL, FETCH_URL_TOOL]

    # Use override if provided (for multi-model comparisons to avoid truncation)
    # Otherwise, use model's maximum capability
    if max_tokens_override is not None:
        max_tokens = max_tokens_override
    else:
        # Use model's maximum capability
        max_tokens = get_model_max_tokens(model_id)

    # Track retry count for max_tokens reduction on 402 errors
    retry_count = 0
    max_retries = 1  # Only retry once with reduced max_tokens
    # One extra completion when a model prints tool markup and no answer.
    leak_recovery_used = False

    while retry_count <= max_retries:
        try:
            api_params = {
                "model": model_id,
                "messages": messages,
                "timeout": settings.individual_model_timeout,
                "max_tokens": max_tokens,
                "stream": True,
                # No frequency/presence penalty. 0.7/0.5 punished repeated symbols, so
                # Phi-4's sum-of-squares demo collapsed mid-formula while finish_reason
                # stayed "stop" and the card still said Success. Looping replies are
                # still stopped by detect_repetition.
            }
            if temperature is not None and get_model_supports_temperature(model_id):
                api_params["temperature"] = max(0.0, min(2.0, temperature))
            if top_p is not None:
                api_params["top_p"] = max(0.0, min(1.0, top_p))
            if is_image_generation:
                # Flux, Sourceful, Seedream (and any model whose OpenRouter metadata lists image-only
                # output, e.g. GPT Image) output only images; Gemini outputs text+image
                if (
                    model_id.startswith("black-forest-labs/")
                    or model_id.startswith("sourceful/")
                    or model_id.startswith("bytedance-seed/")
                    or model_id.startswith("recraft/")
                    or get_model_outputs_image_only(model_id)
                ):
                    api_params["modalities"] = ["image"]
                else:
                    api_params["modalities"] = ["image", "text"]

            # Add tools if web search is enabled
            if tools:
                api_params["tools"] = tools
                # Some models (like GPT-5 Chat) may not support tool_choice parameter
                # However, Mistral models (including Devstral) require tool_choice to actually use tools
                # Enable tool_choice for Mistral models, but omit for models that don't support it
                if model_id.startswith("mistralai/"):
                    api_params["tool_choice"] = "auto"
                # For other models, omit tool_choice to avoid 404 errors (they'll use tools automatically if supported)

            # Image config: aspect_ratio, image_size; Gemini 3 Pro Image also needs number_of_images
            extra_body: dict[str, Any] = {}
            if is_image_generation:
                ic: dict[str, Any] = {}
                if image_config:
                    if image_config.get("aspect_ratio"):
                        ic["aspect_ratio"] = image_config["aspect_ratio"]
                    if image_config.get("image_size"):
                        ic["image_size"] = image_config["image_size"]
                if model_id == "google/gemini-3-pro-image":
                    ic["number_of_images"] = 1
                if ic:
                    extra_body["image_config"] = ic
            # OpenRouter: send per-model reasoning effort / toggle from capability metadata.
            # The thinking display flag only controls whether traces are shown in the UI.
            else:
                reasoning_body = openrouter_reasoning_request_body(
                    model_id, effort=reasoning_effort, max_tokens=max_tokens
                )
                if reasoning_body is not None:
                    extra_body["reasoning"] = reasoning_body
            if use_openrouter_plugin:
                extra_body["plugins"] = [openrouter_web_plugin(native=use_native_plugin)]
                _record_search_start()
                yield search_status_event(status="searching", query=prompt[:200])

            # Enable streaming
            # Use client with tool headers when tools are enabled (required by OpenRouter for provider routing)
            # OpenRouter needs HTTP-Referer and X-Title headers to route to providers that support tool calling
            _cl = _client if _client is not None else client
            _cl_tools = _client if _client is not None else client_with_tool_headers
            try:
                create_kwargs = dict(api_params)
                if extra_body:
                    create_kwargs["extra_body"] = extra_body
                if tools:
                    # Try using extra_headers parameter first (if supported by SDK)
                    # Fall back to _cl_tools if extra_headers doesn't work
                    try:
                        response = _cl.chat.completions.create(
                            **create_kwargs,
                            extra_headers={
                                "HTTP-Referer": "https://compareintel.com",
                                "X-Title": "CompareIntel",
                            },
                        )
                    except TypeError:
                        # extra_headers not supported, use client with default headers
                        response = _cl_tools.chat.completions.create(**create_kwargs)
                else:
                    response = _cl.chat.completions.create(**create_kwargs)
            except Exception as api_error:
                # Log warning if we get a 404 with tools (model may not support tool calling)
                error_str = str(api_error).lower()
                if ("404" in error_str or "not found" in error_str) and tools:
                    logger.warning(
                        f"Model {model_id} returned 404 when tools were included. "
                        f"This may indicate the model doesn't support tool calling through OpenRouter. "
                        f"Error: {api_error}"
                    )
                raise

            full_answer_content = ""
            finish_reason = None
            saw_reasoning = False
            repetition_detected = False  # Set True when detect_repetition stops the stream
            usage_data = None
            image_count = 0
            image_urls_seen: set[str] = (
                set()
            )  # Deduplicate image URLs (some models return same URL in multiple chunks)
            tool_calls_accumulated = {}  # Dict to accumulate tool calls by index
            tool_call_ids_seen = set()  # Track tool call IDs to prevent duplicates across indices
            text_tap = _ModelTextTap(enabled=tools is not None)

            def take_visible(visible: str, where: str) -> str | None:
                """Append shown text. Return a warning yield when repetition should stop the stream."""
                nonlocal full_answer_content, repetition_detected, finish_reason
                if not visible:
                    return None
                full_answer_content += visible
                if len(full_answer_content) > 500 and detect_repetition(full_answer_content):
                    logger.warning(
                        f"Model {model_id} detected repetition in {where}. "
                        f"Stopping stream early to prevent looping."
                    )
                    repetition_detected = True
                    finish_reason = "length"
                    return "\n\n⚠️ Response stopped - detected repetitive content."
                return None

            all_tool_call_ids_ever_seen = (
                set()
            )  # Track ALL tool call IDs across entire conversation (never reset)
            reasoning_details = None  # Capture reasoning details for Gemini models

            # Iterate through chunks as they arrive
            for chunk in response:
                if use_openrouter_plugin:
                    for citation in extract_url_citations(chunk):
                        citation["provider"] = search_provider_label or citation["provider"]
                        search_sources.append(citation)
                if chunk.choices and len(chunk.choices) > 0:
                    delta = chunk.choices[0].delta

                    # Capture reasoning_details if present (required for Gemini models)
                    # Reasoning details may be in delta or in the chunk itself
                    if hasattr(delta, "reasoning_details") and delta.reasoning_details:
                        reasoning_details = delta.reasoning_details
                    elif (
                        hasattr(chunk.choices[0], "reasoning_details")
                        and chunk.choices[0].reasoning_details
                    ):
                        reasoning_details = chunk.choices[0].reasoning_details

                    rp = _reasoning_stream_payload(delta, chunk.choices[0])
                    if rp:
                        saw_reasoning = True
                        yield rp

                    # Handle tool calls (for web search) - accumulate across chunks
                    if hasattr(delta, "tool_calls") and delta.tool_calls:
                        for tool_call_delta in delta.tool_calls:
                            idx = tool_call_delta.index

                            # Get tool call ID if present
                            tool_call_id_from_delta = ""
                            if hasattr(tool_call_delta, "id") and tool_call_delta.id:
                                tool_call_id_from_delta = tool_call_delta.id

                            # Skip if this tool call ID was already seen anywhere (prevent duplicates)
                            if tool_call_id_from_delta:
                                if tool_call_id_from_delta in all_tool_call_ids_ever_seen:
                                    logger.warning(
                                        f"Model {model_id} returned duplicate tool call ID '{tool_call_id_from_delta}' at index {idx} in streaming delta, skipping duplicate."
                                    )
                                    continue
                                all_tool_call_ids_ever_seen.add(tool_call_id_from_delta)

                            # Also check local set for this batch
                            if (
                                tool_call_id_from_delta
                                and tool_call_id_from_delta in tool_call_ids_seen
                            ):
                                logger.warning(
                                    f"Model {model_id} returned duplicate tool call ID '{tool_call_id_from_delta}' at index {idx} in streaming delta (local duplicate), skipping."
                                )
                                continue

                            # Initialize tool call structure if needed
                            if idx not in tool_calls_accumulated:
                                tool_calls_accumulated[idx] = {
                                    "id": "",
                                    "type": "function",
                                    "function": {"name": "", "arguments": ""},
                                }

                            tc = tool_calls_accumulated[idx]

                            # Update tool call ID
                            if tool_call_id_from_delta:
                                tc["id"] = tool_call_id_from_delta
                                tool_call_ids_seen.add(tool_call_id_from_delta)

                            # Update function name and arguments
                            if hasattr(tool_call_delta, "function"):
                                if (
                                    hasattr(tool_call_delta.function, "name")
                                    and tool_call_delta.function.name
                                ):
                                    tc["function"]["name"] = tool_call_delta.function.name
                                if (
                                    hasattr(tool_call_delta.function, "arguments")
                                    and tool_call_delta.function.arguments
                                ):
                                    tc["function"]["arguments"] += (
                                        tool_call_delta.function.arguments
                                    )

                    if is_image_generation and hasattr(delta, "images") and delta.images:
                        returns_multiple = get_model_returns_multiple_images(model_id)
                        for img in delta.images:
                            url = None
                            if hasattr(img, "image_url") and img.image_url:
                                url = getattr(img.image_url, "url", None) or (
                                    img.image_url.get("url")
                                    if isinstance(img.image_url, dict)
                                    else None
                                )
                            elif isinstance(img, dict):
                                iu = img.get("image_url") or img.get("imageUrl")
                                url = iu.get("url") if iu else None
                            key = _normalize_image_url_key(url)
                            if url and key and key not in image_urls_seen:
                                if returns_multiple and image_count >= 1:
                                    pass  # Only show first image to user
                                else:
                                    image_urls_seen.add(key)
                                    image_count += 1
                                    yield {"type": "image", "url": url}

                    if hasattr(delta, "content") and delta.content:
                        visible = text_tap.delta(delta.content)
                        warning = take_visible(visible, "streaming response")
                        if warning:
                            yield warning
                            break
                        if visible:
                            yield visible

                    # Also check message.content in final chunk (some models like GPT-5 return content here)
                    # This handles cases where content is only in the final chunk's message object
                    if hasattr(chunk.choices[0], "message") and chunk.choices[0].message:
                        message = chunk.choices[0].message
                        if hasattr(message, "content") and message.content:
                            visible = text_tap.message(message.content)
                            warning = take_visible(visible, "streaming response")
                            if warning:
                                yield warning
                                break
                            if visible:
                                yield visible

                        # Also check message.images in final chunk (Gemini/OpenRouter may return images here)
                        # Deduplicate against delta.images we may have already yielded
                        if is_image_generation and hasattr(message, "images") and message.images:
                            returns_multiple = get_model_returns_multiple_images(model_id)
                            for img in message.images:
                                url = None
                                if hasattr(img, "image_url") and img.image_url:
                                    url = getattr(img.image_url, "url", None) or (
                                        img.image_url.get("url")
                                        if isinstance(img.image_url, dict)
                                        else None
                                    )
                                elif isinstance(img, dict):
                                    iu = img.get("image_url") or img.get("imageUrl")
                                    url = iu.get("url") if iu else None
                                key = _normalize_image_url_key(url)
                                if url and key and key not in image_urls_seen:
                                    if returns_multiple and image_count >= 1:
                                        pass  # Only show first image to user
                                    else:
                                        image_urls_seen.add(key)
                                        image_count += 1
                                        yield {"type": "image", "url": url}

                        # Also check message.tool_calls in final chunk (some models like GPT-5 Chat return tool_calls here)
                        # This handles cases where tool_calls are only in the final chunk's message object
                        if hasattr(message, "tool_calls") and message.tool_calls:
                            for tool_call in message.tool_calls:
                                idx = (
                                    tool_call.index
                                    if hasattr(tool_call, "index")
                                    else len(tool_calls_accumulated)
                                )

                                # Get tool call ID if present
                                tool_call_id_from_message = ""
                                if hasattr(tool_call, "id") and tool_call.id:
                                    tool_call_id_from_message = tool_call.id

                                # Skip if this tool call ID was already seen anywhere (prevent duplicates)
                                if tool_call_id_from_message:
                                    if tool_call_id_from_message in all_tool_call_ids_ever_seen:
                                        logger.warning(
                                            f"Model {model_id} returned duplicate tool call ID '{tool_call_id_from_message}' at index {idx} in message.tool_calls, skipping duplicate."
                                        )
                                        continue
                                    all_tool_call_ids_ever_seen.add(tool_call_id_from_message)

                                # Also check local set for this batch
                                if (
                                    tool_call_id_from_message
                                    and tool_call_id_from_message in tool_call_ids_seen
                                ):
                                    logger.warning(
                                        f"Model {model_id} returned duplicate tool call ID '{tool_call_id_from_message}' at index {idx} in message.tool_calls (local duplicate), skipping."
                                    )
                                    continue

                                # Initialize tool call structure if needed
                                if idx not in tool_calls_accumulated:
                                    tool_calls_accumulated[idx] = {
                                        "id": "",
                                        "type": "function",
                                        "function": {"name": "", "arguments": ""},
                                    }

                                tc = tool_calls_accumulated[idx]

                                # Update tool call ID (prefer message tool_call ID as it's complete)
                                if tool_call_id_from_message:
                                    tc["id"] = tool_call_id_from_message
                                    tool_call_ids_seen.add(tool_call_id_from_message)

                                # Update function name and arguments (prefer message tool_call as it's complete)
                                if hasattr(tool_call, "function"):
                                    if (
                                        hasattr(tool_call.function, "name")
                                        and tool_call.function.name
                                    ):
                                        tc["function"]["name"] = tool_call.function.name
                                    if (
                                        hasattr(tool_call.function, "arguments")
                                        and tool_call.function.arguments
                                    ):
                                        # For message tool_calls, arguments are complete, not incremental
                                        tc["function"]["arguments"] = tool_call.function.arguments

                    # Capture finish reason from last chunk
                    if chunk.choices[0].finish_reason:
                        finish_reason = chunk.choices[0].finish_reason

                        # Also check the choice object itself for reasoning_details (may be in final chunk)
                        if (
                            hasattr(chunk.choices[0], "reasoning_details")
                            and chunk.choices[0].reasoning_details
                        ):
                            reasoning_details = chunk.choices[0].reasoning_details

                # Extract usage data from chunk if available (OpenRouter includes usage.cost on final chunk)
                if hasattr(chunk, "usage") and chunk.usage:
                    merged = token_usage_from_openrouter_usage(chunk.usage)
                    if merged:
                        usage_data = merged

                # Check response object itself for reasoning_details (may be set after streaming)
                if hasattr(response, "reasoning_details") and response.reasoning_details:
                    reasoning_details = response.reasoning_details

            tail = text_tap.finish()
            warning = take_visible(tail, "streaming response")
            if warning:
                yield warning
            elif tail:
                yield tail

            if tools and not repetition_detected:
                action = apply_leaked_tool_calls(
                    text_tap.parse(),
                    model_id=model_id,
                    tool_calls_accumulated=tool_calls_accumulated,
                    seen_ids=all_tool_call_ids_ever_seen,
                    visible_text=full_answer_content,
                    allow_retry=True,
                    recovery_used=leak_recovery_used,
                    messages=messages,
                )
                leak_recovery_used = action.recovery_used
                if action.added:
                    finish_reason = "tool_calls"
                if action.retry:
                    continue

            # Handle tool calls after streaming completes.
            # Some models (e.g. Gemini 2.0 Flash) make aggressive tool calls that can exhaust
            # search API rate limits when models run in parallel; the rate limiter coordinates requests.
            max_tool_call_iterations = MAX_TOOL_CALL_ITERATIONS
            tool_call_iteration = 0
            total_tool_calls_made = 0  # Track total tool calls across all iterations
            max_total_tool_calls = 10  # Hard limit on total tool calls to prevent excessive looping
            last_chunk = None

            # Get rate limiter for coordinating search requests across models
            # This prevents API rate limit exhaustion when multiple models make concurrent searches
            rate_limiter = get_rate_limiter()

            while (
                tool_calls_accumulated
                and search_provider
                and not repetition_detected
                and tool_call_iteration < max_tool_call_iterations
            ):
                tool_call_iteration += 1

                # Log iteration for debugging
                logger.info(
                    f"Processing tool calls iteration {tool_call_iteration} for model {model_id}. "
                    f"Tool calls accumulated: {len(tool_calls_accumulated)}"
                )

                # If we're on the last iteration, add a forceful instruction to stop
                if tool_call_iteration >= max_tool_call_iterations:
                    logger.warning(
                        f"Model {model_id} reached max tool call iterations ({max_tool_call_iterations}). "
                        f"This is the final iteration - model must provide answer now."
                    )

                # Yield keepalive at start of each iteration to prevent timeout
                # This is especially important for slower models that take longer to process tool calls
                yield " "

                # Deduplicate tool_calls_accumulated by ID; we only process each unique ID once.
                # all_tool_call_ids_ever_seen is not checked here because IDs are added during accumulation.
                deduplicated_tool_calls = {}
                seen_ids_in_dedup = (
                    set()
                )  # Track IDs we've added to deduplicated_tool_calls in this pass
                for idx, tool_call in tool_calls_accumulated.items():
                    tool_call_id = tool_call.get("id", "").strip() if tool_call.get("id") else ""

                    if not tool_call_id:
                        # Keep entries without IDs (they'll be validated later)
                        deduplicated_tool_calls[idx] = tool_call
                        continue

                    # Check if we already have this ID in deduplicated_tool_calls (within this deduplication pass)
                    if tool_call_id in seen_ids_in_dedup:
                        logger.warning(
                            f"Model {model_id} returned duplicate tool call ID '{tool_call_id}' at index {idx} in tool_calls_accumulated, skipping duplicate."
                        )
                        continue

                    # Add to deduplicated_tool_calls and track it
                    deduplicated_tool_calls[idx] = tool_call
                    seen_ids_in_dedup.add(tool_call_id)
                    # DON'T add to all_tool_call_ids_ever_seen here - wait until we actually process it

                # Now process the deduplicated tool calls
                tool_call_messages = []
                tool_results = []
                processed_ids_this_iteration = set()  # Track IDs we've processed in this iteration

                for idx, tool_call in sorted(deduplicated_tool_calls.items()):
                    # Providers sometimes omit tool-call IDs. Generate a fallback so the
                    # call still executes instead of being skipped.
                    tool_call_id = assign_tool_call_id(
                        tool_call,
                        model_id=model_id,
                        iteration=tool_call_iteration,
                        index=idx,
                        taken_ids=processed_ids_this_iteration | all_tool_call_ids_ever_seen,
                    )

                    # Skip if we've already processed this ID in this iteration
                    if tool_call_id in processed_ids_this_iteration:
                        logger.warning(
                            f"Model {model_id} duplicate tool call ID '{tool_call_id}' already processed in this iteration, skipping."
                        )
                        continue

                    # Mark as processed and add to global tracker
                    # This is where we actually add IDs to all_tool_call_ids_ever_seen (not during accumulation)
                    processed_ids_this_iteration.add(tool_call_id)
                    all_tool_call_ids_ever_seen.add(tool_call_id)

                    # Double-check it's not already in tool_call_messages (safety)
                    already_in_messages = any(
                        tc.get("id", "").strip() == tool_call_id
                        for tc in tool_call_messages
                        if tc.get("id")
                    )
                    if already_in_messages:
                        logger.warning(
                            f"Model {model_id} duplicate tool call ID '{tool_call_id}' already in tool_call_messages, skipping."
                        )
                        continue

                    if not tool_call.get("function", {}).get("name"):
                        logger.warning(
                            f"Model {model_id} returned tool call with empty function name at index {idx}, skipping. "
                            f"Tool call: {tool_call}"
                        )
                        continue

                    if tool_call["function"]["name"] == "search_web":
                        # Initialize search_query before try block to ensure it's always defined
                        # even if an exception occurs during JSON parsing
                        search_query = ""
                        try:
                            import json

                            # Validate arguments exist and are not empty
                            arguments_str = tool_call["function"].get("arguments", "")
                            if not arguments_str or not arguments_str.strip():
                                raise ValueError(
                                    "Tool call arguments are missing or empty. Please provide a 'query' parameter in the arguments."
                                )
                            # Parse arguments
                            args = json.loads(arguments_str)
                            search_query = args.get("query", "")
                            if not search_query:
                                raise ValueError(
                                    "Search query is missing or empty. Please provide a 'query' parameter with a valid search term."
                                )

                            # Check if this is a redundant search (same query as before)
                            # This helps prevent infinite loops where model keeps searching for the same thing
                            previous_searches = []
                            for msg in messages:
                                if msg.get("role") == "assistant" and msg.get("tool_calls"):
                                    for tc in msg["tool_calls"]:
                                        if tc.get("function", {}).get("name") == "search_web":
                                            try:
                                                prev_args = json.loads(
                                                    tc.get("function", {}).get("arguments", "{}")
                                                )
                                                prev_query = prev_args.get("query", "")
                                                if prev_query:
                                                    previous_searches.append(
                                                        prev_query.lower().strip()
                                                    )
                                            except:
                                                pass

                            if search_query and search_query.lower().strip() in previous_searches:
                                logger.warning(
                                    f"Model {model_id} attempted redundant search with query '{search_query}' "
                                    f"(already searched in previous iteration). Providing message instead of re-executing."
                                )
                                # Provide a message indicating the search was already done
                                tool_call_messages.append(
                                    {
                                        "id": tool_call_id,
                                        "type": "function",
                                        "function": {
                                            "name": "search_web",
                                            "arguments": tool_call["function"]["arguments"],
                                        },
                                    }
                                )
                                tool_results.append(
                                    {
                                        "tool_call_id": tool_call_id,
                                        "content": f"⚠️ This search query ('{search_query}') was already executed in a previous step. Please review the search results you already received and provide your answer based on that information. Making the same search again will not provide new information.",
                                    }
                                )
                                continue

                            if search_query:
                                # Yield keepalive chunk before websearch to reset frontend timeout
                                # This prevents timeout during websearch execution which can take several seconds
                                yield " "

                                # Execute search with rate limiting and periodic keepalives
                                # Since we're in a thread pool (no event loop), create a new event loop
                                # and properly clean it up to avoid semaphore leaks
                                logger.info(
                                    f"Executing web search for query: {search_query} (model: {model_id}, iteration: {tool_call_iteration})"
                                )
                                search_queries.append(search_query)
                                stamp = _record_search_start()
                                yield search_status_event(status="searching", query=search_query)

                                async def execute_search_with_rate_limit():
                                    """Execute search with rate limiting, caching, and circuit breaker."""
                                    # Get provider name - ensure we always get the correct provider
                                    if search_provider and hasattr(
                                        search_provider, "get_provider_name"
                                    ):
                                        provider_name = search_provider.get_provider_name()
                                    else:
                                        # Fallback: try to infer from search_provider type
                                        provider_name = (
                                            type(search_provider)
                                            .__name__.lower()
                                            .replace("searchprovider", "")
                                            .replace("provider", "")
                                        )
                                        if not provider_name or provider_name == "none":
                                            provider_name = "default"

                                    logger.warning(
                                        f"🔍 Preparing search request for '{search_query[:50]}...' "
                                        f"(model: {model_id}, provider: {provider_name})"
                                    )

                                    # Check cache first for request deduplication
                                    # Handle both old and new rate limiter interfaces
                                    cache = getattr(rate_limiter, "cache", None)
                                    if cache:
                                        cached_results = cache.get(provider_name, search_query)
                                        if cached_results is not None:
                                            logger.warning(
                                                f"✅ Cache HIT - Using cached search results for query: {search_query[:50]}... "
                                                f"(model: {model_id}, provider: {provider_name})"
                                            )
                                            return cached_results

                                    logger.warning(
                                        f"❌ Cache MISS - Acquiring rate limiter slot for {provider_name} "
                                        f"(model: {model_id})"
                                    )

                                    search_start_time = time.time()
                                    lease_token = None
                                    acquired = False
                                    try:
                                        # Acquire rate limiter permission (waits if necessary)
                                        # This coordinates search requests across all concurrent models
                                        # Uses provider-specific limits if configured
                                        lease_token = await rate_limiter.acquire(provider_name)
                                        acquired = True
                                        logger.warning(
                                            f"🚀 Rate limiter slot acquired, executing search for '{search_query[:50]}...' "
                                            f"(model: {model_id}, provider: {provider_name})"
                                        )
                                        # Execute the actual search
                                        search_results = await search_provider.search(
                                            search_query, max_results=5
                                        )

                                        # Record success for circuit breaker and adaptive rate limiting
                                        response_time = time.time() - search_start_time
                                        if hasattr(rate_limiter, "record_success"):
                                            rate_limiter.record_success(
                                                provider_name, response_time
                                            )

                                        logger.warning(
                                            f"✅ Search completed successfully, caching results for '{search_query[:50]}...' "
                                            f"(model: {model_id}, provider: {provider_name}, results: {len(search_results)}, "
                                            f"response_time: {response_time:.2f}s)"
                                        )

                                        # Cache successful results for future requests
                                        if cache:
                                            cache.set(provider_name, search_query, search_results)

                                        return search_results
                                    except Exception as e:
                                        # A full limiter is backpressure, not a provider outage.
                                        if _is_search_busy(e):
                                            raise

                                        # Record failure for circuit breaker
                                        error_msg = str(e).lower()
                                        if hasattr(rate_limiter, "record_failure"):
                                            error_type = (
                                                "rate_limit"
                                                if "rate limit" in error_msg or "429" in error_msg
                                                else "error"
                                            )
                                            rate_limiter.record_failure(provider_name, error_type)

                                        logger.error(
                                            f"❌ Error during search execution for '{search_query[:50]}...' "
                                            f"(model: {model_id}, provider: {provider_name}): {e}",
                                            exc_info=True,
                                        )
                                        raise
                                    finally:
                                        # Always release the lease this call acquired, including
                                        # when the waiter cancels the task after a timeout.
                                        if acquired:
                                            logger.debug(
                                                f"🔓 Releasing rate limiter slot for {provider_name} "
                                                f"(model: {model_id})"
                                            )
                                            _release_rate_limit(
                                                rate_limiter, provider_name, lease_token
                                            )

                                # Use threading to run search in background and yield keepalives periodically
                                # This prevents frontend timeout during long search operations
                                search_queue = queue.Queue()
                                search_exception = None
                                search_results = None

                                search_loops: list[asyncio.AbstractEventLoop] = []

                                def run_search():
                                    """Run search in thread and put result in queue."""
                                    nonlocal search_exception
                                    # Create a new event loop for this thread to avoid semaphore leaks
                                    loop = asyncio.new_event_loop()
                                    search_loops.append(loop)
                                    asyncio.set_event_loop(loop)
                                    try:
                                        result = loop.run_until_complete(
                                            execute_search_with_rate_limit()
                                        )
                                        search_queue.put(("success", result))
                                    except asyncio.CancelledError:
                                        # The waiter cancelled this search. Leave search_exception
                                        # unset so the timeout message is what the model sees.
                                        pass
                                    except Exception as e:
                                        search_exception = e
                                        search_queue.put(("error", None))
                                    finally:
                                        _close_worker_loop(loop, rate_limiter)
                                        asyncio.set_event_loop(None)

                                # Start search in background thread
                                search_thread = threading.Thread(target=run_search, daemon=True)
                                search_thread.start()

                                # Yield keepalives every 5 seconds while waiting for search to complete
                                # This ensures frontend timeout is reset during long search operations
                                # Use 5 seconds to match ACTIVE_STREAMING_WINDOW in frontend
                                KEEPALIVE_INTERVAL = WEB_SEARCH_KEEPALIVE_SECONDS
                                SEARCH_TIMEOUT = WEB_SEARCH_TIMEOUT_SECONDS
                                search_start_time = time.time()

                                try:
                                    while True:
                                        try:
                                            # Check if search completed (non-blocking)
                                            result_type, result_data = search_queue.get(
                                                timeout=KEEPALIVE_INTERVAL
                                            )

                                            if result_type == "success":
                                                search_results = result_data
                                                logger.info(
                                                    f"Web search completed successfully, found {len(search_results)} results"
                                                )
                                                # Yield keepalive chunk after websearch to reset frontend timeout
                                                yield " "
                                                break
                                            else:
                                                # Error occurred in search thread
                                                raise search_exception
                                        except queue.Empty:
                                            # Search still running - check for timeout
                                            elapsed = time.time() - search_start_time
                                            if elapsed > SEARCH_TIMEOUT:
                                                # Cancel the worker so its finally releases the lease.
                                                provider_name = (
                                                    search_provider.get_provider_name()
                                                    if hasattr(search_provider, "get_provider_name")
                                                    else "default"
                                                )
                                                logger.warning(
                                                    f"⏱️ Search timeout after {elapsed:.1f}s for {provider_name} "
                                                    f"(model: {model_id}), cancelling the search"
                                                )
                                                if search_loops:
                                                    _cancel_loop_tasks(search_loops[0])
                                                raise Exception(
                                                    f"Search timed out after {SEARCH_TIMEOUT}s"
                                                )
                                            # Yield keepalive to reset frontend timeout
                                            yield " "

                                    # Search completed successfully, search_results is set
                                    # Ensure thread is properly joined to clean up resources
                                    search_thread.join(timeout=_TOOL_THREAD_JOIN_SECONDS)
                                except Exception as exc:
                                    # The wait timeout raises here while search_exception is still
                                    # None (the worker is blocked, not failed). Assigning only
                                    # inside `if search_exception` then raised UnboundLocalError
                                    # and hid the real "search timed out" error.
                                    if search_loops:
                                        _cancel_loop_tasks(search_loops[0])
                                    search_thread.join(timeout=_TOOL_THREAD_JOIN_SECONDS)
                                    if search_exception is not None and not isinstance(
                                        search_exception, asyncio.CancelledError
                                    ):
                                        search_exec_error = search_exception
                                    else:
                                        search_exec_error = exc
                                    error_msg = str(search_exec_error)
                                    provider_name = (
                                        search_provider.get_provider_name()
                                        if hasattr(search_provider, "get_provider_name")
                                        else "default"
                                    )

                                    # The worker releases its own lease in a finally block.
                                    # Busy is limiter backpressure, not a provider 429.
                                    if _is_search_busy(search_exec_error):
                                        logger.warning(
                                            "Search busy for model %s: %s",
                                            model_id,
                                            search_exec_error,
                                        )
                                        raise
                                    if "rate limit" in error_msg.lower() or "429" in error_msg:
                                        # Try to use cached results as graceful degradation
                                        cache = getattr(rate_limiter, "cache", None)
                                        cached_results = (
                                            cache.get(provider_name, search_query)
                                            if cache is not None
                                            else None
                                        )
                                        if cached_results is not None:
                                            logger.info(
                                                f"Search API rate limit hit for model {model_id}, "
                                                f"using cached results as fallback (provider: {provider_name})"
                                            )
                                            search_results = cached_results
                                            # Continue with cached results instead of raising error
                                        else:
                                            logger.warning(
                                                f"Search API rate limit hit for model {model_id}. "
                                                f"This may occur when multiple models make concurrent search requests. "
                                                f"No cached results available."
                                            )
                                            # Logged here and again by the tool-result handler.
                                            # The model receives a sanitized note, not this string.
                                            raise Exception(
                                                f"Search API rate limit exceeded. Please try again in a moment. "
                                                f"Error: {error_msg}"
                                            )
                                    else:
                                        logger.error(
                                            f"Error during web search execution: {search_exec_error}",
                                            exc_info=True,
                                        )
                                        raise

                                # Format search results for the model
                                # Include current date/time context so models know what "today" means
                                current_datetime = datetime.now()
                                current_date_str = current_datetime.strftime("%A, %B %d, %Y")
                                current_time_str = current_datetime.strftime("%I:%M %p %Z")

                                # Handle empty search results. Same model-facing rules as a
                                # failed lookup: no internal details, no apology section.
                                if not search_results or len(search_results) == 0:
                                    results_text = format_unverified_lookup_for_model(
                                        "search_web",
                                        subject=search_query,
                                    )
                                else:
                                    results_text = f"✅ SEARCH SUCCESSFUL - {len(search_results)} result(s) found\n\n"
                                    results_text += f"Search query: '{search_query}'\n"
                                    results_text += f"Search executed at: {current_date_str} at {current_time_str}\n"
                                    results_text += f"Search provider: {search_provider.get_provider_name() if hasattr(search_provider, 'get_provider_name') else 'Unknown'}\n\n"
                                    results_text += "Results:\n"
                                    for i, result in enumerate(search_results, 1):
                                        results_text += f"{i}. {result.title}\n"
                                        results_text += f"   URL: {result.url}\n"
                                        # Include source if available
                                        if hasattr(result, "source") and result.source:
                                            results_text += f"   Source: {result.source}\n"
                                        results_text += f"   {result.snippet}\n\n"
                                        source = normalize_source(
                                            title=getattr(result, "title", None),
                                            url=getattr(result, "url", None),
                                            provider="brave",
                                            searched_at=stamp,
                                        )
                                        if source:
                                            search_sources.append(source)

                                    # Add instruction to help model provide a complete answer with source citation
                                    results_text += "\nCRITICAL: Based on these results, provide a complete answer to the user's question. You MUST:\n"
                                    results_text += "1. Cite the specific source URL or service name (e.g., 'According to Weather.com' or 'From https://weather.com/...')\n"
                                    results_text += (
                                        "2. Include the timestamp/data freshness when available\n"
                                    )
                                    results_text += "3. Distinguish between current data and historical/average data\n"
                                    results_text += "4. If you need more detailed information from a specific source, use fetch_url\n"
                                    results_text += "5. Keep your response natural and user-friendly - cite sources clearly but don't mention technical search details"

                                # Store tool call and result (tool call ID already validated above)
                                # Final check: ensure this ID isn't already in tool_call_messages
                                if not any(
                                    tc.get("id", "").strip() == tool_call_id
                                    for tc in tool_call_messages
                                    if tc.get("id")
                                ):
                                    tool_call_messages.append(
                                        {
                                            "id": tool_call_id,
                                            "type": "function",
                                            "function": {
                                                "name": "search_web",
                                                "arguments": tool_call["function"]["arguments"],
                                            },
                                        }
                                    )
                                    tool_results.append(
                                        {"tool_call_id": tool_call_id, "content": results_text}
                                    )
                                else:
                                    logger.warning(
                                        f"Model {model_id} attempted to add duplicate tool call ID '{tool_call_id}' (search_web success) to tool_call_messages, skipping."
                                    )
                        except Exception as e:
                            # Full text stays in the log. The tool result must not
                            # repeat limiter, provider, or HTTP details.
                            # Sentry records every logger.error. A full limiter is
                            # expected backpressure, so it stays a warning.
                            if _is_search_busy(e):
                                logger.warning("Error executing web search tool: %s", e)
                            else:
                                logger.error(
                                    "Error executing web search tool: %s",
                                    e,
                                    exc_info=True,
                                )
                            error_content = format_unverified_lookup_for_model(
                                "search_web",
                                subject=search_query,
                                exc=e,
                            )

                            # Add error result (tool call ID already validated above)
                            # Final check: ensure this ID isn't already in tool_call_messages
                            if not any(
                                tc.get("id", "").strip() == tool_call_id
                                for tc in tool_call_messages
                                if tc.get("id")
                            ):
                                tool_call_messages.append(
                                    {
                                        "id": tool_call_id,
                                        "type": "function",
                                        "function": {
                                            "name": "search_web",
                                            "arguments": tool_call["function"]["arguments"],
                                        },
                                    }
                                )
                                tool_results.append(
                                    {"tool_call_id": tool_call_id, "content": error_content}
                                )
                            else:
                                logger.warning(
                                    f"Model {model_id} attempted to add duplicate tool call ID '{tool_call_id}' (error case) to tool_call_messages, skipping."
                                )
                    elif tool_call["function"]["name"] == "fetch_url":
                        # Initialize url before try block to ensure it's always defined
                        # even if an exception occurs during JSON parsing
                        url = ""
                        fetch_timeout_logged = False
                        try:
                            import json

                            # Validate arguments exist and are not empty
                            arguments_str = tool_call["function"].get("arguments", "")
                            if not arguments_str or not arguments_str.strip():
                                raise ValueError(
                                    "Tool call arguments are missing or empty. Please provide a 'url' parameter in the arguments."
                                )
                            # Parse arguments
                            args = json.loads(arguments_str)
                            url = args.get("url", "")
                            if not url:
                                raise ValueError(
                                    "URL is missing or empty. Please provide a 'url' parameter with a valid URL."
                                )

                            # Check if this URL was already fetched (prevent redundant fetches)
                            previous_urls = []
                            for msg in messages:
                                if msg.get("role") == "assistant" and msg.get("tool_calls"):
                                    for tc in msg["tool_calls"]:
                                        if tc.get("function", {}).get("name") == "fetch_url":
                                            try:
                                                prev_args = json.loads(
                                                    tc.get("function", {}).get("arguments", "{}")
                                                )
                                                prev_url = prev_args.get("url", "")
                                                if prev_url:
                                                    # Normalize URL (remove query params for comparison)
                                                    prev_url_normalized = (
                                                        prev_url.split("?")[0].lower().strip()
                                                    )
                                                    previous_urls.append(prev_url_normalized)
                                            except:
                                                pass

                            if url:
                                url_normalized = url.split("?")[0].lower().strip()
                                if url_normalized in previous_urls:
                                    logger.warning(
                                        f"Model {model_id} attempted redundant URL fetch: '{url}' "
                                        f"(already fetched in previous iteration). Providing message instead."
                                    )
                                    # Provide a message indicating the URL was already fetched
                                    tool_call_messages.append(
                                        {
                                            "id": tool_call_id,
                                            "type": "function",
                                            "function": {
                                                "name": "fetch_url",
                                                "arguments": tool_call["function"]["arguments"],
                                            },
                                        }
                                    )
                                    tool_results.append(
                                        {
                                            "tool_call_id": tool_call_id,
                                            "content": f"⚠️ This URL ('{url}') was already fetched in a previous step. The content from that fetch is already available in the conversation. Please review the previously fetched content and provide your answer based on that information. Fetching the same URL again will not provide new information.",
                                        }
                                    )
                                    continue

                            if url:
                                # Yield keepalive chunk before URL fetch to reset frontend timeout
                                yield " "
                                yield search_status_event(status="reading", url=url)

                                logger.info(
                                    f"Fetching URL content: {url} (model: {model_id}, iteration: {tool_call_iteration})"
                                )

                                # Execute URL fetch with rate limiting. Slot wait is not part of
                                # WEB_FETCH_TIMEOUT_SECONDS; acquire() has its own budget.
                                fetch_queue = queue.Queue()
                                fetch_exception = None
                                url_content = None
                                fetch_loops: list[asyncio.AbstractEventLoop] = []

                                async def execute_url_fetch():
                                    """Execute URL fetch with rate limiting."""
                                    lease_token = None
                                    acquired = False
                                    slot_started = time.monotonic()
                                    try:
                                        # Acquire rate limiter permission (waits if necessary)
                                        lease_token = await rate_limiter.acquire()
                                        acquired = True
                                        slot_wait = time.monotonic() - slot_started
                                        logger.info(
                                            "URL fetch limiter slot acquired after %.3fs (model: %s)",
                                            slot_wait,
                                            model_id,
                                        )
                                        fetch_queue.put(("slot", time.monotonic()))
                                        return await fetch_url_content(url)
                                    finally:
                                        if acquired:
                                            _release_rate_limit(
                                                rate_limiter, "default", lease_token
                                            )

                                # Use threading to run fetch in background and yield keepalives periodically
                                def run_fetch():
                                    """Run URL fetch in thread and put result in queue."""
                                    nonlocal fetch_exception
                                    # Create a new event loop for this thread to avoid semaphore leaks
                                    loop = asyncio.new_event_loop()
                                    fetch_loops.append(loop)
                                    asyncio.set_event_loop(loop)
                                    try:
                                        result = loop.run_until_complete(execute_url_fetch())
                                        fetch_queue.put(("success", result))
                                    except asyncio.CancelledError:
                                        pass
                                    except Exception as e:
                                        fetch_exception = e
                                        fetch_queue.put(("error", None))
                                    finally:
                                        _close_worker_loop(loop, rate_limiter)
                                        asyncio.set_event_loop(None)

                                # Start fetch in background thread
                                fetch_thread = threading.Thread(target=run_fetch, daemon=True)
                                fetch_thread.start()

                                # Yield keepalives while waiting, and abandon a stuck fetch.
                                # The clock starts when the worker reports the slot, so a
                                # long acquire does not consume the fetch timeout.
                                KEEPALIVE_INTERVAL = WEB_FETCH_KEEPALIVE_SECONDS
                                FETCH_TIMEOUT = WEB_FETCH_TIMEOUT_SECONDS
                                fetch_started_at: float | None = None

                                def _abandon_slow_fetch(elapsed: float) -> None:
                                    nonlocal fetch_timeout_logged
                                    fetch_timeout_logged = True
                                    logger.warning(
                                        "URL fetch timed out after %.1fs for %s",
                                        elapsed,
                                        url,
                                    )
                                    if fetch_loops:
                                        _cancel_loop_tasks(fetch_loops[0])
                                    raise Exception(f"URL fetch timed out after {FETCH_TIMEOUT}s")

                                try:
                                    while True:
                                        try:
                                            # Check if fetch completed (non-blocking)
                                            result_type, result_data = fetch_queue.get(
                                                timeout=KEEPALIVE_INTERVAL
                                            )

                                            if result_type == "slot":
                                                fetch_started_at = float(result_data)
                                                elapsed = time.monotonic() - fetch_started_at
                                                if elapsed > FETCH_TIMEOUT:
                                                    _abandon_slow_fetch(elapsed)
                                                continue

                                            if result_type == "success":
                                                url_content = result_data
                                                logger.info(
                                                    f"URL fetch completed successfully for {url}"
                                                )
                                                # Yield keepalive chunk after fetch to reset frontend timeout
                                                yield " "
                                                break
                                            # Error occurred in fetch thread
                                            raise fetch_exception
                                        except queue.Empty:
                                            if fetch_started_at is None:
                                                # Still waiting on the limiter. acquire() fails
                                                # itself when its budget is spent.
                                                yield " "
                                                continue
                                            elapsed = time.monotonic() - fetch_started_at
                                            if elapsed > FETCH_TIMEOUT:
                                                _abandon_slow_fetch(elapsed)
                                            # Fetch still running - yield keepalive to reset frontend timeout
                                            yield " "

                                    # Fetch completed successfully, url_content is set
                                    # Ensure thread is properly joined to clean up resources
                                    fetch_thread.join(timeout=_TOOL_THREAD_JOIN_SECONDS)
                                except Exception as exc:
                                    # Same unbound-variable bug as search: a timeout raises here
                                    # while fetch_exception is still None.
                                    if fetch_loops:
                                        _cancel_loop_tasks(fetch_loops[0])
                                    fetch_thread.join(timeout=_TOOL_THREAD_JOIN_SECONDS)
                                    if fetch_exception is not None and not isinstance(
                                        fetch_exception, asyncio.CancelledError
                                    ):
                                        fetch_exec_error = fetch_exception
                                    else:
                                        fetch_exec_error = exc
                                    if _is_url_fetch_timeout(fetch_exec_error):
                                        # The wait loop already warned. Don't add an error,
                                        # which Sentry would capture.
                                        if not fetch_timeout_logged:
                                            fetch_timeout_logged = True
                                            logger.warning(
                                                "URL fetch timed out after %.1fs for %s",
                                                FETCH_TIMEOUT,
                                                url,
                                            )
                                    else:
                                        logger.error(
                                            "Error during URL fetch execution: %s",
                                            fetch_exec_error,
                                            exc_info=True,
                                        )
                                    raise

                                # Format URL content for the model
                                content_text = f"Content from {url}:\n\n{url_content}\n\nBased on this content, provide a complete answer to the user's question. Keep your response natural - don't mention technical details about how you retrieved the information."

                                # Store tool call and result (tool call ID already validated above)
                                # Final check: ensure this ID isn't already in tool_call_messages
                                if not any(
                                    tc.get("id", "").strip() == tool_call_id
                                    for tc in tool_call_messages
                                    if tc.get("id")
                                ):
                                    tool_call_messages.append(
                                        {
                                            "id": tool_call_id,
                                            "type": "function",
                                            "function": {
                                                "name": "fetch_url",
                                                "arguments": tool_call["function"]["arguments"],
                                            },
                                        }
                                    )
                                    tool_results.append(
                                        {"tool_call_id": tool_call_id, "content": content_text}
                                    )
                                else:
                                    logger.warning(
                                        f"Model {model_id} attempted to add duplicate tool call ID '{tool_call_id}' (fetch_url) to tool_call_messages, skipping."
                                    )
                        except Exception as e:
                            if _is_url_fetch_timeout(e):
                                if not fetch_timeout_logged:
                                    logger.warning("URL fetch timed out: %s", e)
                            else:
                                logger.error(
                                    "Error executing fetch_url tool: %s",
                                    e,
                                    exc_info=True,
                                )
                            # Add error result (tool call ID already validated above)
                            # Final check: ensure this ID isn't already in tool_call_messages
                            if not any(
                                tc.get("id", "").strip() == tool_call_id
                                for tc in tool_call_messages
                                if tc.get("id")
                            ):
                                tool_call_messages.append(
                                    {
                                        "id": tool_call_id,
                                        "type": "function",
                                        "function": {
                                            "name": "fetch_url",
                                            "arguments": tool_call["function"]["arguments"],
                                        },
                                    }
                                )
                                tool_results.append(
                                    {
                                        "tool_call_id": tool_call_id,
                                        "content": format_unverified_lookup_for_model(
                                            "fetch_url",
                                            subject=url,
                                            exc=e,
                                        ),
                                    }
                                )
                            else:
                                logger.warning(
                                    f"Model {model_id} attempted to add duplicate tool call ID '{tool_call_id}' (fetch_url error) to tool_call_messages, skipping."
                                )

                # Add tool calls and results to messages
                if tool_call_messages:
                    # Collect all existing tool call IDs from previous messages to prevent duplicates
                    # This prevents "Duplicate item found with id" errors when the same tool call ID
                    # appears across multiple iterations of the tool call loop
                    existing_tool_call_ids = set()
                    for msg in messages:
                        if msg.get("role") == "assistant" and msg.get("tool_calls"):
                            for tc in msg["tool_calls"]:
                                if tc.get("id"):
                                    existing_tool_call_ids.add(tc["id"])

                    # Validate that all tool calls have IDs before proceeding
                    # Filter out any tool calls with empty IDs (should not happen, but safety check)
                    # Also filter out duplicates that already exist in the messages array
                    valid_tool_call_messages = []
                    seen_in_batch = set()  # Track IDs within this batch to prevent duplicates
                    for tc_msg in tool_call_messages:
                        tc_id = tc_msg.get("id", "").strip() if tc_msg.get("id") else ""

                        if not tc_id:
                            logger.warning(
                                f"Model {model_id} returned tool call with empty ID, skipping. "
                                f"Tool call: {tc_msg}"
                            )
                            continue

                        # Skip if this tool call ID already exists in messages from previous iterations
                        if tc_id in existing_tool_call_ids:
                            logger.warning(
                                f"Model {model_id} returned tool call with ID '{tc_id}' that already exists in messages, skipping duplicate. "
                                f"This can occur when the same tool call appears across multiple iterations."
                            )
                            continue

                        # Skip if this tool call ID already seen in this batch
                        if tc_id in seen_in_batch:
                            logger.warning(
                                f"Model {model_id} returned duplicate tool call ID '{tc_id}' within the same batch, skipping duplicate."
                            )
                            continue

                        seen_in_batch.add(tc_id)
                        valid_tool_call_messages.append(tc_msg)

                    if not valid_tool_call_messages:
                        logger.error(
                            f"Model {model_id} returned tool calls but none had valid IDs after deduplication. "
                            f"Original tool calls: {tool_call_messages}"
                        )
                        # Skip tool call handling if no valid tool calls
                        break

                    # Final deduplication check: ensure no duplicate IDs in valid_tool_call_messages
                    # This is a safety net in case duplicates somehow got through
                    final_tool_call_ids = set()
                    final_valid_tool_call_messages = []
                    for tc_msg in valid_tool_call_messages:
                        tc_id = tc_msg.get("id", "").strip() if tc_msg.get("id") else ""
                        if not tc_id:
                            # Keep entries without IDs (they'll be validated by API)
                            final_valid_tool_call_messages.append(tc_msg)
                            continue

                        if tc_id not in final_tool_call_ids:
                            final_tool_call_ids.add(tc_id)
                            final_valid_tool_call_messages.append(tc_msg)
                        else:
                            logger.error(
                                f"CRITICAL: Model {model_id} duplicate tool call ID '{tc_id}' detected in final validation, removing duplicate. "
                                f"This should not happen - there may be a bug in the deduplication logic. "
                                f"valid_tool_call_messages had {len(valid_tool_call_messages)} items, final_valid has {len(final_valid_tool_call_messages)}."
                            )

                    if not final_valid_tool_call_messages:
                        logger.error(
                            f"Model {model_id} returned tool calls but all were filtered out during final deduplication. "
                            f"Original tool calls: {tool_call_messages}"
                        )
                        # Skip tool call handling if no valid tool calls
                        break

                    assistant_message = {
                        "role": "assistant",
                        "content": full_answer_content
                        if full_answer_content
                        else "",  # Preserve text content that was streamed
                        "tool_calls": final_valid_tool_call_messages,
                    }

                    # Only Gemini models require reasoning_details to be echoed back
                    if reasoning_details is not None and str(model_id).startswith("google/gemini"):
                        assistant_message["reasoning_details"] = reasoning_details

                    # ULTIMATE FIX: Before adding assistant message, do one final check to ensure
                    # none of the tool call IDs in this message already exist in messages array
                    # This is the last line of defense against duplicate tool call IDs
                    all_existing_ids = set()
                    for msg in messages:
                        if msg.get("role") == "assistant" and msg.get("tool_calls"):
                            for tc in msg["tool_calls"]:
                                tc_id = tc.get("id", "").strip() if tc.get("id") else ""
                                if tc_id:
                                    all_existing_ids.add(tc_id)

                    # Also check for duplicates WITHIN this message itself
                    seen_in_this_message = set()
                    truly_unique_tool_calls = []
                    for tc in assistant_message["tool_calls"]:
                        tc_id = tc.get("id", "").strip() if tc.get("id") else ""
                        if not tc_id:
                            # Keep entries without IDs (they'll be validated by API)
                            truly_unique_tool_calls.append(tc)
                            continue

                        # Check if this ID already exists in previous messages
                        if tc_id in all_existing_ids:
                            logger.error(
                                f"CRITICAL: Prevented adding duplicate tool call ID '{tc_id}' to messages array. "
                                f"This ID already exists in a previous assistant message."
                            )
                            continue

                        # Check if this ID already exists in this same message
                        if tc_id in seen_in_this_message:
                            logger.error(
                                f"CRITICAL: Prevented adding duplicate tool call ID '{tc_id}' within the same assistant message. "
                                f"This should have been caught earlier."
                            )
                            continue

                        seen_in_this_message.add(tc_id)
                        all_existing_ids.add(tc_id)  # Track it so we don't add it twice
                        truly_unique_tool_calls.append(tc)

                    # Only add the assistant message if it has unique tool calls
                    if truly_unique_tool_calls:
                        # Count total tool calls and check if we've exceeded the limit
                        total_tool_calls_made += len(truly_unique_tool_calls)
                        if total_tool_calls_made > max_total_tool_calls:
                            logger.warning(
                                f"Model {model_id} exceeded max total tool calls ({max_total_tool_calls}). "
                                f"Total tool calls made: {total_tool_calls_made}. "
                                f"Breaking out of tool call loop to prevent excessive looping."
                            )
                            # Add a message telling the model to stop and provide an answer
                            messages.append(
                                {
                                    "role": "user",
                                    "content": "🚨 STOP: You have made too many tool calls. Please provide your answer now based on the information you have already gathered. Do not make any more tool calls.",
                                }
                            )
                            break

                        assistant_message["tool_calls"] = truly_unique_tool_calls
                        messages.append(assistant_message)
                        logger.info(
                            f"Added assistant message with {len(truly_unique_tool_calls)} unique tool calls to messages array. "
                            f"Total tool calls made so far: {total_tool_calls_made}/{max_total_tool_calls}. "
                            f"Tool call IDs: {[tc.get('id') for tc in truly_unique_tool_calls if tc.get('id')]}"
                        )
                    else:
                        logger.error(
                            f"CRITICAL: Skipping assistant message because all tool calls were duplicates. "
                            f"Original had {len(assistant_message['tool_calls'])} tool calls. "
                            f"This should not happen - breaking out of tool call loop."
                        )
                        # Break out of the tool call loop since we have nothing new to add
                        break

                    # Deduplicate tool results by tool_call_id to prevent duplicates
                    # Collect existing tool_call_ids from tool messages
                    existing_tool_result_ids = set()
                    for msg in messages:
                        if msg.get("role") == "tool" and msg.get("tool_call_id"):
                            existing_tool_result_ids.add(msg["tool_call_id"])

                    # Only add tool results that don't already exist in messages
                    for result in tool_results:
                        result_id = (
                            result.get("tool_call_id", "").strip()
                            if result.get("tool_call_id")
                            else ""
                        )
                        if result_id and result_id not in existing_tool_result_ids:
                            # If this is the last iteration, add a forceful stop instruction
                            if tool_call_iteration >= max_tool_call_iterations:
                                original_content = result.get("content", "")
                                result["content"] = (
                                    original_content
                                    + "\n\nPlease provide your answer now based on the information above."
                                )

                            messages.append(
                                {
                                    "role": "tool",
                                    "tool_call_id": result_id,
                                    "content": result["content"],
                                }
                            )
                            existing_tool_result_ids.add(result_id)
                        elif result_id in existing_tool_result_ids:
                            logger.warning(
                                f"Model {model_id} returned tool result with duplicate tool_call_id '{result_id}', skipping duplicate."
                            )

                    # Continue conversation with search results
                    # Yield keepalive before making continuation API call to reset frontend timeout
                    # Gemini 3 Pro Preview can take time to start streaming after receiving tool results
                    yield " "

                    # Final validation: check entire messages array for duplicate tool call IDs
                    # This is a last safety check before sending to API
                    all_tool_call_ids_in_messages = []
                    for msg in messages:
                        if msg.get("role") == "assistant" and msg.get("tool_calls"):
                            for tc in msg["tool_calls"]:
                                if tc.get("id"):
                                    all_tool_call_ids_in_messages.append(tc["id"])

                    # Check for duplicates
                    seen_ids = set()
                    duplicate_ids = []
                    for tc_id in all_tool_call_ids_in_messages:
                        if tc_id in seen_ids:
                            duplicate_ids.append(tc_id)
                        else:
                            seen_ids.add(tc_id)

                    if duplicate_ids:
                        logger.error(
                            f"CRITICAL: Model {model_id} messages array contains duplicate tool call IDs before API call: {duplicate_ids}. "
                            f"This should have been caught earlier. Attempting to fix by removing duplicates from messages."
                        )
                        # Remove duplicates by keeping only the first occurrence of each tool call ID
                        fixed_messages = []
                        tool_call_ids_added = set()
                        for msg in messages:
                            if msg.get("role") == "assistant" and msg.get("tool_calls"):
                                # Filter out duplicate tool calls
                                unique_tool_calls = []
                                for tc in msg["tool_calls"]:
                                    tc_id = tc.get("id", "").strip() if tc.get("id") else ""
                                    if tc_id and tc_id not in tool_call_ids_added:
                                        tool_call_ids_added.add(tc_id)
                                        unique_tool_calls.append(tc)
                                    elif tc_id in tool_call_ids_added:
                                        logger.warning(
                                            f"Removing duplicate tool call ID '{tc_id}' from assistant message before API call."
                                        )

                                if unique_tool_calls:
                                    # Create new message with deduplicated tool calls
                                    fixed_msg = msg.copy()
                                    fixed_msg["tool_calls"] = unique_tool_calls
                                    fixed_messages.append(fixed_msg)
                                else:
                                    # Skip assistant message if all tool calls were duplicates
                                    logger.warning(
                                        "Skipping assistant message with all duplicate tool calls."
                                    )
                            else:
                                # Keep non-assistant messages as-is
                                fixed_messages.append(msg)

                        messages = fixed_messages
                        logger.info(
                            f"Fixed messages array by removing {len(duplicate_ids)} duplicate tool call IDs."
                        )

                    # ONE MORE FINAL CHECK: Verify no duplicates exist before API call
                    # This is the absolute last check before sending to API
                    final_check_ids = []
                    for msg in messages:
                        if msg.get("role") == "assistant" and msg.get("tool_calls"):
                            for tc in msg["tool_calls"]:
                                if tc.get("id"):
                                    final_check_ids.append(tc["id"])

                    final_check_duplicates = [
                        id for id in final_check_ids if final_check_ids.count(id) > 1
                    ]
                    if final_check_duplicates:
                        logger.error(
                            f"CRITICAL: Found {len(set(final_check_duplicates))} duplicate tool call IDs after all fixes: {set(final_check_duplicates)}. "
                            f"This is a serious bug - attempting emergency fix."
                        )
                        # Emergency fix: rebuild messages array with only unique tool calls
                        emergency_fixed_messages = []
                        emergency_seen_ids = set()
                        for msg in messages:
                            if msg.get("role") == "assistant" and msg.get("tool_calls"):
                                emergency_unique_tcs = []
                                for tc in msg["tool_calls"]:
                                    tc_id = tc.get("id", "").strip() if tc.get("id") else ""
                                    if tc_id and tc_id not in emergency_seen_ids:
                                        emergency_seen_ids.add(tc_id)
                                        emergency_unique_tcs.append(tc)
                                if emergency_unique_tcs:
                                    emergency_msg = msg.copy()
                                    emergency_msg["tool_calls"] = emergency_unique_tcs
                                    emergency_fixed_messages.append(emergency_msg)
                            else:
                                emergency_fixed_messages.append(msg)
                        messages = emergency_fixed_messages
                        logger.info(
                            "Emergency fix applied - messages array rebuilt with unique tool calls only."
                        )

                    # Make another API call with updated messages
                    # Log all tool call IDs in messages for debugging
                    all_tc_ids_in_final_messages = []
                    for msg in messages:
                        if msg.get("role") == "assistant" and msg.get("tool_calls"):
                            for tc in msg["tool_calls"]:
                                if tc.get("id"):
                                    all_tc_ids_in_final_messages.append(tc["id"])

                    # Also log tool result IDs for debugging
                    all_tool_result_ids_in_messages = []
                    for msg in messages:
                        if msg.get("role") == "tool" and msg.get("tool_call_id"):
                            all_tool_result_ids_in_messages.append(msg["tool_call_id"])

                    logger.info(
                        f"Making continuation API call for model {model_id} (iteration {tool_call_iteration}). "
                        f"Total messages: {len(messages)}, Tool call IDs: {all_tc_ids_in_final_messages}, "
                        f"Tool result IDs: {all_tool_result_ids_in_messages}"
                    )
                    log_message_structure(messages)

                    # Final validation: Check for duplicate tool result IDs
                    tool_result_id_counts = {}
                    for result_id in all_tool_result_ids_in_messages:
                        tool_result_id_counts[result_id] = (
                            tool_result_id_counts.get(result_id, 0) + 1
                        )

                    duplicate_tool_result_ids = [
                        rid for rid, count in tool_result_id_counts.items() if count > 1
                    ]
                    if duplicate_tool_result_ids:
                        logger.error(
                            f"CRITICAL: Found duplicate tool result IDs before API call: {duplicate_tool_result_ids}. "
                            f"This will cause 'rs_' resource ID conflicts. Attempting to fix."
                        )
                        # Remove duplicate tool results, keeping only the first occurrence
                        fixed_messages_tool_results = []
                        seen_tool_result_ids = set()
                        for msg in messages:
                            if msg.get("role") == "tool" and msg.get("tool_call_id"):
                                result_id = msg["tool_call_id"]
                                if result_id not in seen_tool_result_ids:
                                    seen_tool_result_ids.add(result_id)
                                    fixed_messages_tool_results.append(msg)
                                else:
                                    logger.warning(
                                        f"Removing duplicate tool result with tool_call_id '{result_id}'"
                                    )
                            else:
                                fixed_messages_tool_results.append(msg)
                        messages = fixed_messages_tool_results
                        logger.info(
                            f"Fixed messages array by removing {len(duplicate_tool_result_ids)} duplicate tool result IDs."
                        )

                    # ONE MORE CHECK: Verify the entire messages array structure is valid
                    # Check for any duplicate message content that might cause resource ID conflicts
                    assistant_messages_with_tools = []
                    for msg in messages:
                        if msg.get("role") == "assistant" and msg.get("tool_calls"):
                            assistant_messages_with_tools.append(msg)

                    # Check if we have multiple assistant messages with identical tool_calls (would cause rs_ conflicts)
                    tool_calls_signatures = []
                    for msg in assistant_messages_with_tools:
                        # Create a signature based on tool call IDs and function names
                        signature = tuple(
                            sorted(
                                [
                                    (tc.get("id"), tc.get("function", {}).get("name"))
                                    for tc in msg.get("tool_calls", [])
                                    if tc.get("id")
                                ]
                            )
                        )
                        tool_calls_signatures.append(signature)

                    duplicate_signatures = [
                        sig for sig in tool_calls_signatures if tool_calls_signatures.count(sig) > 1
                    ]
                    if duplicate_signatures:
                        logger.error(
                            f"CRITICAL: Found {len(set(duplicate_signatures))} assistant messages with identical tool_calls signatures. "
                            f"This will cause 'rs_' resource ID conflicts. Signatures: {set(duplicate_signatures)}"
                        )

                    # Check for duplicate tool result content (API provider might generate rs_ IDs based on content hash)
                    tool_result_contents = {}
                    for msg in messages:
                        if (
                            msg.get("role") == "tool"
                            and msg.get("tool_call_id")
                            and msg.get("content")
                        ):
                            result_id = msg["tool_call_id"]
                            content = msg["content"]
                            # Create a hash of the content to detect duplicates
                            content_hash = hash(
                                content[:1000]
                            )  # Hash first 1000 chars to detect similar content
                            if content_hash in tool_result_contents:
                                existing_id = tool_result_contents[content_hash]
                                logger.warning(
                                    f"Found tool result with similar content hash. "
                                    f"Current tool_call_id: {result_id}, Previous tool_call_id: {existing_id}. "
                                    f"This might cause rs_ resource ID conflicts."
                                )
                            else:
                                tool_result_contents[content_hash] = result_id

                    api_params_continue = {
                        "model": model_id,
                        "messages": messages,
                        "timeout": settings.individual_model_timeout,
                        "max_tokens": max_tokens,
                        "stream": True,
                    }
                    if temperature is not None and get_model_supports_temperature(model_id):
                        api_params_continue["temperature"] = max(0.0, min(2.0, temperature))
                    if top_p is not None:
                        api_params_continue["top_p"] = max(0.0, min(1.0, top_p))

                    # Only include tools parameter on first iteration; in continuations tools are already in context.
                    if tools and tool_call_iteration == 1:
                        api_params_continue["tools"] = tools
                        logger.debug(
                            f"Including tools parameter in continuation request (iteration {tool_call_iteration})"
                        )
                    elif tools and tool_call_iteration > 1:
                        logger.debug(
                            f"Omitting tools parameter in continuation request (iteration {tool_call_iteration}) "
                            f"to avoid potential rs_ resource ID conflicts. Tools are already in conversation context."
                        )
                        # Omit tool_choice for continuation requests too (same reason as above)
                        # api_params_continue["tool_choice"] = "auto"

                    continue_extra: dict[str, Any] = {}
                    reasoning_body = openrouter_reasoning_request_body(
                        model_id, effort=reasoning_effort, max_tokens=max_tokens
                    )
                    if reasoning_body is not None:
                        continue_extra["reasoning"] = reasoning_body
                    if use_openrouter_plugin:
                        continue_extra["plugins"] = [
                            openrouter_web_plugin(native=use_native_plugin)
                        ]
                    if continue_extra:
                        api_params_continue["extra_body"] = continue_extra

                    try:
                        # Use client with tool headers when tools are enabled (required by OpenRouter for provider routing)
                        if tools:
                            # Try using extra_headers parameter first (if supported by SDK)
                            # Fall back to _cl_tools if extra_headers doesn't work
                            try:
                                response_continue = _cl.chat.completions.create(
                                    **api_params_continue,
                                    extra_headers={
                                        "HTTP-Referer": "https://compareintel.com",
                                        "X-Title": "CompareIntel",
                                    },
                                )
                            except TypeError:
                                # extra_headers not supported, use client with default headers
                                response_continue = _cl_tools.chat.completions.create(
                                    **api_params_continue
                                )
                        else:
                            response_continue = _cl.chat.completions.create(**api_params_continue)
                    except Exception as api_error:
                        # Log detailed error information for debugging
                        error_str = str(api_error)
                        error_str_lower = error_str.lower()

                        # Log the full error and messages structure for debugging
                        logger.error(
                            f"API error for model {model_id} continuation (iteration {tool_call_iteration}): {error_str}"
                        )

                        # Log tool call IDs that were sent
                        logger.error(
                            f"Tool call IDs that were sent in continuation request: {all_tc_ids_in_final_messages}"
                        )

                        # Check if this is a duplicate ID error
                        if "duplicate" in error_str_lower or "rs_" in error_str:
                            logger.error(
                                f"DUPLICATE ID ERROR DETECTED: Model {model_id} returned duplicate ID error. "
                                f"Error: {error_str}. "
                                f"Tool call IDs sent: {all_tc_ids_in_final_messages}. "
                                f"This suggests duplicates are still reaching the API despite all our checks."
                            )

                        # Log warning if we get a 404 with tools (model may not support tool calling)
                        if ("404" in error_str_lower or "not found" in error_str_lower) and tools:
                            logger.warning(
                                f"Model {model_id} returned 404 when tools were included in continuation. "
                                f"Error: {api_error}"
                            )
                        raise

                    tool_calls_accumulated = {}
                    tool_call_ids_seen = set()
                    finish_reason = None
                    reasoning_details_continue = None  # Track reasoning details in continuation

                    # Stream the continuation response
                    text_tap = _ModelTextTap(enabled=tools is not None)
                    for chunk in response_continue:
                        last_chunk = chunk  # Store last chunk for usage data
                        if chunk.choices and len(chunk.choices) > 0:
                            delta = chunk.choices[0].delta

                            # Capture reasoning_details from continuation response (for recursive tool calls)
                            if hasattr(delta, "reasoning_details") and delta.reasoning_details:
                                reasoning_details_continue = delta.reasoning_details
                            elif (
                                hasattr(chunk.choices[0], "reasoning_details")
                                and chunk.choices[0].reasoning_details
                            ):
                                reasoning_details_continue = chunk.choices[0].reasoning_details

                            rp_cont = _reasoning_stream_payload(delta, chunk.choices[0])
                            if rp_cont:
                                saw_reasoning = True
                                yield rp_cont

                            # Handle tool calls in continuation (recursive)
                            if hasattr(delta, "tool_calls") and delta.tool_calls:
                                for tool_call_delta in delta.tool_calls:
                                    idx = tool_call_delta.index

                                    # Get tool call ID if present
                                    tool_call_id_from_delta = ""
                                    if hasattr(tool_call_delta, "id") and tool_call_delta.id:
                                        tool_call_id_from_delta = tool_call_delta.id

                                    # Skip if this tool call ID was already seen anywhere (prevent duplicates)
                                    if tool_call_id_from_delta:
                                        if tool_call_id_from_delta in all_tool_call_ids_ever_seen:
                                            logger.warning(
                                                f"Model {model_id} returned duplicate tool call ID '{tool_call_id_from_delta}' at index {idx} in continuation delta, skipping duplicate."
                                            )
                                            continue
                                        all_tool_call_ids_ever_seen.add(tool_call_id_from_delta)

                                    # Also check local set for this batch
                                    if (
                                        tool_call_id_from_delta
                                        and tool_call_id_from_delta in tool_call_ids_seen
                                    ):
                                        logger.warning(
                                            f"Model {model_id} returned duplicate tool call ID '{tool_call_id_from_delta}' at index {idx} in continuation delta (local duplicate), skipping."
                                        )
                                        continue

                                    if idx not in tool_calls_accumulated:
                                        tool_calls_accumulated[idx] = {
                                            "id": "",
                                            "type": "function",
                                            "function": {"name": "", "arguments": ""},
                                        }

                                    tc = tool_calls_accumulated[idx]

                                    if tool_call_id_from_delta:
                                        tc["id"] = tool_call_id_from_delta
                                        tool_call_ids_seen.add(tool_call_id_from_delta)

                                    if hasattr(tool_call_delta, "function"):
                                        if (
                                            hasattr(tool_call_delta.function, "name")
                                            and tool_call_delta.function.name
                                        ):
                                            tc["function"]["name"] = tool_call_delta.function.name
                                        if (
                                            hasattr(tool_call_delta.function, "arguments")
                                            and tool_call_delta.function.arguments
                                        ):
                                            tc["function"]["arguments"] += (
                                                tool_call_delta.function.arguments
                                            )

                            # Yield content chunks
                            # Check delta.content first (standard streaming)
                            if hasattr(delta, "content") and delta.content:
                                visible = text_tap.delta(delta.content)
                                warning = take_visible(visible, "continuation streaming response")
                                if warning:
                                    yield warning
                                    break
                                if visible:
                                    yield visible

                            # Also check message.content in final chunk (some models like GPT-5 return content here)
                            # This handles cases where content is only in the final chunk's message object
                            if hasattr(chunk.choices[0], "message") and chunk.choices[0].message:
                                message = chunk.choices[0].message
                                if hasattr(message, "content") and message.content:
                                    visible = text_tap.message(message.content)
                                    warning = take_visible(
                                        visible, "continuation streaming response"
                                    )
                                    if warning:
                                        yield warning
                                        break
                                    if visible:
                                        yield visible

                                # Also check message.tool_calls in final chunk (some models like GPT-5 Chat return tool_calls here)
                                # This handles cases where tool_calls are only in the final chunk's message object
                                if hasattr(message, "tool_calls") and message.tool_calls:
                                    for tool_call in message.tool_calls:
                                        idx = (
                                            tool_call.index
                                            if hasattr(tool_call, "index")
                                            else len(tool_calls_accumulated)
                                        )

                                        # Get tool call ID if present
                                        tool_call_id_from_message = ""
                                        if hasattr(tool_call, "id") and tool_call.id:
                                            tool_call_id_from_message = tool_call.id

                                        # Skip if this tool call ID was already seen anywhere (prevent duplicates)
                                        if tool_call_id_from_message:
                                            if (
                                                tool_call_id_from_message
                                                in all_tool_call_ids_ever_seen
                                            ):
                                                logger.warning(
                                                    f"Model {model_id} returned duplicate tool call ID '{tool_call_id_from_message}' at index {idx} in continuation message.tool_calls, skipping duplicate."
                                                )
                                                continue
                                            all_tool_call_ids_ever_seen.add(
                                                tool_call_id_from_message
                                            )

                                        # Also check local set for this batch
                                        if (
                                            tool_call_id_from_message
                                            and tool_call_id_from_message in tool_call_ids_seen
                                        ):
                                            logger.warning(
                                                f"Model {model_id} returned duplicate tool call ID '{tool_call_id_from_message}' at index {idx} in continuation message.tool_calls (local duplicate), skipping."
                                            )
                                            continue

                                        # Initialize tool call structure if needed
                                        if idx not in tool_calls_accumulated:
                                            tool_calls_accumulated[idx] = {
                                                "id": "",
                                                "type": "function",
                                                "function": {"name": "", "arguments": ""},
                                            }

                                        tc = tool_calls_accumulated[idx]

                                        # Update tool call ID (prefer message tool_call ID as it's complete)
                                        if tool_call_id_from_message:
                                            tc["id"] = tool_call_id_from_message
                                            tool_call_ids_seen.add(tool_call_id_from_message)

                                        # Update function name and arguments (prefer message tool_call as it's complete)
                                        if hasattr(tool_call, "function"):
                                            if (
                                                hasattr(tool_call.function, "name")
                                                and tool_call.function.name
                                            ):
                                                tc["function"]["name"] = tool_call.function.name
                                            if (
                                                hasattr(tool_call.function, "arguments")
                                                and tool_call.function.arguments
                                            ):
                                                # For message tool_calls, arguments are complete, not incremental
                                                tc["function"]["arguments"] = (
                                                    tool_call.function.arguments
                                                )

                            # Capture finish reason from last chunk
                            if chunk.choices[0].finish_reason:
                                finish_reason = chunk.choices[0].finish_reason

                        # Extract usage data from chunk if available
                        if hasattr(chunk, "usage") and chunk.usage:
                            merged = token_usage_from_openrouter_usage(chunk.usage)
                            if merged:
                                usage_data = merged

                    # Update reasoning_details for next iteration (if we have recursive tool calls)
                    if reasoning_details_continue is not None:
                        reasoning_details = reasoning_details_continue

                    tail = text_tap.finish()
                    warning = take_visible(tail, "continuation streaming response")
                    if warning:
                        yield warning
                    elif tail:
                        yield tail
                    if tools and not repetition_detected:
                        action = apply_leaked_tool_calls(
                            text_tap.parse(),
                            model_id=model_id,
                            tool_calls_accumulated=tool_calls_accumulated,
                            seen_ids=all_tool_call_ids_ever_seen,
                            visible_text=full_answer_content,
                            allow_retry=False,
                            recovery_used=leak_recovery_used,
                            messages=messages,
                        )
                        leak_recovery_used = action.recovery_used
                        if action.added:
                            finish_reason = "tool_calls"

                    # Continue when this round collected tool calls, even if the
                    # provider closed with stop instead of tool_calls.
                    if repetition_detected or not tool_calls_accumulated:
                        break

            # If loop exited due to max iterations but model wanted more tool calls,
            # make a final call WITHOUT tools to force the model to provide an answer
            if tool_call_iteration >= max_tool_call_iterations and (
                finish_reason == "tool_calls" or tool_calls_accumulated
            ):
                logger.info(
                    f"Model {model_id} hit max tool call iterations ({max_tool_call_iterations}) "
                    f"but still wanted to make tool calls. Making final completion call without tools."
                )

                # Add a user message asking for final answer with validation requirements
                validation_note = ""
                # Check if any search tools were used
                search_tools_used = False
                for msg in messages:
                    if msg.get("role") == "assistant" and msg.get("tool_calls"):
                        for tc in msg["tool_calls"]:
                            if tc.get("function", {}).get("name") == "search_web":
                                search_tools_used = True
                                break
                        if search_tools_used:
                            break

                # If no search tools were used but query is time-sensitive, add validation note
                if enable_web_search and not search_tools_used and is_time_sensitive_query(prompt):
                    validation_note = " IMPORTANT: If you did not use search_web for this time-sensitive query, please explicitly state that you were unable to retrieve current information and that any data provided is historical or estimated, not current."

                messages.append(
                    {
                        "role": "user",
                        "content": f"Please provide your answer now based on all the information you have gathered. Do not search for more information.{validation_note}",
                    }
                )

                # Make final API call WITHOUT tools to force completion
                try:
                    final_params = {
                        "model": model_id,
                        "messages": messages,
                        "timeout": settings.individual_model_timeout,
                        "max_tokens": max_tokens,
                        "stream": True,
                    }
                    if temperature is not None and get_model_supports_temperature(model_id):
                        final_params["temperature"] = max(0.0, min(2.0, temperature))
                    if top_p is not None:
                        final_params["top_p"] = max(0.0, min(1.0, top_p))
                    reasoning_body = openrouter_reasoning_request_body(
                        model_id, effort=reasoning_effort, max_tokens=max_tokens
                    )
                    if reasoning_body is not None:
                        final_params["extra_body"] = {"reasoning": reasoning_body}
                    final_response = _cl.chat.completions.create(**final_params)

                    # Stream the final response
                    text_tap = _ModelTextTap(enabled=tools is not None)
                    for chunk in final_response:
                        last_chunk = chunk
                        if chunk.choices and len(chunk.choices) > 0:
                            delta = chunk.choices[0].delta

                            rp_final = _reasoning_stream_payload(delta, chunk.choices[0])
                            if rp_final:
                                yield rp_final

                            if hasattr(delta, "content") and delta.content:
                                visible = text_tap.delta(delta.content)
                                warning = take_visible(visible, "final completion response")
                                if warning:
                                    yield warning
                                    break
                                if visible:
                                    yield visible

                            # Also check message.content in final chunk
                            if hasattr(chunk.choices[0], "message") and chunk.choices[0].message:
                                message = chunk.choices[0].message
                                if hasattr(message, "content") and message.content:
                                    visible = text_tap.message(message.content)
                                    warning = take_visible(visible, "final completion response")
                                    if warning:
                                        yield warning
                                        break
                                    if visible:
                                        yield visible

                            if chunk.choices[0].finish_reason:
                                finish_reason = chunk.choices[0].finish_reason

                        if hasattr(chunk, "usage") and chunk.usage:
                            merged = token_usage_from_openrouter_usage(chunk.usage)
                            if merged:
                                usage_data = merged
                    tail = text_tap.finish()
                    warning = take_visible(tail, "final completion response")
                    if warning:
                        yield warning
                    elif tail:
                        yield tail
                except Exception as final_error:
                    logger.error(
                        f"Error in final completion call for model {model_id}: {final_error}"
                    )
                    # Don't raise - we've already provided some response

            # Extract usage data from last chunk if available (from continuation response)
            if last_chunk and hasattr(last_chunk, "usage") and last_chunk.usage:
                merged = token_usage_from_openrouter_usage(last_chunk.usage)
                if merged:
                    usage_data = merged

            # Check if the last assistant message had text content that suggests an incomplete response
            # Common patterns: ends with ":", "Let me", "I'll", etc.
            # This handles cases where models generate explanatory text before tool calls but don't complete
            if messages and len(messages) > 0:
                # Find the last assistant message
                last_assistant_msg = None
                for msg in reversed(messages):
                    if msg.get("role") == "assistant":
                        last_assistant_msg = msg
                        break

                if last_assistant_msg:
                    last_assistant_content = last_assistant_msg.get("content", "")
                    if last_assistant_content and isinstance(last_assistant_content, str):
                        # Check for incomplete response patterns
                        # These patterns indicate the model started to explain what it will do but didn't complete
                        incomplete_patterns = [
                            "let me get",
                            "let me try",
                            "let me check",
                            "i'll check",
                            "i'll get",
                            "i'll try",
                        ]
                        content_lower = last_assistant_content.lower().strip()
                        ends_with_colon = content_lower.endswith(":")
                        # Check if content starts with incomplete pattern (strong indicator)
                        starts_with_incomplete = any(
                            content_lower.startswith(pattern) for pattern in incomplete_patterns
                        )
                        # Check if last sentence contains incomplete pattern (more specific than checking entire content)
                        last_sentence = (
                            content_lower.split(".")[-1].strip()
                            if "." in content_lower
                            else content_lower
                        )
                        last_sentence_incomplete = any(
                            pattern in last_sentence for pattern in incomplete_patterns
                        )

                        # If response looks incomplete (ends with colon, starts with incomplete phrase, or last sentence has incomplete phrase),
                        # and we're not in a tool call loop, force a completion call
                        if (
                            ends_with_colon or starts_with_incomplete or last_sentence_incomplete
                        ) and finish_reason != "tool_calls":
                            logger.info(
                                f"Model {model_id} generated potentially incomplete response: '{last_assistant_content[:100]}...' "
                                f"Detected incomplete pattern. Forcing completion."
                            )

                            # Add a user message asking for completion
                            messages.append(
                                {
                                    "role": "user",
                                    "content": "Please complete your response. Provide the answer to the user's question.",
                                }
                            )

                            # Make completion call WITHOUT tools
                            try:
                                completion_params = {
                                    "model": model_id,
                                    "messages": messages,
                                    "timeout": settings.individual_model_timeout,
                                    "max_tokens": max_tokens,
                                    "stream": True,
                                }
                                if temperature is not None and get_model_supports_temperature(
                                    model_id
                                ):
                                    completion_params["temperature"] = max(
                                        0.0, min(2.0, temperature)
                                    )
                                if top_p is not None:
                                    completion_params["top_p"] = max(0.0, min(1.0, top_p))
                                reasoning_body = openrouter_reasoning_request_body(
                                    model_id, effort=reasoning_effort, max_tokens=max_tokens
                                )
                                if reasoning_body is not None:
                                    completion_params["extra_body"] = {"reasoning": reasoning_body}
                                completion_response = _cl.chat.completions.create(
                                    **completion_params
                                )

                                # Stream the completion response
                                text_tap = _ModelTextTap(enabled=tools is not None)
                                for chunk in completion_response:
                                    last_chunk = chunk
                                    if chunk.choices and len(chunk.choices) > 0:
                                        delta = chunk.choices[0].delta

                                        rp_inc = _reasoning_stream_payload(delta, chunk.choices[0])
                                        if rp_inc:
                                            saw_reasoning = True
                                            yield rp_inc

                                        if hasattr(delta, "content") and delta.content:
                                            visible = text_tap.delta(delta.content)
                                            warning = take_visible(
                                                visible, "incomplete response completion"
                                            )
                                            if warning:
                                                yield warning
                                                break
                                            if visible:
                                                yield visible

                                        # Also check message.content in final chunk
                                        if (
                                            hasattr(chunk.choices[0], "message")
                                            and chunk.choices[0].message
                                        ):
                                            message = chunk.choices[0].message
                                            if hasattr(message, "content") and message.content:
                                                visible = text_tap.message(message.content)
                                                warning = take_visible(
                                                    visible, "incomplete response completion"
                                                )
                                                if warning:
                                                    yield warning
                                                    break
                                                if visible:
                                                    yield visible

                                        if chunk.choices[0].finish_reason:
                                            finish_reason = chunk.choices[0].finish_reason

                                    if hasattr(chunk, "usage") and chunk.usage:
                                        merged = token_usage_from_openrouter_usage(chunk.usage)
                                        if merged:
                                            usage_data = merged
                                tail = text_tap.finish()
                                warning = take_visible(tail, "incomplete response completion")
                                if warning:
                                    yield warning
                                elif tail:
                                    yield tail
                            except Exception as completion_error:
                                logger.error(
                                    f"Error in incomplete response completion call for model {model_id}: {completion_error}"
                                )
                                # Don't raise - we've already provided some response

            # After streaming completes, handle finish_reason warnings.
            # Repetition detection already yielded its own notice and sets finish_reason.
            reasoning_gap = reasoning_only_answer_notice(
                full_answer_content,
                saw_reasoning=saw_reasoning,
                finish_reason=finish_reason,
                has_image=image_count > 0,
            )
            if (
                reasoning_gap
                and not repetition_detected
                and finish_reason not in LENGTH_CUTOFF_FINISH_REASONS
            ):
                logger.warning(
                    "reasoning_only recovery triggered %s",
                    _reasoning_only_log_fields(
                        model_id=model_id,
                        finish_reason=finish_reason,
                        tool_rounds=tool_call_iteration,
                        tool_calls_collected=total_tool_calls_made,
                        answer_text=full_answer_content,
                    ),
                )
                messages.append(
                    {
                        "role": "user",
                        "content": REASONING_ONLY_RECOVERY_USER_MESSAGE,
                    }
                )
                try:
                    recovery_params: dict[str, Any] = {
                        "model": model_id,
                        "messages": messages,
                        "timeout": settings.individual_model_timeout,
                        "max_tokens": max_tokens,
                        "stream": True,
                    }
                    if temperature is not None and get_model_supports_temperature(model_id):
                        recovery_params["temperature"] = max(0.0, min(2.0, temperature))
                    if top_p is not None:
                        recovery_params["top_p"] = max(0.0, min(1.0, top_p))
                    reasoning_body = openrouter_reasoning_request_body(
                        model_id, effort=reasoning_effort, max_tokens=max_tokens
                    )
                    if reasoning_body is not None:
                        recovery_params["extra_body"] = {"reasoning": reasoning_body}
                    recovery_response = _cl.chat.completions.create(**recovery_params)

                    text_tap = _ModelTextTap(enabled=tools is not None)
                    for chunk in recovery_response:
                        last_chunk = chunk
                        if chunk.choices and len(chunk.choices) > 0:
                            delta = chunk.choices[0].delta

                            rp_recovery = _reasoning_stream_payload(delta, chunk.choices[0])
                            if rp_recovery:
                                saw_reasoning = True
                                yield rp_recovery

                            if hasattr(delta, "content") and delta.content:
                                visible = text_tap.delta(delta.content)
                                warning = take_visible(visible, "reasoning-only recovery response")
                                if warning:
                                    yield warning
                                    break
                                if visible:
                                    yield visible

                            if hasattr(chunk.choices[0], "message") and chunk.choices[0].message:
                                message = chunk.choices[0].message
                                if hasattr(message, "content") and message.content:
                                    visible = text_tap.message(message.content)
                                    warning = take_visible(
                                        visible, "reasoning-only recovery response"
                                    )
                                    if warning:
                                        yield warning
                                        break
                                    if visible:
                                        yield visible

                            if chunk.choices[0].finish_reason:
                                finish_reason = chunk.choices[0].finish_reason

                        if hasattr(chunk, "usage") and chunk.usage:
                            merged = token_usage_from_openrouter_usage(chunk.usage)
                            if merged:
                                usage_data = merged
                    tail = text_tap.finish()
                    warning = take_visible(tail, "reasoning-only recovery response")
                    if warning:
                        yield warning
                    elif tail:
                        yield tail
                    if full_answer_content.strip():
                        logger.warning(
                            "reasoning_only recovery succeeded %s",
                            _reasoning_only_log_fields(
                                model_id=model_id,
                                finish_reason=finish_reason,
                                tool_rounds=tool_call_iteration,
                                tool_calls_collected=total_tool_calls_made,
                                answer_text=full_answer_content,
                            ),
                        )
                    else:
                        logger.warning(
                            "reasoning_only recovery failed %s",
                            _reasoning_only_log_fields(
                                model_id=model_id,
                                finish_reason=finish_reason,
                                tool_rounds=tool_call_iteration,
                                tool_calls_collected=total_tool_calls_made,
                                answer_text=full_answer_content,
                            ),
                        )
                except Exception as recovery_error:
                    logger.error(
                        "Error in reasoning-only recovery call for model %s: %s",
                        model_id,
                        recovery_error,
                    )
                    logger.warning(
                        "reasoning_only recovery failed %s",
                        _reasoning_only_log_fields(
                            model_id=model_id,
                            finish_reason=finish_reason,
                            tool_rounds=tool_call_iteration,
                            tool_calls_collected=total_tool_calls_made,
                            answer_text=full_answer_content,
                        ),
                    )

                reasoning_gap = reasoning_only_answer_notice(
                    full_answer_content,
                    saw_reasoning=saw_reasoning,
                    finish_reason=finish_reason,
                    has_image=image_count > 0,
                )
            if reasoning_gap:
                logger.warning(
                    "reasoning_only_answer_notice fired %s",
                    _reasoning_only_log_fields(
                        model_id=model_id,
                        finish_reason=finish_reason,
                        tool_rounds=tool_call_iteration,
                        tool_calls_collected=total_tool_calls_made,
                        answer_text=full_answer_content,
                    ),
                )
                yield reasoning_gap
            else:
                notice = truncation_notice(
                    finish_reason,
                    repetition_detected=repetition_detected,
                    credits_limited=credits_limited,
                )
                if notice:
                    yield notice
                elif finish_reason == "content_filter":
                    yield "\n\n⚠️ **Note:** Response stopped by content filter."

            if search_provider_label and (
                search_queries or search_sources or use_openrouter_plugin
            ):
                metadata = build_search_metadata(
                    queries=search_queries or ([prompt] if use_openrouter_plugin else []),
                    sources=search_sources,
                    provider=search_provider_label,  # type: ignore[arg-type]
                    searched_at=search_started_at,
                )
                yield search_metadata_event(metadata)

            if is_image_generation and image_count > 0 and usage_data is None:
                return {"image_count": image_count, "model_id": model_id}
            return usage_data

        except Exception as e:
            classified = classify_api_error(e)

            if classified.is_402_max_tokens and retry_count < max_retries:
                reduced_max_tokens = max(2048, int(max_tokens * 0.5))
                if reduced_max_tokens < max_tokens:
                    logger.info(
                        f"[API] 402 max_tokens error for {model_id} - retrying with reduced max_tokens: "
                        f"{max_tokens} -> {reduced_max_tokens}"
                    )
                    max_tokens = reduced_max_tokens
                    retry_count += 1
                    continue

            message = format_streaming_error_message(
                classified, model_id, settings.individual_model_timeout
            )
            yield message
            return None


def call_openrouter(
    prompt: str,
    model_id: str,
    mode: str = "standard",
    conversation_history: list[Any] | None = None,
    use_mock: bool = False,
) -> str:
    """
    Non-streaming wrapper for call_openrouter_streaming.
    Collects all chunks and returns the complete response as a string.

    This function is used by scripts that need synchronous, non-streaming responses.
    For production use, prefer call_openrouter_streaming for better performance.

    Args:
        prompt: User prompt text
        model_id: Model identifier
        mode: Mode string (unused, kept for backward compatibility)
        conversation_history: Optional conversation history
        use_mock: If True, return mock responses instead of calling API

    Returns:
        str: Complete response text

    Raises:
        Exception: If the API call fails or returns an error
    """
    try:
        # Collect all chunks from the streaming function
        chunks = []
        generator = call_openrouter_streaming(
            prompt=prompt,
            model_id=model_id,
            conversation_history=conversation_history,
            use_mock=use_mock,
        )

        for chunk in generator:
            if isinstance(chunk, str):
                chunks.append(chunk)
        response = "".join(chunks)

        # Check if response contains an error message
        if response.startswith("Error:"):
            raise Exception(response)

        # Clean the response
        response = clean_model_response(response)

        return response
    except Exception as e:
        # Re-raise exceptions from the streaming function
        error_str = str(e).lower()
        if "timeout" in error_str:
            raise Exception(f"Timeout calling model {model_id}")
        if "rate limit" in error_str or "429" in error_str:
            raise Exception(f"Rate limited when calling model {model_id}")
        if "not found" in error_str or "404" in error_str:
            raise Exception(f"Model {model_id} not available")
        if "unauthorized" in error_str or "401" in error_str:
            raise Exception(f"Authentication failed for model {model_id}")
