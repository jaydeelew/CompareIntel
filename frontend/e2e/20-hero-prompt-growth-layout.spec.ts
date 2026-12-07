/**
 * The mobile stack from the capability cards through the provider badges keeps
 * the same gaps at every phone height. A taller prompt grows the hero by the
 * same amount, and the pricing line stays 16px above the hero bottom.
 * Tall-phone and desktop offsets from the hero top stay at the 032c3152 values.
 */
import { expect, test, type Page } from '@playwright/test'

import { CAPABILITY_DEMO_PRESETS } from '../src/data/capabilityDemoPresets'

import { mockComparisonStream, mockModelsApi } from './helpers/mockModels'

const GAP_TOLERANCE_PX = 2
const POSITION_TOLERANCE_PX = 1.5
const STACK_TOLERANCE_PX = 1.5
const HERO_GROWTH_TOLERANCE_PX = 2
const PRICING_GAP_PX = 16

/**
 * Tops measured from the hero top on Chromium at 032c3152, badges on.
 * Short phones no longer collapse this stack, so 390x640 and 360x740 are
 * covered by the uniform-gap test instead of these absolute tops.
 */
const CONTENT_BASELINES = {
  '390x844': { toggle: 324.4, label: 394.3, prompt: 427.7, credits: 535.7, icons: 571.1 },
  '1280x800': { toggle: 405.2, label: 457, prompt: 500.4, credits: 605.4, icons: 646.5 },
  '1024x768': { toggle: 353.9, label: 405.8, prompt: 449.2, credits: 554.2, icons: 595.3 },
} as const

/**
 * Gaps on a 384x780 phone, where the capability row is at its 11rem cap.
 * Every shorter and taller phone has to match these.
 */
const MOBILE_STACK = {
  // Center ring radius 12.8 lifts the ink 2.1px above the old r=9 capture.
  cardToDots: 30,
  dotsToLabel: 17.3,
  labelToComposer: 16.6,
  composerToModels: 60,
  modelsToBadges: 17,
} as const

type ViewportName = keyof typeof CONTENT_BASELINES

const MAX_HEIGHT_PROMPT = [
  'Line one of a prompt long enough to pass four lines.',
  'Line two keeps the textarea growing toward its cap.',
  'Line three is where the mobile box starts to scroll.',
  'Line four is past the height the earlier tests typed.',
  'Line five fills the desktop cap.',
  'Line six is still more text inside the scrollable box.',
].join('\n')

interface HeroGaps {
  gapPricingHero: number
  gapPromptCredits: number
  gapPromptIcons: number | null
  promptScrollable: boolean
  promptLines: number
  overlapCredits: boolean
  overlapIcons: boolean
  heroH: number
  promptH: number
  toggleTop: number
  labelTop: number
  promptTop: number
  creditsTop: number
  iconsTop: number | null
}

async function prepare(page: Page, badges: boolean): Promise<void> {
  await page.addInitScript(showBadges => {
    if (!showBadges) localStorage.clear()
    localStorage.setItem('compareintel_tutorial_completed', 'true')
    localStorage.setItem('compareintel_welcome_dont_show_again', 'true')
    if (!showBadges) {
      localStorage.setItem('compareintel_starter_selection_opted_out', 'true')
      localStorage.setItem('compareintel_test_comparison_opted_out', 'true')
    }
  }, badges)
  await mockModelsApi(page)
  await mockComparisonStream(page)
  await page.route('**/api/auth/me', async route => {
    await route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ detail: 'Not authenticated' }),
    })
  })
  await page.route('**/api/anonymous-mock-mode-status', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ anonymous_mock_mode_enabled: false, is_development: false }),
    })
  })
}

async function openHome(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await page.locator('.hero-section .hero-pricing-line').waitFor({ state: 'visible' })
  await page.evaluate(() => document.fonts.ready)
  // The badge row is translated on a later frame, and a starter-selection
  // update replaces the node. Wait until the same row holds one top for
  // three frames so a filled row and a reserved row are both at rest.
  await page.waitForFunction(
    () => {
      const row = document.querySelector('.hero-section [data-testid="selected-model-icons"]')
      if (!(row instanceof HTMLElement) || row.dataset.iconShiftPx == null) return false
      const top = String(row.getBoundingClientRect().top)
      if (row.dataset.settleTop !== top) {
        row.dataset.settleTop = top
        row.dataset.settleFrames = '1'
        return false
      }
      const frames = Number(row.dataset.settleFrames ?? '0') + 1
      row.dataset.settleFrames = String(frames)
      return frames >= 3
    },
    undefined,
    { polling: 'raf', timeout: 5000 }
  )
}

