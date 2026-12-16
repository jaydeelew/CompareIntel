import type { Page } from '@playwright/test'

import { test, expect } from './fixtures'
import { submitAndAwaitCompareStream } from './helpers/comparisonStream'
import { expectFlipFace } from './helpers/flipFace'
import { mockComparisonStream, mockModelsApi } from './helpers/mockModels'
import { dismissMobileBlockers, isMobileE2eProject } from './helpers/modelCheckbox'
import {
  dismissWelcomeModal,
  expectVisualScreenshot,
  collapseDesktopNavbar,
  installVisualGuards,
  isVisualProject,
  VISUAL_COMPLETED_AT,
} from './helpers/visualSnapshot'

/**
 * Paint baselines for the screens DOM geometry tests miss.
 *
 * Runs on desktop WebKit, Mobile Safari (iPhone 12), and Mobile Chrome (Pixel 5).
 * Update images only on Linux with the CI Playwright version. See
 * frontend/e2e/VISUAL_REGRESSION.md.
 *
 * WebKit on current master paints the four small capability tiles' back faces
 * (mirrored, upside down) on first load. Hit-testing and computed transforms
 * still report the front face, so the flip-face helper stays green there; the
 * hero-unflipped screenshot is the record of the bad paint. The CSS fix is a
 * separate change (agent bc-34816543, "fix mirrored hero tiles"). When it
 * lands, regenerate the WebKit hero-unflipped baseline.
 */

const PROMPT = 'What is 2 + 2?'

test.use({ locale: 'en-US', timezoneId: 'UTC' })

test.describe('Visual regression baselines', () => {
  test.beforeEach(({ browserName: _browserName }, testInfo) => {
    test.skip(
      !isVisualProject(testInfo.project.name),
      'Visual baselines run on desktop WebKit, Mobile Safari iPhone 12, and Pixel 5'
    )
  })

  test('hero unflipped', async ({ page }) => {
    await installVisualGuards(page)
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.hero-section .capability-tile')).toHaveCount(4)
    await dismissWelcomeModal(page)
    await collapseDesktopNavbar(page)
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      document.querySelector('.app')?.scrollTo(0, 0)
    })
    await expectVisualScreenshot(page, 'hero-unflipped.png')
  })

  test('hero capability card flipped', async ({ page }) => {
    await installVisualGuards(page)
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.hero-section .capability-tile')).toHaveCount(4)
    await dismissWelcomeModal(page)
    await collapseDesktopNavbar(page)
    await page.locator('.hero-section .capability-tile').first().click()
    await expect(page.locator('.hero-section .capability-tile.flipped')).toBeVisible()
    await waitForHeroFlipSettled(page)
    await expectVisualScreenshot(page, 'hero-flipped.png')
  })

  test('mobile tutorial first step', async ({ page }, testInfo) => {
    test.skip(
      !isMobileE2eProject(testInfo.project.name),
      'The mobile tutorial overlay is the step this baseline covers'
    )
    test.setTimeout(60_000)
    await installVisualGuards(page)
    // The shared page fixture sets __PLAYWRIGHT__ / __TEST_ENV__, which suppress
    // the welcome modal. Tutorial specs import @playwright/test directly so the
    // modal can open; this shot needs the same path.
    await page.addInitScript(() => {
      window.__PLAYWRIGHT__ = false
      window.__TEST_ENV__ = false
    })
    await mockTutorialModels(page)
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Start Tutorial' }).click()
    const tooltip = page.locator('.mobile-tutorial-tooltip')
    await expect(tooltip).toBeVisible({ timeout: 15000 })
    await expect(page.locator('.mobile-tutorial-tooltip-title')).toHaveText('Expand Anthropic')
    await expect(page.locator('.mobile-tutorial-highlight').first()).toBeVisible()
    await expect(page.locator('html.tutorial-spotlight-settling')).toHaveCount(0)
    await expect(page.locator('.mobile-tutorial-tooltip--transitioning')).toHaveCount(0)
    await expect(tooltip).toContainText('Step 1 of')
    await expectVisualScreenshot(page, 'mobile-tutorial-step.png')
  })

  test('finished comparison with mocked API', async ({ page }) => {
    test.setTimeout(90_000)
    await installVisualGuards(page)
    await mockModelsApi(page, 'unregistered')
    await mockComparisonStream(page, VISUAL_COMPLETED_AT)
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await dismissWelcomeModal(page)
    await collapseDesktopNavbar(page)
    // Starter Selection picks two mocked models. page.request bypasses page.route,
    // so this does not re-read the live catalog.
    await expect(page.locator('.credits-remaining-wrapper')).toContainText('2 models selected', {
      timeout: 15000,
    })
    await dismissMobileBlockers(page)
    const input = page.getByTestId('comparison-input-textarea').filter({ visible: true }).first()
    await input.fill(PROMPT)
    await submitAndAwaitCompareStream(page, { timeoutMs: 60_000 })
    await expect(page.getByText('Test response from mocked API.').first()).toBeVisible()
    await expect(page.locator('.loading-section')).toHaveCount(0)
    await dismissMobileBlockers(page)
    await collapseDesktopNavbar(page)
    const results = page.locator('.results-section').first()
    await results.evaluate(el =>
      el.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' })
    )
    await expectVisualScreenshot(page, 'comparison-result.png')
  })

  test('unflipped capability tiles show the front face', async ({ page }) => {
    await installVisualGuards(page)
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await dismissWelcomeModal(page)
    await collapseDesktopNavbar(page)
    const tiles = page.locator('.hero-section .capability-tile')
    await expect(tiles).toHaveCount(4)
    for (let i = 0; i < 4; i += 1) {
      await expectFlipFace(tiles.nth(i), 'front')
    }
  })

  test('flipped capability card shows the back face', async ({ page }) => {
    await installVisualGuards(page)
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await dismissWelcomeModal(page)
    await collapseDesktopNavbar(page)
    const tile = page.locator('.hero-section .capability-tile').first()
    await tile.click()
    await expect(page.locator('.hero-section .capability-tile.flipped')).toBeVisible()
    await waitForHeroFlipSettled(page)
    await expectFlipFace(page.locator('.hero-section .capability-tile.flipped'), 'back')
  })
})

async function waitForHeroFlipSettled(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const tile = document.querySelector('.hero-section .capability-tile.flipped')
    if (!tile) return false
    const transform = getComputedStyle(tile).transform
    if (!transform || transform === 'none') return false
    const matrix = new DOMMatrix(transform)
    const degrees = Math.abs(Math.atan2(matrix.m13, matrix.m11) * (180 / Math.PI))
    return degrees > 170
  })
}

async function mockTutorialModels(page: Page): Promise<void> {
  const model = (id: string, name: string, provider: string) => ({
    id,
    name,
    provider,
    tier_access: 'unregistered',
    available: true,
    supports_temperature: true,
    supports_web_search: false,
    supports_vision: false,
    supports_image_generation: false,
    max_input_tokens: 128000,
    max_output_tokens: 16384,
    is_thinking_model: false,
  })
  const anthropic = [model('anthropic/claude-sonnet-5.5', 'Claude Sonnet 5.5', 'Anthropic')]
  const openai = [model('openai/gpt-5.2', 'GPT-5.2', 'OpenAI')]
  await page.route('**/api/models**', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        models: [...anthropic, ...openai],
        models_by_provider: { Anthropic: anthropic, OpenAI: openai },
        user_tier: 'unregistered',
        is_trial_active: false,
      }),
    })
  )
}
