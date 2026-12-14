import { expect, test } from '@playwright/test'

test.describe('Prerendered compare pages', () => {
  test('served HTML for a flagship pair has title, canonical, specs, and JSON-LD', async ({
    request,
  }) => {
    const response = await request.get('/compare/claude-opus-5-vs-gpt-5-5')
    expect(response.status()).toBe(200)
    const html = await response.text()

    expect(html).toContain(
      '<title>Claude Opus 5 vs GPT-5.5: side-by-side comparison | CompareIntel</title>'
    )
    expect(html).toMatch(
      /<link rel="canonical" href="https:\/\/compareintel\.com\/compare\/claude-opus-5-vs-gpt-5-5"/
    )
    expect(html).toContain('property="og:url" content="https://compareintel.com/compare/claude-opus-5-vs-gpt-5-5"')
    expect(html).toContain('name="twitter:title" content="Claude Opus 5 vs GPT-5.5: side-by-side comparison | CompareIntel"')
    expect(html).toContain('Claude Opus 5 vs GPT-5.5')
    expect(html).toContain('Context window')
    expect(html).toContain('Compare them live')
    expect(html).toContain('"/models/claude-opus-5"')
    expect(html).toContain('"/models/gpt-5-5"')
    expect(html).toContain('"@type":"WebPage"')
    expect(html).toContain('"@type":"BreadcrumbList"')
  })

  test('compare index is prerendered', async ({ request }) => {
    const response = await request.get('/compare')
    expect(response.status()).toBe(200)
    const html = await response.text()
    expect(html).toContain('<title>AI Model Comparisons - CompareIntel</title>')
    expect(html).toContain('/compare/claude-opus-5-vs-gpt-5-5')
    expect(html).toContain('"@type":"ItemList"')
  })

  test('unknown compare pairs return HTTP 404', async ({ request }) => {
    const response = await request.get('/compare/not-a-real-pair')
    expect(response.status()).toBe(404)
    const html = await response.text()
    expect(html).toContain('404 - Page Not Found')
    expect(html).toContain('noindex')
  })

  test('live CTA opens the app with both models preselected', async ({ page }) => {
    await page.goto('/compare/claude-opus-5-vs-gpt-5-5')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Claude Opus 5 vs GPT-5.5')
    await expect(page.getByRole('rowheader', { name: 'Provider' })).toBeVisible()
    await page.getByRole('link', { name: 'Compare them live' }).click()
    await expect(page).toHaveURL(/models=anthropic%2Fclaude-opus-5/)
    await expect(page).toHaveURL(/openai%2Fgpt-5\.5/)
  })
})