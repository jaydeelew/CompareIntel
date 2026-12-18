import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import {
  getProvidersForModelIds,
  resolveStarterSelectionModelIds,
} from '../src/utils/starterSelectionModels'

import { dismissMobileBlockers } from './helpers/modelCheckbox'
import { selectTutorialModelCheckbox, tutorialTooltip } from './helpers/tutorialFlow'

const mockModel = (id: string, name: string, provider: string) => ({
  id,
  name,
  description: `${name} test model`,
  category: provider.toLowerCase(),
  provider,
  available: true,
  tier_access: 'unregistered' as const,
})

const MOCK_MODELS = {
  Anthropic: [mockModel('anthropic/claude-sonnet-5.5', 'Claude Sonnet 5.5', 'Anthropic')],
  OpenAI: [mockModel('openai/gpt-5.2', 'GPT-5.2', 'OpenAI')],
}

const SHORT_MODELS = {
  Anthropic: MOCK_MODELS.Anthropic,
  Amazon: [mockModel('amazon/filler', 'Amazon Filler', 'Amazon')],
  Google: [mockModel('google/filler', 'Google Filler', 'Google')],
  Meta: [mockModel('meta/filler', 'Meta Filler', 'Meta')],
  Mistral: [mockModel('mistral/filler', 'Mistral Filler', 'Mistral')],
  OpenAI: MOCK_MODELS.OpenAI,
}

const TUTORIAL_MODEL_IDS = resolveStarterSelectionModelIds(MOCK_MODELS)
const TUTORIAL_PROVIDERS = getProvidersForModelIds(MOCK_MODELS, TUTORIAL_MODEL_IDS)

interface RevealSnapshot {
  phase: string | null
  step: string | null
  expanded: boolean
  highlighted: boolean
  headerSpotlight: boolean
  cutoutOnHeader: boolean
  cutoutTallerThanHeader: boolean
  modelsMounted: boolean
  animating: boolean
  headerVisible: boolean
  dropdownVisible: boolean
  tooltipVisible: boolean
  modelsHeight: number
  animationProgress: number
}

async function readReveal(page: Page, provider: string): Promise<RevealSnapshot> {
  return page.evaluate(name => {
    const dropdown = document.querySelector(
      `.provider-dropdown[data-provider-name="${name}"]`
    ) as HTMLElement | null
    const header = dropdown?.querySelector('.provider-header') as HTMLElement | null
    const models = dropdown?.querySelector('.provider-models') as HTMLElement | null
    const cutout = document.querySelector(
      '.mobile-tutorial-backdrop-cutout, .tutorial-backdrop-cutout'
    ) as HTMLElement | null
    const headerRect = header?.getBoundingClientRect()
    const cutoutRect = cutout?.getBoundingClientRect()
    const dropdownRect = dropdown?.getBoundingClientRect()
    const covers = (target: DOMRect | undefined) => {
      if (!target || !cutoutRect || target.height < 2 || cutoutRect.height < 2) return false
      const overlapW =
        Math.min(target.right, cutoutRect.right) - Math.max(target.left, cutoutRect.left)
      const overlapH =
        Math.min(target.bottom, cutoutRect.bottom) - Math.max(target.top, cutoutRect.top)
      return overlapW > target.width * 0.5 && overlapH > target.height * 0.45
    }
    const tip = document.querySelector(
      '.mobile-tutorial-tooltip, .tutorial-tooltip'
    ) as HTMLElement | null
    const tipRect = tip?.getBoundingClientRect()
    const tipOpaque = tip ? Number(getComputedStyle(tip).opacity) > 0.5 : false
    const overlapsTip =
      tipOpaque &&
      tipRect &&
      headerRect &&
      tipRect.height > 2 &&
      tipRect.bottom > headerRect.top + 4 &&
      tipRect.top < headerRect.bottom - 4 &&
      tipRect.right > headerRect.left &&
      tipRect.left < headerRect.right
    const viewH = window.innerHeight
    let animating = false
    if (models) {
      const animationName = getComputedStyle(models).animationName
      const height = models.getBoundingClientRect().height
      animating =
        animationName.includes('tutorial-provider-models') ||
        (height > 6 && height + 8 < models.scrollHeight)
    }
    return {
      phase: document.documentElement.getAttribute('data-tutorial-provider-reveal'),
      step: document.documentElement.getAttribute('data-tutorial-step'),
      expanded: header?.getAttribute('aria-expanded') === 'true',
      highlighted: Boolean(
        dropdown?.classList.contains('mobile-tutorial-highlight') ||
        dropdown?.classList.contains('tutorial-highlight')
      ),
      headerSpotlight: header?.getAttribute('data-tutorial-reveal-spotlight') === 'header',
      cutoutOnHeader: covers(headerRect),
      cutoutTallerThanHeader: Boolean(
        headerRect && cutoutRect && cutoutRect.height > headerRect.height + 28
      ),
      modelsMounted: Boolean(models),
      animating,
      headerVisible: Boolean(
        headerRect &&
        headerRect.height > 2 &&
        headerRect.top >= -2 &&
        headerRect.bottom <= viewH + 2 &&
        !overlapsTip
      ),
      dropdownVisible: Boolean(
        dropdownRect &&
        dropdownRect.height > 2 &&
        dropdownRect.top < viewH - 8 &&
        dropdownRect.bottom > 8
      ),
      tooltipVisible: Boolean(
        tipOpaque &&
        tipRect &&
        tipRect.height > 2 &&
        tipRect.top >= -2 &&
        tipRect.bottom <= viewH + 2
      ),
      modelsHeight: models ? Math.round(models.getBoundingClientRect().height) : 0,
      animationProgress: (() => {
        if (!models || typeof models.getAnimations !== 'function') return -1
        for (const anim of models.getAnimations()) {
          const timing = anim.effect?.getComputedTiming()
          const duration = typeof timing?.duration === 'number' ? timing.duration : 0
          const time = typeof anim.currentTime === 'number' ? anim.currentTime : -1
          if (duration > 0 && time >= 0) return time / duration
        }
        return -1
      })(),
    }
  }, provider)
}

