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
  // WebKit sometimes drops the click: the header uses mousedown preventDefault, and the
  // model list reflows (install banner, "Done Selecting?" card) between hit-testing and
  // pointerup, so aria-expanded stays false. Retry until the provider is actually expanded.
  // Same approach as selectSelectableTextModels. The assertion is still aria-expanded=true.
  await expect(async () => {
    if ((await header.getAttribute('aria-expanded')) !== 'true') {
      await header.evaluate((el: HTMLElement) => {
        el.scrollIntoView({ block: 'center', inline: 'nearest' })
      })
      await header.click({ timeout: 5000 })
    }
    await expect(header).toHaveAttribute('aria-expanded', 'true', { timeout: 2000 })
  }).toPass({ timeout: 20000 })
  return header
}

test.describe('Model header action hints', () => {
  test('explains collapse and clear when enabled; desktop acts immediately and touch waits for Proceed', async ({
    page,
  }, testInfo) => {
    const mobile = isMobileE2eProject(testInfo.project.name)
    test.setTimeout(90000)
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
      await expect(dialog.getByRole('button', { name: 'Proceed' })).toBeVisible()
      // The sheet explains the action first. The provider stays expanded.
      await expect(header).toHaveAttribute('aria-expanded', 'true')

      await dialog.getByRole('checkbox', { name: DONT_SHOW }).focus()
      await expect(dialog.getByRole('checkbox', { name: DONT_SHOW })).toBeFocused()

      // Phone Back cancels: the sheet closes and the provider stays expanded.
      await page.goBack()
      await expect(dialog).toBeHidden()
      await expect(header).toHaveAttribute('aria-expanded', 'true')

      await collapse.click()
      await expect(dialog).toBeVisible()
      await expect(header).toHaveAttribute('aria-expanded', 'true')
      // Tap the overlay above the sheet.
      await dialog.click({ position: { x: 12, y: 12 } })
      await expect(dialog).toBeHidden()
      await expect(header).toHaveAttribute('aria-expanded', 'true')

      await collapse.click()
      await expect(dialog).toBeVisible()
      await dialog.getByRole('checkbox', { name: DONT_SHOW }).check()
      await dialog.getByRole('button', { name: 'Close' }).click()
      await expect(dialog).toBeHidden()
      await expect(header).toHaveAttribute('aria-expanded', 'true')

      // The checked box was saved on cancel, so the next press collapses immediately.
      await collapse.click()
      await expect(header).toHaveAttribute('aria-expanded', 'false')
      await expect(page.getByRole('checkbox', { name: DONT_SHOW })).toHaveCount(0)
      await expect(page.getByRole('dialog')).toHaveCount(0)
      // Touch keeps the button focusable and marks it touch-disabled so a later tap
      // can explain why it does nothing. Desktop uses the disabled attribute instead.
      await expect(collapse).toHaveClass(/touch-disabled/)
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
      await expect(dialog.getByRole('button', { name: 'Proceed' })).toBeVisible()
      await expect(page.locator('.models-count-indicator')).not.toHaveText(/^\s*0 of/)
      await dialog.getByRole('checkbox', { name: DONT_SHOW }).check()
      await page.getByTestId('action-tooltip-modal-confirm').click()
      await expect(dialog).toBeHidden()
      await expect(page.locator('.models-count-indicator')).toHaveText(/^\s*0 of/)
    }

    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('button', { name: COLLAPSE_NAME })).toBeVisible({ timeout: 20000 })
    await dismissMobileBlockers(page)
    const headerAfterReload = await expandFirstProvider(page)
    if (!mobile) {
      await page.getByRole('button', { name: COLLAPSE_NAME }).hover()
      await expect(page.getByTestId('collapse-all-hint-tooltip-bubble')).toHaveCount(0)
    } else {
      await page.getByRole('button', { name: COLLAPSE_NAME }).click()
      await expect(headerAfterReload).toHaveAttribute('aria-expanded', 'false')
      await expect(page.getByRole('checkbox', { name: DONT_SHOW })).toHaveCount(0)
      await expect(page.getByRole('dialog')).toHaveCount(0)
    }
  })
})
