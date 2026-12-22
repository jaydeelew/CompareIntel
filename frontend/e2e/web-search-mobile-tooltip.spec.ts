import { expect, test, type Page } from '@playwright/test'

import { MOCK_MODELS_RESPONSE } from './helpers/mockModels'
import { dismissMobileBlockers } from './helpers/modelCheckbox'

async function mockCatalog(page: Page) {
  await page.route('**/api/models', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_MODELS_RESPONSE),
    })
  })
}

test.describe('Composer web search mode control', () => {
  test('shows Auto / Always On / Off and keeps the selected mode without submitting', async ({
    page,
  }) => {
    test.setTimeout(90000)

    let submitted = 0
    await page.route('**/api/compare-stream', async route => {
      submitted += 1
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: 'data: {"type":"complete","metadata":{}}\n\n',
      })
    })

    await page.addInitScript(() => {
      localStorage.setItem('compareintel_tutorial_completed', 'true')
      localStorage.setItem('compareintel_welcome_dont_show_again', 'true')
    })
    await mockCatalog(page)
    await page.goto('/', { waitUntil: 'domcontentloaded' })

    const control = page.getByTestId('web-search-button')
    await expect(control).toBeVisible({ timeout: 20000 })
    await dismissMobileBlockers(page)
    await expect(page.getByTestId('web-search-mode-auto')).toHaveAttribute('aria-checked', 'true')

    await page.getByTestId('web-search-mode-always_on').click()
    await expect(page.getByTestId('web-search-mode-always_on')).toHaveAttribute(
      'aria-checked',
      'true'
    )
    await page.getByTestId('web-search-mode-off').click()
    await expect(page.getByTestId('web-search-mode-off')).toHaveAttribute('aria-checked', 'true')
    expect(submitted).toBe(0)
  })
})
