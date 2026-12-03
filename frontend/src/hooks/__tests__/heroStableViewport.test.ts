import { describe, expect, it } from 'vitest'

import { shouldUpdateHeroStableViewport } from '../heroStableViewport'

describe('shouldUpdateHeroStableViewport', () => {
  it('measures on the first sample', () => {
    expect(shouldUpdateHeroStableViewport(null, { width: 384, portrait: true })).toBe(true)
  })

  it('ignores a height-only change, the phone toolbar case', () => {
    const previous = { width: 384, portrait: true }
    expect(shouldUpdateHeroStableViewport(previous, { width: 384, portrait: true })).toBe(false)
  })

  it('refreshes when the width changes', () => {
    expect(
      shouldUpdateHeroStableViewport({ width: 384, portrait: true }, { width: 412, portrait: true })
    ).toBe(true)
  })

  it('refreshes when the orientation changes', () => {
    expect(
      shouldUpdateHeroStableViewport(
        { width: 384, portrait: true },
        { width: 384, portrait: false }
      )
    ).toBe(true)
  })
})
