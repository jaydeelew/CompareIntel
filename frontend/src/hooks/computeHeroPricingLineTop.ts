/** Minimum vertical gap (px) between stacked hero meta lines and the pricing block. */
export const HERO_PRICING_STACK_GAP_PX = 2

export interface HeroPricingLineLayoutInput {
  /** Bottom of credits line and/or selected-model icon row (viewport px). */
  stackTop: number
  /** Bottom of `.hero-section` (viewport px). */
  heroBottom: number
  /** Full height of the pricing line including wrapped lines (px). */
  lineHeight: number
  /** Top of the pricing line's offset parent (viewport px). */
  containerTop: number
  /**
   * Bottom of the "N models selected" line. With `iconsTop` / `iconsBottom`, the pricing
   * line is placed so the gap under the icons matches this gap, instead of centering
   * in the leftover hero band.
   */
  creditsBottom?: number
  /** Top of the visible selected-model icon discs (viewport px). */
  iconsTop?: number
  /** Bottom of the visible selected-model icon discs (viewport px). */
  iconsBottom?: number
  /**
   * Bottom of the icon hit targets. The pricing line stays at or below this edge so
   * equal visual gaps cannot cover the icon buttons.
   */
  iconsHitBottom?: number
}

/**
 * Place the pricing line in the credits→hero-bottom band without overlapping content above.
 *
 * When selected-model icons are visible, the gap from those icons down to the pricing
 * line matches the gap from the credits line down to the icons (the lower gap is reduced;
 * the upper gap is left alone). When no icons are showing, the line stays centered in the
 * band down to the hero bottom. If that band is shorter than the line, anchor from the
 * hero bottom instead of centering through the credits line.
 */
export function computeHeroPricingLineTop({
  stackTop,
  heroBottom,
  lineHeight,
  containerTop,
  creditsBottom,
  iconsTop,
  iconsBottom,
  iconsHitBottom,
}: HeroPricingLineLayoutInput): number {
  const balanced = balancedIconGapTop({
    heroBottom,
    lineHeight,
    containerTop,
    creditsBottom,
    iconsTop,
    iconsBottom,
    iconsHitBottom,
  })
  if (balanced != null) return balanced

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

/**
 * Pricing-line top (relative to the offset parent) that equalizes the gaps around the
 * icon discs. Returns null when icons are hidden or the line cannot sit below them.
 */
function balancedIconGapTop({
  heroBottom,
  lineHeight,
  containerTop,
  creditsBottom,
  iconsTop,
  iconsBottom,
  iconsHitBottom,
}: Pick<
  HeroPricingLineLayoutInput,
  | 'heroBottom'
  | 'lineHeight'
  | 'containerTop'
  | 'creditsBottom'
  | 'iconsTop'
  | 'iconsBottom'
  | 'iconsHitBottom'
>): number | null {
  if (creditsBottom == null || iconsTop == null || iconsBottom == null) return null

  const gapAbove = iconsTop - creditsBottom
  const balancedGap = Math.max(0, gapAbove)
  const minTop = Math.max(iconsBottom, iconsHitBottom ?? iconsBottom)
  const maxTop = heroBottom - lineHeight
  if (maxTop < minTop) return null

  const topInViewport = Math.min(Math.max(iconsBottom + balancedGap, minTop), maxTop)
  return topInViewport - containerTop
}
