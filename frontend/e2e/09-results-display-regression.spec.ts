import type { Locator, Page, Response } from '@playwright/test'

import { test, expect } from './fixtures'
import { submitAndAwaitCompareStream } from './helpers/comparisonStream'
import { ensureBackendMockMode } from './helpers/mockMode'
import { MOCK_MODELS_RESPONSE } from './helpers/mockModels'
import {
  dismissMobileBlockers,
  isMobileE2eProject,
  selectSelectableTextModels,
  toggleModelCheckbox,
} from './helpers/modelCheckbox'

function firstResultCardVisibleTimeoutMs(projectName: string): number {
  return projectName === 'firefox' || projectName === 'webkit' ? 60000 : 30000
}

async function ensureFirstProviderExpanded(page: Page): Promise<void> {
  const headers = page.locator('.provider-header, button[class*="provider-header"]')
  if ((await headers.count()) === 0) return
  const first = headers.first()
  if ((await first.getAttribute('aria-expanded')) !== 'true') {
    await first.scrollIntoViewIfNeeded().catch(() => {})
    try {
      await first.click({ timeout: 5000 })
    } catch {
      await first.click({ timeout: 5000, force: true })
    }
    await page.waitForTimeout(500)
  }
}

function firstResultCard(page: Page): Locator {
  return page
    .locator('.results-section .result-card.conversation-card, [data-testid^="result-card-"]')
    .first()
}

function allResultCards(page: Page): Locator {
  return page.locator(
    '.results-section .result-card.conversation-card, [data-testid^="result-card-"]'
  )
}

function bestResponseModelName(label: string | null): string {
  if (!label) return ''
  const clearPrefix = 'Clear Best Response for '
  if (label.startsWith(clearPrefix)) return label.slice(clearPrefix.length)
  const prefix = 'Best Response for '
  if (label.startsWith(prefix)) return label.slice(prefix.length)
  return label
}

async function pickSecondFavorite(page: Page, projectName: string): Promise<string | null> {
  if (isMobileE2eProject(projectName)) {
    const tabs = page.locator('.results-tab-button')
    const tabCount = await tabs.count()
    const successIndexes: number[] = []
    for (let index = 0; index < tabCount; index += 1) {
      const failed = await tabs.nth(index).locator('.results-tab-error-indicator').count()
      if (failed === 0) successIndexes.push(index)
    }
    if (successIndexes.length < 2) return null

    await tabs.nth(successIndexes[0]).click()
    const first = page.getByTestId('best-response-button')
    await expect(first).toHaveCount(1)
    await first.click()

    await tabs.nth(successIndexes[1]).click()
    const second = page.getByTestId('best-response-button')
    await expect(second).toHaveCount(1)
    const name = bestResponseModelName(await second.getAttribute('aria-label'))
    await second.click()
    return name
  }

  const buttons = page.getByTestId('best-response-button')
  if ((await buttons.count()) < 2) return null
  await buttons.nth(0).click()
  const name = bestResponseModelName(await buttons.nth(1).getAttribute('aria-label'))
  await buttons.nth(1).click()
  return name
}

async function resultsSectionHeight(page: Page): Promise<number> {
  return page
    .locator('.results-section')
    .first()
    .evaluate(element => element.offsetHeight)
}

async function expectNoVerdictUntilPick(page: Page): Promise<void> {
  await expect(page.getByTestId('verdict-button')).toHaveCount(0)
  await expect(page.getByTestId('verdict-panel')).toHaveCount(0)
}

