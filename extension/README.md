# Browser extension

Chrome side panel and Firefox sidebar. Build and store steps: [docs/deployment/EXTENSION.md](../docs/deployment/EXTENSION.md).

From the repo root (`package.json` workspaces):

```bash
npm run extension:dev
npm run extension:build
```

From this directory, `npm test` runs Vitest (`package.json` script `test`).
