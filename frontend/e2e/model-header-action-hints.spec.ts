import { expect, test, type Page } from '@playwright/test'

import { mockModelsApi } from './helpers/mockModels'
import { dismissMobileBlockers, isMobileE2eProject } from './helpers/modelCheckbox'

const COLLAPSE_NAME = 'Collapse all model providers'
const CLEAR_NAME = 'Clear all selections'
const DONT_SHOW = 'Do not show again'

async function prepare(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('compareintel_tutorial_completed', 'true')
    localStorage.setItem('compareintel_welcome_dont_show_again', 'true')
  })
  await mockModelsApi(page)
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('button', { name: COLLAPSE_NAME })).toBeVisible({ timeout: 20000 })
  await dismissMobileBlockers(page)
}

async function expandFirstProvider(page: Page) {
  const header = page.locator('.provider-header').first()
  await header.evaluate((el: HTMLElement) => {
    el.scrollIntoView({ block: 'center', inline: 'nearest' })
  })
  if ((await header.getAttribute('aria-expanded')) !== 'true') {
    await header.click()
  }
  await expect(header).toHaveAttribute('aria-expanded', 'true')
  return header
}

test.describe('Model header action hints', () => {
  test('explains collapse and clear when enabled, on hover or tap, without blocking the action', async ({
    page,
  }, testInfo) => {
    const mobile = isMobileE2eProject(testInfo.project.name)
    test.setTimeout(60000)
    await prepare(page)

    const collapse = page.getByRole('button', { name: COLLAPSE_NAME })
    const clear = page.getByRole('button', { name: CLEAR_NAME })
    const header = await expandFirstProvider(page)

    if (!mobile) {
      await expect(collapse).toBeEnabled()
      await collapse.hover()
      const bubble = page.getByTestId('collapse-all-hint-tooltip-bubble')
      await expect(bubble).toBeVisible()
      await expect(bubble.getByRole('tooltip')).toHaveText(
        'Collapses every expanded provider group in the model list.'
      )
      await expect(bubble.getByRole('checkbox', { name: DONT_SHOW })).toBeVisible()
      await expect(collapse).toHaveAttribute('aria-describedby', 'collapse-all-hint-tooltip')

      await collapse.focus()
      await page.keyboard.press('Tab')
      await expect(page.getByTestId('collapse-all-hint-dont-show-again')).toBeFocused()

      // Space toggles the focused checkbox. check() waits for it to stay mounted.
      await page.keyboard.press('Space')
      await expect(header).toHaveAttribute('aria-expanded', 'true')
      await expect(page.getByTestId('collapse-all-hint-tooltip-bubble')).toHaveCount(0)

      await collapse.click()
      await expect(header).toHaveAttribute('aria-expanded', 'false')
      await expect(collapse).toBeDisabled()
      await expect(
        page.getByText('Collapses every expanded provider group in the model list.')
      ).toHaveCount(0)
    } else {
      await collapse.click()
      const dialog = page.getByRole('dialog', { name: COLLAPSE_NAME })
      await expect(dialog).toBeVisible()
      await expect(dialog).toHaveAttribute('aria-describedby', 'action-tooltip-modal-message')
      await expect(collapse).toHaveAttribute('aria-describedby', 'action-tooltip-modal-message')
      await expect(dialog.getByRole('checkbox', { name: DONT_SHOW })).toBeVisible()
      // The tap still collapsed the provider.
      await expect(header).toHaveAttribute('aria-expanded', 'false')

      await dialog.getByRole('checkbox', { name: DONT_SHOW }).focus()
      await expect(dialog.getByRole('checkbox', { name: DONT_SHOW })).toBeFocused()
      await dialog.getByRole('checkbox', { name: DONT_SHOW }).check()
      await page.getByTestId('action-tooltip-modal-confirm').click()
      await expect(dialog).toBeHidden()

      await collapse.click()
      await expect(page.getByRole('checkbox', { name: DONT_SHOW })).toHaveCount(0)
      await expect(page.getByRole('dialog')).toBeVisible()
      await page.keyboard.press('Escape')
    }

    await dismissMobileBlockers(page)
    await expandFirstProvider(page)
    const checkbox = page.locator('[data-testid^="model-checkbox-"]').first()
    if (!(await checkbox.isChecked().catch(() => false))) {
      await checkbox.click()
    }
    await expect(clear).toBeEnabled()

    if (!mobile) {
      await clear.hover()
      const bubble = page.getByTestId('clear-all-hint-tooltip-bubble')
      await expect(bubble).toBeVisible()
      await expect(bubble.getByRole('tooltip')).toHaveText('Deselects every selected model.')
      await expect(bubble.getByRole('checkbox', { name: DONT_SHOW })).toBeVisible()
      await expect(clear).toHaveAttribute('aria-describedby', 'clear-all-hint-tooltip')

      await clear.focus()
      await page.keyboard.press('Tab')
      await expect(page.getByTestId('clear-all-hint-dont-show-again')).toBeFocused()
      await page.keyboard.press('Space')
      await expect(page.locator('.models-count-indicator')).not.toHaveText(/^\s*0 of/)
      await expect(page.getByTestId('clear-all-hint-tooltip-bubble')).toHaveCount(0)

      await clear.click()
      await expect(page.locator('.models-count-indicator')).toHaveText(/^\s*0 of/)
    } else {
      await clear.click()
      const dialog = page.getByRole('dialog', { name: CLEAR_NAME })
      await expect(dialog).toBeVisible()
      await expect(dialog.getByRole('checkbox', { name: DONT_SHOW })).toBeVisible()
      await expect(page.locator('.models-count-indicator')).toHaveText(/^\s*0 of/)
      await dialog.getByRole('checkbox', { name: DONT_SHOW }).check()
      await page.getByTestId('action-tooltip-modal-confirm').click()
      await expect(dialog).toBeHidden()
    }

    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('button', { name: COLLAPSE_NAME })).toBeVisible({ timeout: 20000 })
    await dismissMobileBlockers(page)
    await expandFirstProvider(page)
    if (!mobile) {
      await page.getByRole('button', { name: COLLAPSE_NAME }).hover()
      await expect(page.getByTestId('collapse-all-hint-tooltip-bubble')).toHaveCount(0)
    }
  })
})
