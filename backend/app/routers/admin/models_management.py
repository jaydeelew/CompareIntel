"""
Admin model CRUD endpoints.
"""

import asyncio
import json
import logging
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from openai import APIConnectionError, APIError, APITimeoutError, NotFoundError, RateLimitError
from pydantic import BaseModel
from sqlalchemy.orm import Session

from scripts.harness_replies import (
    admin_setup_failure_message,
    harness_summary_from_output,
    regenerate_coverage_manifest,
)

from ...config import settings
from ...database import get_db
from ...dependencies import require_admin_role
from ...llm.reasoning_probe import ReasoningProbeResult, probe_streams_separable_reasoning
from ...llm.registry import (
    STREAMING_REASONING_MODEL_IDS_NOT_IN_SNAPSHOT,
    _load_registry,
    get_registry_path,
    load_registry,
    reload_registry,
    save_registry,
    sort_models_by_tier_and_version,
    streams_separable_reasoning_from_openrouter_entry,
)
from ...llm.tokens import OPENROUTER_MODELS_LIST_PARAMS
from ...llm.vision_probe import VisionProbeResult, probe_supports_vision_input
from ...model_runner import client
from ...models import User
from .delete_model_test_cleanup import strip_deleted_model_from_tests
from .helpers import log_admin_action
from .lineup_parity import (
    EndpointStatus,
    FileJournal,
    LineupCheckError,
    apply_model_tier_lists,
    build_change_summary,
    fetch_endpoint_status,
    lineup_watch_paths,
    run_lineup_steps,
    strip_deleted_model_from_lineup,
)

logger = logging.getLogger(__name__)

router = APIRouter()


class AddModelRequest(BaseModel):
    model_id: str
    knowledge_cutoff: str | None = None


class DeleteModelRequest(BaseModel):
    model_id: str


class UpdateModelKnowledgeCutoffRequest(BaseModel):
    model_id: str
    knowledge_cutoff: str | None = None


async def fetch_model_data_from_openrouter(model_id: str) -> dict[str, Any] | None:
    """Fetch model data from OpenRouter's Models API."""
    try:
        async with httpx.AsyncClient(timeout=10.0) as http_client:
            response = await http_client.get(
                "https://openrouter.ai/api/v1/models",
                params=OPENROUTER_MODELS_LIST_PARAMS,
                headers={
                    "Authorization": f"Bearer {settings.openrouter_api_key}",
                    "HTTP-Referer": "https://compareintel.com",
                },
            )

            if response.status_code == 200:
                data = response.json()
                models = data.get("data", [])

                for model in models:
                    if model.get("id") == model_id:
                        return model
    except Exception as e:
        print(f"Error fetching model data from OpenRouter: {e}")

    return None


async def fetch_model_description_from_openrouter(model_id: str) -> str | None:
    """Fetch model description from OpenRouter. Returns first sentence only."""
    model_data = await fetch_model_data_from_openrouter(model_id)
    if not model_data:
        return None

    description = model_data.get("description")
    if description:
        description = description.strip()
        match = re.search(r"([.!?])(?:\s+|$)", description)
        if match:
            end_pos = match.end()
            return description[:end_pos].strip()
        return description

    return None


def calculate_average_cost_per_million_tokens(model_data: dict[str, Any]) -> float | None:
    """Calculate average cost per million tokens from OpenRouter pricing data."""
    pricing = model_data.get("pricing", {})
    if not pricing:
        return None

    try:
        input_price_per_token = float(pricing.get("prompt", 0) or 0)
        output_price_per_token = float(pricing.get("completion", 0) or 0)
    except (ValueError, TypeError):
        return None

    if input_price_per_token == 0 and output_price_per_token == 0:
        return None

    input_price = input_price_per_token * 1_000_000
    output_price = output_price_per_token * 1_000_000

    if input_price > 0 and output_price > 0:
        return (input_price + output_price) / 2
    if input_price > 0:
        return input_price
    if output_price > 0:
        return output_price
    return None


async def classify_model_by_pricing(model_id: str, model_data: dict[str, Any] | None = None) -> str:
    """Classify model into unregistered, free, or paid tier based on OpenRouter pricing."""
    if model_data is None:
        model_data = await fetch_model_data_from_openrouter(model_id)

    if not model_data:
        return "paid"

    avg_cost = calculate_average_cost_per_million_tokens(model_data)

    if avg_cost is None:
        model_name_lower = model_id.lower()
        if ":free" in model_name_lower:
            return "unregistered"
        if any(
            pattern in model_name_lower
            for pattern in ["-mini", "-nano", "-small", "-flash", "-fast", "-medium"]
        ):
            return "free"
        return "paid"

    if avg_cost < 0.5:
        return "unregistered"
    if avg_cost < 3.0:
        return "free"
    return "paid"


def _is_image_generation_model(model_data: dict[str, Any] | None) -> bool:
    if not model_data:
        return False
    arch = model_data.get("architecture") or {}
    out_mods = arch.get("output_modalities") if isinstance(arch, dict) else []
    out_str = (
        " ".join(str(m) for m in out_mods).lower() if isinstance(out_mods, (list, tuple)) else ""
    )
    return "image" in out_str


def _harness_run_dir(stdout: str) -> Path | None:
    for line in (stdout or "").splitlines():
        if line.startswith("HARNESS_RUN_DIR:"):
            raw = line.split(":", 1)[1].strip()
            if raw:
                return Path(raw)
    return None


def _load_renderer_proposal(proposal_path: Path | None) -> dict[str, Any] | None:
    if proposal_path is None or not proposal_path.is_file():
        return None
    data = json.loads(proposal_path.read_text(encoding="utf-8"))
    if data is None:
        return None
    if not isinstance(data, dict):
        raise HTTPException(
            status_code=500, detail="Renderer config proposal was not a JSON object"
        )
    return data


def commit_added_model(
    registry: dict[str, Any],
    *,
    proposal_path: Path | None = None,
    setup_stdout: str = "",
) -> Any:
    """Validate the registry and renderer configs, then write them together.

    A validation error or a failed replace leaves both catalog files unchanged.
    The returned rollback restores the bytes from before this commit.
    """
    from scripts.catalog_transaction import (
        CatalogValidationError,
        CatalogWriteError,
        commit_catalog_files,
        default_paths,
        load_renderer_configs,
    )
    from scripts.harness_replies import discard_attempt_files

    paths = default_paths()
    configs = load_renderer_configs(paths.renderer_configs)
    proposal = _load_renderer_proposal(proposal_path)
    if proposal is not None:
        replaced = False
        for index, existing in enumerate(configs):
            if existing.get("modelId") == proposal.get("modelId"):
                configs[index] = proposal
                replaced = True
                break
        if not replaced:
            configs.append(proposal)
    try:
        rollback = commit_catalog_files(
            registry,
            configs,
            paths=paths,
            write_registry=True,
            write_configs=proposal is not None,
        )
    except (CatalogValidationError, CatalogWriteError) as exc:
        run_dir = _harness_run_dir(setup_stdout)
        if run_dir is not None:
            discard_attempt_files(run_dir, model_id="", remove_config=False)
        detail = "; ".join(exc.errors) if isinstance(exc, CatalogValidationError) else str(exc)
        raise HTTPException(
            status_code=500,
            detail=(
                "Model was not added. The registry and renderer config were left unchanged. "
                f"{detail}"
            ),
        ) from exc
    reload_registry()
    return rollback


