import { expect, test, type Page } from '@playwright/test'

/**
 * On a phone the hero's min-height and max-height are the same pin, so an
 * open history or saved-selections panel is clipped and the Select Models
 * card covers the rest. While either panel is open the cap lifts and the
 * card is pushed below the panel. Closing restores the pin.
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

const ANON_ID = 'anon_e2e_panels'

async function installAnonymousHome(page: Page) {
  const selections = [
    {
      id: 'starter-1',
      name: 'Starter Selection',
      modelIds: ['anthropic/claude-sonnet-5.5', 'openai/gpt-5.2'],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      systemKey: 'anonymous-starter',
    },
    {
      id: 'writing-2',
      name: 'Writing Pair',
      modelIds: ['anthropic/claude-sonnet-5.5', 'openai/gpt-5.2'],
      createdAt: '2026-12-02T00:00:00.000Z',
      updatedAt: '2026-12-02T00:00:00.000Z',
    },
  ]
  const history = [
    {
      id: 'h1',
      input_data: 'Write a Python function binary_search that returns the index of a target',
      models_used: ['anthropic/claude-sonnet-5.5', 'openai/gpt-5.2'],
      created_at: '2026-12-08T12:00:00.000Z',
      message_count: 2,
    },
    {
      id: 'h2',
      input_data: 'Should the town keep a keeper in the lighthouse through the winter',
      models_used: ['anthropic/claude-sonnet-5.5', 'openai/gpt-5.2'],
      created_at: '2026-12-07T12:00:00.000Z',
      message_count: 2,
    },
    {
      id: 'h3',
      input_data: 'Explain how a hash map handles collisions with open addressing',
      models_used: ['openai/gpt-5.2'],
      created_at: '2026-12-06T12:00:00.000Z',
      message_count: 2,
    },
  ]
  await page.addInitScript(
    ({ anonId, selections, history }) => {
      localStorage.setItem('compareintel_tutorial_completed', 'true')
      localStorage.setItem('compareintel_welcome_dont_show_again', 'true')
      localStorage.setItem('compareintel_anonymous_id', anonId)
      localStorage.setItem(
        `compareintel_saved_model_selections_${anonId}`,
        JSON.stringify(selections)
      )
      localStorage.setItem(`compareintel_default_model_selection_${anonId}`, 'starter-1')
      localStorage.setItem('compareintel_conversation_history', JSON.stringify(history))
    },
    { anonId: ANON_ID, selections, history }
  )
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

async function heroPin(page: Page) {
  return page.evaluate(() => {
    const hero = document.querySelector('.hero-section')
    if (!(hero instanceof HTMLElement)) return { maxHeight: '', minHeight: '', height: 0 }
    const style = getComputedStyle(hero)
    return {
      maxHeight: style.maxHeight,
      minHeight: style.minHeight,
      height: Math.round(hero.getBoundingClientRect().height),
    }
  })
}

/** True when the models card overlaps the panel or its last row. */
async function modelsSectionCoversPanel(page: Page, panelSelector: string): Promise<boolean> {
  return page.evaluate(sel => {
    const panel = document.querySelector(sel)
    const models = document.querySelector('.models-section')
    if (!(panel instanceof HTMLElement) || !(models instanceof HTMLElement)) return true
    const panelBox = panel.getBoundingClientRect()
    const modelsBox = models.getBoundingClientRect()
    if (panelBox.height < 10) return true
    if (panelBox.bottom > modelsBox.top + 1) return true
    const items = panel.querySelectorAll('.history-item, .saved-selection-item')
    const last = items[items.length - 1]
    if (!(last instanceof HTMLElement)) return true
    const lastBox = last.getBoundingClientRect()
    if (lastBox.height < 10) return true
    if (lastBox.bottom > modelsBox.top + 1) return true
    const x = lastBox.left + Math.min(24, lastBox.width / 2)
    const y = Math.min(lastBox.bottom - 4, lastBox.top + lastBox.height / 2)
    const stack = document.elementsFromPoint(x, y)
    const modelsIndex = stack.findIndex(el => el === models || models.contains(el))
    const panelIndex = stack.findIndex(el => panel.contains(el))
    return modelsIndex !== -1 && (panelIndex === -1 || modelsIndex < panelIndex)
  }, panelSelector)
}

async function pricingLineCoversPanel(page: Page, panelSelector: string): Promise<boolean> {
  return page.evaluate(sel => {
    const panel = document.querySelector(sel)
    const line = document.querySelector('.hero-section > .hero-pricing-line')
    if (!(panel instanceof HTMLElement) || !(line instanceof HTMLElement)) return true
    const panelBox = panel.getBoundingClientRect()
    const lineBox = line.getBoundingClientRect()
    const overlaps = panelBox.bottom > lineBox.top + 1 && panelBox.top < lineBox.bottom - 1
    if (!overlaps) return false
    const x = Math.min(Math.max(panelBox.left + 24, lineBox.left + 8), lineBox.right - 8)
    const y = Math.min(panelBox.bottom, lineBox.bottom) - 4
    const stack = document.elementsFromPoint(x, y)
    const lineIndex = stack.findIndex(el => el === line || line.contains(el))
    const panelIndex = stack.findIndex(el => panel.contains(el))
    return lineIndex !== -1 && (panelIndex === -1 || lineIndex < panelIndex)
  }, panelSelector)
}