async function tapProvider(page: Page, provider: string): Promise<void> {
  const header = page.locator(
    `.provider-dropdown[data-provider-name="${provider}"] .provider-header`
  )
  await header.scrollIntoViewIfNeeded()
  await dismissMobileBlockers(page)
  await header.tap({ timeout: 10000 }).catch(() => header.click({ timeout: 10000 }))
}

/** Freeze the expand animation once it is about a third of the way open. */
async function armExpandPause(page: Page, provider: string): Promise<void> {
  await page.evaluate(name => {
    const w = window as Window & { __midProgress?: number }
    w.__midProgress = -2
    const started = performance.now()
    const id = window.setInterval(() => {
      const phase = document.documentElement.getAttribute('data-tutorial-provider-reveal')
      const models = document.querySelector(
        `.provider-dropdown[data-provider-name="${name}"] .provider-models`
      ) as HTMLElement | null
      for (const anim of models?.getAnimations?.() ?? []) {
        const timing = anim.effect?.getComputedTiming()
        const duration = typeof timing?.duration === 'number' ? timing.duration : 0
        const time = typeof anim.currentTime === 'number' ? anim.currentTime : -1
        const progress = duration > 0 && time >= 0 ? time / duration : -1
        if (phase === 'expanding' && progress >= 0.3) {
          anim.pause()
          w.__midProgress = progress
          window.clearInterval(id)
          return
        }
      }
      if (performance.now() - started > 1800) {
        w.__midProgress = -1
        window.clearInterval(id)
      }
    }, 16)
  }, provider)
}

function readArmedProgress(page: Page): Promise<number> {
  return page.evaluate(() => (window as Window & { __midProgress?: number }).__midProgress ?? -2)
}

