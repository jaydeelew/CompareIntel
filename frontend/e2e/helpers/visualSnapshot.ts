import { expect, type Locator, type Page } from '@playwright/test'

/** Projects that store visual baselines. Desktop Chromium and Firefox skip them. */
export const VISUAL_PROJECTS = new Set([
  'webkit',
  'Mobile Safari - iPhone 12',
  'Mobile Chrome - Pixel 5',
])

export function isVisualProject(projectName: string): boolean {
  return VISUAL_PROJECTS.has(projectName)
}

/**
 * Same-machine antialiasing stays well under this. A wrong flip face moves
 * several percent of the viewport, so 1% still fails that class of paint bug.
 */
export const VISUAL_MAX_DIFF_PIXEL_RATIO = 0.01

/** Fixed instant used by the mocked comparison stream. Message times are masked too. */
export const VISUAL_COMPLETED_AT = '2026-01-15T15:04:05.000Z'

const CREDIT_BALANCE = {
  credits_allocated: 10,
  credits_used_today: 0,
  credits_used_this_period: 0,
  credits_remaining: 10,
  total_credits_used: 0,
  credits_reset_at: '2026-01-16T00:00:00.000Z',
  period_type: 'daily',
  subscription_tier: 'unregistered',
  overage_enabled: false,
  credits_reset_shows_utc: true,
}

const RATE_LIMIT = {
  daily_usage: 0,
  daily_limit: 10,
  remaining_usage: 10,
  subscription_tier: 'unregistered',
  model_limit: 3,
  overage_allowed: false,
  overage_price: null,
  monthly_overage_count: 0,
  reset_time: '2026-01-16T00:00:00.000Z',
  user_type: 'anonymous',
}

const FREEZE_CSS = `
.hero-section {
  --mesh-x1: 50% !important;
  --mesh-y1: 0% !important;
  --mesh-w1: 80% !important;
  --mesh-h1: 50% !important;
  --mesh-o1: 0.15 !important;
  --mesh-x2: 20% !important;
  --mesh-y2: 80% !important;
  --mesh-w2: 60% !important;
  --mesh-h2: 40% !important;
  --mesh-o2: 0.1 !important;
  --mesh-x3: 80% !important;
  --mesh-y3: 60% !important;
  --mesh-w3: 60% !important;
  --mesh-h3: 40% !important;
  --mesh-o3: 0.08 !important;
  --mesh-x4: 50% !important;
  --mesh-y4: 55% !important;
  --mesh-w4: 50% !important;
  --mesh-h4: 35% !important;
  --mesh-o4: 0.06 !important;
  --mesh-duration: 0s !important;
  --hero-angle: 135deg !important;
  --hero-stop2: 20% !important;
  --hero-stop3: 50% !important;
  --hero-stop4: 80% !important;
}
.hero-title,
.hero-subtitle,
.hero-capabilities,
.hero-section::before,
.mobile-tutorial-highlight:not(.composer),
.logo-expand-flash,
.logo-expand-flash.active,
.logo-expand-flash.active .logo-expand-flash-img {
  animation: none !important;
}
.logo-expand-flash,
.logo-expand-flash.active {
  opacity: 0 !important;
}
html, body, .app {
  scroll-behavior: auto !important;
  overflow-anchor: none !important;
}
.results-section {
  scroll-margin: 0 !important;
  transition: none !important;
}
html {
  -webkit-font-smoothing: antialiased;
}
`

/**
 * Secretless CI (Dependabot) turns on anonymous mock mode, which mounts
 * `.mock-mode-banner` and pads the hero through `:has(.mock-mode-banner)`.
 * Baselines are the production layout without that banner. Drop the node as
 * soon as it appears so the rest of the page keeps its real geometry. Masking
 * the banner alone would leave the padded hero in the shot.
 */
const STRIP_MOCK_MODE_BANNER = () => {
  const strip = () => {
    document.querySelectorAll('.mock-mode-banner').forEach(node => node.remove())
  }
  const start = () => {
    strip()
    const observer = new MutationObserver(strip)
    observer.observe(document.documentElement, { childList: true, subtree: true })
  }
  if (document.documentElement) start()
  else document.addEventListener('DOMContentLoaded', start, { once: true })
}

/**
 * Call before navigation. Freezes theme, the install banner, and the mobile
 * swipe hint, and stubs the credit counters plus any OpenRouter host.
 */
export async function installVisualGuards(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' })
  await page.addInitScript(() => {
    localStorage.setItem('compareintel-theme', 'light')
    localStorage.setItem('pwa-install-dismissed', String(Date.now()))
    localStorage.setItem('compareintel_mobile_model_swipe_hint_dismissed', 'true')
  })
  await page.addInitScript(STRIP_MOCK_MODE_BANNER)
  await page.route('**/*openrouter.ai/**', route => route.abort())
  await page.route('**/api/credits/balance**', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(CREDIT_BALANCE),
    })
  )
  await page.route('**/api/rate-limit-status**', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(RATE_LIMIT),
    })
  )
}

const DESKTOP_NAV_FOLD_CSS = `
.app-header-shell {
  max-height: 0 !important;
  opacity: 0 !important;
  pointer-events: none !important;
  transition: none !important;
}
`

/**
 * Desktop folds the navbar on a 5s timer and unfolds it again on an upward
 * scroll, which shifts every shot. Force it collapsed. Phones keep the bar.
 */
export async function collapseDesktopNavbar(page: Page): Promise<void> {
  const width = page.viewportSize()?.width ?? 0
  if (width > 0 && width <= 900) return
  await page.addStyleTag({ content: DESKTOP_NAV_FOLD_CSS })
  await page.evaluate(
    () =>
      new Promise<void>(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      })
  )
}

