import { useLayoutEffect } from 'react'

import {
  HERO_STABLE_PHONE_WIDTH_PX,
  HERO_STABLE_VIEWPORT_VAR,
  HERO_VIEWPORT_SETTLE_FRAMES,
  INSTALLED_DISPLAY_MODE_QUERIES,
  applyHeroBrowserCard,
  applyHeroGapScale,
  browserVisibleHeightPx,
  installedVisibleHeightPx,
  isHeroTextEntryFocused,
  isInstalledDisplayMode,
  readViewportHeightSample,
  shouldMarkHeroBrowserCard,
  shouldRefreshHeroPin,
  shouldUpdateHeroStableViewport,
  viewportSamplesAgree,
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
  applyHeroGapScale(root, 1)
  const atFull = stackPastPrice(hero)
  if (atFull == null || atFull <= GAP_OVERLAP_PX) {
    applyHeroGapScale(root, null)
    return
  }

  applyHeroGapScale(root, 0)
  const atCollapsed = stackPastPrice(hero)
  if (atCollapsed == null || atCollapsed >= atFull - GAP_OVERLAP_PX) {
    applyHeroGapScale(root, null)
    return
  }

  if (atCollapsed > GAP_OVERLAP_PX) {
    applyHeroGapScale(root, 0)
    return
  }

  const raw = (0 - atCollapsed) / (atFull - atCollapsed)
  applyHeroGapScale(root, Math.min(1, Math.max(0, raw)))
}

function heroPromptExtraPx(hero: Element | null): number {
  if (!(hero instanceof HTMLElement)) return 0
  const value = parseFloat(hero.style.getPropertyValue('--hero-prompt-extra'))
  return Number.isFinite(value) ? value : 0
}

/**
 * Pin the phone hero to the visible viewport.
 *
 * `100dvh` follows Chrome's address bar, so the blue hero grew and shrank
 * while the page scrolled. `100svh` does not follow the toolbar, but on
 * Android Chrome it is taller than the area that is actually on screen when
 * the toolbar is showing. In a browser tab the pin is the minimum of that
 * svh probe, `window.innerHeight`, and `visualViewport.height`. A later
 * height-only shrink leaves it alone, including while the first frames are
 * still settling. A taller height is adopted when those three samples agree,
 * or during that settle when a short first sample corrects itself.
 *
 * An installed app has no toolbar. The first layout height is often short by
 * about one toolbar until the status bar settles, and `100svh` can stay at
 * that short value. The pin is the larger of `innerHeight` and
 * `visualViewport`, and a later layout-height change updates it. A shrink
 * while a text field is focused is the keyboard and does not update the pin.
 *
 * The gap scale is the fit of the default stack (empty composer, reserved
 * badge row) inside the pin. It is measured again when that pin changes and
 * the prompt has not grown. A taller prompt, follow-up, or Start over does
 * not measure again, so the pricing line drops below the pinned screen and
 * the page scrolls.
 *
 * `data-hero-browser-card` is set for a phone-width browser tab and cleared
 * for the installed app, for wider viewports, and on unmount. It does not
 * follow the gap scale. The flipped demo button reads it. `data-hero-compact`
 * still means only that the scale dropped below 1.
 */
