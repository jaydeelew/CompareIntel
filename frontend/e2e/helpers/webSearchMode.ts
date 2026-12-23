import { expect, type Page } from '@playwright/test'

export type WebSearchModeOption = 'auto' | 'always_on' | 'off'

/**
 * Opens the composer globe picker and selects a web search mode.
 */
export async function chooseWebSearchMode(
  page: Page,
  mode: WebSearchModeOption,
  _projectName?: string
): Promise<void> {
  const globe = page.getByTestId('web-search-button').first()
  await globe.scrollIntoViewIfNeeded().catch(() => {})
  await expect(globe).toBeVisible()
  if ((await globe.getAttribute('data-mode')) === mode) return

  await globe.click()
  const option = page.getByTestId(`web-search-mode-${mode}`)
  await expect(option).toBeVisible()
  await option.click()
  await expect(globe).toHaveAttribute('data-mode', mode)
  await expect(page.getByTestId('web-search-mode-picker')).toHaveCount(0)
}
