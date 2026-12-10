/**
 * The phone hero fills the visible viewport down to the bottom edge, on the
 * first paint and after the viewport changes. A browser toolbar show/hide is
 * covered by 20-hero-prompt-growth-layout.spec.ts and must not resize the hero.
 * An installed app has no toolbar, so a height-only change (the standalone
 * status-bar settle) does resize it.
 */
import { mkdirSync } from 'node:fs'
import path from 'node:path'

import { expect, test, type Page } from '@playwright/test'

import { mockComparisonStream, mockModelsApi } from './helpers/mockModels'

const FILL_TOLERANCE_PX = 2
const SHORT_PROMPT = 'Compare these two models.'
const LONG_PROMPT = [
  'Line one of a prompt long enough to pass four lines.',
  'Line two keeps the textarea growing toward its cap.',
  'Line three is where the mobile box starts to scroll.',
  'Line four is past the height the earlier tests typed.',
  'Line five fills the desktop cap.',
  'Line six is still more text inside the scrollable box.',
].join('\n')

interface FillMetrics {
  headerH: number
  heroH: number
  heroBottom: number
  innerHeight: number
  modelsTop: number | null
  pin: string
}

async function prepare(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('compareintel_tutorial_completed', 'true')
    localStorage.setItem('compareintel_welcome_dont_show_again', 'true')
  })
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

function stubInstalledDisplay(page: Page): Promise<void> {
  return page.addInitScript(() => {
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
  })
}

async function openHome(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await page.locator('.hero-section .hero-pricing-line').waitFor({ state: 'visible' })
  await page.evaluate(() => document.fonts.ready)
  await scrollPageTop(page)
}

async function scrollPageTop(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.scrollTo(0, 0)
    document.documentElement.scrollTop = 0
    document.body.scrollTop = 0
    document.querySelector('.app')?.scrollTo(0, 0)
  })
}

async function readFill(page: Page): Promise<FillMetrics> {
  const metrics = await page.evaluate(() => {
    const header = document.querySelector('.app-header-shell')
    const hero = document.querySelector('.hero-section')
    const models = document.querySelector('.models-section')
    if (!(header instanceof HTMLElement) || !(hero instanceof HTMLElement)) return null
    const headerBox = header.getBoundingClientRect()
    const heroBox = hero.getBoundingClientRect()
    return {
      headerH: headerBox.height,
      heroH: heroBox.height,
      heroBottom: heroBox.bottom,
      innerHeight: window.innerHeight,
      modelsTop: models instanceof HTMLElement ? models.getBoundingClientRect().top : null,
      pin: getComputedStyle(document.documentElement)
        .getPropertyValue('--hero-stable-viewport')
        .trim(),
    }
  })
  expect(metrics, 'hero fill should be measurable').not.toBeNull()
  return metrics!
}

function expectHeroFillsViewport(metrics: FillMetrics, label: string): void {
  expect(
    Math.abs(metrics.headerH + metrics.heroH - metrics.innerHeight),
    `${label}: header ${metrics.headerH.toFixed(1)} + hero ${metrics.heroH.toFixed(1)} vs viewport ${metrics.innerHeight} (pin ${metrics.pin})`
  ).toBeLessThanOrEqual(FILL_TOLERANCE_PX)
  expect(
    Math.abs(metrics.heroBottom - metrics.innerHeight),
    `${label}: hero bottom ${metrics.heroBottom.toFixed(1)} vs viewport ${metrics.innerHeight}`
  ).toBeLessThanOrEqual(FILL_TOLERANCE_PX)
  if (metrics.modelsTop != null) {
    expect(
      metrics.modelsTop,
      `${label}: Select Models starts at ${metrics.modelsTop.toFixed(1)}, above the ${metrics.innerHeight}px viewport`
    ).toBeGreaterThanOrEqual(metrics.innerHeight - FILL_TOLERANCE_PX)
  }
}

