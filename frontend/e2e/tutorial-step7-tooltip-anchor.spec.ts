import fs from 'node:fs'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import {
  getProvidersForModelIds,
  resolveStarterSelectionModelIds,
} from '../src/utils/starterSelectionModels'

import { mockComparisonStream } from './helpers/mockModels'
import { dismissMobileBlockers } from './helpers/modelCheckbox'
import {
  completeTutorialPromptInput,
  expandTutorialProvider,
  runTutorialComparison,
  selectTutorialModelCheckbox,
  tutorialTooltip,
} from './helpers/tutorialFlow'

/**
 * Step 7 keeps the tooltip card and its upward caret on the composer spotlight
 * while the page scrolls. The arrow is 10px, so the card sits that far under
 * the composer ring. A gap much larger than that is the card floating in the dim.
 */
const MAX_CARD_GAP_PX = 16
const MAX_ARROW_GAP_PX = 8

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

const MOCK_MODELS_RESPONSE = {
  models: Object.values(MOCK_MODELS).flat(),
  models_by_provider: MOCK_MODELS,
}

const TUTORIAL_MODEL_IDS = resolveStarterSelectionModelIds(MOCK_MODELS)
const TUTORIAL_PROVIDERS = getProvidersForModelIds(MOCK_MODELS, TUTORIAL_MODEL_IDS)

const ARTIFACT_DIR = '/opt/cursor/artifacts/tutorial-step7-tooltip'

interface AnchorSample {
  label: string
  title: string
  scrollTop: number
  composerTop: number | null
  composerBottom: number | null
  ringTop: number | null
  ringBottom: number | null
  resultsRingTop: number | null
  resultsTop: number | null
  tipTop: number | null
  tipBottom: number | null
  arrowTop: number | null
  arrowDirection: string | null
  tipPosition: string | null
  layerPosition: string | null
  cardGap: number | null
  arrowGap: number | null
  composerInView: boolean
  hint: string | null
  opacity: number
  visualOffsetTop: number
  visualHeight: number
  innerHeight: number
}

function deviceSlug(projectName: string): string {
  if (projectName.includes('iPhone')) return 'iphone12'
  if (projectName.includes('Pixel')) return 'pixel5'
  return 'other'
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
  try {
    const client = await page.context().newCDPSession(page)
    await client.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'display-mode', value: 'standalone' }],
    })
  } catch {
    // WebKit has no CDP session. The matchMedia override still selects standalone.
  }
}

