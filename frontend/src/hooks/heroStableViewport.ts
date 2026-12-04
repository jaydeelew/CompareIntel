/** Phone widths. Above this, the hero keeps the desktop viewport min-height. */
export const HERO_STABLE_PHONE_WIDTH_PX = 480

/** Custom property holding the small viewport height captured for the phone hero. */
export const HERO_STABLE_VIEWPORT_VAR = '--hero-stable-viewport'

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

/** `100svh` in CSS pixels. This unit does not track the browser toolbar. */
export function readSmallViewportHeightPx(): number {
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:absolute;left:0;top:0;height:100svh;width:0;visibility:hidden;pointer-events:none;'
  document.documentElement.appendChild(probe)
  const height = probe.getBoundingClientRect().height
  probe.remove()
  return height
}
