import { describe, expect, it } from 'vitest'

import { convertImplicitMath } from '../latex/implicitMath'

describe('hyphenated prose next to a variable is not implicit math', () => {
  it('leaves (b-term-by-term) as prose in the formatted-math reply', () => {
    const src = 'Correcting and properly expanding (b-term-by-term)):'
    expect(convertImplicitMath(src)).toBe(src)
  })

  it('leaves a spaced parenthetical of the same phrase as prose', () => {
    const src = 'Expanding ( b-term-by-term ) gives the binomial.'
    expect(convertImplicitMath(src)).toBe(src)
  })

  it('still wraps real parenthetical math', () => {
    expect(convertImplicitMath('The difference (a-b) is positive.')).toContain('\\(a-b\\)')
    expect(convertImplicitMath('Compare (a-b-c) next.')).toContain('\\(a-b-c\\)')
    expect(convertImplicitMath('The index (n-1) is the previous term.')).toContain('\\(n-1\\)')
    expect(convertImplicitMath('A square (x^2) grows quickly.')).toContain('\\(x^2\\)')
    expect(convertImplicitMath('The product (ab-c) stays an expression.')).toContain('\\(ab-c\\)')
    expect(convertImplicitMath('Keep (a-bc) as a product.')).toContain('\\(a-bc\\)')
  })

  it('still leaves an all-word hyphenated label as prose', () => {
    const src = 'Money Context (Non-Math):'
    expect(convertImplicitMath(src)).toBe(src)
  })
})