async function reachFollowUpStep(page: Page, testInfo: TestInfo): Promise<void> {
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

async function readAnchor(page: Page, label: string): Promise<AnchorSample> {
  return page.evaluate(label => {
    const app = document.querySelector('.app') as HTMLElement | null
    const scroller =
      app &&
      app.scrollHeight > app.clientHeight + 1 &&
      app.clientHeight <= (window.visualViewport?.height ?? window.innerHeight) + 1
        ? app
        : ((document.scrollingElement as HTMLElement | null) ?? document.documentElement)
    const composer = document.querySelector(
      '[data-after-results-composer-slot] .composer:not(.composer-placeholder)'
    ) as HTMLElement | null
    const ring = document.querySelector(
      '.mobile-tutorial-backdrop-follow-up-composer-ring, .tutorial-backdrop-follow-up-composer-ring'
    ) as HTMLElement | null
    const resultsRing = document.querySelector(
      '.mobile-tutorial-backdrop-follow-up-results-ring, .tutorial-backdrop-follow-up-results-ring'
    ) as HTMLElement | null
    const results = document.querySelector('.results-section') as HTMLElement | null
    const tip = document.querySelector(
      '.mobile-tutorial-tooltip, .tutorial-tooltip'
    ) as HTMLElement | null
    const arrow = tip?.querySelector(
      '.mobile-tutorial-arrow, .tutorial-arrow'
    ) as HTMLElement | null
    const layer = document.querySelector('.tutorial-scroll-layer') as HTMLElement | null
    const hint = document.querySelector('.mobile-tutorial-scroll-indicator')
    const composerBox = composer?.getBoundingClientRect() ?? null
    const ringBox = ring?.getBoundingClientRect() ?? null
    const tipBox = tip?.getBoundingClientRect() ?? null
    const arrowBox = arrow?.getBoundingClientRect() ?? null
    const vh = window.innerHeight
    const composerInView = Boolean(
      composerBox && composerBox.height > 20 && composerBox.bottom > 8 && composerBox.top < vh - 8
    )
    const style = tip ? getComputedStyle(tip) : null
    const opacity = style ? Number(style.opacity) : 0
    const cardGap =
      ringBox && tipBox && tipBox.height > 2 ? Math.round(tipBox.top - ringBox.bottom) : null
    const arrowGap =
      ringBox && arrowBox && arrowBox.height > 1 ? Math.round(arrowBox.top - ringBox.bottom) : null
    return {
      label,
      title:
        document.querySelector('.mobile-tutorial-tooltip-title, .tutorial-tooltip-title')
          ?.textContent ?? '',
      scrollTop: Math.round(scroller.scrollTop),
      composerTop: composerBox ? Math.round(composerBox.top) : null,
      composerBottom: composerBox ? Math.round(composerBox.bottom) : null,
      ringTop: ringBox ? Math.round(ringBox.top) : null,
      ringBottom: ringBox ? Math.round(ringBox.bottom) : null,
      resultsRingTop: resultsRing ? Math.round(resultsRing.getBoundingClientRect().top) : null,
      resultsTop: results ? Math.round(results.getBoundingClientRect().top) : null,
      tipTop: tipBox && tipBox.height > 2 ? Math.round(tipBox.top) : null,
      tipBottom: tipBox && tipBox.height > 2 ? Math.round(tipBox.bottom) : null,
      arrowTop: arrowBox && arrowBox.height > 1 ? Math.round(arrowBox.top) : null,
      arrowDirection: arrow
        ? (Array.from(arrow.classList).find(name => name.includes('arrow-')) ?? null)
        : null,
      tipPosition: style?.position ?? null,
      layerPosition: layer ? getComputedStyle(layer).position : null,
      cardGap,
      arrowGap,
      composerInView,
      hint: hint?.textContent?.trim() ?? null,
      opacity: Number.isFinite(opacity) ? opacity : 0,
      visualOffsetTop: Math.round(window.visualViewport?.offsetTop ?? 0),
      visualHeight: Math.round(window.visualViewport?.height ?? 0),
      innerHeight: vh,
    }
  }, label)
}

async function heroComposerInView(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const hero = document.querySelector(
      '.composer-hero-mirror .composer:not(.composer-placeholder)'
    ) as HTMLElement | null
    if (!hero) return false
    const box = hero.getBoundingClientRect()
    return box.height > 20 && box.bottom > 8 && box.top < window.innerHeight - 8
  })
}

async function readHeroAnchor(page: Page): Promise<{
  anchored: boolean
  ringOnHero: boolean
  belowGap: number | null
  aboveGap: number | null
}> {
  return page.evaluate(() => {
    const hero = document.querySelector(
      '.composer-hero-mirror .composer:not(.composer-placeholder)'
    ) as HTMLElement | null
    const ring = document.querySelector(
      '.mobile-tutorial-backdrop-follow-up-composer-ring, .tutorial-backdrop-follow-up-composer-ring'
    ) as HTMLElement | null
    const tip = document.querySelector(
      '.mobile-tutorial-tooltip, .tutorial-tooltip'
    ) as HTMLElement | null
    if (!hero || !ring || !tip) {
      return { anchored: false, ringOnHero: false, belowGap: null, aboveGap: null }
    }
    const heroBox = hero.getBoundingClientRect()
    const ringBox = ring.getBoundingClientRect()
    const tipBox = tip.getBoundingClientRect()
    const ringOnHero =
      Math.abs(ringBox.top - heroBox.top) < 24 && Math.abs(ringBox.bottom - heroBox.bottom) < 24
    const belowGap = Math.round(tipBox.top - ringBox.bottom)
    const aboveGap = Math.round(ringBox.top - tipBox.bottom)
    const anchored =
      ringOnHero && ((belowGap >= 0 && belowGap <= 16) || (aboveGap >= 0 && aboveGap <= 16))
    return { anchored, ringOnHero, belowGap, aboveGap }
  })
}

function anchorFailure(sample: AnchorSample): string | null {
  if (!sample.title.includes('Continue the Conversation')) return `title ${sample.title}`
  if (sample.hint) return null
  if (!sample.composerInView) return null
  if (!(sample.opacity > 0.9)) return `opacity ${sample.opacity}`
  if (sample.cardGap == null || sample.arrowGap == null) return 'missing tooltip or composer ring'
  if (sample.cardGap < 0 || sample.cardGap > MAX_CARD_GAP_PX) {
    return `card gap ${sample.cardGap}px (max ${MAX_CARD_GAP_PX})`
  }
  if (Math.abs(sample.arrowGap) > MAX_ARROW_GAP_PX) {
    return `arrow gap ${sample.arrowGap}px (max ${MAX_ARROW_GAP_PX})`
  }
  if (sample.resultsTop != null && sample.resultsRingTop != null) {
    if (Math.abs(sample.resultsRingTop - sample.resultsTop) > 20) {
      return `results ring off target by ${sample.resultsRingTop - sample.resultsTop}px`
    }
  }
  return null
}

