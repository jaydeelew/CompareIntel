"""Lineup steps the admin add/delete path shares with Curator's model PRs.

The admin add already probes the live model, aspect ratios, and the rendering
harness. This module adds the catalog bookkeeping those PRs also do: OpenRouter
endpoint availability, image tier lists, the Hugging Face tokenizer map, the SEO
snapshot, vision / temperature / starter lists, and the same local checks CI
runs. Help Me Choose still comes only from ``research_model_benchmarks.py``.
This module never writes a score.
"""

from __future__ import annotations

import json
import logging
import os
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass
from datetime import UTC, datetime
from enum import StrEnum
from typing import TYPE_CHECKING, Any

import httpx

from app.config import settings

if TYPE_CHECKING:
    from collections.abc import Callable, Iterator
    from pathlib import Path

logger = logging.getLogger(__name__)

# Average of prompt and completion price per 1M tokens. These match
# ``classify_model_by_pricing`` and the bands Curator uses in lineup PRs:
# under $0.50 unregistered, under $3.00 free, otherwise paid.
UNREGISTERED_AVERAGE_USD = 0.5
FREE_AVERAGE_USD = 3.0

COMMIT_REMINDER = (
    "Commit these files and open a pull request so CI runs. "
    "This admin action does not commit or push."
)

ENDPOINTS_URL = "https://openrouter.ai/api/v1/models/{model_id}/endpoints"


class EndpointStatus(StrEnum):
    LIVE = "live"
    DELISTED = "delisted"
    UNKNOWN = "unknown"


class LineupCheckError(Exception):
    """Catalog or coverage checks failed. Watched files are restored first."""

    def __init__(self, errors: list[str]):
        self.errors = errors
        detail = "\n".join(f"- {error}" for error in errors)
        super().__init__(
            "Model was not added. Catalog checks failed, so every file this add wrote "
            f"was restored.\n{detail}"
        )


@dataclass
class CheckOutcome:
    errors: list[str]
    warnings: list[str]


class FileJournal:
    """Remember file bytes so a failed add can put every watched path back."""

    def __init__(self) -> None:
        self._before: dict[Path, bytes | None] = {}

    def watch(self, path: Path) -> None:
        key = path.resolve()
        if key in self._before:
            return
        self._before[key] = path.read_bytes() if path.is_file() else None

    def rollback(self) -> None:
        for path, prior in self._before.items():
            if prior is None:
                if path.is_file():
                    path.unlink()
                continue
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(prior)

    def changed_files(self, root: Path) -> list[str]:
        root_resolved = root.resolve()
        changed: list[str] = []
        for path, prior in self._before.items():
            current = path.read_bytes() if path.is_file() else None
            if current == prior:
                continue
            try:
                rel = path.relative_to(root_resolved)
            except ValueError:
                rel = path
            changed.append(rel.as_posix())
        return sorted(changed)


def lineup_watch_paths(project_root: Path) -> list[Path]:
    """Files an add or delete may rewrite. Missing paths are still watched."""
    root = project_root
    return [
        root / "backend/data/models_registry.json",
        root / "backend/openrouter_models.json",
        root / "backend/app/llm/tokens.py",
        root / "backend/app/llm/registry.py",
        root / "backend/tests/unit/test_registry.py",
        root / "frontend/src/config/model_renderer_configs.json",
        root / "frontend/src/utils/visionModels.ts",
        root / "frontend/src/utils/starterSelectionModels.ts",
        root / "frontend/src/data/helpMeChooseRecommendations.ts",
        root / "frontend/src/data/seo/modelDataSnapshot.json",
        root / "frontend/src/data/generated/seoCatalog.json",
        root / "frontend/public/sitemap.xml",
        root / "rendering-harness/coverage.json",
    ]


def interpret_endpoints_response(status_code: int, payload: Any) -> tuple[EndpointStatus, str]:
    """Classify an OpenRouter ``/endpoints`` response.

    A missing list is unknown, not a refusal: a parse miss must not block an
    add that the live call can still prove. An empty list or HTTP 404 is the
    delisted signal Curator uses.
    """
    if status_code == 404:
        return EndpointStatus.DELISTED, "OpenRouter returned 404 for the endpoints list."
    if status_code != 200:
        return (
            EndpointStatus.UNKNOWN,
            f"OpenRouter endpoints request returned HTTP {status_code}.",
        )
    endpoints = _extract_endpoints(payload)
    if endpoints is None:
        return (
            EndpointStatus.UNKNOWN,
            "OpenRouter endpoints payload had no endpoints list.",
        )
    if len(endpoints) == 0:
        return EndpointStatus.DELISTED, "OpenRouter lists no live endpoints for this model."
    noun = "endpoint" if len(endpoints) == 1 else "endpoints"
    return EndpointStatus.LIVE, f"OpenRouter lists {len(endpoints)} live {noun}."


