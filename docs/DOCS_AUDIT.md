# Documentation audit

Audit date: 10 December 2026. This is slice 1 of a documentation refresh. It records what the docs and in-app copy say, checked against the code on `master` (`f1eab6cd`, including the Nano Banana 3 catalog update). The root `README.md` described below is the page this pull request replaces. Other files are unchanged.

## Summary

| | |
| --- | --- |
| Files in this inventory | **113** docs and user-facing content files, plus **2** generated analysis reports called out separately |
| Links extracted | **561** across those files |
| External URLs requested | **137** unique (curl, redirects followed). **94** returned HTTP 200. **25** returned HTTP 403. **2** internal endpoints returned HTTP 401 |
| Confirmed broken link targets | **16** (missing files, one bad anchor, two dead model URLs, one missing docs URL, one hostname that does not resolve) |
| Biggest outdated areas | User FAQ (share, history caps, extended mode); root README and architecture docs still describing anonymous history as 2 conversations and, in places, daily response caps instead of credits; contributor docs pointing at `backend/app/api/`, Tailwind, React Router v6, and Black; feature memos written against `App.tsx` / `routers/api.py` after those files were split |

The license in `LICENSE`, root `package.json`, and the site footer is **AGPL-3.0-or-later**. It is not MIT.

## How links were checked

- Markdown links, reference links, autolinks, bare `http(s)` URLs, and `href` / `to` / `src` attributes in the user-facing files listed below.
- Relative paths resolved from the file's directory and from the repo root. A link is broken when neither location is a file.
- Heading anchors checked with a GitHub-style slug, plus raw HTML `id`s. In-app routes checked against `path=` entries in `frontend/src/App.tsx`.
- External URLs: `curl -L` with a browser user agent, 12s connect timeout, 25s total. HEAD first; GET when HEAD returned 400, 401, 403, 405, or failed. The status below is the final response after redirects.
- Not counted as broken: `mailto:`, `localhost`, `127.0.0.1`, `example.com`, `{placeholders}`, and sample hostnames inside code fences (`your-analytics-endpoint.com`, `http://backend:8000`, `192.168.1.100`, `https://*/*`, `{{LOGO}}`). They are listed in the appendix so the check is complete.
- Rendering-harness prompts, per-section fixtures, and run artifacts were not treated as handbooks. `rendering-harness/README.md` covers that workflow.

`/brand/logo.svg` in `Navigation.tsx` is a file in `frontend/public/`, served by Vite. It is not an app route. `#credits-system` is the FAQ item id rendered by `FAQ.tsx` (`id={item.id}`), so those in-app links resolve.

## Confirmed broken links

| Target | Status | Where |
| --- | --- | --- |
| `../CONTRIBUTING.md#pull-request-guidelines` | Missing. Resolves under `.cursor/`, not the repo root. The later link `../../CONTRIBUTING.md` is valid | `.cursor/rules/workflow.mdc` |
| `docs/getting-started/IMPLEMENTATION_PLAN_2025.md` | File does not exist | `docs/development/PERFORMANCE_MONITORING.md` |
| `docs/development/BUNDLE_SIZE.md` | File does not exist. The living doc is `BUNDLE_OPTIMIZATION.md` | `docs/development/PERFORMANCE_MONITORING.md` |
| `docs/development/API_CLIENT.md` | File does not exist | `docs/development/PERFORMANCE_MONITORING.md` |
| `docs/planning/CREDITS_SYSTEM_REFERENCE.md` | `docs/planning/` does not exist | `docs/features/DATA_RETENTION_IMPLEMENTATION.md` |
| `docs/planning/CREDIT_ESTIMATION_IMPROVEMENT_PLAN.md` | Same | `docs/features/DATA_RETENTION_IMPLEMENTATION.md` |
| `docs/features/TOKEN_TRACKING_FIX.md` | File does not exist | `docs/features/PER_MODEL_CONVERSATION_HISTORY.md` (link). Also named from `docs/features/FILE_ATTACHMENT_IMPLEMENTATION.md` |
| `STORED_CONTENT_IMPLEMENTATION.md` (repo root) | File does not exist | `docs/features/FILE_ATTACHMENT_IMPLEMENTATION.md` (path in backticks) |
| `../../docs/runbooks/backup-rollback.md` from `scripts/README.md` | Leaves the repo. `../docs/runbooks/backup-rollback.md` (used earlier in the same file) is correct | `scripts/README.md` |
| `../../docs/development/SCALING_ASSUMPTIONS.md` | Same wrong `../` depth | `scripts/README.md` |
| `../../docs/architecture/DATABASE.md` | Same | `scripts/README.md` |
| `#e2e-test-files` | No matching heading. The section is "E2E Test Files (User Journey Focused)" | `docs/testing/FRONTEND_TESTING.md` table of contents |
| `https://compareintel.com/docs` | **HTTP 404.** `GET /api/models` on the same host is **200**, so the API is up. Swagger is not published at `/docs` | `docs/architecture/API.md` |
| `https://compareintel.com/models/deepseek-v4-flash` | **HTTP 404.** Catalog slug in `frontend/src/data/generated/seoCatalog.json` is `deepseek-v4-1-flash` | `docs/launch/show-hn.md` |
| `https://compareintel.com/models/gemini-3-1-pro-preview` | **HTTP 404.** Catalog uses `gemini-4-argon` | `docs/launch/show-hn.md` |
| `https://api.compareintel.com` | **DNS failure** (`Could not resolve host`). Production same-origin API is `https://compareintel.com/api` (`GET /api/models` → 200) | `docs/development/ENVIRONMENT_SETUP.md` |

`extension/.env` is linked from `docs/deployment/EXTENSION.md`. That file is gitignored; `extension/.env.example` is the file that exists in git. GitHub will not open the `.env` link.

Placeholder clone URLs (not requested over HTTP): `https://github.com/your-username/CompareIntel.git` in the previous README and `docs/development/QUICKSTART.md`, and `https://github.com/ORIGINAL_OWNER/CompareIntel.git` in `CONTRIBUTING.md`. The repository is `https://github.com/jaydeelew/CompareIntel`.

Intentional examples, not live pages: `https://compareintel.com/c/AbC12xyZ90` and `https://compareintel.com/c/__________` in `docs/launch/show-hn.md` (both HTTP 404, and the doc says to paste a real permalink). `GET https://compareintel.com/api` with no route is HTTP 404; `GET https://compareintel.com/api/models` is HTTP 200. `https://token.actions.githubusercontent.com` is the GitHub Actions OIDC issuer; a browser GET returns HTTP 404, which is normal for that host (`docs/ops/PRODUCTION_OPERATIONS_WORKFLOW.md`).

HTTP 401, expected: `https://compareintel.com/internal/metrics/host` and `https://compareintel.com/internal/ops-stats`.

HTTP 403 (25 URLs, mostly directory submit pages and Arena / LMArena leaderboards) is listed in the appendix. This client was blocked. Those URLs are not marked dead.

## Product facts used to judge the docs

Checked in code, not copied from the docs:

