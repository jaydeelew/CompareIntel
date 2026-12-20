/**
 * Prerender must finish without a backend. Run via node --test, and from
 * src/__tests__/prerenderNoBackend.test.ts so vitest/CI picks it up.
 */

import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import express from 'express'

import {
  PRERENDER_API_BODY,
  PRERENDER_API_STATUS,
  isApiPath,
  prerenderApiMiddleware,
} from './prerenderApiStub.js'
import { canonicalUrlForPath, isPrerenderDomReady } from './prerenderReady.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

test('api stub answers immediately and does not require port 8000', async () => {
  assert.equal(isApiPath('/api/auth/me'), true)
  assert.equal(isApiPath('/api/rate-limit-status?fingerprint=abc'), true)
  assert.equal(isApiPath('/compare/claude-opus-5-vs-gpt-5-5'), false)

  const app = express()
  app.use(prerenderApiMiddleware)
  app.get('/health', (_req, res) => {
    res.send('ok')
  })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0

  try {
    const started = Date.now()
    const auth = await fetch(`http://127.0.0.1:${port}/api/auth/me`)
    const elapsed = Date.now() - started
    assert.equal(auth.status, PRERENDER_API_STATUS)
    assert.deepEqual(await auth.json(), PRERENDER_API_BODY)
    assert.ok(elapsed < 500, `api stub took ${elapsed}ms`)

    const models = await fetch(`http://127.0.0.1:${port}/api/models`)
    assert.equal(models.status, 502)

    const health = await fetch(`http://127.0.0.1:${port}/health`)
    assert.equal(await health.text(), 'ok')
  } finally {
    server.close()
    await once(server, 'close')
  }
})

function installDocument({ title, h1, canonical, body, preload, onboarding }) {
  const elements = []
  const h1El = h1 ? { textContent: h1 } : null
  const canonicalEl = canonical ? { getAttribute: () => canonical } : null
  const queries = {
    h1: h1El,
    'link[rel="canonical"]': canonicalEl,
    '.loading-message': body.includes('loading-message') ? {} : null,
    '.models-selection-layout': body.includes('models-selection-layout') ? {} : null,
    '.tutorial-welcome-backdrop': body.includes('tutorial-welcome-backdrop') ? {} : null,
  }
  elements.push(body)
  globalThis.document = {
    title,
    documentElement: {
      classList: { contains: name => preload && name === 'preload' },
      hasAttribute: name => onboarding && name === 'data-onboarding-tutorial-active',
    },
    body: { textContent: body },
    querySelector: selector => queries[selector] ?? null,
  }
}

test('dom ready requires SEO tags and does not treat a loading homepage as done', () => {
  const canonical = canonicalUrlForPath('/compare/claude-opus-5-vs-gpt-5-5')
  assert.equal(canonical, 'https://compareintel.com/compare/claude-opus-5-vs-gpt-5-5')
  assert.equal(canonicalUrlForPath('/'), 'https://compareintel.com/')

  installDocument({
    title: 'Claude Opus 5 vs GPT-5.5: side-by-side comparison | CompareIntel',
    h1: 'Claude Opus 5 vs GPT-5.5',
    canonical,
    body: 'Claude Opus 5 vs GPT-5.5',
    preload: false,
    onboarding: false,
  })
  const compareExpected = {
    title: 'Claude Opus 5 vs GPT-5.5: side-by-side comparison | CompareIntel',
    h1: 'Claude Opus 5 vs GPT-5.5',
    canonical,
    home: false,
  }
  assert.equal(isPrerenderDomReady(compareExpected), true)

  installDocument({
    title: 'How It Works - CompareIntel',
    h1: 'How CompareIntel Works',
    canonical: 'https://compareintel.com/how-it-works',
    body: 'How CompareIntel Works',
    preload: false,
    onboarding: false,
  })
  assert.equal(
    isPrerenderDomReady({
      title: 'How It Works - CompareIntel',
      h1: 'How It Works',
      canonical: 'https://compareintel.com/how-it-works',
      home: false,
    }),
    true
  )

  installDocument({
    title: 'CompareIntel - Compare AI & Image Models Side-by-Side | Free',
    h1: 'Compare AI Language and Image Models Side by Side',
    canonical: 'https://compareintel.com/',
    body: 'loading-message Loading available models',
    preload: false,
    onboarding: false,
  })
  const home = {
    title: 'CompareIntel - Compare AI & Image Models Side-by-Side | Free',
    h1: 'Compare AI Language and Image Models Side by Side',
    canonical: 'https://compareintel.com/',
    home: true,
  }
  assert.equal(isPrerenderDomReady(home), false)

  installDocument({
    title: home.title,
    h1: home.h1,
    canonical: home.canonical,
    body: 'No models available tutorial-welcome-backdrop',
    preload: false,
    onboarding: true,
  })
  assert.equal(isPrerenderDomReady(home), true)

  installDocument({
    title: home.title,
    h1: home.h1,
    canonical: home.canonical,
    body: 'No models available tutorial-welcome-backdrop',
    preload: true,
    onboarding: true,
  })
  assert.equal(isPrerenderDomReady(home), false)
})

test('prerender script does not wait for networkidle or a fixed one second delay', () => {
  const src = readFileSync(join(__dirname, 'prerender.js'), 'utf8')
  assert.equal(/waitUntil:\s*['"]networkidle['"]/.test(src), false)
  assert.equal(/waitForTimeout\(\s*1000\s*\)/.test(src), false)
  assert.equal(/waitUntil:\s*['"]domcontentloaded['"]/.test(src), true)
  assert.equal(src.includes('isPrerenderDomReady'), true)
  assert.equal(src.includes('PRERENDER_API_STATUS'), true)

  const build = readFileSync(join(__dirname, 'build-with-prerender.js'), 'utf8')
  assert.equal(build.includes("PRERENDER_BUILD: '1'"), true)
})
