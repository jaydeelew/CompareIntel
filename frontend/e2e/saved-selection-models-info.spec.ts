import { expect, test, type Page } from '@playwright/test'

/**
 * Each saved selection has an info control. The sheet and desktop tooltip are
 * titled "AI-Provider/Model Name" and list each model as Provider/Name on its
 * own line. The long example uses a real catalog display name, not a description.
 */

const HEADING = 'AI-Provider/Model Name'
const SHORT_NAME = 'Daily'
const LONG_NAME = 'Weekly research'
const LONG_MODEL = 'Nemotron 3 Ultra 550B A55B:Free'
const LONG_LINE = `Nvidia/${LONG_MODEL}`
const LONG_DESCRIPTION =
  'Large hybrid reasoning model for long-context writing, coding, and careful review'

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
  Nvidia: [
    {
      id: 'nvidia/nemotron-3-ultra',
      name: LONG_MODEL,
      provider: 'Nvidia',
      description: LONG_DESCRIPTION,
      available: true,
      tier_access: 'unregistered',
      supports_image_generation: false,
      supports_temperature: true,
      supports_vision: false,
    },
  ],
  QwenNext: [
    {
      id: 'qwen/qwen3-next-80b-a3b-instruct',
      name: 'Qwen3 Next 80B A3B Instruct',
      provider: 'Qwen',
      description: 'Text model description that must not appear in the tooltip',
      available: true,
      tier_access: 'unregistered',
      supports_image_generation: false,
      supports_temperature: true,
      supports_vision: false,
    },
  ],
  Qwen: [
    {
      id: 'qwen/qwen3-30b-a3b-instruct-2507',
      name: 'Qwen3 30B A3B Instruct 2507',
      provider: 'Qwen',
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
    modelIds: [
      'nvidia/nemotron-3-ultra',
      'qwen/qwen3-next-80b-a3b-instruct',
      'qwen/qwen3-30b-a3b-instruct-2507',
    ],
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

async function dismissPortaledTooltip(page: Page) {
  await page.mouse.move(0, 0)
  await page.evaluate(() => {
    document.querySelectorAll('.tooltip--portal-anchor').forEach(anchor => {
      anchor.dispatchEvent(
        new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })
      )
    })
  })
  await expect(page.locator('.tooltip-content--portaled')).toHaveCount(0)
}

