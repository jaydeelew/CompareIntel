/**
 * Tutorial step 8 ("Review the New Responses"): the space under the mobile
 * model buttons stays the structural gap below the reply scrollport. A short
 * follow-up leaves empty prompt-align padding inside that scrollport. Copying
 * it under `< 2/2 >` is the extra space that is not there on the earlier turn.
 */

import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import {
  getProvidersForModelIds,
  resolveStarterSelectionModelIds,
} from '../src/utils/starterSelectionModels'

import { dismissMobileBlockers } from './helpers/modelCheckbox'
import {
  completeTutorialPromptInput,
  expandTutorialProvider,
  expectTutorialStepTitle,
  runTutorialComparison,
  selectTutorialModelCheckbox,
} from './helpers/tutorialFlow'

const mockModel = (id: string, name: string, provider: string) => ({
  id,
  name,
  description: `${name} test model`,
  category: provider.toLowerCase(),
  provider,
  available: true,
  tier_access: 'unregistered' as const,
})

const fillers = ['Amazon', 'Cohere', 'Google', 'Meta', 'Mistral']
const MOCK_MODELS: Record<string, ReturnType<typeof mockModel>[]> = {
  Anthropic: [mockModel('anthropic/claude-sonnet-5.5', 'Claude Sonnet 5.5', 'Anthropic')],
}
for (const name of fillers) {
  MOCK_MODELS[name] = [mockModel(`${name.toLowerCase()}/filler`, `${name} Filler`, name)]
}
MOCK_MODELS.OpenAI = [mockModel('openai/gpt-5.2', 'GPT-5.2', 'OpenAI')]

const TUTORIAL_MODEL_IDS = resolveStarterSelectionModelIds(MOCK_MODELS)
const TUTORIAL_PROVIDERS = getProvidersForModelIds(MOCK_MODELS, TUTORIAL_MODEL_IDS)

const FIRST_PROMPT = 'What is 2 + 2?'
const FOLLOW_UP_PROMPT = 'What is the square root of 9?'
const SHORT_REPLY = '√9 = 3'
const LONG_REPLY = Array.from(
  { length: 10 },
  (_, index) => `Paragraph ${index + 1}. The model buttons keep the same space underneath.`
).join('\n\n')

interface PagerSpacing {
  label: string
  below: number
  portGap: number
  messageGap: number
  interior: number
}

function phoneProject(name: string): boolean {
  return name === 'Mobile Safari - iPhone 12' || name === 'Mobile Chrome - Pixel 5'
}

function comparisonStream(ids: string[], followUp: boolean): string {
  const events: object[] = []
  ids.forEach((model, index) => {
    const text = !followUp ? '4.' : index === ids.length - 1 ? SHORT_REPLY : LONG_REPLY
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
  await page.route('**/api/models', route =>
    route.fulfill({
      json: {
        models: Object.values(MOCK_MODELS).flat(),
        models_by_provider: MOCK_MODELS,
        user_tier: 'unregistered',
        is_trial_active: false,
      },
    })
  )
  await page.route('**/api/compare-stream', async route => {
    let ids = [...TUTORIAL_MODEL_IDS]
    let followUp = false
    try {
      const body = route.request().postDataJSON() as {
        models?: string[]
        input_data?: string
        conversation_history?: unknown[]
      } | null
      if (body?.models?.length) ids = body.models
      followUp =
        Boolean(body?.conversation_history?.length) || body?.input_data === FOLLOW_UP_PROMPT
    } catch {
      followUp = false
    }
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      headers: { 'Cache-Control': 'no-cache' },
      body: comparisonStream(ids, followUp),
    })
  })
}

async function readPagerSpacing(page: Page, label: string): Promise<PagerSpacing | null> {
  return page.evaluate(name => {
    const message = [...document.querySelectorAll('.results-section-tabbed .message-content')].at(
      -1
    )
    const conversation = message?.closest('.conversation-content')
    const pager = document.querySelector('.results-model-pager')
    const inner = document.querySelector('.results-section-tabbed')
    const outer = inner?.parentElement?.closest('.results-section')
    if (
      !(message instanceof HTMLElement) ||
      !(conversation instanceof HTMLElement) ||
      !(pager instanceof HTMLElement) ||
      !(outer instanceof HTMLElement)
    ) {
      return null
    }
    const portBottom = conversation.getBoundingClientRect().bottom
    const messageBottom = message.getBoundingClientRect().bottom
    const pagerBox = pager.getBoundingClientRect()
    const below = outer.getBoundingClientRect().bottom - pagerBox.bottom
    const portGap = pagerBox.top - portBottom
    const messageGap = pagerBox.top - messageBottom
    return {
      label: name,
      below,
      portGap,
      messageGap,
      interior: messageGap - portGap,
    }
  }, label)
}

async function settledSpacing(page: Page, label: string): Promise<PagerSpacing> {
  await page.evaluate(() => document.fonts.ready)
  // PAGER_GAP_LABEL=before records the unfixed layout. Those cards fail the
  // settled check, and the screenshot still has to be taken.
  const requireSettled = process.env.PAGER_GAP_LABEL !== 'before'
  let latest: PagerSpacing | null = null
  let previousBelow = Number.NaN
  let stableReads = 0
  await expect
    .poll(
      async () => {
        latest = await readPagerSpacing(page, label)
        if (!latest) return 999
        if (Math.abs(latest.below - previousBelow) < 0.5) stableReads += 1
        else stableReads = 0
        previousBelow = latest.below
        if (!requireSettled) return stableReads >= 3 ? 0 : 999
        return Math.abs(latest.below - latest.portGap)
      },
      { timeout: 8_000 }
    )
    .toBeLessThanOrEqual(2)
  expect(latest, `${label} pager spacing`).not.toBeNull()
  return latest!
}