def _watch_lineup_files(project_root: Path) -> FileJournal:
    journal = FileJournal()
    for path in lineup_watch_paths(project_root):
        journal.watch(path)
    return journal


def _registry_model_count(registry: dict[str, Any]) -> int:
    return sum(
        len(models)
        for models in registry.get("models_by_provider", {}).values()
        if isinstance(models, list)
    )


def _rollback_add_attempt(journal: FileJournal, rollback: Any, setup_stdout: str) -> None:
    """Restore every file this add wrote, including the catalog commit."""
    _rollback_failed_coverage(rollback, setup_stdout)
    journal.rollback()
    reload_registry()


async def _endpoint_gate(model_id: str) -> str | None:
    """Refuse a delisted model. An uncertain endpoints response is a warning."""
    status, detail = await fetch_endpoint_status(model_id)
    if status is EndpointStatus.DELISTED:
        raise HTTPException(status_code=400, detail=detail)
    if status is EndpointStatus.UNKNOWN:
        return detail
    return None


def _rollback_failed_coverage(rollback: Any, setup_stdout: str) -> None:
    from scripts.harness_replies import discard_attempt_files

    if rollback is not None:
        rollback()
    reload_registry()
    run_dir = _harness_run_dir(setup_stdout)
    if run_dir is not None:
        discard_attempt_files(run_dir, model_id="", remove_config=False)


def persist_added_registry(registry: dict[str, Any], *, setup_returncode: int | None) -> None:
    """Save models_registry.json only after text harness setup exits 0.

    Image models pass setup_returncode None (they have no text harness). A
    non-zero setup must not leave the new id in the registry file.
    """
    if setup_returncode not in (0, None):
        raise HTTPException(
            status_code=500,
            detail="Refusing to save models_registry.json because harness setup did not succeed.",
        )
    save_registry(registry)
    reload_registry()


def _sort_providers_alphabetically(mbp: dict[str, list]) -> dict[str, list]:
    """Return a new dict with providers sorted alphabetically (case-insensitive).
    Used when adding a model that introduces a new provider, so the model provider
    dropdown (Select Models for Comparison) displays providers in alphabetical order.
    """
    return dict(sorted(mbp.items(), key=lambda x: x[0].lower()))


def _normalize_provider_key(name: str) -> str:
    """Normalize provider display names for comparison (ignore case and spaces)."""
    return re.sub(r"\s+", "", name).lower()


def _display_provider_from_openrouter_slug(slug: str) -> str:
    """Map an OpenRouter provider slug to a registry provider display name."""
    slug_lower = slug.lower()
    if slug_lower in ("meta-llama", "meta"):
        return "Meta"
    if slug_lower == "mistralai":
        return "Mistral"
    if slug_lower == "x-ai":
        return "xAI"
    if slug_lower == "openai":
        return "OpenAI"
    if slug_lower == "moonshotai":
        return "Moonshot AI"
    provider_name = slug.replace("-", " ").title().replace(" ", "")
    if provider_name.lower() == "xai":
        return "xAI"
    if provider_name.lower() == "openai":
        return "OpenAI"
    return provider_name


def _resolve_provider_name_for_registry(model_id: str, models_by_provider: dict[str, list]) -> str:
    """Resolve the registry provider bucket for a new model id."""
    slug = model_id.split("/")[0]
    provider_name = _display_provider_from_openrouter_slug(slug)
    normalized = _normalize_provider_key(provider_name)
    for existing_provider in models_by_provider:
        if _normalize_provider_key(existing_provider) == normalized:
            return existing_provider
    return provider_name


def _apply_reasoning_probe_result(
    model_id: str,
    model_data: dict[str, Any] | None,
    new_model: dict[str, Any],
    res: ReasoningProbeResult,
) -> None:
    """Set ``is_thinking_model`` from a live probe; fall back to catalog only when the probe cannot run or errors."""
    if res.observed:
        new_model["is_thinking_model"] = True
        return
    if res.skip_reason == "no_reasoning_parameters":
        return
    if res.error is not None or res.skip_reason == "not_in_openrouter_snapshot":
        sr = streams_separable_reasoning_from_openrouter_entry(model_data)
        if sr is True or model_id in STREAMING_REASONING_MODEL_IDS_NOT_IN_SNAPSHOT:
            new_model["is_thinking_model"] = True
        return


def _apply_vision_probe_result(new_model: dict[str, Any], res: VisionProbeResult) -> None:
    """Set ``supports_vision_probed`` from a live red-circle probe."""
    if res.observed:
        new_model["supports_vision_probed"] = True
        return
    if res.rejected:
        new_model["supports_vision_probed"] = False
        return
    if res.skip_reason or res.error:
        return
    if not res.observed:
        new_model["supports_vision_probed"] = False


@router.get("/models")
async def get_admin_models(
    current_user: User = Depends(require_admin_role("admin")),
) -> dict[str, Any]:
    """Get all models organized by provider for admin panel."""
    data = _load_registry()
    mbp = data["models_by_provider"]
    flat: list[dict[str, Any]] = []
    for models in mbp.values():
        flat.extend(models)
    return {
        "models": flat,
        "models_by_provider": mbp,
    }


@router.post("/models/validate")
async def validate_model(
    request: Request,
    req: AddModelRequest,
    current_user: User = Depends(require_admin_role("admin")),
    db: Session = Depends(get_db),
):
    """Validate that a model exists in OpenRouter and is callable."""
    model_id = req.model_id.strip()

    if not model_id:
        raise HTTPException(status_code=400, detail="Model ID cannot be empty")

    for provider, models in _load_registry()["models_by_provider"].items():
        for model in models:
            if model.get("id") == model_id:
                raise HTTPException(
                    status_code=400, detail=f"Model {model_id} already exists in registry"
                )

    model_data = await fetch_model_data_from_openrouter(model_id)
    if not model_data:
        raise HTTPException(
            status_code=404, detail=f"Model {model_id} not found in OpenRouter's model list"
        )

    endpoint_warning = await _endpoint_gate(model_id)

    try:
        loop = asyncio.get_event_loop()
        await loop.run_in_executor(
            None,
            lambda: client.chat.completions.create(
                model=model_id,
                messages=[{"role": "user", "content": "Hi"}],
                max_tokens=16,
                timeout=10,
            ),
        )

        log_admin_action(
            db=db,
            admin_user=current_user,
            action_type="validate_model",
            action_description=f"Validated model {model_id} exists in OpenRouter",
            target_user_id=None,
            details={"model_id": model_id, "exists": True},
            request=request,
        )

        message = f"Model {model_id} exists in OpenRouter and is callable"
        if endpoint_warning:
            message = f"{message}. {endpoint_warning}"
        return {
            "valid": True,
            "model_id": model_id,
            "message": message,
            "endpoint_warning": endpoint_warning,
        }

    except HTTPException:
        raise
    except NotFoundError as e:
        raise HTTPException(
            status_code=404,
            detail=f"Model {model_id} found in OpenRouter's list but API call failed: {str(e)}",
        )
    except (RateLimitError, APITimeoutError, APIConnectionError) as e:
        return {
            "valid": False,
            "model_id": model_id,
            "message": f"Model {model_id} exists in OpenRouter but validation failed due to temporary error: {str(e)}. Please try again later.",
        }
    except APIError as e:
        return {
            "valid": False,
            "model_id": model_id,
            "message": f"Model {model_id} exists in OpenRouter's list but API call failed: {str(e)}. The model may require special access, be in beta, or have other restrictions.",
        }
    except Exception as e:
        return {
            "valid": False,
            "model_id": model_id,
            "message": f"Model {model_id} exists in OpenRouter's list but validation failed: {str(e)}",
        }