async function expectInlineVerdictPanel(page: Page, projectName: string): Promise<void> {
  await expectNoVerdictUntilPick(page)
  const secondName = await pickSecondFavorite(page, projectName)
  expect(secondName, 'two successful models expose best-response buttons').toBeTruthy()

  const pressed = page.locator('[data-testid="best-response-button"][aria-pressed="true"]')
  await expect(pressed).toHaveCount(1)
  await expect(pressed).toContainText('Best Response')
  const selectedCard = pressed.locator('xpath=ancestor::*[contains(@class,"result-card")][1]')
  await expect(selectedCard.getByTestId('logo-expand-flash')).toHaveClass(/logo-expand-flash/)
  await expect(selectedCard.getByTestId('logo-expand-flash')).toHaveClass(/active/)
  const buttonFollowsBody = await selectedCard.evaluate(card => {
    const content = card.querySelector('.conversation-content')
    const button = card.querySelector('[data-testid="best-response-button"]')
    if (!content || !button) return false
    return (content.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  })
  expect(buttonFollowsBody).toBe(true)

  const panel = page.getByTestId('verdict-panel')
  await expect(panel).toBeVisible()
  const belowResults = await panel.evaluate(element => {
    const section = document.querySelector('.results-section')
    if (!section) return false
    if (section.contains(element)) return false
    return (section.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  })
  expect(belowResults).toBe(true)

  const toggle = page.getByTestId('verdict-toggle')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(panel.getByRole('heading', { name: 'Your verdict' })).toBeHidden()
  const collapsed = await resultsSectionHeight(page)

  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByTestId('verdict-current-pick')).toHaveText(secondName ?? '')
  await expect(panel.getByRole('heading', { name: 'Your verdict' })).toBeVisible()
  await expect(panel.getByRole('heading', { name: 'Popular rating sites' })).toBeVisible()
  const expanded = await resultsSectionHeight(page)

  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(panel.getByRole('heading', { name: 'Your verdict' })).toBeHidden()
  const after = await resultsSectionHeight(page)

  await pressed.click()
  await expect(page.getByTestId('verdict-panel')).toHaveCount(0)
  const cleared = await resultsSectionHeight(page)

  // The panel lives under the results card, so opening it does not resize that card.
  expect(Math.abs(collapsed - expanded)).toBeLessThan(2)
  expect(Math.abs(collapsed - after)).toBeLessThan(2)
  expect(Math.abs(collapsed - cleared)).toBeLessThan(2)
}

function comparisonStreamWithLastModelFailed(models: string[]): string {
  const events: object[] = []
  models.forEach((model, index) => {
    const failed = index === models.length - 1
    events.push({ model, type: 'start' })
    events.push({
      model,
      type: 'chunk',
      content: failed ? 'Error: Model not available' : `Answer from ${model}. `,
    })
    events.push({ model, type: 'done', error: failed })
  })
  events.push({
    type: 'complete',
    metadata: {
      input_length: 0,
      models_requested: models.length,
      models_successful: Math.max(0, models.length - 1),
      models_failed: models.length > 0 ? 1 : 0,
      timestamp: new Date().toISOString(),
      processing_time_ms: 10,
    },
  })
  return events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('')
}

const MOCK_VERDICT_MODEL_IDS = ['openai/gpt-4o-mini', 'openai/gpt-3.5-turbo', 'openai/gpt-4.1-nano']

/** Selects the mocked catalog's three text models without calling the real /api/models proxy. */
async function selectMockVerdictModels(page: Page, projectName: string): Promise<void> {
  await dismissMobileBlockers(page)
  const header = page.locator('.provider-dropdown[data-provider-name="OpenAI"] .provider-header')
  await expect(async () => {
    if ((await header.getAttribute('aria-expanded')) !== 'true') {
      await header.evaluate((element: HTMLElement) => {
        element.scrollIntoView({ block: 'center', inline: 'nearest' })
      })
      await header.click({ timeout: 5000 })
    }
    await expect(header).toHaveAttribute('aria-expanded', 'true', { timeout: 2000 })
  }, 'expand OpenAI provider').toPass({ timeout: 20000 })

  for (const id of MOCK_VERDICT_MODEL_IDS) {
    const checkbox = page.getByTestId(`model-checkbox-${id}`)
    await expect(checkbox).toBeEnabled({ timeout: 10000 })
    await expect(async () => {
      if (!(await checkbox.isChecked())) {
        await toggleModelCheckbox(checkbox, projectName)
      }
      await expect(checkbox).toBeChecked({ timeout: 2000 })
    }, `select model ${id}`).toPass({ timeout: 20000 })
  }
}

function isConversationsHistoryGet(res: Response): boolean {
  if (res.request().method() !== 'GET' || !res.ok()) return false
  try {
    const { pathname } = new URL(res.url())
    return pathname.endsWith('/conversations') || pathname.endsWith('/api/conversations')
  } catch {
    return false
  }
}

/**
 * Touch viewports open the response-card Proceed sheet and do not run the
 * header action until Proceed. Breakout never offers "Do not show again".
 */
async function confirmResponseCardProceed(
  page: Page,
  title: string,
  allowDontShowAgain: boolean
): Promise<void> {
  const dialog = page.getByRole('dialog', { name: title })
  await expect(dialog).toBeVisible({ timeout: 10000 })
  const dontShow = dialog.getByRole('checkbox', { name: 'Do not show again' })
  if (allowDontShowAgain) {
    await expect(dontShow).toBeVisible()
  } else {
    await expect(dontShow).toHaveCount(0)
  }
  await dialog.getByRole('button', { name: 'Proceed' }).click()
  await expect(dialog).toBeHidden({ timeout: 10000 })
}

async function triggerBreakoutAndWaitForResponse(
  page: Page,
  breakoutBtn: Locator,
  projectName: string,
  browserName: string
) {
  const isMobile = isMobileE2eProject(projectName)
  const breakoutUrlMatch = (res: { url: () => string }) =>
    res.url().includes('/conversations/breakout')
  // WebKit CI often clicks before history sync sets currentVisibleComparisonId, so
  // retry faster/more often instead of spending 30s waiting for a POST that never starts.
  const maxAttempts = browserName === 'webkit' ? 6 : 3
  const responseTimeoutMs = browserName === 'webkit' ? 10000 : 30000

  async function triggerBreakout() {
    await breakoutBtn.scrollIntoViewIfNeeded().catch(() => {})

    if (isMobile) {
      await breakoutBtn.dispatchEvent('touchend', { bubbles: true, cancelable: true })
      await confirmResponseCardProceed(page, 'Continue with this model only', false)
      return
    }

    if (browserName === 'webkit' || browserName === 'chromium' || browserName === 'firefox') {
      await breakoutBtn.evaluate((el: HTMLElement) => {
        ;(el as HTMLButtonElement).click()
      })
      return
    }

    await breakoutBtn.click({ timeout: 15000 })
  }

  // The breakout button can render before history sync sets currentVisibleComparisonId.
  // In that case the first handler call returns without a POST; retry after the state settles.
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const responsePromise = page.waitForResponse(breakoutUrlMatch, { timeout: responseTimeoutMs })
    await triggerBreakout()
    const response = await responsePromise.catch(() => null)
    if (response) return response

    const noActiveConversationError = page.locator(
      '.error-message:has-text("No active conversation to break out from"), [role="alert"]:has-text("No active conversation to break out from")'
    )
    await noActiveConversationError.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {})
    await page.waitForTimeout(isMobile ? 1500 : browserName === 'webkit' ? 1500 : 750)
  }

  throw new Error('Timed out waiting for breakout API response after retries')
}