def _extract_endpoints(payload: Any) -> list[Any] | None:
    if not isinstance(payload, dict):
        return None
    data = payload.get("data")
    if isinstance(data, dict) and isinstance(data.get("endpoints"), list):
        return data["endpoints"]
    if isinstance(data, list):
        return data
    if isinstance(payload.get("endpoints"), list):
        return payload["endpoints"]
    return None


async def fetch_endpoint_status(
    model_id: str,
    *,
    client: httpx.AsyncClient | None = None,
) -> tuple[EndpointStatus, str]:
    """Read ``/api/v1/models/<id>/endpoints``. Network failures are unknown."""
    url = ENDPOINTS_URL.format(model_id=model_id)
    headers = {
        "Authorization": f"Bearer {settings.openrouter_api_key}",
        "HTTP-Referer": "https://compareintel.com",
    }
    owns_client = client is None
    http = client or httpx.AsyncClient(timeout=10.0)
    try:
        response = await http.get(url, headers=headers)
    except Exception as exc:
        logger.warning("OpenRouter endpoints check failed for %s: %s", model_id, exc)
        return (
            EndpointStatus.UNKNOWN,
            f"Could not read OpenRouter's endpoints list ({exc}).",
        )
    finally:
        if owns_client:
            await http.aclose()
    try:
        payload = response.json()
    except Exception:
        payload = None
    status, detail = interpret_endpoints_response(response.status_code, payload)
    if status is EndpointStatus.DELISTED:
        detail = f"Model {model_id} is delisted or has no live OpenRouter endpoints. {detail}"
    elif status is EndpointStatus.UNKNOWN:
        detail = f"Could not confirm live endpoints for {model_id}. {detail}"
    return status, detail


def tokenizer_id_from_catalog(model_data: dict[str, Any] | None) -> str | None:
    """Hugging Face id from the OpenRouter catalog, when it names one."""
    if not model_data:
        return None
    raw = model_data.get("hugging_face_id")
    if not isinstance(raw, str):
        return None
    cleaned = raw.strip()
    return cleaned or None


def lacks_temperature_parameter(model_data: dict[str, Any] | None) -> bool:
    """True only when the catalog lists parameters and omits temperature.

    A missing parameter list is unknown, so the id is left out of
    ``KNOWN_NO_TEMPERATURE_MODEL_IDS``.
    """
    if not model_data:
        return False
    params = model_data.get("supported_parameters")
    if not isinstance(params, list):
        return False
    return "temperature" not in params


def should_record_vision_fallback(
    new_model: dict[str, Any],
    model_data: dict[str, Any] | None,
    *,
    is_image: bool,
) -> bool:
    """Text models that can read images join the vision fallback list.

    Image-generation models stay off that list. A failed probe is not vision.
    When the probe did not run, OpenRouter input metadata is the source.
    """
    if is_image:
        return False
    probed = new_model.get("supports_vision_probed")
    if probed is True:
        return True
    if probed is False:
        return False
    if not model_data:
        return False
    from app.llm.registry import openrouter_entry_supports_vision_input

    return openrouter_entry_supports_vision_input(model_data)


def should_record_starter(tier: str, *, is_image: bool) -> bool:
    """Unregistered text models can be anonymous starter fallbacks.

    The id is appended, so the current default pair stays first.
    """
    return tier == "unregistered" and not is_image


def apply_model_tier_lists(
    registry: dict[str, Any],
    model_id: str,
    tier: str,
    *,
    is_image: bool,
) -> None:
    """Write text tier lists, and image tier lists for image models.

    Paid image models stay off the text lists and still join
    ``image_free_tier_additional_models``, matching hosted image rows such as
    ``openai/gpt-image-2.6-sunburst``. Unregistered image models also join
    ``image_unregistered_tier_models``.
    """
    _add_unique(registry, "unregistered_tier_models", model_id, enable=tier == "unregistered")
    _add_unique(registry, "free_tier_additional_models", model_id, enable=tier == "free")
    if not is_image:
        return
    _add_unique(
        registry,
        "image_unregistered_tier_models",
        model_id,
        enable=tier == "unregistered",
    )
    _add_unique(registry, "image_free_tier_additional_models", model_id, enable=True)


