# Environment setup

How environment variables are loaded for the CompareIntel backend and frontend, and what each one does in the current code.

Copy the examples and fill in the two required backend values:

```bash
cp backend/.env.example backend/.env
# Set SECRET_KEY and OPENROUTER_API_KEY

# Optional. Defaults are enough for local Vite.
cp frontend/.env.example frontend/.env
```

Backend settings are Pydantic fields in `backend/app/config/settings.py` (names are the uppercase field names). `backend/app/email_service.py` and a few other modules also read `os.environ` directly. Frontend variables the app reads are declared in `frontend/src/vite-env.d.ts`. `VITE_SENTRY_RELEASE` is read in `frontend/src/utils/sentry.ts` and is not in that type file. `envPrefix` in `frontend/vite.config.ts` also exposes `CF_PAGES`. The type file lists `CF_PAGES`, `CF_PAGES_BRANCH`, `CF_PAGES_COMMIT_SHA`, and `CF_PAGES_URL`. Preview detection uses `CF_PAGES`.

`backend/.env.example` still points at `docs/getting-started/ENVIRONMENT_SETUP.md`. That path is not in the repo. This file is the guide.

## Backend

### Required to boot

`validate_config()` in `backend/app/config/validation.py` refuses to start unless these are set. `SKIP_CONFIG_VALIDATION=true` skips that check. Tests and CI use the skip. A normal dev server should not.

#### `SECRET_KEY`

JWT signing key (`HS256` in `backend/app/auth.py`). It is not an encryption key for stored data.

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(32))"
```

A key shorter than 32 characters is a warning, not a hard error. Do not commit a real key.

#### `OPENROUTER_API_KEY`

OpenRouter key (`sk-or-v1-...`) from [https://openrouter.ai/keys](https://openrouter.ai/keys). The field defaults to an empty string, and startup treats empty as missing. The registry currently lists on the order of 100 models. The old "50+" line undercounted it.

### Database

#### `DATABASE_URL`

- **Code default:** `sqlite:///./data/compareintel.db` (`settings.py`). Relative SQLite paths are resolved from the `backend/` directory, so that file is `backend/data/compareintel.db`.
- **`backend/.env.example` still says** `sqlite:///./compareintel.db`. `backend/app/database.py` rewrites that old default to the same `backend/data/compareintel.db` file.
- **Postgres:** `postgresql://user:password@host:5432/compareintel` (also accepted: `postgresql+psycopg2://`, which `normalize_postgres_url` already applies).
- **Docker Compose** (`docker-compose.yml`): user `compareintel`, database `compareintel`, password `${POSTGRES_PASSWORD:-changeme_in_production}`, host `postgres`. The example file's `compareintel:compareintel` password does not match that default.

