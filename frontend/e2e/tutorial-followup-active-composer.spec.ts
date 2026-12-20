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

const ARTIFACT_DIR = '/opt/cursor/artifacts/tutorial-followup-active-composer'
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

function shotPrefix(project: string, mode: 'browser' | 'standalone'): string {
  if (project === 'chromium') return 'desktop'
  if (project.includes('Pixel')) return `pixel5-${mode}`
  return `iphone12-${mode}`
}

async function emulateStandalone(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window)
    window.matchMedia = (query: string) => {
      if (query.includes('display-mode')) {
        const matches = query.includes('standalone')
        return {
          matches,
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        } as unknown as MediaQueryList
      }
      return original(query)
    }
  })
  try {
    const client = await page.context().newCDPSession(page)
    await client.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'display-mode', value: 'standalone' }],
    })
  } catch {
    // WebKit has no CDP session. The matchMedia override still drives standalone.
  }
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
  gapBelow: number
  gapAbove: number
}

async function readCue(page: Page, selector: string): Promise<CueSample | null> {
  return page.evaluate(sel => {
    const composer = document.querySelector(sel) as HTMLElement | null
    const ring = document.querySelector(
      '.tutorial-backdrop-follow-up-composer-ring, .mobile-tutorial-backdrop-follow-up-composer-ring'
    ) as HTMLElement | null
    const tip = document.querySelector(
      '.tutorial-tooltip, .mobile-tutorial-tooltip'
    ) as HTMLElement | null
    if (!composer || !ring || !tip) return null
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
      gapBelow,
      gapAbove,
    }
  }, selector)
}

async function scrollComposerIntoView(page: Page, selector: string): Promise<void> {
  await page.evaluate(sel => {
    const target = document.querySelector(sel)
    target?.scrollIntoView({ block: 'center', inline: 'nearest' })
  }, selector)
}

async function commitHeroPrompt(page: Page, text: string): Promise<void> {
  const hero = page.locator('.composer-hero-mirror textarea')
  await hero.fill(text)
  const value = await hero.inputValue().catch(() => '')
  if (value === text) return
  await hero.evaluate((el, next) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
    setter?.call(el, next)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, text)
}

for (const mode of ['browser', 'standalone'] as const) {
  test(`follow-up spotlight follows the composer in view (${mode})`, async ({ page }, testInfo) => {
    test.setTimeout(180_000)
    test.skip(
      !projectAllowed(testInfo.project.name),
      'Covered on desktop Chromium, Pixel 5, and iPhone 12'
    )
    test.skip(
      mode === 'standalone' && testInfo.project.name === 'chromium',
      'Desktop has no standalone pass'
    )

    if (testInfo.project.name === 'Mobile Chrome - Pixel 5') {
      await page.setViewportSize({ width: 393, height: 851 })
    }
    if (testInfo.project.name === 'chromium') {
      await page.setViewportSize({ width: 1440, height: 900 })
    }
    if (mode === 'standalone') await emulateStandalone(page)

    await installLongComparison(page)
    await reachPromptStep(page, testInfo)
    const prompt = 'Hello from the active composer test.'
    await completeTutorialPromptInput(page, prompt, testInfo)
    await runTutorialComparison(page, testInfo, 25_000, prompt)
    await expect(tutorialTooltip(page).first()).toContainText('Continue the Conversation', {
      timeout: 25_000,
    })

    const prefix = shotPrefix(testInfo.project.name, mode)
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true })

    await scrollComposerIntoView(page, SLOT)
    await expect
      .poll(async () => readCue(page, SLOT), { timeout: 8_000 })
      .toMatchObject({ seat: 'bottom', ringContains: true, adjacent: true, tipInView: true })
    await expect(page.locator('[data-after-results-composer-slot] textarea')).toBeEditable()
    await expect(page.locator('.composer-hero-mirror textarea')).not.toBeEditable()
    await page.screenshot({ path: `${ARTIFACT_DIR}/${prefix}-bottom-composer.png` })

    const between = await page.evaluate(() => {
      const top = document.querySelector(
        '.composer-hero-mirror .composer:not(.composer-placeholder)'
      ) as HTMLElement | null
      const bottom = document.querySelector(
        '[data-after-results-composer-slot] .composer:not(.composer-placeholder)'
      ) as HTMLElement | null
      const doc = (document.scrollingElement as HTMLElement | null) ?? document.documentElement
      const app = document.querySelector('.app') as HTMLElement | null
      const portal = document.querySelector('#tutorial-portal-root, #mobile-tutorial-portal-root')
      let scroller = doc
      if (app && app.scrollHeight > app.clientHeight + 1) {
        const overflowY = getComputedStyle(app).overflowY
        const appScrolls =
          !portal || overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay'
        const viewH = window.visualViewport?.height ?? window.innerHeight
        if (appScrolls && app.clientHeight <= viewH + 1) scroller = app
      }
      if (!top || !bottom) return 'missing'
      const gap = bottom.getBoundingClientRect().top - top.getBoundingClientRect().bottom
      if (gap < window.innerHeight + 80) return 'short'
      const midpoint =
        scroller.scrollTop +
        (top.getBoundingClientRect().bottom + bottom.getBoundingClientRect().top) / 2 -
        window.innerHeight / 2
      const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
      scroller.scrollTop = Math.max(0, Math.min(midpoint, max))
      const topBox = top.getBoundingClientRect()
      const bottomBox = bottom.getBoundingClientRect()
      const topOut = topBox.bottom <= 1 || topBox.top >= window.innerHeight - 1
      const bottomOut = bottomBox.bottom <= 1 || bottomBox.top >= window.innerHeight - 1
      return topOut && bottomOut ? 'parked' : 'still-visible'
    })
    if (between === 'parked') {
      await expect(page.locator('.mobile-tutorial-scroll-indicator')).toContainText(
        'Scroll back to continue',
        { timeout: 8_000 }
      )
      await scrollComposerIntoView(page, SLOT)
      await expect.poll(async () => documentSeat(page), { timeout: 8_000 }).toBe('bottom')
    }

    await scrollComposerIntoView(page, HERO)
    await expect
      .poll(async () => readCue(page, HERO), { timeout: 8_000 })
      .toMatchObject({ seat: 'top', ringContains: true, adjacent: true, tipInView: true })
    await expect(page.locator('.composer-hero-mirror textarea')).toBeEditable()
    await page.screenshot({ path: `${ARTIFACT_DIR}/${prefix}-top-composer.png` })

    await scrollComposerIntoView(page, SLOT)
    await expect
      .poll(async () => readCue(page, SLOT), { timeout: 8_000 })
      .toMatchObject({ seat: 'bottom', ringContains: true, adjacent: true, tipInView: true })
    await page.screenshot({ path: `${ARTIFACT_DIR}/${prefix}-back-to-bottom.png` })

    await scrollComposerIntoView(page, HERO)
    await expect.poll(async () => documentSeat(page), { timeout: 8_000 }).toBe('top')
    const followUp = 'A follow-up from the composer in view.'
    await commitHeroPrompt(page, followUp)
    await page.locator('.composer-hero-mirror .submit-button').click()
    await expect.poll(async () => documentStep(page), { timeout: 20_000 }).not.toBe('follow-up')
  })
}

function documentSeat(page: Page): Promise<string | null> {
  return page.evaluate(() => document.documentElement.getAttribute('data-tutorial-follow-up-seat'))
}

function documentStep(page: Page): Promise<string | null> {
  return page.evaluate(() => document.documentElement.getAttribute('data-tutorial-step'))
}
