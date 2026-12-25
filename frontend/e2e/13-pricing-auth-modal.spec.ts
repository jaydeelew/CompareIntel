/**
 * Pricing page -> auth modal
 *
 * Signed-out users who click "Get Started Free" or "Subscribe" on /pricing must see the
 * existing sign-up modal on the home page, and the `showAuthModal` param must be removed
 * from the URL without adding a history entry.
 *
 * Fresh visitors must land on the sign-up modal directly: the first-run tutorial welcome
 * overlay must not open on top of it. These specs disable the Playwright welcome-modal
 * suppression so that overlay can appear if the regression returns.
 *
 * All APIs are mocked, so these tests do not depend on seeded users.
 */

import type { Page } from '@playwright/test'

import { test, expect } from './fixtures'
import { mockModelsApi } from './helpers/mockModels'

async function openPricingSignedOut(page: Page): Promise<void> {
  await mockModelsApi(page, 'unregistered')
  await page.route('**/api/auth/me', async route => {
    await route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ detail: 'Not authenticated' }),
    })
  })
  await page.route('**/api/auth/refresh', async route => {
    await route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ detail: 'Not authenticated' }),
    })
  })

  await page.goto('/pricing', { waitUntil: 'domcontentloaded' })
  await page.locator('.pricing-page').waitFor({ state: 'visible', timeout: 15000 })
}

async function expectSignupModal(page: Page): Promise<void> {
  const modal = page.getByTestId('auth-modal')
  await expect(modal).toBeVisible({ timeout: 15000 })
  await expect(modal.getByRole('heading', { name: 'Create Account' })).toBeVisible()
  await expect(modal.getByTestId('register-submit-button')).toBeVisible()
  await expect(page).toHaveURL(url => url.pathname === '/' && !url.search.includes('showAuthModal'))
}

async function expectNoWelcomeOverlay(page: Page): Promise<void> {
  await expect(page.locator('.tutorial-welcome-backdrop')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Welcome to CompareIntel!' })).toHaveCount(0)
}

async function openFreshPricingContext(page: Page): Promise<void> {
  // Shared fixtures set __PLAYWRIGHT__/__TEST_ENV__, which hide the welcome modal.
  // Clear those flags and storage so this matches a first-time anonymous visitor.
  await page.addInitScript(() => {
    window.__PLAYWRIGHT__ = false
    window.__TEST_ENV__ = false
    localStorage.clear()
    sessionStorage.clear()
  })
  await openPricingSignedOut(page)
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
}

test.describe('Pricing page auth modal', () => {
  test('Get Started Free opens the signup modal and cleans the URL', async ({ page }) => {
    await openPricingSignedOut(page)

    await page.getByRole('button', { name: 'Get Started Free' }).click()

    await expectSignupModal(page)

    // Param removal used replace, so a single back step returns to /pricing.
    await page.goBack()
    await expect(page).toHaveURL(/\/pricing$/)
  })

  test('Subscribe opens the signup modal and remembers the chosen tier', async ({ page }) => {
    await openPricingSignedOut(page)

    await page.getByRole('button', { name: 'Subscribe' }).first().click()

    await expectSignupModal(page)

    const intent = await page.evaluate(() =>
      sessionStorage.getItem('compareintel:pendingAuthIntent')
    )
    expect(intent).not.toBeNull()
    expect(JSON.parse(intent as string)).toMatchObject({ returnTo: '/pricing', tier: 'starter' })
  })

  test('?showAuthModal=login opens the login modal', async ({ page }) => {
    await mockModelsApi(page, 'unregistered')
    await page.route('**/api/auth/me', async route => {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'Not authenticated' }),
      })
    })

    await page.goto('/?showAuthModal=login', { waitUntil: 'domcontentloaded' })

    const modal = page.getByTestId('auth-modal')
    await expect(modal).toBeVisible({ timeout: 15000 })
    await expect(modal.getByTestId('login-submit-button')).toBeVisible()
    await expect(page).toHaveURL(url => !url.search.includes('showAuthModal'))
  })
})

test.describe('Pricing CTAs skip the tutorial welcome overlay', () => {
  test('Get Started Free opens signup directly in a clean browser context', async ({ page }) => {
    await openFreshPricingContext(page)

    await page.getByRole('button', { name: 'Get Started Free' }).click()

    await expectSignupModal(page)
    await expectNoWelcomeOverlay(page)
  })

  test('Subscribe opens signup directly in a clean browser context', async ({ page }) => {
    await openFreshPricingContext(page)

    await page.getByRole('button', { name: 'Subscribe' }).first().click()

    await expectSignupModal(page)
    await expectNoWelcomeOverlay(page)
  })

  test('See plans SPA navigation then Get Started Free skips the welcome overlay', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.__PLAYWRIGHT__ = false
      window.__TEST_ENV__ = false
      localStorage.clear()
      sessionStorage.clear()
    })
    await mockModelsApi(page, 'unregistered')
    await page.route('**/api/auth/me', async route => {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'Not authenticated' }),
      })
    })
    await page.route('**/api/auth/refresh', async route => {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'Not authenticated' }),
      })
    })

    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('button', { name: 'Skip for Now' })).toBeVisible({ timeout: 15000 })
    await page.getByRole('button', { name: 'Skip for Now' }).click()
    await expect(page.locator('.tutorial-welcome-backdrop')).toHaveCount(0)

    await page.getByRole('link', { name: 'See plans' }).click()
    await page.locator('.pricing-page').waitFor({ state: 'visible', timeout: 15000 })

    await page.getByRole('button', { name: 'Get Started Free' }).click()

    await expectSignupModal(page)
    await expectNoWelcomeOverlay(page)
  })

  test('first visit to the home page still shows the welcome overlay', async ({ page }) => {
    await page.addInitScript(() => {
      window.__PLAYWRIGHT__ = false
      window.__TEST_ENV__ = false
      localStorage.clear()
      sessionStorage.clear()
    })
    await mockModelsApi(page, 'unregistered')
    await page.route('**/api/auth/me', async route => {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'Not authenticated' }),
      })
    })

    await page.goto('/', { waitUntil: 'domcontentloaded' })

    await expect(page.locator('.tutorial-welcome-backdrop')).toBeVisible({ timeout: 15000 })
    await expect(page.getByRole('heading', { name: 'Welcome to CompareIntel!' })).toBeVisible()
    await expect(page.getByTestId('auth-modal')).toHaveCount(0)
  })
})
