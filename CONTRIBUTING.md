# Contributing to CompareIntel

How to set up a local checkout, run tests, and open a pull request.

Run the app with [docs/development/QUICKSTART.md](docs/development/QUICKSTART.md). Environment variables are in [docs/development/ENVIRONMENT_SETUP.md](docs/development/ENVIRONMENT_SETUP.md). The doc map is [docs/README.md](docs/README.md).

## Prerequisites

- **Node.js 24** — `.nvmrc`, and `NODE_VERSION` in `.github/workflows/ci.yml`
- **Python 3.11** — `PYTHON_VERSION` in that same workflow. `backend/requirements.txt` was compiled with Python 3.12
- **Git**
- **Docker** is optional. The quick start covers `docker compose up -d`

## Install and run

Clone the repository:

```bash
git clone https://github.com/jaydeelew/CompareIntel.git
cd CompareIntel
```

If you work from a fork, add the upstream remote:

```bash
git remote add upstream https://github.com/jaydeelew/CompareIntel.git
```

From the repo root, `npm install` installs the npm workspaces and Husky. Husky then runs on `git commit` (`.husky/pre-commit`):

- Staged backend Python: `ruff check --fix`, `ruff format`, then `mypy app --ignore-missing-imports` (`backend/scripts/lint-staged.sh`)
- Staged frontend files: ESLint `--fix` and Prettier (`frontend/.lintstagedrc.json`)

Backend:

```bash
cd backend
python3 -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env       # set SECRET_KEY and OPENROUTER_API_KEY
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Frontend, in a second terminal:

```bash
cd frontend
npm run dev
```

Open http://localhost:5173. Vite proxies `/api` to port 8000. Local development uses SQLite and creates tables on startup. PostgreSQL migrations: [backend/migrations/README.md](backend/migrations/README.md).

## Branches and commits

Create a branch from `master`.

| Prefix | Use |
|--------|-----|
| `feature/` | New behavior |
| `fix/` | Bug fix |
| `refactor/` | Restructuring |
| `docs/` | Documentation |
| `test/` | Tests |
| `chore/` | Tooling and maintenance |

Cursor cloud agents use a different pattern, required by [.cursor/rules/workflow.mdc](.cursor/rules/workflow.mdc): `cursor/<short-topic>-<suffix>`. The suffix comes from the agent instructions.

Commit messages follow Conventional Commits, the same form as recent history on `master`:

```text
docs(contributing): describe how to run check-ci.sh
```

Types used in this repo: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `perf`, `ci`.

## Tests

Backend (virtualenv active, cwd `backend/`):

```bash
pytest tests/unit/          # what ./check-ci.sh runs
pytest tests/integration/   # integration tests
pytest                      # both
```

Frontend (cwd `frontend/`):

```bash
npm run test:run            # Vitest
npm run test:coverage       # Vitest with coverage
npm run test:e2e            # Playwright
```

Install Playwright browsers once before `npm run test:e2e`:

```bash
cd frontend && npx playwright install
```

Visual baselines (`npm run test:e2e:visual` in `frontend/`) screenshot a few screens on desktop WebKit, Mobile Safari (iPhone 12), and Pixel 5. Regenerate them on Linux with the CI Playwright version, not from a WSL checkout. Steps: [frontend/e2e/VISUAL_REGRESSION.md](frontend/e2e/VISUAL_REGRESSION.md).

Coverage gates in CI:

- Backend: `python -m coverage report --fail-under=69.99` (`.github/workflows/ci.yml`)
- Frontend: Vitest thresholds in `frontend/vite.config.ts` (statements 32, branches 24, functions 35, lines 32)

Guides: [docs/testing/BACKEND_TESTING.md](docs/testing/BACKEND_TESTING.md) and [docs/testing/FRONTEND_TESTING.md](docs/testing/FRONTEND_TESTING.md).

## Before a pull request

From the repo root:

```bash
./check-ci.sh
```

That script runs, in order:

1. Repo checks: CSP header sync, nginx proxy and SPA routing scripts, and `backend/scripts/check_model_catalog.py`
2. Backend, when `backend/venv` exists: `ruff check .`, `ruff format --check .`, `mypy app --ignore-missing-imports`, `pytest tests/unit/ -v`
3. Frontend, when `frontend/node_modules` exists: `npm run lint`, `npm run type-check`, `npm run build`, `npm run test:run`

`./check-ci.sh` stops after those commands. Playwright (`npm run test:e2e`), integration tests, the coverage gates, `pip-audit`, and `npm audit` run in GitHub Actions (`.github/workflows/ci.yml`).

`.github/workflows/ci.yml` sets `paths-ignore` to `**.md`, `docs/**`, and `.gitignore`. A pull request that only changes those paths does not start that workflow.

Open the pull request against `master`. Name the issue it addresses (`Fixes #123` when the pull request completes that issue). Jack reviews and merges. Agents do not merge or deploy; see [.cursor/rules/workflow.mdc](.cursor/rules/workflow.mdc).

Manual lint, matching the script:

```bash
cd backend && ruff check . && ruff format --check . && mypy app --ignore-missing-imports
cd frontend && npm run lint && npm run format:check && npm run type-check
```

Style config: `backend/pyproject.toml` (Ruff and mypy), `frontend/eslint.config.js`, `frontend/.prettierrc.json`.

Database model changes:

```bash
cd backend
alembic revision --autogenerate -m "description of changes"
alembic upgrade head
```

## More documentation

| Document | What it is |
|----------|------------|
| [docs/README.md](docs/README.md) | Map of `docs/` |
| [docs/development/QUICKSTART.md](docs/development/QUICKSTART.md) | Clone, install, first comparison |
| [docs/development/ONBOARDING.md](docs/development/ONBOARDING.md) | First-day file map |
| [docs/development/WORKFLOW.md](docs/development/WORKFLOW.md) | Dev environments and deployment |
| [docs/development/TOOLING_SETUP.md](docs/development/TOOLING_SETUP.md) | ESLint, Prettier, Ruff, hooks |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Architecture notes |
| [README.md](README.md) | Project overview |

## License

Contributions are licensed under the GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later), the same license as the repository (`LICENSE`, root `package.json`).
