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

/**
 * `--hero-gap-scale` is a computed fraction stored with toFixed(4).
 * Three decimal places still separates 0.85 from 0.95 and from 1.
 */
function expectGapScale(actual: string, expected: string, label: string): void {
  expect(Number(actual), `${label} (${actual} vs ${expected})`).toBeCloseTo(Number(expected), 3)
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

  test('browser-tab phone card centers the demo button with or without compaction', async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000)
    // 412x730 is the shrunk stack from PR 466 (Chromium scale 0.8532).
    // 411x750 is Jack's browser tab. Headless Chromium still shrinks that
    // stack a little (scale about 0.95); the scale is removed at 770px.
    // 411x780 is the scale-1 browser tab, where data-hero-compact is absent
    // and data-hero-browser-card is what centers the button.
    const viewports = [
      { width: 411, height: 750, compact: null },
      { width: 412, height: 730, compact: true },
      { width: 411, height: 780, compact: false },
    ] as const

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto('about:blank')
      await prepare(page)
      await openHome(page)
      await page.waitForFunction(() => document.documentElement.dataset.heroBrowserCard === 'true')
      // The gap fit runs a couple of frames after the pricing line is in the layout.
      await page.waitForTimeout(400)
      const tileCount = await page.locator('.hero-section .capability-tile').count()
      expect(tileCount, 'phone hero should render capability cards').toBeGreaterThan(0)

      for (let index = 0; index < tileCount; index += 1) {
        await page.locator('.hero-section .capability-tile').nth(index).click()
        await expect(page.locator('.hero-section .capability-tile.flipped')).toBeVisible()
        await page.waitForTimeout(800)
        await settleHeroMotion(page)
        const gaps = await readFlippedDemoGaps(page)
        const label = `${vp.width}x${vp.height} ${gaps.tile} (${testInfo.project.name})`
        console.log(
          `${label} textToButton=${gaps.textToButton.toFixed(2)} buttonToInner=${gaps.buttonToInnerBottom.toFixed(2)} buttonH=${gaps.buttonHeight.toFixed(2)} font=${gaps.fontSize.toFixed(2)} scale=${gaps.gapScale} compact=${gaps.compact}`
        )
        expect(gaps.browserCard, label).toBe('true')
        expect(
          Math.abs(gaps.textToButton - gaps.buttonToInnerBottom),
          `${label}: text→button ${gaps.textToButton.toFixed(2)}px vs button→inner ${gaps.buttonToInnerBottom.toFixed(2)}px`
        ).toBeLessThanOrEqual(1)
        expect(gaps.textToButton, `${label}: gap above the button`).toBeGreaterThan(0)
        expect(gaps.buttonToInnerBottom, `${label}: gap below the button`).toBeGreaterThan(0)
        expect(gaps.paddingBottom, `${label}: face padding under the button`).toBeLessThanOrEqual(
          0.5
        )
        expect(gaps.buttonHeight, `${label}: shorter button`).toBeGreaterThanOrEqual(35.5)
        expect(gaps.buttonHeight, `${label}: shorter button`).toBeLessThanOrEqual(36.5)
        expect(
          Math.abs(gaps.fontSize - gaps.expectedFont),
          `${label}: font stays 0.95rem (${gaps.fontSize.toFixed(2)}px)`
        ).toBeLessThanOrEqual(0.25)
        expect(
          Math.abs(gaps.textPadTop - gaps.textPadBottom),
          `${label}: label inset top ${gaps.textPadTop.toFixed(2)}px vs bottom ${gaps.textPadBottom.toFixed(2)}px`
        ).toBeLessThanOrEqual(1)
        if (testInfo.project.name === 'chromium' && vp.compact != null) {
          if (vp.compact) {
            expect(gaps.compact, `${label}: shrunk stack`).toBe('true')
            expect(gaps.gapScale, label).toBeLessThan(0.999)
          } else {
            expect(gaps.compact, `${label}: stack already fits`).toBeNull()
            expect(gaps.gapScale, label).toBeGreaterThanOrEqual(0.999)
          }
        }

        // Top padding of the face, above the copy, so the click does not hit the button.
        await page
          .locator('.hero-section .capability-tile.flipped .capability-tile-back')
          .click({ position: { x: 28, y: 8 } })
        await expect(page.locator('.hero-section .capability-tile.flipped')).toHaveCount(0)
        await page.waitForTimeout(200)
      }
    }

    await page.setViewportSize({ width: 768, height: 1024 })
    await page.waitForFunction(
      () => document.documentElement.dataset.heroBrowserCard == null,
      undefined,
      { timeout: 5000 }
    )
  })

  test('a rotation back from a hidden address bar can shrink the hero pin', async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 730 })
    await prepare(page)
    await openHome(page)
    await waitForPin(page, 730)

    // Landscape clears the phone pin. Coming back while the address bar is
    // hidden pins the tall height; the bar returning is a height-only shrink.
    await page.setViewportSize({ width: 820, height: 412 })
    await page.waitForFunction(
      () =>
        getComputedStyle(document.documentElement)
          .getPropertyValue('--hero-stable-viewport')
          .trim() === ''
    )
    await page.setViewportSize({ width: 412, height: 820 })
    await waitForPin(page, 820)
    // Desktop Chromium focuses the composer. Blur so this shrink is the
    // address bar, not the on-screen keyboard.
    await page.locator('.hero-section textarea').evaluate(el => {
      if (el instanceof HTMLElement) el.blur()
    })
    await page.setViewportSize({ width: 412, height: 730 })
    await waitForPin(page, 730)
    expectHeroFillsViewport(await readFill(page), 'address bar returned after rotation')

    // The allowance ends once that shorter height is adopted. A later toolbar
    // show, which never leaves phone width, must not shrink the pin.
    await page.setViewportSize({ width: 412, height: 820 })
    await waitForPin(page, 820)
    await page.locator('.hero-section textarea').evaluate(el => {
      if (el instanceof HTMLElement) el.blur()
    })
    await page.setViewportSize({ width: 412, height: 730 })
    await page.waitForTimeout(300)
    await waitForPin(page, 820)
  })

  test('browser-tab gap scale matches the first load after rotation', async ({
    page,
  }, testInfo) => {
    test.setTimeout(90_000)
    // Chromium's first paint at these sizes. The scale is fit from the resting
    // stack plus a fixed reserve, so landscape and back must not grow it.
    const viewports = [
      { width: 412, height: 730, scale: '0.8532' },
      { width: 411, height: 750, scale: '0.9483' },
    ]
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto('about:blank')
      await prepare(page)
      await openHome(page)
      await page.waitForTimeout(400)
      const readScale = () =>
        page.evaluate(() =>
          getComputedStyle(document.documentElement).getPropertyValue('--hero-gap-scale').trim()
        )
      const first = await readScale()
      await page.setViewportSize({ width: vp.height, height: vp.width })
      await page.waitForTimeout(300)
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.waitForTimeout(500)
      const after = await readScale()
      const label = `${vp.width}x${vp.height} (${testInfo.project.name})`
      // toFixed(4) can land 0.0001 on either side of a rounding boundary.
      expectGapScale(after, first, `${label} scale after rotation`)
      if (testInfo.project.name === 'chromium') {
        expectGapScale(first, vp.scale, `${label} first-load scale`)
        expectGapScale(after, vp.scale, `${label} rotated scale`)
      }
    }
  })

  test('flipped capability copy stays fully inside the card', async ({ page }) => {
    test.setTimeout(120_000)
    // 412×640 is a short in-app browser. 360×640 is the narrow phone.
    // 412×915 is the normal phone stack, which must keep the designed square.
    // 800×360 is a phone rotated to landscape, where the in-flow card used to
    // sit below the fold.
    const viewports = [
      { width: 412, height: 640, square: false },
      { width: 360, height: 640, square: false },
      { width: 412, height: 915, square: true },
      { width: 800, height: 360, square: false },
    ] as const

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto('about:blank')
      await prepare(page)
      await openHome(page)
      await settleHeroMotion(page)
      const tileCount = await page.locator('.hero-section .capability-tile').count()
      expect(tileCount, 'capability cards should render').toBe(4)

      for (let index = 0; index < tileCount; index += 1) {
        await scrollPageTop(page)
        await page.locator('.hero-section .capability-tile').nth(index).click()
        await expect(page.locator('.hero-section .capability-tile.flipped')).toBeVisible()
        await settleHeroMotion(page)
        await scrollPageTop(page)
        const fit = await readFlippedCopyFit(page)
        const label = `${vp.width}x${vp.height} ${fit.tile}`
        expect(fit.clippedBy, `${label} copy is clipped`).toBeNull()
        expect(fit.offscreen, `${label} copy leaves the viewport`).toBe(false)
        expect(fit.buttonTextClipped, `${label} demo label is clipped`).toBe(false)
        expect(fit.cardOverflow, `${label} card box is shorter than its copy`).toBeLessThanOrEqual(
          1
        )
        expect(fit.composerTop, `${label} composer should be measurable`).not.toBeNull()
        expect(
          fit.cardBottom,
          `${label} card bottom ${fit.cardBottom.toFixed(1)}px vs composer ${fit.composerTop!.toFixed(1)}px`
        ).toBeLessThanOrEqual(fit.composerTop! + 1)
        if (vp.square) {
          expect(
            Math.abs(fit.cardWidth - fit.cardHeight),
            `${label} keeps the designed square`
          ).toBeLessThanOrEqual(1)
        }
        if (vp.width <= 480) {
          expect(fit.buttonHeight, `${label} browser-tab button`).toBeGreaterThanOrEqual(35.5)
          expect(fit.buttonHeight, `${label} browser-tab button`).toBeLessThanOrEqual(36.5)
          expect(Math.abs(fit.buttonFont - fit.expectedButtonFont)).toBeLessThanOrEqual(0.25)
        }
        await page
          .locator('.hero-section .capability-tile.flipped .capability-tile-back')
          .click({ position: { x: 28, y: 8 } })
        await expect(page.locator('.hero-section .capability-tile.flipped')).toHaveCount(0)
      }
    }
  })

  test('installed phone card keeps the full-height demo button', async ({ page }) => {
    test.setTimeout(60_000)
    await stubInstalledDisplay(page)
    await page.setViewportSize({ width: 411, height: 915 })
    await prepare(page)
    await openHome(page)
    await page.waitForFunction(
      () =>
        document.documentElement.dataset.heroBrowserCard == null &&
        getComputedStyle(document.documentElement)
          .getPropertyValue('--hero-stable-viewport')
          .trim()
          .endsWith('px')
    )
    await page.waitForTimeout(400)
    await page.locator('.hero-section .capability-tile').first().click()
    await expect(page.locator('.hero-section .capability-tile.flipped')).toBeVisible()
    await page.waitForTimeout(800)
    await settleHeroMotion(page)
    const gaps = await readFlippedDemoGaps(page)
    console.log(
      `installed 411x915 ${gaps.tile} textToButton=${gaps.textToButton.toFixed(2)} buttonToInner=${gaps.buttonToInnerBottom.toFixed(2)} buttonH=${gaps.buttonHeight.toFixed(2)} font=${gaps.fontSize.toFixed(2)} scale=${gaps.gapScale} compact=${gaps.compact} justify=${gaps.justify} padBottom=${gaps.paddingBottom.toFixed(2)}`
    )
    expect(gaps.browserCard, 'installed app is not the browser-tab card').toBeNull()
    expect(gaps.compact, 'a 915px installed window fits at scale 1').toBeNull()
    expect(gaps.gapScale).toBeGreaterThanOrEqual(0.999)
    expect(gaps.justify).toBe('center')
    expect(gaps.paddingBottom).toBeGreaterThanOrEqual(18)
    expect(
      gaps.buttonHeight,
      'installed button stays the 44px phone control'
    ).toBeGreaterThanOrEqual(43)
    expect(gaps.buttonHeight).toBeLessThanOrEqual(52)
    expect(Math.abs(gaps.fontSize - gaps.expectedFont)).toBeLessThanOrEqual(0.25)
  })
})

