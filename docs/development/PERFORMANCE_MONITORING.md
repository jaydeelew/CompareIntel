# Performance monitoring

Web Vitals, custom markers, and the budgets the frontend code actually applies. Bundle limits that CI enforces are in [BUNDLE_OPTIMIZATION.md](./BUNDLE_OPTIMIZATION.md).

Modules:

- `frontend/src/utils/performance.ts` — budgets, `initWebVitals`, `PerformanceMarker`, `checkPerformanceBudgets`, `getPerformanceSummary`
- `frontend/src/hooks/usePerformance.ts` — optional React wrappers
- `frontend/src/services/api/client.ts` — marks each HTTP call
- `frontend/src/main.tsx` — calls `initWebVitals` at startup

There is no `@/` import alias. Import these with a relative path from the file you are in, the same way `main.tsx` imports `./utils/performance`.

## Web Vitals

`initWebVitals` subscribes to LCP, CLS, FCP, TTFB, and INP from the `web-vitals` package. FID is not subscribed. `PERFORMANCE_BUDGETS.FID` is still in the constants object and is unused.

Ratings come from `getRating`: good when the value is at or under the threshold, needs-improvement up to 1.5× that threshold, and poor above that. These are the app's bands. They are tighter than Google's published "needs improvement" cutoffs for CLS, FCP, TTFB, and INP.

| Metric | Threshold (good) | Needs improvement | Poor |
| --- | --- | --- | --- |
| LCP | ≤ 2.5 s | ≤ 3.75 s | > 3.75 s |
| CLS | ≤ 0.1 | ≤ 0.15 | > 0.15 |
| FCP | ≤ 1.8 s | ≤ 2.7 s | > 2.7 s |
| TTFB | ≤ 800 ms | ≤ 1.2 s | > 1.2 s |
| INP | ≤ 200 ms | ≤ 300 ms | > 300 ms |

In development, each metric is logged through the app logger at debug level, with a rating emoji. A production build POSTs the metric only when `VITE_PERFORMANCE_ENDPOINT` is set, the build is not a preview, and Vite is not in dev mode (`isAnalyticsEnabled` in `frontend/src/config/deployEnv.ts`). Preview builds strip that variable. This backend has no `/api/performance` route. Leave the variable unset unless you have a collector that accepts the JSON body (`name`, `value`, `rating`, `id`, `delta`, `navigationType`, `url`, `timestamp`).

```bash
VITE_PERFORMANCE_ENDPOINT=https://your-collector.example/performance
```

`your-collector.example` is a placeholder. It is not a CompareIntel host.

## Markers

```typescript
import { PerformanceMarker } from '../utils/performance'

PerformanceMarker.start('my-operation')
const duration = PerformanceMarker.end('my-operation')

const result = await PerformanceMarker.measure('api-call', async () => {
  return await fetch('/api/data')
})
```

The API client does not use the `api:GET:models` shape. Each attempt is named `api:${method}:${endpointName}:${requestId}`, plus `:attemptN` on a retry (`frontend/src/services/api/client.ts`). `measureApiRequest` in `performance.ts` uses `api:${endpoint}` and is a separate helper. The client does not call it.

`useRenderPerformance` names marks `render:${componentName}:${n}`:

```typescript
import { useRenderPerformance } from '../hooks/usePerformance'

function MyComponent() {
  const { measureRender } = useRenderPerformance('MyComponent')
  measureRender(() => {
    // work to time
  })
}
```

`useAsyncPerformance(name).measure(fn)` delegates to `PerformanceMarker.measure`. `useWebVitals` and `usePerformanceTracking` call `initWebVitals` again. `main.tsx` already does that once, so those hooks are optional and will register another listener.

## Budgets

Runtime constants in `PERFORMANCE_BUDGETS`:

- LCP 2500 ms, CLS 0.1, FCP 1800 ms, TTFB 800 ms, INP 200 ms
- `BUNDLE_SIZE` 200 KB (the constant only; CI uses the script in the bundle guide)
- `INITIAL_LOAD` 3000 ms

`checkPerformanceBudgets()` reads navigation timing (TTFB, DOMContentLoaded, load) and FCP from paint entries. It does not score LCP, CLS, or INP. Those stay on the Web Vitals subscription.

```typescript
import { checkPerformanceBudgets, getPerformanceSummary } from '../utils/performance'

const { passed, metrics } = checkPerformanceBudgets()
const summary = getPerformanceSummary()
```

`getPerformanceSummary()` returns navigation, paint, and resource entries from the Performance API.

Gzip bundle gates (200 KB entry, 480 KB initial total, 100 KB per ordinary chunk) are in [BUNDLE_OPTIMIZATION.md](./BUNDLE_OPTIMIZATION.md). `npm run build:analyze` writes `frontend/dist/stats.html`.

## Related code

- [BUNDLE_OPTIMIZATION.md](./BUNDLE_OPTIMIZATION.md)
- `frontend/src/services/api/client.ts`
- `frontend/src/main.tsx`
