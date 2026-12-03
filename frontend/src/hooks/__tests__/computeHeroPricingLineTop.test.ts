import { describe, expect, it } from 'vitest'

import {
  computeHeroPricingLineTop,
  computeSelectedModelIconShiftPx,
  computeVisibleViewportBottom,
  heroPromptExtraPx,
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

  it('keeps the default distance from the hero bottom when the prompt grows', () => {
    const lineHeight = 34
    const containerTop = 400
    const base = {
      stackTop: 500,
      heroBottom: 844,
      lineHeight,
      containerTop,
      viewportBottom: 780,
    }
    const before = computeHeroPricingLineTop(base)
    const extra = 72
    const after = computeHeroPricingLineTop({
      ...base,
      stackTop: base.stackTop + extra,
      heroBottom: base.heroBottom + extra,
      promptExtra: extra,
    })
    const distance = (heroBottom: number, top: number) =>
      heroBottom - (top + containerTop + lineHeight)
    expect(distance(base.heroBottom + extra, after)).toBeCloseTo(distance(base.heroBottom, before))
    expect(after - before).toBeCloseTo(extra)
  })

  it('does not add the prompt extra twice when the hero bottom is the pin', () => {
    const lineHeight = 20
    const top = computeHeroPricingLineTop({
      stackTop: 200,
      heroBottom: 540,
      lineHeight,
      containerTop: 50,
      viewportBottom: 800,
      promptExtra: 40,
    })
    // Hero bottom is still above the viewport, so the line stays 16px above it.
    expect(top + 50 + lineHeight).toBe(540 - HERO_PRICING_VIEWPORT_MARGIN_PX)
  })
})

describe('heroPromptExtraPx', () => {
  it('is zero at the empty prompt height', () => {
    expect(heroPromptExtraPx(48, 48)).toBe(0)
  })

  it('is the growth above the empty prompt', () => {
    expect(heroPromptExtraPx(96, 48)).toBe(48)
  })

  it('never shrinks the hero when the box is shorter than its minimum', () => {
    expect(heroPromptExtraPx(40, 48)).toBe(0)
    expect(heroPromptExtraPx(Number.NaN, 48)).toBe(0)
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

  it('does not translate the discs further down once the credits row meets the price', () => {
    // Prompt growth used to skip the clamp (lowestTop < creditsBottom) and
    // return +21, parking the 26px discs at 166, through the line at 150.
    const shift = computeSelectedModelIconShiftPx({
      creditsBottom: 140,
      pricingTop: 150,
      iconTop: 145,
      iconBottom: 171,
    })
    expect(shift).toBe(-5)
    expect(145 + shift).toBe(140)
  })

  it('keeps the one-disc offset when the pricing line moves down with the prompt', () => {
    const atRest = computeSelectedModelIconShiftPx({
      creditsBottom: 600,
      pricingTop: 800,
      iconTop: 613,
      iconBottom: 635,
    })
    const extra = 80
    const grown = computeSelectedModelIconShiftPx({
      creditsBottom: 600 + extra,
      pricingTop: 800 + extra,
      iconTop: 613 + extra,
      iconBottom: 635 + extra,
    })
    expect(grown).toBe(atRest)
    expect(613 + extra + grown).toBe(600 + extra + 22)
    expect(635 + extra + grown).toBeLessThan(800 + extra)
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
