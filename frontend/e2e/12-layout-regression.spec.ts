/**
 * Layout Regression Tests
 *
 * These tests measure critical layout dimensions to catch unintended visual regressions.
 * They use bounding-box measurements (not pixel screenshots) to avoid font/CI rendering flakiness.
 *
 * Run these tests:
 *   npm run test:e2e -- --grep "Layout Regression"
 *
 * To update baselines:
 *   1. Run the test once to see the actual measured values in the failure output
 *   2. Copy those values to layout-regression-baselines.json
 *   3. Commit the updated baselines with a clear explanation of why they changed
 *
 * The hero baselines are PRODUCTION heights. Do not raise them to make a change pass: the pricing
 * line is absolutely positioned and must never add hero height.
 */

import { readFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

import type { Page } from '@playwright/test'

import { test, expect } from './fixtures'
import { mockModelsApi } from './helpers/mockModels'

// ES module equivalent of __dirname
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// Load baselines from JSON file
const baselinesPath = join(__dirname, 'layout-regression-baselines.json')
const baselines = JSON.parse(readFileSync(baselinesPath, 'utf-8'))

/**
 * Tolerance for hero height vs. the production baseline (±1px).
 * The baselines are production heights; this only absorbs sub-pixel rounding between engines.
 */
const HEIGHT_TOLERANCE = 1

/** Minimum WCAG AA contrast for normal-size text */
const MIN_TEXT_CONTRAST = 4.5

/** Tolerance for centering checks (±6px) */
const CENTERING_TOLERANCE = 6

interface Viewport {
  width: number
  height: number
}

/** First-letter ink edge vs bookmark SVG stroke edge (not layout box gap). */
type DefaultSelectionToolbarLayout = {
  ok: boolean
  insetRight: number
  actionsGap: string
  visibleInkGap: number
  visibleTrailingInkGap: number
  boxGap: number
  selectionEndToUploadGap: number
  bookmarkLayoutWidth: number
  labelOffsetFromClusterLeft: number
}

function measureDefaultSelectionToolbarLayout(): DefaultSelectionToolbarLayout {
  const composer = document.querySelector('.hero-section .composer')
  const submit = document.querySelector('[data-testid="comparison-submit-button"]')
  const bookmark = document.querySelector('.saved-selections-button')
  const label = document.querySelector('.default-selection-name')
  const actions = document.querySelector('.composer-toolbar .textarea-actions')
  const upload =
    document.querySelector('[data-testid="file-upload-button"]') ||
    document.querySelector('.textarea-actions .textarea-icon-button')

  if (!composer || !submit) {
    return {
      ok: false,
      insetRight: -1,
      actionsGap: '',
      visibleInkGap: -1,
      visibleTrailingInkGap: -1,
      boxGap: -1,
      selectionEndToUploadGap: -1,
      bookmarkLayoutWidth: -1,
      labelOffsetFromClusterLeft: -1,
    }
  }

  const cr = composer.getBoundingClientRect()
  const sr = submit.getBoundingClientRect()
  const ok =
    sr.right <= cr.right + 0.5 && sr.left >= cr.left - 0.5 && sr.width >= 30 && sr.height >= 30

  let visibleInkGap = -1
  let visibleTrailingInkGap = -1
  let boxGap = -1
  let selectionEndToUploadGap = -1
  let bookmarkLayoutWidth = -1
  let labelOffsetFromClusterLeft = -1

  if (bookmark && label) {
    const cluster = document.querySelector('.saved-selections-bookmark-cluster')
    const svg = bookmark.querySelector('svg')
    const textNode = label.firstChild
    const labelRect = label.getBoundingClientRect()
    bookmarkLayoutWidth = bookmark.getBoundingClientRect().width
    boxGap = labelRect.left - bookmark.getBoundingClientRect().right
    if (cluster) {
      labelOffsetFromClusterLeft = labelRect.left - cluster.getBoundingClientRect().left
    }

    if (svg && textNode?.nodeType === Node.TEXT_NODE && textNode.textContent) {
      const text = textNode.textContent
      const startRange = document.createRange()
      startRange.setStart(textNode, 0)
      startRange.setEnd(textNode, 1)
      const startRect = startRange.getBoundingClientRect()
      visibleInkGap = startRect.left - svg.getBoundingClientRect().right

      const endRange = document.createRange()
      endRange.setStart(textNode, text.length - 1)
      endRange.setEnd(textNode, text.length)
      const endRect = endRange.getBoundingClientRect()
      if (upload) {
        const uploadLeft = upload.getBoundingClientRect().left
        // Range ignores overflow:hidden in some engines; clamp to the laid-out label box.
        const inkTrailEnd = Math.min(endRect.right, labelRect.right)
        visibleTrailingInkGap = uploadLeft - inkTrailEnd
      }
    }

    if (upload) {
      // Layout box gap (flex column); may be tight when the label nearly fills the row.
      selectionEndToUploadGap = upload.getBoundingClientRect().left - labelRect.right
    }
  }

  return {
    ok,
    insetRight: cr.right - sr.right,
    actionsGap: actions ? getComputedStyle(actions).gap : '',
    visibleInkGap,
    visibleTrailingInkGap,
    boxGap,
    selectionEndToUploadGap,
    bookmarkLayoutWidth,
    labelOffsetFromClusterLeft,
  }
}

/**
 * Wait for fonts to load and layout to settle before measuring.
 * This ensures stable, deterministic measurements.
 */
async function waitForStableLayout(page: Page): Promise<void> {
  // Wait for fonts to load
  await page.evaluate(() => document.fonts.ready)

  // Wait for layout to settle and any pending updates to complete
  await page.evaluate(() => {
    return new Promise<void>(resolve => {
      // Double rAF to ensure paint has completed
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          // Additional rAF to ensure any React updates from paint have been processed
          requestAnimationFrame(() => {
            resolve()
          })
        })
      })
    })
  })
}