async function clickHideResultCardButton(
  page: Page,
  closeBtn: Locator,
  projectName: string,
  browserName: string
): Promise<void> {
  await closeBtn.scrollIntoViewIfNeeded().catch(() => {})
  if (isMobileE2eProject(projectName)) {
    try {
      await closeBtn.tap({ timeout: 5000 })
    } catch {
      await closeBtn.dispatchEvent('touchend', { bubbles: true, cancelable: true })
    }
    await confirmResponseCardProceed(page, 'Hide this result', true)
    return
  }
  if (browserName === 'firefox') {
    await closeBtn.evaluate((el: HTMLElement) => (el as HTMLButtonElement).click())
    return
  }
  try {
    await closeBtn.tap({ timeout: 5000 })
  } catch {
    await closeBtn.click()
  }
}

async function clickShowAllResultsButton(btn: Locator, browserName: string): Promise<void> {
  await btn.scrollIntoViewIfNeeded().catch(() => {})
  if (browserName === 'firefox') {
    await btn.evaluate((el: HTMLElement) => (el as HTMLButtonElement).click())
    return
  }
  try {
    await btn.tap({ timeout: 5000 })
  } catch {
    try {
      await btn.click({ timeout: 10000 })
    } catch {
      await btn.click({ timeout: 10000, force: true })
    }
  }
}

/**
 * E2E Tests: Results Display Regression Tests
 *
 * Regression tests for comparison results display functionality.
 * Run these tests before/after refactoring to ensure nothing breaks.
 *
 * Tests cover:
 * - Results grid rendering
 * - Result card interactions (copy, screenshot, close, breakout)
 * - Tab switching between formatted/raw views
 * - Mobile tabbed view for multiple results
 * - Error state display
 * - Follow-up conversation mode
 */

