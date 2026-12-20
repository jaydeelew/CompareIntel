import { afterEach, describe, expect, it } from 'vitest'

import {
  armFollowUpComposerTracking,
  chooseActiveFollowUpComposer,
  composerBoxFromClientRect,
  FOLLOW_UP_COMPOSER_MEANINGFUL_SCORE,
  followUpScrollBackDirection,
  readFollowUpComposerCue,
  resetFollowUpComposerTracking,
  scoreComposerViewportPresence,
  type ComposerViewportBox,
} from '../followUpActiveComposer'

function box(top: number, height: number, width = 320): ComposerViewportBox {
  return { top, bottom: top + height, left: 16, right: 16 + width, width, height }
}

describe('scoreComposerViewportPresence', () => {
  it('is zero when the composer is fully outside the viewport', () => {
    expect(scoreComposerViewportPresence(box(-400, 120), 0, 800)).toBe(0)
    expect(scoreComposerViewportPresence(box(900, 120), 0, 800)).toBe(0)
    expect(scoreComposerViewportPresence(null, 0, 800)).toBe(0)
  })

  it('scores a centered composer higher than one parked on the edge', () => {
    const centered = scoreComposerViewportPresence(box(340, 120), 0, 800)
    const edge = scoreComposerViewportPresence(box(680, 120), 0, 800)
    expect(centered).toBeGreaterThan(edge)
    expect(centered).toBeGreaterThan(FOLLOW_UP_COMPOSER_MEANINGFUL_SCORE)
  })

  it('ignores a sliver that is not meaningfully in view', () => {
    const sliver = scoreComposerViewportPresence(box(760, 160), 0, 800)
    expect(sliver).toBeLessThan(FOLLOW_UP_COMPOSER_MEANINGFUL_SCORE)
  })
})

describe('chooseActiveFollowUpComposer', () => {
  const view = { viewportTop: 0, viewportHeight: 800 }

  it('picks the only composer that is meaningfully in view', () => {
    expect(
      chooseActiveFollowUpComposer({
        ...view,
        top: box(-500, 140),
        bottom: box(520, 140),
        previous: 'bottom',
      })
    ).toBe('bottom')
    expect(
      chooseActiveFollowUpComposer({
        ...view,
        top: box(80, 140),
        bottom: box(1100, 140),
        previous: 'bottom',
      })
    ).toBe('top')
  })

  it('returns null when neither composer is meaningfully in view', () => {
    expect(
      chooseActiveFollowUpComposer({
        ...view,
        top: box(-420, 140),
        bottom: box(1200, 140),
        previous: 'bottom',
      })
    ).toBeNull()
  })

  it('keeps the current seat when both are visible and the scores are close', () => {
    const top = box(40, 150)
    const bottom = box(220, 150)
    const first = chooseActiveFollowUpComposer({
      ...view,
      top,
      bottom,
      previous: 'bottom',
    })
    const second = chooseActiveFollowUpComposer({
      ...view,
      top,
      bottom,
      previous: first,
    })
    expect(second).toBe(first)
  })

  it('switches to the composer closer to the center once it clearly leads', () => {
    expect(
      chooseActiveFollowUpComposer({
        ...view,
        top: box(300, 140),
        bottom: box(620, 140),
        previous: 'bottom',
      })
    ).toBe('top')
    expect(
      chooseActiveFollowUpComposer({
        ...view,
        top: box(20, 140),
        bottom: box(360, 140),
        previous: 'top',
      })
    ).toBe('bottom')
  })
})

describe('followUpScrollBackDirection', () => {
  it('points at the closer off-screen composer', () => {
    expect(
      followUpScrollBackDirection({
        top: box(-800, 140),
        bottom: box(820, 140),
        viewportTop: 0,
        viewportHeight: 800,
        previous: 'bottom',
      })
    ).toBe('down')
    expect(
      followUpScrollBackDirection({
        top: box(-180, 140),
        bottom: box(1600, 140),
        viewportTop: 0,
        viewportHeight: 800,
        previous: 'bottom',
      })
    ).toBe('up')
  })

  it('keeps the previous direction when the two gaps are almost equal', () => {
    expect(
      followUpScrollBackDirection({
        top: box(-200, 140),
        bottom: box(860, 140),
        viewportTop: 0,
        viewportHeight: 800,
        previous: 'top',
      })
    ).toBe('up')
  })
})

