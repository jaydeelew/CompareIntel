import {
  applyTutorialScrollTop,
  getTutorialScrollMax,
  getTutorialScrollRoot,
  scrollDeltaToFitTooltip,
  TUTORIAL_FRAME_OUTSET_PX,
  tutorialCenteredScrollTop,
} from './tutorialPositioning'
import { prefersReducedTutorialMotion } from './tutorialSettle'

/** Visible travel for step 1 (down to Select Models) and step 5 (up to the prompt). */
export const TUTORIAL_PROMPT_SCROLL_MS = 680

/**
 * Step 1 eases from the hero down to the first provider. Step 5 eases from the
 * model list up to the composer. Phone and desktop share this; other steps jump.
 */
export function tutorialStepEasesScroll(step: string | null | undefined): boolean {
  return step === 'expand-provider' || step === 'enter-prompt'
}

/** Set on `<html>` while that travel is running. Taps are swallowed until it clears. */
export const TUTORIAL_PROMPT_SCROLL_ATTR = 'data-tutorial-prompt-scrolling'

const BLOCKED_EVENTS = [
  'pointerdown',
  'pointerup',
  'pointercancel',
  'mousedown',
  'mouseup',
  'click',
  'auxclick',
  'dblclick',
  'touchstart',
  'touchend',
  'touchmove',
  'touchcancel',
  'wheel',
] as const

export interface PromptScrollRect {
  top: number
  bottom: number
  height: number
}

/**
 * Where the prompt step seats the composer: centered, then nudged so the
 * tooltip fits. Matches the instant path's final offset.
 */
export function enterPromptScrollTarget(args: {
  rect: PromptScrollRect
  tooltipHeight: number
  arrowSize: number
  viewportHeight: number
  preferred: 'above' | 'below'
}): number {
  const from = getTutorialScrollRoot().getScrollTop()
  const centered = tutorialCenteredScrollTop(args.rect)
  const shift = centered - from
  const nudge = scrollDeltaToFitTooltip({
    frameTop: args.rect.top - shift - TUTORIAL_FRAME_OUTSET_PX,
    frameBottom: args.rect.bottom - shift + TUTORIAL_FRAME_OUTSET_PX,
    tooltipHeight: args.tooltipHeight,
    arrowSize: args.arrowSize,
    viewportHeight: args.viewportHeight,
    preferred: args.preferred,
  })
  return Math.max(0, Math.min(centered + nudge, getTutorialScrollMax()))
}

function easeInOut(t: number): number {
  const x = Math.min(1, Math.max(0, t))
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

function blockTutorialScrollInput(): () => void {
  const stop = (event: Event) => {
    event.preventDefault()
    event.stopPropagation()
  }
  for (const type of BLOCKED_EVENTS) {
    window.addEventListener(type, stop, { capture: true, passive: false })
  }
  document.documentElement.setAttribute(TUTORIAL_PROMPT_SCROLL_ATTR, '')
  return () => {
    for (const type of BLOCKED_EVENTS) {
      window.removeEventListener(type, stop, true)
    }
    document.documentElement.removeAttribute(TUTORIAL_PROMPT_SCROLL_ATTR)
  }
}

export interface TutorialScrollMotion {
  done: Promise<void>
  cancel: () => void
}

export interface AnimateTutorialScrollOptions {
  durationMs?: number
  reducedMotion?: boolean
}

/**
 * Move the real page scroller to `targetTop`. A short distance, or
 * `prefers-reduced-motion`, jumps. Otherwise `scrollTop` eases in and out
 * and pointer events are dropped until the scroller is at the target.
 */
export function animateTutorialScrollTop(
  targetTop: number,
  options?: AnimateTutorialScrollOptions
): TutorialScrollMotion {
  const from = getTutorialScrollRoot().getScrollTop()
  const to = Math.max(0, Math.min(targetTop, getTutorialScrollMax()))
  const distance = Math.abs(to - from)
  let settled = false
  let timer: number | null = null
  let unblock: (() => void) | null = null
  let resolveDone: () => void = () => {}

  const finish = () => {
    if (settled) return
    settled = true
    if (timer != null) {
      window.clearInterval(timer)
      timer = null
    }
    unblock?.()
    unblock = null
    resolveDone()
  }

  const done = new Promise<void>(resolve => {
    resolveDone = resolve
  })

  const reduced = options?.reducedMotion ?? prefersReducedTutorialMotion()
  if (distance < 24 || reduced) {
    if (distance >= 1) applyTutorialScrollTop(to)
    finish()
    return { done, cancel: finish }
  }

  unblock = blockTutorialScrollInput()
  const duration = options?.durationMs ?? TUTORIAL_PROMPT_SCROLL_MS
  const start = performance.now()
  const step = () => {
    if (settled) return
    const t = Math.min(1, (performance.now() - start) / duration)
    applyTutorialScrollTop(from + (to - from) * easeInOut(t))
    if (t >= 1) {
      applyTutorialScrollTop(to)
      finish()
    }
  }
  step()
  timer = window.setInterval(step, 16)

  return { done, cancel: finish }
}
