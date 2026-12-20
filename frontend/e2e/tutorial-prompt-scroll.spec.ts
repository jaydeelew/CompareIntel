import { mkdirSync } from 'node:fs'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import {
  getProvidersForModelIds,
  resolveStarterSelectionModelIds,
} from '../src/utils/starterSelectionModels'

import { dismissMobileBlockers } from './helpers/modelCheckbox'
import { expandTutorialProvider, selectTutorialModelCheckbox } from './helpers/tutorialFlow'

const PROMPT_SCROLL_ATTR = 'data-tutorial-prompt-scrolling'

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

const MOCK_MODELS_RESPONSE = {
  models: Object.values(MOCK_MODELS).flat(),
  models_by_provider: MOCK_MODELS,
}

const TUTORIAL_MODEL_IDS = resolveStarterSelectionModelIds(MOCK_MODELS)
const TUTORIAL_PROVIDERS = getProvidersForModelIds(MOCK_MODELS, TUTORIAL_MODEL_IDS)

interface ScrollSample {
  t: number
  scroll: number
  opacity: number
  transitioning: boolean
  settling: boolean
  locking: boolean
  cutout: boolean
  step: string | null
  title: string
  header: string
  composerTop: number | null
  composerBottom: number | null
  composerHeight: number | null
  providerTop: number | null
  providerBottom: number | null
  providerHeight: number | null
  viewH: number
}

interface ScrollProbe {
  defaultPrevented: boolean
  before: boolean | null
  after: boolean | null
}

/**
 * Longest stretch where the scroll lock stayed on. A stalled sampler leaves a
 * gap with no sample, and that gap is still one ease: the slow start of the
 * 680ms curve is only a few pixels, so cutting there looks like a 14px scroll.
 * A later correction is a new run only after a sample shows the lock off.
 */
function longestLockingRun(samples: ScrollSample[]): ScrollSample[] {
  const runs: ScrollSample[][] = []
  let run: ScrollSample[] = []
  let sawUnlock = false
  for (const sample of samples) {
    if (sample.locking) {
      if (sawUnlock && run.length > 0) {
        runs.push(run)
        run = []
      }
      sawUnlock = false
      run.push(sample)
    } else if (run.length > 0) {
      sawUnlock = true
    }
  }
  if (run.length > 0) runs.push(run)
  return runs.reduce<ScrollSample[]>((best, next) => (next.length > best.length ? next : best), [])
}

function phoneProject(project: string): 'pixel' | 'iphone' | null {
  if (project === 'Mobile Chrome - Pixel 5') return 'pixel'
  if (project === 'Mobile Safari - iPhone 12') return 'iphone'
  return null
}

async function stubStandalone(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window)
    window.matchMedia = (query: string) => {
      if (query.includes('display-mode')) {
        const matches = query.includes('standalone')
        return {
          matches,
          media: query,
          onchange: null,
          addListener() {},
          removeListener() {},
          addEventListener() {},
          removeEventListener() {},
          dispatchEvent() {
            return false
          },
        } as MediaQueryList
      }
      return original(query)
    }
    Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => true })
  })
}