function resumeAndWatchHandoff(page: Page, provider: string): Promise<void> {
  return page.evaluate(name => {
    const w = window as Window & {
      __handoff?: { fullDim: boolean; tipHidden: boolean; jump: number }
    }
    w.__handoff = { fullDim: false, tipHidden: false, jump: 0 }
    let lastAnimatedHeight = 0
    let settled = false
    let frames = 0
    const tick = () => {
      frames += 1
      const models = document.querySelector(
        `.provider-dropdown[data-provider-name="${name}"] .provider-models`
      ) as HTMLElement | null
      const height = models?.getBoundingClientRect().height ?? 0
      const phase = document.documentElement.getAttribute('data-tutorial-provider-reveal')
      const step = document.documentElement.getAttribute('data-tutorial-step') ?? ''
      const cutout = document.querySelector('.mobile-tutorial-backdrop-cutout')
      const backdrop = document.querySelector('.mobile-tutorial-backdrop')
      const tip = document.querySelector('.mobile-tutorial-tooltip') as HTMLElement | null
      const opacity = tip ? Number(getComputedStyle(tip).opacity) : 0
      if (phase === 'expanding' && height > 0) lastAnimatedHeight = height
      if (!settled && phase == null && step.startsWith('select') && lastAnimatedHeight > 0) {
        settled = true
        w.__handoff!.jump = Math.abs(height - lastAnimatedHeight)
      }
      if (backdrop && !cutout) w.__handoff!.fullDim = true
      if (opacity <= 0.5) w.__handoff!.tipHidden = true
      if (frames < 90) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    for (const anim of document.getAnimations()) {
      if (anim.playState === 'paused') anim.play()
    }
  }, provider)
}

function readHandoff(page: Page): Promise<{ fullDim: boolean; tipHidden: boolean; jump: number }> {
  return page.evaluate(
    () =>
      (
        window as Window & {
          __handoff?: { fullDim: boolean; tipHidden: boolean; jump: number }
        }
      ).__handoff ?? { fullDim: true, tipHidden: true, jump: 999 }
  )
}

function saveShot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  if (testInfo.project.name !== 'Mobile Chrome - Pixel 5') return Promise.resolve()
  const dir = '/opt/cursor/artifacts'
  fs.mkdirSync(dir, { recursive: true })
  return page.screenshot({ path: path.join(dir, name), fullPage: false }).then(() => undefined)
}

