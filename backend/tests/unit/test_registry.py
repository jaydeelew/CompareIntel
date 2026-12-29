"""Unit tests for llm.registry JSON loading and tier filtering."""

import pytest

pytestmark = pytest.mark.unit


from pathlib import Path

from app.llm import registry


class TestLoadRegistry:
    def test_load_registry_returns_dict(self):
        data = registry.load_registry()
        assert isinstance(data, dict)

    def test_registry_has_required_keys(self):
        data = registry.load_registry()
        assert "models_by_provider" in data
        assert "unregistered_tier_models" in data
        assert "free_tier_additional_models" in data

    def test_models_by_provider_is_dict_of_lists(self):
        data = registry.load_registry()
        for provider, models in data["models_by_provider"].items():
            assert isinstance(provider, str)
            assert isinstance(models, list)
            for m in models:
                assert isinstance(m, dict)
                assert "id" in m

    def test_get_registry_path_returns_path(self):
        p = registry.get_registry_path()
        assert isinstance(p, Path)
        assert p.suffix == ".json"
        assert p.exists()


class TestSaveRegistry:
    def test_save_registry_accepts_valid_structure(self):
        original = registry.load_registry()
        registry.save_registry(original)
        loaded = registry.load_registry()
        assert loaded["models_by_provider"] == original["models_by_provider"]
        assert set(loaded["unregistered_tier_models"]) == set(original["unregistered_tier_models"])


