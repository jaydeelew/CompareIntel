/**
 * WebKit paints the hero capability-tile backs (mirrored) on the first load
 * because backface-visibility does not cull while the tile transform is none.
 * Hit-testing still returns the front, so this checks the painted upper band.
 */
import { expect, test, type Page } from '@playwright/test'

import { mockModelsApi } from './helpers/mockModels'
import { upperBandLuminance } from './helpers/tileFaceLuminance'

const TILE_TITLES = [
  'Natural Language',
  'Code Generation',
  'Formatted Math',
  'Image Creation',
]

/** Light back-face panel is ~180–220. The dark front glass sits under ~130. */
const FRONT_LUMINANCE_MAX = 150

async function settleHeroEntrance(page: Page): Promise<void> {
  await page.evaluate(async () => {
    document.querySelector('.hero-title')?.scrollIntoView({ block: 'start' })
    const pending = document.getAnimations().filter(animation => {
      const timing = animation.effect?.getComputedTiming()
      return timing == null || timing.iterations !== Infinity
    })
    await Promise.all(pending.map(animation => animation.finished.catch(() => undefined)))
    await new Promise<void>(resolve => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    })
  })
}

async function prepare(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('compareintel_tutorial_completed', 'true')
    localStorage.setItem('compareintel_welcome_dont_show_again', 'true')
    localStorage.setItem('pwa-install-dismissed', String(Date.now()))
  })
  await mockModelsApi(page)
  await page.route('**/api/auth/me', async route => {
    await route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ detail: 'Not authenticated' }),
    })
  })
}

test.describe('Hero capability tiles show their fronts on first load', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    const project = testInfo.project.name
    test.skip(
      project !== 'webkit' && project !== 'Mobile Safari - iPhone 12',
      'WebKit desktop and Mobile Safari'
    )
    await prepare(page)
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await page.locator('.hero-section .capability-tile').first().waitFor()
    await settleHeroEntrance(page)
  })

  test('painted tile fronts are the icon faces', async ({ page }) => {
    const tiles = page.locator('.hero-section .capability-tile')
    await expect(tiles).toHaveCount(4)

    const hits = await page.evaluate(() => {
      return [...document.querySelectorAll('.hero-section .capability-tile')].map(tile => {
        const front = tile.querySelector('.capability-tile-front')
        const box = tile.getBoundingClientRect()
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        const onFront = !!(hit && front && (hit === front || front.contains(hit)))
        return onFront
      })
    })

    for (let index = 0; index < 4; index++) {
      expect(hits[index], `${TILE_TITLES[index]} hit target`).toBe(true)
      const png = await tiles.nth(index).screenshot()
      const luminance = upperBandLuminance(png)
      expect(
        luminance,
        `${TILE_TITLES[index]} upper band luminance ${luminance.toFixed(1)}`
      ).toBeLessThan(FRONT_LUMINANCE_MAX)
    }
  })

  test('flipping a tile still reveals the upright back', async ({ page }) => {
    await page.locator('.hero-section .capability-tile').first().click()
    const back = page.locator('.hero-section .capability-tile.flipped .capability-tile-back')
    await expect(back).toBeVisible()
    await settleHeroEntrance(page)
    const opacity = await back.evaluate(el => getComputedStyle(el).opacity)
    expect(opacity).toBe('1')
    await expect(back.locator('.capability-tile-back-text--lead')).toContainText(
      'Compare natural language responses'
    )
  })
})
