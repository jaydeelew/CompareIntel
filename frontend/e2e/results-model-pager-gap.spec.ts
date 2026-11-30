/**
 * Mobile results card: the model pager sits halfway between the visible card
 * bottom and the bottom edge of the Comparison Results card. The Best Response
 * button is that bottom once a comparison has finished; a short card and a
 * tall card must both keep the gaps equal. Pixel 5 and iPhone 12 resolve the
 * gap above the pager differently, so both are checked.
 */

import { expect, test, type Page } from '@playwright/test'

import { dismissMobileBlockers } from './helpers/modelCheckbox'

const SHORT_REPLY = 'Short reply.'
const TALL_REPLY = Array.from(
  { length: 12 },
  (_, index) => `Paragraph ${index + 1}. The pager gap should match on either side of the buttons.`
).join('\n\n')

test.use({ viewport: { width: 390, height: 844 } })

const models = [
  {
    id: 'openai/gpt-4o-mini',
    name: 'GPT-4o Mini',
    description: 'mini',
    category: 'openai',
    provider: 'OpenAI',
    available: true,
    tier_access: 'unregistered' as const,
    supports_temperature: true,
    supports_vision: false,
    supports_image_generation: false,
  },
  {
    id: 'openai/gpt-5.2',
    name: 'GPT 5.2',
    description: 'gpt',
    category: 'openai',
    provider: 'OpenAI',
    available: true,
    tier_access: 'unregistered' as const,
    supports_temperature: true,
    supports_vision: false,
    supports_image_generation: false,
  },
]

const catalog = {
  models,
  models_by_provider: { OpenAI: models },
  user_tier: 'unregistered',
  is_trial_active: false,
}

function phoneProject(name: string): boolean {
  return name === 'Mobile Safari - iPhone 12' || name === 'Mobile Chrome - Pixel 5'
}

/** One SSE body: a short reply, a tall reply, then a single complete event. */
function comparisonStream(ids: string[]): string {
  const events: object[] = []
  ids.forEach((model, index) => {
    const text = index === 0 ? SHORT_REPLY : TALL_REPLY
    events.push({ model, type: 'start' })
    for (const word of text.split(/\s+/)) {
      if (!word) continue
      events.push({ model, type: 'chunk', content: `${word} ` })
    }
    events.push({ model, type: 'done', error: false })
  })
  events.push({
    type: 'complete',
    metadata: {
      input_length: 0,
      models_requested: ids.length,
      models_successful: ids.length,
      models_failed: 0,
      timestamp: new Date().toISOString(),
      processing_time_ms: 10,
    },
  })
  return events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('')
}

async function installRoutes(page: Page): Promise<void> {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (!url.pathname.startsWith('/api/')) {
      await route.continue()
      return
    }
    if (url.pathname.startsWith('/api/models') && route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(catalog),
      })
      return
    }
    if (url.pathname === '/api/compare-stream') {
      let ids = models.map(model => model.id)
      try {
        const body = route.request().postDataJSON() as { models?: string[] } | null
        if (body?.models?.length) ids = body.models
      } catch {
        ids = models.map(model => model.id)
      }
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        headers: { 'Cache-Control': 'no-cache' },
        body: comparisonStream(ids),
      })
      return
    }
    if (url.pathname === '/api/auth/me') {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'Not authenticated' }),
      })
      return
    }
    if (url.pathname.startsWith('/api/credits/balance')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          credits_allocated: 50,
          credits_remaining: 50,
          period_type: 'daily',
          subscription_tier: 'unregistered',
        }),
      })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ anonymous_mock_mode_enabled: false, is_development: false }),
    })
  })
}

test.describe('mobile results pager spacing', () => {
  test('gap below the pager matches the gap above it', async ({ page }, testInfo) => {
    test.skip(!phoneProject(testInfo.project.name), 'Pixel 5 and iPhone 12 only')
    test.setTimeout(60_000)

    await page.addInitScript(() => {
      localStorage.setItem('compareintel_tutorial_completed', 'true')
      localStorage.setItem('compareintel_welcome_dont_show_again', 'true')
      localStorage.setItem('compareintel_welcome_dismissed', 'true')
    })
    await installRoutes(page)
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await dismissMobileBlockers(page)

    const input = page.getByTestId('comparison-input-textarea')
    await expect(input).toBeVisible()
    await input.fill('What is the square root of 6?')
    await dismissMobileBlockers(page)
    await page.getByTestId('comparison-submit-button').click()

    const pager = page.getByTestId('results-model-pager')
    await expect(pager).toBeVisible({ timeout: 30_000 })
    await expect(pager).toContainText('1 / 2')
    await page.evaluate(() => document.fonts.ready)

    const readGaps = () =>
      page.evaluate(() => {
        const messages = [...document.querySelectorAll('.results-section-tabbed .message-content')]
        const message = messages[messages.length - 1]
        const button = document.querySelector('.results-section-tabbed .best-response-button')
        const pagerEl = document.querySelector('.results-model-pager')
        const outer = document.querySelector('.results-section')
        const conversation = message?.closest('.conversation-content')
        if (
          !(message instanceof HTMLElement) ||
          !(pagerEl instanceof HTMLElement) ||
          !(outer instanceof HTMLElement)
        ) {
          return null
        }
        const messageBox = message.getBoundingClientRect()
        const responseBottom =
          button instanceof HTMLElement
            ? button.getBoundingClientRect().bottom
            : conversation instanceof HTMLElement
              ? Math.min(messageBox.bottom, conversation.getBoundingClientRect().bottom)
              : messageBox.bottom
        const pagerBox = pagerEl.getBoundingClientRect()
        const above = pagerBox.top - responseBottom
        const below = outer.getBoundingClientRect().bottom - pagerBox.bottom
        return {
          above,
          below,
          diff: Math.abs(above - below),
          messageHeight: messageBox.height,
          hasButton: button instanceof HTMLElement,
        }
      })

    const expectEvenGap = async (label: string) => {
      await expect
        .poll(async () => (await readGaps())?.diff ?? 999, { timeout: 5_000 })
        .toBeLessThanOrEqual(2)
      const measured = await readGaps()
      expect(measured, `${label} pager gap measurement`).not.toBeNull()
      expect(measured!.above, `${label} gap above the pager`).toBeGreaterThan(0)
      expect(measured!.hasButton, `${label} shows the Best Response control`).toBe(true)
      return measured!
    }

    const first = await expectEvenGap('first card')
    expect(first.messageHeight, 'response box keeps its height').toBeGreaterThan(20)

    await pager.getByRole('button', { name: 'Next model' }).click()
    await expect(pager).toContainText('2 / 2')
    const second = await expectEvenGap('second card')

    expect(
      Math.abs(first.messageHeight - second.messageHeight),
      'the two cards have different heights'
    ).toBeGreaterThan(80)

    await pager.getByRole('button', { name: 'Previous model' }).click()
    await expect(pager).toContainText('1 / 2')
    const back = await expectEvenGap('first card after switching back')
    expect(Math.abs(back.messageHeight - first.messageHeight)).toBeLessThan(2)

    await page.getByTestId('best-response-button').click()
    await expect(page.getByTestId('verdict-panel')).toBeVisible()
    await expectEvenGap('after a Best Response pick')
  })
})
