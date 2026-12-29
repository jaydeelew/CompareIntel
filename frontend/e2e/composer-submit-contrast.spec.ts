import type { Page } from '@playwright/test'

import { test, expect } from './fixtures'
import {
  dismissMobileBlockers,
  isMobileE2eProject,
  selectSelectableTextModels,
} from './helpers/modelCheckbox'
import { dismissWelcomeModal } from './helpers/visualSnapshot'

type ToolbarPaint = {
  opacity: string
  color: string
  borderColor: string
  cursor: string
}

async function setTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await page.evaluate(targetTheme => {
    document.documentElement.setAttribute('data-theme', targetTheme)
    localStorage.setItem('theme', targetTheme)
  }, theme)
  await expect
    .poll(async () => page.evaluate(() => document.documentElement.getAttribute('data-theme')))
    .toBe(theme)
}

async function clearComposerSelection(page: Page): Promise<void> {
  const input = page.getByTestId('comparison-input-textarea').filter({ visible: true }).first()
  await expect(input).toBeVisible({ timeout: 15000 })
  await input.fill('')

  const checked = page.locator(
    'input.model-checkbox:checked, [data-testid^="model-checkbox-"]:checked'
  )
  const count = await checked.count()
  for (let i = 0; i < count; i += 1) {
    const box = checked.nth(0)
    if (await box.isChecked().catch(() => false)) {
      await box.click({ force: true }).catch(async () => {
        await box.uncheck({ force: true })
      })
    }
  }
}

async function readPaint(page: Page, selector: string): Promise<ToolbarPaint> {
  return page
    .locator(selector)
    .filter({ visible: true })
    .first()
    .evaluate(el => {
      const style = getComputedStyle(el)
      return {
        opacity: style.opacity,
        color: style.color,
        borderColor: style.borderTopColor,
        cursor: style.cursor,
      }
    })
}

async function expectDisabledSubmitMatchesIdleIcons(page: Page): Promise<void> {
  const submit = page.getByTestId('comparison-submit-button').filter({ visible: true }).first()
  await expect(submit).toBeVisible()
  await expect(submit).toHaveAttribute('aria-disabled', 'true')

  await expect
    .poll(async () => {
      const submitPaint = await readPaint(page, '[data-testid="comparison-submit-button"]')
      const uploadPaint = await readPaint(page, '.file-upload-button')
      return {
        submitOpacity: submitPaint.opacity,
        uploadOpacity: uploadPaint.opacity,
        colorMatch: submitPaint.color === uploadPaint.color,
        borderMatch: submitPaint.borderColor === uploadPaint.borderColor,
        cursor: submitPaint.cursor,
      }
    })
    .toEqual({
      submitOpacity: '1',
      uploadOpacity: '1',
      colorMatch: true,
      borderMatch: true,
      cursor: 'default',
    })

  const voice = page.locator('.voice-button').filter({ visible: true })
  if ((await voice.count()) > 0) {
    const submitPaint = await readPaint(page, '[data-testid="comparison-submit-button"]')
    const voicePaint = await readPaint(page, '.voice-button')
    expect(voicePaint.opacity).toBe('1')
    expect(submitPaint.color).toBe(voicePaint.color)
    expect(submitPaint.borderColor).toBe(voicePaint.borderColor)
  }
}

test.describe('Composer submit caret contrast', () => {
  test('disabled submit matches idle toolbar icons in dark and light mode', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'chromium' &&
        testInfo.project.name !== 'Mobile Chrome - Pixel 5' &&
        testInfo.project.name !== 'Mobile Safari - iPhone 12',
      'Contrast check covers desktop Chromium and the two phone projects'
    )

    if (testInfo.project.name === 'Mobile Chrome - Pixel 5') {
      await page.setViewportSize({ width: 360, height: 800 })
    } else if (!isMobileE2eProject(testInfo.project.name)) {
      await page.setViewportSize({ width: 1440, height: 900 })
    }

    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await dismissWelcomeModal(page)
    await dismissMobileBlockers(page)
    await clearComposerSelection(page)

    for (const theme of ['dark', 'light'] as const) {
      await setTheme(page, theme)
      await expectDisabledSubmitMatchesIdleIcons(page)
    }
  })

  test('signed-in disabled submit matches idle toolbar icons', async ({
    authenticatedPage,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'chromium' && testInfo.project.name !== 'Mobile Chrome - Pixel 5',
      'Signed-in contrast check covers desktop Chromium and Pixel 5'
    )

    const page = authenticatedPage
    if (testInfo.project.name === 'Mobile Chrome - Pixel 5') {
      await page.setViewportSize({ width: 360, height: 800 })
    } else {
      await page.setViewportSize({ width: 1440, height: 900 })
    }

    await dismissMobileBlockers(page)
    await clearComposerSelection(page)
    await setTheme(page, 'dark')
    await expectDisabledSubmitMatchesIdleIcons(page)
  })

  test('signed-in empty prompt with two models keeps idle submit chrome', async ({
    authenticatedPage,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'chromium' && testInfo.project.name !== 'Mobile Chrome - Pixel 5',
      'Signed-in two-model contrast covers desktop Chromium and Pixel 5'
    )

    test.setTimeout(60_000)
    const page = authenticatedPage
    if (testInfo.project.name === 'Mobile Chrome - Pixel 5') {
      await page.setViewportSize({ width: 360, height: 800 })
    } else {
      await page.setViewportSize({ width: 1440, height: 900 })
    }

    await dismissMobileBlockers(page)
    await clearComposerSelection(page)
    await selectSelectableTextModels(page, 2, testInfo.project.name)
    await expect(page.locator('.credits-remaining-wrapper')).toContainText('2 models selected', {
      timeout: 15000,
    })
    const input = page.getByTestId('comparison-input-textarea').filter({ visible: true }).first()
    await input.fill('')
    await setTheme(page, 'dark')
    await expectDisabledSubmitMatchesIdleIcons(page)
    await expect(
      page.getByTestId('comparison-submit-button').filter({ visible: true }).first()
    ).not.toHaveClass(/submit-progress-outline/)
  })

  test('anonymous starter selection keeps the same idle submit chrome', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'chromium' && testInfo.project.name !== 'Mobile Chrome - Pixel 5',
      'Anonymous starter-selection contrast covers desktop Chromium and Pixel 5'
    )

    if (testInfo.project.name === 'Mobile Chrome - Pixel 5') {
      await page.setViewportSize({ width: 360, height: 800 })
    } else {
      await page.setViewportSize({ width: 1440, height: 900 })
    }

    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await dismissWelcomeModal(page)
    await dismissMobileBlockers(page)
    await expect(page.locator('.credits-remaining-wrapper')).toContainText('2 models selected', {
      timeout: 15000,
    })
    const input = page.getByTestId('comparison-input-textarea').filter({ visible: true }).first()
    await input.fill('')
    await setTheme(page, 'dark')
    await expectDisabledSubmitMatchesIdleIcons(page)
    await expect(
      page.getByTestId('comparison-submit-button').filter({ visible: true }).first()
    ).not.toHaveClass(/submit-progress-outline/)
  })
})