@router.post("/models/add")
async def add_model(
    request: Request,
    req: AddModelRequest,
    current_user: User = Depends(require_admin_role("admin")),
    db: Session = Depends(get_db),
):
    """Add a new model to the JSON registry and set up its renderer config."""
    import os

    model_id = req.model_id.strip()

    is_development = os.environ.get("ENVIRONMENT") == "development"
    if not is_development:
        raise HTTPException(
            status_code=403,
            detail="Adding models is only available in development environment. Please add models via development and deploy to production.",
        )

    if not model_id:
        raise HTTPException(status_code=400, detail="Model ID cannot be empty")

    # Check against fresh registry (avoids stale MODELS_BY_PROVIDER from import caching)
    registry = load_registry()
    registry_before = json.loads(json.dumps(registry))
    for provider, models in registry["models_by_provider"].items():
        for model in models:
            if model["id"] == model_id:
                raise HTTPException(
                    status_code=400, detail=f"Model {model_id} already exists in registry"
                )

    if "/" not in model_id:
        raise HTTPException(
            status_code=400, detail="Invalid model ID format. Expected: provider/model-name"
        )

    mbp = registry["models_by_provider"]
    provider_name = _resolve_provider_name_for_registry(model_id, mbp)

    model_name = model_id.split("/")[-1]
    model_name = model_name.replace("-", " ").replace("_", " ").title()

    model_description = await fetch_model_description_from_openrouter(model_id)
    if not model_description:
        model_description = f"{provider_name}'s {model_name} model"

    from ...services.model_capability import get_capability_service

    capability_service = get_capability_service()
    supports_web_search = await capability_service.check_tool_calling_support(model_id)

    try:
        model_data = await fetch_model_data_from_openrouter(model_id)
        tier_classification = await classify_model_by_pricing(model_id, model_data)
        is_image_model = _is_image_generation_model(model_data)

        new_model = {
            "id": model_id,
            "name": model_name,
            "description": model_description,
            "category": "Image" if is_image_model else "Language",
            "provider": provider_name,
            "supports_web_search": supports_web_search,
            "supports_image_generation": is_image_model,
        }
        if not is_image_model:
            probe_res = probe_streams_separable_reasoning(model_id, openrouter_entry=model_data)
            _apply_reasoning_probe_result(model_id, model_data, new_model, probe_res)
            vision_res = probe_supports_vision_input(
                model_id,
                openrouter_entry=model_data,
                skip_if_no_vision_metadata=False,
            )
            _apply_vision_probe_result(new_model, vision_res)
        if hasattr(req, "available") and not req.available:
            new_model["available"] = False
        if hasattr(req, "knowledge_cutoff") and req.knowledge_cutoff:
            new_model["knowledge_cutoff"] = req.knowledge_cutoff
        elif hasattr(req, "knowledge_cutoff") and req.knowledge_cutoff is None:
            new_model["knowledge_cutoff"] = None

        if provider_name not in mbp:
            mbp[provider_name] = []
        # Defensive check: ensure no duplicate within this provider (idempotent safety)
        existing_ids = [m["id"] for m in mbp[provider_name]]
        if model_id in existing_ids:
            raise HTTPException(
                status_code=400, detail=f"Model {model_id} already exists in {provider_name}"
            )
        previous_registry_count = _registry_model_count(registry)
        mbp[provider_name].append(new_model)

        mbp[provider_name] = sort_models_by_tier_and_version(
            mbp[provider_name],
            tier_overrides={model_id: tier_classification},
        )

        apply_model_tier_lists(
            registry,
            model_id,
            tier_classification,
            is_image=is_image_model,
        )
        # Sort providers alphabetically so new providers appear in order in the model dropdown
        registry["models_by_provider"] = _sort_providers_alphabetically(
            registry["models_by_provider"]
        )

        backend_dir = Path(__file__).parent.parent.parent.parent
        project_root = backend_dir.parent
        journal = _watch_lineup_files(project_root)
        endpoint_warning = await _endpoint_gate(model_id)
        if is_image_model:
            # Test image config capabilities and store in registry
            cap_script = backend_dir / "scripts" / "test_image_config_aspect_ratio.py"
            cap_result = subprocess.run(
                [
                    sys.executable,
                    str(cap_script),
                    "--models",
                    model_id,
                    "--all",
                    "--output-capabilities",
                ],
                capture_output=True,
                text=True,
                timeout=300,
                cwd=str(backend_dir),
            )
            if cap_result.returncode == 0 and cap_result.stdout.strip():
                try:
                    caps_list = json.loads(cap_result.stdout.strip())
                    for cap in caps_list:
                        if cap.get("model_id") == model_id:
                            new_model["image_aspect_ratios"] = cap.get("aspect_ratios", [])
                            new_model["image_sizes"] = cap.get("image_sizes", [])
                            break
                except json.JSONDecodeError:
                    logger.warning(f"Could not parse image config capabilities for {model_id}")
            else:
                # Conservative defaults when test fails or not run
                new_model["image_aspect_ratios"] = [
                    "9:16",
                    "2:3",
                    "3:4",
                    "4:5",
                    "1:1",
                    "5:4",
                    "4:3",
                    "3:2",
                    "16:9",
                    "21:9",
                ]
                new_model["image_sizes"] = ["1K", "2K"]

        harness_note = ""
        proposal_path: Path | None = None
        setup_stdout = ""
        if not is_image_model:
            script_path = backend_dir / "scripts" / "setup_model_renderer.py"
            fd, proposal_name = tempfile.mkstemp(
                prefix="renderer-proposal-",
                suffix=".json",
                dir=backend_dir,
            )
            os.close(fd)
            proposal_path = Path(proposal_name)
            result = subprocess.run(
                [
                    sys.executable,
                    str(script_path),
                    model_id,
                    "--defer-coverage",
                    "--defer-config-write",
                    "--proposal-out",
                    str(proposal_path),
                ],
                capture_output=True,
                text=True,
                timeout=900,
                cwd=str(backend_dir),
            )
            setup_stdout = result.stdout or ""
            if result.returncode != 0:
                proposal_path.unlink(missing_ok=True)
                raise HTTPException(
                    status_code=500,
                    detail=admin_setup_failure_message(
                        result.returncode, setup_stdout, result.stderr or ""
                    ),
                )
            harness_note = harness_summary_from_output(setup_stdout)

        try:
            rollback = commit_added_model(
                registry,
                proposal_path=proposal_path,
                setup_stdout=setup_stdout,
            )
        finally:
            if proposal_path is not None:
                proposal_path.unlink(missing_ok=True)
        if not is_image_model:
            coverage = regenerate_coverage_manifest()
            if coverage.returncode != 0:
                _rollback_failed_coverage(rollback, setup_stdout)
                detail = (coverage.stderr or coverage.stdout or "generate-coverage failed")[-400:]
                raise HTTPException(
                    status_code=500,
                    detail=(
                        "Rendering harness passed but coverage.json could not be updated, "
                        "so the model was not kept in the registry or renderer config. "
                        f"{detail}"
                    ),
                )
        lineup_result: dict[str, Any] | None = None
        try:
            for event in run_lineup_steps(
                model_id=model_id,
                model_data=model_data,
                new_model=new_model,
                tier=tier_classification,
                is_image_model=is_image_model,
                project_root=project_root,
                journal=journal,
                previous_registry_count=previous_registry_count,
                endpoint_warning=endpoint_warning,
            ):
                if event.get("type") == "result":
                    lineup_result = event
        except LineupCheckError as exc:
            _rollback_add_attempt(journal, rollback, setup_stdout)
            raise HTTPException(status_code=500, detail=str(exc)) from exc
        except Exception as exc:
            _rollback_add_attempt(journal, rollback, setup_stdout)
            raise HTTPException(
                status_code=500, detail=f"Error finishing model add: {exc}"
            ) from exc
        if lineup_result is None:
            _rollback_add_attempt(journal, rollback, setup_stdout)
            raise HTTPException(status_code=500, detail="Model add did not finish.")

        from ...cache import invalidate_models_cache

        invalidate_models_cache()

        log_admin_action(
            db=db,
            admin_user=current_user,
            action_type="add_model",
            action_description=f"Added model {model_id} to system",
            target_user_id=None,
            details={
                "model_id": model_id,
                "provider": provider_name,
                "files_changed": lineup_result["files"],
            },
            request=request,
        )

        message = build_change_summary(
            title=f"Model {model_id} added successfully.",
            files=lineup_result["files"],
            warnings=lineup_result["warnings"],
            extra=harness_note,
        )
        return {
            "success": True,
            "model_id": model_id,
            "provider": provider_name,
            "supports_web_search": supports_web_search,
            "message": message,
            "harness": harness_note or None,
            "files_changed": lineup_result["files"],
            "warnings": lineup_result["warnings"],
        }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error adding model: {str(e)}")