- Compare streams over `POST /api/compare-stream` (`backend/app/routers/api/core.py`). There is no `/api/compare` route.
- Image mode is `modelMode: 'text' | 'image'` on the main page. Unregistered users can run image models that are in the unregistered tier; other image models are blocked (`core.py`).
- Saved selections live in `localStorage` (`useSavedSelectionsComplete.ts`), with tier caps in `SAVED_MODEL_SELECTION_LIMITS`.
- Web search is `enable_web_search`. Voice input uses the Web Speech API (`useSpeechRecognition.ts`). Attachments cover images (including HEIC) plus PDF, Word, text, and code (`FileUpload.tsx`).
- Share is `POST /api/shares` and the page `/c/:shareSlug`.
- Help me choose is in the product and has `/help-me-choose-methodology`. The verdict panel and `/verdict-methodology` render when `isVerdictPanelEnabled()` is true (Vite dev, or the `verdict-e2e` mode). Production builds hide them (`frontend/src/config/featureFlags.ts`).
- Plans in `backend/app/config/constants.py` and `frontend/src/config/constants.ts`: unregistered 50 credits/day, free 100/day, then Starter $9 / 720, Starter+ $19 / 1,600, Pro $39 / 3,300, Pro+ $79 / 6,700. Models per comparison: 3, 3, 6, 6, 9, 12. History caps: unregistered **10**, free 3, starter 10, starter+ 20, pro 40, pro+ 80. Overage is $0.013 per credit. The comment in `constants.py` says extended-tier tracking was removed.
- Auth is email and password plus HTTP-only cookies. The Stripe webhook is `POST /api/billing/webhooks/stripe`.
- Local default database is SQLite (`backend/app/config/settings.py`). Startup calls `Base.metadata.create_all`. Alembic runs from `backend/entrypoint.sh` when `ENVIRONMENT` is not `development`. Dev commands: `pip install -r requirements-dev.txt`, `uvicorn app.main:app --reload --host 127.0.0.1 --port 8000`, `npm run dev` (Vite on port 5173, proxying `/api`). Node in `.nvmrc` and CI is **24**.
- UI styling is project CSS. `frontend/package.json` has React 18, Vite 6, React Router **7.18.7**. No Tailwind dependency.
- CI format check is `ruff format` (`check-ci.sh`). `.pre-commit-config.yaml` uses Ruff as well. `docs/development/TOOLING_SETUP.md` still documents Black.

## Inventory

Audience is **user** (people on the site or the store listing) or **internal** (contributors and operators). "Rewrite" in the last column is the recommendation for a later slice.

### User-facing

| Path | Purpose | Finding |
| --- | --- | --- |
| `frontend/src/data/faq.tsx` | FAQ bodies | Out of date. See below |
| `frontend/src/components/pages/FAQ.tsx` | FAQ page shell and JSON-LD | Thin JSON-LD text for rich answers |
| `frontend/src/components/pages/About.tsx` | SEO overview | Missing current features; overlaps Features and FAQ |
| `frontend/src/components/pages/Features.tsx` | Feature catalog | Several claims do not match the app |
| `frontend/src/components/pages/HowItWorks.tsx` | Step-by-step guide | Best user page; still missing features and overstates email verification |
| `frontend/src/components/pages/Pricing.tsx` | Plan cards | Prices match `TIER_PRICING`; omits unregistered and history caps |
| `frontend/src/components/pages/ImageGeneration.tsx` | Image-mode explainer | Implies every image model needs an account |
| `frontend/src/components/pages/PrivacyPolicy.tsx` | Privacy policy, including the extension | "Last Updated" is today's date on every view |
| `frontend/src/components/TermsOfService.tsx` | Terms | Dynamic date; commercial-use clause conflicts with the FAQ |
| `frontend/src/components/pages/HelpMeChooseMethodology.tsx` | Public ranking methodology | Current. "Hover" is incomplete on touch screens. Leaderboard URLs returned 403 here |
| `frontend/src/components/pages/VerdictMethodology.tsx` | Verdict explainer | Accurate when the dev flag is on; hidden in production |
| `frontend/src/components/pages/SharedComparison.tsx` | Public share page | Matches the share API. Contradicts the FAQ |
| `frontend/src/components/pages/ModelsIndex.tsx` | Model directory | Current |
| `frontend/src/components/pages/ModelPage.tsx` | Per-model SEO page | Current |
| `frontend/src/components/pages/NotFound.tsx` | 404 | Omits pricing, methodology, privacy, and terms |
| `frontend/src/data/tutorialSteps.ts` | Tour copy | Covers compare, follow-up, history, save. Omits search, files, image mode, share, Help me choose, voice |
| `frontend/src/components/tutorial/TutorialWelcomeModal.tsx` | Guest welcome | Same gap. Shown to signed-out visitors |
| `frontend/src/components/tutorial/README.md` | Tutorial maintainer notes | Says desktop only. `MobileTutorialOverlay.tsx` exists |
| `frontend/src/components/Footer.tsx` | Site footer | No link to `/pricing`. License line correctly says AGPL |
| `frontend/src/components/layout/Navigation.tsx` | Top bar | No doc problem. Logo src is a public file |
| `frontend/src/config/pageMetadata.ts` | Titles and descriptions | Home title mentions image models. Verdict metadata is filtered when the flag is off |
| `frontend/src/components/comparison/TierLimitsInfoModal.tsx` | Models-per-comparison help | Matches `MODEL_LIMITS` |
| `frontend/src/components/comparison/BestAtTopInfoModal.tsx` | Ranking help | Current |
| `frontend/src/components/comparison/HelpMeChooseScopeInfoModal.tsx` | Why the list is a subset | Current |
| `frontend/src/components/comparison/ThinkingModelInfoModal.tsx` | Thinking-model badge | Current |
| `frontend/src/components/comparison/ModelDetailsInfoModal.tsx` | Model info sheet | Current |
| `frontend/src/components/comparison/CreditsInfoModal.tsx` | Credit help | Current. Link `/faq#credits-system` works |
| `frontend/src/components/credits/creditsTooltipCopy.ts` | Account-menu credit text | Says "account dashboard"; the UI is the account menu |
| `frontend/src/components/layout/PricingTeaser.tsx` | Home pricing line | Matches daily free credits and the lowest paid price |
| `extension/store/listing.md` | Chrome Web Store draft | Matches the privacy section. Still marked draft |
| `extension/store/promo-marquee.html` | Promo template | `{{LOGO}}` is a generator placeholder |
| `extension/store/promo-small.html` | Promo template | Same |
| `extension/store/sample-page.html` | Screenshot sample page | No product-claim problem |
| `frontend/public/brand/README.md` | Icon inventory | Omits `screenshot-desktop-dark.png`, `screenshot-mobile-dark.png`, and `screenshot-desktop-carousel.png`, which are in the same folder |

### Root, agents, and GitHub

| Path | Audience | Purpose | Finding |
| --- | --- | --- | --- |
| `README.md` | User and internal | GitHub cover page | Replaced in this PR. Previous problems are below |
| `CONTRIBUTING.md` | Internal | Contributor guide | Branch names disagree with the agent rule; setup is duplicated |
| `AGENTS.md` | Internal | Agent context | Wrong stack and paths |
| `SECURITY_FIXES.md` | Internal | Audit policy and ZAP notes | Quarterly review date still says Q2 2026 |
| `.cursor/rules/workflow.mdc` | Internal | Agent workflow | Broken relative link to CONTRIBUTING; branch rule disagrees with CONTRIBUTING |
| `.cursor/rules/help-me-choose-recommendations.mdc` | Internal | How to edit recommendation data | Current editing rule. No broken links |
| `.github/ISSUE_TEMPLATE/` | Internal | Issue template | **Missing** |
| `.github/PULL_REQUEST_TEMPLATE.md` | Internal | PR template | **Missing** |
| `frontend/README.md`, `backend/README.md`, `extension/README.md` | Internal | Package readmes | **Missing** |

### docs/

