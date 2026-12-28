/**
 * Long comparison replies must scroll all the way to the last line inside the
 * result card, including when Reasoning and the web-search sources pill sit
 * above the answer.
 */
import { expect, type Locator, type Page } from '@playwright/test'

import { test } from './fixtures'
import { submitAndAwaitCompareStream } from './helpers/comparisonStream'
import { mockModelsApi } from './helpers/mockModels'
import {
  dismissMobileBlockers,
  isMobileE2eProject,
  toggleModelCheckbox,
} from './helpers/modelCheckbox'

const END_MARKER = 'END_MARKER_LONG_REPLY_SCROLL_TEST_ZZZ'
const FOLLOW_UP_END = 'END_MARKER_FOLLOW_UP_SCROLL_TEST_ZZZ'
const FOLLOW_UP_PROMPT = 'FOLLOW-UP PROMPT FOR CARD SCROLL'
const MODEL_IDS = ['openai/gpt-4o-mini', 'openai/gpt-4.1-nano'] as const

function longReply(endMarker: string): string {
  const parts = [
    'Intro paragraph about choosing a rotary hammer for masonry work.',
    '',
    '## First Decision: SDS-Max vs. SDS-Plus',
    '',
    'SDS-Plus is the lighter chuck for smaller holes. SDS-Max is for heavier demolition. '.repeat(
      8
    ),
    '',
  ]
  for (let i = 2; i <= 16; i += 1) {
    parts.push(`## Decision ${i}: Practical guidance`)
    parts.push('')
    parts.push(
      `This section covers torque, vibration, dust control, and bit selection for scenario ${i}. `.repeat(
        8
      )
    )
    parts.push('')
  }
  parts.push(`Final line: ${endMarker}`)
  let text = parts.join('\n')
  while (text.length < 6200) {
    text += `\n\nPadding paragraph to keep the reply above six thousand characters. ${'More detail. '.repeat(12)}`
  }
  if (!text.includes(endMarker)) text += `\n\nFinal line: ${endMarker}`
  return text
}

function sources(count = 32) {
  return Array.from({ length: count }, (_, i) => ({
    title: `Source ${i + 1}`,
    url: `https://example.com/source-${i + 1}`,
    domain: 'example.com',
  }))
}

function buildLongComparisonStream(models: string[], reply: string): string {
  const events: object[] = []
  for (const model of models) {
    events.push({ model, type: 'start' })
    events.push({
      model,
      type: 'reasoning',
      content: 'Considering SDS-Max versus SDS-Plus for this masonry job. '.repeat(16),
    })
    events.push({
      model,
      type: 'search_metadata',
      queries: ['sds max vs sds plus rotary hammer'],
      sources: sources(32),
      searched_at: '2026-12-27T12:00:00Z',
      provider: 'brave',
    })
    events.push({ model, type: 'chunk', content: reply })
    events.push({ model, type: 'done', error: false })
  }
  events.push({
    type: 'complete',
    metadata: {
      input_length: 0,
      models_requested: models.length,
      models_successful: models.length,
      models_failed: 0,
      timestamp: new Date().toISOString(),
      processing_time_ms: 10,
    },
  })
  return events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('')
}

async function installLongStream(page: Page): Promise<void> {
  await page.route('**/api/compare-stream', async route => {
    let models: string[] = []
    let input = ''
    try {
      const body = route.request().postDataJSON() as { models?: string[]; input_data?: string }
      models = body.models ?? []
      input = body.input_data ?? ''
    } catch {
      models = []
    }
    const reply = input.includes(FOLLOW_UP_PROMPT)
      ? `Follow-up answer.\n\n## Follow-up detail\n\n${'More follow-up guidance. '.repeat(80)}\n\nFinal line: ${FOLLOW_UP_END}`
      : longReply(END_MARKER)
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      headers: { 'Cache-Control': 'no-cache' },
      body: buildLongComparisonStream(models.length ? models : [...MODEL_IDS], reply),
    })
  })
}

async function expandOpenAi(page: Page): Promise<void> {
  const header = page.locator('.provider-dropdown[data-provider-name="OpenAI"] .provider-header')
  await expect(async () => {
    if ((await header.getAttribute('aria-expanded')) !== 'true') {
      await header.evaluate((el: HTMLElement) => {
        el.scrollIntoView({ block: 'center', inline: 'nearest' })
      })
      await header.click({ timeout: 5000 })
    }
    await expect(header).toHaveAttribute('aria-expanded', 'true', { timeout: 2000 })
  }).toPass({ timeout: 20000 })
}

async function dismissProceedSheet(page: Page): Promise<void> {
  const proceed = page.getByRole('button', { name: 'Proceed' })
  if (await proceed.isVisible().catch(() => false)) {
    await proceed.click()
    await expect(proceed).toBeHidden({ timeout: 5000 })
  }
}

async function selectMockModels(page: Page, projectName: string): Promise<void> {
  const clear = page.getByRole('button', { name: 'Clear all selections' })
  if (await clear.isEnabled().catch(() => false)) {
    await clear.click()
    await dismissProceedSheet(page)
  }
  await expandOpenAi(page)
  for (const id of MODEL_IDS) {
    const checkbox = page.getByTestId(`model-checkbox-${id}`)
    await expect(checkbox).toBeVisible({ timeout: 10000 })
    await expect(async () => {
      if (!(await checkbox.isChecked())) await toggleModelCheckbox(checkbox, projectName)
      await expect(checkbox).toBeChecked({ timeout: 2000 })
    }).toPass({ timeout: 20000 })
  }
}