async function settleAnchor(page: Page, label: string, requireCard = false): Promise<AnchorSample> {
  let previous = ''
  let stable: AnchorSample | null = null
  await expect
    .poll(
      async () => {
        const sample = await readAnchor(page, label)
        if (requireCard) {
          const ready =
            sample.opacity > 0.9 &&
            sample.cardGap != null &&
            sample.title.includes('Continue the Conversation') &&
            !sample.hint
          if (!ready) {
            previous = ''
            stable = sample
            return `waiting opacity=${sample.opacity} gap=${sample.cardGap} hint=${sample.hint ?? ''}`
          }
        }
        const key = [
          sample.scrollTop,
          sample.composerTop,
          sample.tipTop,
          sample.cardGap,
          sample.hint ?? '',
          sample.opacity,
        ].join(':')
        const same = key === previous
        previous = key
        if (same) stable = sample
        return same ? 'stable' : key
      },
      { timeout: requireCard ? 25_000 : 8_000, intervals: [100] }
    )
    .toBe('stable')
  return stable ?? (await readAnchor(page, label))
}

async function scrollPageBy(page: Page, delta: number): Promise<number> {
  return page.evaluate(delta => {
    const app = document.querySelector('.app') as HTMLElement | null
    const scroller =
      app &&
      app.scrollHeight > app.clientHeight + 1 &&
      app.clientHeight <= (window.visualViewport?.height ?? window.innerHeight) + 1
        ? app
        : ((document.scrollingElement as HTMLElement | null) ?? document.documentElement)
    const before = scroller.scrollTop
    const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
    const next = Math.max(0, Math.min(before + delta, max))
    scroller.scrollTop = next
    scroller.dispatchEvent(new Event('scroll'))
    window.dispatchEvent(new Event('scroll'))
    return Math.round(scroller.scrollTop - before)
  }, delta)
}

async function saveShot(page: Page, name: string): Promise<void> {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
  await page.screenshot({ path: `${ARTIFACT_DIR}/${name}.png`, fullPage: false })
}