async function installSampler(page: Page): Promise<void> {
  await page.evaluate(attr => {
    const w = window as Window & {
      __promptScrollSamples?: ScrollSample[]
      __promptScrollTimer?: number
      __promptScrollProbe?: ScrollProbe
      __promptScrollProbed?: boolean
    }
    w.__promptScrollSamples = []
    w.__promptScrollProbed = false
    const tick = () => {
      const doc = (document.scrollingElement as HTMLElement | null) ?? document.documentElement
      const app = document.querySelector('.app') as HTMLElement | null
      const tip = document.querySelector(
        '.mobile-tutorial-tooltip, .tutorial-tooltip'
      ) as HTMLElement | null
      const style = tip ? getComputedStyle(tip) : null
      const opacity = style ? Number(style.opacity) : 0
      const composer = document.querySelector(
        '.composer:not(.composer-placeholder)'
      ) as HTMLElement | null
      const box = composer?.getBoundingClientRect()
      const provider = document.querySelector(
        '.provider-dropdown .provider-header'
      ) as HTMLElement | null
      const providerBox = provider?.getBoundingClientRect()
      const cutout = document.querySelector(
        '.mobile-tutorial-backdrop-cutout, .tutorial-backdrop-cutout'
      ) as HTMLElement | null
      const cutoutOpacity = cutout ? Number(getComputedStyle(cutout).opacity) : 0
      const sample: ScrollSample = {
        t: Math.round(performance.now()),
        scroll: Math.round(Math.max(window.scrollY, doc.scrollTop, app?.scrollTop ?? 0) * 10) / 10,
        opacity: Number.isFinite(opacity) ? opacity : 0,
        transitioning: Boolean(
          tip?.classList.contains('mobile-tutorial-tooltip--transitioning') ||
          tip?.classList.contains('tutorial-tooltip--settling')
        ),
        settling: document.documentElement.classList.contains('tutorial-spotlight-settling'),
        locking: document.documentElement.hasAttribute(attr),
        cutout: Boolean(cutout && cutoutOpacity > 0.2),
        step: document.documentElement.getAttribute('data-tutorial-step'),
        title:
          tip?.querySelector('.mobile-tutorial-tooltip-title, .tutorial-tooltip-title')
            ?.textContent ?? '',
        header:
          tip?.querySelector('.mobile-tutorial-step-indicator, .tutorial-step-indicator')
            ?.textContent ?? '',
        composerTop: box ? Math.round(box.top) : null,
        composerBottom: box ? Math.round(box.bottom) : null,
        composerHeight: box ? Math.round(box.height) : null,
        providerTop: providerBox ? Math.round(providerBox.top) : null,
        providerBottom: providerBox ? Math.round(providerBox.bottom) : null,
        providerHeight: providerBox ? Math.round(providerBox.height) : null,
        viewH: window.innerHeight,
      }
      w.__promptScrollSamples?.push(sample)
      if (sample.locking && !w.__promptScrollProbed) {
        w.__promptScrollProbed = true
        const checkbox = document.querySelector('input.model-checkbox') as HTMLInputElement | null
        const before = checkbox ? checkbox.checked : null
        const event = new MouseEvent('click', { bubbles: true, cancelable: true })
        ;(checkbox ?? document.body).dispatchEvent(event)
        w.__promptScrollProbe = {
          defaultPrevented: event.defaultPrevented,
          before,
          after: checkbox ? checkbox.checked : null,
        }
      }
    }
    tick()
    w.__promptScrollTimer = window.setInterval(tick, 32)
  }, PROMPT_SCROLL_ATTR)
}

async function stopSampler(
  page: Page
): Promise<{ samples: ScrollSample[]; probe: ScrollProbe | null }> {
  return page.evaluate(() => {
    const w = window as Window & {
      __promptScrollSamples?: ScrollSample[]
      __promptScrollTimer?: number
      __promptScrollProbe?: ScrollProbe
    }
    if (w.__promptScrollTimer) window.clearInterval(w.__promptScrollTimer)
    return { samples: w.__promptScrollSamples ?? [], probe: w.__promptScrollProbe ?? null }
  })
}

function promptStepSettled(sample: ScrollSample): boolean {
  if (sample.step !== 'enter-prompt') return false
  if (!sample.title.includes('Enter Your Prompt')) return false
  if (!/Step 5 of/.test(sample.header)) return false
  if (sample.transitioning || sample.settling || sample.locking) return false
  if (sample.opacity < 0.9) return false
  return composerInView(sample)
}

async function waitForRecordedPrompt(page: Page): Promise<void> {
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const w = window as Window & { __promptScrollSamples?: ScrollSample[] }
          const samples = w.__promptScrollSamples ?? []
          for (let i = samples.length - 1; i >= 0; i -= 1) {
            const sample = samples[i]
            if (!sample || sample.step !== 'enter-prompt') continue
            if (!sample.title.includes('Enter Your Prompt')) continue
            if (!/Step 5 of/.test(sample.header)) continue
            if (sample.transitioning || sample.settling || sample.locking) continue
            if (sample.opacity < 0.9) continue
            if (
              sample.composerTop == null ||
              sample.composerBottom == null ||
              sample.composerHeight == null
            ) {
              continue
            }
            const visible =
              Math.min(sample.composerBottom, sample.viewH) - Math.max(sample.composerTop, 0)
            if (
              sample.composerHeight > 20 &&
              visible >= Math.min(sample.composerHeight, sample.viewH) * 0.45
            ) {
              return true
            }
          }
          return false
        }),
      { timeout: 20_000 }
    )
    .toBe(true)
}

