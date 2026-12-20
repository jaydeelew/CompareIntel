/**
 * Step 7 can sit on the hero composer (above the replies) or the composer
 * under them. The body has to name that direction on desktop and on phones.
 */
import fs from 'node:fs'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import {
  getProvidersForModelIds,
  resolveStarterSelectionModelIds,
} from '../src/utils/starterSelectionModels'

import { buildMockComparisonStream } from './helpers/mockModels'
import { dismissMobileBlockers } from './helpers/modelCheckbox'
import {
  completeTutorialPromptInput,
  expandTutorialProvider,
  runTutorialComparison,
  selectTutorialModelCheckbox,
  tutorialTooltip,
} from './helpers/tutorialFlow'

const LONG_RESPONSE = `${'The model walks through the answer in a full paragraph so the results panel is tall enough to separate the two composers. '.repeat(36)}`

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

const HERO = '.composer-hero-mirror .composer:not(.composer-placeholder)'
const SLOT = '[data-after-results-composer-slot] .composer:not(.composer-placeholder)'

function projectAllowed(project: string): boolean {
  return (
    project === 'chromium' ||
    project === 'Mobile Safari - iPhone 12' ||
    project === 'Mobile Chrome - Pixel 5'
  )
}

function shotPrefix(project: string): string {
  if (project === 'chromium') return 'desktop-chromium'
  if (project.includes('Pixel')) return 'pixel5'
  return 'iphone12'
}

async function installLongComparison(page: Page): Promise<void> {
  await page.route('**/api/models', route =>
    route.fulfill({
      json: { models: Object.values(MOCK_MODELS).flat(), models_by_provider: MOCK_MODELS },
    })
  )
  await page.route('**/api/compare-stream', async route => {
    let models: string[] = []
    try {
      models = (route.request().postDataJSON() as { models?: string[] })?.models ?? []
    } catch {
      models = []
    }
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      headers: { 'Cache-Control': 'no-cache' },
      body: buildMockComparisonStream(models, LONG_RESPONSE),
    })
  })
}

async function reachPromptStep(page: Page, testInfo: TestInfo): Promise<void> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Start Tutorial' }).click()
  await tutorialTooltip(page).first().waitFor({ state: 'visible', timeout: 20_000 })
  await dismissMobileBlockers(page)
  const first = TUTORIAL_PROVIDERS[0]!
  const second = TUTORIAL_PROVIDERS[1]!
  await expandTutorialProvider(page, first, testInfo)
  await selectTutorialModelCheckbox(page, TUTORIAL_MODEL_IDS[0]!, first, testInfo)
  await expandTutorialProvider(page, second, testInfo)
  await selectTutorialModelCheckbox(page, TUTORIAL_MODEL_IDS[1]!, second, testInfo, {
    requireMinSelected: 2,
  })
  await expect(tutorialTooltip(page).first()).toContainText('Enter Your Prompt', {
    timeout: 20_000,
  })
}

interface CueSample {
  seat: string | null
  ringContains: boolean
  adjacent: boolean
  tipInView: boolean
  text: string
}

async function readCue(page: Page, selector: string): Promise<CueSample | null> {
  return page.evaluate(sel => {
    const composer = document.querySelector(sel) as HTMLElement | null
    const ring = document.querySelector(
      '.tutorial-backdrop-follow-up-composer-ring, .mobile-tutorial-backdrop-follow-up-composer-ring'
    ) as HTMLElement | null
    const descriptions = Array.from(
      document.querySelectorAll(
        '.tutorial-tooltip-description, .mobile-tutorial-tooltip-description'
      )
    )
    const description = descriptions.find(el => {
      const style = getComputedStyle(el)
      const box = el.getBoundingClientRect()
      return style.visibility !== 'hidden' && Number(style.opacity) !== 0 && box.height > 2
    }) as HTMLElement | undefined
    const tip = description?.closest(
      '.tutorial-tooltip, .mobile-tutorial-tooltip'
    ) as HTMLElement | null
    if (!composer || !ring || !tip || !description) return null
    const tipStyle = getComputedStyle(tip)
    if (tipStyle.visibility === 'hidden' || Number(tipStyle.opacity) === 0) return null
    const c = composer.getBoundingClientRect()
    const r = ring.getBoundingClientRect()
    const t = tip.getBoundingClientRect()
    const centerX = c.left + c.width / 2
    const centerY = c.top + c.height / 2
    const gapBelow = t.top - c.bottom
    const gapAbove = c.top - t.bottom
    return {
      seat: document.documentElement.getAttribute('data-tutorial-follow-up-seat'),
      ringContains:
        centerX >= r.left - 12 &&
        centerX <= r.right + 12 &&
        centerY >= r.top - 12 &&
        centerY <= r.bottom + 12,
      adjacent: (gapBelow >= -8 && gapBelow <= 96) || (gapAbove >= -8 && gapAbove <= 96),
      tipInView: t.top >= -4 && t.bottom <= window.innerHeight + 4,
      text: description.textContent?.trim() ?? '',
    }
  }, selector)
}