@router.post("/models/add-stream")
async def add_model_stream(
    request: Request,
    req: AddModelRequest,
    current_user: User = Depends(require_admin_role("admin")),
    db: Session = Depends(get_db),
):
    """Add a new model with progress streaming via SSE."""
    import os

    is_development = os.environ.get("ENVIRONMENT") == "development"
    if not is_development:

        async def error_stream():
            yield f"data: {json.dumps({'type': 'error', 'message': 'Adding models is only available in development environment. Please add models via development and deploy to production.'})}\n\n"

        return StreamingResponse(error_stream(), media_type="text/event-stream")

    async def generate_progress_stream():
        model_id = req.model_id.strip()

        if not model_id:
            yield f"data: {json.dumps({'type': 'error', 'message': 'Model ID cannot be empty'})}\n\n"
            return

        registry_path = get_registry_path()
        backend_dir = Path(__file__).parent.parent.parent.parent
        project_root = Path(__file__).parent.parent.parent.parent.parent
        config_path = project_root / "frontend" / "src" / "config" / "model_renderer_configs.json"
        backup_registry_path = registry_path.with_suffix(".json.backup")
        backup_config_path = config_path.with_suffix(".json.backup")

        registry_backup = None
        config_backup = None
        process = None
        proposal_path: Path | None = None
        catalog_rollback = None
        journal: FileJournal | None = None
        endpoint_warning: str | None = None
        previous_registry_count = 0
        harness_stdout_lines: list[str] = []
        # Set once catalog checks pass. A later disconnect (including the
        # dev server reloading after tokens.py) must not restore those files.
        lineup_sealed = False

        disconnect_exceptions = (
            BrokenPipeError,
            ConnectionResetError,
            ConnectionAbortedError,
            OSError,
            TimeoutError,
            httpx.ConnectError,
            httpx.TimeoutException,
            httpx.NetworkError,
            httpx.ConnectTimeout,
            httpx.ReadTimeout,
        )

        try:
            journal = _watch_lineup_files(project_root)
            registry_backup = load_registry()
            with open(backup_registry_path, "w", encoding="utf-8") as f:
                json.dump(registry_backup, f, indent=2, ensure_ascii=False)
                f.write("\n")

            if config_path.exists():
                with open(config_path, encoding="utf-8") as f:
                    config_backup = f.read()
                with open(backup_config_path, "w", encoding="utf-8") as f:
                    f.write(config_backup)
            else:
                config_backup = None

            try:
                yield f"data: {json.dumps({'type': 'progress', 'stage': 'validating', 'message': f'Validating model {model_id}...', 'progress': 0})}\n\n"
            except disconnect_exceptions:
                raise

            fresh_registry = load_registry()
            for provider, models in fresh_registry.get("models_by_provider", {}).items():
                for model in models:
                    if model.get("id") == model_id:
                        try:
                            yield f"data: {json.dumps({'type': 'error', 'message': f'Model {model_id} already exists in registry. You can update its knowledge cutoff in the models list below.'})}\n\n"
                        except disconnect_exceptions:
                            raise
                        return

            if "/" not in model_id:
                try:
                    yield f"data: {json.dumps({'type': 'error', 'message': 'Invalid model ID format. Expected: provider/model-name'})}\n\n"
                except disconnect_exceptions:
                    raise
                return

            provider_name = _resolve_provider_name_for_registry(
                model_id, fresh_registry.get("models_by_provider", {})
            )

            model_name = model_id.split("/")[-1]
            model_name = model_name.replace("-", " ").replace("_", " ").title()

            try:
                yield f"data: {json.dumps({'type': 'progress', 'stage': 'endpoints', 'message': 'Checking OpenRouter endpoints...', 'progress': 8})}\n\n"
            except disconnect_exceptions:
                raise
            try:
                endpoint_warning = await _endpoint_gate(model_id)
            except HTTPException as endpoint_error:
                try:
                    yield f"data: {json.dumps({'type': 'error', 'message': endpoint_error.detail})}\n\n"
                except disconnect_exceptions:
                    raise
                return
            if endpoint_warning:
                try:
                    yield f"data: {json.dumps({'type': 'progress', 'stage': 'endpoints', 'message': endpoint_warning, 'progress': 8})}\n\n"
                except disconnect_exceptions:
                    raise

            try:
                yield f"data: {json.dumps({'type': 'progress', 'stage': 'fetching', 'message': 'Fetching model description from OpenRouter...', 'progress': 10})}\n\n"
            except disconnect_exceptions:
                raise
            model_description = await fetch_model_description_from_openrouter(model_id)

            if not model_description:
                model_description = f"{provider_name}'s {model_name} model"

            try:
                yield f"data: {json.dumps({'type': 'progress', 'stage': 'checking', 'message': 'Checking web search capability...', 'progress': 15})}\n\n"
            except disconnect_exceptions:
                raise
            from ...services.model_capability import get_capability_service

            capability_service = get_capability_service()
            supports_web_search = await capability_service.check_tool_calling_support(model_id)

            try:
                yield f"data: {json.dumps({'type': 'progress', 'stage': 'adding', 'message': 'Adding model to registry...', 'progress': 20})}\n\n"
            except disconnect_exceptions:
                raise

            registry = load_registry()
            mbp = registry["models_by_provider"]

            try:
                yield f"data: {json.dumps({'type': 'progress', 'stage': 'classifying', 'message': 'Classifying model tier based on pricing...', 'progress': 25})}\n\n"
            except disconnect_exceptions:
                raise

            try:
                model_data = await fetch_model_data_from_openrouter(model_id)
                tier_classification = await classify_model_by_pricing(model_id, model_data)
                is_image_model = _is_image_generation_model(model_data)
            except disconnect_exceptions:
                raise

            new_model = {
                "id": model_id,
                "name": model_name,
                "description": model_description,
                "category": "Image" if is_image_model else "Language",
                "provider": provider_name,
                "supports_web_search": supports_web_search,
                "supports_image_generation": is_image_model,
            }
            if not is_image_model:
                try:
                    yield f"data: {json.dumps({'type': 'progress', 'stage': 'reasoning_probe', 'message': 'Checking whether the model streams separable reasoning...', 'progress': 30})}\n\n"
                except disconnect_exceptions:
                    raise
                probe_res = await asyncio.to_thread(
                    probe_streams_separable_reasoning,
                    model_id,
                    openrouter_entry=model_data,
                )
                _apply_reasoning_probe_result(model_id, model_data, new_model, probe_res)
                try:
                    yield f"data: {json.dumps({'type': 'progress', 'stage': 'vision_probe', 'message': 'Checking whether the model can read images...', 'progress': 32})}\n\n"
                except disconnect_exceptions:
                    raise
                vision_res = await asyncio.to_thread(
                    probe_supports_vision_input,
                    model_id,
                    openrouter_entry=model_data,
                    skip_if_no_vision_metadata=False,
                )
                _apply_vision_probe_result(new_model, vision_res)
            if hasattr(req, "knowledge_cutoff") and req.knowledge_cutoff:
                new_model["knowledge_cutoff"] = req.knowledge_cutoff
            elif hasattr(req, "knowledge_cutoff") and req.knowledge_cutoff is None:
                new_model["knowledge_cutoff"] = None

            if provider_name not in mbp:
                mbp[provider_name] = []
            previous_registry_count = _registry_model_count(registry)
            mbp[provider_name].append(new_model)

            mbp[provider_name] = sort_models_by_tier_and_version(
                mbp[provider_name],
                tier_overrides={model_id: tier_classification},
            )

            apply_model_tier_lists(
                registry,
                model_id,
                tier_classification,
                is_image=is_image_model,
            )
            # Sort providers alphabetically so new providers appear in order in the model dropdown
            registry["models_by_provider"] = _sort_providers_alphabetically(
                registry["models_by_provider"]
            )

            backend_dir = Path(__file__).parent.parent.parent.parent
            if is_image_model:
                try:
                    yield f"data: {json.dumps({'type': 'progress', 'stage': 'image_config', 'message': 'Testing image config capabilities...', 'progress': 85})}\n\n"
                except disconnect_exceptions:
                    raise
                cap_script = backend_dir / "scripts" / "test_image_config_aspect_ratio.py"
                cap_result = subprocess.run(
                    [
                        sys.executable,
                        str(cap_script),
                        "--models",
                        model_id,
                        "--all",
                        "--output-capabilities",
                    ],
                    capture_output=True,
                    text=True,
                    timeout=300,
                    cwd=str(backend_dir),
                )
                if cap_result.returncode == 0 and cap_result.stdout.strip():
                    try:
                        caps_list = json.loads(cap_result.stdout.strip())
                        for cap in caps_list:
                            if cap.get("model_id") == model_id:
                                new_model["image_aspect_ratios"] = cap.get("aspect_ratios", [])
                                new_model["image_sizes"] = cap.get("image_sizes", [])
                                break
                    except json.JSONDecodeError:
                        pass
                if "image_aspect_ratios" not in new_model:
                    new_model["image_aspect_ratios"] = [
                        "9:16",
                        "2:3",
                        "3:4",
                        "4:5",
                        "1:1",
                        "5:4",
                        "4:3",
                        "3:2",
                        "16:9",
                        "21:9",
                    ]
                    new_model["image_sizes"] = ["1K", "2K"]
                try:
                    yield f"data: {json.dumps({'type': 'progress', 'stage': 'saving', 'message': 'Updating registry with capabilities...', 'progress': 90})}\n\n"
                except disconnect_exceptions:
                    raise

            try:
                yield f"data: {json.dumps({'type': 'progress', 'stage': 'classifying', 'message': f'Model classified as {tier_classification} tier', 'progress': 27})}\n\n"
            except disconnect_exceptions:
                raise

            try:
                yield f"data: {json.dumps({'type': 'progress', 'stage': 'setup', 'message': 'Starting renderer configuration setup...', 'progress': 30})}\n\n"
            except disconnect_exceptions:
                raise

            harness_stdout_lines = []
            if is_image_model:
                try:
                    yield f"data: {json.dumps({'type': 'progress', 'stage': 'setup', 'message': 'Image model: skipping renderer setup', 'progress': 90})}\n\n"
                except disconnect_exceptions:
                    raise
                process = None
            else:
                backend_dir = Path(__file__).parent.parent.parent.parent
                script_path = backend_dir / "scripts" / "setup_model_renderer.py"
                fd, proposal_name = tempfile.mkstemp(
                    prefix="renderer-proposal-",
                    suffix=".json",
                    dir=backend_dir,
                )
                os.close(fd)
                proposal_path = Path(proposal_name)
                process = await asyncio.create_subprocess_exec(
                    sys.executable,
                    str(script_path),
                    model_id,
                    "--defer-coverage",
                    "--defer-config-write",
                    "--proposal-out",
                    str(proposal_path),
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                    cwd=str(backend_dir),
                )

            if process is not None:
                stderr_lines = []

                while True:
                    try:
                        line_bytes = await process.stdout.readline()
                    except disconnect_exceptions:
                        if process:
                            try:
                                process.kill()
                            except Exception:
                                pass
                        raise
                    if not line_bytes:
                        break

                    line_str = line_bytes.decode("utf-8").strip()
                    harness_stdout_lines.append(line_str)
                    if line_str.startswith("PROGRESS:"):
                        try:
                            progress_json = json.loads(line_str[9:])
                            stage = progress_json.get("stage", "processing")
                            message = progress_json.get("message", "Processing...")
                            script_progress = progress_json.get("progress", 0)

                            if stage == "starting":
                                mapped_progress = 30
                            elif stage == "collecting":
                                mapped_progress = 30 + (script_progress * 0.3)
                            elif stage == "analyzing":
                                mapped_progress = 60 + (script_progress * 0.2)
                            elif stage == "generating":
                                mapped_progress = 80 + (script_progress * 0.1)
                            elif stage == "saving":
                                mapped_progress = 90 + (script_progress * 0.05)
                            elif stage == "harness":
                                mapped_progress = 88 + (script_progress * 0.04)
                            else:
                                mapped_progress = 30 + (script_progress * 0.65)

                            try:
                                yield f"data: {json.dumps({'type': 'progress', 'stage': stage, 'message': message, 'progress': mapped_progress})}\n\n"
                            except disconnect_exceptions:
                                if process:
                                    try:
                                        process.kill()
                                    except Exception:
                                        pass
                                raise
                        except json.JSONDecodeError:
                            pass

                stderr_data = await process.stderr.read()
                if stderr_data:
                    stderr_lines = stderr_data.decode("utf-8").split("\n")

                return_code = await process.wait()

                if return_code != 0:
                    if proposal_path is not None and proposal_path.exists():
                        proposal_path.unlink()
                    error_msg = admin_setup_failure_message(
                        return_code,
                        "\n".join(harness_stdout_lines),
                        "\n".join(stderr_lines),
                    )
                    try:
                        yield f"data: {json.dumps({'type': 'error', 'message': error_msg})}\n\n"
                    except disconnect_exceptions:
                        raise
                    return

            try:
                catalog_rollback = commit_added_model(
                    registry,
                    proposal_path=proposal_path,
                    setup_stdout="\n".join(harness_stdout_lines),
                )
            except HTTPException as persist_error:
                try:
                    yield f"data: {json.dumps({'type': 'error', 'message': persist_error.detail})}\n\n"
                except disconnect_exceptions:
                    raise
                return
            finally:
                if proposal_path is not None and proposal_path.exists():
                    proposal_path.unlink()

            if not is_image_model:
                coverage = await asyncio.to_thread(regenerate_coverage_manifest)
                if coverage.returncode != 0:
                    try:
                        _rollback_failed_coverage(
                            catalog_rollback,
                            "\n".join(harness_stdout_lines),
                        )
                    except Exception as restore_error:
                        logger.error(
                            "Failed to restore catalog after coverage error: %s", restore_error
                        )
                    detail = (coverage.stderr or coverage.stdout or "generate-coverage failed")[
                        -400:
                    ]
                    message = (
                        "Rendering harness passed but coverage.json could not be updated, "
                        "so the model was not kept in the registry or renderer config. "
                        f"{detail}"
                    )
                    try:
                        yield f"data: {json.dumps({'type': 'error', 'message': message})}\n\n"
                    except disconnect_exceptions:
                        raise
                    return

            if journal is None:
                raise RuntimeError("lineup journal was not started")
            lineup_result: dict[str, Any] | None = None
            setup_stdout = "\n".join(harness_stdout_lines)
            try:
                for event in run_lineup_steps(
                    model_id=model_id,
                    model_data=model_data,
                    new_model=new_model,
                    tier=tier_classification,
                    is_image_model=is_image_model,
                    project_root=project_root,
                    journal=journal,
                    previous_registry_count=previous_registry_count,
                    endpoint_warning=endpoint_warning,
                ):
                    if event.get("type") == "result":
                        lineup_result = event
                        continue
                    if event.get("stage") == "checks_passed":
                        lineup_sealed = True
                    try:
                        yield f"data: {json.dumps(event)}\n\n"
                    except disconnect_exceptions:
                        raise
            except LineupCheckError as exc:
                _rollback_add_attempt(journal, catalog_rollback, setup_stdout)
                try:
                    yield f"data: {json.dumps({'type': 'error', 'message': str(exc)})}\n\n"
                except disconnect_exceptions:
                    raise
                return
            except Exception as exc:
                if journal is not None:
                    _rollback_add_attempt(journal, catalog_rollback, setup_stdout)
                try:
                    yield f"data: {json.dumps({'type': 'error', 'message': f'Error finishing model add: {exc}'})}\n\n"
                except disconnect_exceptions:
                    raise
                return
            if lineup_result is None:
                _rollback_add_attempt(journal, catalog_rollback, setup_stdout)
                try:
                    yield f"data: {json.dumps({'type': 'error', 'message': 'Model add did not finish.'})}\n\n"
                except disconnect_exceptions:
                    raise
                return

            from ...cache import invalidate_models_cache

            invalidate_models_cache()

            log_admin_action(
                db=db,
                admin_user=current_user,
                action_type="add_model",
                action_description=f"Added model {model_id} to system",
                target_user_id=None,
                details={
                    "model_id": model_id,
                    "provider": provider_name,
                    "files_changed": lineup_result["files"],
                },
                request=request,
            )

            try:
                harness_note = harness_summary_from_output(setup_stdout)
                success_message = build_change_summary(
                    title=f"Model {model_id} added successfully.",
                    files=lineup_result["files"],
                    warnings=lineup_result["warnings"],
                    extra=harness_note,
                )
                yield f"data: {json.dumps({'type': 'success', 'message': success_message, 'model_id': model_id, 'provider': provider_name, 'supports_web_search': supports_web_search, 'harness': harness_note or None, 'files_changed': lineup_result['files'], 'warnings': lineup_result['warnings'], 'progress': 100})}\n\n"
            except disconnect_exceptions:
                raise

            try:
                if backup_registry_path.exists():
                    backup_registry_path.unlink()
                if backup_config_path.exists() and config_backup:
                    backup_config_path.unlink()
            except Exception:
                pass

        except disconnect_exceptions:
            try:
                if process and process.returncode is None:
                    try:
                        process.kill()
                        await process.wait()
                    except Exception:
                        pass

                if journal is not None and not lineup_sealed:
                    try:
                        journal.rollback()
                        reload_registry()
                    except Exception as restore_error:
                        print(f"Error restoring lineup files: {restore_error}", file=sys.stderr)

                if (
                    not lineup_sealed
                    and registry_backup is not None
                    and backup_registry_path.exists()
                ):
                    try:
                        save_registry(registry_backup)
                        reload_registry()
                        backup_registry_path.unlink()
                    except Exception as restore_error:
                        print(f"Error restoring registry backup: {restore_error}", file=sys.stderr)

                if not lineup_sealed and config_backup and backup_config_path.exists():
                    with open(config_path, "w", encoding="utf-8") as f:
                        f.write(config_backup)
                    backup_config_path.unlink()
                elif not lineup_sealed:
                    if config_path.exists():
                        try:
                            with open(config_path, encoding="utf-8") as f:
                                configs = json.load(f)
                            if isinstance(configs, dict) and model_id in configs:
                                del configs[model_id]
                                with open(config_path, "w", encoding="utf-8") as f:
                                    json.dump(configs, f, indent=2)
                        except Exception:
                            pass
            except Exception as cleanup_error:
                print(f"Error during rollback cleanup: {cleanup_error}", file=sys.stderr)
            return
        except HTTPException as e:
            try:
                yield f"data: {json.dumps({'type': 'error', 'message': e.detail})}\n\n"
            except disconnect_exceptions:
                raise
        except Exception as e:
            try:
                yield f"data: {json.dumps({'type': 'error', 'message': f'Error adding model: {str(e)}'})}\n\n"
            except disconnect_exceptions:
                raise
            finally:
                try:
                    if process and process.returncode is None:
                        try:
                            process.kill()
                            await process.wait()
                        except Exception:
                            pass

                    if journal is not None and not lineup_sealed:
                        try:
                            journal.rollback()
                            reload_registry()
                        except Exception as restore_error:
                            print(
                                f"Error restoring lineup files: {restore_error}",
                                file=sys.stderr,
                            )

                    if (
                        not lineup_sealed
                        and backup_registry_path.exists()
                        and registry_backup is not None
                    ):
                        try:
                            save_registry(registry_backup)
                            reload_registry()
                            backup_registry_path.unlink()
                        except Exception as restore_error:
                            print(
                                f"Error restoring registry backup in finally block: {restore_error}",
                                file=sys.stderr,
                            )

                    if not lineup_sealed and backup_config_path.exists() and config_backup:
                        with open(config_path, "w", encoding="utf-8") as f:
                            f.write(config_backup)
                        backup_config_path.unlink()
                except Exception:
                    pass

    return StreamingResponse(generate_progress_stream(), media_type="text/event-stream")


