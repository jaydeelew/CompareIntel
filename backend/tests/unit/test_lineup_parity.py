"""Admin add-model lineup steps, with OpenRouter mocked."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING

import httpx
import pytest

pytestmark = pytest.mark.unit

if TYPE_CHECKING:
    from pathlib import Path

from app.routers.admin.lineup_parity import (
    UNREGISTERED_AVERAGE_USD,
    CheckOutcome,
    EndpointStatus,
    FileJournal,
    LineupCheckError,
    apply_model_tier_lists,
    build_seo_snapshot_row,
    evidence_has_sourced_score,
    fetch_endpoint_status,
    interpret_endpoints_response,
    lacks_temperature_parameter,
    model_id_to_slug,
    regenerate_seo_outputs,
    remove_huggingface_token,
    remove_no_temperature,
    remove_starter,
    run_lineup_steps,
    should_record_starter,
    should_record_vision_fallback,
    strip_deleted_model_from_lineup,
    tokenizer_id_from_catalog,
    update_registry_count_assertions,
    upsert_huggingface_token,
    upsert_no_temperature,
    upsert_seo_snapshot,
    upsert_starter,
    upsert_vision_fallback,
)
from app.routers.admin.models_management import classify_model_by_pricing

TOKENS_PY = """
def _get_huggingface_model_name(model_id: str):
    hf_model_map = {
        "deepseek/deepseek-v3.2": "deepseek-ai/DeepSeek-V3.2",
    }
    return hf_model_map.get(model_id)