describe('readFollowUpComposerCue', () => {
  afterEach(() => {
    resetFollowUpComposerTracking()
    document.body.replaceChildren()
  })

  function mount(top: number, bottom: number) {
    const mirror = document.createElement('div')
    mirror.className = 'composer-hero-mirror'
    const topComposer = document.createElement('div')
    topComposer.className = 'composer'
    topComposer.getBoundingClientRect = () =>
      composerBoxFromClientRect({
        top,
        bottom: top + 140,
        left: 12,
        right: 332,
        width: 320,
        height: 140,
      }) as DOMRect
    mirror.append(topComposer)

    const slot = document.createElement('div')
    slot.setAttribute('data-after-results-composer-slot', '')
    const bottomComposer = document.createElement('div')
    bottomComposer.className = 'composer'
    bottomComposer.getBoundingClientRect = () =>
      composerBoxFromClientRect({
        top: bottom,
        bottom: bottom + 140,
        left: 12,
        right: 332,
        width: 320,
        height: 140,
      }) as DOMRect
    slot.append(bottomComposer)
    document.body.append(mirror, slot)
    return { topComposer, bottomComposer }
  }

  it('keeps the bottom composer until the step has seated it', () => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
    const { bottomComposer } = mount(40, 900)
    const cue = readFollowUpComposerCue(0)
    expect(cue.seat).toBe('bottom')
    expect(cue.element).toBe(bottomComposer)
    expect(cue.visible).toBe(false)
  })

  it('stays on the bottom composer at the seated scroll even if the hero is also on screen', () => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
    const { bottomComposer } = mount(40, 520)
    armFollowUpComposerTracking(400)
    const cue = readFollowUpComposerCue(400)
    expect(cue.seat).toBe('bottom')
    expect(cue.visible).toBe(true)
    expect(cue.element).toBe(bottomComposer)
  })

  it('moves to the hero composer after the reader scrolls up to it', () => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
    const { topComposer } = mount(80, 1400)
    armFollowUpComposerTracking(900)
    const cue = readFollowUpComposerCue(40)
    expect(cue.seat).toBe('top')
    expect(cue.visible).toBe(true)
    expect(cue.element).toBe(topComposer)
    expect(document.documentElement.getAttribute('data-tutorial-follow-up-seat')).toBe('top')
  })

  it('tells the hero mirror when the seat changes', () => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
    const seats: string[] = []
    const onSeat = () => {
      seats.push(document.documentElement.getAttribute('data-tutorial-follow-up-seat') ?? '')
    }
    window.addEventListener('data-tutorial-follow-up-seat', onSeat)
    mount(80, 1400)
    armFollowUpComposerTracking(900)
    readFollowUpComposerCue(40)
    window.removeEventListener('data-tutorial-follow-up-seat', onSeat)
    expect(seats).toContain('top')
  })

  it('returns to the bottom composer when the reader scrolls back down', () => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
    mount(80, 1400)
    armFollowUpComposerTracking(900)
    expect(readFollowUpComposerCue(40).seat).toBe('top')
    document.body.replaceChildren()
    const { bottomComposer } = mount(-400, 330)
    const cue = readFollowUpComposerCue(880)
    expect(cue.seat).toBe('bottom')
    expect(cue.element).toBe(bottomComposer)
  })

  it('leaves the document alone when follow-up tracking was never armed', () => {
    const events: string[] = []
    const onSeat = () => events.push('seat')
    window.addEventListener('data-tutorial-follow-up-seat', onSeat)
    resetFollowUpComposerTracking()
    window.removeEventListener('data-tutorial-follow-up-seat', onSeat)
    expect(events).toEqual([])
    expect(document.documentElement.hasAttribute('data-tutorial-follow-up-seat')).toBe(false)
  })

  it('clears a latched hero seat when tracking resets', () => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
    mount(80, 1400)
    armFollowUpComposerTracking(900)
    expect(readFollowUpComposerCue(40).seat).toBe('top')
    resetFollowUpComposerTracking()
    expect(document.documentElement.hasAttribute('data-tutorial-follow-up-seat')).toBe(false)
  })

  it('hides the spotlight cue when the reader is between the two composers', () => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
    mount(-700, 1500)
    armFollowUpComposerTracking(900)
    const cue = readFollowUpComposerCue(500)
    expect(cue.visible).toBe(false)
    expect(cue.scrollBack === 'up' || cue.scrollBack === 'down').toBe(true)
  })
})