def _validate_help_me_choose_allows_model_delete(model_id: str, project_root: Path) -> None:
    """Refuse delete if Help Me Choose would drop below 2 models in any category."""
    rec_path = project_root / "frontend" / "src" / "data" / "helpMeChooseRecommendations.ts"
    if not rec_path.is_file():
        return
    from scripts.research_model_benchmarks import parse_recommendations_ts

    categories = parse_recommendations_ts(rec_path.read_text(encoding="utf-8"))
    for cat in categories:
        models = cat.get("models") or []
        removed = sum(1 for m in models if m.get("modelId") == model_id)
        if removed == 0:
            continue
        if len(models) - removed < 2:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Cannot delete {model_id}: Help Me Choose category '{cat.get('id')}' would have "
                    "fewer than 2 models. Edit frontend/src/data/helpMeChooseRecommendations.ts first."
                ),
            )


def _strip_model_from_help_me_choose(model_id: str, project_root: Path) -> None:
    rec_path = project_root / "frontend" / "src" / "data" / "helpMeChooseRecommendations.ts"
    if not rec_path.is_file():
        return
    from scripts.research_model_benchmarks import (
        parse_recommendations_ts,
        update_recommendations_file,
    )

    categories = parse_recommendations_ts(rec_path.read_text(encoding="utf-8"))
    changed = False
    for cat in categories:
        before = len(cat["models"])
        cat["models"] = [m for m in cat["models"] if m.get("modelId") != model_id]
        if len(cat["models"]) != before:
            changed = True
    if changed:
        update_recommendations_file(categories)
        logger.info("Removed %s from Help Me Choose recommendations", model_id)