async function scrollComposerIntoView(page: Page, selector: string): Promise<void> {
  await page.evaluate(sel => {
    document.querySelector(sel)?.scrollIntoView({ block: 'center', inline: 'nearest' })
  }, selector)
}

function saveShot(page: Page, prefix: string, seat: 'top' | 'bottom', text: string): Promise<void> {
  const dir = process.env.STEP7_SHOT_DIR
  if (!dir) return Promise.resolve()
  fs.mkdirSync(dir, { recursive: true })
  const viewport = page.viewportSize()
  fs.writeFileSync(
    `${dir}/${prefix}-${seat}.txt`,
    `${text}\nviewport ${viewport?.width}x${viewport?.height}\n`
  )
  return page.screenshot({ path: `${dir}/${prefix}-${seat}.png` })
}

test('step 7 names replies below the hero composer and above the lower one', async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000)
  test.skip(
    !projectAllowed(testInfo.project.name),
    'Covered on desktop Chromium, Pixel 5, and iPhone 12'
  )

  if (testInfo.project.name === 'chromium') {
    await page.setViewportSize({ width: 1440, height: 900 })
  }

  await installLongComparison(page)
  await reachPromptStep(page, testInfo)
  const prompt = 'Hello from the step 7 direction test.'
  await completeTutorialPromptInput(page, prompt, testInfo)
  await runTutorialComparison(page, testInfo, 25_000, prompt)
  await expect(tutorialTooltip(page).first()).toContainText('Continue the Conversation', {
    timeout: 25_000,
  })

  const prefix = shotPrefix(testInfo.project.name)
  const mobile = testInfo.project.name !== 'chromium'
  const sharedTail = mobile
    ? 'by selecting their tabs or swiping to the next model'
    : 'click the green submit button'

  await scrollComposerIntoView(page, SLOT)
  await expect
    .poll(async () => readCue(page, SLOT), { timeout: 8_000 })
    .toMatchObject({
      seat: 'bottom',
      ringContains: true,
      adjacent: true,
      tipInView: true,
    })
  const bottom = await readCue(page, SLOT)
  expect(bottom?.text ?? '').toContain('models above')
  expect(bottom?.text ?? '').not.toContain('models below')
  expect(bottom?.text ?? '').toContain(sharedTail)
  await saveShot(page, prefix, 'bottom', bottom?.text ?? '')

  await scrollComposerIntoView(page, HERO)
  await expect
    .poll(async () => readCue(page, HERO), { timeout: 8_000 })
    .toMatchObject({
      seat: 'top',
      ringContains: true,
      adjacent: true,
      tipInView: true,
    })
  const top = await readCue(page, HERO)
  expect(top?.text ?? '').toContain('models below')
  expect(top?.text ?? '').not.toContain('models above')
  expect(top?.text ?? '').toContain(sharedTail)
  await saveShot(page, prefix, 'top', top?.text ?? '')

  await scrollComposerIntoView(page, SLOT)
  await expect
    .poll(async () => readCue(page, SLOT), { timeout: 8_000 })
    .toMatchObject({
      seat: 'bottom',
      text: expect.stringContaining('models above'),
    })
})