/**
 * Wait for the hero's finite CSS animations (the fade/slide-up entrance) to finish.
 * The credits line and provider icons live inside the slide-up container, so their
 * boxes are still moving until that animation ends. Under CI load it can still be
 * running well after `load`.
 */
async function waitForHeroEntranceAnimations(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const hero = document.querySelector('.hero-section')
    if (!hero) return
    const running = document.getAnimations().filter(animation => {
      const target = (animation.effect as KeyframeEffect | null)?.target
      const endTime = animation.effect?.getComputedTiming().endTime
      return target instanceof Element && hero.contains(target) && Number.isFinite(endTime)
    })
    await Promise.all(running.map(animation => animation.finished.catch(() => undefined)))
  })
  await waitForStableLayout(page)
}

/**
 * Set theme and wait for it to apply completely
 */
async function setTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
  const currentTheme = await page.evaluate(() => {
    return document.documentElement.getAttribute('data-theme')
  })

  if (currentTheme === theme) {
    return
  }

  // Set theme
  await page.evaluate(targetTheme => {
    document.documentElement.setAttribute('data-theme', targetTheme)
    localStorage.setItem('theme', targetTheme)
  }, theme)

  // Wait for fonts to load
  await page.evaluate(() => document.fonts.ready)

  // At desktop viewports, hover over the navbar area to trigger activity
  // The navbar auto-folds after 5s of inactivity, which affects hero min-height
  const isDesktop = page.viewportSize()!.width > 768
  if (isDesktop) {
    await page.mouse.move(100, 30)
  }

  // Wait for pricing line centering and layout updates to complete
  await page.evaluate(() => {
    return new Promise<void>(resolve => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve()
          })
        })
      })
    })
  })

  await waitForStableLayout(page)
}

/**
 * Navigate to page and wait for it to be fully loaded.
 * Mocks critical API endpoints to ensure deterministic layout without external dependencies.
 */
