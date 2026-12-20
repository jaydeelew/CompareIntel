# Model-specific rendering

Each text model can have its own renderer config for math delimiters, preprocessing, markdown, and KaTeX options. `LatexRenderer` applies that config. Code blocks are extracted before any math or markdown pass and restored unchanged.

Image models (`category` exactly `"Image"`) do not get a renderer config. See [Adding New Models](../development/ADDING_NEW_MODELS.md) and [Image generation](./IMAGE_GENERATION.md).

## How a reply is rendered

`frontend/src/components/LatexRenderer.tsx` takes `modelId`. `getModelConfig` in `frontend/src/config/modelRendererRegistry.ts` loads `frontend/src/config/model_renderer_configs.json` and falls back to the default config when the id is missing. An explicit default lives in `frontend/src/config/renderer_defaults.json`.

The render pass extracts fenced code blocks first (`__CODE_BLOCK_N__` placeholders), then runs the model pipeline, then restores the blocks. Configs are rejected when code-block preservation is off (`frontend/src/__tests__/config/rendererConfigs.test.ts`).

KaTeX goes through `safeRenderKatex`. The renderer does not import `katex/contrib/mhchem`, so `\ce{}` is not a supported command. The harness still asserts that `\ce{}` renders without a KaTeX error so that gap stays visible. Do not treat a prompt 07 chemistry failure as a reason to change the renderer in the same change that only widens the harness.

While a reply is still streaming, `LatexRenderer` is mounted with `streaming`. Closed blocks stay mounted. Unclosed math, fences, and tables stay hidden. See [STREAMING.md](./STREAMING.md).

There is no feature flag that turns model-specific rendering off.

## Adding a text model

Adding a text model does not edit the registry and the renderer config as two independent saves. The required check is the rendering harness, then the catalog commit. Details and the admin versus CLI paths are in [Adding New Models](../development/ADDING_NEW_MODELS.md).

1. Build the registry row and the renderer config in memory. `backend/scripts/setup_model_renderer.py` validates the `provider/model-name` id before any OpenRouter call, reuses saved harness replies when they exist, and renders them with `LatexRenderer`.
2. Validate the registry document and the renderer-config list (required fields, unique ids, schema, no orphan configs, standard delimiters the generator would emit). This happens before either file is opened for writing.
3. Write both files by renaming a temp file over the destination. If the second rename fails, the first file is restored. A failed render or a failed coverage refresh leaves both files unchanged and deletes that attempt's `rendering-harness/runs/admin-<timestamp>/` directory.
4. Run the rendering harness for any prompt that does not already have a saved reply. From `rendering-harness/`: `npm run harness -- --dry-run` first, then the paid batch. CI never makes that paid call.
5. Open the screenshots next to the saved replies. Attach them to the pull request. Do not commit the PNGs.
6. Commit the registry row, the renderer config when it changed, the reply JSON, and `rendering-harness/coverage.json`.

`python3 backend/scripts/check_model_catalog.py` is the pull-request check. A text model needs a row in `model_renderer_configs.json` or an explicit entry in `renderer_defaults.json`. A config whose id is not in the registry fails the check. A text model added since the base branch needs saved replies for prompts `01`–`06` or an allowlist reason. The failure names the model and points at [Adding New Models](../development/ADDING_NEW_MODELS.md).

The harness coverage job still rejects a `fail` or `incomplete` cell on a non-optional prompt and re-renders new models offline.

The older prompts in `backend/scripts/test_prompts.py` are not the gate. `backend/scripts/collect_model_responses.py` is not the gate either.

Before either `backend/data/models_registry.json` or `frontend/src/config/model_renderer_configs.json` is replaced, the add validates both documents (required fields, unique ids, `provider/model-name` ids, renderer schema). The two files are then written with a temp file and rename, or neither is written. `rendering-harness/coverage.json` must list a saved reply for each current prompt version, with status `pass`, `not-covered`, or `source-issue`. Separately, CI fails a pull request when a text model that is new versus the base branch has no saved reply for the standard prompts `01`–`06` and no explicit `rendering-harness/coverage-allowlist.json` reason. That check does not call a model. Cells saved under an older prompt body (hash mismatch) or prompts not yet collected (`07-rare-formats`, `08-casual-prose`, or revised `02` / `03` / `06`) stay `not-covered` until a paid batch re-collects them.

## Harness prompts

Scripts live in `rendering-harness/package.json` (`npm run harness`, `layout-audit`, `triage`, `before-after`, `check-coverage`). Run them from `rendering-harness/`, not from `frontend/`.

| Prompt | Role |
| --- | --- |
| `01`–`06` | Core math, markdown, code, mixed content, complex scenarios, and delimiter edge cases (`02` / `03` / `06` were widened in 2026-11; old saved replies stay on disk but manifest as `not-covered` until re-collected) |
| `07-rare-formats` | Residual rare constructs (`cases`, `aligned`, `\boxed`, `<details>`, table alignment/pipes, long URL, currency beside math) not moved into `02`–`06` |
| `08-casual-prose` | Informal tutor reply with undelimited plain-text math (see issue #272) |

Re-collect stale or missing cells with `npm run harness -- --dry-run --max-tokens=2048` first, then a paid run for the models and prompts you need. `coverage.json` records `promptHashes` for the current files. Only replies whose `promptHash` (or `promptText`) matches count as collected for the gate.

`07-rare-formats.md` still draws out footnotes, task lists, mermaid, chemistry `\ce{}`, and overflow stress in one response. Prompts `02`, `03`, and `06` overlap part of that set so day-to-day collection exercises the same renderer paths earlier in the suite.

Phone-width (390 CSS px, device pixel ratio 3) and dark-mode captures run in render-only mode. Dark mode is the site mechanism: `localStorage['compareintel-theme']`, `data-theme`, and `color-scheme`, the same path as `frontend/index.html` and `ThemeContext`. Layout checks at phone width flag horizontal overflow outside table, code, and display-math scrollers, clipped KaTeX, and overlapping text. `npm run layout-audit` applies those checks to the saved cells offline. Evidence images are CI artifacts, not committed files.

`npm run triage -- --cell=<model>:<prompt>` writes the whole heading range, a reference-versus-renderer line diff, a 960 CSS px device-pixel-ratio 2 screenshot, and a regression stub that asserts that full section. `npm run before-after -- --cell=... --base=<ref> --head=<ref>` builds both refs and stacks Before above After for that section without cropping it.

## Next steps when adding a model

1. Add the model through the development admin panel, or through `setup_model_renderer.py --model-json` so the registry and renderer config commit together.
2. Estimate a paid harness collection with `--dry-run` only when saved replies are not already on disk, then run the harness from `rendering-harness/`.
3. Review the screenshots, attach them to the PR, commit the reply JSON and `coverage.json`, and let CI run the catalog check and the coverage gate.
