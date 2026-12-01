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

  it('stays below the credits line when that line is already at the bottom of the screen', () => {
    const top = computeHeroPricingLineTop({
      stackTop: 620,
      heroBottom: 734,
      lineHeight: 34,
      containerTop: 0,
      viewportBottom: 640,
    })
    expect(top).toBe(622)
  })
})

describe('computeSelectedModelIconShiftPx', () => {
  it('parks the discs one disc-height below the credits line', () => {
    // Discs are 22px tall and currently 13px below the credits line.
    // They should sit 22px below it, so they move down by 9.
    const shift = computeSelectedModelIconShiftPx({
      creditsBottom: 600,
      pricingTop: 800,
      iconTop: 613,
      iconBottom: 635,
    })
    expect(shift).toBe(9)
  })

  it('returns 0 when the discs are already one height below the credits line', () => {
    const shift = computeSelectedModelIconShiftPx({
      creditsBottom: 100,
      pricingTop: 220,
      iconTop: 126,
      iconBottom: 152,
    })
    expect(shift).toBe(0)
  })

  it('stops above the pricing line when one icon height would overlap it', () => {
    const shift = computeSelectedModelIconShiftPx({
      creditsBottom: 100,
      pricingTop: 150,
      iconTop: 130,
      iconBottom: 156,
    })
    // Height 26. Preferred top is 126, but the pricing line only leaves room to 122.
    expect(shift).toBe(-8)
  })

  it('returns 0 when the discs have no height', () => {
    expect(
      computeSelectedModelIconShiftPx({
        creditsBottom: 200,
        pricingTop: 260,
        iconTop: 180,
        iconBottom: 180,
      })
    ).toBe(0)
  })
})