export function useHeroStableViewport(): void {
  useLayoutEffect(() => {
    const root = document.documentElement
    const phoneQuery = window.matchMedia(`(max-width: ${HERO_STABLE_PHONE_WIDTH_PX}px)`)
    const portraitQuery = window.matchMedia('(orientation: portrait)')
    const displayQueries = INSTALLED_DISPLAY_MODE_QUERIES.map(query => window.matchMedia(query))
    let snapshot: ViewportSnapshot | null = null
    let pinnedHeight = 0
    let lockGeneration = 0
    let settlingFrames = HERO_VIEWPORT_SETTLE_FRAMES
    let cancelled = false

    const clearPhone = () => {
      lockGeneration += 1
      root.style.removeProperty(HERO_STABLE_VIEWPORT_VAR)
      applyHeroGapScale(root, null)
      applyHeroBrowserCard(root, false)
      snapshot = null
      pinnedHeight = 0
    }

    // Fit the default stack once the portaled pricing line is in the layout,
    // then stop. Later content resizes must not measure again.
    const lockDefaultFit = () => {
      const generation = ++lockGeneration
      let frames = 0
      const step = () => {
        if (generation !== lockGeneration || !phoneQuery.matches) return
        const hero = document.querySelector('.hero-section')
        if (!(hero instanceof HTMLElement)) return
        const price = hero.querySelector('.hero-pricing-line')
        frames += 1
        if (!(price instanceof HTMLElement) || frames < 2) {
          if (frames < 10) requestAnimationFrame(step)
          return
        }
        fitHeroGapScale(root, hero)
      }
      step()
    }

    const apply = () => {
      const installed = isInstalledDisplayMode()
      // Width and display mode, not the gap scale. A phone tab that already
      // fits still gets the browser card. An early return below must not skip this.
      applyHeroBrowserCard(root, shouldMarkHeroBrowserCard(phoneQuery.matches, installed))
      if (!phoneQuery.matches) {
        clearPhone()
        return
      }
      const sample = readViewportHeightSample()
      const nextHeight = installed
        ? installedVisibleHeightPx(sample)
        : browserVisibleHeightPx(sample)
      const next = { width: window.innerWidth, portrait: portraitQuery.matches }
      const refresh = shouldRefreshHeroPin({
        geometryChanged: shouldUpdateHeroStableViewport(snapshot, next),
        installed,
        previousHeight: pinnedHeight,
        nextHeight,
        editableFocused: isHeroTextEntryFocused(document.activeElement),
        browserSettling: settlingFrames > 0,
        browserSamplesAgree: viewportSamplesAgree(sample),
      })
      if (!refresh) return
      const firstPin = snapshot == null
      snapshot = next
      const heightChanged = nextHeight > 0 && Math.abs(nextHeight - pinnedHeight) > 1
      if (heightChanged) {
        pinnedHeight = Math.round(nextHeight)
        root.style.setProperty(HERO_STABLE_VIEWPORT_VAR, `${pinnedHeight}px`)
        // A late correction must undo a gap scale that was fit to the short pin.
        // A grown prompt keeps the scale it already has.
        if (firstPin || heroPromptExtraPx(document.querySelector('.hero-section')) <= 0.5) {
          lockDefaultFit()
        }
      } else if (firstPin) {
        lockDefaultFit()
      }
    }

    const settle = () => {
      if (cancelled || settlingFrames <= 0) return
      settlingFrames -= 1
      apply()
      if (settlingFrames > 0) requestAnimationFrame(settle)
    }

    // svh can update a frame after innerHeight. One extra sample catches that
    // without treating a later toolbar show/hide as a new viewport.
    const applySoon = () => {
      apply()
      requestAnimationFrame(() => {
        if (!cancelled) apply()
      })
    }

    apply()
    const settleHandle = requestAnimationFrame(settle)
    window.addEventListener('resize', applySoon)
    window.addEventListener('orientationchange', applySoon)
    window.addEventListener('pageshow', applySoon)
    window.visualViewport?.addEventListener('resize', applySoon)
    phoneQuery.addEventListener('change', applySoon)
    portraitQuery.addEventListener('change', applySoon)
    displayQueries.forEach(query => query.addEventListener('change', applySoon))
    return () => {
      cancelled = true
      cancelAnimationFrame(settleHandle)
      window.removeEventListener('resize', applySoon)
      window.removeEventListener('orientationchange', applySoon)
      window.removeEventListener('pageshow', applySoon)
      window.visualViewport?.removeEventListener('resize', applySoon)
      phoneQuery.removeEventListener('change', applySoon)
      portraitQuery.removeEventListener('change', applySoon)
      displayQueries.forEach(query => query.removeEventListener('change', applySoon))
      clearPhone()
    }
  }, [])
}
