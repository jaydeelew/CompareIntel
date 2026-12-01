import { useLayoutEffect, type RefObject } from 'react'

import {
  computeHeroPricingLineTop,
  computeSelectedModelIconShiftPx,
} from './computeHeroPricingLineTop'

/**
 * Places the hero pricing line in the band under the credits line, and centers any
 * selected-model icons inside that band.
 *
 * The pricing line is anchored to the credits line only, so it stays put when icons
 * appear or disappear and the hero height does not change. Icons are shifted with a
 * transform (they are already absolutely positioned) until the gap above the discs
 * equals the gap below them.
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
      const topPx = computeHeroPricingLineTop({
        stackTop: creditsBottom,
        heroBottom,
        lineHeight,
        containerTop,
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
      hero.removeEventListener('animationend', update)
      hero.removeEventListener('transitionend', update)
      container.removeEventListener('transitionend', update)
    }
  }, [lineRef, enabled, layoutRevision])
}
