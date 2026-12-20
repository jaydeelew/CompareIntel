# Quick Start Guide

Minimal "clone → install → run → first comparison" guide for CompareIntel.

**For detailed configuration (env vars, email, reCAPTCHA), see [ENVIRONMENT_SETUP.md](ENVIRONMENT_SETUP.md).**

---

## Prerequisites

- **Node.js 24** (`.nvmrc`; CI `NODE_VERSION` is 24)
- **Python 3.11** (CI `PYTHON_VERSION`). `backend/requirements.txt` was compiled with Python 3.12

---

## 1. Clone and Install

```bash
git clone https://github.com/jaydeelew/CompareIntel.git
cd CompareIntel

# Backend
cd backend
python3 -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r requirements-dev.txt

# Frontend
cd ../frontend
npm install

# Repo root: Husky commit hooks and the npm workspaces
cd ..
npm install
```

---

## 2. Configure Environment

```bash
cd backend
cp .env.example .env
```

Edit `backend/.env` and set:

| Variable | Required | Get it |
|----------|----------|--------|
| `SECRET_KEY` | Yes | `python3 -c "import secrets; print(secrets.token_urlsafe(32))"` |
| `OPENROUTER_API_KEY` | Yes | [openrouter.ai/keys](https://openrouter.ai/keys) |

Local development uses SQLite (`database_url` in `backend/app/config/settings.py`). The app creates tables on startup. For PostgreSQL, from `backend/` run `alembic upgrade head`. See [../../backend/migrations/README.md](../../backend/migrations/README.md).

---

## 3. Run

**Terminal 1 — Backend:**
```bash
cd backend && source venv/bin/activate && uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

**Terminal 2 — Frontend:**
```bash
cd frontend && npm run dev
```

Open **http://localhost:5173**

### Verdict panel (dev server only)

The comparison **Verdict** logo, favorites, and `/verdict-methodology` are on while you use `npm run dev`. Production builds and Cloudflare Pages preview builds never show them. There is no build-time environment override.

---

## 4. First Comparison

1. Enter a prompt (e.g. "Explain recursion in three sentences")
2. Select one or more models from the provider dropdowns
3. Click **Compare**
4. View streaming results side-by-side

You can run a comparison without an account (50 credits/day in `DAILY_CREDIT_LIMITS`). A free account has 100 credits/day. Those numbers live in `backend/app/config/constants.py`.

---

## Optional: Docker

```bash
docker compose up -d
```

Access at **http://localhost:8080** (via Nginx). Ensure `backend/.env` is configured.

---

## Next Steps

- [ENVIRONMENT_SETUP.md](ENVIRONMENT_SETUP.md) — Full env variable reference
- [../../CONTRIBUTING.md](../../CONTRIBUTING.md) — Tests, `./check-ci.sh`, and pull requests
- [WORKFLOW.md](WORKFLOW.md) — Dev environments, deployment
- [../README.md](../README.md) — Map of the docs folder
