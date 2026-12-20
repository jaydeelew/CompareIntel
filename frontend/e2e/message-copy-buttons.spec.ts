/**
 * Per-message copy buttons in comparison results.
 * Desktop clicks copy immediately. Touch waits for Proceed.
 */
import { expect, test, type Page } from '@playwright/test'

import { buildMockComparisonStream } from './helpers/mockModels'
import { dismissMobileBlockers, isMobileE2eProject } from './helpers/modelCheckbox'

const PROMPT = 'RAW PROMPT MARKER **keep this**'
const REPLY = 'Assistant reply marker.'
const YOU_NAME = 'Copy raw prompt text'
const YOU_BODY = 'Copies the raw prompt text.'
const RESPONSE_NAME = 'Copy formatted message'
const RESPONSE_TITLE = 'Screenshot formatted message'
const RESPONSE_BODY = 'Copies a screenshot of this formatted message.'
const DONT_SHOW = 'Do not show again'

const models = [
  {
    id: 'openai/gpt-4o-mini',
    name: 'GPT-4o Mini',
    provider: 'OpenAI',
    tier_access: 'unregistered' as const,
    supports_temperature: true,
    supports_web_search: false,
    supports_vision: false,
    supports_image_generation: false,
    is_thinking_model: false,
    available: true,
  },
]

async function installClipboardCapture(page: Page) {
  await page.addInitScript(() => {
    const target = window as unknown as {
      __plainCopies: string[]
      __execCopies: string[]
    }
    target.__plainCopies = []
    target.__execCopies = []
    document.addEventListener('copy', event => {
      const text = event.clipboardData?.getData('text/plain')
      if (text) target.__execCopies.push(text)
    })
    const clip = navigator.clipboard
    if (!clip) return
    const writeText = clip.writeText?.bind(clip)
    if (typeof writeText === 'function') {
      clip.writeText = async (text: string) => {
        target.__plainCopies.push(text)
        return writeText(text)
      }
    }
  })
}

async function copiedPromptText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const target = window as unknown as { __plainCopies?: string[]; __execCopies?: string[] }
    const viaWrite = target.__plainCopies ?? []
    return viaWrite.length > 0 ? viaWrite : (target.__execCopies ?? [])
  })
}

async function installRoutes(page: Page) {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (!url.pathname.startsWith('/api/')) {
      await route.continue()
      return
    }
    if (url.pathname.startsWith('/api/models') && route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          models,
          models_by_provider: { OpenAI: models },
          user_tier: 'unregistered',
          is_trial_active: false,
        }),
      })
      return
    }
    if (url.pathname === '/api/compare-stream') {
      let ids = models.map(model => model.id)
      try {
        const body = route.request().postDataJSON() as { models?: string[] } | null
        if (body?.models?.length) ids = body.models
      } catch {
        ids = models.map(model => model.id)
      }
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        headers: { 'Cache-Control': 'no-cache' },
        body: buildMockComparisonStream(ids, REPLY),
      })
      return
    }
    if (url.pathname === '/api/auth/me') {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'Not authenticated' }),
      })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ anonymous_mock_mode_enabled: false, is_development: false }),
    })
  })
}

async function openComparison(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('compareintel_tutorial_completed', 'true')
    localStorage.setItem('compareintel_welcome_dont_show_again', 'true')
    localStorage.setItem('compareintel_welcome_dismissed', 'true')
  })
  await installClipboardCapture(page)
  await installRoutes(page)
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await dismissMobileBlockers(page)

  const header = page.locator('.provider-dropdown[data-provider-name="OpenAI"] .provider-header')
  const checkbox = page.getByTestId('model-checkbox-openai/gpt-4o-mini')
  await expect(async () => {
    if ((await header.getAttribute('aria-expanded')) !== 'true') {
      await header.evaluate((el: HTMLElement) => {
        el.scrollIntoView({ block: 'center', inline: 'nearest' })
      })
      await header.click({ timeout: 5000 })
    }
    await expect(header).toHaveAttribute('aria-expanded', 'true', { timeout: 2000 })
  }).toPass({ timeout: 20000 })
  await expect(async () => {
    if (!(await checkbox.isChecked())) await checkbox.click({ timeout: 5000 })
    await expect(checkbox).toBeChecked({ timeout: 2000 })
  }).toPass({ timeout: 20000 })

  await page.getByTestId('comparison-input-textarea').fill(PROMPT)
  await dismissMobileBlockers(page)
  await page.getByTestId('comparison-submit-button').click()
  await expect(page.getByRole('button', { name: YOU_NAME })).toBeVisible({ timeout: 30000 })
  await expect(page.getByRole('button', { name: RESPONSE_NAME, exact: true })).toBeVisible()
}

