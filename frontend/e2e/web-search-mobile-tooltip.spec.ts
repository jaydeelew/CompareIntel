import { expect, test, type Page } from '@playwright/test'

import { MOCK_MODELS_RESPONSE } from './helpers/mockModels'
import { dismissMobileBlockers, isMobileE2eProject } from './helpers/modelCheckbox'
import { chooseWebSearchMode } from './helpers/webSearchMode'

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
  const globe = page.getByTestId('web-search-button')
  await expect(globe).toBeVisible({ timeout: 20000 })
  await dismissMobileBlockers(page)
  await globe.scrollIntoViewIfNeeded()
}

test.describe('Composer web search globe picker', () => {
  test('defaults to Auto with an A badge and keeps the selected mode without submitting', async ({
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
    const globe = page.getByTestId('web-search-button')
    await expect(globe).toHaveAttribute('data-mode', 'auto')
    await expect(page.getByTestId('web-search-auto-badge')).toBeVisible()
    await expect(globe).toHaveClass(/(^|\s)active(\s|$)/)

    await chooseWebSearchMode(page, 'always_on', testInfo.project.name)
    await expect(globe).toHaveClass(/(^|\s)active(\s|$)/)
    await expect(page.getByTestId('web-search-auto-badge')).toHaveCount(0)

    await chooseWebSearchMode(page, 'off', testInfo.project.name)
    await expect(globe).not.toHaveClass(/(^|\s)active(\s|$)/)
    await expect(page.getByTestId('web-search-auto-badge')).toHaveCount(0)
    expect(submitted).toBe(0)
  })

  test('opens the 3-option picker and cancels without changing the mode', async ({
    page,
  }, testInfo) => {
    test.setTimeout(90000)
    await openComposer(page)
    const globe = page.getByTestId('web-search-button')
    await globe.click()

    const picker = page.getByTestId('web-search-mode-picker')
    await expect(picker).toBeVisible()
    await expect(picker.getByTestId('web-search-mode-auto')).toBeVisible()
    await expect(picker.getByTestId('web-search-mode-always_on')).toBeVisible()
    await expect(picker.getByTestId('web-search-mode-off')).toBeVisible()
    await expect(picker.getByText(/skips search for coding, writing, or math/i)).toBeVisible()

    if (isMobileE2eProject(testInfo.project.name)) {
      await picker.getByRole('button', { name: 'Close' }).click()
    } else {
      await page.keyboard.press('Escape')
    }
    await expect(picker).toHaveCount(0)
    await expect(globe).toHaveAttribute('data-mode', 'auto')
  })

  test('desktop hover does not open the picker, and keyboard can choose Always On', async ({
    page,
  }, testInfo) => {
    test.skip(isMobileE2eProject(testInfo.project.name), 'Desktop hover and keyboard only')
    test.setTimeout(90000)
    await openComposer(page)

    const globe = page.getByTestId('web-search-button')
    await globe.hover()
    await expect(page.getByTestId('web-search-mode-picker')).toHaveCount(0)

    const scrollBefore = await page.evaluate(() => window.scrollY)
    // A DOM click matches a real user opening the picker. Playwright's Firefox
    // click path can scroll a fully visible globe to the top of the viewport.
    await globe.evaluate(button => (button as HTMLButtonElement).click())
    const picker = page.getByTestId('web-search-mode-picker')
    await expect(picker).toBeVisible()
    await expect.poll(async () => page.evaluate(() => window.scrollY)).toBe(scrollBefore)
    const globeBox = await globe.boundingBox()
    const pickerBox = await picker.boundingBox()
    expect(globeBox).toBeTruthy()
    expect(pickerBox).toBeTruthy()
    expect(Math.abs((pickerBox?.y ?? 0) - (globeBox?.y ?? 0))).toBeLessThan(360)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(globe).toHaveAttribute('data-mode', 'always_on')
    await expect(picker).toHaveCount(0)
  })

  test('mobile backdrop tap cancels the sheet', async ({ page }, testInfo) => {
    test.skip(!isMobileE2eProject(testInfo.project.name), 'Mobile sheet only')
    test.setTimeout(90000)
    await openComposer(page)

    await page.getByTestId('web-search-button').click()
    const dialog = page.getByRole('dialog', { name: 'Web search' })
    await expect(dialog).toBeVisible()
    await page.locator('.web-search-mode-sheet-overlay').click({ position: { x: 12, y: 12 } })
    await expect(dialog).toBeHidden()
    await expect(page.getByTestId('web-search-button')).toHaveAttribute('data-mode', 'auto')
  })
})