SQLite uses `NullPool`. The `DB_POOL_*` variables apply only to Postgres. Defaults: size 5, overflow 10, timeout 30 seconds, recycle 3600 seconds, pre-ping on. See [SCALING_ASSUMPTIONS.md](./SCALING_ASSUMPTIONS.md#database-connection-pooling).

### Email

Email sends only when `MAIL_USERNAME`, `MAIL_PASSWORD`, and `MAIL_FROM` (with an `@`) are all set. Otherwise the send is skipped and a line is printed. A verification email also prints the code. Signup awaits that call when `ENVIRONMENT=development` so the print shows in the server log. Other environments queue verification as a background task. Both paths use FastMail. There is no separate synchronous mailer.

If you do configure it, `email_service.py` defaults are `MAIL_FROM=noreply@compareintel.com`, `MAIL_SERVER=smtp.zeptomail.com`, and `MAIL_PORT=587`.

ZeptoMail: create a Mail Agent at [ZeptoMail](https://www.zoho.com/zeptomail/) and use the SMTP credentials. Gmail app passwords: [Google Account app passwords](https://myaccount.google.com/apppasswords).

`MAIL_UNDELIVERABLE_DOMAINS` replaces the built-in denylist when set. The defaults are `test.com`, `example.com`, `example.net`, `example.org`, `localhost`, `test`, `example`, and `invalid`. Each entry matches that domain and its subdomains. A blank value keeps the defaults.

`NEW_USER_NOTIFICATION_EMAIL` is used only when `ENVIRONMENT=production`, for a notice on signup. `SPEND_ALERT_EMAIL` falls back to it for 50% and 80% spend-cap mail.

### `FRONTEND_URL`

Links in email and the default Stripe Checkout success URL. Default `http://localhost:5173`. Production `https://compareintel.com`.

### `ENVIRONMENT`

Default `development`. `validate_config()` treats `development`, `production`, `staging`, and `test` as standard values. Mock model responses are allowed in `development` and `test` only.

### `ANONYMOUS_LOG_EXCLUDED_IPS`

Optional comma-separated IPv4/IPv6 addresses or CIDR ranges. Anonymous comparisons from matching clients are omitted from `usage_logs` and Visitor Analytics. Signed-in comparisons are still logged. The admin Users tab list is merged with this value at check time. Default empty.

`development` includes `error_message` on a database 503, awaits the signup verification email, and uses process log level INFO. Everything else uses WARNING (`default_log_level` in `backend/app/main.py`).

`production` sets the auth cookie `Secure` flag, builds share links on `https://compareintel.com`, and sets the SQLAlchemy logger to ERROR (WARNING otherwise). Signup notifications run only in production.

`staging` passes the validator and then follows the equality checks. It is not `development` and not `production`, so it does not get mock responses, the 503 `error_message`, secure cookies, or the production share host.

### Extension CORS

`EXTENSION_CORS_ORIGINS` is a comma-separated list of exact `chrome-extension://<id>` and `moz-extension://<id>` origins. Empty means no extension origin is allowed. The published Chrome Web Store id used in the repo is `chrome-extension://iaeeeakmomhbakmjhgcifakpdkbenojj`. Set the real value in the production `.env` at deploy. Restart the API after changing it.

### Spend caps, Redis, and workers

| Variable | Default | Role |
| --- | --- | --- |
| `OPENROUTER_DAILY_SPEND_CAP_USD` | `0` | Free and anonymous daily USD cap. `0` is off |
| `OPENROUTER_MONTHLY_SPEND_CAP_USD` | `0` | Free and anonymous monthly USD cap |
| `OPENROUTER_PAID_DAILY_SPEND_CAP_USD` | `0` | Paid daily cap |
| `OPENROUTER_PAID_MONTHLY_SPEND_CAP_USD` | `0` | Paid monthly cap |
| `OPENROUTER_MAX_OUTPUT_TOKENS` | `16384` | Completion-token ceiling sent to OpenRouter |
| `OPENROUTER_SPEND_FAIL_CLOSED` | `true` | When the counter store is unavailable, free compares are refused. Paid compares are refused only if a paid cap is set. Outside production, a down Redis uses in-process counters, so this path is production with memory fallback left off |
| `OPENROUTER_SPEND_MEMORY_FALLBACK` | `false` | In production, off means no per-worker counters. Outside production those counters are used when Redis is down even if this flag is false |
| `REDIS_ENABLED` | `false` | Shared rate limits, cache, and spend counters |
| `REDIS_URL` | unset | Example `redis://localhost:6379/0` |
| `WEB_CONCURRENCY` | `2` | Gunicorn workers. `GUNICORN_WORKERS` is an alias |
| `COMPARE_INTEL_THREAD_POOL_MAX` | unset | Caps the blocking-thread pool (1–32). Unset uses `min(8, max(2, cpu+2))` |

A global spend cap needs Redis. Details: [OPENROUTER_SPEND_CAP.md](../ops/OPENROUTER_SPEND_CAP.md).

### Stripe

All optional, unset by default. Webhook URL is `{API}/api/billing/webhooks/stripe`. Monthly Prices must match `TIER_PRICING` ($9 / $19 / $39 / $79). Overage is $0.013 per credit.

`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_STARTER_PLUS`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_PRO_PLUS`, `STRIPE_OVERAGE_METER_ID`, `STRIPE_OVERAGE_PRODUCT_ID`, `STRIPE_PRICE_OVERAGE`.

See [STRIPE_WEBHOOK_RUNBOOK.md](../ops/STRIPE_WEBHOOK_RUNBOOK.md).

### Other backend variables

| Variable | Default | Role |
| --- | --- | --- |
| `RECAPTCHA_SECRET_KEY` | unset | Registration check. Unset skips verification |
| `BRAVE_SEARCH_API_KEY` | unset | Optional search provider |
| `TAVILY_API_KEY` | unset | Optional search provider |
| `SERPER_API_KEY` | unset | Optional. Google Shopping product photos when a link preview scrape is blocked or logo-only. Empty disables it (no outbound calls) |
| `SEARCH_RATE_LIMIT_PER_MINUTE` | `20` | Per worker, or global when Redis is on. Stays under Brave's free-plan ~1 request/second |
| `SEARCH_MAX_CONCURRENT` | `4` | One in-flight search per model for a 4-model compare |
| `SEARCH_DELAY_BETWEEN_REQUESTS` | `1.0` | Seconds, held on the lease so a slot is not recycled faster than this |
| `SEARCH_PROVIDER_RATE_LIMITS` | unset | JSON object of per-provider limits |
| `SEARCH_CACHE_ENABLED` | `true` | |
| `SEARCH_CACHE_TTL_SECONDS` | `300` | |
| `SEARCH_CIRCUIT_BREAKER_ENABLED` | `true` | |
| `INDIVIDUAL_MODEL_TIMEOUT` | `120` | Seconds |
| `MODEL_INACTIVITY_TIMEOUT` | `55` | Seconds without a chunk before a model is timed out |
| `VERDICT_V2_ENABLED` | `false` | Best Response votes. Leave unset in production |
| `VERDICT_CLASSIFIER_MODEL` | `mistralai/mistral-small-3.2-24b-instruct` | Used only when verdict v2 is on |
| `VERDICT_CLASSIFIER_MONTHLY_USD_CAP` | `5.0` | Then the local heuristic runs alone |
| `ANONYMOUS_LOG_EXCLUDED_IPS` | empty | Comma-separated IPs/CIDRs omitted from anonymous `usage_logs`. Combined with the admin excluded-IP list |
| `METRICS_TOKEN` | unset | Bearer for `GET /internal/metrics/host`. Empty disables it (404) |
| `OPS_STATS_TOKEN` | unset | Bearer for `GET /internal/ops-stats`. Empty disables it (404) |
| `SENTRY_DSN` | unset | Backend error reporting |
| `SENTRY_ENVIRONMENT` | `ENVIRONMENT`, else `production` | |
| `SENTRY_RELEASE` or `GIT_SHA` | unset | Release string. Fallback in `main.py` is `1.0.0` |
| `DB_POOL_SIZE` | `5` | Postgres only |
| `DB_MAX_OVERFLOW` | `10` | Postgres only |
| `DB_POOL_TIMEOUT` | `30` | Postgres only |
| `DB_POOL_RECYCLE` | `3600` | Postgres only |
| `DB_POOL_PRE_PING` | `true` | Postgres only |

Host metrics and ops stats are proxied on the public site at `https://compareintel.com/internal/metrics/host` and `https://compareintel.com/internal/ops-stats`. Nginx does not authenticate them. The bearer token does. See [SCALING_ASSUMPTIONS.md](./SCALING_ASSUMPTIONS.md).

### Backend setup

```bash
cd backend
cp .env.example .env
python3 -c "import secrets; print(secrets.token_urlsafe(32))"
```

Put the printed value in `SECRET_KEY` and an OpenRouter key in `OPENROUTER_API_KEY`. Confirm they load:

```bash
python3 -c "from dotenv import load_dotenv; import os; load_dotenv(); print('SECRET_KEY:', 'SET' if os.getenv('SECRET_KEY') else 'MISSING'); print('OPENROUTER_API_KEY:', 'SET' if os.getenv('OPENROUTER_API_KEY') else 'MISSING')"
```

## Frontend

No frontend variable is required for local development. The Vite dev server proxies `/api` to `http://127.0.0.1:8000`.

### API URL

`VITE_API_URL` defaults to `/api` when unset (`getApiBaseUrlFromEnv`).

Production is the same origin. `nginx/nginx.ssl.conf` proxies `location ~ ^/api(/v1)?/` to the backend, and the public site is `https://compareintel.com`. Set:

```bash
VITE_API_URL=/api
```

`https://api.compareintel.com` does not resolve. It is not the production API. `frontend/src/config/deployEnv.ts` lists `api.compareintel.com` only so a preview build refuses to call that host. `frontend/.env.example` also shows a legacy direct URL, `http://54.163.207.252:8000`. That address is on the same blocked-host list. Do not point a production build at it.

`VITE_API_BASE_URL` is still read as a fallback in a few auth modules (`AuthContext`, password forms, extension handoff). Prefer `VITE_API_URL`.

A direct local backend, skipping the proxy, is `VITE_API_URL=http://127.0.0.1:8000`. That origin must be allowed by backend CORS.

### Analytics, Sentry, reCAPTCHA, extension

| Variable | Default | Role |
| --- | --- | --- |
| `VITE_RECAPTCHA_SITE_KEY` | unset | Registration widget. Unset skips it |
| `VITE_PERFORMANCE_ENDPOINT` | unset | POST target for Web Vitals. No backend route collects this. Stripped on previews |
| `VITE_SENTRY_DSN` | unset | Frontend Sentry. Stripped on previews |
| `VITE_SENTRY_ENVIRONMENT` | `production` when the DSN is set | |
| `VITE_SENTRY_RELEASE` | falls back to `VITE_APP_VERSION` | |
| `VITE_APP_VERSION` | unset | Optional release label |
| `VITE_EXTENSION_ID` | example file sets `iaeeeakmomhbakmjhgcifakpdkbenojj` | Auth handoff to the extension |
| `VITE_CF_BEACON_TOKEN` | token is already in `frontend/index.html` | Public Cloudflare Web Analytics token. The loader runs only when `location.hostname` is `compareintel.com`. Previews strip the script |
| `VITE_DEPLOY_ENV` | unset | `preview` forces the mock `/preview-api`, noindex, and strips the secrets above. `production` opts out of that even if `CF_PAGES=1` |
| `CF_PAGES` | set by Cloudflare Pages | Treated as a preview unless `VITE_DEPLOY_ENV=production` |

Preview builds: [CLOUDFLARE_PAGES_PREVIEWS.md](../deployment/CLOUDFLARE_PAGES_PREVIEWS.md).

Restart `npm run dev` after any `.env` change. Vite inlines `VITE_*` at startup.

### Local preview server

`npm run preview` is `frontend/scripts/preview-server.js`. It proxies `/api` at the backend.

```bash
cd backend && python3 -m uvicorn app.main:app --port 8000
cd frontend && npm run build && npm run preview
```

Open `http://localhost:4173`. `PORT` defaults to 4173. `BACKEND_URL` defaults to `http://127.0.0.1:8000`.

## Examples

### Local API

```bash
# backend/.env
DATABASE_URL=sqlite:///./data/compareintel.db
SECRET_KEY=<generated>
OPENROUTER_API_KEY=sk-or-v1-your-key
ENVIRONMENT=development
FRONTEND_URL=http://localhost:5173
```

```bash
# frontend/.env
VITE_API_URL=/api
```

### Docker Compose

```bash
# backend/.env
DATABASE_URL=postgresql://compareintel:${POSTGRES_PASSWORD:-changeme_in_production}@postgres:5432/compareintel
SECRET_KEY=<generated>
OPENROUTER_API_KEY=sk-or-v1-your-key
ENVIRONMENT=development
FRONTEND_URL=http://localhost:5173
```

The Compose frontend service sets `VITE_API_URL=/api`.

### Production

```bash
# backend/.env
DATABASE_URL=postgresql://user:password@db-host:5432/compareintel
SECRET_KEY=<strong-random-key>
OPENROUTER_API_KEY=sk-or-v1-production-key
ENVIRONMENT=production
FRONTEND_URL=https://compareintel.com
REDIS_ENABLED=true
REDIS_URL=redis://redis:6379/0
MAIL_USERNAME=emailapikey
MAIL_PASSWORD=your_zeptomail_smtp_password
MAIL_FROM=noreply@compareintel.com
MAIL_SERVER=smtp.zeptomail.com
MAIL_PORT=587
```

`docker-compose.ssl.yml` builds the frontend image with `VITE_API_URL=/api`. Optional build args are `VITE_RECAPTCHA_SITE_KEY`, `VITE_SENTRY_DSN`, `VITE_SENTRY_ENVIRONMENT` (default `production`), and `VITE_SENTRY_RELEASE` (the `GIT_SHA` build arg).

Do not set `VITE_API_URL` to `https://api.compareintel.com/api`. That host is not in DNS, and the live site serves the API on `https://compareintel.com/api`.

## Troubleshooting

**"SECRET_KEY environment variable is not set"**

Generate one with the `secrets.token_urlsafe` command above and put it in `backend/.env`. Restart the API.

**"OPENROUTER_API_KEY environment variable is not set"**

Add a key from [OpenRouter](https://openrouter.ai/keys).

**Database connection errors**

Check the URL scheme (`sqlite:///` or `postgresql://`). For Postgres, confirm the role and database exist. For SQLite, the process must be able to create `backend/data/`.

**Email not sending**

Unset username or password means the send is skipped. ZeptoMail needs a verified `MAIL_FROM`. Partial config (more than one of the four fields, but not all of them) logs a warning.

**"Failed to fetch models" or connection refused**

Start the API: `python3 -m uvicorn app.main:app --host 127.0.0.1 --port 8000`. For a production build on your machine, use `npm run preview` so `/api` is proxied. The live site is `https://compareintel.com` (TLS nginx from `docker-compose.ssl.yml`). Local Compose publishes nginx on port 8080 (`docker-compose.yml` maps `8080:80`; `docker-compose.prod.yml` listens on 8080).

**CORS**

Keep `VITE_API_URL=/api` in dev so the browser talks to Vite. An absolute API URL has to be allowed by backend CORS. Extension origins need `EXTENSION_CORS_ORIGINS`. Restart the API after that change and Vite after a `VITE_` change.

**`.env` ignored**

The backend reads `backend/.env`. The frontend reads `frontend/.env`. The filename is `.env`. Docker Compose also loads `backend/.env` via `env_file` and needs a recreate when those values change.

## Security

1. `.env` files are gitignored. Do not commit them.
2. Use different `SECRET_KEY` and OpenRouter keys for local and production.
3. Keep `backend/.env.example` and `frontend/.env.example` aligned when a variable is added.
4. Restrict the OpenRouter key in the OpenRouter dashboard (spend limit). The app's own caps are the `OPENROUTER_*_SPEND_CAP_USD` variables.

## Related

- [Quick Start Guide](QUICKSTART.md)
- [Development Workflow](WORKFLOW.md)
- [Cloudflare Pages PR previews](../deployment/CLOUDFLARE_PAGES_PREVIEWS.md)
- [OpenRouter API keys](https://openrouter.ai/keys)
- [ZeptoMail SMTP](https://www.zoho.com/zeptomail/help/smtp-home.html)
- [Python secrets](https://docs.python.org/3/library/secrets.html)
- [Vite env variables](https://vitejs.dev/guide/env-and-mode.html)

**Checked:** December 2026, against `backend/app/config/settings.py`, `backend/.env.example`, `frontend/.env.example`, `frontend/src/config/deployEnv.ts`, and `nginx/nginx.ssl.conf`.
