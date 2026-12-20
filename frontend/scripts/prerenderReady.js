/**
 * DOM predicate for prerender. Playwright serializes this function into the
 * page, so it must only touch `document` and its argument.
 *
 * `networkidle` is the wrong signal: it waits until every connection is quiet,
 * including /api (refused during the Docker build), Google Fonts, hero videos,
 * and the service worker. SEO markup is ready when the document title and
 * canonical match the route. The visible h1 only has to exist: a few pages
 * render a heading that is not the catalog string (for example /how-it-works).
 * The homepage also waits until the models request has settled and the welcome
 * portal has mounted, so the snapshot matches the previous offline HTML after
 * that portal is stripped.
 */

export function canonicalUrlForPath(path) {
  if (!path || path === '/') return 'https://compareintel.com/'
  const normalized = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path
  return `https://compareintel.com${normalized}`
}

export function isPrerenderDomReady(expected) {
  const root = document.documentElement
  if (!root || root.classList.contains('preload')) return false

  const title = document.title || ''
  if (expected.title && title !== expected.title) return false

  const h1 = document.querySelector('h1')
  const h1Text = ((h1 && h1.textContent) || '').replace(/\s+/g, ' ').trim()
  // Catalog h1 and the rendered heading diverge on a few routes. Any heading
  // means React has committed the page; title and canonical identify the route.
  if (!h1Text) return false

  if (expected.canonical) {
    const link = document.querySelector('link[rel="canonical"]')
    const href = (link && link.getAttribute('href')) || ''
    if (href !== expected.canonical) return false
  }

  if (expected.home) {
    if (document.querySelector('.loading-message')) return false
    const bodyText = (document.body && document.body.textContent) || ''
    const modelsReady =
      bodyText.includes('No models available') ||
      !!document.querySelector('.models-selection-layout')
    if (!modelsReady) return false
    if (!document.querySelector('.tutorial-welcome-backdrop')) return false
    if (!root.hasAttribute('data-onboarding-tutorial-active')) return false
  }

  return true
}
