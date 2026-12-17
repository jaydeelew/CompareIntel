import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Page, type TestInfo } from '@playwright/test'
import sharp from 'sharp'

import {
  getProvidersForModelIds,
  resolveStarterSelectionModelIds,
} from '../src/utils/starterSelectionModels'

import { dismissMobileBlockers } from './helpers/modelCheckbox'
import { tutorialTooltip } from './helpers/tutorialFlow'

/**
 * Step 3 used to open the provider "Select all" sheet over the tour, and the
 * spotlight hole could stay dark after the step landed. Selecting a model on
 * steps 2 and 4 also advanced before the check was visible.
 */

const mockModel = (id: string, name: string, provider: string) => ({
  id,
  name,
  description: `${name} test model`,
  category: provider.toLowerCase(),
  provider,
  available: true,
  tier_access: 'unregistered' as const,
})

const MOCK_MODELS = {
  Anthropic: [mockModel('anthropic/claude-sonnet-5.5', 'Claude Sonnet 5.5', 'Anthropic')],
  OpenAI: [mockModel('openai/gpt-5.2', 'GPT-5.2', 'OpenAI')],
}

const TUTORIAL_MODEL_IDS = resolveStarterSelectionModelIds(MOCK_MODELS)
const TUTORIAL_PROVIDERS = getProvidersForModelIds(MOCK_MODELS, TUTORIAL_MODEL_IDS)

const PHONE_PROJECTS = new Set(['Mobile Chrome - Pixel 5', 'Mobile Safari - iPhone 12'])

function deviceSlug(projectName: string): string {
  return projectName.includes('iPhone') ? 'iphone12' : 'pixel5'
}

async function emulateStandalone(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window)
    window.matchMedia = (query: string) => {
      if (query.includes('display-mode')) {
        const matches = query.includes('standalone')
        const media = {
          matches,
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }
        return media as unknown as MediaQueryList
      }
      return original(query)
    }
  })
  try {
    const client = await page.context().newCDPSession(page)
    await client.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'display-mode', value: 'standalone' }],
    })
  } catch {
    // WebKit has no CDP session. The matchMedia override still drives the
    // installed-app viewport pin.
  }
}

async function startTutorial(page: Page): Promise<void> {
  await page.route('**/api/models', route =>
    route.fulfill({
      json: { models: Object.values(MOCK_MODELS).flat(), models_by_provider: MOCK_MODELS },
    })
  )
  await page.goto('/')
  await page.getByRole('button', { name: 'Start Tutorial' }).click()
  await expect(tutorialTooltip(page)).toBeVisible({ timeout: 15000 })
  await dismissMobileBlockers(page)
  await expect(tutorialTooltip(page)).toContainText('Step 1 of')
}

async function tapHeader(page: Page, provider: string): Promise<void> {
  const header = page.locator(
    `.provider-dropdown[data-provider-name="${provider}"] .provider-header`
  )
  await header.scrollIntoViewIfNeeded()
  const box = await header.boundingBox()
  if (!box) throw new Error(`missing header for ${provider}`)
  // Left side is the name. The select-all star is on the right.
  await page.touchscreen.tap(box.x + Math.min(72, box.width * 0.25), box.y + box.height / 2)
}

async function tapSelectAll(page: Page, provider: string): Promise<void> {
  const star = page.locator(
    `.provider-dropdown[data-provider-name="${provider}"] .provider-select-all`
  )
  await expect(star).toBeVisible()
  const box = await star.boundingBox()
  if (!box) throw new Error(`missing select-all for ${provider}`)
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
}

async function tapModel(page: Page, modelId: string): Promise<void> {
  const checkbox = page.getByTestId(`model-checkbox-${modelId}`)
  await checkbox.waitFor({ state: 'visible', timeout: 5000 })
  const box = await checkbox.boundingBox()
  if (!box) throw new Error(`missing model ${modelId}`)
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
}

function stepAttribute(page: Page) {
  return page.locator('html')
}