async function waitForPin(page: Page, height: number): Promise<void> {
  try {
    await page.waitForFunction(
      expected => {
        const pin = parseFloat(
          getComputedStyle(document.documentElement).getPropertyValue('--hero-stable-viewport')
        )
        return Number.isFinite(pin) && Math.abs(pin - expected) <= 1
      },
      height,
      { timeout: 5000 }
    )
  } catch (error) {
    const state = await page.evaluate(() => ({
      pin: getComputedStyle(document.documentElement)
        .getPropertyValue('--hero-stable-viewport')
        .trim(),
      inner: window.innerHeight,
      visual: window.visualViewport?.height ?? null,
      width: window.innerWidth,
      standalone: window.matchMedia('(display-mode: standalone)').matches,
      navStandalone: (navigator as Navigator & { standalone?: boolean }).standalone ?? null,
      phone: window.matchMedia('(max-width: 480px)').matches,
    }))
    throw new Error(`pin did not become ${height}: ${JSON.stringify(state)}`, { cause: error })
  }
}

async function resizeAndExpectFill(page: Page, width: number, height: number, label: string) {
  await page.setViewportSize({ width, height })
  await scrollPageTop(page)
  await waitForPin(page, height)
  expectHeroFillsViewport(await readFill(page), label)
}

test.describe('Phone hero fills the visible viewport', () => {
  test.describe.configure({ timeout: 60_000 })

  test('hero bottom meets the viewport on load and after a resize', async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 })
    await prepare(page)
    await openHome(page)
    await waitForPin(page, 915)
    expectHeroFillsViewport(await readFill(page), '412x915 load')

    await resizeAndExpectFill(page, 390, 844, '390x844 after width and height resize')
    await resizeAndExpectFill(page, 390, 910, '390x910 after a taller height-only resize')
  })

  test('installed display mode follows a height-only viewport change', async ({ page }) => {
    await stubInstalledDisplay(page)
    await page.setViewportSize({ width: 412, height: 855 })
    await prepare(page)
    await openHome(page)
    await waitForPin(page, 855)
    expectHeroFillsViewport(await readFill(page), 'standalone 412x855 load')

    await resizeAndExpectFill(page, 412, 915, 'standalone grew 60px with the same width')
    // Desktop Chromium focuses the composer. Blur so this shrink is a viewport
    // change, not the on-screen keyboard.
    await page.locator('.hero-section textarea').evaluate(el => {
      if (el instanceof HTMLElement) el.blur()
    })
    await resizeAndExpectFill(page, 412, 855, 'standalone shrank back with the same width')
  })

  test('captures mobile and desktop hero screenshots', async ({ page }) => {
    test.skip(!process.env.HERO_SCREENSHOTS, 'local screenshot evidence only')
    const dir = process.env.HERO_SCREENSHOT_DIR || '/opt/cursor/artifacts'
    mkdirSync(dir, { recursive: true })

    await page.setViewportSize({ width: 412, height: 915 })
    await prepare(page)
    await openHome(page)
    await page.waitForFunction(
      () => document.querySelectorAll('input.model-checkbox:checked').length >= 2
    )
    const prompt = page.locator('.hero-section textarea.hero-input-textarea')
    await prompt.fill(SHORT_PROMPT)
    await scrollPageTop(page)
    await waitForPin(page, 915)
    expectHeroFillsViewport(await readFill(page), 'screenshot short prompt')
    await page.screenshot({
      path: path.join(dir, 'hero_mobile_unflipped_short_prompt.png'),
    })

    await prompt.fill(LONG_PROMPT)
    await page.waitForTimeout(400)
    await scrollPageTop(page)
    await page.screenshot({
      path: path.join(dir, 'hero_mobile_unflipped_long_prompt.png'),
    })

    await prompt.fill(SHORT_PROMPT)
    await page.waitForTimeout(400)
    await scrollPageTop(page)
    await page.locator('.hero-section .capability-tile').first().click()
    await expect(page.locator('.hero-section .capability-tile.flipped')).toBeVisible()
    await page.waitForTimeout(800)
    await scrollPageTop(page)
    expectHeroFillsViewport(await readFill(page), 'screenshot flipped short prompt')
    await page.screenshot({
      path: path.join(dir, 'hero_mobile_flipped_short_prompt.png'),
    })

    await prompt.fill(LONG_PROMPT)
    await page.waitForTimeout(400)
    await scrollPageTop(page)
    await page.screenshot({
      path: path.join(dir, 'hero_mobile_flipped_long_prompt.png'),
    })

    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await page.locator('.hero-section .hero-pricing-line').waitFor({ state: 'visible' })
    await page.evaluate(() => document.fonts.ready)
    await scrollPageTop(page)
    await prompt.fill(SHORT_PROMPT)
    await scrollPageTop(page)
    await page.screenshot({
      path: path.join(dir, 'hero_desktop_unchanged.png'),
    })
  })
})