def _strip_model_from_vision_models_ts(model_id: str, project_root: Path) -> None:
    vision_path = project_root / "frontend" / "src" / "utils" / "visionModels.ts"
    if not vision_path.is_file():
        return
    original = vision_path.read_text(encoding="utf-8")
    new_lines: list[str] = []
    for line in original.splitlines():
        stripped = line.strip()
        if stripped in (f"'{model_id}',", f'"{model_id}",'):
            continue
        new_lines.append(line)
    new_text = "\n".join(new_lines)
    ending = "\n" if original.endswith("\n") else ""
    if new_text + ending != original:
        vision_path.write_text(new_text + ending, encoding="utf-8")
        logger.info("Removed %s from visionModels.ts fallback list", model_id)


def _all_registry_model_ids(registry: dict[str, Any]) -> set[str]:
    ids: set[str] = set()
    for models in registry.get("models_by_provider", {}).values():
        if not isinstance(models, list):
            continue
        for m in models:
            if isinstance(m, dict) and (mid := m.get("id")):
                ids.add(str(mid))
    return ids


def _upsert_openrouter_snapshot_for_added_model(model_data: dict[str, Any] | None) -> None:
    """Add or update one model row in bundled openrouter_models.json after admin add-model."""
    if not model_data or not model_data.get("id"):
        return
    try:
        from ...llm.registry import upsert_openrouter_snapshot_entries

        upsert_openrouter_snapshot_entries([model_data])
    except Exception as e:
        logger.warning(
            "Could not upsert openrouter_models.json for %s: %s",
            model_data.get("id"),
            e,
        )


