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
 * spotlight hole could stay dark after the step landed. Steps 2 and 4 must
 * keep the checked model box inside that bright hole long enough to see
 * (more than 600ms, under a second) before the tour moves on.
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
  if (projectName.includes('iPhone')) return 'iphone12'
  if (projectName.includes('Pixel')) return 'pixel5'
  return projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-')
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

const SHOT_DIR = '/opt/cursor/artifacts/tutorial-selection-ack'

function shotPath(testInfo: TestInfo, mode: string, label: string): string {
  fs.mkdirSync(SHOT_DIR, { recursive: true })
  return path.join(SHOT_DIR, `${deviceSlug(testInfo.project.name)}-${mode}-${label}.png`)
}

async function saveShot(page: Page, filePath: string): Promise<void> {
  await page.screenshot({ path: filePath, fullPage: false })
}

type AckSample = {
  t: number
  step: string | null
  checked: boolean
  present: boolean
  bright: boolean
  expanded: string | null
  fullDim: boolean
  settling: boolean
  coversCheckbox: boolean
  hitInRow: boolean
  hit: string | null
  y: number | null
  hole: { t: number; l: number; r: number; b: number } | null
  scrollY: number
  appScroll: number
}

async function armSelectionSampler(page: Page, modelId: string): Promise<void> {
  await page.evaluate(id => {
    const w = window as Window & {
      __ackSamples?: unknown[]
      __ackTimer?: number
      __ackStart?: number
    }
    if (w.__ackTimer) window.clearInterval(w.__ackTimer)
    w.__ackStart = performance.now()
    const read = () => {
      const box = document.querySelector(
        `[data-testid="model-checkbox-${id}"]`
      ) as HTMLInputElement | null
      const row = box?.closest('.model-option') as HTMLElement | null
      const provider = box?.closest('.provider-dropdown') as HTMLElement | null
      const header = provider?.querySelector('.provider-header') as HTMLElement | null
      const cutout = document.querySelector(
        '.mobile-tutorial-backdrop-cutout, .tutorial-backdrop-cutout'
      ) as HTMLElement | null
      const mobileDim = document.querySelector('.mobile-tutorial-backdrop')
      const desktopDim = document.querySelector('.tutorial-backdrop')
      const fullDim =
        (!!mobileDim && !document.querySelector('.mobile-tutorial-backdrop-cutout')) ||
        (!!desktopDim && !document.querySelector('.tutorial-backdrop-cutout'))
      const settling = document.documentElement.classList.contains('tutorial-spotlight-settling')
      const app = document.querySelector('.app') as HTMLElement | null
      const rect = box?.getBoundingClientRect() ?? null
      const hole = cutout?.getBoundingClientRect() ?? null
      let hit: string | null = null
      let hitInRow = false
      if (rect && rect.width > 2 && rect.height > 2) {
        const el = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
        hit = el instanceof Element ? `${el.tagName}.${String(el.className).slice(0, 80)}` : null
        hitInRow = !!(el && row && (el === row || row.contains(el)))
      }
      const coversCheckbox =
        !!rect &&
        !!hole &&
        hole.width > 2 &&
        hole.left <= rect.left + 1 &&
        hole.top <= rect.top + 1 &&
        hole.right >= rect.right - 1 &&
        hole.bottom >= rect.bottom - 1
      const checked = box?.checked === true
      const expanded = header?.getAttribute('aria-expanded') ?? null
      const bright =
        checked && coversCheckbox && hitInRow && !fullDim && expanded === 'true' && !!rect
      return {
        t: Math.round(performance.now() - (w.__ackStart ?? performance.now())),
        step: document.documentElement.getAttribute('data-tutorial-step'),
        checked,
        present: !!box,
        bright,
        expanded,
        fullDim,
        settling,
        coversCheckbox,
        hitInRow,
        hit,
        y: rect ? Math.round(rect.y) : null,
        hole: hole
          ? {
              t: Math.round(hole.top),
              l: Math.round(hole.left),
              r: Math.round(hole.right),
              b: Math.round(hole.bottom),
            }
          : null,
        scrollY: Math.round(window.scrollY || document.documentElement.scrollTop || 0),
        appScroll: Math.round(app?.scrollTop ?? 0),
      }
    }
    w.__ackSamples = [read()]
    w.__ackTimer = window.setInterval(() => {
      const samples = w.__ackSamples ?? []
      samples.push(read())
      if (samples.length > 90) window.clearInterval(w.__ackTimer)
    }, 40)
  }, modelId)
}

