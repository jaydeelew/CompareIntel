# Backend

FastAPI application in `app/`. Routes are `app/routers/` (mounted at `/api` and `/api/v1` from `app/main.py`).

Setup, tests, and pull requests: [CONTRIBUTING.md](../CONTRIBUTING.md). Shortest path to a running API: [docs/development/QUICKSTART.md](../docs/development/QUICKSTART.md).

From this directory, with the virtualenv active:

```bash
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
pytest tests/unit/
```

Schema changes: [migrations/README.md](migrations/README.md).