def _sync_openrouter_snapshot_to_registry(backend_dir: Path) -> None:
    """Drop snapshot rows whose id is not in models_registry.json; reload caches if updated.

    Keeps the bundled OpenRouter dump aligned with CompareIntel's registry only (no orphan ids).
    """
    reg_path = backend_dir / "data" / "models_registry.json"
    orouter_path = backend_dir / "openrouter_models.json"
    if not orouter_path.is_file():
        return
    if not reg_path.is_file():
        logger.warning("models_registry.json not found; skipping openrouter snapshot sync")
        return
    try:
        with reg_path.open(encoding="utf-8") as f:
            registry = json.load(f)
    except Exception as e:
        logger.error("Could not read models_registry.json for openrouter sync: %s", e)
        raise HTTPException(
            status_code=500,
            detail=f"Could not read models_registry.json for openrouter snapshot sync: {e}",
        ) from e
    registry_ids = _all_registry_model_ids(registry)
    try:
        with orouter_path.open(encoding="utf-8") as f:
            root = json.load(f)
    except Exception as e:
        logger.error("Could not read openrouter_models.json for registry sync: %s", e)
        raise HTTPException(
            status_code=500,
            detail=f"Model removed from registry, but could not read openrouter_models.json: {e}",
        ) from e
    listing = root.get("data")
    if not isinstance(listing, list):
        return

    def row_kept(m: Any) -> bool:
        return isinstance(m, dict) and isinstance(m.get("id"), str) and m["id"] in registry_ids

    if all(row_kept(m) for m in listing):
        return

    root["data"] = [m for m in listing if row_kept(m)]
    removed = len(listing) - len(root["data"])
    try:
        with orouter_path.open("w", encoding="utf-8") as f:
            json.dump(root, f, indent=2, ensure_ascii=False)
            f.write("\n")
    except Exception as e:
        logger.error("Could not write openrouter_models.json after registry sync: %s", e)
        raise HTTPException(
            status_code=500,
            detail=f"Model removed from registry, but could not write openrouter_models.json: {e}",
        ) from e
    logger.info(
        "Synced openrouter_models.json to registry (%s snapshot row(s) removed)",
        removed,
    )
    from ...llm.registry import invalidate_openrouter_models_json_caches

    invalidate_openrouter_models_json_caches()


