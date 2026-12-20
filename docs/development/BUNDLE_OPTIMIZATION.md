# Bundle optimization

How the frontend build splits chunks and how CI rejects a bundle that grew past the limits in `frontend/scripts/check-bundle-size.js`.

Run the commands from `frontend/`.

## Limits (gzipped)

From `LIMITS` in `frontend/scripts/check-bundle-size.js`:

| Check | Limit | What it counts |
| --- | --- | --- |
| Largest entry chunk | 200 KB | The largest `index` / `main` / `app` file |
| Initial load total | 480 KB | Sum of JS chunks that are not on the lazy-name list |
| Individual chunk | 100 KB | Non-lazy chunks, except `vendor*` and `app-main`, which may be up to 200 KB |

Lazy names (PDF export, KaTeX, Mermaid, Sentry, admin, pages, tutorial, share mount, and the other patterns in that file) are excluded from the initial total. The script prints them when they exceed 100 KB and does not fail the build for that.

`PERFORMANCE_BUDGETS.BUNDLE_SIZE` in `frontend/src/utils/performance.ts` is only the 200 KB figure. The checker above is what CI enforces. The older "500 KB total" line was the previous cap. The script is 480 KB.

## Commands

Analyze (typecheck, Vite build, write `frontend/dist/stats.html`). The visualizer is configured with `open: false`, so it does not launch a browser. `npm run build` is a different script (`scripts/build-with-prerender.js`).

```bash
npm run build:analyze
```

Check a build that is already in `dist/`:

```bash
npm run build
npm run bundle:size
```

`build:analyze` skips the visualizer when `COMPAREINTEL_LOW_MEMORY_BUILD=1`, which is how the production image build avoids holding a second copy of the chunk graph.

## Chunks

`manualChunks` in `frontend/vite.config.ts` splits `node_modules` into:

- `vendor-react` — `react`, `react-dom`, `scheduler`, `react-router`, `react-router-dom`
- `vendor-katex`
- `vendor-icons` — `lucide-react`
- `vendor-sentry`, `vendor-mermaid`, `vendor-files` (pdf.js, mammoth), `vendor-export` (html2canvas, jspdf, html-to-image), `vendor-vitals`, `vendor-pwa` (workbox), `vendor-heic`, `vendor-mailcheck`
- `vendor` — everything else from `node_modules`

App chunks include `app-main` (`App.tsx`), `help-me-choose-data`, and `pages` (files under `src/components/pages/`). `LatexRenderer` is left to the normal lazy import so it shares the app's React copy.

Nginx serves gzip (`gzip on` in `nginx/nginx.ssl.conf` and `nginx/nginx.prod.conf`). The visualizer also reports a brotli size. The nginx configs do not enable brotli.

## Dependencies that are still here

- `html2canvas` and `jspdf` are dependencies. `frontend/src/utils/export.ts` imports them for PDF export. They land in the lazy `vendor-export` chunk. Screenshot copy uses `html-to-image` (`frontend/src/hooks/useScreenshotCopy.ts`). The old note that html2canvas was removed is wrong.
- `prismjs` is not an npm dependency. Highlighting loads Prism from cdnjs in `frontend/src/utils/prismLoader.ts`.

Prefer named imports. A `import * as Icons from 'lucide-react'` pulls in more than a named import. Heavy UI (pages, KaTeX, export) is already loaded with dynamic `import()`.

## CI

`.github/workflows/ci.yml` ignores docs-only changes, so a markdown-only pull request does not start the workflow. When CI does run, the `frontend-build` job runs only if frontend paths changed or the workflow was started by hand.

That job:

1. Runs `npm run build` with `SKIP_PRERENDER=true`.
2. Runs `npm run bundle:size`.
3. Uploads the `frontend-dist` artifact and a `bundle-analysis` artifact (`frontend/dist/stats.html`).
4. Comments on the pull request with the bundle-size result.

## If a limit fails

The script prints the usual levers: dynamic import, drop an unused dependency, split a large feature. `npm run build:analyze` then `dist/stats.html` shows which module is heavy.

Route-level page components already share the `pages` chunk. The service worker is the Vite PWA plugin (`vendor-pwa`), not a follow-up task.

**Checked:** December 2026, against `frontend/scripts/check-bundle-size.js`, `frontend/vite.config.ts`, and `.github/workflows/ci.yml`.
