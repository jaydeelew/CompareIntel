# Tooling Setup

CompareIntel uses modern development tooling for code quality and consistency.

## Frontend

### ESLint
- Configuration: `frontend/eslint.config.js` (flat config format)
- TypeScript support via `typescript-eslint`
- React hooks linting
- Import ordering

Run these from `frontend/`:

```bash
npm run lint          # Check for errors
npm run lint:fix      # Auto-fix errors
```

### Prettier
- Configuration: `frontend/.prettierrc.json`
- Format-on-save enabled in VS Code

Run these from `frontend/`:

```bash
npm run format        # Format all files
npm run format:check  # Check formatting
```

### TypeScript
- Strict mode enabled
- Configuration: `frontend/tsconfig.app.json`

`npm run type-check` runs `tsc --noEmit`. The solution config is `frontend/tsconfig.json`, which references `frontend/tsconfig.app.json`. Run it from `frontend/`.

### Husky

The commit hook is Husky (`.husky/pre-commit`), installed by `npm install` at the repo root. It runs `backend/scripts/lint-staged.sh` on staged Python (`ruff check --fix`, `ruff format`, `mypy app --ignore-missing-imports`) and `frontend/.lintstagedrc.json` on staged frontend files (ESLint `--fix` and Prettier).

## Backend

### Ruff
Fast Python linter (replaces flake8, isort).
- Configuration: `backend/pyproject.toml`

From `backend/`:

```bash
ruff check .          # Check for errors
ruff check --fix .    # Auto-fix errors
ruff format .         # Format code
```

`./check-ci.sh` checks formatting with `ruff format --check`. `black` is still listed in `backend/requirements-dev.txt`. CI does not run it.

### mypy
Static type checker.
- Configuration: `backend/pyproject.toml`

From `backend/`, the same command as `./check-ci.sh`:

```bash
mypy app --ignore-missing-imports
```

### pre-commit framework

`.pre-commit-config.yaml` at the repo root defines Ruff and mypy hooks for the [pre-commit](https://pre-commit.com) framework. The hook Git actually runs after `npm install` is Husky, described above.

## Initial Setup

Frontend:
```bash
cd frontend && npm install
```

Backend:
```bash
cd backend
python3 -m venv venv && source venv/bin/activate
pip install -r requirements-dev.txt
```

Husky comes from `npm install` at the repo root, not from this pip install.

## VS Code Integration

Format-on-save is configured in `frontend/.vscode/settings.json` for automatic formatting of TypeScript and JSON files.
