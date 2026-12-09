import { expect, test, type Page } from '@playwright/test'

/**
 * The hero pricing line is portaled onto .hero-section above .hero-content.
 * On a height-locked phone the open saved-selections panel grows into that
 * line. The line must paint underneath the panel.
 */

const MOCK_MODELS = {
  Anthropic: [
    {
      id: 'anthropic/claude-sonnet-5.5',
      name: 'Claude Sonnet 5.5',
      provider: 'Anthropic',
      available: true,
      tier_access: 'unregistered',
      supports_image_generation: false,
      supports_temperature: true,
      supports_vision: false,
    },
  ],
  OpenAI: [
    {
      id: 'openai/gpt-5.2',
      name: 'GPT 5.2',
      provider: 'OpenAI',
      available: true,
      tier_access: 'unregistered',
      supports_image_generation: false,
      supports_temperature: true,
      supports_vision: false,
    },
  ],
}

const MOCK_MODELS_RESPONSE = {
  models: Object.values(MOCK_MODELS).flat(),
  models_by_provider: MOCK_MODELS,
  user_tier: 'unregistered',
  is_trial_active: false,
}

async function installAnonymousHome(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('compareintel_tutorial_completed', 'true')
    localStorage.setItem('compareintel_welcome_dont_show_again', 'true')
  })
  await page.route('**/*', route => {
    const { pathname } = new URL(route.request().url())
    if (!pathname.startsWith('/api/')) return route.continue()
    if (pathname.startsWith('/api/models')) {
      return route.fulfill({ json: MOCK_MODELS_RESPONSE })
    }
    if (pathname.startsWith('/api/auth/me')) {
      return route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: '{"detail":"Not authenticated"}',
      })
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  })
}

async function openSavedSelections(page: Page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(page.getByText('Starter Selection', { exact: true }).first()).toBeVisible({
    timeout: 20000,
  })
  const trigger = page.getByTestId('saved-selections-trigger').filter({ visible: true }).first()
  await trigger.evaluate((el: HTMLElement) => {
    ;(el as HTMLButtonElement).click()
  })
  await expect(page.getByTestId('saved-selections-dropdown')).toBeVisible()
}

/** Topmost element at the model-name row must be the panel, never the pricing line. */
async function pricingLineCoversSelectionRow(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const panel = document.querySelector('.saved-selections-dropdown')
    const row = panel?.querySelector('.saved-selection-meta')
    const line = document.querySelector('.hero-section > .hero-pricing-line')
    if (
      !(panel instanceof HTMLElement) ||
      !(row instanceof HTMLElement) ||
      !(line instanceof HTMLElement)
    ) {
      return true
    }
    const rowBox = row.getBoundingClientRect()
    const lineBox = line.getBoundingClientRect()
    const overlaps = rowBox.bottom > lineBox.top && rowBox.top < lineBox.bottom
    if (!overlaps) return false
    const x = Math.min(Math.max(rowBox.left + 24, lineBox.left + 8), lineBox.right - 8)
    const y = Math.min(rowBox.bottom, lineBox.bottom) - 4
    const stack = document.elementsFromPoint(x, y)
    const lineIndex = stack.findIndex(el => el === line || line.contains(el))
    const panelIndex = stack.findIndex(el => panel.contains(el))
    return lineIndex !== -1 && (panelIndex === -1 || lineIndex < panelIndex)
  })
}

test.describe('Saved selections dropdown stacking', () => {
  test.beforeEach(async ({ page }) => {
    await installAnonymousHome(page)
  })

  test('open panel paints above the hero pricing line on a short phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 760 })
    await openSavedSelections(page)

    const pricing = page.locator('.hero-section > .hero-pricing-line')
    await expect(pricing).toBeVisible()
    await expect(pricing).toHaveCSS('z-index', '3')
    const geometry = await page.evaluate(() => {
      const row = document.querySelector('.saved-selection-meta')?.getBoundingClientRect()
      const line = document
        .querySelector('.hero-section > .hero-pricing-line')
        ?.getBoundingClientRect()
      if (!row || !line) return { rowHeight: 0, overlap: 0 }
      return {
        rowHeight: row.height,
        overlap: Math.min(row.bottom, line.bottom) - Math.max(row.top, line.top),
      }
    })
    expect(geometry.rowHeight).toBeGreaterThan(10)
    expect(geometry.overlap).toBeGreaterThan(8)
    expect(await pricingLineCoversSelectionRow(page)).toBe(false)

    const trigger = page.getByTestId('saved-selections-trigger').filter({ visible: true }).first()
    await trigger.evaluate((el: HTMLElement) => {
      ;(el as HTMLButtonElement).click()
    })
    await expect(page.getByTestId('saved-selections-dropdown')).toBeHidden()
    await expect(pricing).toHaveCSS('z-index', '10')
  })

  test('open panel stays above the pricing line at 390x844 and on desktop', async ({ page }) => {
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(viewport)
      await openSavedSelections(page)
      await expect(page.locator('.hero-section > .hero-pricing-line')).toBeVisible()
      await expect(page.locator('.saved-selection-meta').first()).toBeVisible()
      expect(await pricingLineCoversSelectionRow(page)).toBe(false)
    }
  })
})