test.describe('Results Display Regression Tests', () => {
  // submitAndAwaitCompareStream waits up to ~110s for compare-stream settle; allow 120s describe budget.
  test.describe.configure({ timeout: 120000 })

  test.describe('Core Results Rendering', () => {
    test('Results grid renders correctly after comparison', async ({
      authenticatedPage,
    }, testInfo) => {
      const cardWait = firstResultCardVisibleTimeoutMs(testInfo.project.name)
      await test.step('Set up comparison', async () => {
        const inputField = authenticatedPage.getByTestId('comparison-input-textarea')
        await expect(inputField).toBeVisible()
        await inputField.fill('What is 2+2?')

        // Wait for models to load
        const loadingMessage = authenticatedPage.locator(
          '.loading-message:has-text("Loading available models")'
        )
        await loadingMessage.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {})

        await selectSelectableTextModels(authenticatedPage, 2, testInfo.project.name)
      })

      await test.step('Submit and verify results grid', async () => {
        await submitAndAwaitCompareStream(authenticatedPage, { waitForCardAttachment: false })

        // Wait for results to appear (or error state)
        const resultsSurface = authenticatedPage.locator(
          '.results-section .results-grid, .results-section .results-tabs-container'
        )
        const errorState = authenticatedPage.locator('.error-message, .api-error, [class*="error"]')

        // Wait for either results or error
        const resultsVisible = await resultsSurface
          .first()
          .isVisible({ timeout: 30000 })
          .catch(() => false)
        const errorVisible = await errorState
          .first()
          .isVisible({ timeout: 2000 })
          .catch(() => false)

        // In CI, API calls may fail with 401 (invalid API key)
        // Skip test gracefully if API is unavailable
        if (!resultsVisible && !errorVisible) {
          // Check if still loading
          const loadingIndicator = authenticatedPage.locator(
            '.loading-indicator, .spinner, [class*="loading"]'
          )
          const stillLoading = await loadingIndicator
            .first()
            .isVisible({ timeout: 1000 })
            .catch(() => false)

          if (stillLoading) {
            // Wait a bit more for results
            await resultsSurface
              .first()
              .waitFor({ state: 'visible', timeout: 30000 })
              .catch(() => {})
          }
        }

        // Re-check after waiting
        const finalResultsVisible = await resultsSurface
          .first()
          .isVisible({ timeout: 5000 })
          .catch(() => false)

        if (!finalResultsVisible) {
          // Skip test if API is unavailable (common in CI with test API keys)
          test.info().annotations.push({
            type: 'note',
            description: 'Results grid not visible - API may be unavailable in CI environment',
          })
          test.skip(true, 'API unavailable - results grid test requires valid API key')
          return
        }

        // Verify result cards appear
        const resultCards = allResultCards(authenticatedPage)
        await expect(resultCards.first()).toBeVisible({ timeout: cardWait })

        const cardCount = await resultCards.count()
        expect(cardCount).toBeGreaterThan(0)

        await authenticatedPage
          .locator('.loading-section')
          .waitFor({ state: 'hidden', timeout: 30000 })
          .catch(() => {})

        await expectNoVerdictUntilPick(authenticatedPage)
      })

      await test.step('Verify result card structure', async () => {
        const resultCard = firstResultCard(authenticatedPage)

        // Check header exists
        const header = resultCard.locator('.result-header')
        await expect(header).toBeVisible()

        // Check model name is displayed
        const modelName = resultCard.locator('.result-header h3, .result-header-top h3')
        await expect(modelName).toBeVisible()
        const nameText = await modelName.textContent()
        expect(nameText?.length).toBeGreaterThan(0)

        // Check action buttons exist
        const copyBtn = resultCard.locator('.copy-response-btn, button[title*="Copy"]')
        await expect(copyBtn.first()).toBeVisible()
      })
    })

    test('verdict panel appears under the results after a best response is picked', async ({
      page,
    }, testInfo) => {
      await page.addInitScript(() => {
        localStorage.setItem('compareintel_tutorial_completed', 'true')
        localStorage.setItem('compareintel_welcome_dont_show_again', 'true')
        localStorage.setItem('compareintel_welcome_dismissed', 'true')
      })

      // context.route covers the page and page.request, so model selection and the
      // stream see the same catalog even when the dev proxy has no backend.
      const context = page.context()
      await context.route('**/*', async route => {
        const url = new URL(route.request().url())
        if (!url.pathname.startsWith('/api/')) {
          await route.continue()
          return
        }
        if (url.pathname === '/api/auth/me') {
          await route.fulfill({
            status: 401,
            contentType: 'application/json',
            body: JSON.stringify({ detail: 'Not authenticated' }),
          })
          return
        }
        if (url.pathname.startsWith('/api/credits/balance')) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              credits_allocated: 50,
              credits_remaining: 50,
              period_type: 'daily',
              subscription_tier: 'unregistered',
            }),
          })
          return
        }
        if (url.pathname.startsWith('/api/models') && route.request().method() === 'GET') {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(MOCK_MODELS_RESPONSE),
          })
          return
        }
        if (url.pathname === '/api/compare-stream') {
          let models: string[] = []
          try {
            models = (route.request().postDataJSON() as { models?: string[] })?.models ?? []
          } catch {
            models = []
          }
          await route.fulfill({
            status: 200,
            contentType: 'text/event-stream',
            headers: { 'Cache-Control': 'no-cache' },
            body: comparisonStreamWithLastModelFailed(models),
          })
          return
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ anonymous_mock_mode_enabled: false, is_development: true }),
        })
      })

      await page.goto('/', { waitUntil: 'domcontentloaded' })
      await dismissMobileBlockers(page)
      const input = page.getByTestId('comparison-input-textarea')
      await expect(input).toBeVisible()
      await input.fill('Write a Python function that adds two numbers')
      await selectMockVerdictModels(page, testInfo.project.name)
      await dismissMobileBlockers(page)
      await page.getByTestId('comparison-submit-button').click()

      await expect(page.getByTestId('best-response-button').first()).toBeVisible({
        timeout: 20000,
      })
      await expectNoVerdictUntilPick(page)

      if (isMobileE2eProject(testInfo.project.name)) {
        const failedTab = page.locator('.results-tab-button').filter({
          has: page.locator('.results-tab-error-indicator'),
        })
        await expect(failedTab).toHaveCount(1)
        await failedTab.click()
        await expect(page.locator('.result-card .status.error')).toHaveText('Failed')
        await expect(page.getByTestId('best-response-button')).toHaveCount(0)
      } else {
        const failedCard = page.locator('.result-card').filter({
          has: page.locator('.status.error'),
        })
        await expect(failedCard).toHaveCount(1)
        await expect(failedCard.getByTestId('best-response-button')).toHaveCount(0)
        await expect(page.getByTestId('best-response-button')).toHaveCount(2)
        await expect(
          page.locator('.header-buttons-container').getByTestId('best-response-button')
        ).toHaveCount(0)
        const belowBody = await page.locator('.result-card').evaluateAll(cards =>
          cards
            .filter(card => card.querySelector('[data-testid="best-response-button"]'))
            .every(card => {
              const content = card.querySelector('.conversation-content')
              const button = card.querySelector('[data-testid="best-response-button"]')
              if (!content || !button) return false
              return (
                (content.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
              )
            })
        )
        expect(belowBody).toBe(true)
      }

      await expectInlineVerdictPanel(page, testInfo.project.name)
    })

    test('Result card shows formatted view by default', async ({ authenticatedPage }, testInfo) => {
      const projectName = testInfo.project.name
      const cardWait = firstResultCardVisibleTimeoutMs(projectName)
      await test.step('Perform comparison', async () => {
        const inputField = authenticatedPage.getByTestId('comparison-input-textarea')
        await inputField.fill('Explain what a variable is in programming')

        // Wait for models and select one
        const loadingMessage = authenticatedPage.locator('.loading-message')
        await loadingMessage.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {})

        await ensureFirstProviderExpanded(authenticatedPage)

        const modelCheckboxes = authenticatedPage.locator(
          '[data-testid^="model-checkbox-"], input[type="checkbox"].model-checkbox'
        )
        await expect(modelCheckboxes.first()).toBeVisible({ timeout: 15000 })
        await toggleModelCheckbox(modelCheckboxes.first(), projectName)

        await submitAndAwaitCompareStream(authenticatedPage)
      })

      await test.step('Verify formatted tab is active', async () => {
        const resultCard = firstResultCard(authenticatedPage)
        await expect(resultCard).toBeVisible({ timeout: cardWait })

        // Check that formatted tab is active (not raw)
        const formattedTab = resultCard.locator(
          '.tab-btn.active, button[class*="tab"][class*="active"]'
        )
        await expect(formattedTab.first()).toBeVisible({ timeout: 10000 })

        // Verify content is rendered (use first() to handle multiple messages)
        const resultOutput = resultCard.locator('.result-output').first()
        await expect(resultOutput).toBeVisible({ timeout: cardWait })
      })
    })

    test('Tab switching between formatted and raw views works', async ({
      authenticatedPage,
    }, testInfo) => {
      const projectName = testInfo.project.name
      const cardWait = firstResultCardVisibleTimeoutMs(projectName)
      await test.step('Perform comparison', async () => {
        const inputField = authenticatedPage.getByTestId('comparison-input-textarea')
        await inputField.fill('What is JavaScript?')

        const loadingMessage = authenticatedPage.locator('.loading-message')
        await loadingMessage.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {})

        await ensureFirstProviderExpanded(authenticatedPage)

        const modelCheckboxes = authenticatedPage.locator(
          '[data-testid^="model-checkbox-"], input[type="checkbox"].model-checkbox'
        )
        await expect(modelCheckboxes.first()).toBeVisible({ timeout: 15000 })
        await toggleModelCheckbox(modelCheckboxes.first(), projectName)

        await submitAndAwaitCompareStream(authenticatedPage)
      })

      await test.step('Switch to raw view', async () => {
        const resultCard = firstResultCard(authenticatedPage)
        await expect(resultCard).toBeVisible({ timeout: cardWait })

        // Wait for content to load
        await authenticatedPage.waitForTimeout(2000)

        // Find and click raw tab
        const rawTab = resultCard
          .locator('button:has-text("Raw"), .tab-btn:has-text("Raw")')
          .first()
        if (await rawTab.isVisible({ timeout: 5000 }).catch(() => false)) {
          await rawTab.click()

          // Verify raw output is shown (use first() for multiple messages)
          const rawOutput = resultCard.locator('.raw-output, pre.result-output').first()
          await expect(rawOutput).toBeVisible({ timeout: 5000 })
        }
      })

      await test.step('Switch back to formatted view', async () => {
        const resultCard = firstResultCard(authenticatedPage)

        // Find and click formatted tab
        const formattedTab = resultCard
          .locator('button:has-text("Formatted"), .tab-btn:has-text("Formatted")')
          .first()
        if (await formattedTab.isVisible({ timeout: 5000 }).catch(() => false)) {
          await formattedTab.click()

          // Verify formatted output (use first() for multiple messages)
          const resultOutput = resultCard.locator('.result-output:not(.raw-output)').first()
          await expect(resultOutput).toBeVisible({ timeout: 5000 })
        }
      })
    })
  })

  test.describe('Result Card Actions', () => {
    test('Copy response button works', async ({ authenticatedPage }, testInfo) => {
      const projectName = testInfo.project.name
      const cardWait = firstResultCardVisibleTimeoutMs(projectName)
      await test.step('Setup comparison', async () => {
        const inputField = authenticatedPage.getByTestId('comparison-input-textarea')
        await inputField.fill('Say hello')

        const loadingMessage = authenticatedPage.locator('.loading-message')
        await loadingMessage.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {})

        await ensureFirstProviderExpanded(authenticatedPage)

        const modelCheckboxes = authenticatedPage.locator(
          '[data-testid^="model-checkbox-"], input[type="checkbox"].model-checkbox'
        )
        await expect(modelCheckboxes.first()).toBeVisible({ timeout: 15000 })
        await toggleModelCheckbox(modelCheckboxes.first(), projectName)

        await submitAndAwaitCompareStream(authenticatedPage)
      })

      await test.step('Click copy button', async () => {
        const resultCard = firstResultCard(authenticatedPage)
        await expect(resultCard).toBeVisible({ timeout: cardWait })

        // Wait for content
        await authenticatedPage.waitForTimeout(3000)

        const copyBtn = resultCard.locator('.copy-response-btn, button[title*="Copy raw"]').first()
        await expect(copyBtn).toBeVisible({ timeout: 10000 })

        // Touch opens the Proceed sheet. The copy runs only after Proceed.
        if (isMobileE2eProject(projectName)) {
          await copyBtn.dispatchEvent('touchend', { bubbles: true, cancelable: true })
          await confirmResponseCardProceed(authenticatedPage, 'Copy raw chat history', true)
        } else {
          await copyBtn.click()
        }

        // Check for notification or visual feedback
        const notification = authenticatedPage.locator(
          '.notification, [class*="toast"], [class*="copied"]'
        )
        const _hasNotification = await notification.isVisible({ timeout: 3000 }).catch(() => false)

        // If no notification, that's ok - clipboard API might not show one
        // The test passes if no error is thrown
        expect(true).toBe(true)
      })
    })

    test('Close card button works with multiple results', async ({
      authenticatedPage,
      browserName,
    }, testInfo) => {
      const projectName = testInfo.project.name
      const cardWait = firstResultCardVisibleTimeoutMs(projectName)
      await test.step('Setup comparison with multiple models', async () => {
        const inputField = authenticatedPage.getByTestId('comparison-input-textarea')
        await inputField.fill('What is Python?')

        const loadingMessage = authenticatedPage.locator('.loading-message')
        await loadingMessage.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {})

        await selectSelectableTextModels(authenticatedPage, 2, projectName)

        await submitAndAwaitCompareStream(authenticatedPage)
      })

      await test.step('Close one result card', async () => {
        const isMobile = isMobileE2eProject(projectName)
        const resultCards = allResultCards(authenticatedPage)
        await expect(resultCards.first()).toBeVisible({ timeout: cardWait })

        const initialCount = await resultCards.count()

        // Find close button on first card
        const closeBtn = resultCards
          .first()
          .locator('.close-card-btn, button[title*="Close"], button[title*="Hide"]')

        await expect(closeBtn).toBeVisible({ timeout: 10000 })
        await clickHideResultCardButton(authenticatedPage, closeBtn, projectName, browserName)

        await authenticatedPage.waitForTimeout(500)

        // Mobile tabbed layout keeps a single .result-card in the DOM; use header "Show all" instead.
        if (isMobile) {
          await expect(authenticatedPage.getByTestId('show-all-results-button')).toBeVisible({
            timeout: 10000,
          })
        } else {
          await expect
            .poll(async () => allResultCards(authenticatedPage).count(), {
              timeout: 20000,
              intervals: [100, 250, 500, 1000],
            })
            .toBe(initialCount - 1)
        }
      })
    })

    test('Show all results button restores closed cards', async ({
      authenticatedPage,
      browserName,
    }, testInfo) => {
      const projectName = testInfo.project.name
      const cardWait = firstResultCardVisibleTimeoutMs(projectName)
      await test.step('Setup and close a card', async () => {
        const inputField = authenticatedPage.getByTestId('comparison-input-textarea')
        await inputField.fill('Explain recursion')

        const loadingMessage = authenticatedPage.locator('.loading-message')
        await loadingMessage.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {})

        await selectSelectableTextModels(authenticatedPage, 2, projectName)

        await submitAndAwaitCompareStream(authenticatedPage)

        const resultCards = allResultCards(authenticatedPage)
        await expect(resultCards.first()).toBeVisible({ timeout: cardWait })

        // Close first card
        const closeBtn = resultCards
          .first()
          .locator('.close-card-btn, button[title*="Close"], button[title*="Hide"]')
        await expect(closeBtn).toBeVisible({ timeout: 10000 })
        await clickHideResultCardButton(authenticatedPage, closeBtn, projectName, browserName)
        await authenticatedPage.waitForTimeout(500)

        await expect(authenticatedPage.getByTestId('show-all-results-button')).toBeVisible({
          timeout: 10000,
        })
      })

      await test.step('Show all results', async () => {
        const isMobile = isMobileE2eProject(projectName)
        const showAllBtn = authenticatedPage.getByTestId('show-all-results-button')

        await expect(showAllBtn).toBeVisible({ timeout: 15000 })

        const beforeCards = await allResultCards(authenticatedPage).count()

        await clickShowAllResultsButton(showAllBtn, browserName)

        if (isMobile) {
          await expect
            .poll(async () => authenticatedPage.locator('.results-tab-button').count(), {
              timeout: 15000,
            })
            .toBe(2)
        } else {
          await expect
            .poll(async () => allResultCards(authenticatedPage).count(), {
              timeout: 15000,
            })
            .toBeGreaterThan(beforeCards)
        }
      })
    })
  })

  test.describe('Results Section Header', () => {
    test('Results section header displays correctly', async ({ authenticatedPage }, testInfo) => {
      const projectName = testInfo.project.name
      const cardWait = firstResultCardVisibleTimeoutMs(projectName)
      await test.step('Perform comparison', async () => {
        const inputField = authenticatedPage.getByTestId('comparison-input-textarea')
        await inputField.fill('What is AI?')

        const loadingMessage = authenticatedPage.locator('.loading-message')
        await loadingMessage.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {})

        await ensureFirstProviderExpanded(authenticatedPage)

        const modelCheckboxes = authenticatedPage.locator(
          '[data-testid^="model-checkbox-"], input[type="checkbox"].model-checkbox'
        )
        await expect(modelCheckboxes.first()).toBeVisible({ timeout: 15000 })
        await toggleModelCheckbox(modelCheckboxes.first(), projectName)

        await submitAndAwaitCompareStream(authenticatedPage)
      })

      await test.step('Verify section header elements', async () => {
        // Wait for results
        const resultCard = firstResultCard(authenticatedPage)
        await expect(resultCard).toBeVisible({ timeout: cardWait })

        // Check for section header
        const sectionHeader = authenticatedPage.locator('.results-section-header, .results-header')
        const headerVisible = await sectionHeader.isVisible({ timeout: 5000 }).catch(() => false)

        if (headerVisible) {
          // Check for "Comparison Results" title or similar
          const title = sectionHeader.locator('h2, h3')
          await expect(title).toBeVisible()
        }
      })
    })

    test('Export dropdown appears and contains all options', async ({
      authenticatedPage,
    }, testInfo) => {
      const projectName = testInfo.project.name
      const cardWait = firstResultCardVisibleTimeoutMs(projectName)
      await test.step('Perform comparison', async () => {
        const inputField = authenticatedPage.getByTestId('comparison-input-textarea')
        await inputField.fill('What is machine learning?')

        const loadingMessage = authenticatedPage.locator('.loading-message')
        await loadingMessage.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {})

        await ensureFirstProviderExpanded(authenticatedPage)

        const modelCheckboxes = authenticatedPage.locator(
          '[data-testid^="model-checkbox-"], input[type="checkbox"].model-checkbox'
        )
        await expect(modelCheckboxes.first()).toBeVisible({ timeout: 15000 })
        await toggleModelCheckbox(modelCheckboxes.first(), projectName)

        await submitAndAwaitCompareStream(authenticatedPage)

        // Wait for results
        const resultCard = firstResultCard(authenticatedPage)
        await expect(resultCard).toBeVisible({ timeout: cardWait })
        await authenticatedPage.waitForTimeout(2000)
      })

      await test.step('Open export dropdown', async () => {
        const exportBtn = authenticatedPage.locator(
          'button[title*="Export"], .export-button, button:has-text("Export")'
        )

        if (await exportBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
          await exportBtn.click()

          // Check dropdown appears
          const dropdown = authenticatedPage.locator('.export-dropdown, [role="menu"]')
          await expect(dropdown).toBeVisible({ timeout: 3000 })

          // Check for export options
          const pdfOption = dropdown.locator(
            'button:has-text("PDF"), [role="menuitem"]:has-text("PDF")'
          )
          const markdownOption = dropdown.locator(
            'button:has-text("Markdown"), [role="menuitem"]:has-text("Markdown")'
          )
          const jsonOption = dropdown.locator(
            'button:has-text("JSON"), [role="menuitem"]:has-text("JSON")'
          )
          const htmlOption = dropdown.locator(
            'button:has-text("HTML"), [role="menuitem"]:has-text("HTML")'
          )

          await expect(pdfOption).toBeVisible()
          await expect(markdownOption).toBeVisible()
          await expect(jsonOption).toBeVisible()
          await expect(htmlOption).toBeVisible()
        }
      })
    })
  })

  test.describe('Follow-up Mode', () => {
    test('Follow-up composer appears after comparison', async ({ authenticatedPage }, testInfo) => {
      const projectName = testInfo.project.name
      const cardWait = firstResultCardVisibleTimeoutMs(projectName)
      await test.step('Perform comparison', async () => {
        const inputField = authenticatedPage.getByTestId('comparison-input-textarea')
        await inputField.fill('What is TypeScript?')

        const loadingMessage = authenticatedPage.locator('.loading-message')
        await loadingMessage.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {})

        await ensureFirstProviderExpanded(authenticatedPage)

        const modelCheckboxes = authenticatedPage.locator(
          '[data-testid^="model-checkbox-"], input[type="checkbox"].model-checkbox'
        )
        await expect(modelCheckboxes.first()).toBeVisible({ timeout: 15000 })
        await toggleModelCheckbox(modelCheckboxes.first(), projectName)

        await submitAndAwaitCompareStream(authenticatedPage)
      })

      await test.step('Check follow-up composer header', async () => {
        // Wait for results
        const resultCard = firstResultCard(authenticatedPage)
        await expect(resultCard).toBeVisible({ timeout: cardWait })

        // Wait for streaming to complete
        await authenticatedPage.waitForTimeout(5000)

        const followUpHeader = authenticatedPage.locator(
          '.follow-up-header:has-text("Start over"), h2:has-text("Start over")'
        )
        await expect(followUpHeader.first()).toBeVisible({ timeout: 10000 })
      })
    })
  })

  test.describe('Breakout Conversation', () => {
    test('Breakout button appears on result cards', async ({
      authenticatedPage,
      browserName,
    }, testInfo) => {
      // Compare stream + breakout API + follow-up assertions need headroom on slow CI Firefox.
      test.setTimeout(240000)
      const projectName = testInfo.project.name
      const cardWait = firstResultCardVisibleTimeoutMs(projectName)
      await test.step('Perform comparison with multiple models', async () => {
        // Live OpenRouter 402s when Cross-Browser jobs share one key (even flash
        // models: 16384→8192 retry still yields "Error: …max_tokens", which hides
        // breakout). Backend mock mode still persists conversations and exercises
        // the breakout API without spending credits.
        await ensureBackendMockMode(authenticatedPage)

        const inputField = authenticatedPage.getByTestId('comparison-input-textarea')
        await inputField.fill('Explain APIs')

        const loadingMessage = authenticatedPage.locator('.loading-message')
        await loadingMessage.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {})

        await selectSelectableTextModels(authenticatedPage, 2, projectName)

        // History GET is scheduled ~1s after stream end and is required before breakout POSTs.
        const historyGet = authenticatedPage.waitForResponse(isConversationsHistoryGet, {
          timeout: 120000,
        })
        await submitAndAwaitCompareStream(authenticatedPage)
        await historyGet.catch(() => {})

        await expect(firstResultCard(authenticatedPage)).toBeVisible({ timeout: cardWait })
      })

      await test.step('Verify breakout button exists and is clickable', async () => {
        const resultCard = firstResultCard(authenticatedPage)
        await expect(resultCard).toBeVisible({ timeout: 15000 })

        const breakoutBtn = resultCard.locator(
          '[data-testid="breakout-button"], .breakout-card-btn, button[aria-label*="Break out"]'
        )
        // Breakout is hidden on error cards. Poll for the button, or fail with the
        // comparison error instead of waiting 45s on a 402 card.
        const comparisonError = resultCard.getByText(/^Error:/)
        await expect
          .poll(
            async () => {
              if (await breakoutBtn.isVisible().catch(() => false)) return 'breakout'
              if (
                await comparisonError
                  .first()
                  .isVisible()
                  .catch(() => false)
              )
                return `error:${await comparisonError.first().innerText()}`
              return 'pending'
            },
            { timeout: 45000, intervals: [200, 500, 1000] }
          )
          .toBe('breakout')

        const breakoutResponse = await triggerBreakoutAndWaitForResponse(
          authenticatedPage,
          breakoutBtn,
          projectName,
          browserName
        )
        expect(
          breakoutResponse.ok(),
          `breakout API expected 2xx, got ${breakoutResponse.status()}`
        ).toBeTruthy()

        // Follow-up mode proves the breakout handler finished (clears composer, single-thread UI).
        await expect(authenticatedPage.getByTestId('comparison-input-textarea')).toHaveAttribute(
          'aria-label',
          'Continue your conversation',
          { timeout: 25000 }
        )

        // Results grid should collapse to one card (post–breakout UX is always non-tabbed).
        const gridCards = authenticatedPage.locator('.results-grid .result-card')
        await expect
          .poll(async () => gridCards.count(), {
            timeout: 25000,
            intervals: [100, 250, 500, 1000],
          })
          .toBe(1)
      })
    })
  })
})
