# CompareIntel

Compare answers from many AI models, side by side, in real time.

**Live site:** [https://compareintel.com](https://compareintel.com)

Type a prompt once and read streaming replies from several language and image models together. CompareIntel is for checking writing, code, math, and generated images on the same question, without opening a separate chat for each model.

![CompareIntel home screen with the AI model carousel, the prompt box, voice and web search, and starter selection](frontend/public/brand/screenshot-desktop.png)

## Features

- **Side-by-side comparison.** Stream replies from several models at once. Anonymous and free accounts can run 3 models per comparison; paid plans run 6, 9, or 12.
- **Text and image models.** Generate images, or attach an image and compare vision models.
- **Help me choose.** Task-based rankings, with a public [methodology](https://compareintel.com/help-me-choose-methodology).
- **Composer tools.** Web search, voice input, and file attachments (PDF, Word, text, code, and common image formats, including HEIC).
- **Conversations.** Follow-ups keep each model's own thread. Continue with one model, keep history, and export PDF, Markdown, HTML, or JSON.
- **Saved selections.** Name a set of models and reuse it in this browser.
- **Share.** Copy a public link to a finished comparison.
- **Guided tour.** A short tutorial walks through a first comparison.
- **Plans and credits.** Anonymous and free daily credits, plus Starter, Starter+, Pro, and Pro+. Prices and limits are on the [pricing page](https://compareintel.com/pricing).
- **Browser extension.** A Chrome side panel and a Firefox sidebar that can include the page you are reading. It uses the same account as the website.
- **Installable app.** A progressive web app for desktop and mobile.

The local dev server also shows a verdict summary after a comparison. Details are in [docs/development/QUICKSTART.md](docs/development/QUICKSTART.md).

## Tech stack

| Area | Stack |
|------|--------|
| Frontend | React 18, TypeScript, Vite 6, React Router 7 |
| Backend | FastAPI, Pydantic v2, SQLAlchemy 2, Alembic |
| Data | PostgreSQL 15 in Docker and production; SQLite for local development |
| Models | [OpenRouter](https://openrouter.ai/) |
| App shell | Vite PWA, Chrome and Firefox extension, shared logic in `packages/compare-core` |
| Tests | Vitest, Playwright, pytest |

## Quick start

Install **Python 3.11+** (dependency pins were compiled with 3.12) and **Node.js 24** (`.nvmrc`; CI uses 24).

```bash
git clone https://github.com/jaydeelew/CompareIntel.git
cd CompareIntel

cd backend
python3 -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env              # set SECRET_KEY and OPENROUTER_API_KEY
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite proxies `/api` to the backend on port 8000 (`frontend/package.json` script `dev`, `frontend/vite.config.ts`).

Local development uses SQLite (`backend/app/config/settings.py`). The app creates tables on startup. When you use PostgreSQL, apply migrations from `backend/`:

```bash
alembic upgrade head
```

`backend/entrypoint.sh` runs that command whenever `ENVIRONMENT` is something other than `development`. The development Compose file sets `ENVIRONMENT=development` and starts uvicorn directly, so run the Alembic command yourself when that Postgres database needs the schema. See [backend/migrations/README.md](backend/migrations/README.md).

Docker is optional. With `backend/.env` in place:

```bash
docker compose up -d
```

The app is at [http://localhost:8080](http://localhost:8080).

Environment variables, email, and reCAPTCHA: [docs/development/ENVIRONMENT_SETUP.md](docs/development/ENVIRONMENT_SETUP.md). First-comparison checklist: [docs/development/QUICKSTART.md](docs/development/QUICKSTART.md).

## More documentation

The documentation map covering architecture, API, feature, testing, and operations guides is [docs/README.md](docs/README.md).

| Topic | Where |
|-------|--------|
| Contributing and pull requests | [CONTRIBUTING.md](CONTRIBUTING.md) |
| Architecture | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| HTTP API | [docs/architecture/API.md](docs/architecture/API.md) |
| Credits and plans | [docs/features/CREDIT_SYSTEM.md](docs/features/CREDIT_SYSTEM.md) |
| Browser extension | [docs/deployment/EXTENSION.md](docs/deployment/EXTENSION.md) |
| How the product works | [compareintel.com/how-it-works](https://compareintel.com/how-it-works) |
| Agents working in this repo | [AGENTS.md](AGENTS.md) |
| Documentation audit | [docs/DOCS_AUDIT.md](docs/DOCS_AUDIT.md) |

## Acknowledgements

This project is tested with BrowserStack.

Cross-browser testing uses [BrowserStack](https://www.browserstack.com).

## License

[GNU Affero General Public License v3.0 or later](LICENSE) (`AGPL-3.0-or-later`).