| Path | Audience | Purpose | Finding |
| --- | --- | --- | --- |
| `docs/ARCHITECTURE.md` | Internal | System map | Stale tree, history cap, cookie attribute |
| `docs/architecture/API.md` | Internal | Endpoint catalog | Credit era not reflected; production `/docs` 404 |
| `docs/architecture/AUTH.md` | Internal | Auth summary | Anonymous limit is wrong. Cookie section matches `cookies.py` |
| `docs/architecture/DATABASE.md` | Internal | Schema notes | Leans on `create_all` where Alembic is the production path |
| `docs/SEO_SETUP.md` | Internal | SEO checklist | Sitemap "edit `public/sitemap.xml` by hand" vs build-time generation |
| `docs/user-interface/UI.md` | Internal | Component index | Parents point at `App.tsx`; Help me choose, tutorial, and share are absent |
| `docs/development/ADDING_NEW_MODELS.md` | Internal | Catalog and harness | No concrete break found |
| `docs/development/BACKEND_OPTIMIZATION.md` | Internal | Performance notes | Cites `routers/api.py`; pool defaults disagree with settings |
| `docs/development/BUNDLE_OPTIMIZATION.md` | Internal | Bundle budget | Says html2canvas is unused. `frontend/src/utils/export.ts` still imports it, and it is still in `frontend/package.json` |
| `docs/development/ENVIRONMENT_SETUP.md` | Internal | Env vars | `api.compareintel.com` does not resolve. Overlaps the old README |
| `docs/development/GITHUB_SECRETS_SETUP.md` | Internal | CI secrets | Current. "Visual regression" in the overview is broader than the secrets listed |
| `docs/development/ONBOARDING.md` | Internal | First-day map | Mostly current |
| `docs/development/PERFORMANCE_MONITORING.md` | Internal | Web Vitals | Three broken doc links |
| `docs/development/QUICKSTART.md` | Internal | Clone to first compare | Placeholder clone URL. Commands themselves match `package.json` and uvicorn |
| `docs/development/SCALING_ASSUMPTIONS.md` | Internal | Capacity notes | Unregistered history listed as 2 |
| `docs/development/TOOLING_SETUP.md` | Internal | Linters and hooks | Documents Black. CI and `.pre-commit-config.yaml` use Ruff |
| `docs/development/WORKFLOW.md` | Internal | Dev and deploy flow | Branch names `feature/` conflict with `cursor/<topic>-<suffix>` |
| `docs/deployment/CLOUDFLARE_PAGES_PREVIEWS.md` | Internal | Preview hosting | Current |
| `docs/deployment/EXTENSION.md` | Internal | Extension dev and store | Links gitignored `.env`. Node "20+" vs `.nvmrc` 24 |
| `docs/deployment/PWA_SETUP.md` | Internal | PWA setup | Cache section mentions an `api-cache` that the Vite PWA config does not define |
| `docs/deployment/REDIS_DEPLOYMENT.md` | Internal | Redis on the host | Hard-coded `/home/ubuntu/compareintel` |
| `docs/deployment/chrome-web-store-disclosure.md` | Internal | Store privacy answers | Aligned with the extension. Cleanup cron still marked TODO |
| `docs/features/ADDING_SEARCH_PROVIDER.md` | Internal | Search providers | Steps point at `routers/admin.py`; code is `routers/admin/search_providers.py` |
| `docs/features/CONTEXT_MANAGEMENT_IMPLEMENTATION.md` | Internal | Context limits | Describes message-count extended mode that the code dropped |
| `docs/features/CREDIT_SYSTEM.md` | Internal | Credits | Matches `constants.py`. Keep as the credit source of truth |
| `docs/features/DATA_RETENTION_IMPLEMENTATION.md` | Internal | Usage-log retention | Broken planning links; admin path is `routers/admin/settings.py` |
| `docs/features/FILE_ATTACHMENT_IMPLEMENTATION.md` | Internal | Attachments | Paths still say `App.tsx`; two missing companion docs |
| `docs/features/HELP_ME_CHOOSE.md` | Internal | Ranking pipeline | Current. Arena URLs returned 403 to this client |
| `docs/features/IMAGE_GENERATION.md` | Internal | Image compare | Credits match code. Admin scoring text still leads with kearai.com; Help me choose treats LMArena as primary |
| `docs/features/IMAGE_OPTIMIZATION.md` | Internal | Image pipeline | `/image.jpg` samples are examples. Bandwidth percentages are not tied to a measurement in the repo |
| `docs/features/MODEL_SPECIFIC_RENDERING.md` | Internal | Renderer + harness | Mixes a "9–12 week" plan with the shipped harness. Duplicates `rendering-harness/README.md` |
| `docs/features/PER_MODEL_CONVERSATION_HISTORY.md` | Internal | Per-model history | Behavior matches `comparison_stream.py`; the doc still names `api.py`. Broken token-tracking link |
| `docs/features/RATE_LIMITING.md` | Internal | Rate limits | Matches current credit and spend-cap code |
| `docs/features/STREAMING.md` | Internal | SSE | Nginx sample is `location /compare-stream`. Production nginx matches `location ~ ^/api(/v1)?/`. References `/api/compare`, which is gone |
| `docs/features/SUPPORT_EMAIL.md` | Internal | Where the support address appears | Templates live in `backend/app/templates/`, loaded by `email_service.py` |
| `docs/features/VERDICT_CLASSIFIER.md` | Internal | Verdict flag | Matches the feature flag and migration |
| `docs/internal/PRICING_SHEET.md` | Internal | COGS and prices | Numbers match code. One post-launch bullet still says metered overage is not shipped, while an earlier section says it is active |
| `docs/launch/README.md` | Internal | Launch-draft index | Current. Correctly says agents must not post |
| `docs/launch/directories.md` | Internal | Directory checklist | Example model URLs that were checked (`claude-opus-5`, `gpt-5-5`, `/models`) returned 200 |
| `docs/launch/show-hn.md` | Internal | Show HN draft | Two model URLs 404. Share URLs are marked as examples |
| `docs/legal/BILLING_REFUNDS_DRAFT.md` | Internal | Counsel checklist | Correctly not user-facing |
| `docs/ops/ADMIN_BILLING.md` | Internal | Admin tier edits | Current |
| `docs/ops/OPENROUTER_SPEND_CAP.md` | Internal | Spend cap | Current |
| `docs/ops/PRODUCTION_OPERATIONS_WORKFLOW.md` | Internal | `ops.yml` | OIDC issuer GET is 404, which is expected |
| `docs/ops/STRIPE_WEBHOOK_RUNBOOK.md` | Internal | Stripe webhooks | Current, including `/api/billing/webhooks/stripe` |
| `docs/runbooks/backup-rollback.md` | Internal | Backup and rollback | Overlaps `scripts/README.md`. Backblaze endpoint returned 403 |
| `docs/testing/BACKEND_TESTING.md` | Internal | Pytest guide | Coverage gate text matches CI |
| `docs/testing/FRONTEND_TESTING.md` | Internal | Vitest and Playwright | Broken TOC anchor; duplicates `frontend/e2e/*.md`; sample test path is `src/components/comparison/__tests__/`, not `src/__tests__/components/comparison/` |
| `docs/testing/COVERAGE_IMPROVEMENTS.md` | Internal | Historical coverage notes | Mentions extended-tier tests that are not in the file it names |
| `docs/accessibility/PWA_ACCESSIBILITY_EVALUATION.md` | Internal | Jan 2026 audit | Lists focus bugs that `InstallPrompt.tsx` and `banners.css` have since addressed |
| `docs/accessibility/PWA_ACCESSIBILITY_IMPROVEMENTS.md` | Internal | Fixes from that audit | Matches the current install prompt |

### Package and harness notes