export async function dismissWelcomeModal(page: Page): Promise<void> {
  const backdrop = page.locator('.tutorial-welcome-backdrop')
  const visible = await backdrop
    .waitFor({ state: 'visible', timeout: 8000 })
    .then(() => true)
    .catch(() => false)
  if (!visible) return
  await backdrop.getByRole('button', { name: 'Skip for Now' }).click()
  await expect(backdrop).toHaveCount(0)
}

async function detachMockModeBanner(page: Page): Promise<void> {
  const removed = await page.evaluate(() => {
    const banners = [...document.querySelectorAll('.mock-mode-banner')]
    banners.forEach(node => node.remove())
    return banners.length
  })
  if (removed === 0) return
  await page.evaluate(
    () =>
      new Promise<void>(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      })
  )
}

async function settleForScreenshot(page: Page): Promise<void> {
  await detachMockModeBanner(page)
  await page.addStyleTag({ content: FREEZE_CSS })
  const fonts = await page.evaluate(async () => {
    const load = async (spec: string) => {
      try {
        await document.fonts.load(spec)
      } catch {
        /* check() below reports a real miss */
      }
    }
    await load('16px "Plus Jakarta Sans"')
    await load('700 32px Sora')
    await document.fonts.ready
    const videos = [...document.querySelectorAll('video')]
    await Promise.all(
      videos.map(
        video =>
          new Promise<void>(resolve => {
            const finish = () => {
              video.pause()
              try {
                video.currentTime = 0
              } catch {
                /* not seekable yet */
              }
              resolve()
            }
            if (video.readyState >= 1) {
              finish()
              return
            }
            const timer = window.setTimeout(finish, 4000)
            const onReady = () => {
              window.clearTimeout(timer)
              finish()
            }
            video.addEventListener('loadedmetadata', onReady, { once: true })
            video.addEventListener('error', onReady, { once: true })
          })
      )
    )
    const visibleImages = [...document.images].filter(img => {
      const rect = img.getBoundingClientRect()
      return rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight
    })
    await Promise.race([
      Promise.all(visibleImages.map(img => img.decode().catch(() => undefined))),
      new Promise<void>(resolve => window.setTimeout(resolve, 3000)),
    ])
    const active = document.activeElement
    if (active instanceof HTMLElement) active.blur()
    await new Promise<void>(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    )
    return {
      sans: document.fonts.check('16px "Plus Jakarta Sans"'),
      display: document.fonts.check('700 32px Sora'),
    }
  })
  expect(fonts.sans, 'Plus Jakarta Sans must load before a visual snapshot').toBe(true)
  expect(fonts.display, 'Sora must load before a visual snapshot').toBe(true)
}

function visualMasks(page: Page): Locator[] {
  return [
    page.locator('.credits-remaining-wrapper'),
    page.locator('.message-time'),
    page.locator('.credit-balance'),
    page.locator('.results-tab-swipe-hint'),
    page.locator('.install-prompt-banner'),
    page.locator('.install-prompt-overlay'),
  ]
}

/**
 * Put `selector` at the top of the viewport. scrollIntoView lands a few pixels
 * off when it runs before fonts and the freeze stylesheet, which moved the
 * Pixel 5 comparison shot by 4px between attempts.
 */
export async function pinElementTop(page: Page, selector: string): Promise<void> {
  const leftover = await page.evaluate(async sel => {
    const target = document.querySelector(sel)
    if (!(target instanceof HTMLElement)) {
      throw new Error(`missing ${sel}`)
    }
    const nodes = [
      document.scrollingElement,
      document.querySelector('.app'),
      document.documentElement,
    ]
    const scrollers = [
      ...new Set(nodes.filter((el): el is HTMLElement => el instanceof HTMLElement)),
    ]
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const top = target.getBoundingClientRect().top
      // A leftover under 1px still shifts every glyph by a pixel and fails
      // the 1% threshold. Cancel it with a transform so the top edge is 0.
      if (top >= 0 && top < 1) {
        target.style.transform = `translateY(${-top}px)`
        return target.getBoundingClientRect().top
      }
      let moved = false
      const delta = top
      for (const el of scrollers) {
        if (el.scrollHeight <= el.clientHeight + 1) continue
        const before = el.scrollTop
        el.scrollTop = before + delta
        if (Math.abs(el.scrollTop - before) > 0.01) moved = true
      }
      if (!moved) {
        const step = top < 0 ? -1 : 1
        for (const el of scrollers) {
          if (el.scrollHeight <= el.clientHeight + 1) continue
          const before = el.scrollTop
          el.scrollTop = before + step
          if (Math.abs(el.scrollTop - before) > 0.01) moved = true
        }
        if (!moved) window.scrollBy(0, step)
      }
      await new Promise<void>(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      })
    }
    return target.getBoundingClientRect().top
  }, selector)
  expect(Math.abs(leftover), `${selector} pinned to the viewport top`).toBeLessThan(0.25)
}

/** Viewport screenshot. Animations are disabled and nondeterministic chrome is masked. */
export async function expectVisualScreenshot(
  page: Page,
  name: string,
  options?: { pinSelector?: string }
): Promise<void> {
  await settleForScreenshot(page)
  if (options?.pinSelector) await pinElementTop(page, options.pinSelector)
  await expect(page).toHaveScreenshot(name, {
    animations: 'disabled',
    caret: 'hide',
    scale: 'css',
    maxDiffPixelRatio: VISUAL_MAX_DIFF_PIXEL_RATIO,
    mask: visualMasks(page),
  })
}