def _add_unique(registry: dict[str, Any], key: str, model_id: str, *, enable: bool) -> None:
    if not enable:
        return
    current = registry.get(key)
    items = list(current) if isinstance(current, list) else []
    if model_id in items:
        registry[key] = items
        return
    if items == sorted(items):
        items.append(model_id)
        items.sort()
    else:
        items.append(model_id)
    registry[key] = items


def evidence_has_sourced_score(evidence: str) -> bool:
    """A Help Me Choose row needs a real number and must not be a placeholder.

    ``research_model_benchmarks.py`` already refuses to invent scores. This
    guard is the same rule for anything the admin path might consider writing.
    """
    if not evidence or not evidence.strip():
        return False
    lowered = evidence.lower()
    if any(
        word in lowered
        for word in ("estimated", "invented", "placeholder", "synthetic", "n/a", "unknown")
    ):
        return False
    return re.search(r"\d", evidence) is not None


def upsert_huggingface_token(path: Path, model_id: str, hugging_face_id: str) -> bool:
    """Add or replace one entry in ``_get_huggingface_model_name``'s map."""
    if not path.is_file():
        return False
    text = path.read_text(encoding="utf-8")
    start = text.find("hf_model_map = {")
    end = text.find("\n    }", start)
    if start < 0 or end < 0:
        return False
    # ``end`` points at the newline before the map's closing brace. Keep that
    # newline in the block so a new entry is inserted on its own line.
    end += 1
    block = text[start:end]
    key_re = re.compile(rf'^(\s*)["\']{re.escape(model_id)}["\']\s*:\s*["\'][^"\']*["\']\s*,?\s*$')
    lines = block.splitlines(keepends=True)
    replaced = False
    new_lines: list[str] = []
    for line in lines:
        match = key_re.match(line.rstrip("\n"))
        if match and not replaced:
            indent = match.group(1) or "        "
            new_lines.append(f'{indent}"{model_id}": "{hugging_face_id}",\n')
            replaced = True
            continue
        new_lines.append(line)
    if not replaced:
        new_lines.append(f'        "{model_id}": "{hugging_face_id}",\n')
    updated = "".join(new_lines)
    if updated == block:
        return False
    path.write_text(text[:start] + updated + text[end:], encoding="utf-8")
    return True


def remove_huggingface_token(path: Path, model_id: str) -> bool:
    if not path.is_file():
        return False
    text = path.read_text(encoding="utf-8")
    start = text.find("hf_model_map = {")
    end = text.find("\n    }", start)
    if start < 0 or end < 0:
        return False
    end += 1
    key_re = re.compile(rf'^\s*["\']{re.escape(model_id)}["\']\s*:')
    kept: list[str] = []
    removed = False
    for line in text[start:end].splitlines(keepends=True):
        if key_re.match(line):
            removed = True
            continue
        kept.append(line)
    if not removed:
        return False
    path.write_text(text[:start] + "".join(kept) + text[end:], encoding="utf-8")
    return True


def _mutate_id_block(
    path: Path,
    *,
    start_marker: str,
    end_marker: str,
    model_id: str,
    insert_line: str | None,
) -> bool:
    """Insert or remove a quoted id line inside one source block.

    ``insert_line`` None removes the id. Otherwise the line is inserted when
    the id is not already in the block.
    """
    if not path.is_file():
        return False
    text = path.read_text(encoding="utf-8")
    start = text.find(start_marker)
    if start < 0:
        return False
    end = text.find(end_marker, start)
    if end < 0:
        return False
    if end_marker.startswith("\n"):
        end += 1
    block = text[start:end]
    quoted = (f'"{model_id}"', f"'{model_id}'")
    lines = block.splitlines(keepends=True)
    if insert_line is None:
        kept = [line for line in lines if line.strip().rstrip(",") not in quoted]
        if len(kept) == len(lines):
            return False
        updated = "".join(kept)
    else:
        if any(line.strip().rstrip(",") in quoted for line in lines):
            return False
        updated = block + insert_line
    if updated == block:
        return False
    path.write_text(text[:start] + updated + text[end:], encoding="utf-8")
    return True


def upsert_no_temperature(path: Path, model_id: str) -> bool:
    return _mutate_id_block(
        path,
        start_marker="KNOWN_NO_TEMPERATURE_MODEL_IDS",
        end_marker="\n    }\n)",
        model_id=model_id,
        insert_line=f'        "{model_id}",\n',
    )