| Path | Audience | Purpose | Finding |
| --- | --- | --- | --- |
| `backend/migrations/README.md` | Internal | Alembic | Commands match `entrypoint.sh`. Early revision names in the examples are a partial history |
| `backend/scripts/README.md` | Internal | Response-collection scripts | Describes a phase the harness replaced |
| `backend/scripts/README_MODEL_CHECK.md` | Internal | Availability email | Current |
| `backend/scripts/README_TRIAL_EMAILS.md` | Internal | Trial-expired cron | Says paid tiers are upcoming. `backend/app/templates/trial_expired.html` sells current plans and Stripe |
| `backend/scripts/PRODUCTION_NOTES.md` | Internal | Why a prod check script exists | One-off note |
| `backend/tests/README.md` | Internal | Pointer | Points at `docs/testing/BACKEND_TESTING.md` |
| `frontend/e2e/README.md` | Internal | E2E index | Spec list stops before later `tutorial-*.spec.ts` files |
| `frontend/e2e/FIXTURES.md` | Internal | Fixture cheat sheet | Current; duplicates the big testing guide |
| `frontend/e2e/SETUP.md` | Internal | Playwright setup | Current |
| `frontend/e2e/SELECTOR_GUIDE.md` | Internal | `data-testid` notes | Duplicates `FRONTEND_TESTING.md` |
| `frontend/e2e/E2E_TEST_OPTIMIZATION.md` | Internal | Playwright speed notes | One-time changelog |
| `frontend/e2e/TEST_RESTRUCTURE_SUMMARY.md` | Internal | Old spec layout | Historical |
| `frontend/src/__tests__/README.md` | Internal | Vitest pointer | Duplicates `FRONTEND_TESTING.md` |
| `frontend/src/styles/README.md` | Internal | CSS map | Line counts in the file may have drifted |
| `frontend/scripts/HERO_HEIGHTS.md` | Internal | Hero padding note | One commit note |
| `scripts/README.md` | Internal | Backup scripts | Three broken `../../docs/` links. Overlaps the runbook |
| `rendering-harness/README.md` | Internal | Harness CLI | Current (eight prompts) |
| `rendering-harness/SUMMARY.md` | Internal | PR #178 summary | Says five prompts and a different default max-tokens than the README |
| `rendering-harness/BUDGET_GUARD_AUDIT.md` | Internal | Spend guard | Current |
| `rendering-harness/full-section-audit/README.md` | Internal | How that audit runs | Current |
| `rendering-harness/full-section-audit/report.md` | Internal | Pass/fail snapshot | Generated point-in-time output |
| `rendering-harness/full-section-audit/verdicts.md` | Internal | Verdict notes for that audit | Same |

### Not handbooks

| Path | What it is |
| --- | --- |
| `backend/data/analysis/analysis_20251112_183053.md` | Generated output of the analysis script |
| `backend/data/analysis_test/analysis_20251118_152506.md` | Smaller generated run |
| `rendering-harness/prompts/`, `full-section-audit/sections/`, `fixtures/`, `evidence/`, `runs/` | Harness inputs and evidence. Not listed file by file |

## Problems by file

### `frontend/src/data/faq.tsx` (user)

This is the copy people trust, and several answers contradict the app.

- **Share.** The `share-comparisons` answer says CompareIntel "doesn't currently have a direct share link feature." The app copies a public link (`ResultsSectionHeader.tsx`) and serves it at `/c/:shareSlug`.
- **History.** `subscription-tiers` and `conversation-history-limits` say anonymous users get **2** saved conversations. `HISTORY_ENTRY_LIMITS["unregistered"]` is **10**. Free is 3, which the FAQ has right.
- **Extended mode.** `extended-mode` still describes Standard (5,000 characters / 4,000 output tokens) and Extended (15,000 / 8,192). `constants.py` says extended-tier tracking was removed. The composer cap in the client is far above 5,000 characters (`MAX_INPUT_DATA_CHARS` is 280,000). `response-cut-off` still frames output as those two modes; the product uses per-model max output tokens.
- **Credits vs tokens.** `what-are-tokens` still says output tokens are weighted more heavily. `credits-system` in the same file correctly describes cost-based credits (`CREDITS_PER_DOLLAR`).
- **Wording.** `credit-reset` sends people to an "account dashboard." The control is the account menu. Saved-selection copy says "Save Selection"; the button's accessible name is "Save current model selection."
- **Missing.** No answers for Help me choose, voice input, the tutorial, or the extension (the privacy policy covers the extension). Email verification is required before a signed-in user can compare (`comparisonValidation.ts`); the FAQ only hints at that.
- **Duplication.** Model limits are explained again in `how-many-models`, `models-per-comparison`, and `subscription-tiers`, and again on Features, How it works, and Pricing.

### `frontend/src/components/pages/Features.tsx` (user)

- Saved selections: "tied to their account" reads as cloud sync. Storage is `localStorage` keyed by user id, so it stays on the device.
- "Priority access to new releases" has no matching product rule.
- PWA bullets promise "Offline capability for viewing cached content" and "Push notifications for important updates." The FAQ's offline answer says comparisons need a network. The web manifest has no push setup.
- The page does not mention share, voice, the tutorial, the extension, or Help me choose. Those belong in one canonical page, with a link from here.

### `frontend/src/components/pages/HowItWorks.tsx` (user)

The most accurate long-form user page (attachments, web search, breakout, export, thinking models, anchor `#model-selection-indicators`). Gaps: Help me choose, image mode, share, voice, the tutorial, and the extension. Step 1 says verifying email unlocks "additional features." Signed-in users who have not verified cannot run comparisons.

### `frontend/src/components/pages/About.tsx` (user)

Key features overlap Features, How it works, and the FAQ (streaming, LaTeX, web search, tiers) and skip Help me choose, image mode, share, voice, saved selections, the tutorial, the extension, and `/models`. "Enterprise-grade protection" is vaguer than the privacy policy.

### `frontend/src/components/pages/Pricing.tsx` (user)

Dollar amounts, monthly credits, and model counts match `constants.py`. The page does not mention the unregistered tier (50 credits/day, 3 models, local history) or per-tier history and saved-selection caps. "Basic comparison features" versus "all comparison features" does not say that the practical difference is premium models and higher limits. The footer never links here, so the page is easy to miss. `PricingTeaser.tsx` does link to it.

### `frontend/src/components/pages/ImageGeneration.tsx` (user)

Credit table matches `IMAGE_CREDITS_PER_GENERATION` (5) and the free-tier model cap. The page says to sign up for image generation. Unregistered users can run image models that are on the unregistered tier; other image models open a sign-up prompt.

### `frontend/src/components/pages/PrivacyPolicy.tsx` and `TermsOfService.tsx` (user)

Both set "Last Updated" from `new Date()` at render time, so the date changes every day and does not record a real revision. The extension section of the privacy policy matches `extension/store/listing.md` (page text is read on submit, requests go through the same API, fingerprints for anonymous limits). `/privacy` is a working alias (HTTP 200).

Terms section 2 forbids commercial use and public display. The FAQ answer about using CompareIntel for work invites business use. The terms repeat `compareIntel.com` with that casing. The contact section does not list `support@compareintel.com`, which the privacy policy and FAQ do. This needs Jack's decision; it is a legal conflict, not a code bug.

### `frontend/src/components/pages/VerdictMethodology.tsx` (user)

Copy matches the verdict panel. The route is registered only when `isVerdictPanelEnabled()` is true, so production visitors do not get the page. Any public sitemap or nav entry for it would advertise a feature the production build hides.

### `frontend/src/components/tutorial/README.md` (internal, describes user UI)

"Desktop only (hidden at ≤768px)" is stale. `MobileTutorialController.tsx` and `MobileTutorialOverlay.tsx` implement a phone tour.

### Previous `README.md` (replaced in this pull request)

The cover page was 585 lines and tried to be the architecture guide, the API reference, the pricing sheet, and the deploy guide at once.

- Tagline and OpenRouter overview were fine. The features list said pricing was "TBD" and the tier table below it listed $9–$79.
- Anonymous conversation history was **2**. Code says **10**.
- No image models, Help me choose, tutorial, share links, voice input, or browser extension.
- Admin API: `PUT /api/admin/settings` and `POST .../mock-mode`. The code has `GET /api/admin/settings` and `POST /api/admin/users/{id}/toggle-mock-mode`.
- Linter snippet used `black --check`. `check-ci.sh` uses `ruff format --check`.
- Clone URL was `github.com/your-username/CompareIntel.git`. Docker instructions used the macOS `open` command.
- Prism.js was listed as an npm dependency. Highlighting is loaded dynamically; `BUNDLE_OPTIMIZATION.md` says the prismjs package was removed.
- Deep sections repeated `docs/ARCHITECTURE.md`, `docs/architecture/API.md`, `CONTRIBUTING.md`, and `docs/development/QUICKSTART.md`.

