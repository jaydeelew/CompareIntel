import { describe, expect, it } from 'vitest'

import {
  applyHeroBrowserCard,
  applyHeroGapScale,
  browserCardStackOverlap,
  browserVisibleHeightPx,
  gapScaleForOverlap,
  installedVisibleHeightPx,
  isHeroTextEntryFocused,
  matchesInstalledDisplay,
  shouldMarkHeroBrowserCard,
  shouldRefreshHeroPin,
  shouldUpdateHeroStableViewport,
  viewportSamplesAgree,
  type HeroPinDecisionInput,
  type ViewportHeightSample,
} from '../heroStableViewport'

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

const browserSample = (height: number, svh = height): ViewportHeightSample => ({
  svh,
  innerHeight: height,
  visualHeight: height,
})

function decision(overrides: Partial<HeroPinDecisionInput>): HeroPinDecisionInput {
  return {
    geometryChanged: false,
    installed: false,
    previousHeight: 915,
    nextHeight: 915,
    editableFocused: false,
    browserSettling: false,
    browserSamplesAgree: false,
    ...overrides,
  }
}

describe('installedVisibleHeightPx', () => {
  it('ignores a short svh and uses the layout viewport', () => {
    expect(installedVisibleHeightPx({ svh: 855, innerHeight: 915, visualHeight: 915 })).toBe(915)
  })

  it('uses the taller of innerHeight and the visual viewport when one sample is stale', () => {
    expect(installedVisibleHeightPx({ svh: 800, innerHeight: 855, visualHeight: 915 })).toBe(915)
    expect(installedVisibleHeightPx({ svh: 800, innerHeight: 915, visualHeight: 855 })).toBe(915)
  })

  it('falls back to svh only when the layout viewport is missing', () => {
    expect(installedVisibleHeightPx({ svh: 915, innerHeight: 0, visualHeight: null })).toBe(915)
    expect(installedVisibleHeightPx({ svh: 0, innerHeight: 0, visualHeight: null })).toBe(0)
  })
})

describe('browserVisibleHeightPx', () => {
  it('keeps the toolbar-shown height when svh is the large viewport', () => {
    expect(browserVisibleHeightPx({ svh: 800, innerHeight: 724, visualHeight: 724 })).toBe(724)
  })

  it('treats agreeing samples as one viewport and a taller svh as the toolbar case', () => {
    expect(viewportSamplesAgree(browserSample(915))).toBe(true)
    expect(viewportSamplesAgree(browserSample(914.4, 915))).toBe(true)
    expect(viewportSamplesAgree({ svh: 800, innerHeight: 780, visualHeight: 780 })).toBe(false)
  })
})

describe('shouldRefreshHeroPin', () => {
  it('refreshes on a width or orientation change', () => {
    expect(shouldRefreshHeroPin(decision({ geometryChanged: true, nextHeight: 844 }))).toBe(true)
  })

  it('follows a standalone layout-height change in either direction', () => {
    expect(
      shouldRefreshHeroPin(decision({ installed: true, previousHeight: 855, nextHeight: 915 }))
    ).toBe(true)
    expect(
      shouldRefreshHeroPin(decision({ installed: true, previousHeight: 915, nextHeight: 855 }))
    ).toBe(true)
  })

  it('does not shrink a standalone hero while the keyboard is open', () => {
    expect(
      shouldRefreshHeroPin(
        decision({
          installed: true,
          previousHeight: 915,
          nextHeight: 480,
          editableFocused: true,
        })
      )
    ).toBe(false)
  })

  it('still grows a standalone hero if a text field is focused', () => {
    expect(
      shouldRefreshHeroPin(
        decision({
          installed: true,
          previousHeight: 855,
          nextHeight: 915,
          editableFocused: true,
        })
      )
    ).toBe(true)
  })

  it('adopts a taller browser height only when every sample agrees', () => {
    expect(
      shouldRefreshHeroPin(
        decision({
          previousHeight: 855,
          nextHeight: 915,
          browserSamplesAgree: true,
        })
      )
    ).toBe(true)
    expect(
      shouldRefreshHeroPin(
        decision({
          previousHeight: 724,
          nextHeight: 780,
          browserSamplesAgree: false,
        })
      )
    ).toBe(false)
  })

  it('does not shrink the browser hero on a height-only change after settle', () => {
    expect(
      shouldRefreshHeroPin(
        decision({
          previousHeight: 780,
          nextHeight: 724,
          browserSamplesAgree: true,
        })
      )
    ).toBe(false)
  })

  it('accepts a taller browser correction during the first frames', () => {
    expect(
      shouldRefreshHeroPin(
        decision({
          previousHeight: 855,
          nextHeight: 915,
          browserSettling: true,
          browserSamplesAgree: false,
        })
      )
    ).toBe(true)
  })

  it('does not shrink the browser hero during the first frames', () => {
    expect(
      shouldRefreshHeroPin(
        decision({
          previousHeight: 780,
          nextHeight: 724,
          browserSettling: true,
          browserSamplesAgree: true,
        })
      )
    ).toBe(false)
  })

  it('shrinks a browser pin taken while the address bar was hidden after a rotation', () => {
    expect(
      shouldRefreshHeroPin(
        decision({
          previousHeight: 820,
          nextHeight: 730,
          browserShrinkAllowed: true,
          browserSamplesAgree: false,
        })
      )
    ).toBe(true)
  })

  it('does not shrink that pin while a text field is focused', () => {
    expect(
      shouldRefreshHeroPin(
        decision({
          previousHeight: 820,
          nextHeight: 400,
          browserShrinkAllowed: true,
          editableFocused: true,
          browserSamplesAgree: true,
        })
      )
    ).toBe(false)
  })
})