def remove_no_temperature(path: Path, model_id: str) -> bool:
    return _mutate_id_block(
        path,
        start_marker="KNOWN_NO_TEMPERATURE_MODEL_IDS",
        end_marker="\n    }\n)",
        model_id=model_id,
        insert_line=None,
    )


def upsert_vision_fallback(path: Path, model_id: str) -> bool:
    return _mutate_id_block(
        path,
        start_marker="KNOWN_VISION_MODEL_IDS",
        end_marker="\n])",
        model_id=model_id,
        insert_line=f"  '{model_id}',\n",
    )


def remove_vision_fallback(path: Path, model_id: str) -> bool:
    return _mutate_id_block(
        path,
        start_marker="KNOWN_VISION_MODEL_IDS",
        end_marker="\n])",
        model_id=model_id,
        insert_line=None,
    )


def upsert_starter(path: Path, model_id: str) -> bool:
    return _mutate_id_block(
        path,
        start_marker="DEFAULT_MODEL_PRIORITY",
        end_marker="\n] as const",
        model_id=model_id,
        insert_line=f"  '{model_id}',\n",
    )


def remove_starter(path: Path, model_id: str) -> bool:
    return _mutate_id_block(
        path,
        start_marker="DEFAULT_MODEL_PRIORITY",
        end_marker="\n] as const",
        model_id=model_id,
        insert_line=None,
    )


def update_registry_count_assertions(path: Path, old_count: int, new_count: int) -> str | None:
    """Point ``assert len(ids) == old`` at the new lineup size.

    Returns a warning when the test file does not currently assert ``old_count``,
    so a mismatched historical assertion is left alone.
    """
    if old_count == new_count or not path.is_file():
        return None
    text = path.read_text(encoding="utf-8")
    needle = f"assert len(ids) == {old_count}"
    if needle not in text:
        return (
            f"{path.as_posix()} does not assert len(ids) == {old_count}, "
            "so the registry-count assertions were left unchanged."
        )
    path.write_text(text.replace(needle, f"assert len(ids) == {new_count}"), encoding="utf-8")
    return None


def absence_assertion_warning(path: Path, model_id: str) -> str | None:
    if not path.is_file():
        return None
    text = path.read_text(encoding="utf-8")
    if f'"{model_id}" not in ids' in text or f"'{model_id}' not in ids" in text:
        return (
            f"backend/tests/unit/test_registry.py still asserts {model_id} is absent. "
            "Update that test before the pull request. No membership was invented."
        )
    return None


def model_id_to_slug(model_id: str) -> str:
    """Match ``frontend/scripts/lib/modelSlug.js``."""
    name = model_id.split("/", 1)[-1]
    name = re.sub(r":free$", "", name, flags=re.IGNORECASE)
    return name.replace(".", "-").replace(":", "-")


def _per_million(raw: Any) -> float | None:
    if raw is None or raw == "":
        return None
    try:
        return float(raw) * 1_000_000
    except (TypeError, ValueError):
        return None


def _created_date(raw: Any) -> str | None:
    if isinstance(raw, (int, float)) and raw > 0:
        return datetime.fromtimestamp(raw, tz=UTC).strftime("%Y-%m-%d")
    if isinstance(raw, str) and len(raw) >= 10:
        return raw[:10]
    return None


def _truncate_description(text: str) -> str:
    cleaned = " ".join(text.split())
    if len(cleaned) <= 320:
        return cleaned
    return cleaned[:317].rstrip() + "..."