async function measure(page: Page): Promise<HeroGaps> {
  const measured = await page.evaluate(() => {
    const hero = document.querySelector('.hero-section')
    const prompt = hero?.querySelector('textarea.hero-input-textarea')
    const credits = hero?.querySelector('.credits-remaining-wrapper')
    const icons = hero?.querySelector('[data-testid="selected-model-icons"]')
    const pricing = hero?.querySelector('.hero-pricing-line')
    if (!hero || !prompt || !credits || !pricing) return null
    const box = (el: Element) => el.getBoundingClientRect()
    const hb = box(hero)
    const pb = box(prompt)
    const cb = box(credits)
    const ib = icons ? box(icons) : null
    const pr = box(pricing)
    const overlaps = (a: DOMRect, b: DOMRect) => a.top < b.bottom - 1 && a.bottom > b.top + 1
    const style = getComputedStyle(prompt)
    const lineHeight = parseFloat(style.lineHeight) || 0
    const pad = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)
    const promptLines = lineHeight > 0 ? Math.round((pb.height - pad) / lineHeight) : 0
    const toggle = hero.querySelector('.hero-view-toggle')
    const label = hero.querySelector('.follow-up-header h2')
    const fromHero = (el: Element | null) => (el ? el.getBoundingClientRect().top - hb.top : null)
    return {
      gapPricingHero: hb.bottom - pr.bottom,
      gapPromptCredits: cb.top - pb.bottom,
      gapPromptIcons: ib ? ib.top - pb.bottom : null,
      promptScrollable: prompt.scrollHeight > prompt.clientHeight + 1,
      promptLines,
      overlapCredits: overlaps(pr, cb),
      overlapIcons: ib ? overlaps(pr, ib) : false,
      heroH: hb.height,
      promptH: pb.height,
      toggleTop: fromHero(toggle) ?? -1,
      labelTop: fromHero(label) ?? -1,
      promptTop: pb.top - hb.top,
      creditsTop: cb.top - hb.top,
      iconsTop: ib ? ib.top - hb.top : null,
    }
  })
  expect(measured, 'hero pricing layout should be measurable').not.toBeNull()
  return measured!
}

function expectSameGaps(actual: HeroGaps, baseline: HeroGaps, label: string): void {
  expect(
    Math.abs(actual.gapPricingHero - baseline.gapPricingHero),
    `${label}: pricing-to-hero gap ${actual.gapPricingHero.toFixed(1)}px vs default ${baseline.gapPricingHero.toFixed(1)}px`
  ).toBeLessThanOrEqual(GAP_TOLERANCE_PX)
  expect(
    Math.abs(actual.gapPromptCredits - baseline.gapPromptCredits),
    `${label}: prompt-to-models gap ${actual.gapPromptCredits.toFixed(1)}px vs default ${baseline.gapPromptCredits.toFixed(1)}px`
  ).toBeLessThanOrEqual(GAP_TOLERANCE_PX)
  if (baseline.gapPromptIcons != null && actual.gapPromptIcons != null) {
    expect(
      Math.abs(actual.gapPromptIcons - baseline.gapPromptIcons),
      `${label}: prompt-to-badges gap ${actual.gapPromptIcons.toFixed(1)}px vs default ${baseline.gapPromptIcons.toFixed(1)}px`
    ).toBeLessThanOrEqual(GAP_TOLERANCE_PX)
  }
  expect(actual.overlapCredits, `${label}: pricing covers the models line`).toBe(false)
  expect(actual.overlapIcons, `${label}: pricing covers the provider badges`).toBe(false)
  expect(
    Math.abs(actual.gapPricingHero - PRICING_GAP_PX),
    `${label}: pricing gap ${actual.gapPricingHero.toFixed(1)}px should be ${PRICING_GAP_PX}px above the hero bottom`
  ).toBeLessThanOrEqual(GAP_TOLERANCE_PX)
}