interface FlippedCopyFit {
  tile: string | null
  clippedBy: string | null
  offscreen: boolean
  buttonTextClipped: boolean
  cardOverflow: number
  cardWidth: number
  cardHeight: number
  cardBottom: number
  composerTop: number | null
  buttonHeight: number
  buttonFont: number
  expectedButtonFont: number
}

async function readFlippedCopyFit(page: Page): Promise<FlippedCopyFit> {
  const fit = await page.evaluate(() => {
    const card = document.querySelector(
      '.hero-section .hero-capabilities > .capability-tile-wrapper:has(.flipped)'
    )
    const face = document.querySelector(
      '.hero-section .capability-tile.flipped .capability-tile-back'
    )
    const button = face?.querySelector('.capability-tile-demo-btn')
    if (!(card instanceof HTMLElement) || !(face instanceof HTMLElement)) return null
    const cardBox = card.getBoundingClientRect()
    const composer = document.querySelector('textarea.hero-input-textarea')
    const composerTop =
      composer instanceof HTMLElement ? composer.getBoundingClientRect().top : null
    const viewH = window.innerHeight
    const viewW = window.innerWidth
    const rootFont = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16

    const textOf = (el: Element) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      const rect = range.getBoundingClientRect()
      range.detach()
      return rect
    }

    const outside = (rect: DOMRect, box: DOMRect, pad = 1) =>
      rect.top < box.top - pad ||
      rect.bottom > box.bottom + pad ||
      rect.left < box.left - pad ||
      rect.right > box.right + pad

    let clippedBy: string | null = null
    let offscreen = false
    for (const el of face.querySelectorAll('.capability-tile-back-text')) {
      const rect = textOf(el)
      if (rect.width === 0 && rect.height === 0) continue
      if (rect.top < -1 || rect.bottom > viewH + 1 || rect.left < -1 || rect.right > viewW + 1) {
        offscreen = true
      }
      let node: HTMLElement | null = el.parentElement
      while (node) {
        const style = getComputedStyle(node)
        const clips = [style.overflow, style.overflowX, style.overflowY].some(value =>
          ['hidden', 'clip', 'scroll', 'auto'].includes(value)
        )
        if (clips && outside(rect, node.getBoundingClientRect())) {
          clippedBy = node.className.toString().slice(0, 80) || node.tagName
          break
        }
        node = node.parentElement
      }
    }

    let buttonTextClipped = false
    let buttonHeight = 0
    let buttonFont = 0
    if (button instanceof HTMLElement) {
      const buttonBox = button.getBoundingClientRect()
      const textBox = textOf(button)
      buttonHeight = buttonBox.height
      buttonFont = parseFloat(getComputedStyle(button).fontSize) || 0
      buttonTextClipped = outside(textBox, buttonBox, 1) || outside(textBox, cardBox, 1)
      if (textBox.top < -1 || textBox.bottom > viewH + 1) offscreen = true
    }

    return {
      tile: face.getAttribute('data-tile'),
      clippedBy,
      offscreen,
      buttonTextClipped,
      cardOverflow: card.scrollHeight - card.clientHeight,
      cardWidth: cardBox.width,
      cardHeight: cardBox.height,
      cardBottom: cardBox.bottom,
      composerTop,
      buttonHeight,
      buttonFont,
      expectedButtonFont: 0.95 * rootFont,
    }
  })
  expect(fit, 'flipped copy should be measurable').not.toBeNull()
  return fit!
}