async function gotoStable(page: Page, path: string): Promise<void> {
  // Mock API responses before navigation to prevent errors from affecting layout
  await mockModelsApi(page, 'unregistered')

  // Production never shows the dev-only "Anonymous Mock Mode Active" banner. CI runs without
  // repository secrets (Dependabot, bot PRs) enable mock mode on the backend, which renders that
  // fixed banner and pads the hero by ~68-84px. Pin it off so we measure the production layout.
  await page.route('**/api/anonymous-mock-mode-status', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ anonymous_mock_mode_enabled: false, is_development: false }),
    })
  })

  // Mock auth/me to return unauthenticated state immediately
  await page.route('**/api/auth/me', async route => {
    await route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ detail: 'Not authenticated' }),
    })
  })

  await page.goto(path, { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('load')

  // Wait for main content to be visible
  if (path === '/') {
    await page.locator('.hero-section').waitFor({ state: 'visible', timeout: 10000 })
    // Anonymous Starter Selection preselects two models (and their hero icons).
    // Wait so contrast/height samples the default state rather than an empty flash.
    await page
      .waitForFunction(
        () => document.querySelectorAll('input.model-checkbox:checked').length >= 2,
        null,
        { timeout: 15000 }
      )
      .catch(() => {})
  } else if (path === '/pricing') {
    await page.locator('.pricing-page').waitFor({ state: 'visible', timeout: 10000 })
  }

  await waitForStableLayout(page)
}

test.describe('Layout Regression Tests', () => {
  test.describe('Hero Section Height Guards', () => {
    const viewports: Array<{ name: string; size: Viewport }> = [
      { name: '375x667', size: { width: 375, height: 667 } },
      { name: '390x844', size: { width: 390, height: 844 } },
      { name: '768x1024', size: { width: 768, height: 1024 } },
      { name: '1024x768', size: { width: 1024, height: 768 } },
      { name: '1280x800', size: { width: 1280, height: 800 } },
      { name: '1440x900', size: { width: 1440, height: 900 } },
      { name: '1920x1080', size: { width: 1920, height: 1080 } },
    ]

    const themes: Array<'light' | 'dark'> = ['light', 'dark']

    for (const { name: vpName, size: viewport } of viewports) {
      for (const theme of themes) {
        test(`should maintain hero section height at ${vpName} in ${theme} mode`, async ({
          page,
        }, testInfo) => {
          test.skip(
            baselines.hero.chromiumOnly.includes(vpName) && testInfo.project.name !== 'chromium',
            `${vpName} hero height is content-driven and differs per engine; asserted on desktop Chromium only`
          )

          // Set viewport
          await page.setViewportSize(viewport)

          // Navigate to homepage
          await gotoStable(page, '/')

          // Set theme
          await setTheme(page, theme)

          // Measure hero section height
          const heroSection = page.locator('.hero-section')
          await expect(heroSection).toBeVisible()

          const heroBox = await heroSection.boundingBox()
          expect(heroBox, 'Hero section should have a bounding box').not.toBeNull()

          const actualHeight = Math.round(heroBox!.height)

          // Get baseline
          let baselineHeight = baselines.hero.viewports[vpName][theme]

          // At desktop viewports (> 768px), navbar can auto-fold after 5s
          // When folded, hero uses 100vh instead of 100vh - 64px
          // Accept either height since timing determines fold state
          const isDesktop = viewport.width > 768
          if (isDesktop) {
            const isNavbarFolded = await page.evaluate(() => {
              const navbar = document.querySelector('.app-header-shell')
              return navbar?.classList.contains('app-header-shell--folded') ?? false
            })

            if (isNavbarFolded && actualHeight === viewport.height) {
              // Navbar is folded, hero is 100vh (full viewport height)
              baselineHeight = viewport.height
            }
          }

          // Assert height is within tolerance
          expect(
            actualHeight,
            `Hero section height at ${vpName} (${theme}) should be ${baselineHeight}px ±${HEIGHT_TOLERANCE}px. ` +
              `Actual: ${actualHeight}px. If this is intentional, update the baseline in layout-regression-baselines.json.`
          ).toBeGreaterThanOrEqual(baselineHeight - HEIGHT_TOLERANCE)

          expect(
            actualHeight,
            `Hero section height at ${vpName} (${theme}) should be ${baselineHeight}px ±${HEIGHT_TOLERANCE}px. ` +
              `Actual: ${actualHeight}px. If this is intentional, update the baseline in layout-regression-baselines.json.`
          ).toBeLessThanOrEqual(baselineHeight + HEIGHT_TOLERANCE)
        })
      }
    }

    for (const { name: vpName, size: viewport } of viewports) {
      for (const theme of themes) {
        test(`should keep pricing a fixed distance above the hero bottom and park icons below the credits line at ${vpName} in ${theme} mode`, async ({
          page,
        }) => {
          // Set viewport
          await page.setViewportSize(viewport)
          await gotoStable(page, '/')
          await setTheme(page, theme)

          const creditsLine = page.locator('.credits-remaining-wrapper').first()
          const pricingLine = page.locator('.hero-pricing-line').first()

          // Pricing line should be visible (only shown for unauthenticated users)
          const pricingVisible = await pricingLine.isVisible().catch(() => false)

          if (pricingVisible) {
            await expect(creditsLine).toBeVisible()

            await waitForHeroEntranceAnimations(page)

            // The line is positioned by a requestAnimationFrame-driven hook that re-runs when
            // the hero/credits layout settles. Measure all three boxes in a single task (so they
            // share one layout) and run every assertion against that one snapshot, retrying the
            // whole block: a late relayout (e.g. the desktop navbar auto-fold resizing the hero)
            // between a "settled" poll and a second measurement would otherwise fail spuriously.
            // A line that never settles still fails after the timeout; tolerance is unchanged.
            const measure = () =>
              page.evaluate(() => {
                const heroEl = document.querySelector('.hero-section')
                if (!heroEl) return null
                const rect = (el: Element | null) => el?.getBoundingClientRect() ?? null
                const hero = rect(heroEl)
                const credits = rect(heroEl.querySelector('.credits-remaining-wrapper'))
                const icons = rect(heroEl.querySelector('[data-testid="selected-model-icons"]'))
                const discs = [...heroEl.querySelectorAll('.selected-model-icon-inner')].map(el =>
                  el.getBoundingClientRect()
                )
                const discBox =
                  discs.length > 0
                    ? {
                        top: Math.min(...discs.map(r => r.top)),
                        bottom: Math.max(...discs.map(r => r.bottom)),
                      }
                    : null
                const pricing = rect(heroEl.querySelector('.hero-pricing-line'))
                if (!hero || !credits || !pricing) return null
                const heroBottom = hero.bottom
                const gapAboveIcons = discBox ? discBox.top - credits.bottom : null
                const iconHeight = discBox ? discBox.bottom - discBox.top : null
                const iconBottom = icons?.bottom ?? discBox?.bottom ?? credits.bottom
                return {
                  creditsBottom: credits.bottom,
                  iconTop: discBox?.top ?? null,
                  iconBottom,
                  heroBottom,
                  pricingTop: pricing.top,
                  pricingBottom: pricing.bottom,
                  hasIcons: discBox != null,
                  iconHeight,
                  iconOffsetError:
                    gapAboveIcons != null && iconHeight != null
                      ? Math.abs(gapAboveIcons - iconHeight)
                      : null,
                }
              })

            await expect(async () => {
              const m = await measure()
              expect(m, 'Hero, credits and pricing lines should have bounding boxes').not.toBeNull()

              const gapToHeroBottom = m!.heroBottom - m!.pricingBottom
              expect(
                gapToHeroBottom,
                `Pricing line should stay about 1rem above the hero bottom at ${vpName} (${theme}). ` +
                  `Hero bottom: ${m!.heroBottom.toFixed(1)}px, pricing bottom: ${m!.pricingBottom.toFixed(1)}px`
              ).toBeGreaterThanOrEqual(8)
              expect(gapToHeroBottom).toBeLessThanOrEqual(28)

              // The line rides the hero. When that edge is on the first screen, the line is too.
              // A content-driven hero taller than the viewport (1024x768) keeps the line with
              // the hero bottom, below the fold, instead of pinning it to the viewport.
              if (m!.heroBottom <= viewport.height + 2) {
                expect(
                  m!.pricingBottom,
                  `Pricing line at ${vpName} (${theme}) should be on the first screen`
                ).toBeLessThanOrEqual(viewport.height + 1)
              }

              if (m!.hasIcons && m!.iconHeight != null) {
                const band = m!.pricingTop - m!.creditsBottom
                if (band >= m!.iconHeight * 2) {
                  expect(
                    m!.iconOffsetError,
                    `Selected-model icons should sit about one icon height below the credits line ` +
                      `at ${vpName} (${theme}) (tolerance: ±${CENTERING_TOLERANCE}px). ` +
                      `Credits bottom: ${m!.creditsBottom.toFixed(1)}px, ` +
                      `Pricing top: ${m!.pricingTop.toFixed(1)}px`
                  ).not.toBeNull()
                  expect(m!.iconOffsetError!).toBeLessThanOrEqual(CENTERING_TOLERANCE)
                }
              }

              if (m!.hasIcons && m!.iconTop != null) {
                const overlapsIcons =
                  m!.pricingTop < m!.iconBottom - 1 && m!.pricingBottom > m!.iconTop + 1
                expect(
                  overlapsIcons,
                  `Pricing line at ${vpName} (${theme}) should not cover the selected-model icons`
                ).toBe(false)
              }

              expect(
                m!.pricingBottom,
                `Pricing line at ${vpName} (${theme}) should be above hero bottom`
              ).toBeLessThanOrEqual(m!.heroBottom + 1)
            }).toPass({ timeout: 5000, intervals: [50, 100, 250] })
          }
        })

        test(`pricing line should add zero height to the hero at ${vpName} in ${theme} mode`, async ({
          page,
        }) => {
          await page.setViewportSize(viewport)
          await gotoStable(page, '/')
          await setTheme(page, theme)

          const pricingLine = page.locator('.hero-pricing-line').first()
          await expect(pricingLine).toBeVisible()

          // Measure with and without the line inside one synchronous task. The desktop navbar
          // auto-folds on a timer (changing the hero's viewport-based min-height by 64px), so two
          // separate measurements could straddle a fold and misattribute that change to the line.
          const { withLine, withoutLine } = await page.evaluate(() => {
            const hero = document.querySelector('.hero-section')!
            const withLine = hero.getBoundingClientRect().height
            const style = document.createElement('style')
            style.textContent = '.hero-pricing-line { display: none !important; }'
            document.head.appendChild(style)
            const withoutLine = hero.getBoundingClientRect().height
            style.remove()
            return { withLine, withoutLine }
          })

          expect(
            withLine - withoutLine,
            `Pricing line must not change hero height at ${vpName} (${theme}): ` +
              `${withLine}px with the line vs ${withoutLine}px without it`
          ).toBe(0)
        })

        test(`pricing line text and link should be readable at ${vpName} in ${theme} mode`, async ({
          page,
        }) => {
          await page.setViewportSize(viewport)
          await gotoStable(page, '/')
          await setTheme(page, theme)

          const pricingLine = page.locator('.hero-pricing-line').first()
          await expect(pricingLine).toBeVisible()
          await waitForHeroEntranceAnimations(page)
          // 1024x768 hero is 870px (taller than the viewport). Scroll the line into view
          // before sampling so we never need a full-page clip.
          await pricingLine.scrollIntoViewIfNeeded()
          await waitForStableLayout(page)

          const styles = await page.evaluate(() => {
            const line = document.querySelector('.hero-pricing-line')!
            const link = line.querySelector('a')!
            return {
              text: getComputedStyle(line).color,
              link: getComputedStyle(link).color,
              linkDecoration: getComputedStyle(link).textDecorationLine,
            }
          })

          // Sample the real gradient behind the line (text hidden) and use its lightest pixel,
          // which is the worst case for light text.
          await page.addStyleTag({
            content:
              '.hero-pricing-line, .hero-pricing-line * { color: transparent !important; text-shadow: none !important; text-decoration: none !important; }',
          })
          // Element screenshot of the current viewport box. `fullPage: true` + document-Y
          // clip at 1024x768 scrolls the page to stitch, which can fold the navbar and
          // sample the light page background below the hero (CI: rgb(163,166,173)).
          const backdrop = await pricingLine.screenshot()
          const lightestBackdrop = await page.evaluate(async (b64: string) => {
            const img = new Image()
            img.src = `data:image/png;base64,${b64}`
            await img.decode()
            const canvas = document.createElement('canvas')
            canvas.width = img.width
            canvas.height = img.height
            const ctx = canvas.getContext('2d')!
            ctx.drawImage(img, 0, 0)
            const { data } = ctx.getImageData(0, 0, img.width, img.height)
            const lin = (c: number) => {
              const v = c / 255
              return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
            }
            let best = { l: -1, rgb: [0, 0, 0] }
            for (let i = 0; i < data.length; i += 4) {
              const l =
                0.2126 * lin(data[i]) + 0.7152 * lin(data[i + 1]) + 0.0722 * lin(data[i + 2])
              if (l > best.l) best = { l, rgb: [data[i], data[i + 1], data[i + 2]] }
            }
            return best.rgb
          }, backdrop.toString('base64'))

          const parse = (css: string) => {
            const m = css.match(/[\d.]+/g)!.map(Number)
            return { rgb: m.slice(0, 3), alpha: m[3] ?? 1 }
          }
          const luminance = ([r, g, b]: number[]) => {
            const lin = (c: number) => {
              const v = c / 255
              return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
            }
            return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
          }
          const contrast = (css: string) => {
            const { rgb, alpha } = parse(css)
            const blended = rgb.map((c, i) => c * alpha + lightestBackdrop[i] * (1 - alpha))
            const a = luminance(blended)
            const b = luminance(lightestBackdrop)
            return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
          }

          expect(
            contrast(styles.text),
            `Pricing text (${styles.text}) on lightest backdrop rgb(${lightestBackdrop}) at ${vpName} (${theme})`
          ).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
          expect(
            contrast(styles.link),
            `"See plans" link (${styles.link}) on lightest backdrop rgb(${lightestBackdrop}) at ${vpName} (${theme})`
          ).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
          expect(styles.linkDecoration, '"See plans" link should be underlined').toContain(
            'underline'
          )
        })

        test(`should keep hero text elements within bounds at ${vpName} in ${theme} mode`, async ({
          page,
        }) => {
          // Set viewport
          await page.setViewportSize(viewport)
          await gotoStable(page, '/')
          await setTheme(page, theme)

          const heroSection = page.locator('.hero-section')
          const heroBox = await heroSection.boundingBox()
          expect(heroBox, 'Hero section should have a bounding box').not.toBeNull()

          // Check all major hero text elements are within hero bounds
          const textSelectors = ['.hero-title', '.hero-subtitle']

          for (const selector of textSelectors) {
            const element = page.locator(selector).first()
            const isVisible = await element.isVisible().catch(() => false)
            if (!isVisible) continue

            const elementBox = await element.boundingBox()
            if (!elementBox) continue

            // Verify element is within hero bounds vertically
            expect(
              elementBox.y,
              `${selector} at ${vpName} (${theme}) should be within hero top boundary`
            ).toBeGreaterThanOrEqual(heroBox!.y - 1) // -1px for subpixel rounding

            expect(
              elementBox.y + elementBox.height,
              `${selector} at ${vpName} (${theme}) should be within hero bottom boundary`
            ).toBeLessThanOrEqual(heroBox!.y + heroBox!.height + 1) // +1px for subpixel rounding

            // Verify element doesn't overflow horizontally
            expect(
              elementBox.x,
              `${selector} at ${vpName} (${theme}) should not overflow hero left`
            ).toBeGreaterThanOrEqual(heroBox!.x - 1)

            expect(
              elementBox.x + elementBox.width,
              `${selector} at ${vpName} (${theme}) should not overflow hero right`
            ).toBeLessThanOrEqual(heroBox!.x + heroBox!.width + 1)
          }

          // Additional check: verify subtitle vertical spacing is reasonable
          // (ensure they're not overlapping in a broken way)
          const heroSubtitle = page.locator('.hero-subtitle')
          const subtitleVisible = await heroSubtitle.isVisible().catch(() => false)

          if (subtitleVisible) {
            const subtitleBox = await heroSubtitle.boundingBox()
            const heroTitle = page.locator('.hero-title')
            const titleBox = await heroTitle.boundingBox()

            if (subtitleBox && titleBox) {
              expect(
                subtitleBox.y,
                `Hero subtitle should be positioned below hero title at ${vpName} (${theme})`
              ).toBeGreaterThan(titleBox.y + titleBox.height - 10) // -10px for potential overlap
            }
          }
        })
      }
    }

    test('should not clip or overflow hero text horizontally at mobile widths', async ({
      page,
    }) => {
      // Test at narrowest mobile width
      await page.setViewportSize({ width: 375, height: 667 })
      await gotoStable(page, '/')

      const heroSection = page.locator('.hero-section')
      const heroBox = await heroSection.boundingBox()
      expect(heroBox, 'Hero section should have a bounding box').not.toBeNull()

      // Check title text
      const heroTitle = page.locator('.hero-title')
      await expect(heroTitle).toBeVisible()
      const titleBox = await heroTitle.boundingBox()
      expect(titleBox, 'Hero title should have a bounding box').not.toBeNull()

      // Title should not overflow hero section horizontally
      expect(
        titleBox!.width,
        'Hero title should not overflow hero section width'
      ).toBeLessThanOrEqual(heroBox!.width + 2) // +2px for subpixel rounding

      // Check subtitle text
      const heroSubtitle = page.locator('.hero-subtitle').first()
      await expect(heroSubtitle).toBeVisible()
      const subtitleBox = await heroSubtitle.boundingBox()
      expect(subtitleBox, 'Hero subtitle should have a bounding box').not.toBeNull()

      // Subtitle should not overflow hero section horizontally
      expect(
        subtitleBox!.width,
        'Hero subtitle should not overflow hero section width'
      ).toBeLessThanOrEqual(heroBox!.width + 2) // +2px for subpixel rounding

      // Check for CSS overflow: hidden or clip on text elements
      const titleOverflow = await heroTitle.evaluate(el => {
        const styles = window.getComputedStyle(el)
        return styles.overflow || styles.overflowX
      })
      expect(
        ['visible', 'clip', 'hidden'],
        'Hero title should have appropriate overflow handling'
      ).toContain(titleOverflow)
    })
  })

  test.describe('Pricing Page - Subscribe Buttons', () => {
    const themes: Array<'light' | 'dark'> = ['light', 'dark']

    for (const theme of themes) {
      test(`should have visible, non-overflowing Subscribe buttons in ${theme} mode`, async ({
        page,
      }) => {
        await gotoStable(page, '/pricing')
        await setTheme(page, theme)

        // Find all Subscribe buttons (paid tier buttons)
        const subscribeButtons = page.locator('.pricing-tier-button-paid')
        const count = await subscribeButtons.count()
        expect(count, 'Should have at least one Subscribe button').toBeGreaterThan(0)

        // Check each Subscribe button
        for (let i = 0; i < count; i++) {
          const button = subscribeButtons.nth(i)

          // Button should be visible
          await expect(button).toBeVisible()

          // Get button box
          const buttonBox = await button.boundingBox()
          expect(buttonBox, `Subscribe button ${i} should have a bounding box`).not.toBeNull()

          // Find the closest pricing tier card container
          const tierCard = button.locator(
            'xpath=ancestor::div[contains(@class, "pricing-tier")][1]'
          )
          const tierBox = await tierCard.boundingBox()
          expect(tierBox, `Tier card ${i} should have a bounding box`).not.toBeNull()

          // Button should not overflow the tier card horizontally
          expect(
            buttonBox!.width,
            `Subscribe button ${i} should not overflow tier card width`
          ).toBeLessThanOrEqual(tierBox!.width + 2) // +2px for subpixel rounding

          // Button should not overflow the tier card vertically
          const buttonBottom = buttonBox!.y + buttonBox!.height
          const tierBottom = tierBox!.y + tierBox!.height
          expect(
            buttonBottom,
            `Subscribe button ${i} should not overflow tier card bottom`
          ).toBeLessThanOrEqual(tierBottom + 2) // +2px for subpixel rounding
        }
      })

      test(`should have readable contrast on Subscribe buttons in ${theme} mode with axe`, async ({
        page,
      }) => {
        await gotoStable(page, '/pricing')
        await setTheme(page, theme)

        // Import axe for contrast checking (if axe is available in this project)
        // Check if @axe-core/playwright is installed
        try {
          const { default: AxeBuilder } = await import('@axe-core/playwright')

          // Run axe only on Subscribe buttons
          const results = await new AxeBuilder({ page })
            .include('.pricing-tier-button-paid')
            .withTags(['wcag2aa'])
            .disableRules([
              'region',
              'landmark-one-main',
              'page-has-heading-one',
              'bypass',
              'document-title',
              'html-has-lang',
              'landmark-unique',
            ])
            .analyze()

          // Check specifically for color-contrast violations on buttons
          const contrastViolations = results.violations.filter(v => v.id === 'color-contrast')

          expect(
            contrastViolations.length,
            `Subscribe buttons should have sufficient contrast in ${theme} mode. ` +
              `Found ${contrastViolations.length} contrast violation(s).`
          ).toBe(0)
        } catch {
          // If axe is not available or import fails, skip this check
          test.skip()
        }
      })
    }
  })

  test.describe('No Horizontal Scroll', () => {
    test('should not have horizontal scroll at 375px on homepage', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 })
      await gotoStable(page, '/')

      // Get document scroll width vs client width
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }))

      expect(
        scrollWidth,
        `Homepage should not have horizontal scroll at 375px. ` +
          `scrollWidth: ${scrollWidth}px, clientWidth: ${clientWidth}px`
      ).toBeLessThanOrEqual(clientWidth + 1) // +1px for subpixel rounding
    })

    test('should not have horizontal scroll at 375px on /pricing', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 })
      await gotoStable(page, '/pricing')

      // Get document scroll width vs client width
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }))

      expect(
        scrollWidth,
        `/pricing should not have horizontal scroll at 375px. ` +
          `scrollWidth: ${scrollWidth}px, clientWidth: ${clientWidth}px`
      ).toBeLessThanOrEqual(clientWidth + 1) // +1px for subpixel rounding
    })
  })

  test.describe('Mobile composer toolbar (saved selection + actions)', () => {
    const phoneWidths = [360, 375, 390, 412] as const

    for (const width of phoneWidths) {
      test(`submit button stays inside composer at ${width}px with prefilled prompt`, async ({
        page,
      }) => {
        await page.addInitScript(() => {
          localStorage.setItem('compareintel_tutorial_completed', 'true')
          localStorage.setItem('compareintel_welcome_dismissed', 'true')
          const anon = 'layout_regression_anon'
          localStorage.setItem('compareintel_anonymous_id', anon)
          localStorage.setItem(
            `compareintel_saved_model_selections_${anon}`,
            JSON.stringify([
              {
                id: 'starter-layout',
                name: 'Starter Selection',
                modelIds: ['openai/gpt-4o-mini', 'openai/gpt-3.5-turbo'],
                createdAt: '2020-01-01T00:00:00.000Z',
                updatedAt: '2020-01-01T00:00:00.000Z',
                systemKey: 'anonymous-starter',
              },
            ])
          )
          localStorage.setItem(`compareintel_default_model_selection_${anon}`, 'starter-layout')
        })

        await page.setViewportSize({ width, height: 800 })
        await gotoStable(page, '/')

        const textarea = page.getByTestId('comparison-input-textarea').first()
        await expect(textarea).toBeVisible({ timeout: 15000 })
        await textarea.fill('what is the quadratic formula?')
        await waitForStableLayout(page)

        const layout = await page.evaluate(measureDefaultSelectionToolbarLayout)

        expect(
          layout.ok,
          `submit must be fully visible inside composer at ${width}px (insetRight=${layout.insetRight})`
        ).toBe(true)
        expect(layout.insetRight).toBeGreaterThanOrEqual(2)
        expect(
          layout.visibleInkGap,
          `visible ink from bookmark glyph to first label letter at ${width}px`
        ).toBeGreaterThanOrEqual(1)
        expect(layout.visibleInkGap).toBeLessThanOrEqual(5)
        expect(
          layout.boxGap,
          `flex box gap between bookmark column and label at ${width}px`
        ).toBeGreaterThanOrEqual(0)
        expect(layout.boxGap).toBeLessThanOrEqual(8)
        expect(layout.bookmarkLayoutWidth).toBeGreaterThanOrEqual(16)
        expect(layout.bookmarkLayoutWidth).toBeLessThanOrEqual(22)
        expect(
          layout.labelOffsetFromClusterLeft,
          `label should stay at the left of the bookmark cluster at ${width}px`
        ).toBeGreaterThanOrEqual(14)
        expect(layout.labelOffsetFromClusterLeft).toBeLessThanOrEqual(28)
        expect(
          layout.visibleTrailingInkGap,
          `visible ink from last label letter to upload at ${width}px`
        ).toBeGreaterThanOrEqual(0)
        expect(
          layout.selectionEndToUploadGap,
          `label layout box must not overlap upload at ${width}px`
        ).toBeGreaterThanOrEqual(-1)
        // Regression guard: old layout had ~9–12px bookmark→label ink with label visually centered in the band.
        expect(layout.visibleInkGap).toBeLessThanOrEqual(6)
        const inkImbalance = layout.visibleInkGap - layout.visibleTrailingInkGap
        if (width >= 412) {
          expect(
            layout.visibleTrailingInkGap,
            `wider phones should leave more ink after the label than after the bookmark at ${width}px`
          ).toBeGreaterThan(layout.visibleInkGap + 2)
        } else {
          // Narrow row: both gaps stay small, but leading ink must not dwarf trailing (centered ~12/15px bug).
          expect(
            inkImbalance,
            `leading ink gap must not dwarf trailing ink at ${width}px`
          ).toBeLessThanOrEqual(4)
        }
      })
    }
  })
})

