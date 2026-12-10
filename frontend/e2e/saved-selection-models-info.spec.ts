import { expect, test, type Page } from '@playwright/test'

/**
 * Each saved selection has an info control. On a phone it opens a bottom sheet
 * titled with the selection name (not "Info"). On desktop the hover tooltip
 * uses the same name as its heading. A long name wraps inside the sheet header
 * and leaves the close button inside the viewport.
 */

const SHORT_NAME = 'Daily'
const LONG_NAME = `${'Supercalifragilistic'.repeat(3)}Selection`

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

const SEEDED_SELECTIONS = [
  {
    id: 'sel-daily',
    name: SHORT_NAME,
    modelIds: ['anthropic/claude-sonnet-5.5', 'openai/gpt-5.2'],
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
  },
  {
    id: 'sel-long',
    name: LONG_NAME,
    modelIds: ['anthropic/claude-sonnet-5.5', 'openai/gpt-5.2'],
    createdAt: '2020-01-02T00:00:00.000Z',
    updatedAt: '2020-01-02T00:00:00.000Z',
  },
]

async function installSeededHome(page: Page) {
  await page.addInitScript(selections => {
    localStorage.setItem('compareintel_tutorial_completed', 'true')
    localStorage.setItem('compareintel_welcome_dont_show_again', 'true')
    localStorage.setItem('compareintel_starter_selection_opted_out', 'true')
    localStorage.setItem('compareintel_anonymous_id', 'anon_models_info')
    localStorage.setItem(
      'compareintel_saved_model_selections_anon_models_info',
      JSON.stringify(selections)
    )
    localStorage.setItem('compareintel_default_model_selection_anon_models_info', 'sel-daily')
  }, SEEDED_SELECTIONS)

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
  await expect(page.getByText(SHORT_NAME, { exact: true }).first()).toBeVisible({
    timeout: 20000,
  })
  const trigger = page.getByTestId('saved-selections-trigger').filter({ visible: true }).first()
  await trigger.evaluate((el: HTMLElement) => {
    ;(el as HTMLButtonElement).click()
  })
  await expect(page.getByTestId('saved-selections-dropdown')).toBeVisible()
  await expect(page.locator('.saved-selection-meta').first()).toContainText('Claude Sonnet 5.5', {
    timeout: 20000,
  })
}

test.describe('Saved selection model info', () => {
  test.beforeEach(async ({ page }) => {
    await installSeededHome(page)
  })

  test('phone sheet is titled with the selection name and keeps the close button on screen', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openSavedSelections(page)

    const visibleInfo = (name: string) =>
      page
        .getByRole('button', { name: `Show models in ${name}` })
        .filter({ visible: true })
        .first()

    await visibleInfo(SHORT_NAME).click()
    const shortDialog = page.getByRole('dialog', { name: SHORT_NAME })
    await expect(shortDialog.getByRole('heading', { name: SHORT_NAME })).toBeVisible()
    await expect(shortDialog.getByRole('heading', { name: 'Info' })).toHaveCount(0)
    await expect(shortDialog).toContainText('Claude Sonnet 5.5, GPT 5.2')
    await expect(shortDialog.getByRole('button', { name: `Close ${SHORT_NAME}` })).toBeVisible()
    await shortDialog.getByRole('button', { name: 'Got it' }).click()
    await expect(shortDialog).toBeHidden()

    if (!(await page.getByTestId('saved-selections-dropdown').isVisible())) {
      const trigger = page.getByTestId('saved-selections-trigger').filter({ visible: true }).first()
      await trigger.evaluate((el: HTMLElement) => {
        ;(el as HTMLButtonElement).click()
      })
      await expect(page.getByTestId('saved-selections-dropdown')).toBeVisible()
    }

    await visibleInfo(LONG_NAME).click()
    const dialog = page.getByRole('dialog', { name: LONG_NAME })
    await expect(dialog.getByRole('heading', { name: LONG_NAME })).toBeVisible()
    await expect(dialog.getByRole('heading', { name: 'Info' })).toHaveCount(0)

    const fit = await dialog.locator('.disabled-button-info-close').evaluate(button => {
      const close = button.getBoundingClientRect()
      const header = button.parentElement?.getBoundingClientRect()
      const title = button.parentElement?.querySelector('h3')?.getBoundingClientRect()
      const hit = document.elementFromPoint(close.x + close.width / 2, close.y + close.height / 2)
      return {
        closeRight: close.right,
        closeLeft: close.left,
        headerRight: header?.right ?? 0,
        headerLeft: header?.left ?? 0,
        titleRight: title?.right ?? 0,
        viewportWidth: window.innerWidth,
        hitIsClose: Boolean(hit?.closest('.disabled-button-info-close')),
      }
    })
    expect(fit.hitIsClose).toBe(true)
    expect(fit.closeRight).toBeLessThanOrEqual(fit.viewportWidth)
    expect(fit.closeLeft).toBeGreaterThanOrEqual(fit.headerLeft)
    expect(fit.closeRight).toBeLessThanOrEqual(fit.headerRight + 1)
    expect(fit.titleRight).toBeLessThanOrEqual(fit.closeLeft + 1)
  })

  test('desktop tooltip heading is the selection name', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openSavedSelections(page)

    const info = page
      .getByRole('button', { name: `Show models in ${SHORT_NAME}` })
      .filter({ visible: true })
      .first()
    await info.hover()
    const tooltip = page.locator('.tooltip-content--portaled').filter({ visible: true })
    await expect(tooltip.locator('.tooltip-content-title')).toHaveText('Daily')
    await expect(tooltip).toContainText('Claude Sonnet 5.5, GPT 5.2')
    await expect(tooltip).not.toContainText('Info')

    await page.mouse.move(0, 0)
    await expect(page.locator('.tooltip-content--portaled')).toHaveCount(0)
    await page
      .getByRole('button', { name: `Show models in ${LONG_NAME}` })
      .filter({ visible: true })
      .first()
      .hover()
    const longTooltip = page.locator('.tooltip-content--portaled').filter({ visible: true })
    await expect(longTooltip.locator('.tooltip-content-title')).toHaveText(LONG_NAME)
    const wrapped = await longTooltip.locator('.tooltip-content-title').evaluate(el => {
      const box = el.getBoundingClientRect()
      return box.width <= 320 && box.right <= window.innerWidth - 4
    })
    expect(wrapped).toBe(true)
  })
})
