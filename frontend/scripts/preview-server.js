import express from 'express'
import compression from 'compression'
import { createProxyMiddleware } from 'http-proxy-middleware'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import { readFileSync, existsSync } from 'fs'

import { getPathAliases, getPublicPaths } from './loadPublicPages.js'
import { prerenderApiMiddleware } from './prerenderApiStub.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const app = express()
const PORT = process.env.PORT || 4173
const BACKEND_URL = process.env.BACKEND_URL || 'http://127.0.0.1:8000'
// Set by build-with-prerender.js. The Docker image has no API process; do not
// dial it. `npm run preview` (local preview and prerender E2E) still proxies.
const PRERENDER_BUILD = process.env.PRERENDER_BUILD === '1' || process.env.PRERENDER_BUILD === 'true'

// Match nginx prod config: 11 min for extended AI comparisons (SSE streaming)
const PROXY_TIMEOUT_MS = 11 * 60 * 1000

if (PRERENDER_BUILD) {
  console.log('Prerender build: /api is answered locally (backend is not contacted)')
  app.use(prerenderApiMiddleware)
} else {
  // Proxy /api requests to backend (matches Vite dev server behavior)
  // pathFilter ensures full path /api/* is forwarded (app.use('/api', ...) would strip)
  app.use(
    createProxyMiddleware({
      pathFilter: '/api',
      target: BACKEND_URL,
      changeOrigin: true,
      proxyTimeout: PROXY_TIMEOUT_MS,
      cookieDomainRewrite: { '*': '' },
      onProxyRes: (proxyRes) => {
        const cookies = proxyRes.headers['set-cookie']
        if (cookies) {
          proxyRes.headers['set-cookie'] = cookies.map((c) =>
            c.replace(/;\s*Secure/gi, '')
          )
        }
      },
      on: {
        error: (err, req, res) => {
          console.error('[Proxy] Backend unreachable:', err.message)
          if (res && !res.headersSent && typeof res.writeHead === 'function') {
            res.writeHead(502, { 'Content-Type': 'application/json' })
            res.end(
              JSON.stringify({
                detail: 'Backend unavailable. Ensure the backend is running (python3 -m uvicorn app.main:app --port 8000)',
              })
            )
          }
        },
      },
    })
  )
}

// Enable compression for all responses
app.use(compression({
  filter: (req, res) => {
    // Compress all text-based responses
    if (req.headers['x-no-compression']) {
      return false
    }
    return compression.filter(req, res)
  },
  level: 6, // Compression level (0-9, 6 is a good balance)
  threshold: 1024, // Only compress responses larger than 1KB
}))

// Alias URLs (for example /privacy) redirect before static files so a stale
// prerender cannot be served in place of the canonical page.
const PATH_ALIASES = getPathAliases()
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next()
  const normalized =
    req.path.length > 1 && req.path.endsWith('/') ? req.path.slice(0, -1) : req.path
  const target = PATH_ALIASES.get(normalized)
  if (!target || target === normalized) return next()
  res.redirect(301, target)
})

// Serve static files from dist directory
const distPath = join(__dirname, '..', 'dist')
app.use(express.static(distPath))

// Known public routes from the shared page list (static + generated model pages)
const PUBLIC_ROUTES = getPublicPaths()
// Documents the SPA serves that are not prerendered marketing pages.
const SPA_DOCUMENT_ROUTES = new Set(['/admin', '/reset-password', '/terms'])
const NOT_FOUND_PRERENDER_PATH = '/__prerender-not-found'

// SPA fallback with 404 handling
app.get('/{*splat}', (req, res) => {
  try {
    const path = req.path

    // Build-only URL. prerender.js captures the React not-found view from it.
    // Production nginx does not allow this path, so a direct request 404s.
    if (path === NOT_FOUND_PRERENDER_PATH) {
      const indexHtml = readFileSync(join(distPath, 'index.html'), 'utf-8')
      res.setHeader('Content-Type', 'text/html')
      res.send(indexHtml)
      return
    }

    const isKnownRoute =
      PUBLIC_ROUTES.includes(path) ||
      SPA_DOCUMENT_ROUTES.has(path) ||
      /^\/c\/[A-Za-z0-9]+$/.test(path)
    
    if (isKnownRoute) {
      // Serve the appropriate prerendered HTML or index.html
      let htmlPath
      if (path === '/') {
        htmlPath = join(distPath, 'index.html')
      } else if (SPA_DOCUMENT_ROUTES.has(path)) {
        const shellPath = join(distPath, path.slice(1), 'index.html')
        htmlPath = existsSync(shellPath) ? shellPath : join(distPath, 'index.html')
      } else {
        // Try to serve prerendered HTML
        const pagePath = join(distPath, path.slice(1), 'index.html')
        htmlPath = existsSync(pagePath) ? pagePath : join(distPath, 'index.html')
      }
      
      const indexHtml = readFileSync(htmlPath, 'utf-8')
      res.setHeader('Content-Type', 'text/html')
      res.send(indexHtml)
    } else {
      // Unknown route - serve 404.html with 404 status
      const notFoundPath = join(distPath, '404.html')
      if (existsSync(notFoundPath)) {
        const notFoundHtml = readFileSync(notFoundPath, 'utf-8')
        res.status(404)
        res.setHeader('Content-Type', 'text/html')
        res.send(notFoundHtml)
      } else {
        // Fallback if 404.html doesn't exist
        res.status(404)
        res.setHeader('Content-Type', 'text/html')
        res.send('<h1>404 - Page Not Found</h1>')
      }
    }
  } catch (error) {
    console.error('Error serving page:', error)
    res.status(500).send('Internal Server Error')
  }
})

app.listen(PORT, () => {
  console.log(`\n${'='.repeat(60)}`)
  console.log(`✨ Preview server running at http://localhost:${PORT}`)
  console.log(
    PRERENDER_BUILD ? '   API: local prerender stub (no backend)' : `   API proxy: ${BACKEND_URL}`
  )
  console.log(`${'='.repeat(60)}\n`)
  if (!PRERENDER_BUILD) {
    console.log('💡 Tip: Ensure the backend is running:')
    console.log('   python3 -m uvicorn app.main:app --port 8000\n')
  }
})
