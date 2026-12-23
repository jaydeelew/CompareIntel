import { expect, type Page } from '@playwright/test'

import { isMobileE2eProject } from './modelCheckbox'

export type WebSearchModeOption = 'auto' | 'always_on' | 'off'

/**
 * Selects a composer web search mode. Desktop applies the click immediately.
 * Touch / mobile projects open the Proceed sheet first, unless Do not show again
 * was already saved.
 */
export async function chooseWebSearchMode(
  page: Page,
  mode: WebSearchModeOption,
  projectName: string
): Promise<void> {
  const option = page.getByTestId(`web-search-mode-${mode}`).first()
  await option.scrollIntoViewIfNeeded().catch(() => {})
  await option.click()

  if (isMobileE2eProject(projectName)) {
    const proceed = page.getByRole('button', { name: 'Proceed' })
    if (await proceed.isVisible({ timeout: 1500 }).catch(() => false)) {
      await proceed.click()
    }
  }

  await expect(option).toHaveAttribute('aria-checked', 'true')
}