async function readSelectionSamples(page: Page): Promise<AckSample[]> {
  return page.evaluate(() => {
    const w = window as Window & { __ackSamples?: AckSample[]; __ackTimer?: number }
    if (w.__ackTimer) window.clearInterval(w.__ackTimer)
    return w.__ackSamples ?? []
  })
}

function assertSelectionHold(samples: AckSample[], step: string, requireSpotlight: boolean): void {
  expect(samples.length).toBeGreaterThan(5)
  const onStep = samples.filter(sample => sample.step === step)
  const advance = samples.find(sample => sample.step !== step && sample.t > 0)
  const checked = onStep.filter(sample => sample.checked)
  expect(checked.length, 'checkbox became checked on the select step').toBeGreaterThan(2)
  expect(advance, 'tutorial left the select step').toBeTruthy()
  const firstChecked = checked[0]
  const heldMs = (advance?.t ?? 0) - (firstChecked?.t ?? 0)
  expect(heldMs, 'selection pause before the next step').toBeGreaterThan(600)
  expect(heldMs, 'selection pause before a full second').toBeLessThan(1000)

  if (requireSpotlight) {
    const firstBright = checked.find(sample => sample.bright)
    expect(firstBright, 'checked box entered the bright spotlight').toBeTruthy()
    const visibleMs = (advance?.t ?? 0) - (firstBright?.t ?? 0)
    expect(
      visibleMs,
      `checked box stayed bright before the next step (bright at ${firstBright?.t}ms, advanced at ${advance?.t}ms)`
    ).toBeGreaterThan(600)
    const firstBrightAt = checked.findIndex(sample => sample.bright)
    expect(firstBrightAt).toBeLessThanOrEqual(3)
    for (const sample of checked.slice(firstBrightAt)) {
      expect(sample.bright, JSON.stringify(sample)).toBe(true)
      expect(sample.fullDim).toBe(false)
      expect(sample.settling).toBe(false)
      expect(sample.expanded).toBe('true')
      expect(sample.coversCheckbox).toBe(true)
      expect(sample.hitInRow).toBe(true)
    }
  }

  if (requireSpotlight) {
    const originY = firstChecked?.y
    expect(originY).not.toBeNull()
    for (const sample of checked) {
      expect(sample.scrollY).toBe(firstChecked?.scrollY)
      expect(sample.appScroll).toBe(firstChecked?.appScroll)
      if (sample.y != null && originY != null) {
        expect(Math.abs(sample.y - originY), 'checkbox jumped out of the spotlight').toBeLessThan(
          12
        )
      }
      expect(sample.checked).toBe(true)
    }
  } else {
    for (const sample of checked) expect(sample.checked).toBe(true)
  }
}

async function tapPoint(
  page: Page,
  point: { x: number; y: number },
  mouse: boolean
): Promise<void> {
  if (mouse) await page.mouse.click(point.x, point.y)
  else await page.touchscreen.tap(point.x, point.y)
}

