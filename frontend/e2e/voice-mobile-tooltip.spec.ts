import { expect, test, type Page } from '@playwright/test'

import { dismissMobileBlockers, isMobileE2eProject } from './helpers/modelCheckbox'

const DONT_SHOW = 'Do not show again'
const VOICE_COPY = 'Start voice input'

function voiceButton(page: Page) {
  return page
    .locator('.composer:not(.composer-placeholder):not(.composer-hero-mirror) .voice-button')
    .first()
}

async function installFakeSpeechRecognition(page: Page) {
  await page.addInitScript(() => {
    const state = window as Window & { __voiceStarts?: number }
    state.__voiceStarts = 0

    class FakeSpeechRecognition {
      continuous = false
      interimResults = false
      lang = 'en-US'
      onstart: ((event: Event) => void) | null = null
      onresult: ((event: Event) => void) | null = null
      onerror: ((event: Event) => void) | null = null
      onend: ((event: Event) => void) | null = null

      start() {
        state.__voiceStarts = (state.__voiceStarts ?? 0) + 1
        queueMicrotask(() => this.onstart?.(new Event('start')))
      }

      stop() {
        queueMicrotask(() => this.onend?.(new Event('end')))
      }

      abort() {
        queueMicrotask(() => this.onend?.(new Event('end')))
      }
    }

    Object.defineProperty(window, 'SpeechRecognition', {
      configurable: true,
      writable: true,
      value: FakeSpeechRecognition,
    })
    Object.defineProperty(window, 'webkitSpeechRecognition', {
      configurable: true,
      writable: true,
      value: FakeSpeechRecognition,
    })
  })
}

async function voiceStarts(page: Page) {
  return page.evaluate(() => (window as Window & { __voiceStarts?: number }).__voiceStarts ?? 0)
}

test.describe('Mobile voice input tooltip', () => {
  test('starts listening only from Proceed or a saved dismissal', async ({ page }, testInfo) => {
    const mobile = isMobileE2eProject(testInfo.project.name)
    test.setTimeout(90000)

    await installFakeSpeechRecognition(page)
    await page.addInitScript(() => {
      localStorage.setItem('compareintel_tutorial_completed', 'true')
      localStorage.setItem('compareintel_welcome_dont_show_again', 'true')
    })
    await page.goto('/', { waitUntil: 'domcontentloaded' })

    const button = voiceButton(page)
    await expect(button).toBeVisible({ timeout: 20000 })
    await dismissMobileBlockers(page)
    await button.scrollIntoViewIfNeeded()

    if (!mobile) {
      await button.click()
      await expect.poll(() => voiceStarts(page)).toBe(1)
      await expect(page.getByRole('dialog', { name: 'Voice Input' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Proceed' })).toHaveCount(0)
      return
    }

    if (process.env.CAPTURE_VOICE_TOOLTIP === '1') {
      await page.setViewportSize({ width: 412, height: 915 })
    }

    await button.click()
    const dialog = page.getByRole('dialog', { name: 'Voice Input' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText(VOICE_COPY)).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Proceed' })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Got it' })).toHaveCount(0)
    await expect(dialog.getByRole('checkbox', { name: DONT_SHOW })).toBeVisible()
    expect(await voiceStarts(page)).toBe(0)

    if (process.env.CAPTURE_VOICE_TOOLTIP === '1' && testInfo.project.name.includes('Pixel')) {
      await page.waitForTimeout(300)
      await page.screenshot({ path: '/opt/cursor/artifacts/voice-input-proceed-sheet.png' })
    }

    await dialog.getByRole('button', { name: 'Close' }).click()
    await expect(dialog).toBeHidden()
    expect(await voiceStarts(page)).toBe(0)

    await button.click()
    await expect(dialog).toBeVisible()
    await dialog.click({ position: { x: 12, y: 12 } })
    await expect(dialog).toBeHidden()
    expect(await voiceStarts(page)).toBe(0)

    await button.click()
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    expect(await voiceStarts(page)).toBe(0)

    await button.click()
    await expect(dialog).toBeVisible()
    await page.goBack()
    await expect(dialog).toBeHidden()
    expect(await voiceStarts(page)).toBe(0)

    await button.click()
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Proceed' }).click()
    await expect.poll(() => voiceStarts(page)).toBe(1)
    await expect(dialog).toBeHidden()

    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(button).toBeVisible({ timeout: 20000 })
    await dismissMobileBlockers(page)
    await button.scrollIntoViewIfNeeded()
    await button.click()
    await expect(dialog).toBeVisible()
    await dialog.getByRole('checkbox', { name: DONT_SHOW }).check()
    await dialog.getByRole('button', { name: 'Close' }).click()
    await expect(dialog).toBeHidden()
    expect(await voiceStarts(page)).toBe(0)

    await button.click()
    await expect.poll(() => voiceStarts(page)).toBe(1)
    await expect(page.getByRole('dialog', { name: 'Voice Input' })).toHaveCount(0)
    await expect(page.getByRole('checkbox', { name: DONT_SHOW })).toHaveCount(0)
  })
})
