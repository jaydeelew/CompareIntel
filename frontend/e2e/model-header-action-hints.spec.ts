import { expect, test, type Locator, type Page } from '@playwright/test'

import {
  HIDE_PREMIUM_HINT_TITLE,
  HIDE_PREMIUM_WHEN_HIDDEN_MESSAGE,
  HIDE_PREMIUM_WHEN_SHOWN_MESSAGE,
} from '../src/components/comparison/modelActionHints'
import { DESKTOP_ACTION_HINT_HOVER_DELAY_MS } from '../src/hooks/useDelayedHover'

import { mockComparisonStream, mockModelsApi } from './helpers/mockModels'
import { dismissMobileBlockers, isMobileE2eProject } from './helpers/modelCheckbox'

/** Shorter than the desktop hover delay, so a pass-over must not open the bubble. */
const BRIEF_HOVER_MS = 200

/**
 * The sticky navbar folds itself about 5s after load. That height animation
 * pulls buttons out from under a stationary pointer and cancels the hover
 * delay. Desktop checks wait until the bar is fully folded.
 */
async function settleNavbar(page: Page) {
  await page.waitForFunction(
    () => {
      const shell = document.querySelector('.app-header-shell')
      if (!shell) return true
      return (
        shell.classList.contains('app-header-shell--folded') &&
        shell.getBoundingClientRect().height < 1
      )
    },
    undefined,
    { timeout: 8000 }
  )
}