async function modelTapPoint(
  page: Page,
  modelId: string,
  target: 'checkbox' | 'row'
): Promise<{ x: number; y: number }> {
  const locator =
    target === 'checkbox'
      ? page.getByTestId(`model-checkbox-${modelId}`)
      : page.locator(`label:has([data-testid="model-checkbox-${modelId}"])`).first()
  await locator.waitFor({ state: 'visible', timeout: 5000 })
  const box = await locator.boundingBox()
  if (!box) throw new Error(`missing ${target} for ${modelId}`)
  if (target === 'checkbox') {
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  return { x: box.x + Math.min(36, box.width * 0.18), y: box.y + box.height / 2 }
}

async function readCheckboxFrame(
  page: Page,
  modelId: string
): Promise<{ x: number; y: number; width: number; height: number; viewportWidth: number } | null> {
  return page.evaluate(id => {
    const el = document.querySelector(`[data-testid="model-checkbox-${id}"]`)
    if (!(el instanceof HTMLElement)) return null
    const box = el.getBoundingClientRect()
    if (box.width < 2 || box.height < 2) return null
    return {
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      viewportWidth: window.innerWidth,
    }
  }, modelId)
}

async function expectCheckedPixels(
  filePath: string,
  rect: { x: number; y: number; width: number; height: number; viewportWidth: number }
): Promise<void> {
  const image = sharp(filePath)
  const meta = await image.metadata()
  const scale = (meta.width ?? rect.viewportWidth) / rect.viewportWidth
  const left = Math.round(rect.x * scale)
  const top = Math.round(rect.y * scale)
  const width = Math.max(2, Math.round(rect.width * scale))
  const height = Math.max(2, Math.round(rect.height * scale))
  expect(
    left >= 0 &&
      top >= 0 &&
      left + width <= (meta.width ?? 0) &&
      top + height <= (meta.height ?? 0),
    `checkbox crop ${left},${top} ${width}x${height} inside ${meta.width}x${meta.height}`
  ).toBe(true)
  const { data, info } = await image
    .extract({ left, top, width, height })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  let r = 0
  let g = 0
  let b = 0
  let n = 0
  for (let i = 0; i < data.length; i += info.channels) {
    r += data[i] ?? 0
    g += data[i + 1] ?? 0
    b += data[i + 2] ?? 0
    n += 1
  }
  const rgb = [Math.round(r / n), Math.round(g / n), Math.round(b / n)]
  // Unchecked fill is neutral gray (~228). A checked accent box is blue, and a
  // 65% dim would knock that blue well under this floor.
  expect(rgb[2], `checkbox pixels ${rgb.join(',')}`).toBeGreaterThan(rgb[0] + 30)
  expect(rgb[2], `checkbox pixels ${rgb.join(',')}`).toBeGreaterThan(140)
}

async function installSelectionClock(page: Page): Promise<void> {
  try {
    await page.clock.install()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!/already/i.test(message)) throw error
  }
  // install() keeps time moving, so a slow screenshot would burn the pause.
  const now = await page.evaluate(() => Date.now())
  try {
    await page.clock.pauseAt(now)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!/past/i.test(message)) throw error
    // The clock ticked between the read and the pause. Step forward only enough
    // to land in the future, without burning the selection pause.
    await page.clock.pauseAt(now + 30)
  }
}