async function expectSpotlightClear(page: Page, selector: string): Promise<void> {
  await expect
    .poll(
      async () =>
        page.evaluate(sel => {
          const target = document.querySelector(sel) as HTMLElement | null
          if (!target) return 'missing-target'
          const rect = target.getBoundingClientRect()
          if (rect.width < 8 || rect.height < 8) return 'empty-target'
          if (document.querySelector('.disabled-button-info-overlay')) return 'info-sheet'
          const fullDim = document.querySelector('.mobile-tutorial-backdrop')
          const cutout = document.querySelector(
            '.mobile-tutorial-backdrop-cutout'
          ) as HTMLElement | null
          if (fullDim && !cutout) return 'full-dim'
          if (!cutout) return 'no-hole'
          const hole = cutout.getBoundingClientRect()
          const covers =
            hole.width > 2 &&
            hole.left <= rect.left + 6 &&
            hole.top <= rect.top + 6 &&
            hole.right >= rect.right - 6 &&
            hole.bottom >= rect.bottom - 6
          if (!covers) return 'hole-misses-target'
          if (getComputedStyle(cutout).boxShadow.includes('9999px')) return 'spread-shadow'
          const mask = document.querySelector(
            '#mobile-tutorial-spotlight-dim-mask rect[fill="black"]'
          )
          if (!mask) return 'no-mask'
          const maskTop = Number(mask.getAttribute('y'))
          const maskLeft = Number(mask.getAttribute('x'))
          const frameTop = Number.parseFloat(cutout.style.top)
          const frameLeft = Number.parseFloat(cutout.style.left)
          if (Math.abs(maskTop - frameTop) > 2 || Math.abs(maskLeft - frameLeft) > 2) {
            return 'mask-offset'
          }
          const name =
            target.querySelector('.model-name-text') ?? target.querySelector('.provider-name, h4')
          const sample = (name instanceof HTMLElement ? name : target).getBoundingClientRect()
          const x = sample.left + Math.min(sample.width * 0.45, 36)
          const y = sample.top + sample.height / 2
          const hit = document.elementFromPoint(x, y)
          if (!(hit instanceof Element) || (!target.contains(hit) && hit !== target)) {
            return 'hit-blocked'
          }
          return 'clear'
        }, selector),
      { timeout: 8000 }
    )
    .toBe('clear')

  const sample = await page.evaluate(sel => {
    const target = document.querySelector(sel) as HTMLElement | null
    const name =
      target?.querySelector('.model-name-text') ?? target?.querySelector('.provider-name, h4')
    const node = name instanceof HTMLElement ? name : target
    if (!node) return null
    const rect = node.getBoundingClientRect()
    const color = getComputedStyle(node).color
    return {
      x: rect.left + Math.min(12, rect.width / 3),
      y: rect.top + rect.height / 2 - 4,
      width: Math.max(8, Math.min(28, rect.width - 4)),
      height: Math.max(8, Math.min(14, rect.height)),
      color,
    }
  }, selector)
  if (!sample) throw new Error(`no spotlight sample for ${selector}`)
  const png = await page.screenshot({
    clip: {
      x: Math.max(0, sample.x),
      y: Math.max(0, sample.y),
      width: sample.width,
      height: sample.height,
    },
  })
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  let max = 0
  for (let i = 0; i < data.length; i += info.channels) {
    max = Math.max(max, data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0)
  }
  const text = sample.color.match(/\d+/g)?.map(Number) ?? [0, 0, 0]
  const textMax = Math.max(...text)
  // A 65% black sheet caps a white glyph near 90. Undimmed text stays bright.
  if (textMax > 180) {
    expect(max, `${selector} text is under the dim overlay`).toBeGreaterThan(140)
  }
}

async function saveShot(
  page: Page,
  testInfo: TestInfo,
  mode: string,
  label: string
): Promise<void> {
  const dir = '/opt/cursor/artifacts'
  fs.mkdirSync(dir, { recursive: true })
  await page.screenshot({
    path: path.join(dir, `tutorial-${deviceSlug(testInfo.project.name)}-${mode}-${label}.png`),
    fullPage: false,
  })
}

