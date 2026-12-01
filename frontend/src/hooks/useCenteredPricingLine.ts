import { useLayoutEffect, type RefObject } from 'react'

import {
  computeHeroPricingLineTop,
  computeSelectedModelIconShiftPx,
  HERO_PRICING_VIEWPORT_MARGIN_PX,
} from './computeHeroPricingLineTop'

let cachedSafeArea: { width: number; bottom: number } | null = null

function readSafeAreaBottom(): number {
  const width = window.innerWidth
  if (cachedSafeArea?.width === width) return cachedSafeArea.bottom
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:absolute;visibility:hidden;pointer-events:none;padding-bottom:env(safe-area-inset-bottom, 0px)'
  document.body.appendChild(probe)
  const bottom = parseFloat(getComputedStyle(probe).paddingBottom) || 0
  probe.remove()
  cachedSafeArea = { width, bottom }
  return bottom
}

/**
 * Places the hero pricing line in the band under the credits line, and centers any
 * selected-model icons inside that band.
 *
 * On phones the line is pinned to the visual viewport so its bottom edge stays on the
 * first screen, with or without icons. Icons are shifted with a transform until the
 * gap above the discs equals the gap below them. Desktop keeps the line centered
 * between the credits line and the hero bottom. The line stays absolutely positioned
 * so hero height does not change when icons appear.
 *
 * CSS alone can't reserve this band: the line's containing block is the transformed
 * `.hero-input-section`, and the hero's viewport-driven min-height sets the band size.
 * The line stays absolutely positioned so hero height is unchanged.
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

    const centerIcons = (creditsBottom: number, pricingTop: number) => {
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

      const creditsBottom = credits.getBoundingClientRect().bottom
      const heroBottom = hero.getBoundingClientRect().bottom
      const lineHeight = line.getBoundingClientRect().height
      const containerTop = container.getBoundingClientRect().top
      const pinToViewport = window.matchMedia('(max-width: 480px)').matches
      const visual = window.visualViewport
      const viewportBottom = pinToViewport
        ? visual
          ? visual.offsetTop + visual.height
          : window.innerHeight
        : undefined
      const topPx = computeHeroPricingLineTop({
        stackTop: creditsBottom,
        heroBottom,
        lineHeight,
        containerTop,
        viewportBottom,
        viewportMargin: pinToViewport
          ? HERO_PRICING_VIEWPORT_MARGIN_PX + readSafeAreaBottom()
          : undefined,
      })
      line.style.top = `${topPx}px`
      line.style.bottom = 'auto'
      centerIcons(creditsBottom, line.getBoundingClientRect().top)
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
    ;[hero, container, line, heroContent, credits, icons].forEach(el => el && ro.observe(el))

    const mo = new MutationObserver(() => {
      cancelAnimationFrame(mutationFrame)
      mutationFrame = requestAnimationFrame(update)
    })
    mo.observe(container, { childList: true, subtree: true, characterData: true })

    window.addEventListener('resize', update)
    window.visualViewport?.addEventListener('resize', update)
    window.visualViewport?.addEventListener('scroll', update)
    hero.addEventListener('animationend', update)
    hero.addEventListener('transitionend', update)
    container.addEventListener('transitionend', update)
    document.fonts?.ready.then(update)

    return () => {
      cancelAnimationFrame(frame)
      cancelAnimationFrame(mutationFrame)
      ro.disconnect()
      mo.disconnect()
      window.removeEventListener('resize', update)
      window.visualViewport?.removeEventListener('resize', update)
      window.visualViewport?.removeEventListener('scroll', update)
      hero.removeEventListener('animationend', update)
      hero.removeEventListener('transitionend', update)
      container.removeEventListener('transitionend', update)
    }
  }, [lineRef, enabled, layoutRevision])
}
