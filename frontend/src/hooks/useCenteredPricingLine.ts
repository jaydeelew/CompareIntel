import { useLayoutEffect, type RefObject } from 'react'

import {
  computeHeroPricingLineTop,
  computeSelectedModelIconShiftPx,
  computeVisibleViewportBottom,
  HERO_PRICING_VIEWPORT_MARGIN_PX,
} from './computeHeroPricingLineTop'

function readPromptExtra(hero: HTMLElement): number {
  const raw = hero.style.getPropertyValue('--hero-prompt-extra')
  const extra = raw ? Number.parseFloat(raw) : 0
  return Number.isFinite(extra) ? Math.max(0, extra) : 0
}

let cachedSafeArea: { width: number; height: number; bottom: number } | null = null

function readSafeAreaBottom(): number {
  const width = window.innerWidth
  const height = window.innerHeight
  if (cachedSafeArea?.width === width && cachedSafeArea.height === height)
    return cachedSafeArea.bottom
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:absolute;visibility:hidden;pointer-events:none;padding-bottom:env(safe-area-inset-bottom, 0px)'
  document.body.appendChild(probe)
  const bottom = parseFloat(getComputedStyle(probe).paddingBottom) || 0
  probe.remove()
  cachedSafeArea = { width, height, bottom }
  return bottom
}

let cachedCssViewport: { width: number; height: number; svh: number; dvh: number } | null = null

function readCssViewportHeights(): { svh: number; dvh: number } {
  const width = window.innerWidth
  const height = window.innerHeight
  if (cachedCssViewport?.width === width && cachedCssViewport.height === height) {
    return cachedCssViewport
  }
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:absolute;left:0;top:0;width:0;visibility:hidden;pointer-events:none'
  document.body.appendChild(probe)
  probe.style.height = '100svh'
  const svh = probe.getBoundingClientRect().height
  probe.style.height = '100dvh'
  const dvh = probe.getBoundingClientRect().height
  probe.remove()
  cachedCssViewport = { width, height, svh, dvh }
  return cachedCssViewport
}

function readVisibleBottom(): number {
  const visual = window.visualViewport
  const { svh, dvh } = readCssViewportHeights()
  return computeVisibleViewportBottom({
    visualBottom: visual ? visual.offsetTop + visual.height : window.innerHeight,
    innerHeight: window.innerHeight,
    svh,
    dvh,
  })
}

/** Lowest edge an overflow:hidden / clip ancestor will paint. */
function readClipBottom(start: HTMLElement): number {
  let bottom = Number.POSITIVE_INFINITY
  let node: HTMLElement | null = start.parentElement
  while (node && node !== document.documentElement && node !== document.body) {
    const overflowY = getComputedStyle(node).overflowY
    if (overflowY === 'hidden' || overflowY === 'clip') {
      bottom = Math.min(bottom, node.getBoundingClientRect().bottom)
    }
    node = node.parentElement
  }
  return bottom
}

/** Sum of ancestor scroll offsets, so a pin computed mid-scroll still targets the first screen. */
function readAncestorScroll(el: HTMLElement): number {
  let y = 0
  let node: HTMLElement | null = el.parentElement
  while (node) {
    y += node.scrollTop
    node = node.parentElement
  }
  return y
}
function readLineHeight(line: HTMLElement): number {
  const rectHeight = line.getBoundingClientRect().height
  const scrollHeight = line.scrollHeight
  return Math.max(rectHeight, scrollHeight)
}

/**
 * Pins the hero pricing line to the bottom of the first screen, and parks any
 * selected-model icons one disc-height below the credits line.
 *
 * The line's full border box, including every wrapped line, stays 16px above the
 * visible bottom (visual viewport, dvh, and svh when the dynamic units still
 * report the large viewport) and inside any overflow:hidden ancestor. Height is
 * read from getBoundingClientRect and scrollHeight, then again after the write,
 * because a narrow phone wraps the sentence only once its width is resolved.
 * Icons are shifted with a transform and do not change that position.
 *
 * A taller prompt sets `--hero-prompt-extra` and the hero min-height grows by
 * that amount. The line then keeps its default distance from the hero bottom,
 * so it moves down with the hero instead of staying on the first screen.
 *
 * CSS alone can't reserve the default band: the line's containing block is the
 * transformed `.hero-input-section`, and the hero's viewport-driven min-height
 * sets the band size. The line stays absolutely positioned.
 */
