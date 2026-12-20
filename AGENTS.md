# Agent Context for CompareIntel

This document provides essential context for AI coding agents (Cursor IDE, Cursor Cloud Agents, and Grok Bots) working on CompareIntel. Always review this file and `.cursor/rules/workflow.mdc` before making changes.

## Tech Stack Overview

### Frontend
- **Framework:** React 18 + TypeScript + Vite
- **Styling:** CSS in `frontend/src/styles/` (no Tailwind dependency)
- **State:** React Context
- **Routing:** React Router 7 (`react-router-dom` 7.18.7 in `frontend/package.json`)
- **Testing:** Vitest + React Testing Library + Playwright
- **PWA:** Vite PWA plugin

### Backend
- **Framework:** FastAPI (Python 3.11+)
- **Database:** PostgreSQL with SQLAlchemy ORM
- **Migrations:** Alembic
- **Testing:** pytest
- **Auth:** JWT tokens
- **Payment:** Stripe (test mode only in development)

### Infrastructure
- **API Gateway:** OpenRouter for LLM models
- **Error Tracking:** Sentry
- **CI/CD:** GitHub Actions
- **Hosting:** Single server (no staging environment)

## Critical Guardrails

### Database Migrations
- **Always use Alembic** for schema changes: `alembic revision --autogenerate -m "description"`
- **Test migrations in CI** before merging (CI runs `alembic upgrade head` on throwaway Postgres)
- **Never modify production database directly**
- Rollback plan: Atlas bot keeps pre-migration backups

### Stripe Integration
- **Use test mode keys only** in development (`.env`: `STRIPE_API_KEY=sk_test_...`)
- **Never touch production Stripe** unless explicitly authorized by Jack
- Test webhooks locally with Stripe CLI: `stripe listen --forward-to localhost:8000/api/billing/webhooks/stripe` (`backend/app/routers/billing.py`, included from `backend/app/routers/api/__init__.py` at the `/api` prefix)
- The test key in `backend/.env.example` is `STRIPE_SECRET_KEY=sk_test_...`

### OpenRouter
- **Mock API calls in tests** to avoid spend. Streaming mock mode is covered in `backend/tests/unit/test_model_runner.py` and `backend/tests/integration/test_streaming.py`
- **Respect rate limits** in production
- Model catalog updates: coordinate with Curator bot

### Security
- **Never commit secrets** (`.env` is gitignored)
- **Sentinel bot reviews** auth, Stripe, and CORS changes
- Run `pip-audit` (backend) and `npm audit` (frontend) before PR

## Development Workflow

### Local Setup
See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/development/QUICKSTART.md](docs/development/QUICKSTART.md). Quick reference:

```bash
# Backend
cd backend && source venv/bin/activate
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

# Frontend
cd frontend && npm run dev
```

### Before Opening a PR
Run the pre-push check script:

```bash
./check-ci.sh
```

The commands inside the script are listed in [CONTRIBUTING.md](CONTRIBUTING.md#before-a-pull-request). Playwright, integration tests, coverage, `pip-audit`, and `npm audit` run in `.github/workflows/ci.yml`.

### Playwright E2E Tests
- **Gate for merge:** Playwright in GitHub Actions (required)
- **Advisory only:** Grok Bot visual testing on PR previews
- Run locally: `cd frontend && npm run test:e2e`

Frontend PR preview hosting: [docs/deployment/CLOUDFLARE_PAGES_PREVIEWS.md](docs/deployment/CLOUDFLARE_PAGES_PREVIEWS.md) (Jack connects Cloudflare; agents do not create accounts or tokens).

## Bot Ownership (from workflow plan)

| Bot | Responsibilities |
|-----|-----------------|
| **Chief** | Backlog triage, specs, weekly priorities, product PRs |
| **Spotlight** | SEO pages, analytics, launch drafts, growth report |
| **Curator** | Model catalog freshness, new-model alerts |
| **Arena** | Ranking methodology, model pages data |
| **Pulse** | Playwright suite, uptime monitoring, visual QA (advisory) |
| **Sentinel** | Dependency audits, security review, secrets hygiene |
| **Atlas** | Backups, rollback, caching, cost guardrails |

## Common Patterns

### Adding a New Model
See [docs/development/ADDING_NEW_MODELS.md](docs/development/ADDING_NEW_MODELS.md)

### API Endpoints
- Backend routes: `backend/app/routers/` (`api/core.py` for compare, `auth.py` for login). Mounted at `/api` and `/api/v1` in `backend/app/main.py`
- CORS: allowlist in `backend/app/cors.py` (`WEB_CORS_ORIGINS`, including `http://localhost:5173`); extension origins come from `EXTENSION_CORS_ORIGINS`. Wired in `backend/app/main.py`
- Auth: `backend/app/auth.py` and `backend/app/utils/cookies.py`

### Frontend Components
- Reusable UI: `frontend/src/components/`
- App pages: `frontend/src/pages/` (`MainPage.tsx`, `AdminPage.tsx`). Marketing pages: `frontend/src/components/pages/`
- API client: `frontend/src/services/api/` (`client.ts`) and `frontend/src/services/compareService.ts`

### Testing
- Backend unit tests: `backend/tests/unit/`
- Backend integration: `backend/tests/integration/`
- Frontend unit: `frontend/src/**/*.test.ts` and `frontend/src/**/*.test.tsx`
- E2E: `frontend/e2e/`

## Deployment

**Agents never deploy.** Jack reviews, merges, and approves deployments.

### Deployment Checklist (for Jack)
1. CI checks green
2. Preview tested (Cloudflare Pages for frontend)
3. Database migration ready (if applicable)
4. Backup taken (Atlas)
5. Deploy script run
6. Rollback tested

See [docs/development/WORKFLOW.md](docs/development/WORKFLOW.md) for full deployment process.

## Troubleshooting

### Common Issues

**CI failing on pip-audit or npm audit?**
- Both run in `.github/workflows/ci.yml` (`pip-audit -r requirements.txt` in `backend/`, `npm audit --audit-level=high --omit=dev` in `frontend/`)
- Sentinel reviews dependency and security changes

**Frontend build fails?**
- Check bundle size: `npm run build` in `frontend/`
- Bundle size check: `frontend/scripts/check-bundle-size.js`

**Alembic migration conflicts?**
- Rebase on latest master
- Regenerate migration: `alembic revision --autogenerate`

**CORS errors?**
- Web origins are the tuple `WEB_CORS_ORIGINS` in `backend/app/cors.py` (includes `http://localhost:5173`)
- Extension origins are `EXTENSION_CORS_ORIGINS` in `backend/.env`

## Resources

- [CONTRIBUTING.md](CONTRIBUTING.md) - Full contributor guide
- [README.md](README.md) - Project overview
- [docs/README.md](docs/README.md) - Map of the docs folder
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) - System architecture
- [docs/development/QUICKSTART.md](docs/development/QUICKSTART.md) - Minimal setup guide

## Contact

Questions? File a GitHub issue labeled `agent-question`. Jack triages weekly.