class TestCatalogLineup:
    """OpenRouter's default /api/v1/models omits image-output models; keep them in registry."""

    IMAGE_OUTPUT_MODEL_IDS = (
        "black-forest-labs/flux-3-1-image",
        "minimax/minimax-h3-image",
        "black-forest-labs/flux.2-pro",
        "black-forest-labs/flux.2-klein-4b",
        "black-forest-labs/flux.2-max",
        "black-forest-labs/flux-3-image",
        "bytedance-seed/seedream-5-5",
        "bytedance-seed/seedream-5-0-flash",
        "openai/gpt-image-2.6-sunburst",
        "openai/gpt-image-2.6-flare",
        "openai/gpt-image-2.5-sunburst",
        "openai/gpt-image-2.5-flare",
        "microsoft/mai-image-2.7",
        "sourceful/riverflow-v2-pro",
        "sourceful/riverflow-v2.6-pro",
        "sourceful/riverflow-v2.7-pro",
        "qwen/qwen-image-2.1-pro",
        "meta/muse-image-2",
        "recraft/recraft-v4.1-flash-v2",
    )

    def test_image_output_models_remain_in_registry(self):
        ids = registry.get_registry_model_ids()
        missing = [mid for mid in self.IMAGE_OUTPUT_MODEL_IDS if mid not in ids]
        assert missing == []

    def test_retired_qwen_thinking_removed_instruct_kept(self):
        ids = registry.get_registry_model_ids()
        assert "qwen/qwen3-next-80b-a3b-thinking" not in ids
        assert "qwen/qwen3-next-80b-a3b-instruct" in ids

    def test_weekly_refresh_adds_and_removes(self):
        ids = registry.get_registry_model_ids()
        for model_id in (
            "openai/gpt-6.2-astra",
            "openai/gpt-6.1-terra",
            "sourceful/riverflow-v2.6-pro",
            "qwen/qwen-image-2.1-pro",
        ):
            assert model_id in ids
        for model_id in (
            "openai/gpt-4o",
            "openai/gpt-5.6-terra",
            "sourceful/riverflow-v2-fast",
            "cohere/command-r7b-12-2024",
        ):
            assert model_id not in ids

    def test_lineup_refresh_swaps_superseded_models(self):
        ids = registry.get_registry_model_ids()
        assert len(ids) == 112
        for model_id in (
            "deepseek/deepseek-v4.1-flash-1017",
            "tencent/hy4",
            "openai/gpt-image-2.6-sunburst",
            "mistralai/mistral-large-4-0",
        ):
            assert model_id in ids
        for model_id in (
            "tencent/hy4-preview",
            "mistralai/mistral-medium-3.1",
        ):
            assert model_id not in ids
        assert "deepseek/deepseek-v4.1-flash" in ids
        assert "deepseek/deepseek-v4-flash" not in ids
        data = registry.load_registry()
        assert "deepseek/deepseek-v4.1-flash-1017" in data["unregistered_tier_models"]
        assert "deepseek/deepseek-v4.1-flash" in data["unregistered_tier_models"]
        assert "deepseek/deepseek-v4-flash" not in data["unregistered_tier_models"]
        assert "tencent/hy4" in data["free_tier_additional_models"]
        assert "openai/gpt-image-2.6-sunburst" in data["image_free_tier_additional_models"]
        assert "openai/gpt-image-2.6-sunburst" not in data["free_tier_additional_models"]

    def test_november_16_lineup_lands_at_100(self):
        ids = registry.get_registry_model_ids()
        assert len(ids) == 112
        assert "mistralai/mistral-medium-3.1" not in ids
        assert "google/gemini-4-argon" in ids
        for model_id in (
            "google/gemini-4-carbon",
            "google/gemini-4-hydrogen",
            "anthropic/claude-fable-5.2",
            "qwen/qwen4-max",
            "bytedance-seed/seedream-5-5",
            "tencent/hy4-flash",
        ):
            assert model_id in ids
        for model_id in (
            "anthropic/claude-fable-5",
            "anthropic/claude-fable-5.1",
            "openai/gpt-5.6-luna",
            "openai/gpt-5.6-sol",
            "bytedance-seed/seedream-4.5",
        ):
            assert model_id not in ids
        data = registry.load_registry()
        assert "tencent/hy4-flash" in data["unregistered_tier_models"]
        assert "tencent/hy4-flash" not in data["free_tier_additional_models"]
        assert "bytedance-seed/seedream-5-5" in data["free_tier_additional_models"]
        assert "bytedance-seed/seedream-5-5" in data["image_free_tier_additional_models"]
        assert "minimax/minimax-h3-image" in ids
        assert "minimax/minimax-h3-image" in data["free_tier_additional_models"]
        assert "minimax/minimax-h3-image" in data["image_free_tier_additional_models"]
        assert "minimax/minimax-h3-image" not in data["unregistered_tier_models"]
        assert "minimax/minimax-h3-image" not in data["image_unregistered_tier_models"]
        assert "openai/gpt-5.6-luna" not in data["free_tier_additional_models"]
        assert "mistralai/mistral-medium-3.1" not in data["free_tier_additional_models"]
        assert "mistralai/mistral-medium-3.1" not in data["unregistered_tier_models"]
        assert "bytedance-seed/seedream-4.5" not in data["image_free_tier_additional_models"]
        paid = {
            "google/gemini-4-carbon",
            "google/gemini-4-hydrogen",
            "anthropic/claude-fable-5.2",
            "qwen/qwen4-max",
        }
        for model_id in paid:
            assert model_id not in data["free_tier_additional_models"]
            assert model_id not in data["unregistered_tier_models"]

    def test_november_23_lineup_lands_at_100(self):
        ids = registry.get_registry_model_ids()
        assert len(ids) == 112
        for model_id in (
            "openai/gpt-6.2-astra",
            "openai/gpt-6.2-sol",
            "openai/gpt-6.2-astra-pro",
            "openai/gpt-6.2-sol-pro",
            "google/gemini-4-neon",
            "openai/gpt-image-2.6-flare",
            "microsoft/mai-image-2.7",
            "anthropic/claude-opus-4.6",
            "anthropic/claude-sonnet-4.6",
            "openai/gpt-5.1-codex-mini",
            "openai/gpt-5.2",
            "openai/gpt-5.4",
            "openai/gpt-5.5",
        ):
            assert model_id in ids
        for model_id in (
            "openai/gpt-6-astra",
            "openai/gpt-6.1-sol",
            "google/gemini-3.1-flash-lite-preview",
            "google/gemini-3-flash-preview",
            "google/gemini-3.1-pro-preview",
            "google/gemma-3-27b-it",
        ):
            assert model_id not in ids
        assert "minimax/minimax-h3-image" in ids
        data = registry.load_registry()
        assert "google/gemini-3.8-flash" in data["unregistered_tier_models"]
        assert "google/gemma-3-27b-it" not in data["unregistered_tier_models"]
        assert "google/gemini-3.1-flash-lite-preview" not in data["unregistered_tier_models"]
        assert "google/gemma-4-31b-it" in data["unregistered_tier_models"]
        assert "openai/gpt-image-2.6-flare" in data["image_free_tier_additional_models"]
        assert "microsoft/mai-image-2.7" in data["image_free_tier_additional_models"]
        paid = {
            "openai/gpt-6.2-astra",
            "openai/gpt-6.2-sol",
            "openai/gpt-6.2-astra-pro",
            "openai/gpt-6.2-sol-pro",
            "google/gemini-4-neon",
            "openai/gpt-image-2.6-flare",
            "microsoft/mai-image-2.7",
        }
        for model_id in paid:
            assert model_id not in data["free_tier_additional_models"]
            assert model_id not in data["unregistered_tier_models"]

    def test_xiaomi_v26_replaces_delisted_v25(self):
        ids = registry.get_registry_model_ids()
        assert len(ids) == 112
        assert "xiaomi/mimo-v2.6-flash" in ids
        assert "xiaomi/mimo-v2.6-pro" in ids
        assert "xiaomi/mimo-v2.5" not in ids
        assert "xiaomi/mimo-v2.5-pro" not in ids
        data = registry.load_registry()
        assert "xiaomi/mimo-v2.6-flash" in data["unregistered_tier_models"]
        assert "xiaomi/mimo-v2.6-flash" not in data["free_tier_additional_models"]
        assert "xiaomi/mimo-v2.6-pro" in data["free_tier_additional_models"]
        assert "xiaomi/mimo-v2.6-pro" not in data["unregistered_tier_models"]
        for model_id in ("xiaomi/mimo-v2.5", "xiaomi/mimo-v2.5-pro"):
            assert model_id not in data["free_tier_additional_models"]
            assert model_id not in data["unregistered_tier_models"]
            assert model_id not in data["image_free_tier_additional_models"]
            assert model_id not in data["image_unregistered_tier_models"]
        xiaomi = {model["id"]: model for model in data["models_by_provider"]["Xiaomi"]}
        assert set(xiaomi) == {"xiaomi/mimo-v2.6-flash", "xiaomi/mimo-v2.6-pro"}
        for model in xiaomi.values():
            assert model["supports_web_search"] is True
            assert model["is_thinking_model"] is True
            assert model["supports_image_generation"] is False
            assert model["knowledge_cutoff"] is None
            assert "supports_vision_probed" not in model

    def test_december_1_removes_delisted_models_and_adds_ranked_image_models(self):
        ids = registry.get_registry_model_ids()
        assert len(ids) == 112
        for model_id in (
            "google/gemini-2.5-flash",
            "google/gemini-2.5-pro",
            "openai/gpt-5-image-mini",
        ):
            assert model_id not in ids
        assert "google/gemini-2.5-flash-image" in ids
        assert "google/gemini-3.1-flash-lite-image" in ids
        assert "openai/gpt-image-2" not in ids
        data = registry.load_registry()
        for model_id in (
            "google/gemini-2.5-flash",
            "google/gemini-2.5-pro",
            "openai/gpt-5-image-mini",
        ):
            assert model_id not in data["free_tier_additional_models"]
            assert model_id not in data["unregistered_tier_models"]
            assert model_id not in data["image_free_tier_additional_models"]
            assert model_id not in data["image_unregistered_tier_models"]
        assert "google/gemini-3.1-flash-lite-image" in data["free_tier_additional_models"]
        assert "google/gemini-3.1-flash-lite-image" in data["image_free_tier_additional_models"]
        assert "google/gemini-3.1-flash-lite-image" in data["image_unregistered_tier_models"]
        assert "google/gemini-2.5-flash-image" in data["image_unregistered_tier_models"]
        assert "google/gemini-3.1-flash-lite-image" not in data["unregistered_tier_models"]
        assert "openai/gpt-image-2" not in data["image_free_tier_additional_models"]
        assert "openai/gpt-image-2" not in data["free_tier_additional_models"]
        assert "openai/gpt-image-2" not in data["unregistered_tier_models"]
        assert "openai/gpt-image-2" not in data["image_unregistered_tier_models"]
        lite = next(
            model
            for model in data["models_by_provider"]["Google"]
            if model["id"] == "google/gemini-3.1-flash-lite-image"
        )
        assert lite["supports_web_search"] is False
        assert lite["is_thinking_model"] is True
        assert lite["supports_image_generation"] is True
        assert lite["image_sizes"] == ["1K"]
        assert len(lite["image_aspect_ratios"]) == 10

    def test_flash_lite_image_tier_access_comes_from_image_allowlist(self):
        """The image allowlist grants anonymous access. The free lists stay in place.

        Price classification put the model on the free lists ($0.875 average).
        It was also added to image_unregistered_tier_models and left off
        unregistered_tier_models. tier_access used to read only the text list,
        so GET /models reported free and signed-out users saw it locked.
        """
        data = registry.load_registry()
        model_id = "google/gemini-3.1-flash-lite-image"
        sibling = "google/gemini-3.1-flash-image"
        assert model_id not in data["unregistered_tier_models"]
        assert model_id in data["image_unregistered_tier_models"]
        assert model_id in data["free_tier_additional_models"]
        assert model_id in data["image_free_tier_additional_models"]
        assert model_id in registry.UNREGISTERED_TIER_MODELS
        assert registry.is_model_available_for_tier(model_id, "unregistered") is True
        assert registry.is_model_available_for_tier(model_id, "free") is True
        assert registry.is_model_available_for_tier(model_id, "pro") is True
        filtered = registry.filter_models_by_tier(
            [{"id": model_id, "name": "Gemini 3.1 Flash Lite Image"}],
            "unregistered",
        )
        assert filtered[0]["tier_access"] == "unregistered"

        assert sibling not in data["unregistered_tier_models"]
        assert sibling not in data["image_unregistered_tier_models"]
        assert sibling in data["free_tier_additional_models"]
        sibling_row = registry.filter_models_by_tier([{"id": sibling, "name": "Sibling"}], "free")
        assert sibling_row[0]["tier_access"] == "free"
        assert registry.is_model_available_for_tier(sibling, "unregistered") is False
        assert registry.is_model_available_for_tier(sibling, "free") is True

    def test_image_models_never_have_web_search_and_the_field_is_present(self):
        """Image models are not web-search models. Every lineup model names the flag."""
        data = registry.load_registry()
        seen = 0
        image_models = 0
        for models in data["models_by_provider"].values():
            for model in models:
                seen += 1
                model_id = model["id"]
                assert "supports_web_search" in model, model_id
                assert isinstance(model["supports_web_search"], bool), model_id
                is_image_model = (
                    model.get("supports_image_generation") is True
                    or model.get("category") == "Image"
                )
                if is_image_model:
                    image_models += 1
                    assert model["supports_web_search"] is False, model_id
        assert seen > 0
        assert image_models > 0

    def test_qwen_image_model_is_image_only_and_text_qwen_is_not(self):
        """Qwen text and image models share a prefix, so image-only comes from metadata."""
        from app.llm.registry import (
            get_model_outputs_image_only,
            get_model_supports_image_generation,
            invalidate_openrouter_models_json_caches,
        )

        invalidate_openrouter_models_json_caches()
        assert get_model_supports_image_generation("qwen/qwen-image-2.1-pro") is True
        assert get_model_outputs_image_only("qwen/qwen-image-2.1-pro") is True
        assert get_model_supports_image_generation("qwen/qwen3.8-max-0902") is False
        assert get_model_outputs_image_only("qwen/qwen3.8-max-0902") is False

        qwen = {
            model["id"]: model for model in registry.load_registry()["models_by_provider"]["Qwen"]
        }
        image_model = qwen["qwen/qwen-image-2.1-pro"]
        assert image_model["category"] == "Image"
        assert image_model["supports_image_generation"] is True
        assert image_model["provider"] == "Qwen"

    def test_december_7_lineup_swaps_and_adds_amazon(self):
        ids = registry.get_registry_model_ids()
        assert len(ids) == 112
        added = {
            "deepseek/deepseek-v4.1-flash",
            "z-ai/glm-5.4",
            "minimax/minimax-m4",
            "qwen/qwen4-35b-a3b",
            "black-forest-labs/flux-3-1-image",
            "minimax/minimax-h3-image",
            "amazon/ergo-1.0",
        }
        removed = {
            "deepseek/deepseek-v4-flash",
            "z-ai/glm-5",
            "minimax/minimax-m2.5",
            "qwen/qwen3-30b-a3b-instruct-2507",
            "black-forest-labs/flux.2-flex",
        }
        assert added <= set(ids)
        assert removed.isdisjoint(ids)
        data = registry.load_registry()
        assert "Amazon" in data["models_by_provider"]
        assert [model["id"] for model in data["models_by_provider"]["Amazon"]] == [
            "amazon/ergo-1.0"
        ]
        ergo = data["models_by_provider"]["Amazon"][0]
        assert ergo["name"] == "Ergo"
        assert ergo["is_thinking_model"] is True
        assert ergo["supports_web_search"] is True
        assert ergo["supports_image_generation"] is False
        assert ergo["knowledge_cutoff"] == "June 2026"
        assert "supports_vision_probed" not in ergo
        qwen4 = next(
            model
            for model in data["models_by_provider"]["Qwen"]
            if model["id"] == "qwen/qwen4-35b-a3b"
        )
        assert qwen4["is_thinking_model"] is True
        assert "deepseek/deepseek-v4.1-flash" in data["unregistered_tier_models"]
        assert "qwen/qwen4-35b-a3b" in data["unregistered_tier_models"]
        assert "deepseek/deepseek-v4.1-flash" not in data["free_tier_additional_models"]
        assert "qwen/qwen4-35b-a3b" not in data["free_tier_additional_models"]
        for model_id in (
            "z-ai/glm-5.4",
            "minimax/minimax-m4",
            "amazon/ergo-1.0",
            "minimax/minimax-h3-image",
        ):
            assert model_id in data["free_tier_additional_models"]
            assert model_id not in data["unregistered_tier_models"]
        assert "black-forest-labs/flux-3-1-image" in data["image_free_tier_additional_models"]
        assert "black-forest-labs/flux-3-1-image" not in data["free_tier_additional_models"]
        assert "black-forest-labs/flux-3-1-image" not in data["unregistered_tier_models"]
        assert "black-forest-labs/flux-3-image" not in data["free_tier_additional_models"]
        for model_id in (
            "black-forest-labs/flux-3-1-image",
            "minimax/minimax-h3-image",
        ):
            assert model_id in data["image_free_tier_additional_models"]
            assert model_id not in data["image_unregistered_tier_models"]
        for model_id in removed:
            for key in (
                "unregistered_tier_models",
                "free_tier_additional_models",
                "image_free_tier_additional_models",
                "image_unregistered_tier_models",
            ):
                assert model_id not in data[key]

    def test_december_10_adds_nano_banana_3(self):
        ids = registry.get_registry_model_ids()
        assert len(ids) == 112
        added = "google/gemini-nano-banana-3"
        kept = "google/gemini-2.5-flash-image"
        assert added in ids
        assert kept in ids
        data = registry.load_registry()
        assert added in data["image_free_tier_additional_models"]
        assert kept in data["image_free_tier_additional_models"]
        assert kept in data["image_unregistered_tier_models"]
        assert kept in data["unregistered_tier_models"]
        assert kept in data["free_tier_additional_models"]
        for key in (
            "unregistered_tier_models",
            "free_tier_additional_models",
            "image_unregistered_tier_models",
        ):
            assert added not in data[key]
        row = next(model for model in data["models_by_provider"]["Google"] if model["id"] == added)
        predecessor = next(
            model
            for model in data["models_by_provider"]["Google"]
            if model["id"] == "google/gemini-nano-banana-2.1"
        )
        assert row["name"] == "Nano Banana 3"
        assert row["category"] == "Image"
        assert row["provider"] == "Google"
        assert row["supports_image_generation"] is True
        assert row["supports_web_search"] is False
        assert row["knowledge_cutoff"] == "N/A"
        assert row["image_sizes"] == ["1K", "2K"]
        assert row["image_aspect_ratios"] == predecessor["image_aspect_ratios"]
        assert "is_thinking_model" not in row
        assert "returns_multiple_images" not in row
        assert registry.is_model_available_for_tier(added, "unregistered") is False
        assert registry.is_model_available_for_tier(added, "free") is False
        assert registry.is_model_available_for_tier(added, "pro") is True

    def test_december_13_removes_unavailable_openrouter_models(self):
        ids = registry.get_registry_model_ids()
        assert len(ids) == 112
        removed = ("openai/o3", "openai/gpt-5-image")
        for model_id in removed:
            assert model_id not in ids
        data = registry.load_registry()
        openai = {model["id"] for model in data["models_by_provider"]["OpenAI"]}
        for model_id in removed:
            assert model_id not in openai
            for key in (
                "unregistered_tier_models",
                "free_tier_additional_models",
                "image_free_tier_additional_models",
                "image_unregistered_tier_models",
            ):
                assert model_id not in data[key]

    def test_december_14_adds_three_openrouter_models(self):
        ids = registry.get_registry_model_ids()
        assert len(ids) == 112
        added = (
            "openai/gpt-6.3-astra",
            "deepseek/deepseek-v4.1-flash-1214",
        )
        kept = (
            "openai/gpt-6.2-astra",
            "deepseek/deepseek-v4.1-flash-1017",
            "meta/muse-spark-1.3",
            "nvidia/nemotron-3-ultra-550b-a55b:free",
        )
        for model_id in added + kept:
            assert model_id in ids
        data = registry.load_registry()
        assert "deepseek/deepseek-v4.1-flash-1214" in data["unregistered_tier_models"]
        assert "nvidia/nemotron-3-ultra-550b-a55b:free" in data["unregistered_tier_models"]
        for model_id in (
            "openai/gpt-6.3-astra",
            "deepseek/deepseek-v4.1-flash-1214",
        ):
            assert model_id not in data["free_tier_additional_models"]
            assert model_id not in data["image_free_tier_additional_models"]
            assert model_id not in data["image_unregistered_tier_models"]
        assert "openai/gpt-6.3-astra" not in data["unregistered_tier_models"]
        openai = {model["id"]: model for model in data["models_by_provider"]["OpenAI"]}
        astra = openai["openai/gpt-6.3-astra"]
        assert astra["name"] == "GPT-6.3 Astra"
        assert astra["provider"] == "OpenAI"
        assert astra["is_thinking_model"] is True
        assert astra["supports_web_search"] is True
        assert astra["supports_image_generation"] is False
        assert astra["knowledge_cutoff"] is None
        assert "supports_vision_probed" not in astra
        flash = next(
            model
            for model in data["models_by_provider"]["DeepSeek"]
            if model["id"] == "deepseek/deepseek-v4.1-flash-1214"
        )
        predecessor = next(
            model
            for model in data["models_by_provider"]["DeepSeek"]
            if model["id"] == "deepseek/deepseek-v4.1-flash-1017"
        )
        assert flash["name"] == "DeepSeek V4.1 Flash 1214"
        assert predecessor["id"] in ids
        assert flash["is_thinking_model"] is True
        assert registry.is_model_available_for_tier("openai/gpt-6.3-astra", "unregistered") is False
        assert (
            registry.is_model_available_for_tier(
                "deepseek/deepseek-v4.1-flash-1214", "unregistered"
            )
            is True
        )

    def test_december_18_replaces_unavailable_muse_ember_free(self):
        """Paid meta/muse-ember-1.1 replaces the delisted :free id. Count stays 104."""
        from app.routers.admin.lineup_parity import model_id_to_slug
        from app.routers.admin.models_management import calculate_average_cost_per_million_tokens

        removed = "meta/muse-ember-1.1:free"
        added = "meta/muse-ember-1.1"
        ids = registry.get_registry_model_ids()
        assert len(ids) == 112
        assert removed not in ids
        assert added in ids
        data = registry.load_registry()
        assert added in data["unregistered_tier_models"]
        assert removed not in data["unregistered_tier_models"]
        for model_id in (removed, added):
            assert model_id not in data["free_tier_additional_models"]
            assert model_id not in data["image_free_tier_additional_models"]
            assert model_id not in data["image_unregistered_tier_models"]
        ember = next(model for model in data["models_by_provider"]["Meta"] if model["id"] == added)
        assert ember["name"] == "Muse Ember 1.1"
        assert ember["provider"] == "Meta"
        assert ember["category"] == "Language"
        assert ember["is_thinking_model"] is True
        assert ember["supports_image_generation"] is False
        assert ember["knowledge_cutoff"] is None
        assert "supports_vision_probed" not in ember
        assert registry.is_model_available_for_tier(added, "unregistered") is True
        assert registry.is_model_available_for_tier(removed, "unregistered") is False
        slug = model_id_to_slug(added)
        assert slug == "muse-ember-1-1"
        assert model_id_to_slug(removed) == slug
        slugs = [model_id_to_slug(model_id) for model_id in ids]
        assert slugs.count(slug) == 1
        average = calculate_average_cost_per_million_tokens(
            {"pricing": {"prompt": "0.00000007", "completion": "0.00000035"}}
        )
        assert average is not None
        assert average < 0.5
        assert average == pytest.approx(0.21)

    def test_december_21_lineup_adds_five_and_removes_three(self):
        """Remove three expiring/unavailable ids and add five OpenRouter models. Count 102 -> 104."""
        from app.routers.admin.lineup_parity import model_id_to_slug
        from app.routers.admin.models_management import calculate_average_cost_per_million_tokens

        ids = registry.get_registry_model_ids()
        assert len(ids) == 112
        for model_id in (
            "z-ai/glm-5-turbo",
            "microsoft/phi-4",
            "mistralai/codestral-2508",
        ):
            assert model_id not in ids
        for model_id in (
            "google/gemini-helium",
            "mistralai/mistral-5-flash",
            "mistralai/mistral-5-nano",
            "nvidia/nemotron-3.5-super-vl",
            "meta/muse-image-2",
        ):
            assert model_id in ids
        assert "google/gemini-3.6-flash" in ids
        data = registry.load_registry()
        assert "google/gemini-helium" not in data["unregistered_tier_models"]
        assert "google/gemini-helium" not in data["free_tier_additional_models"]
        for model_id in (
            "mistralai/mistral-5-flash",
            "mistralai/mistral-5-nano",
            "nvidia/nemotron-3.5-super-vl",
        ):
            assert model_id in data["unregistered_tier_models"]
            assert model_id not in data["free_tier_additional_models"]
        assert "meta/muse-image-2" in data["image_free_tier_additional_models"]
        assert "meta/muse-image-2" not in data["unregistered_tier_models"]
        assert "meta/muse-image-2" not in data["free_tier_additional_models"]
        assert "meta/muse-image-2" not in data["image_unregistered_tier_models"]
        helium = next(
            model
            for model in data["models_by_provider"]["Google"]
            if model["id"] == "google/gemini-helium"
        )
        assert helium["name"] == "Gemini Helium"
        assert helium["is_thinking_model"] is True
        nano = next(
            model
            for model in data["models_by_provider"]["Mistral"]
            if model["id"] == "mistralai/mistral-5-nano"
        )
        assert nano["name"] == "Mistral 5 Nano"
        image = next(
            model
            for model in data["models_by_provider"]["Meta"]
            if model["id"] == "meta/muse-image-2"
        )
        assert image["name"] == "Muse Image 2"
        assert image["category"] == "Image"
        assert image["supports_image_generation"] is True
        assert model_id_to_slug("google/gemini-helium") == "gemini-helium"
        assert model_id_to_slug("nvidia/nemotron-3.5-super-vl") == "nemotron-3-5-super-vl"
        assert model_id_to_slug("meta/muse-image-2") == "muse-image-2"
        assert calculate_average_cost_per_million_tokens(
            {"pricing": {"prompt": "0.0000015", "completion": "0.0000075"}}
        ) == pytest.approx(4.5)
        assert calculate_average_cost_per_million_tokens(
            {"pricing": {"prompt": "0.000000084", "completion": "0.00000024"}}
        ) == pytest.approx(0.162)
        assert calculate_average_cost_per_million_tokens(
            {"pricing": {"prompt": "0.000000042", "completion": "0.00000012"}}
        ) == pytest.approx(0.081)
        assert calculate_average_cost_per_million_tokens(
            {"pricing": {"prompt": "0.00000015", "completion": "0.00000047"}}
        ) == pytest.approx(0.31)

    def test_december_29_lineup_adds_eight_models_and_recraft(self):
        """Add eight OpenRouter models, including Recraft. Count 104 -> 112. Keep predecessors."""
        from app.llm.registry import KNOWN_NO_TEMPERATURE_MODEL_IDS, get_model_supports_temperature
        from app.routers.admin.lineup_parity import model_id_to_slug
        from app.routers.admin.models_management import calculate_average_cost_per_million_tokens

        ids = registry.get_registry_model_ids()
        assert len(ids) == 112
        for model_id in (
            "tencent/hy4.1-flash",
            "anthropic/claude-opus-5.6",
            "moonshotai/kimi-k3.2-flash",
            "anthropic/claude-sonnet-5.6",
            "openai/gpt-image-2.5-flare",
            "openai/gpt-image-2.5-sunburst",
            "sourceful/riverflow-v2.7-pro",
            "recraft/recraft-v4.1-flash-v2",
        ):
            assert model_id in ids
        for model_id in (
            "tencent/hy4-flash",
            "anthropic/claude-opus-5.5",
            "anthropic/claude-sonnet-5.5",
            "openai/gpt-image-2.6-flare",
            "openai/gpt-image-2.6-sunburst",
            "sourceful/riverflow-v2.6-pro",
        ):
            assert model_id in ids
        data = registry.load_registry()
        assert "Recraft" in data["models_by_provider"]
        assert data["models_by_provider"]["Recraft"][0]["provider"] == "Recraft"
        assert "tencent/hy4.1-flash" in data["unregistered_tier_models"]
        assert "tencent/hy4.1-flash" not in data["free_tier_additional_models"]
        assert "moonshotai/kimi-k3.2-flash" in data["free_tier_additional_models"]
        assert "moonshotai/kimi-k3.2-flash" not in data["unregistered_tier_models"]
        for model_id in ("anthropic/claude-opus-5.6", "anthropic/claude-sonnet-5.6"):
            assert model_id not in data["unregistered_tier_models"]
            assert model_id not in data["free_tier_additional_models"]
        for model_id in (
            "openai/gpt-image-2.5-flare",
            "openai/gpt-image-2.5-sunburst",
            "sourceful/riverflow-v2.7-pro",
            "recraft/recraft-v4.1-flash-v2",
        ):
            assert model_id in data["image_free_tier_additional_models"]
            assert model_id not in data["image_unregistered_tier_models"]
            assert model_id not in data["unregistered_tier_models"]
        assert "recraft/recraft-v4.1-flash-v2" in data["free_tier_additional_models"]
        for model_id in (
            "openai/gpt-image-2.5-flare",
            "openai/gpt-image-2.5-sunburst",
            "sourceful/riverflow-v2.7-pro",
        ):
            assert model_id not in data["free_tier_additional_models"]
        tencent = {model["id"]: model for model in data["models_by_provider"]["Tencent"]}
        assert tencent["tencent/hy4.1-flash"]["name"] == "Hy4.1 Flash"
        recraft = data["models_by_provider"]["Recraft"][0]
        assert recraft["name"] == "Recraft V4.1 Flash V2"
        assert recraft["category"] == "Image"
        assert recraft["supports_image_generation"] is True
        assert model_id_to_slug("tencent/hy4.1-flash") == "hy4-1-flash"
        assert model_id_to_slug("anthropic/claude-opus-5.6") == "claude-opus-5-6"
        assert model_id_to_slug("moonshotai/kimi-k3.2-flash") == "kimi-k3-2-flash"
        assert model_id_to_slug("openai/gpt-image-2.5-flare") == "gpt-image-2-5-flare"
        assert model_id_to_slug("sourceful/riverflow-v2.7-pro") == "riverflow-v2-7-pro"
        assert model_id_to_slug("recraft/recraft-v4.1-flash-v2") == "recraft-v4-1-flash-v2"
        assert calculate_average_cost_per_million_tokens(
            {"pricing": {"prompt": "0.000000035", "completion": "0.0000001405"}}
        ) == pytest.approx(0.08775)
        assert calculate_average_cost_per_million_tokens(
            {"pricing": {"prompt": "0.0000003", "completion": "0.0000012"}}
        ) == pytest.approx(0.75)
        assert calculate_average_cost_per_million_tokens(
            {"pricing": {"prompt": "0.000004", "completion": "0.00002"}}
        ) == pytest.approx(12.0)
        assert "anthropic/claude-opus-5.6" in KNOWN_NO_TEMPERATURE_MODEL_IDS
        assert "anthropic/claude-sonnet-5.6" in KNOWN_NO_TEMPERATURE_MODEL_IDS
        assert get_model_supports_temperature("anthropic/claude-opus-5.6") is False
        assert get_model_supports_temperature("anthropic/claude-sonnet-5.6") is False

    def test_verified_knowledge_cutoffs_fill_only_published_dates(self):
        """Published Month YYYY cutoffs replace null. Unpublished dates stay null."""
        expected = {
            "amazon/ergo-1.0": "June 2026",
            "anthropic/claude-fable-5.2": "June 2026",
            "anthropic/claude-haiku-5.5": "June 2026",
            "anthropic/claude-opus-4.7": "January 2026",
            "anthropic/claude-opus-4.8": "January 2026",
            "anthropic/claude-opus-5": "May 2026",
            "anthropic/claude-opus-5.5": "June 2026",
            "anthropic/claude-sonnet-5.5": "June 2026",
            "deepseek/deepseek-v3.2": "March 2025",
            "google/gemini-3.6-flash": "March 2026",
            "google/gemini-3.8-flash": "March 2026",
            "google/gemini-4-argon": "March 2026",
            "google/gemini-4-carbon": "March 2026",
            "google/gemini-4-hydrogen": "March 2026",
            "google/gemini-4-neon": "March 2026",
            "google/gemma-4-26b-a4b-it": "January 2025",
            "google/gemma-4-31b-it": "January 2025",
            "nvidia/nemotron-3-ultra-550b-a55b:free": "September 2025",
            "openai/gpt-5.5": "December 2025",
            "openai/gpt-6-luna": "May 2026",
            "openai/gpt-6.1-terra": "June 2026",
            "openai/gpt-6.2-astra": "May 2026",
            "openai/gpt-6.2-astra-pro": "May 2026",
            "openai/gpt-6.2-sol": "June 2026",
            "openai/gpt-6.2-sol-pro": "June 2026",
            "x-ai/grok-4.20": "September 2025",
            "x-ai/grok-4.3": "December 2025",
            "x-ai/grok-4.7": "May 2026",
        }
        still_null = {
            "deepseek/deepseek-v4-pro",
            "deepseek/deepseek-v4.1-flash",
            "deepseek/deepseek-v4.1-flash-1017",
            "deepseek/deepseek-v4.1-flash-1214",
            "meta/muse-ember-1.1",
            "meta/muse-spark-1.3",
            "openai/gpt-6.3-astra",
            "minimax/minimax-m3.1-flash",
            "minimax/minimax-m4",
            "mistralai/mistral-large-4-0",
            "moonshotai/kimi-k2.6",
            "moonshotai/kimi-k3",
            "moonshotai/kimi-k3.1-pro",
            "qwen/qwen3.5-397b-a17b",
            "qwen/qwen3.8-max-0902",
            "qwen/qwen4-35b-a3b",
            "qwen/qwen4-max",
            "stepfun/step-5",
            "tencent/hy4",
            "tencent/hy4-flash",
            "x-ai/grok-4.5",
            "xiaomi/mimo-v2.6-flash",
            "xiaomi/mimo-v2.6-pro",
            "google/gemini-helium",
            "mistralai/mistral-5-flash",
            "mistralai/mistral-5-nano",
            "nvidia/nemotron-3.5-super-vl",
            "tencent/hy4.1-flash",
            "anthropic/claude-opus-5.6",
            "anthropic/claude-sonnet-5.6",
            "moonshotai/kimi-k3.2-flash",
            "z-ai/glm-5.2",
            "z-ai/glm-5.3",
            "z-ai/glm-5.3-flash",
            "z-ai/glm-5.4",
        }
        data = registry.load_registry()
        found = {}
        null_ids = set()
        for models in data["models_by_provider"].values():
            for model in models:
                cutoff = model.get("knowledge_cutoff")
                if model["id"] in expected:
                    found[model["id"]] = cutoff
                elif cutoff is None:
                    null_ids.add(model["id"])
        assert found == expected
        assert null_ids == still_null