test.describe('Per-message copy buttons', () => {
  test('copies the raw prompt from You and keeps the response screenshot behind Proceed on touch', async ({
    page,
  }, testInfo) => {
    test.setTimeout(90000)
    const mobile = isMobileE2eProject(testInfo.project.name)
    await openComparison(page)

    const you = page.getByRole('button', { name: YOU_NAME })
    const response = page.getByRole('button', { name: RESPONSE_NAME, exact: true })

    if (!mobile) {
      // Hover tooltips are easy to miss on a busy CI runner. Re-hover until one appears.
      await expect(async () => {
        await response.hover()
        await expect(page.getByRole('tooltip', { name: RESPONSE_BODY })).toBeVisible({
          timeout: 2000,
        })
      }).toPass({ timeout: 20000 })
      await response.click()
      await expect(page.locator('[data-notification="true"]').last()).toContainText(/screenshot/i, {
        timeout: 20000,
      })
      expect(await copiedPromptText(page)).not.toContain(REPLY)

      await expect(async () => {
        await you.hover()
        await expect(page.getByRole('tooltip', { name: YOU_BODY })).toBeVisible({ timeout: 2000 })
      }).toPass({ timeout: 20000 })
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await you.click()
      await expect(page.locator('[data-notification="true"]').last()).toContainText(
        'Prompt copied to clipboard!'
      )
      expect(await copiedPromptText(page)).toEqual([PROMPT])
      return
    }

    await you.click()
    let dialog = page.getByRole('dialog', { name: YOU_NAME })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText(YOU_BODY)
    await expect(dialog.getByRole('button', { name: 'Proceed' })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Got it' })).toHaveCount(0)
    await expect(dialog.getByRole('checkbox', { name: DONT_SHOW })).toBeVisible()
    await expect(dialog.getByText(RESPONSE_TITLE)).toHaveCount(0)
    expect(await copiedPromptText(page)).toEqual([])

    await dialog.getByRole('button', { name: 'Close' }).click()
    await expect(dialog).toBeHidden()
    expect(await copiedPromptText(page)).toEqual([])

    await you.click()
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    expect(await copiedPromptText(page)).toEqual([])

    await you.click()
    await expect(dialog).toBeVisible()
    await dialog.click({ position: { x: 12, y: 12 } })
    await expect(dialog).toBeHidden()
    expect(await copiedPromptText(page)).toEqual([])

    await you.click()
    await expect(dialog).toBeVisible()
    await page.goBack()
    await expect(dialog).toBeHidden()
    await expect(you).toBeVisible()
    expect(await copiedPromptText(page)).toEqual([])

    await response.click()
    dialog = page.getByRole('dialog', { name: RESPONSE_TITLE })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText(RESPONSE_BODY)
    await expect(dialog.getByRole('button', { name: 'Proceed' })).toBeVisible()
    await expect(dialog.getByRole('checkbox', { name: DONT_SHOW })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Got it' })).toHaveCount(0)
    await dialog.getByRole('checkbox', { name: DONT_SHOW }).check()
    await dialog.getByRole('button', { name: 'Close' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.locator('[data-notification="true"]')).toHaveCount(0)
    expect(await copiedPromptText(page)).toEqual([])

    await response.click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('[data-notification="true"]').last()).toContainText(/screenshot/i, {
      timeout: 20000,
    })
    expect(await copiedPromptText(page)).not.toContain(REPLY)

    await you.click()
    dialog = page.getByRole('dialog', { name: YOU_NAME })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('checkbox', { name: DONT_SHOW }).check()
    await dialog.getByRole('button', { name: 'Proceed' }).click()
    await expect(page.locator('[data-notification="true"]').last()).toContainText(
      'Prompt copied to clipboard!'
    )
    expect(await copiedPromptText(page)).toEqual([PROMPT])

    await you.click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect.poll(async () => (await copiedPromptText(page)).length).toBe(2)
    expect(await copiedPromptText(page)).toEqual([PROMPT, PROMPT])
  })
})
