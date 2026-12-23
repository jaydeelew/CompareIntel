import { expect, test, type Page } from '@playwright/test'

import { webSearchModeHint } from '../src/components/comparison/webSearchModeHint'

import { MOCK_MODELS_RESPONSE } from './helpers/mockModels'
import { dismissMobileBlockers, isMobileE2eProject } from './helpers/modelCheckbox'
import { chooseWebSearchMode } from './helpers/webSearchMode'

const DONT_SHOW = 'Do not show again'

async function mockCatalog(page: Page) {
  await page.route('**/api/models', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_MODELS_RESPONSE),
    })
  })
}

async function openComposer(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('compareintel_tutorial_completed', 'true')
    localStorage.setItem('compareintel_welcome_dont_show_again', 'true')
  })
  await mockCatalog(page)
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  const control = page.getByTestId('web-search-button')
  await expect(control).toBeVisible({ timeout: 20000 })
  await dismissMobileBlockers(page)
  await control.scrollIntoViewIfNeeded()
}

test.describe('Composer web search mode control', () => {
  test('shows Auto / Always On / Off and keeps the selected mode without submitting', async ({
    page,
  }, testInfo) => {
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

    await openComposer(page)
    await expect(page.getByTestId('web-search-mode-auto')).toHaveAttribute('aria-checked', 'true')

    await chooseWebSearchMode(page, 'always_on', testInfo.project.name)
    await chooseWebSearchMode(page, 'off', testInfo.project.name)
    expect(submitted).toBe(0)
  })

  test('mobile tap opens the Proceed sheet for Auto, On, and Off', async ({ page }, testInfo) => {
    test.skip(!isMobileE2eProject(testInfo.project.name), 'Mobile tooltip sheet only')
    test.setTimeout(90000)
    await openComposer(page)

    for (const mode of ['auto', 'always_on', 'off'] as const) {
      const hint = webSearchModeHint(mode)
      await page.getByTestId(`web-search-mode-${mode}`).click()
      const dialog = page.getByRole('dialog', { name: hint.title })
      await expect(dialog).toBeVisible()
      await expect(dialog.getByText(hint.message)).toBeVisible()
      await expect(dialog.getByRole('button', { name: 'Proceed' })).toBeVisible()
      await expect(dialog.getByRole('button', { name: 'Got it' })).toHaveCount(0)
      await expect(dialog.getByRole('checkbox', { name: DONT_SHOW })).toBeVisible()
      await expect(page.getByTestId('web-search-mode-auto')).toHaveAttribute('aria-checked', 'true')
      await dialog.getByRole('button', { name: 'Close' }).click()
      await expect(dialog).toBeHidden()
      await expect(page.getByTestId('web-search-mode-auto')).toHaveAttribute('aria-checked', 'true')
    }
  })

  test('mobile close and backdrop cancel without changing the mode', async ({ page }, testInfo) => {
    test.skip(!isMobileE2eProject(testInfo.project.name), 'Mobile tooltip sheet only')
    test.setTimeout(90000)
    await openComposer(page)

    await page.getByTestId('web-search-mode-always_on').click()
    const dialog = page.getByRole('dialog', { name: 'Web Search Always On' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Close' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByTestId('web-search-mode-auto')).toHaveAttribute('aria-checked', 'true')

    await page.getByTestId('web-search-mode-off').click()
    const offDialog = page.getByRole('dialog', { name: 'Web Search Off' })
    await expect(offDialog).toBeVisible()
    await offDialog.click({ position: { x: 12, y: 12 } })
    await expect(offDialog).toBeHidden()
    await expect(page.getByTestId('web-search-mode-auto')).toHaveAttribute('aria-checked', 'true')
  })

  test('mobile Proceed applies the mode, and Do not show again skips later sheets', async ({
    page,
  }, testInfo) => {
    test.skip(!isMobileE2eProject(testInfo.project.name), 'Mobile tooltip sheet only')
    test.setTimeout(90000)
    await openComposer(page)

    await page.getByTestId('web-search-mode-always_on').click()
    const alwaysOnDialog = page.getByRole('dialog', { name: 'Web Search Always On' })
    await expect(alwaysOnDialog).toBeVisible()
    await alwaysOnDialog.getByRole('button', { name: 'Proceed' }).click()
    await expect(alwaysOnDialog).toBeHidden()
    await expect(page.getByTestId('web-search-mode-always_on')).toHaveAttribute(
      'aria-checked',
      'true'
    )

    await page.getByTestId('web-search-mode-off').click()
    const offDialog = page.getByRole('dialog', { name: 'Web Search Off' })
    await expect(offDialog).toBeVisible()
    await offDialog.getByRole('checkbox', { name: DONT_SHOW }).check()
    await offDialog.getByRole('button', { name: 'Close' }).click()
    await expect(offDialog).toBeHidden()
    await expect(page.getByTestId('web-search-mode-always_on')).toHaveAttribute(
      'aria-checked',
      'true'
    )

    await page.getByTestId('web-search-mode-off').click()
    await expect(page.getByRole('dialog', { name: 'Web Search Off' })).toHaveCount(0)
    await expect(page.getByTestId('web-search-mode-off')).toHaveAttribute('aria-checked', 'true')
  })
})