def build_seo_snapshot_row(
    registry_model: dict[str, Any],
    model_data: dict[str, Any] | None,
    *,
    has_renderer_config: bool,
) -> dict[str, Any]:
    """One ``modelDataSnapshot.json`` row from the registry and OpenRouter."""
    data = model_data or {}
    architecture = data.get("architecture") if isinstance(data.get("architecture"), dict) else {}
    pricing = data.get("pricing") if isinstance(data.get("pricing"), dict) else {}
    top = data.get("top_provider") if isinstance(data.get("top_provider"), dict) else {}
    description = data.get("description")
    openrouter_description = (
        _truncate_description(description) if isinstance(description, str) and description else None
    )
    image_price = pricing.get("image")
    try:
        price_per_image = float(image_price) if image_price not in (None, "") else None
    except (TypeError, ValueError):
        price_per_image = None
    model_id = str(registry_model["id"])
    return {
        "id": model_id,
        "slug": model_id_to_slug(model_id),
        "name": registry_model.get("name"),
        "provider": registry_model.get("provider"),
        "category": registry_model.get("category"),
        "description_registry": registry_model.get("description"),
        "description_openrouter": openrouter_description,
        "knowledge_cutoff": registry_model.get("knowledge_cutoff"),
        "supports_web_search": registry_model.get("supports_web_search"),
        "supports_vision": registry_model.get("supports_vision_probed"),
        "supports_image_generation": registry_model.get("supports_image_generation"),
        "is_thinking_model": registry_model.get("is_thinking_model"),
        "available": registry_model.get("available"),
        "context_length": data.get("context_length"),
        "max_completion_tokens": top.get("max_completion_tokens"),
        "input_modalities": architecture.get("input_modalities"),
        "output_modalities": architecture.get("output_modalities"),
        "price_input_usd_per_mtok": _per_million(pricing.get("prompt")),
        "price_output_usd_per_mtok": _per_million(pricing.get("completion")),
        "price_per_image_usd": price_per_image,
        "openrouter_created": _created_date(data.get("created")),
        "openrouter_url": f"https://openrouter.ai/{model_id}",
        "has_renderer_config": has_renderer_config,
        "openrouter_rankings_position": None,
        "in_openrouter": True,
    }


def _write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def _read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def upsert_seo_snapshot(
    path: Path,
    row: dict[str, Any],
) -> None:
    if path.is_file():
        snapshot = _read_json(path)
    else:
        snapshot = {"generated": None, "sources": {}, "models": []}
    if not isinstance(snapshot, dict):
        snapshot = {"generated": None, "sources": {}, "models": []}
    models = snapshot.get("models")
    if not isinstance(models, list):
        models = []
    replaced = False
    for index, existing in enumerate(models):
        if isinstance(existing, dict) and existing.get("id") == row["id"]:
            models[index] = row
            replaced = True
            break
    if not replaced:
        models.append(row)
    snapshot["models"] = models
    snapshot["model_count"] = len(models)
    snapshot["generated"] = datetime.now(tz=UTC).strftime("%Y-%m-%d")
    _write_json(path, snapshot)


def remove_seo_snapshot_model(path: Path, model_id: str) -> bool:
    if not path.is_file():
        return False
    snapshot = _read_json(path)
    if not isinstance(snapshot, dict):
        return False
    models = snapshot.get("models")
    if not isinstance(models, list):
        return False
    kept = [row for row in models if not (isinstance(row, dict) and row.get("id") == model_id)]
    pairs = snapshot.get("compare_pairs")
    if isinstance(pairs, list):
        snapshot["compare_pairs"] = [
            pair
            for pair in pairs
            if not (
                isinstance(pair, dict) and (pair.get("a") == model_id or pair.get("b") == model_id)
            )
        ]
    if len(kept) == len(models) and snapshot.get("compare_pairs") == pairs:
        return False
    snapshot["models"] = kept
    snapshot["model_count"] = len(kept)
    snapshot["generated"] = datetime.now(tz=UTC).strftime("%Y-%m-%d")
    _write_json(path, snapshot)
    return True


def _catalog_paths(catalog: Any) -> list[str]:
    if not isinstance(catalog, dict):
        return []
    paths: list[str] = []
    index = catalog.get("index")
    if isinstance(index, dict) and isinstance(index.get("path"), str):
        paths.append(index["path"])
    for model in catalog.get("models") or []:
        if isinstance(model, dict) and isinstance(model.get("path"), str):
            paths.append(model["path"])
    return sorted(paths)


def regenerate_seo_outputs(
    project_root: Path,
    *,
    run_node_script: Callable[[str, Path], subprocess.CompletedProcess[str]] | None = None,
) -> list[str]:
    """Regenerate the SEO catalog, and the sitemap when public paths change."""
    warnings: list[str] = []
    frontend = project_root / "frontend"
    catalog_path = frontend / "src/data/generated/seoCatalog.json"
    sitemap_path = frontend / "public/sitemap.xml"
    before_paths: list[str] = []
    if catalog_path.is_file():
        try:
            before_paths = _catalog_paths(_read_json(catalog_path))
        except (OSError, json.JSONDecodeError) as exc:
            warnings.append(f"Could not read the existing SEO catalog ({exc}).")
    runner = run_node_script or _default_node_script
    catalog_run = runner("scripts/generate-seo-catalog.js", frontend)
    if catalog_run.returncode != 0:
        detail = _tail(catalog_run.stderr or catalog_run.stdout)
        warnings.append(f"SEO catalog was not regenerated. {detail}".strip())
        return warnings
    after_paths: list[str] = []
    if catalog_path.is_file():
        try:
            after_paths = _catalog_paths(_read_json(catalog_path))
        except (OSError, json.JSONDecodeError) as exc:
            warnings.append(f"SEO catalog was regenerated but could not be read ({exc}).")
            return warnings
    if after_paths == before_paths and sitemap_path.is_file():
        return warnings
    sitemap_run = runner("scripts/generate-sitemap.js", frontend)
    if sitemap_run.returncode != 0:
        detail = _tail(sitemap_run.stderr or sitemap_run.stdout)
        warnings.append(f"Sitemap was not regenerated. {detail}".strip())
    return warnings


