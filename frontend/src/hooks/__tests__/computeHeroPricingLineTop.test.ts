import { describe, expect, it } from 'vitest'

import { computeHeroPricingLineTop } from '../computeHeroPricingLineTop'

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

  it('matches the gap below the icons to the gap above them', () => {
    const top = computeHeroPricingLineTop({
      stackTop: 140,
      heroBottom: 500,
      lineHeight: 20,
      containerTop: 50,
      creditsBottom: 100,
      iconsTop: 112,
      iconsBottom: 134,
      iconsHitBottom: 140,
    })
    // Gap above discs is 12px. Pricing top in the viewport is 134 + 12 = 146,
    // which is still below the 140px hit target. Relative to the container: 96.
    expect(top).toBe(96)
  })

  it('keeps the pricing line below the icon hit targets when the visual gap is smaller', () => {
    const top = computeHeroPricingLineTop({
      stackTop: 150,
      heroBottom: 500,
      lineHeight: 20,
      containerTop: 0,
      creditsBottom: 100,
      iconsTop: 104,
      iconsBottom: 126,
      iconsHitBottom: 150,
    })
    // Visual gap above is 4px, which would put the line at 130 and cover the buttons.
    expect(top).toBe(150)
  })

  it('does not use a negative gap when the icons overlap the credits line', () => {
    const top = computeHeroPricingLineTop({
      stackTop: 140,
      heroBottom: 500,
      lineHeight: 20,
      containerTop: 0,
      creditsBottom: 120,
      iconsTop: 110,
      iconsBottom: 132,
      iconsHitBottom: 140,
    })
    expect(top).toBe(140)
  })

  it('keeps a balanced line inside the hero when the equal gap would overflow', () => {
    const top = computeHeroPricingLineTop({
      stackTop: 230,
      heroBottom: 360,
      lineHeight: 40,
      containerTop: 0,
      creditsBottom: 100,
      iconsTop: 200,
      iconsBottom: 230,
      iconsHitBottom: 230,
    })
    // Equal gap would start the line at 330; the hero only allows 320.
    expect(top).toBe(320)
  })

  it('falls back to centering when the line cannot sit below the icons', () => {
    const top = computeHeroPricingLineTop({
      stackTop: 480,
      heroBottom: 500,
      lineHeight: 40,
      containerTop: 0,
      creditsBottom: 450,
      iconsTop: 460,
      iconsBottom: 480,
      iconsHitBottom: 480,
    })
    // Band is 20px and the line is 40px, so the short-band rule applies.
    expect(top).toBeGreaterThanOrEqual(482)
  })
})