interface FlippedDemoGaps {
  tile: string | null
  textToButton: number
  buttonToInnerBottom: number
  paddingBottom: number
  buttonHeight: number
  fontSize: number
  expectedFont: number
  textPadTop: number
  textPadBottom: number
  browserCard: string | null
  compact: string | null
  gapScale: number
  justify: string
}

async function settleHeroMotion(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const pending = document.getAnimations().filter(animation => {
      const timing = animation.effect?.getComputedTiming()
      return timing == null || timing.iterations !== Infinity
    })
    await Promise.all(pending.map(animation => animation.finished.catch(() => undefined)))
    // The phone card flips with rotateY. WebKit can report that transition
    // finished while the compositor quad is still a few degrees off, and
    // getBoundingClientRect is then taller than the 36px layout box. The
    // layout box (offsetHeight) stays 36px the whole time. Wait until the
    // quad matches it before a test reads the button.
    const deadline = performance.now() + 1500
    while (performance.now() < deadline) {
      const button = document.querySelector(
        '.hero-section .capability-tile.flipped .capability-tile-demo-btn'
      )
      if (!(button instanceof HTMLElement)) return
      const rect = button.getBoundingClientRect().height
      if (Math.abs(rect - button.offsetHeight) <= 0.5) return
      await new Promise<void>(resolve => {
        requestAnimationFrame(() => resolve())
      })
    }
  })
}

