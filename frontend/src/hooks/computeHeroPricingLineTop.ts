/** Minimum vertical gap (px) between the credits line and the pricing block. */
export const HERO_PRICING_STACK_GAP_PX = 2

/** Space kept between the pricing line's bottom edge and the visible viewport. */
export const HERO_PRICING_VIEWPORT_MARGIN_PX = 16

export interface HeroPricingLineLayoutInput {
  /**
   * Bottom of the credits line (viewport px). Selected-model icons sit one disc
   * below this edge. The viewport pin does not use it: a floor here used to push
   * a wrapped pricing box through the bottom of the screen.
   */
  stackTop: number
  /**
   * Lowest bottom edge the box may cross (viewport px). Pass the tighter of the
   * hero border and any `overflow: hidden` ancestor so the box is not clipped.
   */
  heroBottom: number
  /** Full height of the pricing line including every wrapped line (px). */
  lineHeight: number
  /** Top of the pricing line's offset parent (viewport px). */
  containerTop: number
  /**
   * Bottom of the visible viewport (layout px): the smaller of the visual
   * viewport, `dvh`, and `svh` when the dynamic units still report the large
   * viewport. Omitted only by tests that still check credits-to-hero centering.
   */
  viewportBottom?: number
  viewportMargin?: number
  /**
   * How many pixels the prompt box is taller than its empty height. The hero
   * grows by the same amount, and the pricing line keeps the distance from the
   * hero bottom that it has when this is 0. Zero for the default prompt.
   */
  promptExtra?: number
}

export interface VisibleViewportBottomInput {
  /** `visualViewport.offsetTop + visualViewport.height`, or `innerHeight`. */
  visualBottom: number
  innerHeight: number
  /** `100svh` in px. 0 when it could not be measured. */
  svh: number
  /** `100dvh` in px. 0 when it could not be measured. */
  dvh: number
}

/**
 * Bottom edge of the area the user can actually see.
 *
 * Mobile Chrome sometimes reports `visualViewport` and `dvh` as the large
 * viewport until the first scroll, while `svh` is already the height with the
 * address bar showing. Pinning to the large value hides a wrapped second line
 * under that bar. Once the dynamic units move, they win, so hiding the bar
 * lets the line sit 16px above the new bottom.
 */
export function computeVisibleViewportBottom({
  visualBottom,
  innerHeight,
  svh,
  dvh,
}: VisibleViewportBottomInput): number {
  let bottom = Math.min(visualBottom, innerHeight)
  if (dvh > 0) bottom = Math.min(bottom, dvh)
  const dynamicStillLarge =
    Math.abs(visualBottom - innerHeight) < 1 && (dvh <= 0 || Math.abs(dvh - innerHeight) < 1)
  if (dynamicStillLarge && svh > 0 && bottom - svh > 24) {
    bottom = svh
  }
  return bottom
}

/** Pixels the prompt box adds above its empty height. Never negative. */
export function heroPromptExtraPx(height: number, minHeight: number): number {
  if (!Number.isFinite(height) || !Number.isFinite(minHeight)) return 0
  return Math.max(0, height - minHeight)
}

/**
 * Place the pricing line in the credits→hero-bottom band.
 *
 * At the default prompt height the line is pinned to the first screen. Showing
 * or hiding selected-model icons must not move it. A taller prompt passes
 * `promptExtra` so the line keeps its distance from the grown hero bottom.
 */
export function computeHeroPricingLineTop({
  stackTop,
  heroBottom,
  lineHeight,
  containerTop,
  viewportBottom,
  viewportMargin,
  promptExtra,
}: HeroPricingLineLayoutInput): number {
  if (viewportBottom != null) {
    const margin = viewportMargin ?? HERO_PRICING_VIEWPORT_MARGIN_PX
    const extra = Math.max(0, promptExtra ?? 0)
    // At the default prompt height, pin to the first screen. A taller prompt
    // grows the hero by `extra`; allow the line to travel with that bottom
    // edge so its distance from the hero stays what it was at extra === 0.
    const visibleBottom = Math.min(heroBottom, viewportBottom + extra)
    // The whole border box — every wrapped line — ends on this edge. Do not
    // floor the top at the credits line: that floor is what pushed the second
    // line through the viewport and into overflow:hidden.
    return visibleBottom - margin - lineHeight - containerTop
  }

  const gap = heroBottom - stackTop
  const minGap = HERO_PRICING_STACK_GAP_PX

  if (gap <= minGap) {
    return stackTop + minGap - containerTop
  }

  let topInViewport: number
  if (lineHeight + minGap <= gap) {
    topInViewport = stackTop + (gap - lineHeight) / 2
  } else {
    topInViewport = heroBottom - lineHeight - minGap
    topInViewport = Math.max(topInViewport, stackTop + minGap)
  }

  return topInViewport - containerTop
}

export interface SelectedModelIconShiftInput {
  /** Bottom of the credits line (viewport px). */
  creditsBottom: number
  /** Top of the pricing line (viewport px). */
  pricingTop: number
  /** Top of the visible icon discs, including any shift already applied. */
  iconTop: number
  /** Bottom of the visible icon discs, including any shift already applied. */
  iconBottom: number
}

/**
 * Pixel delta that parks the icon discs one disc-height below the credits line.
 * Positive moves the icons down. That offset is the default gap under the
 * prompt, so a taller prompt must keep it by moving the pricing line down with
 * the hero. If the discs would still cross the pricing line, stop them at the
 * credits line instead of translating them through the price.
 */
export function computeSelectedModelIconShiftPx({
  creditsBottom,
  pricingTop,
  iconTop,
  iconBottom,
}: SelectedModelIconShiftInput): number {
  const iconHeight = iconBottom - iconTop
  if (!(iconHeight > 0)) return 0
  const preferredTop = creditsBottom + iconHeight
  const lowestTop = pricingTop - iconHeight - HERO_PRICING_STACK_GAP_PX
  const desiredTop = Math.min(preferredTop, Math.max(lowestTop, creditsBottom))
  return desiredTop - iconTop
}
