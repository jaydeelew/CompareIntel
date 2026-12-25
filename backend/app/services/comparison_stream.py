"""Streaming comparison service - generates SSE stream for model comparisons."""

from __future__ import annotations

import asyncio
import json
import logging
import math
import os
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Any

from openai import OpenAI

from ..config import get_history_entry_limit
from ..services.conversation_history import enforce_history_limit

if TYPE_CHECKING:
    from sqlalchemy.orm import Session
from ..attachment_storage import serialize_attached_images
from ..config.constants import OVERAGE_USD_PER_CREDIT
from ..config.settings import settings
from ..credit_manager import get_user_credits
from ..database import SessionLocal
from ..llm.registry import require_configured_openrouter_api_key
from ..llm.tokens import serialize_per_model_usage
from ..llm.web_search import (
    SEARCH_METADATA_STREAM_TYPE,
    SEARCH_STATUS_STREAM_TYPE,
    comparison_needs_plugin_router,
    model_has_native_web_search,
    model_is_image_generation,
    model_supports_tool_web_search,
    resolve_web_search_mode,
)
from ..llm.web_search_router import decide_auto_web_search
from ..model_runner import (
    MODELS_BY_PROVIDER,
    call_openrouter_streaming,
    clean_model_response,
    estimate_token_count,
    get_min_max_input_tokens,
    get_min_max_output_tokens,
    get_model_supports_image_generation,
)
from ..models import AppSettings, Conversation, User
from ..models import ConversationMessage as ConversationMessageModel
from ..rate_limiting import (
    check_anonymous_credits,
    deduct_anonymous_credits,
    deduct_user_credits,
)
from ..routers.api.dev import _default_model_stat
from ..search.factory import SearchProviderFactory

logger = logging.getLogger(__name__)


@dataclass
class StreamContext:
    """Context passed to generate_stream."""

    req: Any
    db: Session
    client_ip: str
    user_timezone: str
    user_location: str | None
    location_source: str | None
    num_models: int
    start_time: datetime
    user_id: int | None
    has_authenticated_user: bool
    is_overage: bool = False
    overage_charge: float = 0.0
    credits_remaining_ref: list[int] = field(default_factory=lambda: [0])
    model_stats: defaultdict[str, dict[str, Any]] = field(
        default_factory=lambda: defaultdict(_default_model_stat)
    )


def _search_sse_payload(chunk_data: dict[str, Any]) -> str | None:
    event_type = chunk_data.get("type")
    if event_type not in {SEARCH_STATUS_STREAM_TYPE, SEARCH_METADATA_STREAM_TYPE}:
        return None
    return f"data: {json.dumps(chunk_data)}\n\n"


def record_model_activity(
    activity: dict[str, float],
    model_id: str,
    now: float,
    *,
    synthetic_keepalive: bool = False,
) -> None:
    """Refresh the per-model inactivity clock.

    Synthetic SSE keepalives are emitted by the stream loop when the model
    worker has not produced a chunk. They must not count as activity: a model
    that stalls after reasoning would otherwise stay "in progress" forever.
    Chunks, reasoning, images, and keepalives the worker itself yields do count.
    """
    if synthetic_keepalive or not model_id:
        return
    activity[model_id] = now


