import { describe, expect, it } from 'vitest'

import {
  computeHeroPricingLineTop,
  computeSelectedModelIconShiftPx,
  computeVisibleViewportBottom,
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

  it('pins a wrapped line to the visual viewport with a small margin', () => {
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

  it('keeps a two-line box inside the viewport when the credits line is already low', () => {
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

  it('stops at a clipping ancestor that ends above the viewport', () => {
    const lineHeight = 48
    const top = computeHeroPricingLineTop({
      stackTop: 400,
      heroBottom: 560,
      lineHeight,
      containerTop: 100,
      viewportBottom: 700,
    })
    expect(top + 100 + lineHeight).toBe(560 - HERO_PRICING_VIEWPORT_MARGIN_PX)
  })
})

describe('computeVisibleViewportBottom', () => {
  it('uses the visual viewport when it is already smaller than the layout viewport', () => {
    expect(
      computeVisibleViewportBottom({
        visualBottom: 700,
        innerHeight: 844,
        svh: 680,
        dvh: 700,
      })
    ).toBe(700)
  })

  it('uses svh when the dynamic units still report the large viewport', () => {
    expect(
      computeVisibleViewportBottom({
        visualBottom: 844,
        innerHeight: 844,
        svh: 700,
        dvh: 844,
      })
    ).toBe(700)
  })

  it('stays on the layout viewport when svh matches it', () => {
    expect(
      computeVisibleViewportBottom({
        visualBottom: 800,
        innerHeight: 800,
        svh: 800,
        dvh: 800,
      })
    ).toBe(800)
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