function expectHeroGrewWithPrompt(
  actual: HeroGaps,
  baseline: HeroGaps,
  label: string,
  mode: 'exact' | 'atLeast'
): void {
  const promptDelta = actual.promptH - baseline.promptH
  const heroDelta = actual.heroH - baseline.heroH
  if (mode === 'exact') {
    expect(
      Math.abs(heroDelta - promptDelta),
      `${label}: hero grew ${heroDelta.toFixed(1)}px but the prompt grew ${promptDelta.toFixed(1)}px`
    ).toBeLessThanOrEqual(HERO_GROWTH_TOLERANCE_PX)
    return
  }
  expect(
    heroDelta,
    `${label}: hero grew ${heroDelta.toFixed(1)}px, less than the prompt's ${promptDelta.toFixed(1)}px`
  ).toBeGreaterThanOrEqual(promptDelta - HERO_GROWTH_TOLERANCE_PX)
}

async function fillPrompt(page: Page, text: string): Promise<void> {
  const area = page.locator('.hero-section textarea.hero-input-textarea')
  await area.fill(text)
  await page.waitForTimeout(300)
}

async function runFormattedMathDemo(page: Page): Promise<void> {
  await page.locator('.capability-tile').nth(2).click()
  const button = page.locator('.capability-tile.flipped .capability-tile-demo-btn')
  await button.waitFor({ state: 'visible' })
  // The flip is still moving, and a coordinate click lands on the tile, which
  // closes it. Dispatch the click on the button the user would press.
  await button.evaluate(el => (el as HTMLButtonElement).click())
  await expect(page.locator('.hero-section textarea.hero-input-textarea')).toHaveValue(
    CAPABILITY_DEMO_PRESETS['formatted-math'].prompt
  )
  await page.waitForTimeout(400)
}

