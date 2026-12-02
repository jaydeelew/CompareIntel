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

/**
 * Place the pricing line in the credits→hero-bottom band.
 *
 * The line is anchored to the credits line only. Showing or hiding selected-model
 * icons must not move it or change the hero height. When the band is shorter than
 * the line, anchor from the hero bottom instead of centering through the credits line.
 */
export function computeHeroPricingLineTop({
  stackTop,
  heroBottom,
  lineHeight,
  containerTop,
  viewportBottom,
  viewportMargin,
}: HeroPricingLineLayoutInput): number {
  if (viewportBottom != null) {
    const margin = viewportMargin ?? HERO_PRICING_VIEWPORT_MARGIN_PX
    const visibleBottom = Math.min(heroBottom, viewportBottom)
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
 * Positive moves the icons down. The pricing line stays where it is. When that
 * offset would run into the pricing line, the discs stop just above it.
 */
export function computeSelectedModelIconShiftPx({
  creditsBottom,
  pricingTop,
  iconTop,
  iconBottom,
}: SelectedModelIconShiftInput): number {
  const iconHeight = iconBottom - iconTop
  if (!(iconHeight > 0)) return 0
  let desiredTop = creditsBottom + iconHeight
  const lowestTop = pricingTop - iconHeight - HERO_PRICING_STACK_GAP_PX
  if (lowestTop >= creditsBottom) {
    desiredTop = Math.min(desiredTop, lowestTop)
  }
  return desiredTop - iconTop
}