export function useCenteredPricingLine(
  lineRef: RefObject<HTMLElement | null>,
  enabled: boolean,
  /** Bumps when hero meta content changes (models, follow-up, tutorial, credits). */
  layoutRevision: string | number = 0
) {
  useLayoutEffect(() => {
    const line = lineRef.current
    if (!enabled || !line) return
    const hero = line.closest<HTMLElement>('.hero-section')
    const container = line.offsetParent as HTMLElement | null
    if (!hero || !container) return

    let frame = 0
    let mutationFrame = 0

    const placeIcons = (creditsBottom: number, pricingTop: number) => {
      const row = container.querySelector<HTMLElement>('[data-testid="selected-model-icons"]')
      if (!row) return
      const discs = [...row.querySelectorAll<HTMLElement>('.selected-model-icon-inner')]
      if (discs.length === 0) return
      const rects = discs.map(disc => disc.getBoundingClientRect())
      const iconTop = Math.min(...rects.map(rect => rect.top))
      const iconBottom = Math.max(...rects.map(rect => rect.bottom))
      const delta = computeSelectedModelIconShiftPx({
        creditsBottom,
        pricingTop,
        iconTop,
        iconBottom,
      })
      if (Math.abs(delta) < 0.25) return
      const previous = Number(row.dataset.iconShiftPx || '0')
      const next = previous + delta
      row.dataset.iconShiftPx = String(next)
      row.style.transform = `translateY(${next}px)`
    }

    const applyPosition = () => {
      const credits = container.querySelector<HTMLElement>('.credits-remaining-wrapper')
      if (!credits) return

      const liveCreditsBottom = credits.getBoundingClientRect().bottom
      const scroll = readAncestorScroll(line)
      const creditsBottom = liveCreditsBottom + scroll
      const containerTop = container.getBoundingClientRect().top + scroll
      const heroBottom =
        Math.min(hero.getBoundingClientRect().bottom, readClipBottom(line)) + scroll
      const viewportBottom = readVisibleBottom()
      const viewportMargin = HERO_PRICING_VIEWPORT_MARGIN_PX + readSafeAreaBottom()
      const promptExtra = readPromptExtra(hero)
      // Same allowance as computeHeroPricingLineTop: a taller prompt may sit
      // the line below the first screen so it keeps its distance from the hero.
      const visibleBottom = Math.min(heroBottom, viewportBottom + promptExtra)

      let lineHeight = readLineHeight(line)
      let topPx = 0
      // Two passes: the first width may still be the unwrapped measure, and
      // setting `top` can change which lines fit. The second read sees the wrap.
      for (let pass = 0; pass < 3; pass++) {
        topPx = computeHeroPricingLineTop({
          stackTop: creditsBottom,
          heroBottom,
          lineHeight,
          containerTop,
          viewportBottom,
          viewportMargin,
          promptExtra,
        })
        line.style.top = `${topPx}px`
        line.style.bottom = 'auto'
        const rect = line.getBoundingClientRect()
        const measured = Math.max(rect.height, line.scrollHeight)
        const bottomAtRest = rect.bottom + scroll
        const overflow = bottomAtRest - (visibleBottom - viewportMargin)
        if (measured <= lineHeight + 0.5 && overflow <= 0.5) break
        lineHeight = Math.max(lineHeight, measured)
        if (overflow > 0.5) {
          topPx -= overflow
          line.style.top = `${topPx}px`
          const next = line.getBoundingClientRect()
          const nextHeight = Math.max(next.height, line.scrollHeight)
          if (
            nextHeight <= lineHeight + 0.5 &&
            next.bottom + scroll <= visibleBottom - viewportMargin + 0.5
          ) {
            break
          }
          lineHeight = Math.max(lineHeight, nextHeight)
        }
      }
      placeIcons(liveCreditsBottom, line.getBoundingClientRect().top)
    }

    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(applyPosition)
    }

    update()
    const ro = new ResizeObserver(update)
    const heroContent = hero.querySelector('.hero-content')
    const credits = container.querySelector<HTMLElement>('.credits-remaining-wrapper')
    const icons = container.querySelector<HTMLElement>('[data-testid="selected-model-icons"]')
    // The sticky navbar folds by animating its own height. The hero then slides up
    // without a size change, which a hero-only observer misses, leaving the line
    // one navbar-height too high. Watch the shell so the pin follows that move.
    const header = document.querySelector<HTMLElement>('.app-header-shell')
    ;[hero, container, line, heroContent, credits, icons, header].forEach(
      el => el && ro.observe(el)
    )

    const mo = new MutationObserver(() => {
      cancelAnimationFrame(mutationFrame)
      mutationFrame = requestAnimationFrame(update)
    })
    mo.observe(container, { childList: true, subtree: true, characterData: true })

    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    window.visualViewport?.addEventListener('resize', update)
    window.visualViewport?.addEventListener('scroll', update)
    hero.addEventListener('animationend', update)
    hero.addEventListener('transitionend', update)
    container.addEventListener('transitionend', update)
    header?.addEventListener('transitionend', update)
    document.fonts?.ready.then(update)

    return () => {
      cancelAnimationFrame(frame)
      cancelAnimationFrame(mutationFrame)
      ro.disconnect()
      mo.disconnect()
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
      window.visualViewport?.removeEventListener('resize', update)
      window.visualViewport?.removeEventListener('scroll', update)
      hero.removeEventListener('animationend', update)
      hero.removeEventListener('transitionend', update)
      container.removeEventListener('transitionend', update)
      header?.removeEventListener('transitionend', update)
    }
  }, [lineRef, enabled, layoutRevision])
}