async function pauseOnCheckedModel(
  page: Page,
  testInfo: TestInfo,
  mode: string,
  modelId: string,
  step: string,
  shot: string
): Promise<void> {
  await tapModel(page, modelId)
  await expect
    .poll(
      async () =>
        page.evaluate(
          ({ id, expected }) => {
            const box = document.querySelector(
              `[data-testid="model-checkbox-${id}"]`
            ) as HTMLInputElement | null
            const current = document.documentElement.getAttribute('data-tutorial-step')
            return box?.checked === true && current === expected
          },
          { id: modelId, expected: step }
        ),
      { timeout: 4000 }
    )
    .toBe(true)
  await saveShot(page, testInfo, mode, shot)
  // Read the box without waiting. A locator wait outlives the 500ms pause
  // and then blocks on a row the next step has already removed.
  const again = await page.evaluate(id => {
    const el = document.querySelector(`[data-testid="model-checkbox-${id}"]`)
    if (!(el instanceof HTMLElement)) return null
    const rect = el.getBoundingClientRect()
    if (rect.width < 2 || rect.height < 2) return null
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  }, modelId)
  if (again) {
    await page.touchscreen.tap(again.x + again.width / 2, again.y + again.height / 2)
  }
  await expect
    .poll(
      async () =>
        page.evaluate(
          ({ id, expected }) => {
            const box = document.querySelector(
              `[data-testid="model-checkbox-${id}"]`
            ) as HTMLInputElement | null
            if (box && !box.checked) return false
            const current = document.documentElement.getAttribute('data-tutorial-step')
            if (current === expected) return box?.checked === true
            // The pause can end while this sample is in flight. The row
            // unmounts with the step; an unchecked box must not.
            return box == null || box.checked === true
          },
          { id: modelId, expected: step }
        ),
      { timeout: 2000 }
    )
    .toBe(true)
}

test.describe('Mobile tutorial spotlight, select-all, and selection pause', () => {
  for (const mode of ['browser', 'standalone'] as const) {
    test(`keeps steps 2–4 bright, blocks the select-all sheet, and pauses on the check (${mode})`, async ({
      page,
    }, testInfo) => {
      test.skip(!PHONE_PROJECTS.has(testInfo.project.name), 'Pixel 5 and iPhone 12 only')
      test.setTimeout(90_000)
      if (mode === 'standalone') await emulateStandalone(page)
      await startTutorial(page)

      const firstProvider = TUTORIAL_PROVIDERS[0] ?? 'Anthropic'
      const secondProvider = TUTORIAL_PROVIDERS[1] ?? 'OpenAI'
      const [firstId, secondId] = TUTORIAL_MODEL_IDS
      expect(firstId).toBeTruthy()
      expect(secondId).toBeTruthy()

      await tapHeader(page, firstProvider)
      await expect(stepAttribute(page)).toHaveAttribute(
        'data-tutorial-step',
        'select-starter-model-1',
        {
          timeout: 12000,
        }
      )
      await expectSpotlightClear(
        page,
        `.provider-dropdown[data-provider-name="${firstProvider}"].mobile-tutorial-highlight`
      )

      await pauseOnCheckedModel(
        page,
        testInfo,
        mode,
        firstId!,
        'select-starter-model-1',
        'step2-checked'
      )
      await expect(stepAttribute(page)).toHaveAttribute(
        'data-tutorial-step',
        'expand-starter-provider-2',
        { timeout: 4000 }
      )
      await expect(tutorialTooltip(page)).toContainText('Step 3 of')
      await expectSpotlightClear(
        page,
        `.provider-dropdown[data-provider-name="${secondProvider}"].mobile-tutorial-highlight`
      )
      await saveShot(page, testInfo, mode, 'step3-before-tap')

      await tapSelectAll(page, secondProvider)
      await expect(page.locator('.disabled-button-info-overlay')).toHaveCount(0)
      await expect(
        page.locator(`.provider-dropdown[data-provider-name="${secondProvider}"] .provider-header`)
      ).toHaveAttribute('aria-expanded', 'true', { timeout: 4000 })
      await expect(page.getByTestId(`model-checkbox-${secondId}`)).toBeVisible({ timeout: 4000 })
      await expect(page.locator('.disabled-button-info-overlay')).toHaveCount(0)
      await saveShot(page, testInfo, mode, 'step3-after-tap')

      await expect(stepAttribute(page)).toHaveAttribute(
        'data-tutorial-step',
        'select-starter-model-2',
        {
          timeout: 8000,
        }
      )
      await expect(tutorialTooltip(page)).toContainText('Step 4 of')
      await expectSpotlightClear(
        page,
        `.provider-dropdown[data-provider-name="${secondProvider}"].mobile-tutorial-highlight`
      )
      await expect(page.locator('.disabled-button-info-overlay')).toHaveCount(0)

      await pauseOnCheckedModel(
        page,
        testInfo,
        mode,
        secondId!,
        'select-starter-model-2',
        'step4-checked'
      )
      await expect(stepAttribute(page)).toHaveAttribute('data-tutorial-step', 'enter-prompt', {
        timeout: 4000,
      })
    })
  }
})