test.describe('step 7 tooltip stays on the composer while scrolling', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'Mobile Safari - iPhone 12' &&
        testInfo.project.name !== 'Mobile Chrome - Pixel 5',
      'Pixel 5 and iPhone 12 only'
    )
    if (testInfo.project.name === 'Mobile Chrome - Pixel 5') {
      await page.setViewportSize({ width: 393, height: 851 })
    }
    await page.route('**/api/models', route => route.fulfill({ json: MOCK_MODELS_RESPONSE }))
  })

  for (const mode of ['browser', 'standalone'] as const) {
    test(`tooltip stays anchored through partial and full scrolls (${mode})`, async ({
      page,
    }, testInfo) => {
      test.setTimeout(180_000)
      if (mode === 'standalone') await emulateStandalone(page)
      await mockComparisonStream(page)
      await reachFollowUpStep(page, testInfo)
      await completeTutorialPromptInput(page, 'Hello from the step 7 anchor test.', testInfo)
      await runTutorialComparison(page, testInfo, 25_000, 'Hello from the step 7 anchor test.')
      await expect(tutorialTooltip(page).first()).toContainText('Continue the Conversation', {
        timeout: 25_000,
      })

      const slug = `${deviceSlug(testInfo.project.name)}-${mode}`
      const samples: AnchorSample[] = []
      const record = async (label: string, requireCard = false) => {
        const sample = await settleAnchor(page, label, requireCard)
        samples.push(sample)
        fs.mkdirSync(ARTIFACT_DIR, { recursive: true })
        fs.writeFileSync(`${ARTIFACT_DIR}/${slug}-${label}.json`, JSON.stringify(sample, null, 2))
        await saveShot(page, `${slug}-${label}`)
        return sample
      }

      const seated = await record('seated', true)
      expect(anchorFailure(seated), JSON.stringify(seated)).toBeNull()

      const up = await scrollPageBy(page, -90)
      expect(Math.abs(up), 'partial scroll up should move the page').toBeGreaterThan(40)
      const afterUp = await record('partial-up', true)
      expect(anchorFailure(afterUp), JSON.stringify(afterUp)).toBeNull()

      const down = await scrollPageBy(page, 160)
      expect(
        down,
        'partial scroll down should move the composer up in the viewport'
      ).toBeGreaterThan(40)
      const afterDown = await record('partial-down', true)
      expect(anchorFailure(afterDown), JSON.stringify(afterDown)).toBeNull()
      expect(afterDown.composerInView, JSON.stringify(afterDown)).toBe(true)

      await scrollPageBy(page, -4000)
      const atTop = await record('scrolled-to-responses')
      const heroInView = await heroComposerInView(page)
      if (!atTop.composerInView && !heroInView) {
        expect(atTop.hint ?? '', JSON.stringify(atTop)).toContain('Scroll back')
        expect(tutorialTooltip(page)).toHaveCount(0)
      } else if (!atTop.composerInView && heroInView) {
        // Scrolling to the top of the page puts the hero composer in view.
        // The card follows that composer instead of asking the reader to scroll back.
        expect(atTop.hint, JSON.stringify(atTop)).toBeNull()
        expect(atTop.opacity, JSON.stringify(atTop)).toBeGreaterThan(0.9)
        const heroAnchor = await readHeroAnchor(page)
        expect(heroAnchor.anchored, JSON.stringify(heroAnchor)).toBe(true)
      } else {
        expect(anchorFailure(atTop), JSON.stringify(atTop)).toBeNull()
      }

      await page.evaluate(() => {
        document
          .querySelector('[data-after-results-composer-slot] .composer:not(.composer-placeholder)')
          ?.scrollIntoView({ block: 'center', inline: 'nearest' })
      })
      const returned = await record('back-at-composer', true)
      expect(returned.hint, JSON.stringify(returned)).toBeNull()
      expect(anchorFailure(returned), JSON.stringify(returned)).toBeNull()

      await scrollPageBy(page, -50)
      await scrollPageBy(page, 70)
      const afterRound = await record('after-roundtrip', true)
      expect(anchorFailure(afterRound), JSON.stringify(samples.concat(afterRound))).toBeNull()

      // Step 7 freezes the tooltip once it is opaque and only repaints the
      // rings when the composer's content box moves. A phone scroll can shrink
      // the hero (toolbar or status bar) or the results block by about that
      // amount, which pulls the composer up and leaves the caret in the gap.
      const heroShift = await page.evaluate(() => {
        const hero = document.querySelector('.hero-section') as HTMLElement | null
        if (!hero) return 0
        const height = hero.getBoundingClientRect().height
        const next = Math.max(120, Math.round(height - 72))
        hero.style.maxHeight = 'none'
        hero.style.minHeight = `${next}px`
        hero.style.height = `${next}px`
        return Math.round(height - next)
      })
      expect(
        heroShift,
        'hero shrink should move the composer in content coordinates'
      ).toBeGreaterThan(60)
      const afterShrink = await record('after-hero-shrink', true)
      expect(anchorFailure(afterShrink), JSON.stringify(afterShrink)).toBeNull()

      await scrollPageBy(page, -80)
      await scrollPageBy(page, 110)
      const afterShrinkScroll = await record('after-shrink-scroll', true)
      expect(anchorFailure(afterShrinkScroll), JSON.stringify(afterShrinkScroll)).toBeNull()

      const pushed = await page.evaluate(() => {
        const app = document.querySelector('.app') as HTMLElement | null
        const scroller =
          app &&
          app.scrollHeight > app.clientHeight + 1 &&
          app.clientHeight <= (window.visualViewport?.height ?? window.innerHeight) + 1
            ? app
            : ((document.scrollingElement as HTMLElement | null) ?? document.documentElement)
        const composer = document.querySelector(
          '[data-after-results-composer-slot] .composer:not(.composer-placeholder)'
        ) as HTMLElement | null
        if (!scroller || !composer) return { direction: 'missing' }
        const before = scroller.scrollTop
        const rect = composer.getBoundingClientRect()
        const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
        scroller.scrollTop = Math.max(
          0,
          Math.min(before + (rect.top - window.innerHeight - 24), max)
        )
        const after = composer.getBoundingClientRect()
        return {
          direction: after.top >= window.innerHeight - 1 ? 'down' : 'visible',
          top: Math.round(after.top),
        }
      })
      expect(pushed.direction, JSON.stringify(pushed)).toBe('down')
      await expect(page.locator('.mobile-tutorial-scroll-indicator')).toContainText(
        'Scroll back to continue',
        { timeout: 8_000 }
      )
      await expect(page.locator('.mobile-tutorial-scroll-indicator')).toHaveClass(/scroll-down/)
      await expect(tutorialTooltip(page)).toHaveCount(0)
    })
  }
})
