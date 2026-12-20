import { afterEach, describe, expect, it, vi } from 'vitest'

describe('updatePageMeta not-found documents', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
    document.head.innerHTML = ''
    document.title = ''
  })

  function head() {
    document.head.innerHTML = [
      '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />',
      '<meta name="description" content="homepage" />',
      '<link rel="canonical" href="https://compareintel.com/" />',
      '<meta property="og:url" content="https://compareintel.com/" />',
      '<meta property="og:title" content="Home" />',
      '<meta name="twitter:url" content="https://compareintel.com/" />',
      '<meta name="twitter:title" content="Home" />',
    ].join('')
  }

  it('removes the homepage canonical and sets noindex for unknown paths', async () => {
    vi.stubEnv('VITE_DEPLOY_ENV', 'production')
    head()
    const { updatePageMeta, isNotFoundPath } = await import('../pageMeta')

    expect(isNotFoundPath('/models/does-not-exist')).toBe(true)
    expect(isNotFoundPath('/compare/not-a-real-pair')).toBe(true)
    expect(isNotFoundPath('/compare/claude-opus-5-vs-gpt-5-5')).toBe(false)
    expect(isNotFoundPath('/compare')).toBe(false)
    expect(isNotFoundPath('/random-page')).toBe(true)
    expect(isNotFoundPath('/privacy')).toBe(false)
    expect(isNotFoundPath('/reset-password')).toBe(false)
    expect(isNotFoundPath('/')).toBe(false)

    updatePageMeta('/compare/not-a-real-pair')

    expect(document.title).toBe('404 - Page Not Found - CompareIntel')
    expect(document.querySelector('link[rel="canonical"]')).toBeNull()

    head()
    updatePageMeta('/models/does-not-exist')

    expect(document.title).toBe('404 - Page Not Found - CompareIntel')
    expect(document.querySelector('link[rel="canonical"]')).toBeNull()
    expect(document.querySelector('meta[property="og:url"]')).toBeNull()
    expect(document.querySelector('meta[name="twitter:url"]')).toBeNull()
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, nofollow'
    )
    expect(document.querySelector('meta[name="googlebot"]')?.getAttribute('content')).toBe(
      'noindex, nofollow'
    )
  })

  it('sets a self canonical and social tags for a compare page', async () => {
    vi.stubEnv('VITE_DEPLOY_ENV', 'production')
    head()
    const { updatePageMeta } = await import('../pageMeta')

    updatePageMeta('/compare/claude-opus-5-vs-gpt-5-5')

    const title = 'Claude Opus 5 vs GPT-5.5: side-by-side comparison | CompareIntel'
    const canonical = 'https://compareintel.com/compare/claude-opus-5-vs-gpt-5-5'
    expect(document.title).toBe(title)
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(canonical)
    expect(document.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(
      canonical
    )
    expect(document.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe(title)
    expect(document.querySelector('meta[name="twitter:url"]')?.getAttribute('content')).toBe(
      canonical
    )
    expect(document.querySelector('meta[name="twitter:title"]')?.getAttribute('content')).toBe(
      title
    )
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toContain(
      'Claude Opus 5'
    )
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain(
      'index, follow'
    )
  })

  it('restores an indexable canonical after leaving a not-found path', async () => {
    vi.stubEnv('VITE_DEPLOY_ENV', 'production')
    head()
    const { updatePageMeta } = await import('../pageMeta')

    updatePageMeta('/random-page')
    updatePageMeta('/about')

    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://compareintel.com/about'
    )
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain(
      'index, follow'
    )
    expect(document.querySelector('meta[name="googlebot"]')).toBeNull()
  })

  it('keeps password-reset and admin documents noindex without pointing at the homepage', async () => {
    vi.stubEnv('VITE_DEPLOY_ENV', 'production')
    head()
    const { updatePageMeta } = await import('../pageMeta')

    updatePageMeta('/reset-password')

    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://compareintel.com/reset-password'
    )
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, nofollow'
    )
  })
})