def _default_node_script(script: str, cwd: Path) -> subprocess.CompletedProcess[str]:
    node = shutil.which("node")
    if node is None:
        return subprocess.CompletedProcess(
            [script],
            127,
            "",
            "node is not installed",
        )
    return subprocess.run(
        [node, script],
        cwd=cwd,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )


def _tail(text: str, limit: int = 800) -> str:
    cleaned = (text or "").strip()
    if len(cleaned) <= limit:
        return cleaned
    return cleaned[-limit:]


def renderer_config_exists(project_root: Path, model_id: str) -> bool:
    path = project_root / "frontend/src/config/model_renderer_configs.json"
    if not path.is_file():
        return False
    try:
        data = _read_json(path)
    except (OSError, json.JSONDecodeError):
        return False
    if isinstance(data, list):
        return any(isinstance(row, dict) and row.get("modelId") == model_id for row in data)
    if isinstance(data, dict):
        return model_id in data
    return False


def default_run_checks(project_root: Path) -> CheckOutcome:
    """Run ``check_model_catalog.py`` and harness ``check-coverage``.

    The catalog script compares against ``origin/master`` when that ref exists.
    Outside CI a missing base ref is a warning, matching the script.
    """
    errors: list[str] = []
    warnings: list[str] = []
    backend = project_root / "backend"
    catalog_script = backend / "scripts/check_model_catalog.py"
    catalog = subprocess.run(
        [sys.executable, str(catalog_script), "--base-ref", "origin/master"],
        cwd=project_root,
        capture_output=True,
        text=True,
        timeout=180,
        check=False,
    )
    if catalog.returncode != 0:
        errors.append("check_model_catalog.py failed. " + _tail(catalog.stderr or catalog.stdout))
    elif "New-model rendering gate skipped" in (catalog.stderr or ""):
        warnings.append(
            "The new-model rendering gate was not compared to origin/master "
            "(that git ref is unavailable)."
        )
    harness = project_root / "rendering-harness"
    npm = shutil.which("npm")
    if npm is None:
        errors.append("Harness check-coverage did not run because npm is not installed.")
        return CheckOutcome(errors=errors, warnings=warnings)
    env = os.environ.copy()
    env["COVERAGE_BASE_REF"] = "origin/master"
    env.pop("OPENROUTER_API_KEY", None)
    coverage = subprocess.run(
        [npm, "run", "check-coverage"],
        cwd=harness,
        capture_output=True,
        text=True,
        timeout=600,
        check=False,
        env=env,
    )
    if coverage.returncode != 0:
        errors.append("Harness check-coverage failed. " + _tail(coverage.stderr or coverage.stdout))
    return CheckOutcome(errors=errors, warnings=warnings)


def default_refresh_limits(model_id: str) -> bool:
    from app.llm.tokens import refresh_model_token_limits

    return refresh_model_token_limits(model_id)