function boxInView(
  top: number | null,
  bottom: number | null,
  height: number | null,
  viewH: number
): boolean {
  if (top == null || bottom == null || height == null) return false
  const visible = Math.min(bottom, viewH) - Math.max(top, 0)
  return height > 20 && visible >= Math.min(height, viewH) * 0.45
}

function composerInView(sample: ScrollSample): boolean {
  if (
    sample.composerTop == null ||
    sample.composerBottom == null ||
    sample.composerHeight == null
  ) {
    return false
  }
  return boxInView(sample.composerTop, sample.composerBottom, sample.composerHeight, sample.viewH)
}

function providerInView(sample: ScrollSample): boolean {
  return boxInView(sample.providerTop, sample.providerBottom, sample.providerHeight, sample.viewH)
}

async function waitForRecordedExpand(page: Page): Promise<void> {
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const w = window as Window & { __promptScrollSamples?: ScrollSample[] }
          const samples = w.__promptScrollSamples ?? []
          for (let i = samples.length - 1; i >= 0; i -= 1) {
            const sample = samples[i]
            if (!sample || sample.step !== 'expand-provider') continue
            if (!sample.title.includes('Expand')) continue
            if (!/Step 1 of/.test(sample.header)) continue
            if (sample.transitioning || sample.settling || sample.locking) continue
            if (sample.opacity < 0.9) continue
            if (
              sample.providerTop == null ||
              sample.providerBottom == null ||
              sample.providerHeight == null
            ) {
              continue
            }
            const visible =
              Math.min(sample.providerBottom, sample.viewH) - Math.max(sample.providerTop, 0)
            if (
              sample.providerHeight > 20 &&
              visible >= Math.min(sample.providerHeight, sample.viewH) * 0.45
            ) {
              return true
            }
          }
          return false
        }),
      { timeout: 20_000 }
    )
    .toBe(true)
}

async function openTutorialFromHero(page: Page): Promise<void> {
  await page.route('**/api/models', route => route.fulfill({ json: MOCK_MODELS_RESPONSE }))
  await page.goto('/')
  await installSampler(page)
  await page.getByRole('button', { name: 'Start Tutorial' }).click()
}