async function hoverModelsInfo(page: Page, name: string) {
  const info = page
    .getByRole('button', { name: `Show models in ${name}` })
    .filter({ visible: true })
    .first()
  await info.scrollIntoViewIfNeeded()
  await dismissPortaledTooltip(page)
  // Device projects keep a touch hit-test after the viewport is widened. A real
  // pointer move can land on the next row and open that selection's tooltip.
  // mouseover on this anchor is what StyledTooltip's onMouseEnter listens for.
  await info.evaluate(button => {
    const anchor = button.closest('.tooltip--portal-anchor')
    if (!anchor) throw new Error('missing tooltip anchor')
    const rect = button.getBoundingClientRect()
    anchor.dispatchEvent(
      new MouseEvent('mouseover', {
        bubbles: true,
        cancelable: true,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
        view: window,
      })
    )
  })
  return info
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

  test('phone sheet lists provider and model on separate lines and keeps the close button on screen', async ({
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
    const shortDialog = page.getByRole('dialog', { name: HEADING })
    await expect(shortDialog.getByRole('heading', { name: HEADING })).toBeVisible()
    await expect(shortDialog.getByRole('heading', { name: 'Info' })).toHaveCount(0)
    await expect(shortDialog.getByRole('heading', { name: SHORT_NAME })).toHaveCount(0)
    const shortLines = shortDialog.locator('.disabled-button-info-line')
    await expect(shortLines).toHaveText(['Anthropic/Claude Sonnet 5.5', 'OpenAI/GPT 5.2'])
    await expect(shortDialog.getByRole('button', { name: `Close ${HEADING}` })).toBeVisible()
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
    const dialog = page.getByRole('dialog', { name: HEADING })
    await expect(dialog.getByRole('heading', { name: HEADING })).toBeVisible()
    await expect(dialog.locator('.disabled-button-info-line')).toHaveText([
      LONG_LINE,
      'Qwen/Qwen3 Next 80B A3B Instruct',
      'Qwen/Qwen3 30B A3B Instruct 2507',
    ])
    await expect(dialog).not.toContainText(LONG_DESCRIPTION)
    await expect(dialog).not.toContainText('must not appear')

    const fit = await dialog.locator('.disabled-button-info-close').evaluate(button => {
      const close = button.getBoundingClientRect()
      const header = button.parentElement?.getBoundingClientRect()
      const title = button.parentElement?.querySelector('h3')?.getBoundingClientRect()
      const line = button
        .closest('.disabled-button-info-modal')
        ?.querySelector('.disabled-button-info-line')
        ?.getBoundingClientRect()
      const modal = button.closest('.disabled-button-info-modal')?.getBoundingClientRect()
      const hit = document.elementFromPoint(close.x + close.width / 2, close.y + close.height / 2)
      return {
        closeRight: close.right,
        closeLeft: close.left,
        headerRight: header?.right ?? 0,
        headerLeft: header?.left ?? 0,
        titleRight: title?.right ?? 0,
        lineRight: line?.right ?? 0,
        modalRight: modal?.right ?? 0,
        viewportWidth: window.innerWidth,
        hitIsClose: Boolean(hit?.closest('.disabled-button-info-close')),
      }
    })
    expect(fit.hitIsClose).toBe(true)
    expect(fit.closeRight).toBeLessThanOrEqual(fit.viewportWidth)
    expect(fit.closeLeft).toBeGreaterThanOrEqual(fit.headerLeft)
    expect(fit.closeRight).toBeLessThanOrEqual(fit.headerRight + 1)
    expect(fit.titleRight).toBeLessThanOrEqual(fit.closeLeft + 1)
    expect(fit.lineRight).toBeLessThanOrEqual(fit.modalRight + 1)
  })

  test('phone tap on the saved selection name toggles the same dropdown as the bookmark', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/', { waitUntil: 'domcontentloaded' })

    const name = page
      .getByRole('button', { name: `${SHORT_NAME}, Claude Sonnet 5.5, GPT 5.2` })
      .filter({ visible: true })
      .first()
    await expect(name).toBeVisible({ timeout: 20000 })
    await expect(page.getByTestId('saved-selections-dropdown')).toHaveCount(0)

    await name.click()
    await expect(page.getByTestId('saved-selections-dropdown')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Saved Model Selections' })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(name).toHaveAttribute('aria-expanded', 'true')

    await name.click()
    await expect(page.getByTestId('saved-selections-dropdown')).toHaveCount(0)
    await expect(name).toHaveAttribute('aria-expanded', 'false')
  })

  test('desktop tooltip lists provider and model on separate wrapping lines', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openSavedSelections(page)

    await hoverModelsInfo(page, SHORT_NAME)
    const tooltip = page.locator('.tooltip-content--portaled').filter({ visible: true })
    await expect(tooltip.locator('.tooltip-content-title')).toHaveText(HEADING)
    await expect(tooltip.locator('.tooltip-content-line')).toHaveText([
      'Anthropic/Claude Sonnet 5.5',
      'OpenAI/GPT 5.2',
    ])
    await expect(tooltip).not.toContainText('Info')

    await dismissPortaledTooltip(page)
    await hoverModelsInfo(page, LONG_NAME)
    const longTooltip = page.locator('.tooltip-content--portaled').filter({ visible: true })
    await expect(longTooltip.locator('.tooltip-content-title')).toHaveText(HEADING)
    await expect(longTooltip.locator('.tooltip-content-line')).toHaveText([
      LONG_LINE,
      'Qwen/Qwen3 Next 80B A3B Instruct',
      'Qwen/Qwen3 30B A3B Instruct 2507',
    ])
    await expect(longTooltip).not.toContainText(LONG_DESCRIPTION)
    const wrapped = await longTooltip.locator('.tooltip-content-line').evaluateAll(lines =>
      lines.map(el => {
        const box = el.getBoundingClientRect()
        const bubble = el.closest('.tooltip-content')?.getBoundingClientRect()
        return box.right <= (bubble?.right ?? 0) + 1 && box.right <= window.innerWidth - 4
      })
    )
    expect(wrapped.every(Boolean)).toBe(true)
  })
})
