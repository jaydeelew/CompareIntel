import { expect, test, type Page } from '@playwright/test'

import { MOCK_MODELS_RESPONSE } from './helpers/mockModels'
import { dismissMobileBlockers, isMobileE2eProject } from './helpers/modelCheckbox'

const ENABLE_MESSAGE = 'Enables web search for this comparison.'
const DONT_SHOW = 'Do not show again'

async function mockCatalogWithWebSearch(page: Page) {
  const models = MOCK_MODELS_RESPONSE.models.map(model =>
    model.id === 'openai/gpt-4o-mini' ? { ...model, supports_web_search: true } : model
  )
  await page.route('**/api/models', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ...MOCK_MODELS_RESPONSE,
        models,
        models_by_provider: { OpenAI: models },
      }),
    })
  })
}

test.describe('Mobile web search tooltip', () => {
  test('gates web search on Proceed and does not select submit when the sheet is dismissed', async ({
    page,
  }, testInfo) => {
    const mobile = isMobileE2eProject(testInfo.project.name)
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
    await mockCatalogWithWebSearch(page)
    await page.goto('/', { waitUntil: 'domcontentloaded' })

    const webSearch = page.getByTestId('web-search-button')
    await expect(webSearch).toBeVisible({ timeout: 20000 })
    await dismissMobileBlockers(page)
    await expect(webSearch).toHaveAttribute('aria-disabled', 'false', { timeout: 15000 })

    const prompt = page.getByTestId('comparison-input-textarea')
    await prompt.fill('Latest developments in AI')
    const submit = page.getByTestId('comparison-submit-button')

    if (!mobile) {
      await webSearch.click()
      await expect(page.getByRole('dialog', { name: 'Web Search' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Proceed' })).toHaveCount(0)
      await expect(webSearch).toHaveClass(/active/)
      await webSearch.click()
      await expect(webSearch).not.toHaveClass(/active/)
      expect(submitted).toBe(0)
      return
    }

    await webSearch.click()
    const dialog = page.getByRole('dialog', { name: 'Web Search' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText(ENABLE_MESSAGE)).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Proceed' })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Got it' })).toHaveCount(0)
    await expect(dialog.getByRole('checkbox', { name: DONT_SHOW })).toBeVisible()
    await expect(webSearch).not.toHaveClass(/active/)

    if (process.env.CAPTURE_WEB_SEARCH_TOOLTIP === '1' && testInfo.project.name.includes('Pixel')) {
      await page.waitForTimeout(300)
      await page.screenshot({ path: '/opt/cursor/artifacts/mobile-web-search-tooltip.png' })
    }

    const close = dialog.getByRole('button', { name: 'Close' })
    const closeBox = await close.boundingBox()
    if (!closeBox) throw new Error('Close button has no box')
    await page.mouse.move(closeBox.x + closeBox.width / 2, closeBox.y + closeBox.height / 2)
    await page.mouse.down()
    await page.waitForTimeout(250)
    await expect(dialog).toBeVisible()
    await expect(webSearch).not.toHaveClass(/active/)
    await page.mouse.up()

    await expect(dialog).toBeHidden()
    await expect(webSearch).not.toHaveClass(/active/)
    await expect(submit).not.toBeFocused()
    expect(submitted).toBe(0)

    await webSearch.click()
    await expect(dialog).toBeVisible()
    await dialog.click({ position: { x: 12, y: 12 } })
    await expect(dialog).toBeHidden()
    await expect(webSearch).not.toHaveClass(/active/)
    expect(submitted).toBe(0)

    await webSearch.click()
    await expect(dialog).toBeVisible()
    await dialog.getByRole('checkbox', { name: DONT_SHOW }).check()
    await dialog.getByRole('button', { name: 'Proceed' }).click()
    await expect(dialog).toBeHidden()
    await expect(webSearch).toHaveClass(/active/)
    expect(submitted).toBe(0)

    await webSearch.click()
    await expect(webSearch).not.toHaveClass(/active/)
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(webSearch).toBeVisible({ timeout: 20000 })
    await dismissMobileBlockers(page)
    await expect(webSearch).toHaveAttribute('aria-disabled', 'false', { timeout: 15000 })
    await webSearch.click()
    await expect(webSearch).toHaveClass(/active/)
    await expect(page.getByRole('checkbox', { name: DONT_SHOW })).toHaveCount(0)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(submitted).toBe(0)
  })
})
