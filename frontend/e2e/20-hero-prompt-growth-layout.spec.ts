/**
 * The models-selected line and the provider badges stay a fixed distance under
 * the prompt, and the pricing line stays a fixed distance above the hero bottom.
 * Both have to hold with badges and without them, after the capability-card
 * "Try a comparison" prompt, and when the prompt is at its max height.
 */
import { expect, test, type Page } from '@playwright/test'

import { CAPABILITY_DEMO_PRESETS } from '../src/data/capabilityDemoPresets'

import { mockComparisonStream, mockModelsApi } from './helpers/mockModels'

const GAP_TOLERANCE_PX = 2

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
  await page.waitForTimeout(400)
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
    return {
      gapPricingHero: hb.bottom - pr.bottom,
      gapPromptCredits: cb.top - pb.bottom,
      gapPromptIcons: ib ? ib.top - pb.bottom : null,
      promptScrollable: prompt.scrollHeight > prompt.clientHeight + 1,
      promptLines,
      overlapCredits: overlaps(pr, cb),
      overlapIcons: ib ? overlaps(pr, ib) : false,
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

    await fillPrompt(page, MAX_HEIGHT_PROMPT)
    const maxed = await measure(page)
    expect(maxed.promptScrollable, 'a 6-line prompt should scroll inside the mobile cap').toBe(true)
    expect(maxed.promptLines).toBeGreaterThanOrEqual(3)
    expectSameGaps(maxed, withBadges, '390 max height')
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
    expect(withoutBadges.gapPromptIcons, 'opted-out home should not show badges').toBeNull()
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

    await fillPrompt(page, MAX_HEIGHT_PROMPT)
    const maxed = await measure(page)
    expect(maxed.promptScrollable, 'a 6-line prompt should scroll inside the desktop cap').toBe(
      true
    )
    expect(maxed.promptLines).toBeGreaterThanOrEqual(4)
    expectSameGaps(maxed, withBadges, '1280 max height')

    await page.goto('about:blank')
    await prepare(page, false)
    await openHome(page)
    const withoutBadges = await measure(page)
    expect(withoutBadges.gapPromptIcons).toBeNull()
    expect(
      Math.abs(withoutBadges.gapPricingHero - withBadges.gapPricingHero),
      'desktop pricing-to-hero gap should not depend on badges'
    ).toBeLessThanOrEqual(GAP_TOLERANCE_PX)
  })
})
