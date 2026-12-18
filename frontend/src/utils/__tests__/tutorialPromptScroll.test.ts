import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  TUTORIAL_PROMPT_SCROLL_ATTR,
  TUTORIAL_PROMPT_SCROLL_MS,
  animateTutorialScrollTop,
  enterPromptScrollTarget,
  tutorialStepEasesScroll,
} from '../tutorialPromptScroll'

describe('tutorial prompt scroll', () => {
  let app: HTMLDivElement
  let scrollTop: number

  beforeEach(() => {
    scrollTop = 900
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800)
    app = document.createElement('div')
    app.className = 'app'
    Object.defineProperty(app, 'scrollHeight', { configurable: true, value: 3200 })
    Object.defineProperty(app, 'clientHeight', { configurable: true, value: 700 })
    Object.defineProperty(app, 'scrollTop', {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = value
      },
    })
    document.body.appendChild(app)
  })

  afterEach(() => {
    document.body.innerHTML = ''
    document.documentElement.removeAttribute(TUTORIAL_PROMPT_SCROLL_ATTR)
    vi.restoreAllMocks()
  })

  it('keeps the visible travel inside 500–800ms', () => {
    expect(TUTORIAL_PROMPT_SCROLL_MS).toBeGreaterThanOrEqual(500)
    expect(TUTORIAL_PROMPT_SCROLL_MS).toBeLessThanOrEqual(800)
  })

  it('eases only the hero-to-provider step and the step up to the composer', () => {
    expect(tutorialStepEasesScroll('expand-provider')).toBe(true)
    expect(tutorialStepEasesScroll('enter-prompt')).toBe(true)
    expect(tutorialStepEasesScroll('expand-starter-provider-2')).toBe(false)
    expect(tutorialStepEasesScroll('enter-prompt-2')).toBe(false)
    expect(tutorialStepEasesScroll(null)).toBe(false)
  })

  it('aims the prompt step above the model list', () => {
    const target = enterPromptScrollTarget({
      rect: { top: -400, bottom: -280, height: 120 },
      tooltipHeight: 180,
      arrowSize: 10,
      viewportHeight: 800,
      preferred: 'above',
    })
    expect(target).toBeLessThan(900)
    expect(target).toBe(160)
  })

  it('eases scrollTop and blocks taps until the scroller arrives', async () => {
    const button = document.createElement('button')
    let clicks = 0
    button.addEventListener('click', () => {
      clicks += 1
    })
    document.body.appendChild(button)

    const motion = animateTutorialScrollTop(160, { durationMs: 200, reducedMotion: false })
    expect(document.documentElement.hasAttribute(TUTORIAL_PROMPT_SCROLL_ATTR)).toBe(true)

    const started = performance.now()
    let guard = 0
    while (Math.abs(scrollTop - 900) < 5 && guard < 30) {
      await new Promise(resolve => window.setTimeout(resolve, 10))
      guard += 1
    }
    const moved = Math.abs(scrollTop - 900)
    expect(moved).toBeGreaterThanOrEqual(5)
    expect(performance.now() - started).toBeLessThan(120)
    // Ease-in is still near the model list. A jump would already be at the composer.
    expect(moved / 740).toBeLessThan(0.35)

    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    const accepted = button.dispatchEvent(event)
    expect(accepted).toBe(false)
    expect(event.defaultPrevented).toBe(true)
    expect(clicks).toBe(0)

    await motion.done
    expect(scrollTop).toBe(160)
    expect(performance.now() - started).toBeGreaterThanOrEqual(180)
    expect(performance.now() - started).toBeLessThan(700)
    expect(document.documentElement.hasAttribute(TUTORIAL_PROMPT_SCROLL_ATTR)).toBe(false)

    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(clicks).toBe(1)
  })

  it('jumps and leaves taps alone when reduced motion is on', async () => {
    const motion = animateTutorialScrollTop(160, { reducedMotion: true })
    expect(scrollTop).toBe(160)
    expect(document.documentElement.hasAttribute(TUTORIAL_PROMPT_SCROLL_ATTR)).toBe(false)
    await motion.done
    expect(scrollTop).toBe(160)
  })

  it('reads prefers-reduced-motion when the caller does not override it', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(query => {
      return {
        matches: query === '(prefers-reduced-motion: reduce)',
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      } as MediaQueryList
    })
    const motion = animateTutorialScrollTop(200)
    expect(scrollTop).toBe(200)
    expect(document.documentElement.hasAttribute(TUTORIAL_PROMPT_SCROLL_ATTR)).toBe(false)
    await motion.done
  })

  it('stops moving when cancelled', async () => {
    const motion = animateTutorialScrollTop(160, { durationMs: 400, reducedMotion: false })
    await new Promise(resolve => window.setTimeout(resolve, 40))
    const mid = scrollTop
    expect(mid).toBeGreaterThan(160)
    expect(mid).toBeLessThan(900)
    motion.cancel()
    await motion.done
    expect(document.documentElement.hasAttribute(TUTORIAL_PROMPT_SCROLL_ATTR)).toBe(false)
    await new Promise(resolve => window.setTimeout(resolve, 50))
    expect(scrollTop).toBe(mid)
  })
})