test.describe('Hero prompt growth keeps pricing and badges anchored', () => {
  test.describe.configure({ timeout: 60_000 })
  test('mobile 390 keeps both gaps with badges, the demo, and a max-height prompt', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await prepare(page, true)
    await openHome(page)

    const withBadges = await measure(page)
    expect(withBadges.gapPromptIcons, 'starter badges should be under the prompt').not.toBeNull()

    await runFormattedMathDemo(page)
    const demo = await measure(page)
    expect(demo.promptScrollable, 'the demo prompt should exceed the mobile line cap').toBe(true)
    expect(demo.promptLines).toBeGreaterThanOrEqual(3)
    expectSameGaps(demo, withBadges, '390 demo')
    expectHeroGrewWithPrompt(demo, withBadges, '390 demo', 'atLeast')

    await fillPrompt(page, MAX_HEIGHT_PROMPT)
    const maxed = await measure(page)
    expect(maxed.promptScrollable, 'a 6-line prompt should scroll inside the mobile cap').toBe(true)
    expect(maxed.promptLines).toBeGreaterThanOrEqual(3)
    expectSameGaps(maxed, withBadges, '390 max height')
    expectHeroGrewWithPrompt(maxed, withBadges, '390 max height', 'atLeast')
    expectHeroGrewWithPrompt(maxed, demo, '390 max height after demo', 'exact')
  })

  test('mobile 390 without badges matches the badge gap, including the demo', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await prepare(page, true)
    await openHome(page)
    const withBadges = await measure(page)

    await page.goto('about:blank')
    await prepare(page, false)
    await openHome(page)
    const withoutBadges = await measure(page)
    // Opting out removes the icons, not the reserved row, so the prompt-to-badges
    // gap stays the same as a home that has starter badges.
    expect(
      withoutBadges.gapPromptIcons,
      'opted-out home keeps the reserved badge row'
    ).not.toBeNull()
    expect(
      Math.abs((withoutBadges.gapPromptIcons ?? 0) - (withBadges.gapPromptIcons ?? 0)),
      'reserved row should occupy the same gap as starter badges'
    ).toBeLessThanOrEqual(GAP_TOLERANCE_PX)
    expect(
      Math.abs(withoutBadges.gapPricingHero - withBadges.gapPricingHero),
      'pricing-to-hero gap should not depend on badges'
    ).toBeLessThanOrEqual(GAP_TOLERANCE_PX)
    expect(
      Math.abs(withoutBadges.gapPromptCredits - withBadges.gapPromptCredits)
    ).toBeLessThanOrEqual(GAP_TOLERANCE_PX)

    await runFormattedMathDemo(page)
    const demo = await measure(page)
    expect(demo.gapPromptIcons, 'the demo selects models and shows badges').not.toBeNull()
    expect(demo.promptScrollable).toBe(true)
    expectSameGaps(demo, withBadges, '390 demo without prior badges')
    expectHeroGrewWithPrompt(demo, withoutBadges, '390 demo without prior badges', 'atLeast')
  })

  test('short phone demo keeps both gaps when the flipped card grows the hero', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 640 })
    await prepare(page, true)
    await openHome(page)
    const baseline = await measure(page)
    await runFormattedMathDemo(page)
    const demo = await measure(page)
    expect(demo.promptScrollable).toBe(true)
    expectSameGaps(demo, baseline, '390x640 demo')
    expectHeroGrewWithPrompt(demo, baseline, '390x640 demo', 'atLeast')
  })

  test('desktop 1280 keeps both gaps with badges, after the navbar folds, and at max height', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await prepare(page, true)
    await openHome(page)
    const withBadges = await measure(page)
    expect(withBadges.gapPromptIcons).not.toBeNull()

    // The navbar folds after a few seconds and the hero grows into that space.
    // The pricing gap used to jump from ~17px to ~81px in that state. The
    // folded bar has max-height 0, so it is in the DOM but not visible.
    await page.locator('.app-header-shell--folded').waitFor({ state: 'attached', timeout: 8000 })
    await page.waitForTimeout(500)
    const folded = await measure(page)
    expectSameGaps(folded, withBadges, '1280 after navbar fold')

    await fillPrompt(page, CAPABILITY_DEMO_PRESETS['formatted-math'].prompt)
    const demoPrompt = await measure(page)
    expect(demoPrompt.promptLines).toBeGreaterThanOrEqual(4)
    expectSameGaps(demoPrompt, withBadges, '1280 demo prompt')
    expectHeroGrewWithPrompt(demoPrompt, folded, '1280 demo prompt', 'exact')

    await fillPrompt(page, MAX_HEIGHT_PROMPT)
    const maxed = await measure(page)
    expect(maxed.promptScrollable, 'a 6-line prompt should scroll inside the desktop cap').toBe(
      true
    )
    expect(maxed.promptLines).toBeGreaterThanOrEqual(4)
    expectSameGaps(maxed, withBadges, '1280 max height')
    expectHeroGrewWithPrompt(maxed, folded, '1280 max height', 'exact')

    await page.goto('about:blank')
    await prepare(page, false)
    await openHome(page)
    const withoutBadges = await measure(page)
    expect(
      withoutBadges.gapPromptIcons,
      'desktop keeps the reserved badge row when starter badges are opted out'
    ).not.toBeNull()
    expect(
      Math.abs((withoutBadges.gapPromptIcons ?? 0) - (withBadges.gapPromptIcons ?? 0)),
      `desktop pricing stack should not depend on whether badge icons are filled (with ${withBadges.gapPromptIcons}px, without ${withoutBadges.gapPromptIcons}px)`
    ).toBeLessThanOrEqual(GAP_TOLERANCE_PX)
    expect(
      Math.abs(withoutBadges.gapPricingHero - withBadges.gapPricingHero),
      'desktop pricing-to-hero gap should not depend on badges'
    ).toBeLessThanOrEqual(GAP_TOLERANCE_PX)
  })

  test('default stack matches the pre-#403 offsets from the hero top', async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000)
    // Mobile Chrome is Chromium too, but its device profile shifts the 1024×768
    // stack by ~68px. These numbers were captured on the desktop Chromium project.
    test.skip(
      testInfo.project.name !== 'chromium',
      'pixel baselines were captured on desktop Chromium'
    )
    const viewports: Array<{ name: ViewportName; width: number; height: number }> = [
      { name: '390x844', width: 390, height: 844 },
      { name: '1280x800', width: 1280, height: 800 },
      { name: '1024x768', width: 1024, height: 768 },
    ]

    for (const badges of [true, false]) {
      for (const vp of viewports) {
        await page.setViewportSize({ width: vp.width, height: vp.height })
        await page.goto('about:blank')
        await prepare(page, badges)
        await openHome(page)
        if (badges) {
          await page.waitForFunction(
            () => document.querySelectorAll('input.model-checkbox:checked').length >= 2
          )
          await expect(page.locator('.follow-up-header h2')).toHaveText(/Enter Your Prompt/)
        }
        const measured = await measure(page)
        const expected = CONTENT_BASELINES[vp.name]
        const label = `${vp.name} ${badges ? 'badges' : 'no badges'}`
        expect(
          Math.abs(measured.toggleTop - expected.toggle),
          `${label} toggle`
        ).toBeLessThanOrEqual(POSITION_TOLERANCE_PX)
        expect(Math.abs(measured.labelTop - expected.label), `${label} label`).toBeLessThanOrEqual(
          POSITION_TOLERANCE_PX
        )
        expect(
          Math.abs(measured.promptTop - expected.prompt),
          `${label} composer`
        ).toBeLessThanOrEqual(POSITION_TOLERANCE_PX)
        expect(
          Math.abs(measured.creditsTop - expected.credits),
          `${label} models line`
        ).toBeLessThanOrEqual(POSITION_TOLERANCE_PX)
        if (badges) {
          expect(measured.iconsTop, `${label} badges`).not.toBeNull()
          expect(
            Math.abs((measured.iconsTop ?? 0) - expected.icons),
            `${label} badges`
          ).toBeLessThanOrEqual(POSITION_TOLERANCE_PX)
        } else {
          // No starter icons, but the reserved row holds their place.
          expect(measured.iconsTop, `${label} reserved badge row`).not.toBeNull()
          expect(
            Math.abs((measured.iconsTop ?? 0) - expected.icons),
            `${label} reserved badge row`
          ).toBeLessThanOrEqual(POSITION_TOLERANCE_PX)
        }
        expect(
          Math.abs(measured.gapPricingHero - PRICING_GAP_PX),
          `${label} pricing gap`
        ).toBeLessThanOrEqual(GAP_TOLERANCE_PX)
      }
    }
  })

  test('typing grows the hero by the same amount as the prompt', async ({ page }) => {
    test.setTimeout(120_000)
    const viewports: Array<{ width: number; height: number; lines: number }> = [
      { width: 390, height: 844, lines: 2 },
      { width: 390, height: 640, lines: 3 },
      { width: 360, height: 740, lines: 3 },
      { width: 1280, height: 800, lines: 4 },
      { width: 1024, height: 768, lines: 4 },
    ]
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto('about:blank')
      await prepare(page, true)
      await openHome(page)
      await page.waitForFunction(
        () => document.querySelectorAll('input.model-checkbox:checked').length >= 2
      )
      if (vp.width >= 769) {
        await page
          .locator('.app-header-shell--folded')
          .waitFor({ state: 'attached', timeout: 8000 })
        await page.waitForTimeout(300)
      }
      const before = await measure(page)
      await fillPrompt(page, MAX_HEIGHT_PROMPT)
      const after = await measure(page)
      const label = `${vp.width}x${vp.height} typed`
      expect(after.promptH, `${label} prompt should grow`).toBeGreaterThan(before.promptH + 8)
      expect(after.promptLines).toBeGreaterThanOrEqual(vp.lines)
      expectSameGaps(after, before, label)
      expectHeroGrewWithPrompt(after, before, label, 'exact')
    }
  })

  test('mobile stack gaps match 384x780 at every phone height', async ({ page }, testInfo) => {
    test.setTimeout(120_000)
    const viewports = [
      { width: 384, height: 780 },
      { width: 360, height: 640 },
      { width: 384, height: 700 },
      { width: 412, height: 730 },
      { width: 412, height: 780 },
      { width: 390, height: 844 },
    ]
    let reference: Record<keyof typeof MOBILE_STACK, number> | null = null
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto('about:blank')
      await prepare(page, true)
      await openHome(page)
      await page.waitForFunction(
        () => document.querySelectorAll('input.model-checkbox:checked').length >= 2
      )
      // The cards and the composer animate on separate delays. Measuring during
      // that motion made Firefox report a different card-to-dots gap each run.
      // Skip looping animations so this wait can finish.
      await page.evaluate(async () => {
        const pending = document.getAnimations().filter(animation => {
          const timing = animation.effect?.getComputedTiming()
          return timing == null || timing.iterations !== Infinity
        })
        await Promise.all(pending.map(animation => animation.finished.catch(() => undefined)))
      })
      const measured = await page.evaluate(() => {
        const hero = document.querySelector('.hero-section')
        const prompt = hero?.querySelector('textarea.hero-input-textarea')
        const toggle = hero?.querySelector('.hero-view-toggle')
        const label = hero?.querySelector('.follow-up-header h2')
        const credits = hero?.querySelector('.credits-remaining-wrapper')
        const icons = hero?.querySelector('[data-testid="selected-model-icons"]')
        const pricing = hero?.querySelector('.hero-pricing-line')
        const tiles = hero ? [...hero.querySelectorAll('.capability-tile')] : []
        const circles = hero ? [...hero.querySelectorAll('.hero-view-toggle circle')] : []
        if (!hero || !prompt || !toggle || !label || !credits || !icons || !pricing) return null
        if (tiles.length === 0 || circles.length === 0) return null
        const cardBottom = Math.max(...tiles.map(el => el.getBoundingClientRect().bottom))
        const inkTop = Math.min(...circles.map(el => el.getBoundingClientRect().top))
        const tb = toggle.getBoundingClientRect()
        const lb = label.getBoundingClientRect()
        const pb = prompt.getBoundingClientRect()
        const cb = credits.getBoundingClientRect()
        const ib = icons.getBoundingClientRect()
        const pr = pricing.getBoundingClientRect()
        const hb = hero.getBoundingClientRect()
        const gapScaleRaw = getComputedStyle(document.documentElement)
          .getPropertyValue('--hero-gap-scale')
          .trim()
        const gapScale = gapScaleRaw === '' ? 1 : Number.parseFloat(gapScaleRaw)
        return {
          cardToDots: inkTop - cardBottom,
          dotsToLabel: lb.top - tb.bottom,
          labelToComposer: pb.top - lb.bottom,
          composerToModels: cb.top - pb.bottom,
          modelsToBadges: ib.top - cb.bottom,
          gapPricingHero: hb.bottom - pr.bottom,
          gapScale: Number.isFinite(gapScale) ? gapScale : 1,
          priceBottom: pr.bottom,
          heroBottom: hb.bottom,
          viewportHeight: window.innerHeight,
        }
      })
      const label = `${vp.width}x${vp.height}`
      expect(measured, `${label} stack should be measurable`).not.toBeNull()
      const stack = measured!
      // The hero is sized as the pin minus --navbar-height (64px). A phone
      // header with height:auto can be taller than that variable, so the hero
      // border sits past the fold by the difference. The pricing line is 16px
      // above that border and is what has to stay on screen.
      expect(
        stack.priceBottom,
        `${label} pricing line should stay inside the visible viewport (hero bottom ${stack.heroBottom}px)`
      ).toBeLessThanOrEqual(stack.viewportHeight + 1)
      if (reference == null) {
        reference = {
          cardToDots: stack.cardToDots,
          dotsToLabel: stack.dotsToLabel,
          labelToComposer: stack.labelToComposer,
          composerToModels: stack.composerToModels,
          modelsToBadges: stack.modelsToBadges,
        }
        if (testInfo.project.name === 'chromium') {
          for (const key of Object.keys(MOBILE_STACK) as Array<keyof typeof MOBILE_STACK>) {
            expect(
              Math.abs(stack[key] - MOBILE_STACK[key]),
              `${label} ${key} ${stack[key].toFixed(1)}px vs captured ${MOBILE_STACK[key]}px`
            ).toBeLessThanOrEqual(STACK_TOLERANCE_PX)
          }
        }
      }
      // Short screens scale every phone gap by the same factor so the price
      // stays on screen. Those gaps are no longer the 384x780 stack.
      if (stack.gapScale >= 0.999) {
        for (const key of Object.keys(MOBILE_STACK) as Array<keyof typeof MOBILE_STACK>) {
          expect(
            Math.abs(stack[key] - reference[key]),
            `${label} ${key} ${stack[key].toFixed(1)}px vs this browser's 384x780 ${reference[key].toFixed(1)}px`
          ).toBeLessThanOrEqual(STACK_TOLERANCE_PX)
        }
      }
      expect(
        Math.abs(stack.gapPricingHero - PRICING_GAP_PX),
        `${label} pricing gap`
      ).toBeLessThanOrEqual(GAP_TOLERANCE_PX)
    }
  })

  test('flipping a card keeps the phone stack and the 16px price gap', async ({ page }) => {
    test.setTimeout(120_000)
    const viewports = [
      { width: 360, height: 640 },
      { width: 384, height: 700 },
      { width: 412, height: 730 },
      { width: 384, height: 780 },
    ]
    const measureStack = () =>
      page.evaluate(() => {
        const hero = document.querySelector('.hero-section')
        const prompt = hero?.querySelector('textarea.hero-input-textarea')
        const toggle = hero?.querySelector('.hero-view-toggle')
        const heading = hero?.querySelector('.follow-up-header h2')
        const credits = hero?.querySelector('.credits-remaining-wrapper')
        const icons = hero?.querySelector('[data-testid="selected-model-icons"]')
        const pricing = hero?.querySelector('.hero-pricing-line')
        const title = hero?.querySelector('.hero-title')
        const tiles = hero
          ? [...hero.querySelectorAll('.capability-tile')].filter(
              el => el.getClientRects().length > 0
            )
          : []
        const circles = hero ? [...hero.querySelectorAll('.hero-view-toggle circle')] : []
        if (!hero || !prompt || !toggle || !heading || !credits || !icons || !pricing || !title)
          return null
        if (tiles.length === 0 || circles.length === 0) return null
        const cardBottom = Math.max(...tiles.map(el => el.getBoundingClientRect().bottom))
        const cardTop = Math.min(...tiles.map(el => el.getBoundingClientRect().top))
        const inkTop = Math.min(...circles.map(el => el.getBoundingClientRect().top))
        const tb = toggle.getBoundingClientRect()
        const lb = heading.getBoundingClientRect()
        const pb = prompt.getBoundingClientRect()
        const cb = credits.getBoundingClientRect()
        const ib = icons.getBoundingClientRect()
        const pr = pricing.getBoundingClientRect()
        const hb = hero.getBoundingClientRect()
        return {
          cardToDots: inkTop - cardBottom,
          dotsToLabel: lb.top - tb.bottom,
          labelToComposer: pb.top - lb.bottom,
          composerToModels: cb.top - pb.bottom,
          modelsToBadges: ib.top - cb.bottom,
          gapPricingHero: hb.bottom - pr.bottom,
          heroH: hb.height,
          titleClearance: cardTop - title.getBoundingClientRect().bottom,
        }
      })
    const settle = () =>
      page.evaluate(async () => {
        const pending = document.getAnimations().filter(animation => {
          const timing = animation.effect?.getComputedTiming()
          return timing == null || timing.iterations !== Infinity
        })
        await Promise.all(pending.map(animation => animation.finished.catch(() => undefined)))
      })
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto('about:blank')
      await prepare(page, true)
      await openHome(page)
      await page.waitForFunction(
        () => document.querySelectorAll('input.model-checkbox:checked').length >= 2
      )
      await settle()
      const short = await measureStack()
      const label = `${vp.width}x${vp.height}`
      expect(short, `${label} stack should be measurable`).not.toBeNull()
      // Natural language is the tallest back face at 360px.
      await page.locator('.capability-tile').nth(0).click()
      await expect(page.locator('.capability-tile.flipped')).toBeVisible()
      await page.waitForTimeout(800)
      await settle()
      const flipped = await measureStack()
      expect(flipped, `${label} flipped stack should be measurable`).not.toBeNull()
      // cardToDots follows the open card, which is centered on the logo flash
      // rather than sitting on the icon bottoms. The gaps below the dots stay.
      for (const key of [
        'dotsToLabel',
        'labelToComposer',
        'composerToModels',
        'modelsToBadges',
      ] as const) {
        expect(
          Math.abs(flipped![key] - short![key]),
          `${label} flipped ${key} ${flipped![key].toFixed(1)}px vs unflipped ${short![key].toFixed(1)}px`
        ).toBeLessThanOrEqual(STACK_TOLERANCE_PX)
      }
      expect(
        Math.abs(flipped!.heroH - short!.heroH),
        `${label} flip grew the hero`
      ).toBeLessThanOrEqual(GAP_TOLERANCE_PX)
      expect(
        Math.abs(flipped!.gapPricingHero - PRICING_GAP_PX),
        `${label} flipped pricing gap`
      ).toBeLessThanOrEqual(GAP_TOLERANCE_PX)
      // The square card is centered on the logo flash, so it can still reach
      // the title. Short phones also scale the stack gaps, which moves that
      // center up. The stack checks above are what keep a flip from moving
      // the dots, composer, badges, or price.
      expect(
        flipped!.titleClearance,
        `${label} flipped square card should stay near the icon row`
      ).toBeGreaterThan(-160)

      await page.locator('.capability-tile.flipped').click()
      await expect(page.locator('.capability-tile.flipped')).toHaveCount(0)
      await fillPrompt(page, MAX_HEIGHT_PROMPT)
      await page.locator('.capability-tile').nth(0).click()
      await expect(page.locator('.capability-tile.flipped')).toBeVisible()
      await page.waitForTimeout(800)
      await settle()
      const flippedLong = await measureStack()
      expect(flippedLong, `${label} flipped long stack should be measurable`).not.toBeNull()
      const longBaseline = await (async () => {
        await page.locator('.capability-tile.flipped').click()
        await expect(page.locator('.capability-tile.flipped')).toHaveCount(0)
        await settle()
        return measureStack()
      })()
      expect(longBaseline, `${label} long stack should be measurable`).not.toBeNull()
      for (const key of [
        'dotsToLabel',
        'labelToComposer',
        'composerToModels',
        'modelsToBadges',
      ] as const) {
        expect(
          Math.abs(flippedLong![key] - longBaseline![key]),
          `${label} flipped long ${key} ${flippedLong![key].toFixed(1)}px vs long ${longBaseline![key].toFixed(1)}px`
        ).toBeLessThanOrEqual(STACK_TOLERANCE_PX)
      }
      expect(
        Math.abs(flippedLong!.heroH - longBaseline!.heroH),
        `${label} flipped long hero`
      ).toBeLessThanOrEqual(GAP_TOLERANCE_PX)
      expect(
        Math.abs(flippedLong!.gapPricingHero - PRICING_GAP_PX),
        `${label} flipped long pricing gap`
      ).toBeLessThanOrEqual(GAP_TOLERANCE_PX)
      expect(
        flippedLong!.heroH - short!.heroH,
        `${label} long prompt should grow the hero`
      ).toBeGreaterThan(20)
    }
  })

  test('a phone toolbar height change does not resize the hero', async ({ page }) => {
    await page.setViewportSize({ width: 384, height: 780 })
    await prepare(page, true)
    await openHome(page)
    await page.waitForFunction(
      () => document.querySelectorAll('input.model-checkbox:checked').length >= 2
    )
    await page.waitForFunction(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue('--hero-stable-viewport')
        .trim()
        .endsWith('px')
    )

    const read = () =>
      page.evaluate(() => {
        const hero = document.querySelector('.hero-section')
        const prompt = hero?.querySelector('textarea.hero-input-textarea')
        const toggle = hero?.querySelector('.hero-view-toggle')
        const heading = hero?.querySelector('.follow-up-header h2')
        const credits = hero?.querySelector('.credits-remaining-wrapper')
        const icons = hero?.querySelector('[data-testid="selected-model-icons"]')
        const pricing = hero?.querySelector('.hero-pricing-line')
        if (!hero || !prompt || !toggle || !heading || !credits || !icons || !pricing) return null
        const hb = hero.getBoundingClientRect()
        const top = (el: Element) => el.getBoundingClientRect().top - hb.top
        return {
          heroH: hb.height,
          toggleTop: top(toggle),
          labelTop: top(heading),
          promptTop: top(prompt),
          creditsTop: top(credits),
          iconsTop: top(icons),
          pricingTop: top(pricing),
          gapPricingHero: hb.bottom - pricing.getBoundingClientRect().bottom,
          locked: getComputedStyle(document.documentElement)
            .getPropertyValue('--hero-stable-viewport')
            .trim(),
        }
      })

    const tall = await read()
    expect(tall, '780px hero should be measurable').not.toBeNull()
    await page.setViewportSize({ width: 384, height: 724 })
    await page.waitForTimeout(300)
    const short = await read()
    expect(short, '724px hero should be measurable').not.toBeNull()
    await page.setViewportSize({ width: 384, height: 780 })
    await page.waitForTimeout(300)
    const restored = await read()
    expect(restored, 'restored hero should be measurable').not.toBeNull()

    for (const [label, sample] of [
      ['toolbar showing', short!],
      ['toolbar hidden again', restored!],
    ] as const) {
      expect(Math.abs(sample.heroH - tall!.heroH), `${label} hero height`).toBeLessThanOrEqual(1)
      expect(sample.locked, `${label} locked viewport`).toBe(tall!.locked)
      for (const key of [
        'toggleTop',
        'labelTop',
        'promptTop',
        'creditsTop',
        'iconsTop',
        'pricingTop',
      ] as const) {
        expect(Math.abs(sample[key] - tall![key]), `${label} ${key}`).toBeLessThanOrEqual(
          POSITION_TOLERANCE_PX
        )
      }
      expect(
        Math.abs(sample.gapPricingHero - PRICING_GAP_PX),
        `${label} pricing gap`
      ).toBeLessThanOrEqual(GAP_TOLERANCE_PX)
    }
  })
})