async function readFlippedDemoGaps(page: Page): Promise<FlippedDemoGaps> {
  const gaps = await page.evaluate(() => {
    const face = document.querySelector(
      '.hero-section .capability-tile.flipped .capability-tile-back'
    )
    const copy = face?.querySelector('.capability-tile-back-text-stack')
    const button = face?.querySelector('.capability-tile-demo-btn')
    if (
      !(face instanceof HTMLElement) ||
      !(copy instanceof HTMLElement) ||
      !(button instanceof HTMLElement)
    ) {
      return null
    }
    const faceBox = face.getBoundingClientRect()
    const copyBox = copy.getBoundingClientRect()
    const buttonBox = button.getBoundingClientRect()
    const faceStyle = getComputedStyle(face)
    const buttonStyle = getComputedStyle(button)
    const borderBottom = parseFloat(faceStyle.borderBottomWidth) || 0
    const innerBottom = faceBox.bottom - borderBottom
    const range = document.createRange()
    range.selectNodeContents(button)
    const textBox = range.getBoundingClientRect()
    range.detach()
    const root = document.documentElement
    const scaleRaw = getComputedStyle(root).getPropertyValue('--hero-gap-scale').trim()
    const rootFont = parseFloat(getComputedStyle(root).fontSize) || 16
    return {
      tile: face.getAttribute('data-tile'),
      textToButton: buttonBox.top - copyBox.bottom,
      buttonToInnerBottom: innerBottom - buttonBox.bottom,
      paddingBottom: parseFloat(faceStyle.paddingBottom) || 0,
      buttonHeight: buttonBox.height,
      fontSize: parseFloat(buttonStyle.fontSize) || 0,
      expectedFont: 0.95 * rootFont,
      textPadTop: textBox.top - buttonBox.top,
      textPadBottom: buttonBox.bottom - textBox.bottom,
      browserCard: root.dataset.heroBrowserCard ?? null,
      compact: root.dataset.heroCompact ?? null,
      gapScale: scaleRaw === '' ? 1 : Number.parseFloat(scaleRaw),
      justify: faceStyle.justifyContent,
    }
  })
  expect(gaps, 'flipped demo button should be measurable').not.toBeNull()
  return gaps!
}
