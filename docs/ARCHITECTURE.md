# CompareIntel Architecture

**Last checked:** December 11, 2026, against `master`.

This is the system map. Endpoint details are in [architecture/API.md](architecture/API.md). Auth cookies and roles are in [architecture/AUTH.md](architecture/AUTH.md). Tables and migrations are in [architecture/DATABASE.md](architecture/DATABASE.md). The home-page component tree is in [user-interface/UI.md](user-interface/UI.md).

## Overview

CompareIntel lets a person send one prompt to several models and read the replies side by side. The browser app is React 18, TypeScript, and Vite. Styling is plain CSS under `frontend/src/styles/` (there is no Tailwind). Routing is React Router 7 (`BrowserRouter` in `frontend/src/main.tsx`, routes in `frontend/src/App.tsx`). The API is FastAPI with SQLAlchemy and Pydantic. Production data is PostgreSQL. Local default is SQLite (`sqlite:///./data/compareintel.db`). Model calls go through OpenRouter.

The same FastAPI routers are mounted at `/api` and `/api/v1`.

### What the product actually does

| Area | Where it lives |
|------|----------------|
| Streaming compare | `POST /api/compare-stream` → `services/comparison_stream.py` → `llm/streaming.py` |
| Credits | `config/constants.py`, `credit_manager.py`, `rate_limiting.py` |
| Auth | HTTP-only cookies (`utils/cookies.py`), JWT in `auth.py`. See [AUTH.md](architecture/AUTH.md) |
| History | Anonymous: `localStorage`, cap 10. Signed-in: Postgres, tier caps below |
| Share links | `POST /api/shares`, public page `GET /c/{slug}` |
| Help me choose | `frontend/src/components/comparison/HelpMeChoose.tsx` |
| Image generation | Same compare stream, with `image_config` and image models |
| Verdicts | Routes exist; they return 404 unless `VERDICT_V2_ENABLED` is true |
| Browser extension | `extension/` (Chrome MV3 side panel). See [deployment/EXTENSION.md](deployment/EXTENSION.md) |
| Export | PDF, Markdown, JSON, and HTML from `useExport` |

Credit pools, prices, and overage rules are also written up in [features/CREDIT_SYSTEM.md](features/CREDIT_SYSTEM.md). Streaming behavior is in [features/STREAMING.md](features/STREAMING.md).

## Directory structure

```
CompareIntel/
├── backend/
│   ├── app/
│   │   ├── config/             # settings.py, constants.py
│   │   ├── llm/                # OpenRouter client, streaming, model registry
│   │   ├── middleware/
│   │   ├── routers/
│   │   │   ├── api/            # compare, conversations, credits, shares, verdicts
│   │   │   ├── admin/
│   │   │   ├── auth.py
│   │   │   ├── billing.py
│   │   │   ├── internal.py
│   │   │   └── share_pages.py  # HTML at /c/{slug}
│   │   ├── search/             # Web search providers
│   │   ├── services/
│   │   ├── utils/              # cookies, request helpers
│   │   ├── auth.py             # JWT and passwords
│   │   ├── credit_manager.py
│   │   ├── database.py
│   │   ├── dependencies.py     # current user, admin role
│   │   ├── main.py
│   │   ├── models.py           # SQLAlchemy models (one module)
│   │   ├── model_runner.py     # re-exports app.llm
│   │   ├── rate_limiting.py    # credit checks; legacy daily counters are zeros
│   │   └── schemas.py
│   ├── data/models_registry.json
│   ├── openrouter_models.json  # pricing, vision, temperature metadata
│   ├── migrations/             # Alembic (production schema path)
│   └── entrypoint.sh
├── frontend/src/
│   ├── components/             # see user-interface/UI.md
│   ├── contexts/               # Auth, theme, PWA install
│   ├── hooks/
│   ├── pages/                  # MainPage, AdminPage
│   ├── services/               # API client and feature services
│   ├── App.tsx                 # providers and routes
│   └── main.tsx                # BrowserRouter
├── extension/
├── nginx/
└── docs/
```

`backend/app/api/` and `backend/app/core/security.py` do not exist. Core compare routes are `backend/app/routers/api/core.py`, not a single `routers/api.py`.

## Frontend shell

`App.tsx` wraps the tree in `ErrorBoundary`, `ThemeProvider`, `AuthProvider`, and `PWAInstallProvider`. Every route renders inside `Layout` (`Outlet`, `Footer`, `InstallPrompt`, Stripe return sync). `App.tsx` does not hold comparison state.

`MainPage` (`frontend/src/pages/MainPage.tsx`) owns the compare flow: model selection, composer, streaming, history, tutorial, and modals. It renders `Navigation`, `ComparisonPageContent`, `ModalManager`, and the tutorial. `ComparisonPageContent` lays out `Hero` → `ComparisonForm`, `ModelsArea`, and `ResultsArea` inside `ComparisonView`.