/** Scroll first, then move the pointer, so a layout shift cannot cancel the hover. */
async function restPointer(page: Page, target: Locator) {
  // Park the pointer before scrolling. Otherwise the target can slide under a
  // stationary cursor, start the 700ms hover delay early, and make the 200ms
  // pass-over assertion flake on slower WebKit runs.
  await page.mouse.move(0, 0)
  await target.evaluate((element: HTMLElement) => {
    element.scrollIntoView({ block: 'center', inline: 'nearest' })
  })
  await page.waitForTimeout(300)
  const box = await target.boundingBox()
  if (!box) throw new Error('tooltip target has no box')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
}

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
      await settleNavbar(page)
      await expect(collapse).toBeEnabled()
      const available = page.getByRole('button', { name: 'Show only available models' })
      const availableTip = available.locator('xpath=ancestor::span[contains(@class,"tooltip")][1]')
      const availableBubble = availableTip.locator('.tooltip-content')
      await available.hover()
      await page.waitForTimeout(BRIEF_HOVER_MS)
      await expect(availableBubble).toBeHidden()
      await expect(availableBubble).toBeVisible({ timeout: 2000 })
      await expect(availableBubble).toHaveText('Show only available models')
      await expect(availableTip.getByRole('checkbox', { name: DONT_SHOW })).toHaveCount(0)
      await page.mouse.move(0, 0)

      const bubble = page.getByTestId('collapse-all-hint-tooltip-bubble')
      const collapseBox = await collapse.boundingBox()
      if (!collapseBox) throw new Error('collapse button has no box')
      await page.mouse.move(
        collapseBox.x + collapseBox.width / 2,
        collapseBox.y + collapseBox.height / 2
      )
      await page.waitForTimeout(BRIEF_HOVER_MS)
      await expect(bubble).toBeHidden()
      await page.mouse.move(0, 0)
      await page.waitForTimeout(DESKTOP_ACTION_HINT_HOVER_DELAY_MS + 200)
      await expect(bubble).toBeHidden()

      await collapse.hover()
      await page.waitForTimeout(BRIEF_HOVER_MS)
      await expect(bubble).toBeHidden()
      await expect(bubble).toBeVisible({ timeout: 2000 })
      await expect(bubble.getByRole('tooltip')).toHaveText(
        'Collapses every expanded provider group in the model list.'
      )
      await expect(bubble.getByRole('checkbox', { name: DONT_SHOW })).toHaveCount(0)
      await expect(collapse).toHaveAttribute('aria-describedby', 'collapse-all-hint-tooltip')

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
      const bubble = page.getByTestId('clear-all-hint-tooltip-bubble')
      await clear.hover()
      await page.waitForTimeout(BRIEF_HOVER_MS)
      await expect(bubble).toBeHidden()
      await clear.click()
      await expect(page.locator('.models-count-indicator')).toHaveText(/^\s*0 of/)
      await expect(bubble).toBeHidden()

      await dismissMobileBlockers(page)
      await expandFirstProvider(page)
      const checkboxAgain = page.locator('[data-testid^="model-checkbox-"]').first()
      if (!(await checkboxAgain.isChecked().catch(() => false))) {
        await checkboxAgain.click()
      }
      await expect(clear).toBeEnabled()
      await clear.hover()
      await expect(bubble).toBeVisible({ timeout: 2000 })
      await expect(bubble.getByRole('tooltip')).toHaveText('Deselects every selected model.')
      await expect(bubble.getByRole('checkbox', { name: DONT_SHOW })).toHaveCount(0)
      await expect(clear).toHaveAttribute('aria-describedby', 'clear-all-hint-tooltip')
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

    if (!mobile) {
      await page.evaluate(() => {
        localStorage.setItem('composer-tooltip-modal-suppressed-collapse-all-hint', 'true')
      })
    }
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('button', { name: COLLAPSE_NAME })).toBeVisible({ timeout: 20000 })
    await dismissMobileBlockers(page)
    const headerAfterReload = await expandFirstProvider(page)
    if (!mobile) {
      await settleNavbar(page)
      const bubble = page.getByTestId('collapse-all-hint-tooltip-bubble')
      await page.getByRole('button', { name: COLLAPSE_NAME }).hover()
      await expect(bubble).toBeVisible({ timeout: 2000 })
      await expect(bubble.getByRole('checkbox', { name: DONT_SHOW })).toHaveCount(0)
    } else {
      await page.getByRole('button', { name: COLLAPSE_NAME }).click()
      await expect(headerAfterReload).toHaveAttribute('aria-expanded', 'false')
      await expect(page.getByRole('checkbox', { name: DONT_SHOW })).toHaveCount(0)
      await expect(page.getByRole('dialog')).toHaveCount(0)
    }
  })

  test('touch waits for Proceed before hiding or showing premium models', async ({
    page,
  }, testInfo) => {
    test.skip(!isMobileE2eProject(testInfo.project.name), 'desktop toggles premium models directly')
    test.setTimeout(90000)
    await prepare(page)
    await expandFirstProvider(page)

    const premiumModel = page.locator('.model-name-text', { hasText: /^GPT-5$/ })
    // Starter selection repeats a free model in the selected rail and the list.
    const freeModel = page.locator('.model-name-text', { hasText: 'GPT-4o Mini' }).first()
    await expect(premiumModel).toBeVisible()
    await expect(freeModel).toBeVisible()

    const hideButton = page.getByRole('button', { name: 'Show only available models' })
    await hideButton.click()
    const dialog = page.getByRole('dialog', { name: HIDE_PREMIUM_HINT_TITLE })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText(HIDE_PREMIUM_WHEN_SHOWN_MESSAGE)
    await expect(dialog.getByRole('button', { name: 'Proceed' })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Got it' })).toHaveCount(0)
    await expect(dialog.getByRole('checkbox', { name: DONT_SHOW })).toBeVisible()
    await expect(premiumModel).toBeVisible()

    await page.goBack()
    await expect(dialog).toBeHidden()
    await expect(premiumModel).toBeVisible()

    await hideButton.click()
    await expect(dialog).toBeVisible()
    await dialog.click({ position: { x: 12, y: 12 } })
    await expect(dialog).toBeHidden()
    await expect(premiumModel).toBeVisible()

    await hideButton.click()
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(premiumModel).toBeVisible()

    await hideButton.click()
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Close' }).click()
    await expect(dialog).toBeHidden()
    await expect(premiumModel).toBeVisible()

    await hideButton.click()
    await dialog.getByTestId('action-tooltip-modal-confirm').click()
    await expect(dialog).toBeHidden()
    await expect(premiumModel).toHaveCount(0)
    await expect(freeModel).toBeVisible()

    const showButton = page.getByRole('button', { name: 'Show all models' })
    await showButton.click()
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText(HIDE_PREMIUM_WHEN_HIDDEN_MESSAGE)
    await expect(premiumModel).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Close' }).click()
    await expect(dialog).toBeHidden()
    await expect(premiumModel).toHaveCount(0)

    await showButton.click()
    await dialog.getByRole('button', { name: 'Proceed' }).click()
    await expect(dialog).toBeHidden()
    await expect(premiumModel).toBeVisible()

    await page.getByRole('button', { name: 'Show only available models' }).click()
    await expect(dialog).toBeVisible()
    await dialog.getByRole('checkbox', { name: DONT_SHOW }).check()
    await dialog.getByRole('button', { name: 'Close' }).click()
    await expect(dialog).toBeHidden()
    await expect(premiumModel).toBeVisible()

    await page.getByRole('button', { name: 'Show only available models' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(premiumModel).toHaveCount(0)
  })
})

test.describe('Response card header action hints', () => {
  test('desktop hints wait without Do not show again; touch keeps the Proceed sheet', async ({
    page,
  }, testInfo) => {
    test.setTimeout(90000)
    const mobile = isMobileE2eProject(testInfo.project.name)
    await page.addInitScript(() => {
      localStorage.setItem('compareintel_tutorial_completed', 'true')
      localStorage.setItem('compareintel_welcome_dont_show_again', 'true')
      localStorage.setItem('compareintel_welcome_dismissed', 'true')
      localStorage.setItem('composer-tooltip-modal-suppressed-hide-other-results-hint', 'true')
      localStorage.setItem('composer-tooltip-modal-suppressed-copy-formatted-chat-hint', 'true')
    })
    await mockModelsApi(page)
    await mockComparisonStream(page)
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('button', { name: COLLAPSE_NAME })).toBeVisible({ timeout: 20000 })
    await dismissMobileBlockers(page)
    await expandFirstProvider(page)
    const checkbox = page.locator('[data-testid^="model-checkbox-"]').first()
    if (!(await checkbox.isChecked().catch(() => false))) {
      await checkbox.click()
    }
    await expect(checkbox).toBeChecked()
    await page.getByTestId('comparison-input-textarea').fill('Hello from the hint test')
    await dismissMobileBlockers(page)
    const done = page.getByRole('button', { name: 'Done selecting models' })
    if (await done.isVisible().catch(() => false)) {
      await done.click()
    }
    await page.getByTestId('comparison-submit-button').click()

    const card = page.locator('.result-card').first()
    const hide = card.getByRole('button', { name: /hide all other results except/i })
    await expect(hide).toBeVisible({ timeout: 30000 })

    if (!mobile) {
      await settleNavbar(page)
      for (const id of [
        'copy-formatted-chat-hint-dont-show-again',
        'copy-raw-chat-hint-dont-show-again',
        'hide-other-results-hint-dont-show-again',
        'hide-result-hint-dont-show-again',
        'breakout-chat-hint-dont-show-again',
      ]) {
        await expect(page.getByTestId(id)).toHaveCount(0)
      }

      const bubble = card.getByTestId('hide-other-results-hint-tooltip-bubble')
      await expect(card.locator('.status')).toHaveText('Success')
      await restPointer(page, hide)
      await page.waitForTimeout(BRIEF_HOVER_MS)
      await expect(bubble).toBeHidden()
      await page.mouse.move(0, 0)
      await page.waitForTimeout(DESKTOP_ACTION_HINT_HOVER_DELAY_MS + 200)
      await expect(bubble).toBeHidden()

      await restPointer(page, hide)
      await page.waitForTimeout(BRIEF_HOVER_MS)
      await expect(bubble).toBeHidden()
      await expect(bubble).toBeVisible({ timeout: 2000 })
      await expect(bubble.getByRole('tooltip')).toHaveText(
        'Hides every other result so this model fills the view.'
      )
      await expect(bubble.getByRole('checkbox', { name: DONT_SHOW })).toHaveCount(0)

      await page.mouse.move(0, 0)
      const breakout = card.getByTestId('breakout-button')
      await restPointer(page, breakout)
      await page.waitForTimeout(BRIEF_HOVER_MS)
      const breakoutTip = page.getByRole('tooltip', { name: 'Continue with this model only' })
      await expect(breakoutTip).toBeHidden()
      await expect(breakoutTip).toBeVisible({ timeout: 2000 })
      return
    }

    await page.evaluate(() => {
      localStorage.removeItem('composer-tooltip-modal-suppressed-hide-other-results-hint')
    })
    await hide.click()
    const dialog = page.getByRole('dialog', { name: 'Hide all other results' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('checkbox', { name: DONT_SHOW })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Proceed' })).toBeVisible()
    await dialog.getByRole('checkbox', { name: DONT_SHOW }).check()
    await dialog.getByRole('button', { name: 'Close' }).click()
    await expect(dialog).toBeHidden()

    await hide.click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('checkbox', { name: DONT_SHOW })).toHaveCount(0)
  })
})
