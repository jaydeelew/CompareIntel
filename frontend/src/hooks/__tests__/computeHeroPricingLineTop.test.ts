import { describe, expect, it } from 'vitest'

import {
  computeHeroPricingLineTop,
  computeSelectedModelIconShiftPx,
  HERO_PRICING_VIEWPORT_MARGIN_PX,
} from '../computeHeroPricingLineTop'

describe('computeHeroPricingLineTop', () => {
  it('centers the line when it fits in the band below the stack', () => {
    const top = computeHeroPricingLineTop({
      stackTop: 100,
      heroBottom: 500,
      lineHeight: 20,
      containerTop: 50,
    })
    // 100 + (400 - 20) / 2 = 290 viewport; relative to container: 240
    expect(top).toBe(240)
  })

  it('anchors from the hero bottom when the line is taller than the band', () => {
    const top = computeHeroPricingLineTop({
      stackTop: 460,
      heroBottom: 500,
      lineHeight: 36,
      containerTop: 50,
    })
    // band 40px, line 36px — barely fits centered, but minGap applies; 460 + (40-36)/2 = 462
    expect(top).toBe(412)
  })

  it('never places the line above the stack top', () => {
    const top = computeHeroPricingLineTop({
      stackTop: 480,
      heroBottom: 500,
      lineHeight: 48,
      containerTop: 0,
    })
    const topInViewport = top + 0
    expect(topInViewport).toBeGreaterThanOrEqual(480 + 2)
  })

  it('pins the line to the visual viewport with a small margin', () => {
    const lineHeight = 34
    const viewportBottom = 640
    const top = computeHeroPricingLineTop({
      stackTop: 480,
      heroBottom: 734,
      lineHeight,
      containerTop: 400,
      viewportBottom,
    })
    const topInViewport = top + 400
    expect(topInViewport + lineHeight).toBe(viewportBottom - HERO_PRICING_VIEWPORT_MARGIN_PX)
  })

  it('stays on screen when the credits line is already at the bottom', () => {
    const lineHeight = 34
    const viewportBottom = 640
    const top = computeHeroPricingLineTop({
      stackTop: 620,
      heroBottom: 734,
      lineHeight,
      containerTop: 0,
      viewportBottom,
    })
    expect(top + lineHeight).toBe(viewportBottom - HERO_PRICING_VIEWPORT_MARGIN_PX)
  })
})

describe('computeSelectedModelIconShiftPx', () => {
  it('centers the discs in the credits-to-pricing band', () => {
    // Band is 96px, discs are 22px tall and currently 13px below the credits line.
    // Each side should be (96 - 22) / 2 = 37, so the discs move down by 24.
    const shift = computeSelectedModelIconShiftPx({
      creditsBottom: 600,
      pricingTop: 696,
      iconTop: 613,
      iconBottom: 635,
    })
    expect(shift).toBe(24)
  })

  it('returns the remaining delta when a shift is already applied', () => {
    const shift = computeSelectedModelIconShiftPx({
      creditsBottom: 100,
      pricingTop: 148,
      iconTop: 111,
      iconBottom: 137,
    })
    // Band 48, height 26, desired top 111. Already there.
    expect(shift).toBe(0)
  })

  it('still centers when the band is tighter than a comfortable gap', () => {
    const shift = computeSelectedModelIconShiftPx({
      creditsBottom: 100,
      pricingTop: 147,
      iconTop: 112,
      iconBottom: 138,
    })
    // Band 47, height 26, desired top 110.5, currently 112, so move up 1.5.
    expect(shift).toBeCloseTo(-1.5)
  })

  it('returns 0 when there is no band to center in', () => {
    expect(
      computeSelectedModelIconShiftPx({
        creditsBottom: 200,
        pricingTop: 200,
        iconTop: 180,
        iconBottom: 200,
      })
    ).toBe(0)
  })
})
