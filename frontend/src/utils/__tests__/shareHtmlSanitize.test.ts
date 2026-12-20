/**
 * Public share HTML: link schemes and sanitization.
 */
import { describe, expect, it } from 'vitest'

import { isSafeShareHref, sanitizeShareHtml, SHARE_LINK_REL } from '../shareHtmlSanitize'

describe('isSafeShareHref', () => {
  it('allows http, https, mailto, and in-page fragments', () => {
    expect(isSafeShareHref('https://example.com/guide')).toBe(true)
    expect(isSafeShareHref('http://example.com/guide')).toBe(true)
    expect(isSafeShareHref('mailto:person@example.com')).toBe(true)
    expect(isSafeShareHref('#fn-1')).toBe(true)
  })

  it('rejects javascript, data, protocol-relative, and relative URLs', () => {
    expect(isSafeShareHref('javascript:alert(1)')).toBe(false)
    expect(isSafeShareHref('JavaScript:alert(1)')).toBe(false)
    expect(isSafeShareHref('java\nscript:alert(1)')).toBe(false)
    expect(isSafeShareHref(' javascript:alert(1)')).toBe(false)
    expect(isSafeShareHref('data:text/html,hi')).toBe(false)
    expect(isSafeShareHref('//evil.example/phish')).toBe(false)
    expect(isSafeShareHref('/internal')).toBe(false)
    expect(isSafeShareHref('#javascript:alert(1)')).toBe(false)
  })
})

describe('sanitizeShareHtml', () => {
  it('keeps formatting and rewrites http(s) and mailto anchors', () => {
    const html = sanitizeShareHtml(
      [
        '<p>See <strong>docs</strong> and <a href="https://example.com/guide">the guide</a>.</p>',
        '<p><a href="http://example.com/plain">plain</a></p>',
        '<p><a href="mailto:person@example.com">email</a></p>',
        '<p><a href="#fn-1">note</a></p>',
      ].join('')
    )
    const doc = new DOMParser().parseFromString(html, 'text/html')
    expect(doc.querySelector('strong')?.textContent).toBe('docs')

    const https = doc.querySelector('a[href="https://example.com/guide"]')
    expect(https?.getAttribute('target')).toBe('_blank')
    expect(https?.getAttribute('rel')).toBe(SHARE_LINK_REL)

    const http = doc.querySelector('a[href="http://example.com/plain"]')
    expect(http?.getAttribute('rel')).toBe(SHARE_LINK_REL)
    expect(http?.getAttribute('target')).toBe('_blank')

    const mail = doc.querySelector('a[href="mailto:person@example.com"]')
    expect(mail?.getAttribute('rel')).toBe(SHARE_LINK_REL)
    expect(mail?.getAttribute('target')).toBe('_blank')

    const fragment = doc.querySelector('a[href="#fn-1"]')
    expect(fragment).not.toBeNull()
    expect(fragment?.getAttribute('target')).toBeNull()
  })

  it('unwraps javascript and data links and strips active content', () => {
    const html = sanitizeShareHtml(
      [
        '<a href="javascript:alert(1)">bad</a>',
        '<a href="JavaScript:alert(1)">also bad</a>',
        '<a href="data:text/html,hi">data</a>',
        '<script>alert(1)</script>',
        '<img src="x" onerror="alert(1)">',
        '<p onclick="alert(1)">kept</p>',
        '<iframe src="https://evil.example"></iframe>',
      ].join('')
    )
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const hrefs = [...doc.querySelectorAll('a')].map(anchor => anchor.getAttribute('href') ?? '')
    expect(hrefs.some(href => href.toLowerCase().startsWith('javascript:'))).toBe(false)
    expect(hrefs.some(href => href.toLowerCase().startsWith('data:'))).toBe(false)
    expect(doc.body.textContent).toContain('bad')
    expect(doc.body.textContent).toContain('also bad')
    expect(doc.querySelector('script')).toBeNull()
    expect(doc.querySelector('iframe')).toBeNull()
    expect(doc.querySelector('img')).toBeNull()
    expect(doc.querySelector('p')?.getAttribute('onclick')).toBeNull()
    expect(doc.querySelector('p')?.textContent).toBe('kept')
    expect(html.toLowerCase()).not.toContain('onerror')
    expect(html.toLowerCase()).not.toContain('<script')
  })

  it('keeps https images and drops unsafe style urls', () => {
    const html = sanitizeShareHtml(
      '<img src="https://example.com/plot.png" alt="plot"><span style="background:url(javascript:alert(1))">x</span>'
    )
    const doc = new DOMParser().parseFromString(html, 'text/html')
    expect(doc.querySelector('img')?.getAttribute('src')).toBe('https://example.com/plot.png')
    expect(doc.querySelector('span')?.getAttribute('style')).toBeNull()
    expect(doc.querySelector('span')?.textContent).toBe('x')
  })
})