async function seatPager(page: Page): Promise<void> {
  await page.evaluate(() => {
    const pager = document.querySelector('.results-model-pager')
    const doc = (document.scrollingElement as HTMLElement | null) ?? document.documentElement
    if (!(pager instanceof HTMLElement)) return
    doc.scrollTop += pager.getBoundingClientRect().top - window.innerHeight * 0.42
  })
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve(null))))
}

async function saveShot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const label = process.env.PAGER_GAP_LABEL
  if (!label) return
  const folder = testInfo.project.name.includes('Pixel') ? 'pixel-5' : 'iphone-12'
  const path = `/opt/cursor/artifacts/mobile-pager-gap/${label}/${folder}-${name}.png`
  mkdirSync(dirname(path), { recursive: true })
  await seatPager(page)
  await page.screenshot({ path, fullPage: false })
}

test.describe('tutorial step 8 model button spacing', () => {
  test('space under the model buttons matches the earlier turn on both cards', async ({
    page,
  }, testInfo) => {
    test.skip(!phoneProject(testInfo.project.name), 'Pixel 5 and iPhone 12 only')
    test.setTimeout(180_000)

    await installRoutes(page)
    await page.goto('/')
    await page.evaluate(() => {
      localStorage.removeItem('compareintel_tutorial_completed')
      localStorage.removeItem('compareintel_tutorial_progress')
    })
    await page.reload()
    await page.getByRole('button', { name: 'Start Tutorial' }).click()
    await dismissMobileBlockers(page)

    const first = TUTORIAL_PROVIDERS[0]!
    const second = TUTORIAL_PROVIDERS[1]!
    await expandTutorialProvider(page, first, testInfo)
    await selectTutorialModelCheckbox(page, TUTORIAL_MODEL_IDS[0]!, first, testInfo)
    await expandTutorialProvider(page, second, testInfo)
    await selectTutorialModelCheckbox(page, TUTORIAL_MODEL_IDS[1]!, second, testInfo, {
      requireMinSelected: 2,
    })
    await completeTutorialPromptInput(page, FIRST_PROMPT, testInfo)
    await runTutorialComparison(page, testInfo, 30_000, FIRST_PROMPT)
    await expectTutorialStepTitle(page, 'Continue the Conversation')

    const pager = page.getByTestId('results-model-pager')
    await expect(pager).toBeVisible({ timeout: 20_000 })
    await expect(pager).toContainText('1 / 2')
    const firstTurn = await settledSpacing(page, 'step 7')

    await runTutorialComparison(page, testInfo, 30_000, FOLLOW_UP_PROMPT)
    await expectTutorialStepTitle(page, 'Review the New Responses', 60_000)
    await expect(page.getByText('Step 8 of 10')).toBeVisible()
    await expect(pager).toContainText(/1 \/ 2|2 \/ 2/)

    if (!(await pager.textContent())?.includes('1 / 2')) {
      await pager.getByRole('button', { name: 'Previous model' }).click()
      await expect(pager).toContainText('1 / 2')
    }
    await expect(page.locator('.results-section-tabbed .message-content').last()).toContainText(
      'Paragraph 10'
    )
    const longCard = await settledSpacing(page, 'step 8 model 1')

    await pager.getByRole('button', { name: 'Next model' }).click()
    await expect(pager).toContainText('2 / 2')
    // KaTeX turns "√9 = 3" into a math node, so the raw string is not in the DOM.
    const shortMessage = page.locator('.results-section-tabbed .message-content').last()
    await expect(shortMessage).toContainText('3', { timeout: 10_000 })
    await expect(shortMessage).not.toContainText('Paragraph')
    // Capture even if the spacing assertion fails, so a before/after pair exists.
    await saveShot(page, testInfo, 'step8-2-of-2')
    const shortCard = await settledSpacing(page, 'step 8 model 2')
    await saveShot(page, testInfo, 'step8-2-of-2')

    await testInfo.attach('pager-spacing.json', {
      body: JSON.stringify({ firstTurn, longCard, shortCard }, null, 2),
      contentType: 'application/json',
    })

    expect(shortCard.interior, 'short follow-up leaves space inside the reply').toBeGreaterThan(24)
    expect(
      Math.abs(shortCard.below - shortCard.messageGap),
      'space under the buttons is not the interior of the short reply'
    ).toBeGreaterThan(16)
    expect(
      Math.abs(shortCard.below - longCard.below),
      'both model cards keep the same space under the buttons'
    ).toBeLessThanOrEqual(2)
    expect(
      Math.abs(shortCard.below - firstTurn.below),
      'step 8 keeps the space from before the follow-up'
    ).toBeLessThanOrEqual(4)
    expect(shortCard.below).toBeGreaterThan(0)
    expect(longCard.below).toBeGreaterThan(0)
  })
})
