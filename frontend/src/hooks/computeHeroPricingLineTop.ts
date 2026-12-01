/** Minimum vertical gap (px) between the credits line and the pricing block. */
export const HERO_PRICING_STACK_GAP_PX = 2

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
}: HeroPricingLineLayoutInput): number {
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
 * Pixel delta that centers the icon discs in the fixed credits→pricing band.
 * Positive moves the icons down. The pricing line is not an input that this may change.
 * A band tighter than the icons still centers them; the gaps are then small or negative.
 */
export function computeSelectedModelIconShiftPx({
  creditsBottom,
  pricingTop,
  iconTop,
  iconBottom,
}: SelectedModelIconShiftInput): number {
  const iconHeight = iconBottom - iconTop
  const band = pricingTop - creditsBottom
  if (!(iconHeight > 0) || !(band > 0)) return 0
  const desiredTop = creditsBottom + (band - iconHeight) / 2
  return desiredTop - iconTop
}