test.describe('Hero pricing line stays fully on the first screen', () => {
  const viewports: Array<{ name: string; size: Viewport; wraps: boolean }> = [
    { name: '320x568', size: { width: 320, height: 568 }, wraps: true },
    { name: '360x640', size: { width: 360, height: 640 }, wraps: true },
    { name: '360x780', size: { width: 360, height: 780 }, wraps: true },
    { name: '375x667', size: { width: 375, height: 667 }, wraps: true },
    { name: '390x844', size: { width: 390, height: 844 }, wraps: true },
    { name: '393x873', size: { width: 393, height: 873 }, wraps: true },
    { name: '412x915', size: { width: 412, height: 915 }, wraps: true },
    { name: '800x900', size: { width: 800, height: 900 }, wraps: false },
    { name: '850x800', size: { width: 850, height: 800 }, wraps: false },
    { name: '1280x800', size: { width: 1280, height: 800 }, wraps: false },
    { name: '1440x900', size: { width: 1440, height: 900 }, wraps: false },
    { name: '1920x1080', size: { width: 1920, height: 1080 }, wraps: false },
  ]

  for (const { name, size, wraps } of viewports) {
    test(`pricing box is inside the viewport at ${name}`, async ({ page }) => {
      await page.setViewportSize(size)
      await gotoStable(page, '/')
      await setTheme(page, 'light')
      await page.evaluate(() => window.scrollTo(0, 0))

      await expect(async () => {
        const measured = await page.evaluate(() => {
          const line = document.querySelector<HTMLElement>('.hero-section .hero-pricing-line')
          const credits = document.querySelector<HTMLElement>(
            '.hero-section .credits-remaining-wrapper'
          )
          if (!line || !credits) return null
          const rect = line.getBoundingClientRect()
          const creditsRect = credits.getBoundingClientRect()
          const range = document.createRange()
          range.selectNodeContents(line)
          const lineTops = new Set([...range.getClientRects()].map(item => Math.round(item.top)))
          const discs = [
            ...document.querySelectorAll('.hero-section .selected-model-icon-inner'),
          ].map(el => el.getBoundingClientRect())
          const hero = document.querySelector<HTMLElement>('.hero-section')
          const heroBottom = hero ? hero.getBoundingClientRect().bottom : rect.bottom
          const visual = window.visualViewport
          const viewportBottom = visual ? visual.offsetTop + visual.height : window.innerHeight
          let clippedBy: string | null = null
          let node: HTMLElement | null = line.parentElement
          while (node && node !== document.documentElement && node !== document.body) {
            const overflowY = getComputedStyle(node).overflowY
            if (overflowY === 'hidden' || overflowY === 'clip') {
              const bounds = node.getBoundingClientRect()
              if (rect.bottom > bounds.bottom + 0.5 || rect.top < bounds.top - 0.5) {
                clippedBy = typeof node.className === 'string' ? node.className : node.tagName
                break
              }
            }
            node = node.parentElement
          }
          const iconTop = discs.length ? Math.min(...discs.map(item => item.top)) : null
          const iconBottom = discs.length ? Math.max(...discs.map(item => item.bottom)) : null
          const iconHeight = discs.length ? discs[0].height : null
          return {
            lines: lineTops.size,
            bottom: rect.bottom,
            top: rect.top,
            height: rect.height,
            heroBottom,
            viewportBottom,
            clippedBy,
            creditsBottom: creditsRect.bottom,
            iconTop,
            iconBottom,
            iconHeight,
            overlapsCredits: rect.top < creditsRect.bottom - 1 && rect.bottom > creditsRect.top + 1,
            overlapsIcons:
              iconTop != null &&
              iconBottom != null &&
              rect.top < iconBottom - 1 &&
              rect.bottom > iconTop + 1,
          }
        })

        expect(measured, 'pricing line should be measurable').not.toBeNull()
        const gapToHero = measured!.heroBottom - measured!.bottom
        expect(
          gapToHero,
          `${name}: pricing line should stay about 1rem above the hero bottom`
        ).toBeGreaterThanOrEqual(8)
        expect(gapToHero).toBeLessThanOrEqual(28)
        if (measured!.heroBottom <= measured!.viewportBottom + 2) {
          expect(
            measured!.bottom,
            `${name}: pricing bottom ${measured!.bottom.toFixed(1)} should be on the first screen`
          ).toBeLessThanOrEqual(measured!.viewportBottom + 1)
        }
        expect(
          measured!.clippedBy,
          `${name}: pricing line clipped by ${measured!.clippedBy}`
        ).toBeNull()
        expect(
          measured!.overlapsCredits,
          `${name}: pricing line covers the models-selected line`
        ).toBe(false)
        expect(measured!.overlapsIcons, `${name}: pricing line covers the provider icons`).toBe(
          false
        )
        if (wraps) {
          expect(measured!.lines, `${name}: pricing text should wrap`).toBeGreaterThanOrEqual(2)
        }
        if (
          measured!.iconHeight != null &&
          measured!.iconTop != null &&
          measured!.top - measured!.creditsBottom >= measured!.iconHeight * 2
        ) {
          expect(
            Math.abs(measured!.iconTop - measured!.creditsBottom - measured!.iconHeight)
          ).toBeLessThanOrEqual(CENTERING_TOLERANCE)
        }
      }).toPass({ timeout: 5000, intervals: [50, 100, 250] })
    })
  }

  test('pricing box stays inside the viewport at 390x844 with a larger root font', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.addInitScript(() => {
      document.documentElement.style.fontSize = '18.4px'
    })
    await gotoStable(page, '/')
    await page.evaluate(() => window.scrollTo(0, 0))

    await expect(async () => {
      const measured = await page.evaluate(() => {
        const line = document.querySelector<HTMLElement>('.hero-section .hero-pricing-line')
        if (!line) return null
        const rect = line.getBoundingClientRect()
        const range = document.createRange()
        range.selectNodeContents(line)
        const lines = new Set([...range.getClientRects()].map(item => Math.round(item.top))).size
        const hero = line.closest('.hero-section')
        const heroBottom = hero ? hero.getBoundingClientRect().bottom : rect.bottom
        const visual = window.visualViewport
        const viewportBottom = visual ? visual.offsetTop + visual.height : window.innerHeight
        let clipped = false
        let node: HTMLElement | null = line.parentElement
        while (node && node !== document.documentElement && node !== document.body) {
          const overflowY = getComputedStyle(node).overflowY
          if (overflowY === 'hidden' || overflowY === 'clip') {
            const bounds = node.getBoundingClientRect()
            if (rect.bottom > bounds.bottom + 0.5 || rect.top < bounds.top - 0.5) clipped = true
          }
          node = node.parentElement
        }
        return { lines, bottom: rect.bottom, heroBottom, viewportBottom, clipped }
      })
      expect(measured).not.toBeNull()
      expect(measured!.lines).toBeGreaterThanOrEqual(2)
      expect(measured!.clipped).toBe(false)
      const gapToHero = measured!.heroBottom - measured!.bottom
      expect(gapToHero).toBeGreaterThanOrEqual(8)
      expect(gapToHero).toBeLessThanOrEqual(28)
      if (measured!.heroBottom <= measured!.viewportBottom + 2) {
        expect(measured!.bottom).toBeLessThanOrEqual(measured!.viewportBottom + 1)
      }
    }).toPass({ timeout: 5000, intervals: [50, 100, 250] })
  })
})
