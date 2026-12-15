/**
 * Immediate /api response used while prerendering.
 *
 * The production image runs `npm run build` with no API process. The preview
 * server's proxy otherwise dials 127.0.0.1:8000, logs ECONNREFUSED, and leaves
 * the browser request on the wire until that failure lands. This stub returns
 * the same 502 JSON the proxy used, without opening a socket, so the app
 * follows the same offline path. Prerender then snapshots the DOM instead of
 * waiting for the network to go idle.
 */

export const PRERENDER_API_STATUS = 502

export const PRERENDER_API_BODY = {
  detail:
    'Backend unavailable. Ensure the backend is running (python3 -m uvicorn app.main:app --port 8000)',
}

export function isApiPath(path) {
  const pathname = (path || '').split('?')[0]
  return pathname === '/api' || pathname.startsWith('/api/')
}

/**
 * Express middleware. Answers /api and calls next() for everything else.
 * Does not contact BACKEND_URL.
 */
export function prerenderApiMiddleware(req, res, next) {
  if (!isApiPath(req.path || req.url || '')) {
    next()
    return
  }
  res.status(PRERENDER_API_STATUS).json(PRERENDER_API_BODY)
}
