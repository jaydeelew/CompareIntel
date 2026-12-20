# Model Rendering QA Harness

Automated testing framework for validating LaTeX/markdown rendering across LLM models using the CompareIntel LatexRenderer.

## Features

- **Renderer-driven readiness detection**: Playwright waits until the container has text, KaTeX is finished measuring, and the font set has stayed loaded. KaTeX inserts faces after the first paint, so the harness does not mark the page ready on the first `fonts.status === 'loaded'`. It does not use `networkidle` or a fixed sleep.
- **DOM feature coverage analysis**: Validates display math, inline math, code blocks, tables, links, nested lists, currency preservation
- **Pre-request budget guard**: Estimates cost before each API call, stops before exceeding remaining budget
- **Text-only model selection**: Filters to Language category models by default (excludes Image models)
- **Honest cost reporting**: Uses actual `usage.cost` from OpenRouter when available
- **Offline fixture testing**: Playwright tests verify coverage detection without API calls

## Usage

### Fresh Run (with API calls)

```bash
npm run harness -- --max-usd=5.00 --max-tokens=1024
```

### Rerender Existing Responses (no API calls)

```bash
npm run harness -- --render-only --render-dir=runs/2026-11-04
```

### Dry Run (cost estimation only)

```bash
npm run harness -- --dry-run --max-usd=10
npm run harness -- --dry-run --prompts=07-rare-formats
```

`--prompts` is a comma-separated list of prompt file names (without `.md`). Dry-run prints the reserve for every selected text model and does not call a model. The public OpenRouter catalog is read for prices only.

### Test Specific Models

```bash
npm run harness -- --models=anthropic/claude-sonnet-4.6,openai/gpt-4o --max-usd=2.00
```

## Command Line Options

- `--max-usd=N`: Maximum spend cap (USD)
- `--max-tokens=N`: Max output tokens per request (default: 1024)
- `--dry-run`: Estimate costs without making API calls
- `--render-only`: Re-screenshot existing responses without API calls
- `--render-dir=PATH`: Directory containing saved responses (for `--render-only`)
- `--include-synthetic-prose-latex`: With `--render-only`, also render the free undelimited-prose fixture for every renderer config (no OpenRouter calls)
- `--models=ID1,ID2`: Comma-separated list of model IDs to test
- `--prompts=NAME`: Comma-separated prompt names, for example `07-rare-formats`

## Test Prompts

Located in `prompts/`:

1. **01-math-basics.md**: Inline/display math, matrices, cases, aligned equations, links, currency
2. **02-markdown-formatting.md**: Headers, nested lists, tables, blockquotes, strikethrough, task list, image, nested blockquote, autolink, bare URL, footnote, inline HTML (`<br>`, `<sup>`)
3. **03-code-blocks.md**: Python, JavaScript, Shell (`$` in fences), inline code, long code line
4. **04-mixed-markdown-latex.md**: Math in lists, tables with math, formatted text with math
5. **05-complex-scenarios.md**: Edge cases (math in lists/tables, horizontal rules, multiple dollar signs)
6. **06-edge-cases-boundaries.md**: Delimiters, nested display math in lists, currency/code edge cases, mid-sentence display math, wide table, mermaid, `\ce{}`, emoji/RTL/CJK, unbroken overflow token
7. **07-rare-formats.md**: Remaining rare-format stress (aligned table, `<details>`, `cases`, `aligned`, `\boxed`, long URL, currency beside math, and related items not duplicated in `02`–`06`)
8. **08-casual-prose.md**: Informal plain-text math (tan/sin 60°, cube diagonals, `$3` poster); targets undelimited math in prose (#272). No replies collected in this PR.

The default harness run loads all eight prompts in numeric order. Use `--prompts=NAME` to narrow a dry-run or paid batch.

## Feature Coverage

Each rendered response is analyzed for:

- **hasDisplayMath**: `$$...$$` or `\[...\]` equations
- **hasInlineMath**: `$...$` or `\(...\)` equations
- **hasCodeBlocks**: Fenced code blocks with syntax highlighting
- **hasTables**: Markdown tables
- **hasLinks**: Hyperlinks with safe destinations (filters `javascript:`)
- **hasNestedLists**: 3+ level nested lists (ul/ol)
- **preservedCurrency**: Dollar signs in plain text (not rendered as math)
- **preservedCodeDollars**: Literal `$` in code blocks
- **mathErrors**: KaTeX rendering errors (`.katex-error` elements)
- **linkDestinations**: First 10 link URLs
- **tableCellCount**: Number of table cells
- **codeBlockLanguages**: Detected code block languages

Prompt 07 also checks footnotes, task lists, strikethrough, autolinks, bare URLs, `<br>` / `<sup>` / `<details>`, nested blockquotes, table alignment and escaped pipes, mermaid language, mhchem `\ce{}`, `cases`, `aligned`, `\boxed`, unicode in `\text`, emoji, RTL (`dir="rtl"`), CJK, long tokens, wide tables, long code lines, and currency beside math. KaTeX is loaded without `katex/contrib/mhchem`, so `\ce{}` is expected to fail until that extension is wired into `safeRenderKatex`. The renderer is intentionally not changed here.

## Phone, dark, and fix triage

Render-only writes two extra captures beside each desktop screenshot:

- `*.phone.png` — 390 CSS px wide, device pixel ratio 3
- `*.dark.png` — the production dark theme (`localStorage` key `compareintel-theme`, `data-theme`, and `color-scheme`)

At phone width the harness checks that the page itself does not scroll horizontally except inside table, code, and display-math scrollers, that KaTeX is not clipped, and that text does not overlap other text. Dark mode checks that the real theme attribute stuck and that body text contrast stays at least 3:1.

```bash
npm run layout-audit
npm run triage -- --cell=anthropic/claude-opus-5:01-math-basics
npm run before-after -- --cell=anthropic/claude-opus-5:01-math-basics --base=<ref> --head=<ref>
```

`layout-audit` rerenders the saved cells offline and writes `layout-audit/report.json` plus 960 CSS px DPR 2 stacked evidence for failures. A cell's source is the unique-coverage winner: a complete file under `runs/<batch>/reruns/` replaces the truncated or empty original in that batch. `triage` writes the heading-range source, a reference-vs-ours line diff, a 960 CSS px DPR 2 screenshot, and a full-section regression stub under `triage-out/`. `before-after` checks out both refs and stacks Before above After for the affected section, uncropped. PNGs from these commands are gitignored. CI uploads `layout-audit/` as an artifact.

## Output

Each run creates a timestamped directory under `runs/`:

- `*.json`: Saved model responses with provenance (timestamp, usage, cost)
- `*.png`: Cropped screenshots of rendered output
- `results.json`: Manifest with per-reply `validation.status` (`pass` | `not-covered` | `fail`)
- `review.html`: Review page; screenshot `src` is a relative filename next to the HTML

## Offline Fixture Tests

Run Playwright tests without API calls:

```bash
# Start the dev server first
npm run dev

# In another terminal
npx playwright test test-with-fixtures.test.ts
```

Tests verify:
- Display and inline math detection
- Code block language detection
- Table and link detection
- Currency preservation
- KaTeX error detection
- Nested list detection

## Budget and Cost Tracking

Logic is in `budget-guard.ts` (imported by the runner and by tests):

- **Pre-request guard**: `SharedCostGuard.reserve` + `gate` (dry-run and live use the same formula)
- **Unknown pricing**: refused (no $1/1M fallback)
- **Actual cost**: `usage.cost` only. Missing cost is persisted as unknown (`actualCost`/`resolution` null) and fail-closes later paid calls. Not guessed from catalog tokens, not treated as $0. There is no catalog-token `resolveActualCost` helper.
- **Thinking / reasoning**: completion cap includes visible + reasoning once, plus 25% margin. Not a blind 3× multiplier.
- **`--max-usd` is per-batch**: approved remaining budget for that run/batch ID, not lifetime remaining. A new batch still needs an explicit approved remaining budget. Global `knownActualUsd` is accounting only.
- **Durable unknown/pending state**: `guard-global-state.json` is global (not per-batch). Interrupted pending POSTs and unresolved unknowns block every batch until explicit resolution/approval (`accepted-as-zero` keeps `actualCost` null). Logical pre-write errors release `.lock`; IO/atomic failures keep it.

See `BUDGET_GUARD_AUDIT.md` for limits (not a provider hard cap).

## Coverage gate

`coverage.json` lists every text-capable model in `backend/data/models_registry.json`, the current `promptHashes`, and for each of the eight prompts the saved reply path and status (`pass`, `not-covered`, `fail`, `incomplete`, or `source-issue`).

A model is **image-only** when its registry `category` is exactly `"Image"`. Those ids are listed in `excludedImageModels` and are not required to have replies. Every other category is text-capable. The manifest does not read `supports_image_generation`. `output_modalities` is not stored on the registry; admin add copies an image output modality into `category: "Image"`.

`not-covered` means the model omitted a feature the prompt asked for, **or** the saved reply was collected under an older prompt body (SHA-256 mismatch), **or** the prompt has no grid yet (`07-rare-formats`, `08-casual-prose`). Those cells are allowed and must stay recorded. Historical JSON under `runs/` is never rewritten by a prompt edit. Re-collect with a paid `npm run harness` batch; new replies carry the current `promptHash`. `fail` and `incomplete` (empty or truncated replies on current prompts) fail the gate. `source-issue` is a malformed math environment in the model text, not a renderer loss, and does not fail the gate.

Regenerate the manifest after replies change. This does not call a model API:

```bash
npm run generate-coverage
npm run check-coverage
```

`coverage-allowlist.json` can exempt a text model. Each entry is `{ "modelId", "reason" }` and `reason` must be non-empty. An empty `entries` array means every text model is gated. Edit that file, then run `npm run generate-coverage`.

CI runs `npm run check-coverage` when `backend/data/models_registry.json`, `frontend/src/config/model_renderer_configs.json`, `frontend/src/components/LatexRenderer.tsx`, `frontend/src/utils/latex/**`, or `rendering-harness/**` changes. The check fails if any text model lacks current saved replies on gated prompts or any such cell is `fail` or `incomplete`. It re-renders replies for models that are new versus the base branch with `--render-only` and fails on an assertion failure. It deletes `OPENROUTER_API_KEY` from that child process and makes no paid call. A failure names the models and the exact `npm run harness -- --models=<ids> --max-usd=<n>` command.

Screenshots (`*.png`) and archives (`*.tar.gz`) under `runs/` are gitignored. Commit the reply JSON and `coverage.json`.

## CI Integration

All tests are fully offline (no API keys or real requests in CI):

```bash
npm test  # Runs Playwright fixture tests, including the coverage gate unit tests
npm run check-coverage
```

## Example Cost Estimate

Nov 6 scenario (not a cap): $3.43 / $6.34 / $12.18 at 512 / 1024 / 2048 out.

Nov 8 public catalog refresh used a 3× thinking contingency that is **not** the live billing policy. Live/dry-run now reserve completion cap once + 25%.

**Note**: Always run `--dry-run` first. Do not treat either scenario as an approved spend cap.

## Development

Install dependencies:

```bash
npm install
npx playwright install chromium
```

Start dev server (for local testing):

```bash
npm run dev  # Starts Vite on port 5174
```

## Architecture

- **run-harness.ts**: Main orchestrator (API calls, screenshot capture, cost tracking)
- **harness-app.tsx**: Wraps `LatexRenderer` in the production results DOM (`results-section` / `results-grid` / `result-card` / `message-content`) and imports `variables.css`, `base.css`, and `results.css` (no copied table styles)
- **expected-features.ts**: Prompt-name defaults intersected with saved `promptText` so old replies are not scored against later prompt files
- **vite.config.ts**: Dev server with frontend source alias
- **test-with-fixtures.test.ts**: Playwright offline tests
- **production-styling.test.ts**: Desktop 1280×800 and mobile 390×844 computed-style fixtures for table padding/borders/overflow

## Troubleshooting

### Vite 500 errors

Ensure frontend dependencies are installed:

```bash
cd ../frontend && npm install
```

### Playwright browser not found

```bash
npx playwright install chromium
```

### Budget guard false positives

Check pricing freshness:

```bash
npm run harness -- --dry-run  # Shows current pricing
```

## Tool-call markup

The six rendering prompts are math and markdown. `openRouterTransport` sends the user message only, with no tools, so a model that prints DeepSeek DSML, Qwen `<tool_call>`, Llama `<|python_tag|>`, Mistral `[TOOL_CALLS]`, or similar native tool syntax never does that here. That is why the rendering suite did not catch DeepSeek V4.1 Flash returning DSML as the answer when web search was on.

`tool-leak.ts` scans every saved reply, and a live harness run logs the same formats if a future response contains them. It does not add a seventh prompt: `loadPrompts` loads every file under `prompts/`, and the coverage gate is the fixed set of six.

A separate one-shot check lives at `backend/scripts/sweep_web_search_leaks.py`. It is not part of CI. It sends one short web-search prompt, with the app's `search_web` and `fetch_url` tools, to each registry model that has `supports_web_search`, and stops before estimated spend would pass $3. The same completion is scored raw and after the leaked-markup parser. `python sweep_web_search_leaks.py --dry-run` prints the catalog estimate and does not call OpenRouter.

## Known Limitations

- **Currency detection**: Simple text search (may over-report if math contains `$\d+`)
- **Link safety**: Only filters `javascript:` schemes (not comprehensive XSS check)
- **Readiness**: fonts, visible text, images, and KaTeX measurement. The 30s bound is only the failure deadline. Assertions, not this wait, decide whether missing math is a failure. Prism highlighting is not a fixed delay.

## Future Improvements

- Add DOM assertion pass/fail (requested feature = must be present)
- Expand prompts for aligned equations, display math in nested lists
- Add before/after screenshot crops for regression testing
- Support for streaming responses
- Parallel rendering for faster reruns