test.describe('Open composer panels expand the phone hero', () => {
  test.beforeEach(async ({ page }) => {
    await installAnonymousHome(page)
  })

  test('history and saved selections clear the Select Models card on a phone', async ({ page }) => {
    for (const height of [760, 844]) {
      await page.setViewportSize({ width: 390, height })
      await page.goto('/', { waitUntil: 'domcontentloaded' })
      await expect(page.getByText('Starter Selection', { exact: true }).first()).toBeVisible({
        timeout: 20000,
      })

      const closed = await heroPin(page)
      expect(closed.maxHeight).not.toBe('none')
      expect(closed.maxHeight).toBe(closed.minHeight)

      const historyToggle = page.locator('.history-toggle-button').filter({ visible: true }).first()
      await historyToggle.evaluate((el: HTMLElement) => {
        ;(el as HTMLButtonElement).click()
      })
      const history = page.locator('.history-inline-list')
      await expect(history).toBeVisible()
      await expect(history.locator('.history-item')).toHaveCount(3)
      await expect(page.getByText('binary_search')).toBeVisible()
      await expect(page.getByText('keep a keeper')).toBeVisible()
      const historyOpen = await heroPin(page)
      expect(historyOpen.maxHeight).toBe('none')
      expect(historyOpen.height).toBeGreaterThan(closed.height)
      expect(await modelsSectionCoversPanel(page, '.history-inline-list')).toBe(false)
      expect(await pricingLineCoversPanel(page, '.history-inline-list')).toBe(false)

      await historyToggle.evaluate((el: HTMLElement) => {
        ;(el as HTMLButtonElement).click()
      })
      await expect(history).toBeHidden()
      const historyClosed = await heroPin(page)
      expect(historyClosed.maxHeight).toBe(closed.maxHeight)
      expect(historyClosed.minHeight).toBe(closed.minHeight)
      expect(Math.abs(historyClosed.height - closed.height)).toBeLessThanOrEqual(1)

      const trigger = page.getByTestId('saved-selections-trigger').filter({ visible: true }).first()
      await trigger.evaluate((el: HTMLElement) => {
        ;(el as HTMLButtonElement).click()
      })
      const selections = page.getByTestId('saved-selections-dropdown')
      await expect(selections).toBeVisible()
      await expect(selections.locator('.saved-selection-item')).toHaveCount(2)
      await expect(page.getByText('Writing Pair')).toBeVisible()
      const selectionsOpen = await heroPin(page)
      expect(selectionsOpen.maxHeight).toBe('none')
      expect(selectionsOpen.height).toBeGreaterThan(closed.height)
      expect(await modelsSectionCoversPanel(page, '.saved-selections-dropdown')).toBe(false)
      expect(await pricingLineCoversPanel(page, '.saved-selections-dropdown')).toBe(false)
      await expect(page.locator('.hero-section > .hero-pricing-line')).toHaveCSS('z-index', '3')

      await trigger.evaluate((el: HTMLElement) => {
        ;(el as HTMLButtonElement).click()
      })
      await expect(selections).toBeHidden()
      const selectionsClosed = await heroPin(page)
      expect(selectionsClosed.maxHeight).toBe(closed.maxHeight)
      expect(Math.abs(selectionsClosed.height - closed.height)).toBeLessThanOrEqual(1)
      await expect(page.locator('.hero-section > .hero-pricing-line')).toHaveCSS('z-index', '10')
    }
  })

  test('desktop keeps the open panel above Select Models', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await expect(page.getByText('Starter Selection', { exact: true }).first()).toBeVisible({
      timeout: 20000,
    })
    const closed = await heroPin(page)
    expect(closed.maxHeight).toBe('none')

    const trigger = page.getByTestId('saved-selections-trigger').filter({ visible: true }).first()
    await trigger.evaluate((el: HTMLElement) => {
      ;(el as HTMLButtonElement).click()
    })
    const selections = page.getByTestId('saved-selections-dropdown')
    await expect(selections).toBeVisible()
    await expect(selections.locator('.saved-selection-item')).toHaveCount(2)
    expect(await modelsSectionCoversPanel(page, '.saved-selections-dropdown')).toBe(false)
    expect(await pricingLineCoversPanel(page, '.saved-selections-dropdown')).toBe(false)

    await trigger.evaluate((el: HTMLElement) => {
      ;(el as HTMLButtonElement).click()
    })
    await expect(selections).toBeHidden()

    const historyToggle = page.locator('.history-toggle-button').filter({ visible: true }).first()
    await historyToggle.evaluate((el: HTMLElement) => {
      ;(el as HTMLButtonElement).click()
    })
    await expect(selections).toBeHidden()
    const history = page.locator('.history-inline-list')
    await expect(history).toBeVisible()
    await expect(history.locator('.history-item')).toHaveCount(3)
    expect(await modelsSectionCoversPanel(page, '.history-inline-list')).toBe(false)
    expect(await pricingLineCoversPanel(page, '.history-inline-list')).toBe(false)
    const open = await heroPin(page)
    expect(open.maxHeight).toBe('none')
    expect(open.height).toBeGreaterThanOrEqual(closed.height)
  })
})
