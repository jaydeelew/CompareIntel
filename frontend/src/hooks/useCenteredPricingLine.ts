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
 * Pins the hero pricing line to the bottom of the first screen, and parks any
 * selected-model icons one disc-height below the credits line.
 *
 * The line uses the visual viewport (plus the safe-area inset) so it stays fully
 * visible with or without icons. Icons are shifted with a transform and do not
 * change that position. The line stays absolutely positioned so hero height does
 * not change when icons appear.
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

      const creditsBottom = credits.getBoundingClientRect().bottom
      const bounds = (selector: string) => {
        const rects = [...container.querySelectorAll<HTMLElement>(selector)].map(el =>
          el.getBoundingClientRect()
        )
        if (rects.length === 0) return 0
        return (
          Math.max(...rects.map(rect => rect.bottom)) - Math.min(...rects.map(rect => rect.top))
        )
      }
      const iconHeight = bounds('.selected-model-icon-inner')
      const buttonHeight = bounds('.selected-model-icon-button')
      // The hit target is taller than the visible disc and hangs past it.
      const buttonExtension = Math.max(0, (buttonHeight - iconHeight) / 2)
      // Keep a slot for the icons under the credits line so a short window does
      // not pull the pricing line up onto the composer.
      const stackTop =
        iconHeight > 0 ? creditsBottom + iconHeight * 2 + buttonExtension : creditsBottom
      const heroBottom = hero.getBoundingClientRect().bottom
      const lineHeight = line.getBoundingClientRect().height
      const containerTop = container.getBoundingClientRect().top
      const visual = window.visualViewport
      const viewportBottom = visual ? visual.offsetTop + visual.height : window.innerHeight
      const topPx = computeHeroPricingLineTop({
        stackTop,
        heroBottom,
        lineHeight,
        containerTop,
        viewportBottom,
        viewportMargin: HERO_PRICING_VIEWPORT_MARGIN_PX + readSafeAreaBottom(),
      })
      line.style.top = `${topPx}px`
      line.style.bottom = 'auto'
      placeIcons(creditsBottom, line.getBoundingClientRect().top)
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
