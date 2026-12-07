/** Phone widths. Above this, the hero keeps the desktop viewport min-height. */
export const HERO_STABLE_PHONE_WIDTH_PX = 480

/** Custom property holding the small viewport height captured for the phone hero. */
export const HERO_STABLE_VIEWPORT_VAR = '--hero-stable-viewport'

/** 1 keeps the phone stack gaps. Lower values shrink them by the same factor. */
export const HERO_GAP_SCALE_VAR = '--hero-gap-scale'

export interface ViewportSnapshot {
  width: number
  portrait: boolean
}

/**
 * A phone toolbar show/hide changes only the height. Refresh the locked
 * viewport when there is no previous sample, the width changes, or the
 * orientation changes.
 */
export function shouldUpdateHeroStableViewport(
  previous: ViewportSnapshot | null,
  next: ViewportSnapshot
): boolean {
  if (previous == null) return true
  if (Math.abs(next.width - previous.width) > 1) return true
  return next.portrait !== previous.portrait
}

/**
 * Smallest positive reading. Android Chrome's `100svh` can be taller than the
 * toolbar-shown viewport; `innerHeight` and `visualViewport.height` report
 * that shorter visible height at load. Standalone has no toolbar, so the
 * three agree.
 */
export function smallestVisibleHeightPx(
  svh: number,
  innerHeight: number,
  visualHeight: number | null | undefined
): number {
  const samples = [svh, innerHeight]
  if (visualHeight != null) samples.push(visualHeight)
  const positive = samples.filter(value => Number.isFinite(value) && value > 0)
  if (positive.length === 0) return 0
  return Math.min(...positive)
}

/** Visible height at sample time: min(100svh, innerHeight, visualViewport). */
export function readSmallViewportHeightPx(): number {
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:absolute;left:0;top:0;height:100svh;width:0;visibility:hidden;pointer-events:none;'
  document.documentElement.appendChild(probe)
  const svh = probe.getBoundingClientRect().height
  probe.remove()
  return smallestVisibleHeightPx(svh, window.innerHeight, window.visualViewport?.height)
}