The new README is a short pitch, the live site, a feature list checked against the code, the existing desktop screenshot at `frontend/public/brand/screenshot-desktop.png`, the stack, a local quick start (`requirements-dev.txt`, uvicorn on `127.0.0.1:8000`, `npm run dev` on port 5173, Alembic for Postgres), links outward, and AGPL-3.0-or-later. Links in the new page were checked: compareintel.com pages used there returned HTTP 200, and the relative doc paths exist.

### `AGENTS.md` (internal)

- "Tailwind CSS" and "React Router v6." The app uses project CSS and React Router 7.18.7.
- `backend/app/api/` and `backend/app/core/security.py` do not exist. Routes are `backend/app/routers/`. Auth helpers are `backend/app/auth.py` and `backend/app/utils/cookies.py`.
- E2E path `frontend/tests/e2e/` does not exist. Tests are in `frontend/e2e/`.
- Stripe CLI example forwards to `/api/webhook/stripe`. The route is `/api/billing/webhooks/stripe`.
- "pip-audit … (currently red)" is an unverified status line.

### `CONTRIBUTING.md`, `docs/development/WORKFLOW.md`, `.cursor/rules/workflow.mdc` (internal)

CONTRIBUTING and WORKFLOW tell people to use `feature/` and `fix/` branches. The agent rule requires `cursor/<topic>-<suffix>`. CONTRIBUTING also says the Prettier config is `frontend/.prettierrc` if present; the file is `frontend/.prettierrc.json`. Setup commands are repeated in the old README, QUICKSTART, and ENVIRONMENT_SETUP. The workflow rule's first CONTRIBUTING link is one directory short.

### `docs/ARCHITECTURE.md` (internal)

- Tree still shows a flat `routers/api.py`. The package is `backend/app/routers/api/` (`core.py`, `conversations.py`, and the rest). The key-files table repeats `backend/app/routers/api.py`.
- Anonymous history "2 conversations" and localStorage key `compareintel_conversations`. The key in `useConversationHistory.ts` is `compareintel_conversation_history`, and the cap is 10.
- "SameSite=Strict." `backend/app/utils/cookies.py` defaults to `lax`, and `docs/architecture/AUTH.md` already says lax.
- Overview table skips image generation, share, Help me choose, and the extension.

### `docs/architecture/API.md` (internal)

Last updated January 2025. It tells clients to send `Authorization: Bearer` as the primary flow; the app uses HTTP-only cookies first (AUTH.md is the better description). The rate-limit section still shows small daily response caps. `constants.py` says usage is constrained by credits, not a separate daily response cap. One SSE example constructs `EventSource` with a POST body; `EventSource` is GET-only. Production Swagger URL `https://compareintel.com/docs` returns HTTP 404. `GET https://compareintel.com/api` with no path is also 404; document a real route such as `/api/models` (HTTP 200).

### `docs/architecture/AUTH.md` (internal)

"Daily limit: 10 model responses" for anonymous users. The limit is **50 credits/day**, max 3 models per comparison. The cookie section matches the code.

### `docs/development/TOOLING_SETUP.md` (internal)

The Black section (`black .`, `black --check .`) is not what CI runs. Husky is documented and is real (`.husky/pre-commit`). The pre-commit framework section is also real (`.pre-commit-config.yaml` runs Ruff, not Black).

### `docs/development/PERFORMANCE_MONITORING.md` (internal)

Related-docs links to `IMPLEMENTATION_PLAN_2025.md`, `BUNDLE_SIZE.md`, and `API_CLIENT.md` do not resolve. `https://your-analytics-endpoint.com/api/performance` is a sample value; DNS does not resolve it, which is expected for that hostname.

### `docs/features/CONTEXT_MANAGEMENT_IMPLEMENTATION.md` (internal)

The doc's warning ladder is message counts (6, 10, 14, 20, 24) and an `is_extended_interaction` flag. The UI warns from input-capacity percent (`ContextWarning.tsx`). There are no remaining references to `is_extended_interaction` or `conversation_message_count` outside this file. Its pricing section still says cost structure is TBD, which fights `CREDIT_SYSTEM.md`.

### `docs/features/FILE_ATTACHMENT_IMPLEMENTATION.md` (internal)

`expandFiles` / conversation loading is described on `App.tsx`. The wiring lives on `MainPage.tsx` and `useFileHandling`. Companion docs `STORED_CONTENT_IMPLEMENTATION.md` and `docs/features/TOKEN_TRACKING_FIX.md` are not in the repo.

### `docs/features/STREAMING.md` (internal)

Endpoint `POST /api/compare-stream` is correct. The nginx block uses `location /compare-stream` and `proxy_pass http://backend:8000` (that hostname only exists on the Docker network). `nginx/nginx.ssl.conf` and `nginx/nginx.prod.conf` proxy `location ~ ^/api(/v1)?/` with the SSE settings. The sentence "same payload as `/api/compare`" points at a route that is not registered.

### `docs/features/DATA_RETENTION_IMPLEMENTATION.md` (internal)

Both `docs/planning/` links 404 in the repo. Cleanup is `POST /api/admin/maintenance/cleanup-usage-logs` in `backend/app/routers/admin/settings.py`, not `routers/admin.py`.

### `docs/internal/PRICING_SHEET.md` (internal)

Tier dollars, credit pools, and `$0.013` match `constants.py`. Keep this file as the economics source and `CREDIT_SYSTEM.md` as the product source. The post-launch checklist still tells the reader to enable metered overage later, after the sheet has already said Stripe metered billing is active.

### `backend/scripts/README_TRIAL_EMAILS.md` (internal)

The doc, and the comment at the top of `send_trial_expired_emails.py`, tell people the email asks users to express interest in upcoming paid tiers. `backend/app/templates/trial_expired.html` points at the live plans and Stripe upgrade.

### `docs/launch/show-hn.md` (internal)

These returned HTTP 200: `/`, `/models`, `/models/claude-opus-5`, `/models/gpt-5-5`, `/models/claude-sonnet-4-6`, `/models/kimi-k3`, `/models/grok-4-5`, `/models/gpt-5-4`. These returned HTTP 404: `/models/deepseek-v4-flash`, `/models/gemini-3-1-pro-preview`.

### `docs/accessibility/PWA_ACCESSIBILITY_EVALUATION.md` (internal)

Written as an open audit (missing button focus, no focus trap, no focus return). `PWA_ACCESSIBILITY_IMPROVEMENTS.md` and the current `InstallPrompt.tsx` describe those as fixed. The evaluation should be archived or labeled historical so it is not read as the current gap list.

### Duplication to stop repeating

| Topic | Copies | Keep |
| --- | --- | --- |
| What the product does | About, Features, How it works, FAQ, old README | How it works for the walkthrough, FAQ for questions, short feature list everywhere else |
| Plan numbers | FAQ, Pricing, Features, old README, ARCHITECTURE, CREDIT_SYSTEM, PRICING_SHEET, show-hn, directories | `constants.py` in code. User page: Pricing. Internal product: `CREDIT_SYSTEM.md`. Internal economics: `PRICING_SHEET.md` |
| Local setup | Old README, QUICKSTART, CONTRIBUTING, ENVIRONMENT_SETUP, ONBOARDING | QUICKSTART plus ENVIRONMENT_SETUP. README now links to them |
| API routes | Old README, `docs/architecture/API.md` | `docs/architecture/API.md` after it is corrected |
| Frontend tests | `docs/testing/FRONTEND_TESTING.md` and six files under `frontend/e2e/` plus `frontend/src/__tests__/README.md` | One guide, short pointers beside the tests |
| Backups | `docs/runbooks/backup-rollback.md` and `scripts/README.md` | The runbook. Scripts README should be the command list and correct links |
| Harness | `rendering-harness/README.md`, `SUMMARY.md`, `MODEL_SPECIFIC_RENDERING.md`, `backend/scripts/README.md` | `rendering-harness/README.md` |
| PWA accessibility | Evaluation + improvements | The improvements doc, with the evaluation marked as the before picture |
| Auth cookies | AUTH.md, API.md, ARCHITECTURE.md | AUTH.md |

