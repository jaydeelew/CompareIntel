/** Minimum vertical gap (px) between the credits line and the pricing block. */
export const HERO_PRICING_STACK_GAP_PX = 2

/** Space kept between the pricing line's bottom edge and the visible viewport. */
export const HERO_PRICING_VIEWPORT_MARGIN_PX = 16

export interface HeroPricingLineLayoutInput {
  /**
   * Bottom of the credits line (viewport px). Selected-model icons are centered inside
   * the band below this edge and must not move it.
   */
  stackTop: number
  /** Bottom of `.hero-section` (viewport px). */
  heroBottom: number
  /** Full height of the pricing line including wrapped lines (px). */
  lineHeight: number
  /** Top of the pricing line's offset parent (viewport px). */
  containerTop: number
  /**
   * Bottom of the visual viewport (layout px). When set, the line is pinned so its
   * bottom edge stays this margin above the first screen. Omitted only by tests
   * that still check the older credits-to-hero centering.
   */
  viewportBottom?: number
  viewportMargin?: number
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
    let topInViewport = visibleBottom - margin - lineHeight
    const minTop = stackTop + HERO_PRICING_STACK_GAP_PX
    if (topInViewport < minTop) {
      // The viewport bottom is already above the credits line. Stay below that
      // line instead of jumping up onto the composer.
      topInViewport = minTop
    }
    return topInViewport - containerTop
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