async function reachSecondModelStep(page: Page, testInfo: TestInfo): Promise<void> {
  await page.route('**/api/models', route => route.fulfill({ json: MOCK_MODELS_RESPONSE }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Start Tutorial' }).click()
  await dismissMobileBlockers(page)
  const first = TUTORIAL_PROVIDERS[0]!
  const second = TUTORIAL_PROVIDERS[1]!
  await expandTutorialProvider(page, first, testInfo)
  await selectTutorialModelCheckbox(page, TUTORIAL_MODEL_IDS[0]!, first, testInfo)
  await expandTutorialProvider(page, second, testInfo)
  await expect
    .poll(async () =>
      page.evaluate(() => document.documentElement.getAttribute('data-tutorial-step'))
    )
    .toBe('select-starter-model-2')
}

test.describe('mobile step 5 scrolls from the model list to the prompt', () => {
  test.beforeEach(async ({ page: _page }, testInfo) => {
    test.skip(!phoneProject(testInfo.project.name), 'Pixel 5 and iPhone 12 only')
  })

  for (const standalone of [false, true]) {
    test(`step 5 appears after the scroll (${standalone ? 'standalone' : 'browser tab'})`, async ({
      page,
    }, testInfo) => {
      test.setTimeout(120_000)
      if (standalone) await stubStandalone(page)
      await reachSecondModelStep(page, testInfo)
      if (standalone) {
        expect(
          await page.evaluate(() => window.matchMedia('(display-mode: standalone)').matches)
        ).toBe(true)
      }
      await installSampler(page)
      await selectTutorialModelCheckbox(
        page,
        TUTORIAL_MODEL_IDS[1]!,
        TUTORIAL_PROVIDERS[1]!,
        testInfo,
        {
          requireMinSelected: 2,
        }
      )
      await waitForRecordedPrompt(page)

      const { samples, probe } = await stopSampler(page)
      const enter = samples.filter(sample => sample.step === 'enter-prompt')
      const opaqueAt = enter.findIndex(
        sample =>
          sample.opacity > 0.9 &&
          !sample.transitioning &&
          !sample.settling &&
          !sample.locking &&
          sample.title.includes('Enter Your Prompt')
      )
      expect(opaqueAt, 'step 5 tooltip became visible').toBeGreaterThan(-1)
      const revealed = enter[opaqueAt]!
      expect(revealed.header).toMatch(/Step 5 of/)
      expect(composerInView(revealed)).toBe(true)

      const before = enter.slice(0, opaqueAt)
      const locking = before.filter(sample => sample.locking)
      expect(locking.length, 'the scroll lock should be on while the page moves').toBeGreaterThan(2)
      // A later correction, if the keyboard moves the composer, starts only
      // after a sample shows the lock off. A timer stall is not that.
      const streak = longestLockingRun(before)
      const start = streak[0]!
      const end = streak[streak.length - 1]!
      const travelPx = start.scroll - end.scroll
      const trace = streak.map(sample => `${sample.t}:${sample.scroll}`).join(' ')
      expect(
        travelPx,
        `scroll should move up toward the composer (${start.scroll} → ${end.scroll}) [${trace}]`
      ).toBeGreaterThan(40)
      const between = streak.filter(
        sample =>
          Math.abs(sample.scroll - start.scroll) > 8 && Math.abs(sample.scroll - end.scroll) > 8
      )
      expect(between.length, 'scroll should pass through intermediate positions').toBeGreaterThan(2)
      expect(end.t - start.t, `scroll lasted ${end.t - start.t}ms`).toBeGreaterThanOrEqual(450)
      expect(end.t - start.t, `scroll lasted ${end.t - start.t}ms`).toBeLessThanOrEqual(900)

      const earlyCard = before.filter(
        sample =>
          sample.opacity > 0.5 && !sample.transitioning && Math.abs(sample.scroll - end.scroll) > 24
      )
      expect(earlyCard, 'tooltip should stay hidden until the scroll settles').toHaveLength(0)
      expect(
        locking.filter(sample => sample.cutout),
        'spotlight cutout should stay hidden during the scroll'
      ).toHaveLength(0)

      let previous = start.scroll
      for (const sample of streak) {
        expect(sample.scroll, 'scroll should keep moving toward the composer').toBeLessThanOrEqual(
          previous + 8
        )
        previous = sample.scroll
      }
      expect(composerInView(revealed)).toBe(true)

      expect(probe, 'a tap should be attempted while the scroll is running').not.toBeNull()
      expect(probe?.defaultPrevented, 'the tap should be cancelled').toBe(true)
      if (probe?.before != null) expect(probe.after).toBe(probe.before)
    })
  }

  test('reduced motion jumps to the prompt without the eased scroll', async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await reachSecondModelStep(page, testInfo)
    await installSampler(page)
    await selectTutorialModelCheckbox(
      page,
      TUTORIAL_MODEL_IDS[1]!,
      TUTORIAL_PROVIDERS[1]!,
      testInfo,
      {
        requireMinSelected: 2,
      }
    )
    await waitForRecordedPrompt(page)

    const { samples } = await stopSampler(page)
    expect(samples.some(sample => sample.locking)).toBe(false)
    const enter = samples.filter(sample => sample.step === 'enter-prompt')
    const opaqueAt = enter.findIndex(
      sample =>
        promptStepSettled(sample) ||
        (sample.opacity > 0.9 &&
          !sample.transitioning &&
          !sample.settling &&
          sample.title.includes('Enter Your Prompt'))
    )
    expect(opaqueAt).toBeGreaterThan(-1)
    const revealed = enter[opaqueAt]!
    expect(composerInView(revealed)).toBe(true)
    const start = enter[0]!
    const between = enter
      .slice(0, opaqueAt)
      .filter(
        sample =>
          Math.abs(sample.scroll - start.scroll) > 8 &&
          Math.abs(sample.scroll - revealed.scroll) > 8
      )
    expect(
      between.length,
      'reduced motion should not ease through the distance'
    ).toBeLessThanOrEqual(1)
  })
})

const DESKTOP_SHOT_DIR = '/opt/cursor/artifacts/desktop-tutorial-transitions'

async function saveDesktopShot(page: Page, name: string): Promise<void> {
  mkdirSync(DESKTOP_SHOT_DIR, { recursive: true })
  await page.screenshot({ path: `${DESKTOP_SHOT_DIR}/${name}.png` })
}

test.describe('desktop eased tutorial scrolls', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'desktop chromium only')
    await page.setViewportSize({ width: 1440, height: 900 })
  })

  test('step 1 eases from the hero down to the first provider', async ({ page }) => {
    test.setTimeout(120_000)
    await page.route('**/api/models', route => route.fulfill({ json: MOCK_MODELS_RESPONSE }))
    await page.goto('/')
    await installSampler(page)
    await page.getByRole('button', { name: 'Start Tutorial' }).click()
    await page.waitForFunction(
      attr => {
        if (!document.documentElement.hasAttribute(attr)) return false
        const doc = document.scrollingElement as HTMLElement | null
        const app = document.querySelector('.app') as HTMLElement | null
        const y = Math.max(window.scrollY, doc?.scrollTop ?? 0, app?.scrollTop ?? 0)
        return y > 40
      },
      PROMPT_SCROLL_ATTR,
      { timeout: 8000 }
    )
    await saveDesktopShot(page, '01-opening-scroll-mid')
    await waitForRecordedExpand(page)
    await saveDesktopShot(page, '02-opening-first-provider')

    const { samples, probe } = await stopSampler(page)
    const expand = samples.filter(sample => sample.step === 'expand-provider')
    const opaqueAt = expand.findIndex(
      sample =>
        sample.opacity > 0.9 &&
        !sample.transitioning &&
        !sample.settling &&
        !sample.locking &&
        sample.title.includes('Expand')
    )
    expect(opaqueAt, 'step 1 tooltip became visible').toBeGreaterThan(-1)
    const revealed = expand[opaqueAt]!
    expect(revealed.header).toMatch(/Step 1 of/)
    expect(providerInView(revealed), 'the first provider should be in view').toBe(true)

    const before = expand.slice(0, opaqueAt)
    const locking = before.filter(sample => sample.locking)
    expect(locking.length, 'the scroll lock should be on while the page moves').toBeGreaterThan(2)
    const streak = longestLockingRun(before)
    const start = streak[0]!
    const end = streak[streak.length - 1]!
    const travelPx = end.scroll - start.scroll
    expect(travelPx, 'scroll should move down toward the first provider').toBeGreaterThan(40)
    const between = streak.filter(
      sample =>
        Math.abs(sample.scroll - start.scroll) > 8 && Math.abs(sample.scroll - end.scroll) > 8
    )
    expect(between.length, 'scroll should pass through intermediate positions').toBeGreaterThan(2)
    expect(end.t - start.t).toBeGreaterThanOrEqual(450)
    expect(end.t - start.t).toBeLessThanOrEqual(900)
    const earlyCard = before.filter(
      sample =>
        sample.opacity > 0.5 && !sample.transitioning && Math.abs(sample.scroll - end.scroll) > 24
    )
    expect(earlyCard, 'tooltip should stay hidden until the scroll settles').toHaveLength(0)
    expect(
      locking.filter(sample => sample.cutout),
      'spotlight cutout should stay hidden during the scroll'
    ).toHaveLength(0)
    expect(probe?.defaultPrevented, 'a tap during the scroll should be cancelled').toBe(true)
  })

  test('step 1 reduced motion jumps to the first provider', async ({ page }) => {
    test.setTimeout(120_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openTutorialFromHero(page)
    await waitForRecordedExpand(page)
    const { samples } = await stopSampler(page)
    expect(samples.some(sample => sample.locking)).toBe(false)
    const expand = samples.filter(sample => sample.step === 'expand-provider')
    const opaqueAt = expand.findIndex(
      sample =>
        sample.opacity > 0.9 &&
        !sample.transitioning &&
        !sample.settling &&
        sample.title.includes('Expand')
    )
    expect(opaqueAt).toBeGreaterThan(-1)
    expect(providerInView(expand[opaqueAt]!)).toBe(true)
  })

  test('step 5 eases from the model list up to the composer', async ({ page }, testInfo) => {
    test.setTimeout(120_000)
    await reachSecondModelStep(page, testInfo)
    await installSampler(page)
    await selectTutorialModelCheckbox(
      page,
      TUTORIAL_MODEL_IDS[1]!,
      TUTORIAL_PROVIDERS[1]!,
      testInfo,
      { requireMinSelected: 2 }
    )
    await page.waitForFunction(
      attr => {
        const w = window as Window & { __desktopScrollStart?: number }
        const doc = document.scrollingElement as HTMLElement | null
        const app = document.querySelector('.app') as HTMLElement | null
        const y = Math.max(window.scrollY, doc?.scrollTop ?? 0, app?.scrollTop ?? 0)
        if (!document.documentElement.hasAttribute(attr)) {
          w.__desktopScrollStart = undefined
          return false
        }
        if (w.__desktopScrollStart == null) w.__desktopScrollStart = y
        return w.__desktopScrollStart - y > 40
      },
      PROMPT_SCROLL_ATTR,
      { timeout: 8000 }
    )
    await saveDesktopShot(page, '05-step5-scroll-up-mid')
    await waitForRecordedPrompt(page)
    await saveDesktopShot(page, '06-step5-composer')

    const { samples, probe } = await stopSampler(page)
    const enter = samples.filter(sample => sample.step === 'enter-prompt')
    const opaqueAt = enter.findIndex(
      sample =>
        sample.opacity > 0.9 &&
        !sample.transitioning &&
        !sample.settling &&
        !sample.locking &&
        sample.title.includes('Enter Your Prompt')
    )
    expect(opaqueAt, 'step 5 tooltip became visible').toBeGreaterThan(-1)
    const revealed = enter[opaqueAt]!
    expect(revealed.header).toMatch(/Step 5 of/)
    expect(composerInView(revealed)).toBe(true)

    const before = enter.slice(0, opaqueAt)
    const locking = before.filter(sample => sample.locking)
    expect(locking.length, 'the scroll lock should be on while the page moves').toBeGreaterThan(2)
    const streak = longestLockingRun(before)
    const start = streak[0]!
    const end = streak[streak.length - 1]!
    const travelPx = start.scroll - end.scroll
    expect(travelPx, 'scroll should move up toward the composer').toBeGreaterThan(40)
    const between = streak.filter(
      sample =>
        Math.abs(sample.scroll - start.scroll) > 8 && Math.abs(sample.scroll - end.scroll) > 8
    )
    expect(between.length, 'scroll should pass through intermediate positions').toBeGreaterThan(2)
    expect(end.t - start.t).toBeGreaterThanOrEqual(450)
    expect(end.t - start.t).toBeLessThanOrEqual(900)
    const earlyCard = before.filter(
      sample =>
        sample.opacity > 0.5 && !sample.transitioning && Math.abs(sample.scroll - end.scroll) > 24
    )
    expect(earlyCard, 'tooltip should stay hidden until the scroll settles').toHaveLength(0)
    expect(
      locking.filter(sample => sample.cutout),
      'spotlight cutout should stay hidden during the scroll'
    ).toHaveLength(0)
    let previous = start.scroll
    for (const sample of streak) {
      expect(sample.scroll).toBeLessThanOrEqual(previous + 8)
      previous = sample.scroll
    }
    expect(probe?.defaultPrevented, 'a tap during the scroll should be cancelled').toBe(true)
  })

  test('step 5 reduced motion jumps to the composer', async ({ page }, testInfo) => {
    test.setTimeout(120_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await reachSecondModelStep(page, testInfo)
    await installSampler(page)
    await selectTutorialModelCheckbox(
      page,
      TUTORIAL_MODEL_IDS[1]!,
      TUTORIAL_PROVIDERS[1]!,
      testInfo,
      { requireMinSelected: 2 }
    )
    await waitForRecordedPrompt(page)
    const { samples } = await stopSampler(page)
    expect(samples.some(sample => sample.locking)).toBe(false)
    const enter = samples.filter(sample => sample.step === 'enter-prompt')
    const opaqueAt = enter.findIndex(
      sample =>
        sample.opacity > 0.9 &&
        !sample.transitioning &&
        !sample.settling &&
        sample.title.includes('Enter Your Prompt')
    )
    expect(opaqueAt).toBeGreaterThan(-1)
    expect(composerInView(enter[opaqueAt]!)).toBe(true)
  })
})