async function pauseOnCheckedModel(
  page: Page,
  testInfo: TestInfo,
  mode: string,
  modelId: string,
  step: string,
  shotName: string,
  target: 'checkbox' | 'row',
  mouse = false,
  requireSpotlight = true
): Promise<void> {
  if (requireSpotlight) {
    await expect
      .poll(
        async () =>
          page.evaluate(id => {
            const box = document.querySelector(
              `[data-testid="model-checkbox-${id}"]`
            ) as HTMLElement | null
            const cutout = document.querySelector(
              '.mobile-tutorial-backdrop-cutout, .tutorial-backdrop-cutout'
            ) as HTMLElement | null
            const rect = box?.getBoundingClientRect()
            const hole = cutout?.getBoundingClientRect()
            const settling = document.documentElement.classList.contains(
              'tutorial-spotlight-settling'
            )
            if (!rect || !hole || settling || rect.width < 2) return false
            return (
              hole.left <= rect.left + 1 &&
              hole.top <= rect.top + 1 &&
              hole.right >= rect.right - 1 &&
              hole.bottom >= rect.bottom - 1
            )
          }, modelId),
        { timeout: 8000 }
      )
      .toBe(true)
  } else {
    // Desktop does not require the bright-pixel hold, but the click still has
    // to land after the hole is open. Freezing the clock while the spotlight
    // is settling swallows the tap, and the hole only appears once the clock
    // is advanced.
    await expect
      .poll(
        async () =>
          page.evaluate(id => {
            const box = document.querySelector(
              `[data-testid="model-checkbox-${id}"]`
            ) as HTMLElement | null
            const row = box?.closest('.model-option')
            const rect = box?.getBoundingClientRect()
            const settling = document.documentElement.classList.contains(
              'tutorial-spotlight-settling'
            )
            if (!rect || settling || rect.width < 2 || rect.height < 2 || !row) return false
            const el = document.elementFromPoint(
              rect.left + rect.width / 2,
              rect.top + rect.height / 2
            )
            return el === row || row.contains(el)
          }, modelId),
        { timeout: 8000 }
      )
      .toBe(true)
  }
  // The ack timer is a page timeout. Freeze it so the screenshot cannot eat the
  // pause, then advance it in known steps. Measure the tap after the freeze so
  // the entrance scroll cannot move the checkbox out from under the pointer.
  await installSelectionClock(page)
  const point = await modelTapPoint(page, modelId, target)
  await armSelectionSampler(page, modelId)
  await tapPoint(page, point, mouse)
  try {
    let flushed = 0
    let ready = false
    while (flushed < 400) {
      await page.clock.runFor(40)
      flushed += 40
      ready = await page.evaluate(
        ({ expected, spotlight }) => {
          const samples = (window as Window & { __ackSamples?: AckSample[] }).__ackSamples ?? []
          const current = document.documentElement.getAttribute('data-tutorial-step')
          return (
            current === expected &&
            samples.some(
              sample => sample.step === expected && sample.checked && (!spotlight || sample.bright)
            )
          )
        },
        { expected: step, spotlight: requireSpotlight }
      )
      if (ready) break
    }
    if (!ready) {
      const dump = await page.evaluate(() => {
        const samples = (window as Window & { __ackSamples?: AckSample[] }).__ackSamples ?? []
        return samples.slice(-6).map(sample => ({
          t: sample.t,
          step: sample.step,
          checked: sample.checked,
          bright: sample.bright,
          dim: sample.fullDim,
          settling: sample.settling,
          covers: sample.coversCheckbox,
          y: sample.y,
          hole: sample.hole,
        }))
      })
      expect(ready, JSON.stringify(dump)).toBe(true)
    }
    // A second tap during the pause must not uncheck the model or advance twice.
    await tapPoint(page, point, mouse)
    const frame = await readCheckboxFrame(page, modelId)
    expect(frame, 'checkbox is on screen during the hold').not.toBeNull()
    await expect(stepAttribute(page)).toHaveAttribute('data-tutorial-step', step)
    const shot = shotPath(testInfo, mode, shotName)
    await saveShot(page, shot)
    if (requireSpotlight) await expectCheckedPixels(shot, frame!)
    // 600ms from the check is still inside the 750ms pause.
    const stillInside = Math.max(0, 600 - flushed)
    if (stillInside > 0) await page.clock.runFor(stillInside)
    await expect(stepAttribute(page)).toHaveAttribute('data-tutorial-step', step)
    await page.clock.runFor(450)
    await expect(stepAttribute(page)).not.toHaveAttribute('data-tutorial-step', step)
    assertSelectionHold(await readSelectionSamples(page), step, requireSpotlight)
  } finally {
    await page.clock.resume()
  }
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
      await saveShot(page, shotPath(testInfo, mode, 'step2-before'))

      await pauseOnCheckedModel(
        page,
        testInfo,
        mode,
        firstId!,
        'select-starter-model-1',
        'step2-checked',
        'checkbox'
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
      await saveShot(page, shotPath(testInfo, mode, 'step3'))

      await tapSelectAll(page, secondProvider)
      await expect(page.locator('.disabled-button-info-overlay')).toHaveCount(0)
      await expect(
        page.locator(`.provider-dropdown[data-provider-name="${secondProvider}"] .provider-header`)
      ).toHaveAttribute('aria-expanded', 'true', { timeout: 4000 })
      await expect(page.getByTestId(`model-checkbox-${secondId}`)).toBeVisible({ timeout: 4000 })
      await expect(page.locator('.disabled-button-info-overlay')).toHaveCount(0)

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
      await saveShot(page, shotPath(testInfo, mode, 'step4-before'))

      await pauseOnCheckedModel(
        page,
        testInfo,
        mode,
        secondId!,
        'select-starter-model-2',
        'step4-checked',
        'row'
      )
      await expect(stepAttribute(page)).toHaveAttribute('data-tutorial-step', 'enter-prompt', {
        timeout: 4000,
      })
      await expect
        .poll(
          async () =>
            page.evaluate(() => {
              const field = document.querySelector('[data-testid="comparison-input-textarea"]')
              const tip = document.querySelector('.mobile-tutorial-tooltip') as HTMLElement | null
              if (!(field instanceof HTMLElement)) return 'waiting'
              const rect = field.getBoundingClientRect()
              const onScreen =
                rect.height > 8 && rect.bottom > 48 && rect.top < window.innerHeight - 48
              if (!onScreen) return 'waiting'
              const fading =
                !tip ||
                tip.classList.contains('mobile-tutorial-tooltip--transitioning') ||
                Number.parseFloat(getComputedStyle(tip).opacity || '1') < 0.9
              return fading ? 'mid' : 'settled'
            }),
          { timeout: 8000 }
        )
        .toMatch(/mid|settled/)
      await saveShot(page, shotPath(testInfo, mode, 'step5-transition'))
      await expect
        .poll(
          async () =>
            page.evaluate(() => {
              const tip = document.querySelector(
                '.mobile-tutorial-tooltip, .tutorial-tooltip'
              ) as HTMLElement | null
              if (!tip || tip.classList.contains('mobile-tutorial-tooltip--transitioning')) {
                return false
              }
              const opacity = Number.parseFloat(getComputedStyle(tip).opacity || '1')
              return opacity > 0.9 && (tip.textContent ?? '').includes('Step 5 of')
            }),
          { timeout: 8000 }
        )
        .toBe(true)
      await saveShot(page, shotPath(testInfo, mode, 'step5'))
    })
  }
})