test.describe('Mobile tutorial provider expand reveal', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'Mobile Chrome - Pixel 5',
      'Mobile Chrome provider expand reveal'
    )
    await page.setViewportSize({ width: 412, height: 915 })
  })

  test('highlights the closed dropdown, then expands it, on steps 1→2 and 3→4', async ({
    page,
  }, testInfo) => {
    test.setTimeout(60_000)
    await page.route('**/api/models', route =>
      route.fulfill({
        json: { models: Object.values(MOCK_MODELS).flat(), models_by_provider: MOCK_MODELS },
      })
    )
    await page.goto('/')
    await page.getByRole('button', { name: 'Start Tutorial' }).click()
    await expect(tutorialTooltip(page)).toBeVisible({ timeout: 15000 })
    await dismissMobileBlockers(page)
    await expect(tutorialTooltip(page)).toContainText('Step 1 of')

    const first = TUTORIAL_PROVIDERS[0] ?? 'Anthropic'
    const second = TUTORIAL_PROVIDERS[1] ?? 'OpenAI'
    const [firstId, secondId] = TUTORIAL_MODEL_IDS

    await tapProvider(page, first)
    await expect
      .poll(async () => readReveal(page, first), { timeout: 3000 })
      .toMatchObject({
        phase: 'closed',
        expanded: false,
        highlighted: true,
        headerSpotlight: true,
        cutoutOnHeader: true,
        cutoutTallerThanHeader: false,
        headerVisible: true,
        tooltipVisible: true,
        step: 'expand-provider',
      })
    await saveShot(page, testInfo, 'tutorial-mobile-1-to-2-closed.png')
    await armExpandPause(page, first)

    await expect.poll(() => readArmedProgress(page), { timeout: 2500 }).toBeGreaterThanOrEqual(0.3)
    const firstProgress = await readArmedProgress(page)
    expect(firstProgress).toBeGreaterThanOrEqual(0.3)
    expect(firstProgress).toBeLessThan(0.85)
    await saveShot(page, testInfo, 'tutorial-mobile-1-to-2-expanding.png')
    const mid = await readReveal(page, first)
    expect(mid.phase).toBe('expanding')
    expect(mid.step).toBe('expand-provider')
    expect(mid.expanded).toBe(true)
    expect(mid.highlighted).toBe(true)
    expect(mid.headerSpotlight).toBe(false)
    expect(mid.tooltipVisible).toBe(true)
    expect(mid.headerVisible).toBe(true)
    expect(mid.modelsMounted).toBe(true)
    expect(mid.modelsHeight).toBeGreaterThan(8)
    expect(mid.animationProgress).toBeGreaterThanOrEqual(0.25)
    expect(mid.animationProgress).toBeLessThan(0.9)
    await resumeAndWatchHandoff(page, first)

    await expect(tutorialTooltip(page)).toContainText('Step 2 of', { timeout: 8000 })
    await expect
      .poll(async () => readReveal(page, first), { timeout: 5000 })
      .toMatchObject({
        phase: null,
        expanded: true,
        step: 'select-starter-model-1',
        dropdownVisible: true,
        tooltipVisible: true,
      })
    await saveShot(page, testInfo, 'tutorial-mobile-1-to-2-step2.png')
    const firstHandoff = await readHandoff(page)
    expect(firstHandoff.fullDim).toBe(false)
    expect(firstHandoff.tipHidden).toBe(false)
    expect(firstHandoff.jump).toBeLessThanOrEqual(2)

    await selectTutorialModelCheckbox(page, firstId!, first, testInfo)
    await expect(tutorialTooltip(page)).toContainText('Step 3 of', { timeout: 15000 })

    await tapProvider(page, second)
    await expect
      .poll(async () => readReveal(page, second), { timeout: 3000 })
      .toMatchObject({
        phase: 'closed',
        expanded: false,
        highlighted: true,
        headerSpotlight: true,
        cutoutOnHeader: true,
        cutoutTallerThanHeader: false,
        headerVisible: true,
        tooltipVisible: true,
        step: 'expand-starter-provider-2',
      })
    await saveShot(page, testInfo, 'tutorial-mobile-3-to-4-closed.png')
    await armExpandPause(page, second)

    await expect.poll(() => readArmedProgress(page), { timeout: 2500 }).toBeGreaterThanOrEqual(0.3)
    const secondProgress = await readArmedProgress(page)
    expect(secondProgress).toBeGreaterThanOrEqual(0.3)
    expect(secondProgress).toBeLessThan(0.85)
    await saveShot(page, testInfo, 'tutorial-mobile-3-to-4-expanding.png')
    const midSecond = await readReveal(page, second)
    expect(midSecond.phase).toBe('expanding')
    expect(midSecond.step).toBe('expand-starter-provider-2')
    expect(midSecond.expanded).toBe(true)
    expect(midSecond.highlighted).toBe(true)
    expect(midSecond.tooltipVisible).toBe(true)
    expect(midSecond.headerVisible).toBe(true)
    expect(midSecond.modelsMounted).toBe(true)
    expect(midSecond.modelsHeight).toBeGreaterThan(8)
    expect(midSecond.animationProgress).toBeGreaterThanOrEqual(0.25)
    expect(midSecond.animationProgress).toBeLessThan(0.9)
    await resumeAndWatchHandoff(page, second)

    await expect(tutorialTooltip(page)).toContainText('Step 4 of', { timeout: 8000 })
    await expect
      .poll(async () => readReveal(page, second), { timeout: 5000 })
      .toMatchObject({
        phase: null,
        expanded: true,
        step: 'select-starter-model-2',
        dropdownVisible: true,
        tooltipVisible: true,
      })
    await saveShot(page, testInfo, 'tutorial-mobile-3-to-4-step4.png')
    const secondHandoff = await readHandoff(page)
    expect(secondHandoff.fullDim).toBe(false)
    expect(secondHandoff.tipHidden).toBe(false)
    expect(secondHandoff.jump).toBeLessThanOrEqual(2)
    expect(secondId).toBeTruthy()
  })

  test('keeps the highlighted provider on screen on a short phone', async ({ page }, testInfo) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width: 412, height: 640 })
    await page.route('**/api/models', route =>
      route.fulfill({
        json: { models: Object.values(SHORT_MODELS).flat(), models_by_provider: SHORT_MODELS },
      })
    )
    await page.goto('/')
    await page.getByRole('button', { name: 'Start Tutorial' }).click()
    await expect(tutorialTooltip(page)).toBeVisible({ timeout: 15000 })
    await dismissMobileBlockers(page)

    const first = 'Anthropic'
    const second = 'OpenAI'
    await tapProvider(page, first)
    await expect
      .poll(async () => readReveal(page, first), { timeout: 3000 })
      .toMatchObject({
        phase: 'closed',
        expanded: false,
        headerVisible: true,
        tooltipVisible: true,
        highlighted: true,
      })
    await expect
      .poll(async () => readReveal(page, first), { timeout: 3000 })
      .toMatchObject({
        phase: 'expanding',
        expanded: true,
        headerVisible: true,
        tooltipVisible: true,
        dropdownVisible: true,
      })
    await expect(tutorialTooltip(page)).toContainText('Step 2 of', { timeout: 8000 })

    await selectTutorialModelCheckbox(page, TUTORIAL_MODEL_IDS[0]!, first, testInfo)
    await expect(tutorialTooltip(page)).toContainText('Step 3 of', { timeout: 15000 })
    await tapProvider(page, second)
    await expect
      .poll(async () => readReveal(page, second), { timeout: 4000 })
      .toMatchObject({
        phase: 'closed',
        expanded: false,
        highlighted: true,
        headerSpotlight: true,
        headerVisible: true,
        tooltipVisible: true,
      })
    await expect
      .poll(async () => readReveal(page, second), { timeout: 4000 })
      .toMatchObject({
        phase: 'expanding',
        expanded: true,
        headerVisible: true,
        tooltipVisible: true,
        dropdownVisible: true,
      })
  })

  test('reduced motion still highlights the closed dropdown before it opens', async ({ page }) => {
    test.setTimeout(60_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.route('**/api/models', route =>
      route.fulfill({
        json: { models: Object.values(MOCK_MODELS).flat(), models_by_provider: MOCK_MODELS },
      })
    )
    await page.goto('/')
    await page.getByRole('button', { name: 'Start Tutorial' }).click()
    await expect(tutorialTooltip(page)).toBeVisible({ timeout: 15000 })
    await dismissMobileBlockers(page)

    const first = TUTORIAL_PROVIDERS[0] ?? 'Anthropic'
    await tapProvider(page, first)
    await expect
      .poll(async () => readReveal(page, first), { timeout: 3000 })
      .toMatchObject({
        phase: 'closed',
        expanded: false,
        highlighted: true,
        headerSpotlight: true,
        cutoutOnHeader: true,
        step: 'expand-provider',
      })

    const motion = await page.waitForFunction(
      name => {
        const phase = document.documentElement.getAttribute('data-tutorial-provider-reveal')
        const models = document.querySelector(
          `.provider-dropdown[data-provider-name="${name}"] .provider-models`
        ) as HTMLElement | null
        if (phase === 'expanding' && models) return getComputedStyle(models).animationName
        return null
      },
      first,
      { timeout: 4000, polling: 16 }
    )

    await expect(tutorialTooltip(page)).toContainText('Step 2 of', { timeout: 8000 })
    await expect
      .poll(async () => readReveal(page, first), { timeout: 5000 })
      .toMatchObject({ phase: null, expanded: true, step: 'select-starter-model-1' })
    expect(await motion.jsonValue()).toBe('none')
  })
})

