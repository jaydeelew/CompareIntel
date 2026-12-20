import { useLayoutEffect } from 'react'

import {
  HERO_STABLE_PHONE_WIDTH_PX,
  HERO_STABLE_VIEWPORT_VAR,
  HERO_VIEWPORT_SETTLE_FRAMES,
  INSTALLED_DISPLAY_MODE_QUERIES,
  applyHeroBrowserCard,
  applyHeroGapScale,
  browserCardStackOverlap,
  browserVisibleHeightPx,
  gapScaleForOverlap,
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

/**
 * How far the in-flow stack extends past the pricing line's top.
 * Negative means the badges sit above the line.
 */
const STACK_PAST_PRICE_SELECTORS = [
  '.hero-content',
  '.hero-input-section',
  '.credits-remaining-wrapper',
  '[data-testid="selected-model-icons"]',
] as const

function ownTranslateY(el: HTMLElement): number {
  const transform = getComputedStyle(el).transform
  if (!transform || transform === 'none') return 0
  try {
    return new DOMMatrixReadOnly(transform).m42
  } catch {
    return 0
  }
}

function stackNodes(hero: HTMLElement): HTMLElement[] {
  return STACK_PAST_PRICE_SELECTORS.map(selector => hero.querySelector(selector)).filter(
    (node): node is HTMLElement => node instanceof HTMLElement
  )
}

function stackPastPrice(hero: HTMLElement): number | null {
  const price = hero.querySelector('.hero-pricing-line')
  if (!(price instanceof HTMLElement)) return null
  const nodes = stackNodes(hero)
  if (nodes.length === 0) return null
  const bottom = Math.max(...nodes.map(node => node.getBoundingClientRect().bottom))
  return bottom - price.getBoundingClientRect().top
}

/**
 * Overlap of the resting stack, then the browser-tab reserve.
 * Entrance translates on `.hero-content` and `.hero-input-section`, and the
 * badge row's own shift, are removed first so a frame mid-animation and a
 * refit after the animation produce the same number.
 */
function browserCardStackPastPrice(hero: HTMLElement): number | null {
  const price = hero.querySelector('.hero-pricing-line')
  if (!(price instanceof HTMLElement)) return null
  const nodes = stackNodes(hero)
  if (nodes.length === 0) return null
  const content = hero.querySelector('.hero-content')
  const input = hero.querySelector('.hero-input-section')
  const contentTy = content instanceof HTMLElement ? ownTranslateY(content) : 0
  const inputTy = input instanceof HTMLElement ? ownTranslateY(input) : 0
  const bottom = Math.max(
    ...nodes.map(node => {
      let y = node.getBoundingClientRect().bottom
      if (content instanceof HTMLElement && (node === content || content.contains(node))) {
        y -= contentTy
      }
      if (
        input instanceof HTMLElement &&
        node !== content &&
        (node === input || input.contains(node))
      ) {
        y -= inputTy
      }
      if (node.matches('[data-testid="selected-model-icons"]')) y -= ownTranslateY(node)
      return y
    })
  )
  return browserCardStackOverlap(bottom - price.getBoundingClientRect().top)
}

/**
 * Shrink every phone stack gap by the same factor until the badges sit above
 * the pricing line. The hero box is already capped at the pinned viewport, so
 * this keeps the line (and its 16px gap) inside that box instead of letting
 * the stack paint through it. Scale 1 is the normal stack.
 *
 * A browser tab fits the resting stack plus a fixed reserve, so the result
 * does not depend on entrance-animation progress. An installed app keeps the
 * live measurement.
 */
function fitHeroGapScale(root: HTMLElement, hero: HTMLElement, browserCard: boolean): void {
  const measure = () => (browserCard ? browserCardStackPastPrice(hero) : stackPastPrice(hero))
  applyHeroGapScale(root, 1)
  const atFull = measure()
  if (atFull == null) {
    applyHeroGapScale(root, null)
    return
  }

  applyHeroGapScale(root, 0)
  const atCollapsed = measure()
  if (atCollapsed == null) {
    applyHeroGapScale(root, null)
    return
  }

  applyHeroGapScale(root, gapScaleForOverlap(atFull, atCollapsed))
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
 * still settling, unless the viewport has left phone width since the pin
 * (a rotation through landscape). That return can pin the hidden address-bar
 * height, and the following shorter sample fits the visible area. A taller
 * height is adopted when those three samples agree, or during that settle
 * when a short first sample corrects itself.
 *
 * An installed app has no toolbar. The first layout height is often short by
 * about one toolbar until the status bar settles, and `100svh` can stay at
 * that short value. The pin is the larger of `innerHeight` and
 * `visualViewport`, and a later layout-height change updates it. A shrink
 * while a text field is focused is the keyboard and does not update the pin.
 *
 * The gap scale is the fit of the default stack (empty composer, reserved
 * badge row) inside the pin. A browser tab fits the resting stack plus a
 * fixed reserve, so the first load and a rotation back to portrait share one
 * scale instead of whichever frame the entrance animation happened to be on.
 * An installed app measures the live stack. The scale is measured again when
 * the pin changes and the prompt has not grown. A taller prompt, follow-up,
 * or Start over does not measure again, so the pricing line drops below the
 * pinned screen and the page scrolls.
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
    // Set when the viewport leaves phone width. Cleared once a shorter pin has
    // been adopted and svh, innerHeight, and visualViewport agree, so a later
    // toolbar show does not keep shrinking the hero.
    let browserShrinkAllowed = false
    let browserShrinkLanded = false
    let cancelled = false

    const clearPhone = () => {
      lockGeneration += 1
      // Leaving phone width drops the pin. The next portrait sample may be the
      // hidden address bar, so a later shorter height is allowed to correct it.
      if (pinnedHeight > 0) {
        browserShrinkAllowed = true
        browserShrinkLanded = false
      }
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
        fitHeroGapScale(
          root,
          hero,
          shouldMarkHeroBrowserCard(phoneQuery.matches, isInstalledDisplayMode())
        )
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
      const samplesAgree = viewportSamplesAgree(sample)
      const refresh = shouldRefreshHeroPin({
        geometryChanged: shouldUpdateHeroStableViewport(snapshot, next),
        installed,
        previousHeight: pinnedHeight,
        nextHeight,
        editableFocused: isHeroTextEntryFocused(document.activeElement),
        browserSettling: settlingFrames > 0,
        browserSamplesAgree: samplesAgree,
        browserShrinkAllowed,
      })
      if (refresh) {
        const shrinking =
          !installed && pinnedHeight > 0 && nextHeight > 0 && nextHeight < pinnedHeight - 1
        const firstPin = snapshot == null
        snapshot = next
        const heightChanged = nextHeight > 0 && Math.abs(nextHeight - pinnedHeight) > 1
        if (heightChanged) {
          pinnedHeight = Math.round(nextHeight)
          root.style.setProperty(HERO_STABLE_VIEWPORT_VAR, `${pinnedHeight}px`)
          if (shrinking) browserShrinkLanded = true
          // A late correction must undo a gap scale that was fit to the short pin.
          // A grown prompt keeps the scale it already has.
          if (firstPin || heroPromptExtraPx(document.querySelector('.hero-section')) <= 0.5) {
            lockDefaultFit()
          }
        } else if (firstPin) {
          lockDefaultFit()
        }
      }
      // A shrink can land before the three height samples agree. Drop the
      // allowance on the agreeing frame, including when the pin is unchanged.
      if (
        !installed &&
        browserShrinkAllowed &&
        browserShrinkLanded &&
        samplesAgree &&
        Math.abs(nextHeight - pinnedHeight) <= 1
      ) {
        browserShrinkAllowed = false
        browserShrinkLanded = false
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