def default_run_benchmarks(model_id: str, project_root: Path) -> str | None:
    """Best-effort Help Me Choose research. Never invents a score."""
    script = project_root / "backend/scripts/research_model_benchmarks.py"
    if not script.is_file():
        return "Help Me Choose script is missing. No scores were written."
    try:
        completed = subprocess.run(
            [sys.executable, str(script), model_id],
            cwd=project_root / "backend",
            capture_output=True,
            text=True,
            timeout=120,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return f"Help Me Choose research timed out for {model_id}. No scores were invented."
    except Exception as exc:
        return f"Help Me Choose research failed for {model_id} ({exc}). No scores were invented."
    if completed.returncode != 0:
        return (
            f"Help Me Choose research failed for {model_id}. No scores were invented. "
            + _tail(completed.stderr or completed.stdout, 200)
        ).strip()
    stdout = completed.stdout or ""
    if "No Help Me Choose" in stdout or "No benchmark" in stdout or "Manual review" in stdout:
        return f"No public benchmark scores found for {model_id}. None were invented."
    return "Help Me Choose was updated from public benchmark scores."


def _upsert_openrouter(model_data: dict[str, Any] | None) -> None:
    if not model_data or not model_data.get("id"):
        return
    from app.llm.registry import upsert_openrouter_snapshot_entries

    upsert_openrouter_snapshot_entries([model_data])


def _benchmark_note_is_warning(note: str) -> bool:
    lowered = note.lower()
    return any(
        phrase in lowered
        for phrase in ("none were invented", "failed", "timed out", "missing", "no public")
    )


def _progress(stage: str, message: str, progress: int) -> dict[str, Any]:
    return {"type": "progress", "stage": stage, "message": message, "progress": progress}


def run_lineup_steps(
    *,
    model_id: str,
    model_data: dict[str, Any] | None,
    new_model: dict[str, Any],
    tier: str,
    is_image_model: bool,
    project_root: Path,
    journal: FileJournal,
    previous_registry_count: int,
    endpoint_warning: str | None = None,
    refresh_limits: Callable[[str], bool] | None = None,
    run_checks: Callable[[Path], CheckOutcome] | None = None,
    run_benchmarks: Callable[[str, Path], str | None] | None = None,
    run_node_script: Callable[[str, Path], subprocess.CompletedProcess[str]] | None = None,
    upsert_snapshot: Callable[[dict[str, Any] | None], None] | None = None,
) -> Iterator[dict[str, Any]]:
    """Write the lineup files, then run catalog checks.

    Yields progress events and a final ``type=result`` event. A failed check
    restores every path the journal watched, including the registry commit.
    Python sources that restart the dev server (``tokens.py``, ``registry.py``,
    and the registry count test) are written only after the checks pass.
    """
    warnings: list[str] = []
    if endpoint_warning:
        warnings.append(endpoint_warning)
    refresher = refresh_limits or default_refresh_limits
    checker = run_checks or default_run_checks
    benchmarks = run_benchmarks or default_run_benchmarks
    tokens_path = project_root / "backend/app/llm/tokens.py"
    registry_py = project_root / "backend/app/llm/registry.py"
    vision_path = project_root / "frontend/src/utils/visionModels.ts"
    starter_path = project_root / "frontend/src/utils/starterSelectionModels.ts"
    snapshot_path = project_root / "frontend/src/data/seo/modelDataSnapshot.json"
    registry_test = project_root / "backend/tests/unit/test_registry.py"
    try:
        yield _progress("openrouter_snapshot", "Updating the OpenRouter snapshot...", 96)
        (upsert_snapshot or _upsert_openrouter)(model_data)

        yield _progress("seo", "Updating the SEO snapshot and catalog...", 97)
        row = build_seo_snapshot_row(
            new_model,
            model_data,
            has_renderer_config=renderer_config_exists(project_root, model_id),
        )
        upsert_seo_snapshot(snapshot_path, row)
        warnings.extend(regenerate_seo_outputs(project_root, run_node_script=run_node_script))

        yield _progress("capabilities", "Updating vision, temperature, and starter lists...", 97)
        if should_record_vision_fallback(new_model, model_data, is_image=is_image_model):
            upsert_vision_fallback(vision_path, model_id)
        if should_record_starter(tier, is_image=is_image_model):
            upsert_starter(starter_path, model_id)

        yield _progress("benchmarks", "Researching public benchmarks for Help Me Choose...", 98)
        benchmark_note = benchmarks(model_id, project_root)
        if benchmark_note:
            if _benchmark_note_is_warning(benchmark_note):
                warnings.append(benchmark_note)
            yield _progress("benchmarks", benchmark_note, 98)

        yield _progress("checks", "Running catalog and harness coverage checks...", 98)
        outcome = checker(project_root)
        warnings.extend(outcome.warnings)
        if outcome.errors:
            raise LineupCheckError(outcome.errors)
        yield _progress(
            "checks_passed",
            "Catalog checks passed. Writing tokenizer and temperature lists...",
            99,
        )

        tokenizer_id = tokenizer_id_from_catalog(model_data)
        if tokenizer_id:
            upsert_huggingface_token(tokens_path, model_id, tokenizer_id)
            yield _progress(
                "tokens",
                f"Hugging Face tokenizer set to {tokenizer_id}.",
                99,
            )
        else:
            yield _progress(
                "tokens",
                "No Hugging Face tokenizer id in the OpenRouter catalog. tokens.py unchanged.",
                99,
            )
        try:
            refreshed = refresher(model_id)
        except Exception as exc:
            refreshed = False
            warnings.append(f"Token limit cache was not refreshed ({exc}).")
        if not refreshed and not any("Token limit cache" in item for item in warnings):
            warnings.append(f"Token limit cache was not refreshed for {model_id}.")
        elif refreshed:
            yield _progress("tokens", "Token limit cache refreshed.", 99)

        if lacks_temperature_parameter(model_data):
            upsert_no_temperature(registry_py, model_id)
        # Python test edits happen after the checks so a dev-server reload
        # cannot interrupt check_model_catalog or check-coverage.
        count_warning = update_registry_count_assertions(
            registry_test,
            previous_registry_count,
            previous_registry_count + 1,
        )
        if count_warning:
            warnings.append(count_warning)
        absence = absence_assertion_warning(registry_test, model_id)
        if absence:
            warnings.append(absence)

        files = journal.changed_files(project_root)
        yield {
            "type": "result",
            "files": files,
            "warnings": warnings,
        }
    except LineupCheckError:
        journal.rollback()
        raise
    except Exception:
        journal.rollback()
        raise


def build_change_summary(
    *,
    title: str,
    files: list[str],
    warnings: list[str],
    extra: str = "",
) -> str:
    lines = [title]
    if extra:
        lines.append(extra)
    if warnings:
        lines.append("Warnings:")
        lines.extend(f"- {item}" for item in warnings)
    lines.append("Files changed:")
    if files:
        lines.extend(f"- {item}" for item in files)
    else:
        lines.append("- (no files changed)")
    lines.append(COMMIT_REMINDER)
    return "\n".join(lines)


def strip_deleted_model_from_lineup(
    model_id: str,
    project_root: Path,
    *,
    previous_registry_count: int,
    run_node_script: Callable[[str, Path], subprocess.CompletedProcess[str]] | None = None,
) -> list[str]:
    """Remove cheap lineup entries for a deleted model. Returns warnings.

    Capability-demo presets, extension screenshots, and e2e specs that still
    name the model are reported, not rewritten.
    """
    warnings: list[str] = []
    tokens_path = project_root / "backend/app/llm/tokens.py"
    registry_py = project_root / "backend/app/llm/registry.py"
    vision_path = project_root / "frontend/src/utils/visionModels.ts"
    starter_path = project_root / "frontend/src/utils/starterSelectionModels.ts"
    snapshot_path = project_root / "frontend/src/data/seo/modelDataSnapshot.json"
    registry_test = project_root / "backend/tests/unit/test_registry.py"
    remove_huggingface_token(tokens_path, model_id)
    remove_no_temperature(registry_py, model_id)
    remove_vision_fallback(vision_path, model_id)
    remove_starter(starter_path, model_id)
    count_warning = update_registry_count_assertions(
        registry_test,
        previous_registry_count,
        previous_registry_count - 1,
    )
    if count_warning:
        warnings.append(count_warning)
    if snapshot_path.is_file():
        remove_seo_snapshot_model(snapshot_path, model_id)
        warnings.extend(regenerate_seo_outputs(project_root, run_node_script=run_node_script))
    warnings.extend(lingering_model_references(project_root, model_id))
    return warnings


def lingering_model_references(project_root: Path, model_id: str) -> list[str]:
    """Quote hits Curator would edit by hand and this delete leaves in place."""
    needles = (f'"{model_id}"', f"'{model_id}'")
    roots = [
        project_root / "frontend/src/data/capabilityDemoPresets.ts",
        project_root / "frontend/e2e",
        project_root / "extension",
    ]
    found: list[str] = []
    for root in roots:
        candidates: list[Path]
        if root.is_file():
            candidates = [root]
        elif root.is_dir():
            candidates = [
                path
                for path in root.rglob("*")
                if path.suffix in {".ts", ".tsx", ".js", ".py"}
                and "node_modules" not in path.parts
                and "dist" not in path.parts
            ]
        else:
            continue
        for path in candidates:
            try:
                if path.stat().st_size > 1_000_000:
                    continue
                text = path.read_text(encoding="utf-8")
            except (OSError, UnicodeError):
                continue
            if any(needle in text for needle in needles):
                found.append(path.relative_to(project_root).as_posix())
            if len(found) >= 12:
                break
        if len(found) >= 12:
            break
    if not found:
        return []
    preview = ", ".join(found)
    return [
        "These files still name the deleted model. Update them before the pull "
        f"request if they are lineup fixtures: {preview}."
    ]