describe('gapScaleForOverlap', () => {
  it('shrinks in proportion to how far the full stack crosses the pricing line', () => {
    // 412x730 first paint: overlap 31.41 at scale 1, -182.59 at scale 0.
    expect(gapScaleForOverlap(31.41, -182.59)?.toFixed(4)).toBe('0.8532')
    // 411x750 first paint.
    expect(gapScaleForOverlap(11.06, -202.94)?.toFixed(4)).toBe('0.9483')
  })

  it('adds the browser-tab reserve to a resting overlap', () => {
    expect(browserCardStackOverlap(-4)).toBe(36)
    const withReserve = gapScaleForOverlap(
      browserCardStackOverlap(-4),
      browserCardStackOverlap(-218)
    )
    const without = gapScaleForOverlap(-4, -218)
    expect(withReserve).not.toBeNull()
    expect(without).toBeNull()
    expect(withReserve!).toBeLessThan(1)
  })

  it('drops the scale when the stack already clears the pricing line', () => {
    expect(gapScaleForOverlap(0.5, -200)).toBeNull()
    expect(gapScaleForOverlap(-4, -200)).toBeNull()
  })

  it('collapses the scale when the closed stack still crosses the line', () => {
    expect(gapScaleForOverlap(40, 2)).toBe(0)
  })
})

describe('applyHeroGapScale', () => {
  const root = document.documentElement

  afterEach(() => {
    applyHeroGapScale(root, null)
    applyHeroBrowserCard(root, false)
  })

  it('marks the shorter phone card when the scale is below 1', () => {
    applyHeroBrowserCard(root, true)
    applyHeroGapScale(root, 0.8532)
    expect(root.style.getPropertyValue('--hero-gap-scale')).toBe('0.8532')
    expect(root.dataset.heroCompact).toBe('true')
    expect(root.dataset.heroBrowserCard).toBe('true')
  })

  it('clears the mark at full scale and when the scale is removed', () => {
    applyHeroBrowserCard(root, true)
    applyHeroGapScale(root, 0.5)
    applyHeroGapScale(root, 1)
    expect(root.dataset.heroCompact).toBeUndefined()
    expect(root.dataset.heroBrowserCard).toBe('true')
    expect(root.style.getPropertyValue('--hero-gap-scale')).toBe('1.0000')

    applyHeroGapScale(root, null)
    expect(root.style.getPropertyValue('--hero-gap-scale')).toBe('')
    expect(root.dataset.heroCompact).toBeUndefined()
    expect(root.dataset.heroBrowserCard).toBe('true')
  })
})

describe('shouldMarkHeroBrowserCard', () => {
  it('marks a phone browser tab and skips the installed app and wider layouts', () => {
    expect(shouldMarkHeroBrowserCard(true, false)).toBe(true)
    expect(shouldMarkHeroBrowserCard(true, true)).toBe(false)
    expect(shouldMarkHeroBrowserCard(false, false)).toBe(false)
    expect(shouldMarkHeroBrowserCard(false, true)).toBe(false)
  })
})

describe('applyHeroBrowserCard', () => {
  const root = document.documentElement

  afterEach(() => {
    applyHeroGapScale(root, null)
    applyHeroBrowserCard(root, false)
  })

  it('sets the browser-card mark without changing the gap scale', () => {
    applyHeroGapScale(root, 1)
    applyHeroBrowserCard(root, true)
    expect(root.dataset.heroBrowserCard).toBe('true')
    expect(root.dataset.heroCompact).toBeUndefined()
    expect(root.style.getPropertyValue('--hero-gap-scale')).toBe('1.0000')
  })

  it('clears the mark and leaves a compacted scale in place', () => {
    applyHeroGapScale(root, 0.8532)
    applyHeroBrowserCard(root, true)
    applyHeroBrowserCard(root, false)
    expect(root.dataset.heroBrowserCard).toBeUndefined()
    expect(root.dataset.heroCompact).toBe('true')
    expect(root.style.getPropertyValue('--hero-gap-scale')).toBe('0.8532')
  })
})

describe('matchesInstalledDisplay', () => {
  it('matches standalone, fullscreen, minimal-ui, and iOS navigator.standalone', () => {
    expect(matchesInstalledDisplay(query => query.includes('standalone'))).toBe(true)
    expect(matchesInstalledDisplay(query => query.includes('fullscreen'))).toBe(true)
    expect(matchesInstalledDisplay(() => false)).toBe(false)
    expect(matchesInstalledDisplay(() => false, true)).toBe(true)
  })
})

describe('isHeroTextEntryFocused', () => {
  it('is true for a textarea and a text input, false for a button', () => {
    const area = document.createElement('textarea')
    const input = document.createElement('input')
    const button = document.createElement('input')
    button.type = 'button'
    expect(isHeroTextEntryFocused(area)).toBe(true)
    expect(isHeroTextEntryFocused(input)).toBe(true)
    expect(isHeroTextEntryFocused(button)).toBe(false)
    expect(isHeroTextEntryFocused(null)).toBe(false)
  })
})
