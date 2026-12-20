/**
 * The pager-gap pass must not chase its own padding write. WebKit reports a
 * taller reply after the padding lands, and writing again on that delta moves
 * the composer for as long as the follow-up highlight is sampling.
 */
import { afterEach, describe, expect, it } from 'vitest'

import { equalizeMobilePagerGap } from '../mobilePagerGap'

function rect(partial: Partial<DOMRect>): DOMRect {
  return {
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: 0,
    height: 0,
    toJSON() {
      return {}
    },
    ...partial,
  } as DOMRect
}

function mountCard(withButton = false): HTMLElement {
  const outer = document.createElement('section')
  outer.className = 'results-section'
  const inner = document.createElement('section')
  inner.className = 'results-section results-section-tabbed'
  const conversation = document.createElement('div')
  conversation.className = 'conversation-content'
  const message = document.createElement('div')
  message.className = 'message-content'
  const pager = document.createElement('div')
  pager.className = 'results-model-pager'
  conversation.appendChild(message)
  inner.append(conversation, pager)
  if (withButton) {
    const button = document.createElement('button')
    button.className = 'best-response-button'
    button.getBoundingClientRect = () => rect({ top: 160, bottom: 190, height: 30 })
    inner.appendChild(button)
  }
  outer.appendChild(inner)
  document.body.appendChild(outer)

  const pad = () => Number.parseFloat(inner.style.paddingBottom) || 0
  // The bubble sits above the scrollport. Its height still grows after a
  // padding write, which is the WebKit chase the cache has to ignore.
  message.getBoundingClientRect = () => {
    const grown = pad() > 0
    return rect({
      height: grown ? 44 : 40,
      bottom: 40,
    })
  }
  conversation.getBoundingClientRect = () => rect({ height: 200, bottom: 100 })
  pager.getBoundingClientRect = () => rect({ top: 200, bottom: 240, height: 40 })
  outer.getBoundingClientRect = () => rect({ top: 0, bottom: 260, height: 260 })
  return inner
}

describe('equalizeMobilePagerGap', () => {
  afterEach(() => {
    document.body.replaceChildren()
  })

  it('does not write padding again when the reply height changes because of that write', () => {
    const inner = mountCard()

    equalizeMobilePagerGap(inner)
    // Gap is the scrollport edge (100) to the pager (200), not the bubble (40).
    // Anchoring on the bubble would write 140px and leave it under the buttons.
    expect(inner.style.paddingBottom).toBe('80px')

    equalizeMobilePagerGap(inner)
    expect(inner.style.paddingBottom).toBe('80px')
  })

  it('keeps the gap at the Best Response control when that control is showing', () => {
    const inner = mountCard(true)

    equalizeMobilePagerGap(inner)
    expect(inner.style.paddingBottom).toBe('')
  })

  it('does not move padding once the follow-up rings are committed', () => {
    const inner = mountCard()
    const ring = document.createElement('div')
    ring.className = 'mobile-tutorial-backdrop-follow-up-results-ring'
    document.body.appendChild(ring)

    equalizeMobilePagerGap(inner)
    expect(inner.style.paddingBottom).toBe('')
    expect(inner.parentElement?.style.paddingBottom ?? '').toBe('')
  })
})