const DESKTOP_SHOT_DIR = '/opt/cursor/artifacts/desktop-tutorial-transitions'

async function saveDesktopShot(page: Page, name: string): Promise<void> {
  fs.mkdirSync(DESKTOP_SHOT_DIR, { recursive: true })
  await page.screenshot({ path: path.join(DESKTOP_SHOT_DIR, `${name}.png`) })
}

/** DOM click. Playwright's locator click retries while the reveal scroll moves the header and misses the 420ms closed beat. */
async function clickDesktopProviderHeader(page: Page, provider: string): Promise<void> {
  await page
    .locator(`.provider-dropdown[data-provider-name="${provider}"] .provider-header`)
    .evaluate(el => {
      const rect = el.getBoundingClientRect()
      const inView = rect.height > 2 && rect.top >= 0 && rect.bottom <= window.innerHeight
      // Recentering a header that is already on screen moves the spotlight anchor
      // and the desktop tooltip hides until it settles, so the closed beat is missed.
      if (!inView) el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
      if (el instanceof HTMLElement) el.click()
    })
}

async function resumePausedAnimations(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const anim of document.getAnimations()) {
      if (anim.playState === 'paused') anim.play()
    }
  })
}

test.describe('Desktop tutorial provider expand reveal', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'Desktop Chromium provider expand reveal')
    await page.setViewportSize({ width: 1440, height: 900 })
  })

  test('slides both provider lists open so each tutorial model is shown', async ({
    page,
  }, testInfo) => {
    test.setTimeout(90_000)
    await page.route('**/api/models', route =>
      route.fulfill({
        json: { models: Object.values(MOCK_MODELS).flat(), models_by_provider: MOCK_MODELS },
      })
    )
    await page.goto('/')
    await page.getByRole('button', { name: 'Start Tutorial' }).click()
    await expect(tutorialTooltip(page)).toBeVisible({ timeout: 15000 })
    await expect(tutorialTooltip(page)).toContainText('Step 1 of')

    const first = TUTORIAL_PROVIDERS[0] ?? 'Anthropic'
    const second = TUTORIAL_PROVIDERS[1] ?? 'OpenAI'
    const [firstId, secondId] = TUTORIAL_MODEL_IDS

    await clickDesktopProviderHeader(page, first)
    await expect
      .poll(async () => readReveal(page, first), { timeout: 4000 })
      .toMatchObject({
        phase: 'closed',
        expanded: false,
        highlighted: true,
        headerSpotlight: true,
        cutoutOnHeader: true,
        headerVisible: true,
        tooltipVisible: true,
        step: 'expand-provider',
      })
    // Start the mid-expand watch before the screenshot write finishes. The
    // slide is 640ms, and waiting on the file used to miss it.
    const firstClosedShot = saveDesktopShot(page, '03-provider-1-closed')
    await armExpandPause(page, first)
    await firstClosedShot
    await expect.poll(() => readArmedProgress(page), { timeout: 2500 }).toBeGreaterThanOrEqual(0.3)
    const firstMid = await readReveal(page, first)
    expect(firstMid.phase).toBe('expanding')
    expect(firstMid.step).toBe('expand-provider')
    expect(firstMid.expanded).toBe(true)
    expect(firstMid.modelsMounted).toBe(true)
    expect(firstMid.modelsHeight).toBeGreaterThan(8)
    expect(firstMid.tooltipVisible).toBe(true)
    expect(firstMid.headerVisible).toBe(true)
    await saveDesktopShot(page, '03-provider-1-expanding')
    await resumePausedAnimations(page)

    await expect(tutorialTooltip(page)).toContainText('Step 2 of', { timeout: 8000 })
    await expect(page.getByTestId(`model-checkbox-${firstId}`)).toBeVisible()
    await saveDesktopShot(page, '03-provider-1-model')

    await selectTutorialModelCheckbox(page, firstId!, first, testInfo)
    await expect(tutorialTooltip(page)).toContainText('Step 3 of', { timeout: 15000 })

    await clickDesktopProviderHeader(page, second)
    await expect
      .poll(async () => readReveal(page, second), { timeout: 4000 })
      .toMatchObject({
        phase: 'closed',
        expanded: false,
        highlighted: true,
        headerSpotlight: true,
        step: 'expand-starter-provider-2',
      })
    const secondClosedShot = saveDesktopShot(page, '04-provider-2-closed')
    await armExpandPause(page, second)
    await secondClosedShot
    await expect.poll(() => readArmedProgress(page), { timeout: 2500 }).toBeGreaterThanOrEqual(0.3)
    const secondMid = await readReveal(page, second)
    expect(secondMid.phase).toBe('expanding')
    expect(secondMid.step).toBe('expand-starter-provider-2')
    expect(secondMid.modelsMounted).toBe(true)
    expect(secondMid.modelsHeight).toBeGreaterThan(8)
    expect(secondMid.tooltipVisible).toBe(true)
    await saveDesktopShot(page, '04-provider-2-expanding')
    await resumePausedAnimations(page)

    await expect(tutorialTooltip(page)).toContainText('Step 4 of', { timeout: 8000 })
    await expect(page.getByTestId(`model-checkbox-${secondId}`)).toBeVisible()
    await saveDesktopShot(page, '04-provider-2-model')
  })

  test('reduced motion still highlights the closed dropdown before it opens', async ({ page }) => {
    test.setTimeout(60_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.route('**/api/models', route =>
      route.fulfill({
        json: { models: Object.values(MOCK_MODELS).flat(), models_by_provider: MOCK_MODELS },
      })
    )
    await page.goto('/')
    await page.getByRole('button', { name: 'Start Tutorial' }).click()
    await expect(tutorialTooltip(page)).toBeVisible({ timeout: 15000 })

    const first = TUTORIAL_PROVIDERS[0] ?? 'Anthropic'
    await clickDesktopProviderHeader(page, first)
    await expect
      .poll(async () => readReveal(page, first), { timeout: 3000 })
      .toMatchObject({
        phase: 'closed',
        expanded: false,
        highlighted: true,
        headerSpotlight: true,
        step: 'expand-provider',
      })
    await expect(tutorialTooltip(page)).toContainText('Step 2 of', { timeout: 8000 })
    await expect
      .poll(async () => readReveal(page, first), { timeout: 5000 })
      .toMatchObject({ phase: null, expanded: true, step: 'select-starter-model-1' })
  })
})