const DESKTOP_PROJECTS = new Set(['chromium', 'firefox', 'webkit'])

test.describe('Desktop tutorial selection pause', () => {
  test('keeps the checked model in place on steps 2 and 4', async ({ page }, testInfo) => {
    test.skip(!DESKTOP_PROJECTS.has(testInfo.project.name), 'desktop browsers only')
    test.setTimeout(90_000)
    await startTutorial(page)

    const firstProvider = TUTORIAL_PROVIDERS[0] ?? 'Anthropic'
    const secondProvider = TUTORIAL_PROVIDERS[1] ?? 'OpenAI'
    const [firstId, secondId] = TUTORIAL_MODEL_IDS
    expect(firstId).toBeTruthy()
    expect(secondId).toBeTruthy()

    await page
      .locator(`.provider-dropdown[data-provider-name="${firstProvider}"] .provider-header`)
      .click()
    await expect(stepAttribute(page)).toHaveAttribute(
      'data-tutorial-step',
      'select-starter-model-1',
      {
        timeout: 12000,
      }
    )
    await pauseOnCheckedModel(
      page,
      testInfo,
      'desktop',
      firstId!,
      'select-starter-model-1',
      'step2-checked',
      'checkbox',
      true,
      false
    )
    await expect(stepAttribute(page)).toHaveAttribute(
      'data-tutorial-step',
      'expand-starter-provider-2',
      { timeout: 4000 }
    )

    await page
      .locator(`.provider-dropdown[data-provider-name="${secondProvider}"] .provider-header`)
      .click()
    await expect(stepAttribute(page)).toHaveAttribute(
      'data-tutorial-step',
      'select-starter-model-2',
      {
        timeout: 12000,
      }
    )
    await pauseOnCheckedModel(
      page,
      testInfo,
      'desktop',
      secondId!,
      'select-starter-model-2',
      'step4-checked',
      'row',
      true,
      false
    )
    await expect(stepAttribute(page)).toHaveAttribute('data-tutorial-step', 'enter-prompt', {
      timeout: 4000,
    })
  })
})
