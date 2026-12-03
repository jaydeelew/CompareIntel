import { useLayoutEffect, type RefObject } from 'react'

import { computeSelectedModelIconShiftPx } from './computeHeroPricingLineTop'

/**
 * Parks selected-model icons one disc-height below the credits line.
 *
 * The pricing line is not positioned here. ComparisonForm portals it onto
 * `.hero-section`, and CSS anchors it with `bottom: 1rem`. That gap is the
 * hero's padding edge, so it stays put when the prompt grows, a capability
 * demo opens, or provider badges appear. An inline `top` used to pin the line
 * to the first screen; once the hero grew past that pin the blue gap under
 * the price got larger.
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
    if (!hero) return

    // Drop a stale inline pin so the stylesheet anchor wins.
    line.style.top = ''
    line.style.bottom = ''

    let frame = 0
    let mutationFrame = 0

    const placeIcons = () => {
      const credits = hero.querySelector<HTMLElement>('.credits-remaining-wrapper')
      const row = hero.querySelector<HTMLElement>('[data-testid="selected-model-icons"]')
      if (!credits || !row) return
      const discs = [...row.querySelectorAll<HTMLElement>('.selected-model-icon-inner')]
      if (discs.length === 0) return
      const rects = discs.map(disc => disc.getBoundingClientRect())
      const iconTop = Math.min(...rects.map(rect => rect.top))
      const iconBottom = Math.max(...rects.map(rect => rect.bottom))
      const delta = computeSelectedModelIconShiftPx({
        creditsBottom: credits.getBoundingClientRect().bottom,
        pricingTop: line.getBoundingClientRect().top,
        iconTop,
        iconBottom,
      })
      if (Math.abs(delta) < 0.25) return
      const previous = Number(row.dataset.iconShiftPx || '0')
      const next = previous + delta
      row.dataset.iconShiftPx = String(next)
      row.style.transform = `translateY(${next}px)`
    }

    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(placeIcons)
    }

    update()
    const ro = new ResizeObserver(update)
    const heroContent = hero.querySelector('.hero-content')
    const credits = hero.querySelector<HTMLElement>('.credits-remaining-wrapper')
    const icons = hero.querySelector<HTMLElement>('[data-testid="selected-model-icons"]')
    const header = document.querySelector<HTMLElement>('.app-header-shell')
    ;[hero, line, heroContent, credits, icons, header].forEach(el => el && ro.observe(el))

    const mo = new MutationObserver(() => {
      cancelAnimationFrame(mutationFrame)
      mutationFrame = requestAnimationFrame(update)
    })
    const usage = hero.querySelector('.hero-input-section') ?? hero
    mo.observe(usage, { childList: true, subtree: true, characterData: true })

    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    window.visualViewport?.addEventListener('resize', update)
    window.visualViewport?.addEventListener('scroll', update)
    hero.addEventListener('animationend', update)
    hero.addEventListener('transitionend', update)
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
      header?.removeEventListener('transitionend', update)
    }
  }, [lineRef, enabled, layoutRevision])
}