## Proposed next slices

Do these one slice per pull request. Each slice should fix links in the files it touches and delete a repeated paragraph by linking to the source of truth named above.

### Slice 2 — User-facing copy

Rewrite the FAQ answers that are wrong (share, anonymous history 10, drop extended mode, align the token answer with cost-based credits, say that unverified accounts cannot compare). Then make Features, About, and How it works link to the FAQ or How it works instead of restating limits. Correct Features (device-local saved selections, no push notifications). Adjust the image-generation page so signed-out access matches the unregistered tier. Put a fixed "Last Updated" date on privacy and terms. Ask Jack which terms clause wins against the work FAQ. Add `/pricing` to the footer. Update `frontend/src/components/tutorial/README.md` for the mobile tour. Leave the tour script short unless a step is wrong.

### Slice 3 — Contributor front door

Fix `AGENTS.md` (Router 7, CSS, `backend/app/routers/`, `frontend/e2e/`, Stripe webhook path). Point QUICKSTART's clone URL at `jaydeelew/CompareIntel`. Replace the Black section in `TOOLING_SETUP.md` with Ruff, matching `check-ci.sh`. Fix the `workflow.mdc` link. Decide one branch-name rule and make CONTRIBUTING and WORKFLOW follow it. Add short `backend/README.md`, `frontend/README.md`, and `extension/README.md` that only link out. Add GitHub issue and pull request templates. Add a `docs/README.md` index so the next edit has one map.

### Slice 4 — Architecture and API

Update `docs/ARCHITECTURE.md` (package layout, history cap 10, SameSite lax, links to image, share, Help me choose, extension). Rewrite the rate-limit and auth chapters of `docs/architecture/API.md`, remove the production `/docs` URL until Swagger is actually served, and drop the `EventSource` POST sample. Fix the anonymous line in `AUTH.md`. Rebuild `docs/user-interface/UI.md` from `MainPage` / `ComparisonPageContent` and add the missing components. State in `DATABASE.md` that production schema changes go through Alembic and that local SQLite also calls `create_all`. Fix the unregistered history row in `SCALING_ASSUMPTIONS.md`.

### Slice 5 — Feature memos

Archive or rewrite `CONTEXT_MANAGEMENT_IMPLEMENTATION.md` around `ContextWarning` and the token cap. Fix paths and delete dead companion links in `FILE_ATTACHMENT_IMPLEMENTATION.md` and `PER_MODEL_CONVERSATION_HISTORY.md`. Point `DATA_RETENTION_IMPLEMENTATION.md` and `ADDING_SEARCH_PROVIDER.md` at the current admin modules. Replace the nginx sample in `STREAMING.md`. Trim the "future phases" out of `MODEL_SPECIFIC_RENDERING.md` and point at `rendering-harness/README.md`. Update `README_TRIAL_EMAILS.md` (and the script comment) to match `trial_expired.html`. Resolve the metered-overage contradiction in `PRICING_SHEET.md`. Align `IMAGE_GENERATION.md` with the LMArena-first scoring notes in `HELP_ME_CHOOSE.md`.

### Slice 6 — Testing, ops, and archives

Make `docs/testing/FRONTEND_TESTING.md` the testing guide (fix the TOC anchor and the sample test path) and turn `frontend/e2e/*.md` plus `frontend/src/__tests__/README.md` into short pointers. Move historical notes to `docs/archive/` or delete them after the useful bit is one paragraph: `COVERAGE_IMPROVEMENTS.md`, `E2E_TEST_OPTIMIZATION.md`, `TEST_RESTRUCTURE_SUMMARY.md`, `PWA_ACCESSIBILITY_EVALUATION.md` (keep the improvements doc), `rendering-harness/SUMMARY.md`, `frontend/scripts/HERO_HEIGHTS.md`, `rendering-harness/full-section-audit/report.md`, `backend/scripts/PRODUCTION_NOTES.md`. Fix the three `../../docs/` links in `scripts/README.md`. Remove the three dead links from `PERFORMANCE_MONITORING.md`. Mark `backend/scripts/README.md` as the legacy collector and link the harness. Stop treating `backend/data/analysis/*.md` as docs.

### Slice 7 — Launch copy and env examples

In `docs/launch/show-hn.md`, replace the two 404 model URLs with slugs that return 200 (`deepseek-v4-1-flash`, `gemini-4-argon`, or whichever catalog rows Jack wants). In `ENVIRONMENT_SETUP.md`, describe `https://api.compareintel.com` as unused: that host does not resolve, and production uses `https://compareintel.com/api`. Re-check the HTTP 403 directory URLs in a browser before anyone submits those forms. Leave `docs/legal/` and `docs/launch/` marked internal.

## Appendix A — every external URL

Checked 10 December 2026 with curl. Status is the final code after redirects. "HEAD 403" or "HEAD 405" means the first method failed and GET succeeded or was the one recorded. Source files are where the URL was found; the scan included the README this PR replaces, so a few rows still name `README.md` for links that the new cover page does not repeat (FastAPI, Vite, and KaTeX docs, all HTTP 200).