Marketing routes (`/about`, `/pricing`, `/faq`, `/models`, `/c/:shareSlug`, and the rest) are lazy-loaded page components. `/admin` is `AdminPage`, which checks `useAuth` and redirects anonymous visitors home. `ProtectedRoute` exists and is not used by the router.

## OpenRouter

The compare path does not pick a single “best” model. The client sends the selected model ids. `call_openrouter_streaming` in `backend/app/llm/streaming.py` calls `https://openrouter.ai/api/v1` chat completions with `stream: true`. The lineup the UI can select is `backend/data/models_registry.json` (`load_registry` in `llm/registry.py`). List prices, vision, and temperature flags come from `backend/openrouter_models.json`.

Each selected model is streamed in parallel. Assistant history is filtered so a model sees user turns plus its own earlier replies (`model_id` match). Web search, when enabled, attaches tools and uses the active provider in `app_settings`. Image models use the same stream with `image_config` (`aspect_ratio`, `image_size`). Text billing uses OpenRouter `usage.cost` in USD times `CREDITS_PER_DOLLAR` (100), then list price per token, then a legacy effective-token formula if both are missing. A positive total is charged as `max(1, ceil(sum))` whole credits (`finalize_billed_credits`).

Spend caps (`OPENROUTER_*_SPEND_CAP_USD`, default 0 = off) can reject a compare with 429 before any model call. See [ops/OPENROUTER_SPEND_CAP.md](ops/OPENROUTER_SPEND_CAP.md).

## Credits, model caps, and history

Usage is limited by credits. There is no separate daily cap on the number of model responses. `GET /api/rate-limit-status` still returns `daily_usage`, `daily_limit`, and `remaining_usage`, and those three are always `0`.

Numbers are `backend/app/config/constants.py` (mirrored in `frontend/src/config/constants.ts`).

| Tier | Pool | Models per compare | Saved history entries |
|------|------|--------------------|------------------------|
| Unregistered | 50 credits / day | 3 | 10 (browser only) |
| Free | 100 credits / day | 3 | 3 |
| Starter ($9) | 720 / month | 6 | 10 |
| Starter+ ($19) | 1,600 / month | 6 | 20 |
| Pro ($39) | 3,300 / month | 9 | 40 |
| Pro+ ($79) | 6,700 / month | 12 | 80 |

Paid tiers may opt into overage at $0.013 per credit (`OVERAGE_USD_PER_CREDIT`). Insufficient credits return **402**. Free and unregistered daily pools reset on the user’s local midnight. Paid pools follow the billing period.

Anonymous history is trimmed in the browser (`HISTORY_ENTRY_LIMITS.unregistered`). Signed-in history is trimmed on the server (`enforce_history_limit`); oldest unsaved conversations go first. History is not unlimited on any tier.

## Authentication flow

1. On load, `AuthContext` calls `GET /api/auth/me` with credentials. A missing session returns JSON `null` (not 401).
2. Login and register (`POST /api/auth/login`, `POST /api/auth/register`) set `access_token` and `refresh_token` cookies and also return the tokens in JSON. The browser client uses the cookies.
3. Every 14 minutes the client calls `POST /api/auth/refresh`. The refresh token is read from the cookie, or from the JSON body if one is sent.
4. `dependencies.get_current_user` reads the access cookie first, then `Authorization: Bearer`.

Cookies are `HttpOnly`, `Path=/`, `SameSite=lax`, and `Secure` when `ENVIRONMENT` is `production`. Access tokens last 30 minutes. Refresh tokens last 7 days. Details and the anonymous credit rule are in [AUTH.md](architecture/AUTH.md).

## Compare flow

1. `ComparisonForm` and `ModelsArea` collect the prompt and model ids.
2. `useComparisonStreaming` checks tokens, credits, and (for signed-in users) email verification, then `POST`s `/api/compare-stream`.
3. The response is SSE (`text/event-stream`), read with `fetch` and a `ReadableStream` (`apiClient.stream` → `processComparisonStream`). It is not an `EventSource`. `EventSource` cannot send a POST body.
4. Events are `start`, `chunk`, `reasoning`, `image`, `keepalive`, `done`, `complete`, and `error`. See [API.md](architecture/API.md).
5. `ResultsArea` renders one `ResultCard` per model. On `complete`, credits refresh and the conversation is saved (localStorage or `POST` history via the conversations API).

Request fields that matter: `input_data` (max 300,000 characters), `models`, `conversation_history`, `attached_images`, `browser_fingerprint`, `conversation_id`, `timezone`, `location`, `enable_web_search`, `temperature` (0–2), `top_p` (0–1), `max_tokens` (256 through `OPENROUTER_MAX_OUTPUT_TOKENS`, default 8192), `image_config`, `client_source`.

## Conversation persistence

Anonymous conversations stay in the browser:

- Index key: `compareintel_conversation_history`
- One payload per id: `compareintel_conversation_${id}`
- Large images may move to IndexedDB (`compareintel_conversation_attachments`)

Signed-in conversations are rows in `conversations` / `conversation_messages`. The list endpoint is `GET /api/conversations` (authentication required; no paging query). Follow-up mode locks the original model set and sends prior turns, filtered per model on the server.

## State

There is no Redux or Zustand store. Comparison state sits in `MainPage` and hooks (`useModelComparison`, `useComparisonStreaming`, `useModelSelection`, and the others under `frontend/src/hooks/`). Shared React context is auth, theme, and PWA install — not the compare transcript.

`useAuth` is exported from `frontend/src/contexts/AuthContext.tsx`, not from `hooks/`. There is no `useTabCoordination` hook.

## API client

```
frontend/src/services/
├── api/client.ts         # fetch wrapper, cache, stream()
├── api/interceptors.ts   # credentials: 'include', or Bearer if auth mode is bearer
├── api/errors.ts
├── compareService.ts     # POST /compare-stream
├── sseProcessor.ts
├── authService.ts
├── conversationService.ts
├── creditService.ts
├── shareService.ts
├── billingService.ts
└── modelsService.ts
```

Default auth mode sends `credentials: 'include'` and does not attach an `Authorization` header. Bearer mode is a separate client setting.

The balance call the UI uses is `GET /api/credits/balance`, not `/api/credit-balance`.

## Configuration

Settings are the Pydantic model in `backend/app/config/settings.py` (`env_file=".env"`, case-insensitive). `secret_key` is required. Everything else has a default.

| Setting | Default | Role |
|---------|---------|------|
| `environment` | `development` | `development` skips Alembic in `entrypoint.sh` and runs `create_all`. `production` runs Alembic and skips `create_all`. Cookie `Secure` is on only in production |
| `database_url` | `sqlite:///./data/compareintel.db` | Postgres URLs are normalized to `postgresql+psycopg2://` |
| `openrouter_api_key` | empty | Required for live model calls (`validate_config` warns) |
| `frontend_url` | `http://localhost:5173` | Links in email |
| `extension_cors_origins` | empty | Extra exact `chrome-extension://` or `moz-extension://` origins |
| `redis_enabled` / `redis_url` | off / unset | Anonymous credit counters and cache; memory fallback when unset |
| `verdict_v2_enabled` | false | Verdict routes 404 while false |
| `stripe_*` | unset | Checkout, portal, webhook, overage prices |
| `openrouter_*_spend_cap_usd` | `0` | `0` disables that cap |
| `individual_model_timeout` | `120` | Seconds per model call |
| `openrouter_max_output_tokens` | `8192` | Upper bound for requested `max_tokens` |

CORS allowlist is the fixed list in `backend/app/cors.py` plus `extension_cors_origins`. Credentials are allowed. Methods and headers are `*`.

`ENVIRONMENT=development` in `backend/entrypoint.sh` starts `uvicorn --reload` and does not run Alembic. Any other value runs `alembic upgrade head` and then Gunicorn. See [DATABASE.md](architecture/DATABASE.md).

## Testing

Playwright specs are in `frontend/e2e/`. Journey specs include `01-unregistered-user-journey.spec.ts`, `03-authenticated-comparison.spec.ts`, `04-conversation-management.spec.ts`, `05-advanced-features.spec.ts`, and `09-results-display-regression.spec.ts`. The folder also has layout, mobile, accessibility, and tutorial specs.

```bash
cd frontend && npm run test          # Vitest
cd frontend && npm run test:e2e      # Playwright
cd frontend && npm run type-check
cd backend && pytest
```

## Design choices

**Local state and hooks.** Compare state is owned by `MainPage`. Context is limited to session, theme, and install prompt.

**HTTP-only cookies.** The browser cannot read the JWTs. `SameSite=lax` is the cookie policy in `utils/cookies.py`. JSON tokens are still returned for non-browser clients, and `Authorization: Bearer` is accepted as a fallback.

**fetch streaming, not WebSockets.** Compare traffic is one-way SSE over a POST. The client reads the body with `fetch` because `EventSource` is GET-only.

## Files to read first

| File | Why |
|------|-----|
| `frontend/src/App.tsx` | Routes and providers |
| `frontend/src/pages/MainPage.tsx` | Compare state |
| `frontend/src/components/main-page/ComparisonPageContent.tsx` | Home layout |
| `frontend/src/hooks/useComparisonStreaming.ts` | Submit and SSE |
| `frontend/src/services/compareService.ts` | Compare client |
| `backend/app/main.py` | App, CORS, router mounts, `create_all` |
| `backend/app/routers/api/core.py` | Models, compare, rate-limit status |
| `backend/app/llm/streaming.py` | OpenRouter request |
| `backend/app/config/constants.py` | Tiers, credits, history caps |
