import { useLayoutEffect } from 'react'

import {
  HERO_GAP_SCALE_VAR,
  HERO_STABLE_PHONE_WIDTH_PX,
  HERO_STABLE_VIEWPORT_VAR,
  readSmallViewportHeightPx,
  shouldUpdateHeroStableViewport,
  type ViewportSnapshot,
} from './heroStableViewport'

const GAP_OVERLAP_PX = 0.5

/**
 * How far the in-flow stack extends past the pricing line's top.
 * Negative means the badges sit above the line.
 */
function stackPastPrice(hero: HTMLElement): number | null {
  const price = hero.querySelector('.hero-pricing-line')
  if (!(price instanceof HTMLElement)) return null
  const nodes = [
    hero.querySelector('.hero-content'),
    hero.querySelector('.hero-input-section'),
    hero.querySelector('.credits-remaining-wrapper'),
    hero.querySelector('[data-testid="selected-model-icons"]'),
  ].filter((node): node is HTMLElement => node instanceof HTMLElement)
  if (nodes.length === 0) return null
  const bottom = Math.max(...nodes.map(node => node.getBoundingClientRect().bottom))
  return bottom - price.getBoundingClientRect().top
}

/**
 * Shrink every phone stack gap by the same factor until the badges sit above
 * the pricing line. The hero box is already capped at the pinned viewport, so
 * this keeps the line (and its 16px gap) inside that box instead of letting
 * the stack paint through it. Scale 1 is the normal stack.
 */
function fitHeroGapScale(root: HTMLElement, hero: HTMLElement): void {
  const applyScale = (scale: number | null) => {
    if (scale == null) root.style.removeProperty(HERO_GAP_SCALE_VAR)
    else root.style.setProperty(HERO_GAP_SCALE_VAR, scale.toFixed(4))
  }

  applyScale(1)
  const atFull = stackPastPrice(hero)
  if (atFull == null || atFull <= GAP_OVERLAP_PX) {
    applyScale(null)
    return
  }

  applyScale(0)
  const atCollapsed = stackPastPrice(hero)
  if (atCollapsed == null || atCollapsed >= atFull - GAP_OVERLAP_PX) {
    applyScale(null)
    return
  }

  if (atCollapsed > GAP_OVERLAP_PX) {
    applyScale(0)
    return
  }

  const raw = (0 - atCollapsed) / (atFull - atCollapsed)
  applyScale(Math.min(1, Math.max(0, raw)))
}

/**
 * Pin the phone hero to the smallest visible height measured at load.
 *
 * `100dvh` follows Chrome's address bar, so the blue hero grew and shrank
 * while the page scrolled. `100svh` does not follow the toolbar, but on
 * Android Chrome it is taller than the area that is actually on screen when
 * the toolbar is showing. The pin is the minimum of that svh probe,
 * `window.innerHeight`, and `visualViewport.height`. Height-only resizes keep
 * the pin. A width change or an orientation change measures again.
 *
 * When the stack is taller than that box, the phone gaps scale down together
 * so the pricing line stays inside it.
 */
export function useHeroStableViewport(): void {
  useLayoutEffect(() => {
    const root = document.documentElement
    const phoneQuery = window.matchMedia(`(max-width: ${HERO_STABLE_PHONE_WIDTH_PX}px)`)
    const portraitQuery = window.matchMedia('(orientation: portrait)')
    let snapshot: ViewportSnapshot | null = null
    let observer: ResizeObserver | null = null
    // The fit writes layout, which queues a resize observation. Hold this
    // until the following frame so that observation does not fit again.
    let fitting = false
    // The pricing line is portaled on a second layout pass. Fit once more
    // on the next frame so that pass is the one we measure.
    let refitAfterPortal = true

    const heroContent = () => document.querySelector('.hero-section .hero-content')

    const clearPhone = () => {
      observer?.disconnect()
      root.style.removeProperty(HERO_STABLE_VIEWPORT_VAR)
      root.style.removeProperty(HERO_GAP_SCALE_VAR)
      snapshot = null
    }

    const fitGaps = () => {
      const hero = document.querySelector('.hero-section')
      if (!(hero instanceof HTMLElement)) return
      fitting = true
      try {
        fitHeroGapScale(root, hero)
      } finally {
        requestAnimationFrame(() => {
          fitting = false
          if (!refitAfterPortal || !phoneQuery.matches) return
          refitAfterPortal = false
          fitGaps()
        })
      }
    }

    const apply = () => {
      if (!phoneQuery.matches) {
        clearPhone()
        return
      }
      const next = { width: window.innerWidth, portrait: portraitQuery.matches }
      if (!shouldUpdateHeroStableViewport(snapshot, next)) return
      snapshot = next
      const height = readSmallViewportHeightPx()
      if (height > 0) {
        root.style.setProperty(HERO_STABLE_VIEWPORT_VAR, `${Math.round(height)}px`)
      }
      fitGaps()
    }

    observer = new ResizeObserver(() => {
      if (!phoneQuery.matches || fitting) return
      fitGaps()
    })

    apply()
    const content = heroContent()
    if (content) observer.observe(content)
    window.addEventListener('resize', apply)
    phoneQuery.addEventListener('change', apply)
    portraitQuery.addEventListener('change', apply)
    return () => {
      window.removeEventListener('resize', apply)
      phoneQuery.removeEventListener('change', apply)
      portraitQuery.removeEventListener('change', apply)
      clearPhone()
    }
  }, [])
}