@router.post("/models/delete")
async def delete_model(
    request: Request,
    req: DeleteModelRequest,
    current_user: User = Depends(require_admin_role("admin")),
    db: Session = Depends(get_db),
):
    """Delete a model from the JSON registry and remove its renderer config."""
    import os

    is_development = os.environ.get("ENVIRONMENT") == "development"
    if not is_development:
        raise HTTPException(
            status_code=403,
            detail="Deleting models is only available in development environment. Please delete models via development and deploy to production.",
        )

    model_id = req.model_id.strip()

    if not model_id:
        raise HTTPException(status_code=400, detail="Model ID cannot be empty")

    backend_dir = Path(__file__).resolve().parent.parent.parent.parent
    project_root = backend_dir.parent
    _validate_help_me_choose_allows_model_delete(model_id, project_root)

    # Use load_registry() for lookup (same as add_model). The imported MODELS_BY_PROVIDER
    # binding can stay stale after reload_registry(); it is not updated on re-import.
    try:
        registry = load_registry()
        mbp = registry["models_by_provider"]

        provider_name: str | None = None
        for provider, models in mbp.items():
            for model in models:
                if model.get("id") == model_id:
                    provider_name = provider
                    break
            if provider_name is not None:
                break

        if provider_name is None:
            raise HTTPException(status_code=404, detail=f"Model {model_id} not found in registry")

        models_list = [m for m in mbp[provider_name] if m.get("id") != model_id]
        if len(models_list) == len(mbp[provider_name]):
            raise HTTPException(
                status_code=500, detail=f"Failed to remove model {model_id} from registry"
            )

        mbp[provider_name] = models_list
        if not models_list:
            del mbp[provider_name]

        for tier_key in (
            "unregistered_tier_models",
            "free_tier_additional_models",
            "image_unregistered_tier_models",
            "image_free_tier_additional_models",
        ):
            if tier_key in registry and isinstance(registry[tier_key], list):
                registry[tier_key] = [x for x in registry[tier_key] if x != model_id]

        journal = _watch_lineup_files(project_root)
        save_registry(registry)
        reload_registry()

        _strip_model_from_help_me_choose(model_id, project_root)
        frontend_config_path = (
            project_root / "frontend" / "src" / "config" / "model_renderer_configs.json"
        )

        config_removed = False
        if frontend_config_path.exists():
            try:
                with open(frontend_config_path, encoding="utf-8") as f:
                    configs = json.load(f)

                initial_count = len(configs) if isinstance(configs, list) else len(configs)

                if isinstance(configs, list):
                    configs = [c for c in configs if c.get("modelId") != model_id]
                    config_removed = len(configs) < initial_count
                elif isinstance(configs, dict):
                    config_removed = model_id in configs
                    configs.pop(model_id, None)
                    configs = list(configs.values())

                with open(frontend_config_path, "w", encoding="utf-8") as f:
                    json.dump(configs, f, indent=2, ensure_ascii=False)

                if config_removed:
                    logger.info(
                        f"Removed renderer config for {model_id} from {frontend_config_path}"
                    )
            except Exception as e:
                logger.error(
                    f"Failed to remove renderer config for {model_id} from {frontend_config_path}: {e}"
                )
                raise HTTPException(
                    status_code=500,
                    detail=f"Model removed from registry, but failed to remove renderer config: {str(e)}",
                )

        _strip_model_from_vision_models_ts(model_id, project_root)
        _sync_openrouter_snapshot_to_registry(backend_dir)
        previous_registry_count = _registry_model_count(registry) + 1
        lineup_warnings = strip_deleted_model_from_lineup(
            model_id,
            project_root,
            previous_registry_count=previous_registry_count,
        )

        from ...cache import invalidate_models_cache

        invalidate_models_cache()

        test_cleanup = strip_deleted_model_from_tests(model_id, project_root)

        log_admin_action(
            db=db,
            admin_user=current_user,
            action_type="delete_model",
            action_description=f"Deleted model {model_id} from system",
            target_user_id=None,
            details={
                "model_id": model_id,
                "provider": provider_name,
                "test_cleanup_modified_files": test_cleanup.modified_files,
                "test_cleanup_warnings": test_cleanup.warnings,
                "test_cleanup_removed_functions": test_cleanup.removed_test_functions,
            },
            request=request,
        )

        changed = sorted(
            set(journal.changed_files(project_root)) | set(test_cleanup.modified_files)
        )
        warnings = [*test_cleanup.warnings, *lineup_warnings]
        message = build_change_summary(
            title=f"Model {model_id} deleted successfully.",
            files=changed,
            warnings=warnings,
        )
        return {
            "success": True,
            "model_id": model_id,
            "message": message,
            "files_changed": changed,
            "warnings": warnings,
            "test_cleanup": {
                "modified_files": test_cleanup.modified_files,
                "warnings": test_cleanup.warnings,
                "removed_test_functions": test_cleanup.removed_test_functions,
            },
        }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error deleting model: {str(e)}")


@router.post("/models/update-knowledge-cutoff")
async def update_model_knowledge_cutoff(
    request: Request,
    req: UpdateModelKnowledgeCutoffRequest,
    current_user: User = Depends(require_admin_role("admin")),
    db: Session = Depends(get_db),
):
    """Update the knowledge cutoff date for a model."""
    model_id = req.model_id.strip()

    if not model_id:
        raise HTTPException(status_code=400, detail="Model ID cannot be empty")

    try:
        registry = load_registry()
        mbp = registry["models_by_provider"]

        target_model: dict[str, Any] | None = None
        provider_name: str | None = None
        for provider, models in mbp.items():
            for model in models:
                if model.get("id") == model_id:
                    provider_name = provider
                    target_model = model
                    break
            if target_model is not None:
                break

        if target_model is None:
            raise HTTPException(status_code=404, detail=f"Model {model_id} not found in registry")

        if req.knowledge_cutoff == "":
            target_model.pop("knowledge_cutoff", None)
        elif req.knowledge_cutoff is not None:
            target_model["knowledge_cutoff"] = req.knowledge_cutoff
        else:
            target_model["knowledge_cutoff"] = None

        save_registry(registry)
        reload_registry()

        from ...cache import invalidate_models_cache

        invalidate_models_cache()

        log_admin_action(
            db=db,
            admin_user=current_user,
            action_type="update_model_knowledge_cutoff",
            action_description=f"Updated knowledge cutoff for model {model_id}",
            target_user_id=None,
            details={"model_id": model_id, "knowledge_cutoff": req.knowledge_cutoff or "pending"},
            request=request,
        )

        return {
            "success": True,
            "model_id": model_id,
            "knowledge_cutoff": req.knowledge_cutoff,
            "message": f"Knowledge cutoff updated for {model_id}",
        }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error updating knowledge cutoff: {str(e)}")