| Status | Method | URL | Seen in |
| --- | --- | --- | --- |
| 200 | HEAD | https://api.github.com/meta | docs/ops/PRODUCTION_OPERATIONS_WORKFLOW.md |
| 200 | HEAD | https://betalist.com/submit | docs/launch/directories.md |
| 200 | HEAD | https://caniuse.com/avif | docs/features/IMAGE_OPTIMIZATION.md |
| 200 | HEAD | https://caniuse.com/loading-lazy-attr | docs/features/IMAGE_OPTIMIZATION.md |
| 200 | HEAD | https://caniuse.com/webp | docs/features/IMAGE_OPTIMIZATION.md |
| 200 (HEAD 403) | GET | https://cards-dev.twitter.com/validator | docs/SEO_SETUP.md |
| 200 | HEAD | https://chrome.google.com/webstore/devconsole | docs/deployment/EXTENSION.md |
| 200 | HEAD | https://compareintel.com | docs/SEO_SETUP.md, docs/accessibility/PWA_ACCESSIBILITY_EVALUATION.md, docs/deployment/chrome-web-store-disclosure.md |
| 200 | HEAD | https://compareintel.com/ | docs/SEO_SETUP.md, docs/launch/directories.md, docs/launch/show-hn.md |
| 200 | HEAD | https://compareintel.com/features | docs/SEO_SETUP.md |
| 200 | HEAD | https://compareintel.com/image-generation | docs/SEO_SETUP.md |
| 200 | HEAD | https://compareintel.com/models | docs/launch/directories.md, docs/launch/show-hn.md |
| 200 | HEAD | https://compareintel.com/models/claude-opus-5 | docs/launch/directories.md, docs/launch/show-hn.md |
| 200 | HEAD | https://compareintel.com/models/claude-sonnet-4-6 | docs/launch/show-hn.md |
| 200 | HEAD | https://compareintel.com/models/gpt-5-4 | docs/launch/show-hn.md |
| 200 | HEAD | https://compareintel.com/models/gpt-5-5 | docs/launch/directories.md, docs/launch/show-hn.md |
| 200 | HEAD | https://compareintel.com/models/grok-4-5 | docs/launch/show-hn.md |
| 200 | HEAD | https://compareintel.com/models/kimi-k3 | docs/launch/show-hn.md |
| 200 | HEAD | https://compareintel.com/privacy | docs/deployment/EXTENSION.md, docs/deployment/chrome-web-store-disclosure.md, extension/store/listing.md |
| 200 | HEAD | https://compareintel.com/robots.txt | docs/SEO_SETUP.md |
| 200 | HEAD | https://compareintel.com/sitemap.xml | docs/SEO_SETUP.md |
| 200 | HEAD | https://developer.mozilla.org/en-US/docs/Learn/HTML/Multimedia_and_embedding/Responsive_images | docs/features/IMAGE_OPTIMIZATION.md |
| 200 | HEAD | https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable | docs/accessibility/PWA_ACCESSIBILITY_EVALUATION.md |
| 200 | HEAD | https://developers.cloudflare.com/pages/platform/limits/ | docs/deployment/CLOUDFLARE_PAGES_PREVIEWS.md |
| 200 | HEAD | https://developers.facebook.com/tools/debug/ | docs/SEO_SETUP.md |
| 200 | HEAD | https://developers.google.com/search | docs/SEO_SETUP.md |
| 200 | HEAD | https://docs.github.com/en/actions/security-guides/encrypted-secrets | docs/development/GITHUB_SECRETS_SETUP.md |
| 200 | HEAD | https://docs.github.com/en/actions/security-guides/security-hardening-for-github-actions | docs/development/GITHUB_SECRETS_SETUP.md |
| 200 | HEAD | https://docs.pytest.org/ | docs/testing/BACKEND_TESTING.md |
| 200 | HEAD | https://docs.python.org/3/library/secrets.html | docs/development/ENVIRONMENT_SETUP.md |
| 200 | HEAD | https://docs.stripe.com/billing/subscriptions/usage-based | docs/ops/STRIPE_WEBHOOK_RUNBOOK.md |
| 200 | HEAD | https://docs.stripe.com/testing | docs/ops/STRIPE_WEBHOOK_RUNBOOK.md |
| 200 | HEAD | https://fastapi.tiangolo.com/ | README.md (previous cover page) |
| 200 | HEAD | https://fastapi.tiangolo.com/advanced/settings/ | docs/development/ENVIRONMENT_SETUP.md |
| 200 | HEAD | https://fastapi.tiangolo.com/tutorial/testing/ | docs/testing/BACKEND_TESTING.md |
| 200 | HEAD | https://github.com/JonasKruckenberg/imagetools | docs/features/IMAGE_OPTIMIZATION.md |
| 200 | HEAD | https://github.com/jaydeelew/CompareIntel | frontend/src/components/Footer.tsx |
| 200 | HEAD | https://github.com/jaydeelew/CompareIntel.git | docs/runbooks/backup-rollback.md |
| 200 | HEAD | https://github.com/jaydeelew/CompareIntel/issues/31 | scripts/README.md |
| 200 | HEAD | https://github.com/jaydeelew/CompareIntel/issues/35 | docs/deployment/CLOUDFLARE_PAGES_PREVIEWS.md |
| 200 | HEAD | https://github.com/jaydeelew/CompareIntel/pull/178 | rendering-harness/SUMMARY.md |
| 200 | HEAD | https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset | docs/features/HELP_ME_CHOOSE.md |
| 200 | HEAD | https://katex.org/ | README.md (previous cover page) |
| 200 | HEAD | https://kentcdodds.com/blog/common-mistakes-with-react-testing-library | docs/testing/FRONTEND_TESTING.md |
| 200 | HEAD | https://labs.scale.com/leaderboard/swe_bench_pro_public | docs/features/HELP_ME_CHOOSE.md, frontend/src/components/pages/HelpMeChooseMethodology.tsx |
| 200 | HEAD | https://lmspeed.net/leaderboard/model-speed | docs/features/HELP_ME_CHOOSE.md, frontend/src/components/pages/HelpMeChooseMethodology.tsx |
| 200 | HEAD | https://maskable.app/editor | docs/deployment/PWA_SETUP.md |
| 200 | HEAD | https://myaccount.google.com/apppasswords | docs/development/ENVIRONMENT_SETUP.md |
| 200 (HEAD 405) | GET | https://news.ycombinator.com/newsguidelines.html | docs/launch/show-hn.md |
| 200 (HEAD 405) | GET | https://news.ycombinator.com/showhn.html | docs/launch/directories.md, docs/launch/show-hn.md |
| 200 (HEAD 405) | GET | https://news.ycombinator.com/submit | docs/launch/directories.md, docs/launch/show-hn.md |
| 200 | HEAD | https://ogp.me/ | docs/SEO_SETUP.md |
| 200 | HEAD | https://openrouter.ai/ | README.md, docs/development/GITHUB_SECRETS_SETUP.md |
| 200 | HEAD | https://openrouter.ai/api/v1/models | backend/scripts/README.md, docs/features/HELP_ME_CHOOSE.md, docs/features/IMAGE_GENERATION.md |
| 200 | HEAD | https://openrouter.ai/docs/guides/best-practices/reasoning-tokens | rendering-harness/BUDGET_GUARD_AUDIT.md |
| 200 | HEAD | https://openrouter.ai/keys | docs/development/ENVIRONMENT_SETUP.md, docs/development/ONBOARDING.md, docs/development/QUICKSTART.md |
| 200 | HEAD | https://openrouter.ai/rankings | backend/scripts/README.md |
| 200 | HEAD | https://playwright.dev/ | docs/testing/FRONTEND_TESTING.md |
| 200 | HEAD | https://playwright.dev/docs/best-practices | docs/testing/FRONTEND_TESTING.md |
| 200 | HEAD | https://policies.google.com/privacy | frontend/src/components/TermsOfService.tsx |
| 200 | HEAD | https://policies.google.com/terms | frontend/src/components/TermsOfService.tsx |
| 200 | HEAD | https://pytest-asyncio.readthedocs.io/ | docs/testing/BACKEND_TESTING.md |
| 200 | HEAD | https://pytest-cov.readthedocs.io/ | docs/testing/BACKEND_TESTING.md |
| 200 | HEAD | https://scaleapi.github.io/SWE-bench_Pro-os/ | docs/features/HELP_ME_CHOOSE.md |
| 200 | HEAD | https://schema.org/ | docs/SEO_SETUP.md |
| 200 | HEAD | https://search.google.com/search-console | docs/SEO_SETUP.md |
| 200 | HEAD | https://search.google.com/test/mobile-friendly | docs/SEO_SETUP.md |
| 200 | HEAD | https://search.google.com/test/rich-results | docs/SEO_SETUP.md |
| 200 | HEAD | https://sell.g2.com/create-a-profile | docs/launch/directories.md |
| 200 | HEAD | https://sentry.io/privacy/ | frontend/src/components/pages/PrivacyPolicy.tsx |
| 200 | HEAD | https://stripe.com/docs/stripe-cli | docs/ops/STRIPE_WEBHOOK_RUNBOOK.md |
| 200 | HEAD | https://support.g2.com/s/contact-support-category-change | docs/launch/directories.md |
| 200 | HEAD | https://tailscale.com/ | docs/development/WORKFLOW.md |
| 200 | HEAD | https://tailscale.com/install.sh | docs/development/WORKFLOW.md |
| 200 | HEAD | https://testing-library.com/react | docs/testing/FRONTEND_TESTING.md |
| 200 | HEAD | https://validator.schema.org/ | docs/SEO_SETUP.md |
| 200 | HEAD | https://vitejs.dev/ | README.md (previous cover page) |
| 200 | HEAD | https://vitejs.dev/guide/env-and-mode.html | docs/development/ENVIRONMENT_SETUP.md |
| 200 | HEAD | https://vitest.dev/ | docs/testing/FRONTEND_TESTING.md |
| 200 | HEAD | https://web.dev/articles/install-criteria | docs/accessibility/PWA_ACCESSIBILITY_EVALUATION.md |
| 200 | HEAD | https://web.dev/fast/ | docs/features/IMAGE_OPTIMIZATION.md |
| 200 | HEAD | https://www.bing.com/webmasters | docs/SEO_SETUP.md |
| 200 | HEAD | https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a | docs/SEO_SETUP.md |
| 200 | HEAD | https://www.futuretools.io/submit-a-tool | docs/launch/directories.md |
| 200 | HEAD | https://www.google.com/recaptcha/admin | docs/development/ENVIRONMENT_SETUP.md |
| 200 | HEAD | https://www.linkedin.com/post-inspector/ | docs/SEO_SETUP.md |
| 200 | HEAD | https://www.saashub.com/services/submit/ | docs/launch/directories.md |
| 200 | HEAD | https://www.saashub.com/submit | docs/launch/directories.md |
| 200 | HEAD | https://www.vals.ai/benchmarks/legal_bench | docs/features/HELP_ME_CHOOSE.md, frontend/src/components/pages/HelpMeChooseMethodology.tsx |
| 200 | HEAD | https://www.w3.org/TR/appmanifest/ | docs/accessibility/PWA_ACCESSIBILITY_EVALUATION.md |
| 200 | HEAD | https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/ | docs/accessibility/PWA_ACCESSIBILITY_EVALUATION.md |
| 200 | HEAD | https://www.w3.org/WAI/WCAG21/quickref/ | docs/accessibility/PWA_ACCESSIBILITY_EVALUATION.md |
| 200 | HEAD | https://www.zoho.com/zeptomail/ | docs/development/ENVIRONMENT_SETUP.md |
| 200 | HEAD | https://www.zoho.com/zeptomail/help/smtp-home.html | docs/development/ENVIRONMENT_SETUP.md |
| 401 (HEAD 405) | GET | https://compareintel.com/internal/metrics/host | docs/development/SCALING_ASSUMPTIONS.md |
| 401 (HEAD 405) | GET | https://compareintel.com/internal/ops-stats | docs/development/ENVIRONMENT_SETUP.md, docs/development/SCALING_ASSUMPTIONS.md |
| 403 | GET | https://alternativeto.net/faq/ | docs/launch/directories.md |
| 403 | GET | https://alternativeto.net/manage-item/ | docs/launch/directories.md |
| 403 | GET | https://arena.ai/leaderboard/code | docs/features/HELP_ME_CHOOSE.md, frontend/src/components/pages/HelpMeChooseMethodology.tsx |
| 403 | GET | https://arena.ai/leaderboard/document | docs/features/HELP_ME_CHOOSE.md, frontend/src/components/pages/HelpMeChooseMethodology.tsx |
| 403 | GET | https://arena.ai/leaderboard/search | docs/features/HELP_ME_CHOOSE.md, frontend/src/components/pages/HelpMeChooseMethodology.tsx |
| 403 | GET | https://arena.ai/leaderboard/text | docs/features/HELP_ME_CHOOSE.md, frontend/src/components/pages/HelpMeChooseMethodology.tsx |
| 403 | GET | https://arena.ai/leaderboard/text/creative-writing | docs/features/HELP_ME_CHOOSE.md, frontend/src/components/pages/HelpMeChooseMethodology.tsx |
| 403 | GET | https://arena.ai/leaderboard/text/hard-prompts | docs/features/HELP_ME_CHOOSE.md, frontend/src/components/pages/HelpMeChooseMethodology.tsx |
| 403 | GET | https://arena.ai/leaderboard/text/longer-query | frontend/src/components/pages/HelpMeChooseMethodology.tsx |
| 403 | GET | https://arena.ai/leaderboard/text/math | docs/features/HELP_ME_CHOOSE.md, frontend/src/components/pages/HelpMeChooseMethodology.tsx |
| 403 | GET | https://dash.cloudflare.com/sign-up | docs/deployment/CLOUDFLARE_PAGES_PREVIEWS.md |
| 403 | GET | https://lmarena.ai/leaderboard/text-to-image | docs/features/HELP_ME_CHOOSE.md, frontend/src/components/pages/HelpMeChooseMethodology.tsx |
| 403 | GET | https://lmarena.ai/leaderboard/vision | docs/features/HELP_ME_CHOOSE.md, frontend/src/components/pages/HelpMeChooseMethodology.tsx |
| 403 (HEAD 405) | GET | https://s3.us-west-000.backblazeb2.com | docs/runbooks/backup-rollback.md, scripts/README.md |
| 403 | GET | https://theresanaiforthat.com/submit/ | docs/launch/directories.md |
| 403 | GET | https://www.futurepedia.io/update-a-tool | docs/launch/directories.md |
| 403 | GET | https://www.futurepedia.io/verified | docs/launch/directories.md |
| 403 | GET | https://www.g2.com/categories/generative-ai | docs/launch/directories.md |
| 403 | GET | https://www.g2.com/products/compareintel | docs/launch/directories.md |
| 403 | GET | https://www.producthunt.com/launch | docs/launch/directories.md |
| 403 | GET | https://www.producthunt.com/posts/new | docs/launch/directories.md |
| 403 | GET | https://www.reddit.com/r/MachineLearning/submit | docs/launch/directories.md |
| 403 | GET | https://www.reddit.com/r/SideProject/submit | docs/launch/directories.md |
| 403 | GET | https://www.reddit.com/r/artificial/submit | docs/launch/directories.md |
| 403 | GET | https://www.toolify.ai/submit | docs/launch/directories.md |
| 404 | HEAD | https://compareintel.com/* | Wildcard in extension docs, not a page (`docs/deployment/EXTENSION.md`, `chrome-web-store-disclosure.md`) |
| 404 | HEAD | https://compareintel.com/api | Bare prefix. `/api/models` is 200. `docs/architecture/API.md`, `CLOUDFLARE_PAGES_PREVIEWS.md`, `EXTENSION.md` |
| 404 (HEAD 405) | GET | https://compareintel.com/c/AbC12xyZ90 | Example slug in `docs/launch/show-hn.md` |
| 404 | HEAD | https://compareintel.com/c/__________ | Placeholder in `docs/launch/show-hn.md` |
| 404 | HEAD | https://compareintel.com/docs | `docs/architecture/API.md` claims production Swagger |
| 404 | HEAD | https://compareintel.com/models/deepseek-v4-flash | `docs/launch/show-hn.md` |
| 404 | HEAD | https://compareintel.com/models/gemini-3-1-pro-preview | `docs/launch/show-hn.md` |
| 404 | HEAD | https://token.actions.githubusercontent.com | OIDC issuer; browser GET 404 is expected. `docs/ops/PRODUCTION_OPERATIONS_WORKFLOW.md` |
| DNS failure | HEAD | https://api.compareintel.com/api | `docs/development/ENVIRONMENT_SETUP.md` |
| DNS failure | HEAD | https://api.compareintel.com/api/performance | `docs/development/ENVIRONMENT_SETUP.md` |
| DNS failure | HEAD | https://your-analytics-endpoint.com/api/performance | Sample hostname in `docs/development/PERFORMANCE_MONITORING.md` |
| DNS failure | HEAD | http://backend:8000 | Docker-network sample in `docs/features/STREAMING.md` |
| Timeout | HEAD | http://192.168.1.100:8000 | LAN example in `docs/development/ENVIRONMENT_SETUP.md` |
| Bad hostname | HEAD | http://*/* | Pattern in `docs/deployment/EXTENSION.md` |
| Bad hostname | HEAD | https://*/* | Pattern in `docs/deployment/EXTENSION.md` |
| Bad hostname | HEAD | `https://<hash>.compareintel-frontend-previews.pages.dev` | Pattern in `docs/deployment/CLOUDFLARE_PAGES_PREVIEWS.md` |

New README links checked after the rewrite, all HTTP 200: `https://compareintel.com`, `/pricing`, `/how-it-works`, `/help-me-choose-methodology`, `https://openrouter.ai/`, `https://github.com/jaydeelew/CompareIntel`. Relative targets (`LICENSE`, `CONTRIBUTING.md`, `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/architecture/API.md`, `docs/features/CREDIT_SYSTEM.md`, `docs/deployment/EXTENSION.md`, `docs/development/QUICKSTART.md`, `docs/development/ENVIRONMENT_SETUP.md`, `backend/migrations/README.md`, `frontend/public/brand/screenshot-desktop.png`) are files in the repo.