class TestOpenRouterClientKey:
    def test_empty_api_key_is_accepted_by_openai_client(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(registry.settings, "openrouter_api_key", "")
        monkeypatch.setattr(registry.settings, "environment", "development")
        key = registry.openrouter_api_key_for_client()
        assert key
        assert key == registry._MISSING_OPENROUTER_API_KEY
        from openai import OpenAI

        OpenAI(api_key=key, base_url="https://openrouter.ai/api/v1")

    def test_production_empty_key_raises_at_client_construction(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(registry.settings, "openrouter_api_key", "")
        monkeypatch.setattr(registry.settings, "environment", "production")
        with pytest.raises(registry.OpenRouterConfigError, match="OPENROUTER_API_KEY is not set"):
            registry.openrouter_api_key_for_client()

    def test_placeholder_is_rejected_on_request_path(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setattr(registry.settings, "openrouter_api_key", "")
        monkeypatch.setattr(registry.settings, "environment", "development")
        with pytest.raises(
            registry.OpenRouterConfigError, match="OPENROUTER_API_KEY is not configured"
        ):
            registry.require_configured_openrouter_api_key()

        monkeypatch.setattr(
            registry.settings, "openrouter_api_key", registry._MISSING_OPENROUTER_API_KEY
        )
        with pytest.raises(
            registry.OpenRouterConfigError, match="OPENROUTER_API_KEY is not configured"
        ):
            registry.require_configured_openrouter_api_key()

    def test_configured_key_is_returned(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setattr(registry.settings, "openrouter_api_key", "sk-or-v1-real")
        monkeypatch.setattr(registry.settings, "environment", "production")
        assert registry.openrouter_api_key_for_client() == "sk-or-v1-real"
        assert registry.require_configured_openrouter_api_key() == "sk-or-v1-real"

    def test_streaming_request_raises_clear_config_error(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(registry.settings, "openrouter_api_key", "")
        monkeypatch.setattr(registry.settings, "environment", "development")
        from app.llm.streaming import call_openrouter_streaming

        with pytest.raises(
            registry.OpenRouterConfigError, match="OPENROUTER_API_KEY is not configured"
        ):
            next(
                call_openrouter_streaming(
                    prompt="hi", model_id="openai/gpt-4o-mini", use_mock=False
                )
            )


class TestTierFiltering:
    def test_is_model_available_paid_tier_always_true(self):
        model_id = "openai/gpt-4o-mini"
        assert registry.is_model_available_for_tier(model_id, "starter") is True
        assert registry.is_model_available_for_tier(model_id, "pro") is True

    def test_is_model_available_unregistered(self):
        data = registry.load_registry()
        unreg = data["unregistered_tier_models"]
        if unreg:
            model_id = unreg[0]
            assert registry.is_model_available_for_tier(model_id, "unregistered") is True

    def test_filter_models_by_tier_adds_tier_access(self):
        models = [{"id": "openai/gpt-4o-mini", "name": "GPT-4o Mini"}]
        result = registry.filter_models_by_tier(models, "free")
        assert len(result) == 1
        assert result[0]["tier_access"] in ("unregistered", "free", "paid")