"""

REGISTRY_PY = """
KNOWN_NO_TEMPERATURE_MODEL_IDS: frozenset[str] = frozenset(
    {
        "openai/gpt-5-image",
    }
)
"""

VISION_TS = """
export const KNOWN_VISION_MODEL_IDS = new Set([
  'openai/gpt-4o-mini',
])
"""

STARTER_TS = """
export const DEFAULT_MODEL_PRIORITY = [
  'anthropic/claude-sonnet-5.5',
] as const
"""


def _priced(average_usd: float) -> dict:
    per_token = average_usd / 1_000_000
    return {"pricing": {"prompt": per_token, "completion": per_token}}


class _FakeClient:
    def __init__(self, status_code: int, payload: dict):
        self.status_code = status_code
        self.payload = payload
        self.urls: list[str] = []

    async def get(self, url: str, headers: dict | None = None) -> httpx.Response:
        self.urls.append(url)
        return httpx.Response(self.status_code, json=self.payload)

    async def aclose(self) -> None:
        return None


def test_price_bands_match_the_curator_cutoffs():
    assert UNREGISTERED_AVERAGE_USD == 0.5


@pytest.mark.asyncio
async def test_classify_uses_curator_price_bands():
    assert await classify_model_by_pricing("acme/m", _priced(0.49)) == "unregistered"
    assert await classify_model_by_pricing("acme/m", _priced(0.5)) == "free"
    assert await classify_model_by_pricing("acme/m", _priced(2.99)) == "free"
    assert await classify_model_by_pricing("acme/m", _priced(3.0)) == "paid"


def test_image_tier_lists_follow_those_bands():
    registry = {
        "unregistered_tier_models": [],
        "free_tier_additional_models": [],
        "image_unregistered_tier_models": [],
        # Production image_free is not alphabetical, so new ids are appended.
        "image_free_tier_additional_models": [
            "openai/gpt-image-2.6-sunburst",
            "black-forest-labs/flux.2-pro",
        ],
    }
    apply_model_tier_lists(registry, "acme/cheap-image", "unregistered", is_image=True)
    apply_model_tier_lists(registry, "acme/mid-image", "free", is_image=True)
    apply_model_tier_lists(registry, "acme/paid-image", "paid", is_image=True)
    apply_model_tier_lists(registry, "acme/paid-text", "paid", is_image=False)

    assert registry["unregistered_tier_models"] == ["acme/cheap-image"]
    assert registry["free_tier_additional_models"] == ["acme/mid-image"]
    assert "acme/paid-image" not in registry["unregistered_tier_models"]
    assert "acme/paid-image" not in registry["free_tier_additional_models"]
    assert "acme/cheap-image" in registry["image_unregistered_tier_models"]
    assert "acme/mid-image" not in registry["image_unregistered_tier_models"]
    assert registry["image_free_tier_additional_models"][-3:] == [
        "acme/cheap-image",
        "acme/mid-image",
        "acme/paid-image",
    ]
    assert "acme/paid-text" not in registry["image_free_tier_additional_models"]


def test_endpoints_live_empty_missing_and_http_error():
    live, detail = interpret_endpoints_response(
        200, {"data": {"endpoints": [{"provider_name": "OpenAI"}]}}
    )
    assert live is EndpointStatus.LIVE
    assert "1 live endpoint" in detail

    empty, _ = interpret_endpoints_response(200, {"data": {"endpoints": []}})
    assert empty is EndpointStatus.DELISTED

    missing, _ = interpret_endpoints_response(404, {"error": {"message": "not found"}})
    assert missing is EndpointStatus.DELISTED

    unknown, _ = interpret_endpoints_response(200, {"data": {"id": "acme/m"}})
    assert unknown is EndpointStatus.UNKNOWN

    failed, _ = interpret_endpoints_response(503, {"data": {"endpoints": []}})
    assert failed is EndpointStatus.UNKNOWN


@pytest.mark.asyncio
async def test_fetch_endpoint_status_uses_the_endpoints_url_and_refuses_an_empty_list():
    client = _FakeClient(200, {"data": {"endpoints": []}})
    status, detail = await fetch_endpoint_status("acme/delisted", client=client)
    assert status is EndpointStatus.DELISTED
    assert client.urls == ["https://openrouter.ai/api/v1/models/acme/delisted/endpoints"]
    assert "acme/delisted" in detail
    assert "no live" in detail


def test_tokenizer_id_ignores_blank_values():
    assert tokenizer_id_from_catalog({"hugging_face_id": " org/Name "}) == "org/Name"
    assert tokenizer_id_from_catalog({"hugging_face_id": ""}) is None
    assert tokenizer_id_from_catalog({"hugging_face_id": None}) is None
    assert tokenizer_id_from_catalog(None) is None


def test_temperature_and_vision_and_starter_rules():
    assert lacks_temperature_parameter({"supported_parameters": ["max_tokens"]}) is True
    assert lacks_temperature_parameter({"supported_parameters": ["temperature"]}) is False
    assert lacks_temperature_parameter({}) is False
    assert (
        should_record_vision_fallback({"supports_vision_probed": True}, None, is_image=False)
        is True
    )
    assert (
        should_record_vision_fallback({"supports_vision_probed": True}, None, is_image=True)
        is False
    )
    assert (
        should_record_vision_fallback({"supports_vision_probed": False}, None, is_image=False)
        is False
    )
    assert should_record_starter("unregistered", is_image=False) is True
    assert should_record_starter("unregistered", is_image=True) is False
    assert should_record_starter("free", is_image=False) is False


def test_token_map_and_source_lists_round_trip(tmp_path: Path):
    tokens = tmp_path / "tokens.py"
    registry = tmp_path / "registry.py"
    vision = tmp_path / "visionModels.ts"
    starter = tmp_path / "starterSelectionModels.ts"
    tokens.write_text(TOKENS_PY, encoding="utf-8")
    registry.write_text(REGISTRY_PY, encoding="utf-8")
    vision.write_text(VISION_TS, encoding="utf-8")
    starter.write_text(STARTER_TS, encoding="utf-8")

    assert upsert_huggingface_token(tokens, "acme/new", "acme/New-Tokenizer")
    text = tokens.read_text(encoding="utf-8")
    assert '"acme/new": "acme/New-Tokenizer"' in text
    assert text.index('"deepseek/deepseek-v3.2"') < text.index('"acme/new"')
    assert remove_huggingface_token(tokens, "acme/new")
    assert "acme/new" not in tokens.read_text(encoding="utf-8")

    assert upsert_no_temperature(registry, "acme/new")
    assert '"acme/new"' in registry.read_text(encoding="utf-8")
    assert remove_no_temperature(registry, "acme/new")
    assert "acme/new" not in registry.read_text(encoding="utf-8")

    assert upsert_vision_fallback(vision, "acme/new")
    assert "'acme/new'" in vision.read_text(encoding="utf-8")
    assert upsert_starter(starter, "acme/new")
    starter_text = starter.read_text(encoding="utf-8")
    assert starter_text.index("claude-sonnet-5.5") < starter_text.index("acme/new")
    assert remove_starter(starter, "acme/new")
    assert "acme/new" not in starter.read_text(encoding="utf-8")


def test_registry_count_assertion_updates_only_the_previous_count(tmp_path: Path):
    path = tmp_path / "test_registry.py"
    path.write_text("assert len(ids) == 100\nassert len(other) == 100\n", encoding="utf-8")
    assert update_registry_count_assertions(path, 100, 101) is None
    assert path.read_text(encoding="utf-8") == "assert len(ids) == 101\nassert len(other) == 100\n"
    warning = update_registry_count_assertions(path, 100, 101)
    assert warning is not None
    assert "left unchanged" in warning


def test_seo_snapshot_row_uses_catalog_prices_and_slug():
    assert model_id_to_slug("nvidia/nemotron-3-ultra-550b-a55b:free") == (
        "nemotron-3-ultra-550b-a55b"
    )
    row = build_seo_snapshot_row(
        {
            "id": "acme/new-model",
            "name": "New Model",
            "provider": "Acme",
            "category": "Language",
            "description": "One sentence.",
            "supports_web_search": True,
            "supports_vision_probed": True,
            "supports_image_generation": False,
        },
        {
            "context_length": 128000,
            "created": 1_700_000_000,
            "description": "Catalog text.",
            "architecture": {"input_modalities": ["text"], "output_modalities": ["text"]},
            "pricing": {"prompt": "0.000001", "completion": "0.000002", "image": "0.04"},
            "top_provider": {"max_completion_tokens": 4096},
        },
        has_renderer_config=True,
    )
    assert row["slug"] == "new-model"
    assert row["price_input_usd_per_mtok"] == pytest.approx(1.0)
    assert row["price_output_usd_per_mtok"] == pytest.approx(2.0)
    assert row["price_per_image_usd"] == pytest.approx(0.04)
    assert row["openrouter_url"] == "https://openrouter.ai/acme/new-model"
    assert row["in_openrouter"] is True
    assert row["has_renderer_config"] is True


def test_seo_snapshot_updates_model_count_and_sitemap_follows_paths(tmp_path: Path):
    snapshot = tmp_path / "frontend/src/data/seo/modelDataSnapshot.json"
    snapshot.parent.mkdir(parents=True)
    snapshot.write_text(
        json.dumps({"generated": "2026-01-01", "model_count": 1, "models": [{"id": "old/one"}]}),
        encoding="utf-8",
    )
    upsert_seo_snapshot(snapshot, {"id": "acme/new", "name": "New"})
    saved = json.loads(snapshot.read_text(encoding="utf-8"))
    assert saved["model_count"] == 2
    assert [row["id"] for row in saved["models"]] == ["old/one", "acme/new"]

    catalog = tmp_path / "frontend/src/data/generated/seoCatalog.json"
    catalog.parent.mkdir(parents=True)
    catalog.write_text(json.dumps({"index": {"path": "/models"}, "models": []}), encoding="utf-8")
    sitemap = tmp_path / "frontend/public/sitemap.xml"
    sitemap.parent.mkdir(parents=True)
    sitemap.write_text("<urlset></urlset>\n", encoding="utf-8")
    calls: list[str] = []

    def node(script: str, cwd: Path):
        calls.append(script)
        if script.endswith("generate-seo-catalog.js"):
            catalog.write_text(
                json.dumps(
                    {
                        "index": {"path": "/models"},
                        "models": [{"path": "/models/new"}],
                    }
                ),
                encoding="utf-8",
            )
        else:
            sitemap.write_text("<urlset><url>new</url></urlset>\n", encoding="utf-8")
        return _completed(0)

    warnings = regenerate_seo_outputs(tmp_path, run_node_script=node)
    assert warnings == []
    assert calls == ["scripts/generate-seo-catalog.js", "scripts/generate-sitemap.js"]

    calls.clear()
    warnings = regenerate_seo_outputs(tmp_path, run_node_script=node)
    assert calls == ["scripts/generate-seo-catalog.js"]
    assert warnings == []


def test_help_me_choose_rejects_invented_scores():
    assert evidence_has_sourced_score("Arena Score 1409 (124811 votes).")
    assert not evidence_has_sourced_score("")
    assert not evidence_has_sourced_score("estimated 90")
    assert not evidence_has_sourced_score("placeholder")
    assert not evidence_has_sourced_score("n/a")


def test_failed_checks_restore_every_watched_file(tmp_path: Path):
    _write_mini_repo(tmp_path)
    snapshot = tmp_path / "frontend/src/data/seo/modelDataSnapshot.json"
    tokens = tmp_path / "backend/app/llm/tokens.py"
    before_snapshot = snapshot.read_bytes()
    before_tokens = tokens.read_bytes()
    journal = FileJournal()
    for path in (
        snapshot,
        tokens,
        tmp_path / "backend/app/llm/registry.py",
        tmp_path / "frontend/src/utils/visionModels.ts",
        tmp_path / "frontend/src/utils/starterSelectionModels.ts",
    ):
        journal.watch(path)

    def checks(_root: Path) -> CheckOutcome:
        return CheckOutcome(errors=["check_model_catalog.py failed. missing replies"], warnings=[])

    with pytest.raises(LineupCheckError, match="was restored"):
        list(
            run_lineup_steps(
                model_id="acme/new",
                model_data={
                    "id": "acme/new",
                    "hugging_face_id": "acme/New",
                    "supported_parameters": ["max_tokens"],
                    "pricing": {"prompt": "0.0000001", "completion": "0.0000001"},
                },
                new_model={
                    "id": "acme/new",
                    "name": "New",
                    "provider": "Acme",
                    "category": "Language",
                    "description": "One sentence.",
                    "supports_web_search": False,
                    "supports_image_generation": False,
                    "supports_vision_probed": True,
                },
                tier="unregistered",
                is_image_model=False,
                project_root=tmp_path,
                journal=journal,
                previous_registry_count=4,
                refresh_limits=lambda _model_id: True,
                run_checks=checks,
                run_benchmarks=lambda _model_id, _root: (
                    "No public benchmark scores found for acme/new. None were invented."
                ),
                run_node_script=lambda _script, _cwd: _completed(0),
                upsert_snapshot=lambda _data: None,
            )
        )
    assert snapshot.read_bytes() == before_snapshot
    assert tokens.read_bytes() == before_tokens
    assert "acme/new" not in (tmp_path / "frontend/src/utils/visionModels.ts").read_text(
        encoding="utf-8"
    )


def test_passing_checks_write_tokenizer_temperature_and_summary(tmp_path: Path):
    _write_mini_repo(tmp_path)
    journal = FileJournal()
    for path in (
        tmp_path / "backend/app/llm/tokens.py",
        tmp_path / "backend/app/llm/registry.py",
        tmp_path / "backend/tests/unit/test_registry.py",
        tmp_path / "frontend/src/utils/visionModels.ts",
        tmp_path / "frontend/src/utils/starterSelectionModels.ts",
        tmp_path / "frontend/src/data/seo/modelDataSnapshot.json",
        tmp_path / "frontend/src/data/generated/seoCatalog.json",
    ):
        journal.watch(path)
    events = list(
        run_lineup_steps(
            model_id="acme/new",
            model_data={
                "id": "acme/new",
                "hugging_face_id": "acme/New",
                "supported_parameters": ["max_tokens"],
            },
            new_model={
                "id": "acme/new",
                "name": "New",
                "provider": "Acme",
                "category": "Language",
                "description": "One sentence.",
                "supports_web_search": False,
                "supports_image_generation": False,
                "supports_vision_probed": True,
            },
            tier="unregistered",
            is_image_model=False,
            project_root=tmp_path,
            journal=journal,
            previous_registry_count=4,
            refresh_limits=lambda _model_id: True,
            run_checks=lambda _root: CheckOutcome(errors=[], warnings=[]),
            run_benchmarks=lambda _model_id, _root: (
                "Help Me Choose was updated from public benchmark scores."
            ),
            run_node_script=lambda _script, _cwd: _completed(0),
            upsert_snapshot=lambda _data: None,
        )
    )
    stages = [event["stage"] for event in events if event["type"] == "progress"]
    assert "endpoints" not in stages
    assert "checks_passed" in stages
    assert "tokens" in stages
    result = events[-1]
    assert result["type"] == "result"
    assert "No public" not in " ".join(result["warnings"])
    assert any(path.endswith("tokens.py") for path in result["files"])
    assert '"acme/new": "acme/New"' in (tmp_path / "backend/app/llm/tokens.py").read_text(
        encoding="utf-8"
    )
    assert '"acme/new"' in (tmp_path / "backend/app/llm/registry.py").read_text(encoding="utf-8")
    assert "assert len(ids) == 5" in (tmp_path / "backend/tests/unit/test_registry.py").read_text(
        encoding="utf-8"
    )
    snapshot = json.loads(
        (tmp_path / "frontend/src/data/seo/modelDataSnapshot.json").read_text(encoding="utf-8")
    )
    assert snapshot["model_count"] == 1
    assert snapshot["models"][0]["id"] == "acme/new"


def test_delete_strips_token_temperature_starter_and_seo(tmp_path: Path):
    _write_mini_repo(tmp_path)
    tokens = tmp_path / "backend/app/llm/tokens.py"
    upsert_huggingface_token(tokens, "acme/old", "acme/Old")
    registry = tmp_path / "backend/app/llm/registry.py"
    upsert_no_temperature(registry, "acme/old")
    upsert_starter(tmp_path / "frontend/src/utils/starterSelectionModels.ts", "acme/old")
    snapshot = tmp_path / "frontend/src/data/seo/modelDataSnapshot.json"
    upsert_seo_snapshot(snapshot, {"id": "acme/old", "name": "Old"})
    preset = tmp_path / "frontend/src/data/capabilityDemoPresets.ts"
    preset.parent.mkdir(parents=True, exist_ok=True)
    preset.write_text("preferredModelIds: ['acme/old']\n", encoding="utf-8")

    warnings = strip_deleted_model_from_lineup(
        "acme/old",
        tmp_path,
        previous_registry_count=5,
        run_node_script=lambda _script, _cwd: _completed(0),
    )
    assert "acme/old" not in tokens.read_text(encoding="utf-8")
    assert "acme/old" not in registry.read_text(encoding="utf-8")
    assert "acme/old" not in (tmp_path / "frontend/src/utils/starterSelectionModels.ts").read_text(
        encoding="utf-8"
    )
    saved = json.loads(snapshot.read_text(encoding="utf-8"))
    assert saved["models"] == []
    assert saved["model_count"] == 0
    assert any("capabilityDemoPresets.ts" in warning for warning in warnings)
    assert "assert len(ids) == 4" in (tmp_path / "backend/tests/unit/test_registry.py").read_text(
        encoding="utf-8"
    )


def _completed(code: int):
    import subprocess

    return subprocess.CompletedProcess(["node"], code, "", "")


def _write_mini_repo(root: Path) -> None:
    files = {
        "backend/app/llm/tokens.py": TOKENS_PY,
        "backend/app/llm/registry.py": REGISTRY_PY,
        "backend/tests/unit/test_registry.py": "assert len(ids) == 4\n",
        "frontend/src/utils/visionModels.ts": VISION_TS,
        "frontend/src/utils/starterSelectionModels.ts": STARTER_TS,
        "frontend/src/data/seo/modelDataSnapshot.json": json.dumps(
            {"generated": "2026-01-01", "model_count": 0, "models": []}
        ),
        "frontend/src/data/generated/seoCatalog.json": json.dumps(
            {"index": {"path": "/models"}, "models": []}
        ),
    }
    for rel, body in files.items():
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(body, encoding="utf-8")
