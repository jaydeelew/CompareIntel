import { expect, test, type Page } from '@playwright/test'

import { dismissMobileBlockers, isMobileE2eProject } from './helpers/modelCheckbox'

const DONT_SHOW = 'Do not show again'
const ADD_FILE_COPY = 'Tap to choose text or image files to add'

function fileButton(page: Page) {
  return page
    .locator('.composer:not(.composer-placeholder):not(.composer-hero-mirror) .file-upload-button')
    .first()
}

function fileInput(page: Page) {
  return page
    .locator('.composer:not(.composer-placeholder):not(.composer-hero-mirror) input[type="file"]')
    .first()
}

async function expectNoFileChooser(page: Page, action: () => Promise<void>) {
  const chooser = page
    .waitForEvent('filechooser', { timeout: 1200 })
    .then(() => 'opened' as const)
    .catch(() => 'none' as const)
  await action()
  expect(await chooser).toBe('none')
}

test.describe('Mobile add file tooltip', () => {
  test('opens the picker only from Proceed or a saved dismissal', async ({ page }, testInfo) => {
    const mobile = isMobileE2eProject(testInfo.project.name)
    test.setTimeout(90000)

    await page.addInitScript(() => {
      localStorage.setItem('compareintel_tutorial_completed', 'true')
      localStorage.setItem('compareintel_welcome_dont_show_again', 'true')
    })
    await page.goto('/', { waitUntil: 'domcontentloaded' })

    const button = fileButton(page)
    await expect(button).toBeVisible({ timeout: 20000 })
    await dismissMobileBlockers(page)
    await button.scrollIntoViewIfNeeded()

    const accept = (await fileInput(page).getAttribute('accept')) ?? ''
    expect(accept).toContain('text/*')
    expect(accept).toContain('.txt')
    expect(accept).toContain('image/png')
    expect(accept).toContain('image/jpeg')
    expect(accept).toContain('image/webp')
    expect(accept).toContain('image/gif')

    if (!mobile) {
      const chooserPromise = page.waitForEvent('filechooser')
      await button.click()
      await chooserPromise
      await expect(page.getByRole('dialog', { name: 'Add File' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Proceed' })).toHaveCount(0)
      return
    }

    if (process.env.CAPTURE_ADD_FILE_TOOLTIP === '1') {
      await page.setViewportSize({ width: 412, height: 915 })
    }

    await expectNoFileChooser(page, () => button.click())
    const dialog = page.getByRole('dialog', { name: 'Add File' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText(ADD_FILE_COPY)).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Proceed' })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Got it' })).toHaveCount(0)
    await expect(dialog.getByRole('checkbox', { name: DONT_SHOW })).toBeVisible()

    if (process.env.CAPTURE_ADD_FILE_TOOLTIP === '1' && testInfo.project.name.includes('Pixel')) {
      await page.waitForTimeout(300)
      await page.screenshot({ path: '/opt/cursor/artifacts/add-file-proceed-sheet.png' })
    }

    await expectNoFileChooser(page, () => dialog.getByRole('button', { name: 'Close' }).click())
    await expect(dialog).toBeHidden()

    await expectNoFileChooser(page, () => button.click())
    await expect(dialog).toBeVisible()
    await expectNoFileChooser(page, () => dialog.click({ position: { x: 12, y: 12 } }))
    await expect(dialog).toBeHidden()

    await expectNoFileChooser(page, () => button.click())
    await expect(dialog).toBeVisible()
    await expectNoFileChooser(page, () => page.keyboard.press('Escape'))
    await expect(dialog).toBeHidden()

    await expectNoFileChooser(page, () => button.click())
    await expect(dialog).toBeVisible()
    await expectNoFileChooser(page, () => page.goBack())
    await expect(dialog).toBeHidden()

    const proceedChooser = page.waitForEvent('filechooser')
    await button.click()
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Proceed' }).click()
    await proceedChooser
    await expect(dialog).toBeHidden()

    if (process.env.CAPTURE_ADD_FILE_TOOLTIP === '1' && testInfo.project.name.includes('Pixel')) {
      await page.evaluate(() => {
        const note = document.createElement('div')
        note.id = 'add-file-click-proof'
        note.textContent = 'File chooser opened from Proceed'
        note.style.position = 'fixed'
        note.style.left = '12px'
        note.style.right = '12px'
        note.style.bottom = '24px'
        note.style.zIndex = '100000'
        note.style.background = '#102018'
        note.style.color = '#e8fff2'
        note.style.border = '2px solid #3ddc84'
        note.style.borderRadius = '12px'
        note.style.padding = '14px 16px'
        note.style.font = '600 16px/1.3 system-ui, sans-serif'
        document.body.appendChild(note)
      })
      await page.screenshot({ path: '/opt/cursor/artifacts/add-file-after-proceed.png' })
      await page.evaluate(() => document.getElementById('add-file-click-proof')?.remove())
    }

    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(button).toBeVisible({ timeout: 20000 })
    await dismissMobileBlockers(page)
    await button.scrollIntoViewIfNeeded()
    await expectNoFileChooser(page, () => button.click())
    await expect(dialog).toBeVisible()
    await dialog.getByRole('checkbox', { name: DONT_SHOW }).check()
    await expectNoFileChooser(page, () => dialog.getByRole('button', { name: 'Close' }).click())
    await expect(dialog).toBeHidden()

    const directChooser = page.waitForEvent('filechooser')
    await button.click()
    await directChooser
    await expect(page.getByRole('dialog', { name: 'Add File' })).toHaveCount(0)
    await expect(page.getByRole('checkbox', { name: DONT_SHOW })).toHaveCount(0)
  })
})