async function visibleResultCard(page: Page): Promise<Locator> {
  const cards = page.locator('.result-card.conversation-card')
  const count = await cards.count()
  for (let i = count - 1; i >= 0; i -= 1) {
    const card = cards.nth(i)
    if (await card.isVisible().catch(() => false)) return card
  }
  return cards.last()
}

async function markerVisibleInCard(card: Locator, marker: string): Promise<boolean> {
  return card.evaluate((cardEl, end) => {
    const content = cardEl.querySelector('.conversation-content')
    if (!(content instanceof HTMLElement)) return false
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const node = walker.currentNode
      const idx = node.textContent?.indexOf(end) ?? -1
      if (idx < 0) continue
      const range = document.createRange()
      range.setStart(node, idx)
      range.setEnd(node, Math.min(node.textContent?.length ?? idx, idx + end.length))
      const rect = range.getBoundingClientRect()
      const view = content.getBoundingClientRect()
      return rect.height > 0 && rect.bottom > view.top + 1 && rect.top < view.bottom - 1
    }
    return false
  }, marker)
}

async function expectCardScrollsToMarker(card: Locator, marker: string): Promise<void> {
  const content = card.locator('.conversation-content')
  await expect(content).toBeVisible()
  const metrics = await content.evaluate(el => ({
    maxScroll: el.scrollHeight - el.clientHeight,
  }))
  expect(metrics.maxScroll, 'card body must have room to scroll a long reply').toBeGreaterThan(200)

  await content.evaluate(el => {
    el.scrollTop = 0
  })
  expect(await markerVisibleInCard(card, marker)).toBe(false)

  await content.evaluate(el => {
    el.scrollTop = el.scrollHeight
  })
  await expect
    .poll(async () => markerVisibleInCard(card, marker), {
      message: `final marker ${marker} should be visible after scrolling the card to the bottom`,
    })
    .toBe(true)

  const nested = await card.evaluate(cardEl => {
    const assistant = cardEl.querySelector('.conversation-message.assistant')
    const body = assistant?.querySelector('.message-content')
    if (!(assistant instanceof HTMLElement) || !(body instanceof HTMLElement)) {
      return { shrink: true, nestedScroll: true, flexShrink: '' }
    }
    return {
      shrink: assistant.offsetHeight + 8 < assistant.scrollHeight,
      nestedScroll: body.scrollHeight - body.clientHeight > 2,
      flexShrink: getComputedStyle(assistant).flexShrink,
    }
  })
  expect(nested.flexShrink).toBe('0')
  expect(nested.shrink, 'assistant row must keep its full content height').toBe(false)
  expect(nested.nestedScroll, 'message body must not be a second vertical scroller').toBe(false)
}

test.describe('Comparison card long-reply scroll', () => {
  test('scrolls a 6k formatted reply to the last line with reasoning and sources', async ({
    page,
  }, testInfo) => {
    test.setTimeout(120000)
    const mobile = isMobileE2eProject(testInfo.project.name)

    await page.addInitScript(() => {
      localStorage.setItem('compareintel_tutorial_completed', 'true')
      localStorage.setItem('compareintel_welcome_dont_show_again', 'true')
      localStorage.setItem('compareintel_welcome_dismissed', 'true')
    })
    await mockModelsApi(page, 'unregistered')
    await installLongStream(page)
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await dismissMobileBlockers(page)
    await selectMockModels(page, testInfo.project.name)

    await page.getByTestId('comparison-input-textarea').fill('SDS-Max vs SDS-Plus for masonry?')
    await dismissMobileBlockers(page)
    await submitAndAwaitCompareStream(page)

    const card = await visibleResultCard(page)
    await expect(card.locator('.status.success')).toBeVisible({ timeout: 20000 })
    await expect(card.getByText('Reasoning')).toBeVisible()
    await expect(card.getByTestId('search-sources-drawer')).toBeVisible()
    await expect(card.getByText(/Web search · 32 sources/)).toBeVisible()
    await expect(card.getByText('First Decision: SDS-Max vs. SDS-Plus')).toBeVisible()

    await expectCardScrollsToMarker(card, END_MARKER)

    await card.locator('.reasoning-collapsible-summary').click()
    await expect(card.locator('.reasoning-collapsible')).toHaveAttribute('open', '')
    await expectCardScrollsToMarker(card, END_MARKER)

    await card.getByRole('button', { name: 'Raw', exact: true }).click()
    await expect(card.locator('.raw-output').last()).toBeVisible()
    await expectCardScrollsToMarker(card, END_MARKER)

    await card.getByRole('button', { name: 'Formatted', exact: true }).click()

    if (!mobile) {
      const hideOthers = card.locator('.hide-others-btn')
      if (await hideOthers.isVisible().catch(() => false)) {
        await hideOthers.click()
        const remaining = page.locator('.result-card.conversation-card')
        await expect(remaining).toHaveCount(1)
        await expectCardScrollsToMarker(remaining.first(), END_MARKER)
      }
    }

    const followUp = page.getByTestId('comparison-input-textarea')
    if (await followUp.isVisible().catch(() => false)) {
      await followUp.fill(FOLLOW_UP_PROMPT)
      await submitAndAwaitCompareStream(page)
      const followCard = await visibleResultCard(page)
      await expect(followCard.getByText(FOLLOW_UP_PROMPT)).toBeVisible({ timeout: 20000 })
      await expectCardScrollsToMarker(followCard, FOLLOW_UP_END)
    }
  })
})