test.describe('mobile step 1 scrolls from the hero down to Select Models', () => {
  test.beforeEach(async ({ page: _page }, testInfo) => {
    test.skip(!phoneProject(testInfo.project.name), 'Pixel 5 and iPhone 12 only')
  })

  for (const standalone of [false, true]) {
    test(`step 1 appears after the scroll (${standalone ? 'standalone' : 'browser tab'})`, async ({
      page,
    }) => {
      test.setTimeout(120_000)
      if (standalone) await stubStandalone(page)
      await openTutorialFromHero(page)
      if (standalone) {
        expect(
          await page.evaluate(() => window.matchMedia('(display-mode: standalone)').matches)
        ).toBe(true)
      }
      await waitForRecordedExpand(page)

      const { samples, probe } = await stopSampler(page)
      const expand = samples.filter(sample => sample.step === 'expand-provider')
      const opaqueAt = expand.findIndex(
        sample =>
          sample.opacity > 0.9 &&
          !sample.transitioning &&
          !sample.settling &&
          !sample.locking &&
          sample.title.includes('Expand')
      )
      expect(opaqueAt, 'step 1 tooltip became visible').toBeGreaterThan(-1)
      const revealed = expand[opaqueAt]!
      expect(revealed.header).toMatch(/Step 1 of/)
      expect(providerInView(revealed), 'the first provider should be in view').toBe(true)

      const before = expand.slice(0, opaqueAt)
      const locking = before.filter(sample => sample.locking)
      expect(locking.length, 'the scroll lock should be on while the page moves').toBeGreaterThan(2)
      const streak = longestLockingRun(before)
      const start = streak[0]!
      const end = streak[streak.length - 1]!
      const travelPx = end.scroll - start.scroll
      const trace = streak.map(sample => `${sample.t}:${sample.scroll}`).join(' ')
      expect(
        travelPx,
        `scroll should move down toward Select Models (${start.scroll} → ${end.scroll}) [${trace}]`
      ).toBeGreaterThan(40)
      const between = streak.filter(
        sample =>
          Math.abs(sample.scroll - start.scroll) > 8 && Math.abs(sample.scroll - end.scroll) > 8
      )
      expect(between.length, 'scroll should pass through intermediate positions').toBeGreaterThan(2)
      expect(end.t - start.t, `scroll lasted ${end.t - start.t}ms`).toBeGreaterThanOrEqual(450)
      expect(end.t - start.t, `scroll lasted ${end.t - start.t}ms`).toBeLessThanOrEqual(900)

      const earlyCard = before.filter(
        sample =>
          sample.opacity > 0.5 && !sample.transitioning && Math.abs(sample.scroll - end.scroll) > 24
      )
      expect(earlyCard, 'tooltip should stay hidden until the scroll settles').toHaveLength(0)
      expect(
        locking.filter(sample => sample.cutout),
        'spotlight cutout should stay hidden during the scroll'
      ).toHaveLength(0)

      let previous = start.scroll
      for (const sample of streak) {
        expect(
          sample.scroll,
          'scroll should keep moving toward Select Models'
        ).toBeGreaterThanOrEqual(previous - 8)
        previous = sample.scroll
      }

      expect(probe, 'a tap should be attempted while the scroll is running').not.toBeNull()
      expect(probe?.defaultPrevented, 'the tap should be cancelled').toBe(true)
      if (probe?.before != null) expect(probe.after).toBe(probe.before)
    })
  }

  test('reduced motion jumps to Select Models without the eased scroll', async ({ page }) => {
    test.setTimeout(120_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openTutorialFromHero(page)
    await waitForRecordedExpand(page)

    const { samples } = await stopSampler(page)
    expect(samples.some(sample => sample.locking)).toBe(false)
    const expand = samples.filter(sample => sample.step === 'expand-provider')
    const opaqueAt = expand.findIndex(
      sample =>
        sample.opacity > 0.9 &&
        !sample.transitioning &&
        !sample.settling &&
        sample.title.includes('Expand')
    )
    expect(opaqueAt).toBeGreaterThan(-1)
    const revealed = expand[opaqueAt]!
    expect(providerInView(revealed)).toBe(true)
    const start = expand[0]!
    const between = expand
      .slice(0, opaqueAt)
      .filter(
        sample =>
          Math.abs(sample.scroll - start.scroll) > 8 &&
          Math.abs(sample.scroll - revealed.scroll) > 8
      )
    expect(
      between.length,
      'reduced motion should not ease through the distance'
    ).toBeLessThanOrEqual(1)
  })
})