async def generate_stream(ctx: StreamContext) -> Any:
    """
    Generate streaming response for all models.
    Async generator that yields SSE-formatted events.
    """
    from ..model_runner import count_conversation_tokens

    req = ctx.req
    is_follow_up_request = bool(req.conversation_history and len(req.conversation_history) > 0)
    if is_follow_up_request and ctx.user_id and req.conversation_id:
        locked_conv = (
            ctx.db.query(Conversation)
            .filter(
                Conversation.id == req.conversation_id,
                Conversation.user_id == ctx.user_id,
            )
            .first()
        )
        if locked_conv is not None:
            locked_mode = getattr(locked_conv, "composer_web_search_mode", None)
            if locked_mode:
                req.web_search_mode = locked_mode
                req.enable_web_search = locked_mode != "off"
            elif locked_conv.composer_web_search_enabled is not None:
                req.enable_web_search = bool(locked_conv.composer_web_search_enabled)
                req.web_search_mode = "auto" if req.enable_web_search else "off"

    req.web_search_mode = resolve_web_search_mode(
        getattr(req, "web_search_mode", None), getattr(req, "enable_web_search", False)
    )
    req.enable_web_search = req.web_search_mode != "off"

    credits_remaining = ctx.credits_remaining_ref
    model_stats = ctx.model_stats
    model_inactivity_timeout = settings.model_inactivity_timeout

    successful_models = 0
    failed_models = 0
    results_dict = {}
    images_dict: dict[str, list[str]] = {}
    search_metadata_dict: dict[str, dict[str, Any]] = {}
    done_sent: set[str] = set()
    total_input_tokens = 0
    total_output_tokens = 0
    total_effective_tokens = 0
    usage_data_dict = {}
    total_credits_used = Decimal(0)
    billing_fractional_total = Decimal(0)
    total_usd_for_log = Decimal(0)

    allow_mock_responses = os.environ.get("ENVIRONMENT") in ("development", "test")
    use_mock = False

    if ctx.has_authenticated_user and ctx.user_id:
        fresh_db = SessionLocal()
        try:
            fresh_user = fresh_db.query(User).filter(User.id == ctx.user_id).first()
            if fresh_user and fresh_user.mock_mode_enabled:
                if allow_mock_responses or fresh_user.role in ["admin", "super_admin"]:
                    use_mock = True
        finally:
            fresh_db.close()
    elif not ctx.has_authenticated_user:
        if allow_mock_responses:
            from ..cache import get_cached_app_settings

            def get_settings():
                return ctx.db.query(AppSettings).first()

            app_settings = get_cached_app_settings(get_settings)
            if app_settings and app_settings.anonymous_mock_mode_enabled:
                use_mock = True

    try:
        model_id = req.models[0] if req.models else None
        input_tokens = estimate_token_count(req.input_data, model_id=model_id)
        if req.conversation_history:
            input_tokens += count_conversation_tokens(req.conversation_history, model_id=model_id)

        effective_max_tokens = get_min_max_output_tokens(req.models)
        # Cap output by (context - input): some providers (e.g. StepFun) enforce input+output <= context_length
        min_max_input = get_min_max_input_tokens(req.models)
        context_safe_output_cap = max(1, min_max_input - input_tokens)
        effective_max_tokens = min(effective_max_tokens, context_safe_output_cap)
        # User override: cap output length if requested
        if req.max_tokens is not None:
            effective_max_tokens = min(effective_max_tokens, max(256, req.max_tokens))
        credits_limited = False
        credits_per_model = (
            Decimal(credits_remaining[0]) / Decimal(ctx.num_models)
            if ctx.num_models > 0
            else Decimal(0)
        )
        MIN_USABLE_OUTPUT_TOKENS = 300

        if credits_remaining[0] > 0 and credits_per_model < 2:
            effective_tokens_per_model = credits_per_model * Decimal(1000)
            max_output_tokens_calc = (effective_tokens_per_model - Decimal(input_tokens)) / Decimal(
                2.5
            )
            max_output_tokens_int = max(MIN_USABLE_OUTPUT_TOKENS, int(max_output_tokens_calc))
            if (
                max_output_tokens_int == MIN_USABLE_OUTPUT_TOKENS
                and max_output_tokens_calc < MIN_USABLE_OUTPUT_TOKENS
            ):
                logger.info(
                    f"Low credits per model ({credits_per_model:.2f}) - enforcing minimum "
                    f"usable response ({MIN_USABLE_OUTPUT_TOKENS} tokens)."
                )
            original_max_tokens = effective_max_tokens
            effective_max_tokens = min(effective_max_tokens, max_output_tokens_int)
            if effective_max_tokens < original_max_tokens:
                credits_limited = True

        plugin_search_for_comparison = False
        if req.web_search_mode == "always_on":
            plugin_search_for_comparison = True
        elif req.web_search_mode == "auto" and comparison_needs_plugin_router(
            req.models, req.web_search_mode
        ):
            plugin_search_for_comparison = decide_auto_web_search(req.input_data, use_mock=use_mock)

        if req.enable_web_search:
            logger.info(
                f"Web search requested for comparison with models: {req.models} "
                f"(mode={req.web_search_mode})."
            )

        logger.info(f"[MultiModel] Starting comparison for {len(req.models)} models: {req.models}")
        for mid in req.models:
            yield f"data: {json.dumps({'model': mid, 'type': 'start'})}\n\n"

        chunk_queue = asyncio.Queue()
        loop = asyncio.get_event_loop()
        executor = ThreadPoolExecutor(max_workers=max(len(req.models), 1))
        KEEPALIVE_INTERVAL = 10
        last_keepalive_sent: dict[str, float] = {}

        async def stream_single_model(model_id: str):
            model_content = ""
            chunk_count = 0

            try:
                enable_web_search_for_model = False
                search_provider_instance = None
                plugin_search_for_model = False
                is_image_gen = model_is_image_generation(model_id)

                if req.web_search_mode != "off" and not is_image_gen:
                    if model_supports_tool_web_search(model_id):
                        search_provider_instance = SearchProviderFactory.get_active_provider(ctx.db)
                        if search_provider_instance:
                            enable_web_search_for_model = True
                    elif plugin_search_for_comparison:
                        plugin_search_for_model = True
                        enable_web_search_for_model = True
                    elif req.web_search_mode == "always_on" and model_has_native_web_search(
                        model_id
                    ):
                        plugin_search_for_model = True
                        enable_web_search_for_model = True

                def process_stream_to_queue():
                    content = ""
                    count = 0
                    usage_data = None
                    last_chunk_was_keepalive = False
                    model_search_metadata = None

                    try:
                        logger.info(f"[MultiModel] {model_id}: thread started")
                        filtered_history = []
                        if req.conversation_history:
                            for msg in req.conversation_history:
                                if msg.role == "user":
                                    filtered_history.append(msg)
                                elif msg.role == "assistant":
                                    if msg.model_id is None or msg.model_id == model_id:
                                        filtered_history.append(msg)

                        per_model_client = (
                            None
                            if use_mock
                            else OpenAI(
                                api_key=require_configured_openrouter_api_key(),
                                base_url="https://openrouter.ai/api/v1",
                                default_headers={
                                    "HTTP-Referer": "https://compareintel.com",
                                    "X-Title": "CompareIntel",
                                },
                            )
                        )
                        attached_images_dicts = (
                            [img.model_dump() for img in req.attached_images]
                            if getattr(req, "attached_images", None)
                            else None
                        )
                        image_config = getattr(req, "image_config", None) or None

                        gen = call_openrouter_streaming(
                            req.input_data,
                            model_id,
                            filtered_history,
                            use_mock,
                            max_tokens_override=effective_max_tokens,
                            credits_limited=credits_limited,
                            enable_web_search=enable_web_search_for_model,
                            web_search_mode=req.web_search_mode if not is_image_gen else "off",
                            plugin_search_enabled=plugin_search_for_model,
                            search_provider=search_provider_instance,
                            user_timezone=ctx.user_timezone,
                            user_location=ctx.user_location,
                            location_source=ctx.location_source,
                            temperature=req.temperature,
                            top_p=req.top_p,
                            reasoning_effort=req.reasoning_effort,
                            attached_images=attached_images_dicts,
                            is_image_generation=is_image_gen,
                            image_config=image_config if is_image_gen else None,
                            _client=per_model_client,
                        )

                        logger.info(f"[MultiModel] {model_id}: calling API")
                        try:
                            while True:
                                chunk = next(gen)
                                if isinstance(chunk, dict) and chunk.get("type") == "image":
                                    asyncio.run_coroutine_threadsafe(
                                        chunk_queue.put(
                                            {
                                                "type": "image",
                                                "model": model_id,
                                                "url": chunk.get("url", ""),
                                            }
                                        ),
                                        loop,
                                    )
                                    continue
                                if isinstance(chunk, dict) and chunk.get("type") == "reasoning":
                                    asyncio.run_coroutine_threadsafe(
                                        chunk_queue.put(
                                            {
                                                "type": "reasoning",
                                                "model": model_id,
                                                "content": chunk.get("content") or "",
                                            }
                                        ),
                                        loop,
                                    )
                                    continue
                                if isinstance(chunk, dict) and chunk.get("type") in {
                                    SEARCH_STATUS_STREAM_TYPE,
                                    SEARCH_METADATA_STREAM_TYPE,
                                }:
                                    event = dict(chunk)
                                    event["model"] = model_id
                                    if chunk.get("type") == SEARCH_METADATA_STREAM_TYPE:
                                        model_search_metadata = {
                                            key: value
                                            for key, value in chunk.items()
                                            if key != "type"
                                        }
                                    asyncio.run_coroutine_threadsafe(
                                        chunk_queue.put(event),
                                        loop,
                                    )
                                    continue
                                is_keepalive = False
                                if chunk == " ":
                                    if len(content) == 0:
                                        is_keepalive = True
                                    elif content.rstrip() != content:
                                        is_keepalive = True
                                    elif last_chunk_was_keepalive:
                                        is_keepalive = True

                                if is_keepalive:
                                    last_chunk_was_keepalive = True
                                    asyncio.run_coroutine_threadsafe(
                                        chunk_queue.put({"type": "keepalive", "model": model_id}),
                                        loop,
                                    )
                                else:
                                    last_chunk_was_keepalive = False
                                    content += chunk
                                    count += 1
                                    asyncio.run_coroutine_threadsafe(
                                        chunk_queue.put(
                                            {
                                                "type": "chunk",
                                                "model": model_id,
                                                "content": chunk,
                                                "chunk_count": count,
                                            }
                                        ),
                                        loop,
                                    )
                        except StopIteration as e:
                            usage_data = e.value

                        logger.info(
                            f"[MultiModel] {model_id}: streaming complete, {count} chunks, content_len={len(content)}"
                        )
                        return content, False, usage_data, model_search_metadata

                    except Exception as e:
                        error_msg = f"Error: {str(e)[:100]}"
                        logger.error(f"[MultiModel] {model_id}: EXCEPTION: {str(e)}", exc_info=True)
                        asyncio.run_coroutine_threadsafe(
                            chunk_queue.put(
                                {"type": "chunk", "model": model_id, "content": error_msg}
                            ),
                            loop,
                        )
                        return error_msg, True, None, None

                stream_result = await loop.run_in_executor(executor, process_stream_to_queue)
                if len(stream_result) == 4:
                    full_content, is_error, usage_data, model_search_metadata = stream_result
                else:
                    full_content, is_error, usage_data = stream_result
                    model_search_metadata = None
                if model_search_metadata:
                    search_metadata_dict[model_id] = model_search_metadata

                if not is_error:
                    model_content = clean_model_response(full_content)
                else:
                    model_content = full_content

                # Text-only failure heuristics: image models often return empty or very short
                # captions while images stream via separate chunks; misclassifying those as
                # errors prevents successful_models > 0 and skips persisting conversation history.
                if not is_error and model_content and not is_image_gen:
                    import re

                    trimmed_content = model_content.strip()
                    backend_error_patterns = [
                        r"^Error:\s*Timeout\s*\(",
                        r"^Error:\s*Rate\s*limit",
                        r"^Error:\s*Model\s*not\s*available",
                        r"^Error:\s*Authentication\s*failed",
                        r"^Error:\s*\d+",
                    ]

                    if trimmed_content.startswith("Error:"):
                        matches_pattern = any(
                            re.match(pattern, trimmed_content, re.IGNORECASE)
                            for pattern in backend_error_patterns
                        )
                        if matches_pattern:
                            is_error = True
                        elif len(trimmed_content) < 100 and not any(
                            c in trimmed_content for c in ".!?"
                        ):
                            is_error = True

                    elif len(trimmed_content) > 200:
                        error_index = trimmed_content.lower().rfind("error:")
                        if error_index >= len(trimmed_content) - 200:
                            error_text = trimmed_content[error_index:]
                            matches_pattern = any(
                                re.match(pattern, error_text, re.IGNORECASE)
                                for pattern in backend_error_patterns
                            )
                            if matches_pattern:
                                is_error = True

                return {
                    "model": model_id,
                    "content": model_content,
                    "error": is_error,
                    "usage": usage_data,
                    "search_metadata": search_metadata_dict.get(model_id),
                }

            except Exception as e:
                error_msg = f"Error: {str(e)[:100]}"
                await chunk_queue.put({"type": "chunk", "model": model_id, "content": error_msg})
                return {"model": model_id, "content": error_msg, "error": True, "usage": None}

        try:
            tasks = [asyncio.create_task(stream_single_model(mid)) for mid in req.models]
            task_to_model = {task: mid for task, mid in zip(tasks, req.models)}
            pending_tasks = set(tasks)
            model_last_activity = {mid: time.time() for mid in req.models}

            while pending_tasks or not chunk_queue.empty():
                chunks_processed = False
                current_time = time.time()

                timed_out_tasks = set()
                for task in list(pending_tasks):
                    if task.done():
                        continue
                    mid = task_to_model.get(task)
                    if mid and mid in model_last_activity:
                        time_since_activity = current_time - model_last_activity[mid]
                        if time_since_activity > model_inactivity_timeout:
                            logger.warning(
                                f"Model {mid} timed out after {model_inactivity_timeout}s of inactivity"
                            )
                            task.cancel()
                            timed_out_tasks.add(task)
                            timeout_msg = "Error: Model timed out after 1 minute of inactivity"
                            results_dict[mid] = timeout_msg
                            done_sent.add(mid)
                            model_stats[mid]["failure"] += 1
                            failed_models += 1
                            yield f"data: {json.dumps({'model': mid, 'type': 'chunk', 'content': timeout_msg})}\n\n"
                            yield f"data: {json.dumps({'model': mid, 'type': 'done', 'error': True})}\n\n"
                            if mid in model_last_activity:
                                del model_last_activity[mid]

                pending_tasks -= timed_out_tasks

                while not chunk_queue.empty():
                    try:
                        chunk_data = await asyncio.wait_for(chunk_queue.get(), timeout=0.001)
                        chunk_model_id = chunk_data.get("model")
                        if chunk_model_id:
                            record_model_activity(model_last_activity, chunk_model_id, time.time())

                        if chunk_data["type"] == "chunk":
                            yield f"data: {json.dumps({'model': chunk_data['model'], 'type': 'chunk', 'content': chunk_data['content']})}\n\n"
                            chunks_processed = True
                        elif chunk_data["type"] == "reasoning":
                            yield f"data: {json.dumps({'model': chunk_data['model'], 'type': 'reasoning', 'content': chunk_data['content']})}\n\n"
                            chunks_processed = True
                        elif chunk_data["type"] == "image":
                            mid = chunk_data.get("model")
                            url = chunk_data.get("url", "")
                            if mid and url:
                                lst = images_dict.setdefault(mid, [])
                                if url not in lst:
                                    lst.append(url)
                            yield f"data: {json.dumps({'model': chunk_data['model'], 'type': 'image', 'url': chunk_data.get('url', '')})}\n\n"
                            chunks_processed = True
                        elif chunk_data["type"] == "keepalive":
                            yield f"data: {json.dumps({'model': chunk_data['model'], 'type': 'keepalive'})}\n\n"
                            chunks_processed = True
                        else:
                            search_payload = _search_sse_payload(chunk_data)
                            if search_payload:
                                yield search_payload
                                chunks_processed = True
                    except TimeoutError:
                        break

                for task in list(pending_tasks):
                    mid = task_to_model.get(task)
                    if not mid:
                        continue
                    last_activity = model_last_activity.get(mid, 0)
                    if current_time - last_activity >= KEEPALIVE_INTERVAL:
                        last_sent = last_keepalive_sent.get(mid, 0)
                        if current_time - last_sent >= KEEPALIVE_INTERVAL:
                            yield f"data: {json.dumps({'model': mid, 'type': 'keepalive'})}\n\n"
                            last_keepalive_sent[mid] = current_time
                            record_model_activity(
                                model_last_activity,
                                mid,
                                current_time,
                                synthetic_keepalive=True,
                            )
                            chunks_processed = True

                await asyncio.sleep(0)

                while not chunk_queue.empty():
                    try:
                        chunk_data = await asyncio.wait_for(chunk_queue.get(), timeout=0.001)
                        chunk_model_id = chunk_data.get("model")
                        if chunk_model_id:
                            record_model_activity(model_last_activity, chunk_model_id, time.time())
                        if chunk_data["type"] == "chunk":
                            yield f"data: {json.dumps({'model': chunk_data['model'], 'type': 'chunk', 'content': chunk_data['content']})}\n\n"
                            chunks_processed = True
                        elif chunk_data["type"] == "reasoning":
                            yield f"data: {json.dumps({'model': chunk_data['model'], 'type': 'reasoning', 'content': chunk_data['content']})}\n\n"
                            chunks_processed = True
                        elif chunk_data["type"] == "image":
                            mid = chunk_data.get("model")
                            url = chunk_data.get("url", "")
                            if mid and url:
                                lst = images_dict.setdefault(mid, [])
                                if url not in lst:
                                    lst.append(url)
                            yield f"data: {json.dumps({'model': chunk_data['model'], 'type': 'image', 'url': chunk_data.get('url', '')})}\n\n"
                            chunks_processed = True
                        elif chunk_data["type"] == "keepalive":
                            yield f"data: {json.dumps({'model': chunk_data['model'], 'type': 'keepalive'})}\n\n"
                            chunks_processed = True
                        else:
                            search_payload = _search_sse_payload(chunk_data)
                            if search_payload:
                                yield search_payload
                                chunks_processed = True
                    except TimeoutError:
                        break

                done_tasks = set()
                for task in list(pending_tasks):
                    if task.done():
                        logger.info(f"[MultiModel] Task done for model {task_to_model.get(task)}")
                        done_tasks.add(task)
                        pending_tasks.remove(task)

                if done_tasks:
                    await asyncio.sleep(0)
                    while not chunk_queue.empty():
                        try:
                            chunk_data = await asyncio.wait_for(chunk_queue.get(), timeout=0.001)
                            chunk_model_id = chunk_data.get("model")
                            if chunk_model_id:
                                record_model_activity(
                                    model_last_activity, chunk_model_id, time.time()
                                )
                            if chunk_data["type"] == "chunk":
                                yield f"data: {json.dumps({'model': chunk_data['model'], 'type': 'chunk', 'content': chunk_data['content']})}\n\n"
                                chunks_processed = True
                            elif chunk_data["type"] == "reasoning":
                                yield f"data: {json.dumps({'model': chunk_data['model'], 'type': 'reasoning', 'content': chunk_data['content']})}\n\n"
                                chunks_processed = True
                            elif chunk_data["type"] == "image":
                                mid = chunk_data.get("model")
                                url = chunk_data.get("url", "")
                                if mid and url:
                                    lst = images_dict.setdefault(mid, [])
                                    if url not in lst:
                                        lst.append(url)
                                yield f"data: {json.dumps({'model': chunk_data['model'], 'type': 'image', 'url': chunk_data.get('url', '')})}\n\n"
                                chunks_processed = True
                            elif chunk_data["type"] == "keepalive":
                                yield f"data: {json.dumps({'model': chunk_data['model'], 'type': 'keepalive'})}\n\n"
                                chunks_processed = True
                            else:
                                search_payload = _search_sse_payload(chunk_data)
                                if search_payload:
                                    yield search_payload
                                    chunks_processed = True
                        except TimeoutError:
                            break

                for task in done_tasks:
                    mid = task_to_model.get(task)
                    if not mid:
                        continue

                    if task.cancelled():
                        continue

                    try:
                        result = await task
                    except asyncio.CancelledError:
                        continue
                    except Exception as e:
                        logger.error(f"Task for model {mid} failed: {e}", exc_info=True)
                        results_dict[mid] = f"Error: {str(e)[:100]}"
                        done_sent.add(mid)
                        failed_models += 1
                        model_stats[mid]["failure"] += 1
                        yield f"data: {json.dumps({'model': mid, 'type': 'done', 'error': True})}\n\n"
                        continue

                    result_model_id = result.get("model")
                    if result_model_id:
                        mid = result_model_id

                    if result["error"] and images_dict.get(mid):
                        # Stream delivered image URL(s) for this model — treat as success so credits,
                        # metadata, and DB history match what the client received.
                        result["error"] = False

                    if result["error"]:
                        failed_models += 1
                        model_stats[mid]["failure"] += 1
                        model_stats[mid]["last_error"] = datetime.now().isoformat()
                    else:
                        successful_models += 1
                        model_stats[mid]["success"] += 1
                        model_stats[mid]["last_success"] = datetime.now().isoformat()

                        usage = result.get("usage")
                        if usage:
                            if isinstance(usage, dict) and "image_count" in usage:
                                from ..llm.image_credits import (
                                    calculate_image_credits_fractional,
                                    usd_logged_for_image,
                                )

                                m_img = usage.get("model_id", mid)
                                nimg = usage.get("image_count", 0)
                                billing_fractional_total += calculate_image_credits_fractional(
                                    m_img, nimg
                                )
                                total_usd_for_log += usd_logged_for_image(m_img, nimg)
                            else:
                                usage_data_dict[mid] = usage
                                total_input_tokens += usage.prompt_tokens
                                total_output_tokens += usage.completion_tokens
                                total_effective_tokens += usage.effective_tokens

                    results_dict[mid] = result["content"]
                    done_sent.add(mid)
                    logger.info(
                        f"[MultiModel] {mid}: sending done event, error={result['error']}, content_len={len(result.get('content', ''))}"
                    )
                    yield f"data: {json.dumps({'model': mid, 'type': 'done', 'error': result['error']})}\n\n"

                if pending_tasks and not chunks_processed:
                    await asyncio.sleep(0.01)
                elif chunks_processed:
                    await asyncio.sleep(0)

        finally:
            executor.shutdown(wait=False)

        logger.info(
            f"[MultiModel] While loop exited. done_sent={done_sent}, pending_tasks remaining={len(pending_tasks)}"
        )
        for mid in req.models:
            if mid not in done_sent:
                is_err = (
                    mid in results_dict
                    and isinstance(results_dict.get(mid, ""), str)
                    and str(results_dict.get(mid, "")).startswith("Error:")
                )
                logger.info(f"[MultiModel] Safety check: sending done for {mid}, error={is_err}")
                yield f"data: {json.dumps({'model': mid, 'type': 'done', 'error': is_err})}\n\n"
            else:
                logger.info(f"[MultiModel] Safety check: {mid} already in done_sent")

        if successful_models > 0:
            from ..llm.tokens import (
                finalize_billed_credits,
                fractional_credits_for_text_usage,
                usd_logged_for_text_usage,
            )

            for mid, usage in usage_data_dict.items():
                billing_fractional_total += fractional_credits_for_text_usage(usage, mid)
                total_usd_for_log += usd_logged_for_text_usage(usage, mid)

            total_credits_used = finalize_billed_credits(billing_fractional_total)
            if total_credits_used <= 0:
                total_credits_used = Decimal(1)

            credit_db = SessionLocal()
            try:
                if ctx.user_id:
                    credit_user = credit_db.query(User).filter(User.id == ctx.user_id).first()
                    if credit_user:
                        deduct_user_credits(
                            credit_user,
                            total_credits_used,
                            None,
                            credit_db,
                            description=f"Credits used for {successful_models} model comparison(s) (streaming)",
                        )
                        credit_db.refresh(credit_user)
                        credits_remaining[0] = get_user_credits(ctx.user_id, credit_db)
                else:
                    ip_identifier = f"ip:{ctx.client_ip}"
                    deduct_anonymous_credits(ip_identifier, total_credits_used, ctx.user_timezone)
                    _, ip_credits_remaining, _ = check_anonymous_credits(
                        ip_identifier, Decimal(0), ctx.user_timezone
                    )
                    fingerprint_credits_remaining = ip_credits_remaining
                    if req.browser_fingerprint:
                        fp_identifier = f"fp:{req.browser_fingerprint}"
                        deduct_anonymous_credits(
                            fp_identifier, total_credits_used, ctx.user_timezone
                        )
                        _, fingerprint_credits_remaining, _ = check_anonymous_credits(
                            fp_identifier, Decimal(0), ctx.user_timezone
                        )
                        credits_remaining[0] = min(
                            ip_credits_remaining,
                            fingerprint_credits_remaining,
                        )
                    else:
                        credits_remaining[0] = ip_credits_remaining
            except Exception as e:
                logger.error(f"Credit deduction failed: {e}", exc_info=True)
                if not ctx.user_id:
                    ip_identifier = f"ip:{ctx.client_ip}"
                    _, ip_credits_remaining, _ = check_anonymous_credits(
                        ip_identifier, Decimal(0), ctx.user_timezone
                    )
                    fingerprint_credits_remaining = ip_credits_remaining
                    if req.browser_fingerprint:
                        fp_identifier = f"fp:{req.browser_fingerprint}"
                        _, fingerprint_credits_remaining, _ = check_anonymous_credits(
                            fp_identifier, Decimal(0), ctx.user_timezone
                        )
                        credits_remaining[0] = min(
                            ip_credits_remaining,
                            fingerprint_credits_remaining,
                        )
                    else:
                        credits_remaining[0] = ip_credits_remaining
            finally:
                credit_db.close()
        else:
            if not ctx.user_id:
                ip_identifier = f"ip:{ctx.client_ip}"
                _, ip_credits_remaining, _ = check_anonymous_credits(
                    ip_identifier, Decimal(0), ctx.user_timezone
                )
                fingerprint_credits_remaining = ip_credits_remaining
                if req.browser_fingerprint:
                    fp_identifier = f"fp:{req.browser_fingerprint}"
                    _, fingerprint_credits_remaining, _ = check_anonymous_credits(
                        fp_identifier, Decimal(0), ctx.user_timezone
                    )
                    credits_remaining[0] = min(
                        ip_credits_remaining,
                        fingerprint_credits_remaining,
                    )
                else:
                    credits_remaining[0] = ip_credits_remaining

        if not ctx.user_id and successful_models > 0:
            ip_identifier = f"ip:{ctx.client_ip}"
            _, ip_credits_remaining, _ = check_anonymous_credits(
                ip_identifier, Decimal(0), ctx.user_timezone
            )
            fingerprint_credits_remaining = ip_credits_remaining
            if req.browser_fingerprint:
                fp_identifier = f"fp:{req.browser_fingerprint}"
                _, fingerprint_credits_remaining, _ = check_anonymous_credits(
                    fp_identifier, Decimal(0), ctx.user_timezone
                )
                credits_remaining[0] = min(
                    ip_credits_remaining,
                    fingerprint_credits_remaining,
                )
            else:
                credits_remaining[0] = ip_credits_remaining

        processing_time_ms = int((datetime.now() - ctx.start_time).total_seconds() * 1000)

        overage_meta: dict[str, Any] = {}
        if ctx.has_authenticated_user and ctx.user_id:
            try:
                ov_db = SessionLocal()
                ov_user = ov_db.query(User).filter(User.id == ctx.user_id).first()
                if ov_user:
                    overage_meta = {
                        "overage_enabled": bool(ov_user.overage_enabled),
                        "overage_credits_used_this_period": ov_user.overage_credits_used_this_period
                        or 0,
                        "overage_limit_credits": (
                            math.floor(
                                (ov_user.overage_spend_limit_cents / 100) / OVERAGE_USD_PER_CREDIT
                            )
                            if ov_user.overage_spend_limit_cents is not None
                            else None
                        ),
                    }
                ov_db.close()
            except Exception:
                pass

        metadata = {
            "input_length": len(req.input_data),
            "models_requested": len(req.models),
            "models_successful": successful_models,
            "models_failed": failed_models,
            "timestamp": datetime.now().isoformat(),
            "processing_time_ms": processing_time_ms,
            "credits_used": float(total_credits_used),
            "credits_remaining": int(credits_remaining[0]),
            "per_model_usage": serialize_per_model_usage(usage_data_dict),
            **overage_meta,
        }

        from ..anonymous_log_exclusions import should_skip_anonymous_usage_log
        from ..models import UsageLog

        usage_log = UsageLog(
            user_id=ctx.user_id,
            ip_address=ctx.client_ip,
            browser_fingerprint=req.browser_fingerprint,
            models_used=json.dumps(req.models),
            input_length=len(req.input_data),
            models_requested=len(req.models),
            models_successful=successful_models,
            models_failed=failed_models,
            processing_time_ms=processing_time_ms,
            estimated_cost=len(req.models) * 0.0166,
            is_overage=ctx.is_overage,
            overage_charge=ctx.overage_charge,
            input_tokens=total_input_tokens if total_input_tokens > 0 else None,
            output_tokens=total_output_tokens if total_output_tokens > 0 else None,
            total_tokens=(
                total_input_tokens + total_output_tokens
                if (total_input_tokens > 0 or total_output_tokens > 0)
                else None
            ),
            effective_tokens=total_effective_tokens if total_effective_tokens > 0 else None,
            credits_used=total_credits_used,
            actual_cost=total_usd_for_log if total_usd_for_log > 0 else None,
        )
        if not use_mock:
            spend_usd = total_usd_for_log
            if spend_usd <= 0 and total_credits_used > 0:
                from ..spend_cap import implied_usd_from_credits

                spend_usd = implied_usd_from_credits(total_credits_used)
            if spend_usd > 0:
                try:
                    from ..spend_cap import record_openrouter_spend

                    record_openrouter_spend(spend_usd)
                except Exception as spend_err:
                    logger.error("Failed to record OpenRouter spend: %s", spend_err)

        skip_usage_log = False
        if ctx.user_id is None:
            skip_db = SessionLocal()
            try:
                skip_usage_log = should_skip_anonymous_usage_log(
                    ctx.user_id, ctx.client_ip, skip_db
                )
            except Exception as skip_err:
                logger.error("Failed to evaluate anonymous usage log exclusion: %s", skip_err)
            finally:
                skip_db.close()

        if skip_usage_log:
            logger.info(
                "Skipping anonymous UsageLog for excluded client IP %s",
                ctx.client_ip,
            )
        else:
            log_db = SessionLocal()
            try:
                log_db.add(usage_log)
                log_db.commit()
            except Exception as e:
                logger.error(f"Failed to commit UsageLog: {e}")
                log_db.rollback()
            finally:
                log_db.close()

        if ctx.user_id and successful_models > 0:

            def save_conversation_to_db():
                conv_db = SessionLocal()
                try:
                    is_follow_up = bool(
                        req.conversation_history and len(req.conversation_history) > 0
                    )
                    existing_conversation: Conversation | None = None

                    if is_follow_up:
                        if req.conversation_id:
                            conversation_by_id = (
                                conv_db.query(Conversation)
                                .filter(
                                    Conversation.id == req.conversation_id,
                                    Conversation.user_id == ctx.user_id,
                                )
                                .first()
                            )
                            if conversation_by_id:
                                existing_conversation = conversation_by_id

                        if not existing_conversation:
                            original_input_data = None
                            for msg in req.conversation_history:
                                if msg.role == "user":
                                    original_input_data = msg.content
                                    break

                            req_models_sorted = sorted(req.models)
                            all_user_conversations = (
                                conv_db.query(Conversation)
                                .filter(Conversation.user_id == ctx.user_id)
                                .order_by(Conversation.updated_at.desc())
                                .all()
                            )

                            for conv in all_user_conversations:
                                try:
                                    conv_models = (
                                        json.loads(conv.models_used) if conv.models_used else []
                                    )
                                    models_match = sorted(conv_models) == req_models_sorted
                                    input_matches = (
                                        original_input_data
                                        and conv.input_data == original_input_data
                                    )
                                    if models_match and input_matches:
                                        existing_conversation = conv
                                        break
                                except (json.JSONDecodeError, TypeError):
                                    continue

                    if existing_conversation:
                        conversation = existing_conversation
                        conversation.updated_at = datetime.now()
                        if not conversation.composer_web_search_mode:
                            conversation.composer_web_search_mode = req.web_search_mode
                            conversation.composer_web_search_enabled = req.enable_web_search
                    else:
                        file_contents_json = serialize_attached_images(
                            getattr(req, "attached_images", None)
                        )
                        conversation = Conversation(
                            user_id=ctx.user_id,
                            input_data=req.input_data,
                            models_used=json.dumps(req.models),
                            file_contents=file_contents_json,
                            client_source=(req.client_source or "web"),
                            composer_web_search_enabled=req.enable_web_search,
                            composer_web_search_mode=req.web_search_mode,
                        )
                        conv_db.add(conversation)
                        conv_db.flush()

                    if req.image_config is None:
                        conversation.composer_temperature = req.temperature
                        conversation.composer_top_p = req.top_p
                        conversation.composer_max_tokens = req.max_tokens
                        conversation.composer_reasoning_effort = req.reasoning_effort
                    else:
                        ic = req.image_config if isinstance(req.image_config, dict) else {}
                        ar = ic.get("aspect_ratio")
                        sz = ic.get("image_size")
                        conversation.composer_aspect_ratio = str(ar) if ar is not None else None
                        conversation.composer_image_size = str(sz) if sz is not None else None

                    user_input_tokens = None
                    actual_prompt_tokens = None
                    if usage_data_dict:
                        first_model_usage = next(iter(usage_data_dict.values()))
                        if first_model_usage:
                            actual_prompt_tokens = first_model_usage.prompt_tokens

                    if actual_prompt_tokens is not None and existing_conversation:
                        previous_user_messages = (
                            conv_db.query(ConversationMessageModel)
                            .filter(
                                ConversationMessageModel.conversation_id == conversation.id,
                                ConversationMessageModel.role == "user",
                            )
                            .all()
                        )
                        previous_assistant_messages = (
                            conv_db.query(ConversationMessageModel)
                            .filter(
                                ConversationMessageModel.conversation_id == conversation.id,
                                ConversationMessageModel.role == "assistant",
                            )
                            .all()
                        )
                        sum_previous_user_tokens = sum(
                            msg.input_tokens
                            for msg in previous_user_messages
                            if msg.input_tokens is not None
                        )
                        sum_previous_assistant_tokens = sum(
                            msg.output_tokens
                            for msg in previous_assistant_messages
                            if msg.output_tokens is not None
                        )
                        sum_previous_tokens = (
                            sum_previous_user_tokens + sum_previous_assistant_tokens
                        )
                        has_previous_messages = (
                            previous_user_messages or previous_assistant_messages
                        )
                        if not has_previous_messages or sum_previous_tokens == 0:
                            if req.models:
                                try:
                                    user_input_tokens = estimate_token_count(
                                        req.input_data, model_id=req.models[0]
                                    )
                                except Exception:
                                    user_input_tokens = estimate_token_count(
                                        req.input_data, model_id=None
                                    )
                            else:
                                user_input_tokens = actual_prompt_tokens - sum_previous_tokens
                                if (
                                    user_input_tokens < 0
                                    or user_input_tokens < len(req.input_data) // 10
                                ):
                                    if req.models:
                                        try:
                                            user_input_tokens = estimate_token_count(
                                                req.input_data, model_id=req.models[0]
                                            )
                                        except Exception:
                                            user_input_tokens = estimate_token_count(
                                                req.input_data, model_id=None
                                            )
                    else:
                        if req.models:
                            try:
                                user_input_tokens = estimate_token_count(
                                    req.input_data, model_id=req.models[0]
                                )
                            except Exception:
                                user_input_tokens = estimate_token_count(
                                    req.input_data, model_id=None
                                )
                        else:
                            user_input_tokens = estimate_token_count(req.input_data, model_id=None)

                    user_msg = ConversationMessageModel(
                        conversation_id=conversation.id,
                        role="user",
                        content=req.input_data,
                        model_id=None,
                        input_tokens=user_input_tokens,
                    )
                    conv_db.add(user_msg)

                    for mid, content in results_dict.items():
                        has_content = (
                            not content.startswith("Error:") and content and content.strip()
                        )
                        has_images = mid in images_dict and images_dict[mid]
                        if has_content or has_images:
                            output_tokens = None
                            if mid in usage_data_dict:
                                output_tokens = usage_data_dict[mid].completion_tokens
                            images_json = None
                            if has_images:
                                images_json = json.dumps(images_dict[mid])
                            assistant_msg = ConversationMessageModel(
                                conversation_id=conversation.id,
                                role="assistant",
                                content=content if has_content else "",
                                model_id=mid,
                                success=True,
                                processing_time_ms=processing_time_ms,
                                output_tokens=output_tokens,
                                images=images_json,
                                search_metadata=(
                                    json.dumps(search_metadata_dict[mid])
                                    if mid in search_metadata_dict
                                    else None
                                ),
                            )
                            conv_db.add(assistant_msg)

                    conv_db.commit()

                    user_obj = conv_db.query(User).filter(User.id == ctx.user_id).first()
                    tier = user_obj.subscription_tier if user_obj else "free"
                    storage_limit = get_history_entry_limit(tier)
                    enforce_history_limit(conv_db, ctx.user_id, storage_limit)
                    conv_db.commit()
                    return conversation.id

                except Exception as e:
                    logger.error(f"Failed to save conversation to database: {e}", exc_info=True)
                    conv_db.rollback()
                    return None
                finally:
                    conv_db.close()

            conversation_id = None
            try:
                loop = asyncio.get_running_loop()
                conversation_id = await loop.run_in_executor(None, save_conversation_to_db)
            except Exception as e:
                logger.error(f"Failed to start save_conversation_to_db executor: {e}")
                try:
                    conversation_id = save_conversation_to_db()
                except Exception as e2:
                    logger.error(f"Fallback synchronous save also failed: {e2}")

            if conversation_id:
                metadata["conversation_id"] = conversation_id

        try:
            from .verdict_tokens import attach_verdict_metadata

            history = getattr(req, "conversation_history", None) or []
            prompt = ""
            for msg in history:
                if getattr(msg, "role", None) == "user" and getattr(msg, "content", None):
                    prompt = msg.content
                    break
            if not prompt:
                prompt = req.input_data or ""
            saved_conversation_id = metadata.get("conversation_id")
            verdict_conversation_id = (
                saved_conversation_id if isinstance(saved_conversation_id, int) else None
            )
            if verdict_conversation_id is None:
                turn_index = 0
            else:
                from .verdict_store import stored_turn_index

                turn_index = stored_turn_index(verdict_conversation_id)
            web_search_available = bool(req.enable_web_search)
            if not web_search_available and req.models:
                support: dict[str, bool] = {}
                for provider_models in MODELS_BY_PROVIDER.values():
                    for model in provider_models:
                        model_id = model.get("id")
                        if isinstance(model_id, str):
                            support[model_id] = model.get("supports_web_search") is True
                web_search_available = all(support.get(model_id, False) for model_id in req.models)
            has_image_attachment = bool(getattr(req, "attached_images", None))
            image_generation_mode = getattr(req, "image_config", None) is not None or any(
                get_model_supports_image_generation(model_id) for model_id in req.models
            )
            attach_verdict_metadata(
                metadata,
                results=results_dict,
                images=images_dict,
                conversation_id=verdict_conversation_id,
                turn_index=turn_index,
                prompt=prompt,
                web_search_available=web_search_available,
                has_image_attachment=has_image_attachment,
                image_generation_mode=image_generation_mode,
            )
            if metadata.get("verdict_token"):
                from .verdict_classifier import begin_after_stream

                comparison_id = metadata.get("comparison_id")
                begin_after_stream(
                    prompt=prompt,
                    conversation_id=verdict_conversation_id,
                    comparison_id=comparison_id if isinstance(comparison_id, str) else None,
                    web_search_available=web_search_available,
                    has_image_attachment=has_image_attachment,
                    image_generation_mode=image_generation_mode,
                )
        except Exception:
            logger.warning("Skipping verdict metadata", exc_info=True)

        complete_event: dict[str, Any] = {"type": "complete", "metadata": metadata}
        if ctx.user_id and successful_models > 0 and metadata.get("conversation_id"):
            complete_event["conversation_id"] = metadata["conversation_id"]
        yield f"data: {json.dumps(complete_event)}\n\n"

    except Exception as e:
        logger.error(f"[MultiModel] Outer exception: {type(e).__name__}: {str(e)}", exc_info=True)
        error_msg = f"Error: {str(e)[:200]}"
        has_partial_results = successful_models > 0 or len(results_dict) > 0

        if has_partial_results:
            processing_time_ms = int((datetime.now() - ctx.start_time).total_seconds() * 1000)
            partial_metadata = {
                "input_length": len(req.input_data),
                "models_requested": len(req.models),
                "models_successful": successful_models,
                "models_failed": failed_models
                + (len(req.models) - successful_models - failed_models),
                "timestamp": datetime.now().isoformat(),
                "processing_time_ms": processing_time_ms,
                "credits_used": float(total_credits_used) if successful_models > 0 else 0.0,
                "credits_remaining": int(credits_remaining[0]),
                "error": error_msg,
            }
            yield f"data: {json.dumps({'type': 'complete', 'metadata': partial_metadata})}\n\n"
        else:
            yield f"data: {json.dumps({'type': 'error', 'message': error_msg})}\n\n"
