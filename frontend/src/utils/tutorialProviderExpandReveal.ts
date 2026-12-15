import type { TutorialStep } from '../hooks/useTutorial'

import {
  getProviderDropdownByName,
  getTutorialScrollRoot,
  readVisualViewportBox,
} from './tutorialPositioning'
import { TUTORIAL_FRAME_RESIZED_EVENT, prefersReducedTutorialMotion } from './tutorialSettle'

/**
 * Mobile handoff from an expand step to the following select step.
 * The closed header stays highlighted, then the list grows, then the tour
 * moves on. Total is about a second; reduced motion keeps the highlight and
 * skips the height animation.
 */
export const TUTORIAL_PROVIDER_REVEAL_CLOSED_MS = 420
export const TUTORIAL_PROVIDER_REVEAL_EXPAND_MS = 640
export const TUTORIAL_PROVIDER_REVEAL_REDUCED_CLOSED_MS = 480
export const TUTORIAL_PROVIDER_REVEAL_REDUCED_EXPAND_MS = 200
/** Room left under a closed header so the opening list stays on screen. */
export const TUTORIAL_PROVIDER_EXPAND_RESERVE_PX = 220

export type TutorialProviderRevealPhase = 'closed' | 'expanding' | 'expanded' | 'collapsing'

export interface TutorialProviderReveal {
  provider: string
  step: TutorialStep
  direction: 'forward' | 'back'
  phase: TutorialProviderRevealPhase
}

export function providerExpandRevealTiming(reducedMotion: boolean): {
  closedMs: number
  expandMs: number
} {
  if (reducedMotion) {
    return {
      closedMs: TUTORIAL_PROVIDER_REVEAL_REDUCED_CLOSED_MS,
      expandMs: TUTORIAL_PROVIDER_REVEAL_REDUCED_EXPAND_MS,
    }
  }
  return {
    closedMs: TUTORIAL_PROVIDER_REVEAL_CLOSED_MS,
    expandMs: TUTORIAL_PROVIDER_REVEAL_EXPAND_MS,
  }
}

export function forwardExpandStepForProvider(
  step: TutorialStep | null | undefined,
  provider: string,
  firstProvider: string,
  secondProvider: string
): TutorialStep | null {
  if (!provider) return null
  if (step === 'expand-provider' && provider === firstProvider) return 'expand-provider'
  if (step === 'expand-starter-provider-2' && provider === secondProvider) {
    return 'expand-starter-provider-2'
  }
  return null
}

/** Select step → the expand step that opened that provider. */
export function reverseProviderExpandHandoff(
  from: TutorialStep | null | undefined,
  to: TutorialStep | null | undefined,
  firstProvider: string,
  secondProvider: string
): { provider: string; step: TutorialStep } | null {
  if (!from || !to) return null
  if (
    to === 'expand-provider' &&
    (from === 'select-starter-model-1' || from === 'select-models') &&
    firstProvider
  ) {
    return { provider: firstProvider, step: 'expand-provider' }
  }
  if (to === 'expand-starter-provider-2' && from === 'select-starter-model-2' && secondProvider) {
    return { provider: secondProvider, step: 'expand-starter-provider-2' }
  }
  return null
}

export function isReverseProviderExpandHandoff(
  from: TutorialStep | null | undefined,
  to: TutorialStep | null | undefined,
  firstProvider: string,
  secondProvider: string
): boolean {
  return reverseProviderExpandHandoff(from, to, firstProvider, secondProvider) != null
}

/**
 * How far to scroll so a closed provider, plus the list that is about to open,
 * stays inside the viewport. Positive scrolls content up.
 * The header wins when the expanded card is taller than the screen.
 */
export function providerExpandScrollDelta(args: {
  dropdownTop: number
  dropdownHeight: number
  reserveBelowPx: number
  viewTop: number
  viewHeight: number
  topLimit: number
  margin?: number
}): number {
  const margin = args.margin ?? 12
  const bottomLimit = args.viewTop + args.viewHeight - margin
  const neededBottom = args.dropdownTop + args.dropdownHeight + Math.max(0, args.reserveBelowPx)
  let delta = 0
  if (neededBottom > bottomLimit) delta += neededBottom - bottomLimit
  const nextTop = args.dropdownTop - delta
  if (nextTop < args.topLimit) delta -= args.topLimit - nextTop
  if (args.dropdownTop - delta < args.topLimit) {
    delta = args.dropdownTop - args.topLimit
  }
  return Math.abs(delta) < 2 ? 0 : delta
}

function revealTopLimit(viewTop: number, dropdownTop: number): number {
  const margin = 12
  let topLimit = viewTop + margin
  const tip = document.querySelector('.mobile-tutorial-tooltip, .tutorial-tooltip')
  if (!(tip instanceof HTMLElement)) return topLimit
  const box = tip.getBoundingClientRect()
  if (box.height < 2 || box.width < 2) return topLimit
  const style = getComputedStyle(tip)
  if (style.opacity === '0' || style.visibility === 'hidden' || style.display === 'none') {
    return topLimit
  }
  // The tooltip scrolls with the provider. Reserve its height above the header
  // so a later scroll that fits the opening list cannot push the card off the
  // top of a short phone. Also honor the tooltip's current offset when it is
  // already sitting above the header.
  topLimit = Math.max(topLimit, viewTop + margin + box.height + 16)
  if (box.top < dropdownTop) {
    topLimit = Math.max(topLimit, viewTop + margin + (dropdownTop - box.top))
  }
  return topLimit
}

/** Scroll the provider card so the upcoming (or growing) list stays on screen. */
export function scrollProviderDropdownForExpand(provider: string, reserveBelowPx: number): void {
  const dropdown = getProviderDropdownByName(provider)
  if (!dropdown) return
  const rect = dropdown.getBoundingClientRect()
  if (rect.height < 2 && rect.width < 2) return
  const view = readVisualViewportBox()
  const delta = providerExpandScrollDelta({
    dropdownTop: rect.top,
    dropdownHeight: rect.height,
    reserveBelowPx,
    viewTop: view.top,
    viewHeight: view.height,
    topLimit: revealTopLimit(view.top, rect.top),
  })
  if (delta === 0) return
  const root = getTutorialScrollRoot()
  const next = Math.max(0, root.getScrollTop() + delta)
  try {
    root.scrollToTop(next, 'auto')
  } catch {
    const scroller = document.scrollingElement || document.documentElement
    scroller.scrollTop = next
  }
}

function clearDropdownRevealNode(node: Element): void {
  node.removeAttribute('data-tutorial-provider-reveal')
  node.removeAttribute('data-tutorial-reveal-spotlight')
  if (node instanceof HTMLElement) {
    node.style.removeProperty('--tutorial-provider-reveal-ms')
    node.classList.remove('tutorial-provider-reveal', 'tutorial-provider-reveal--collapse')
  }
  node.querySelector('.provider-header')?.removeAttribute('data-tutorial-reveal-spotlight')
}

export function clearProviderRevealDom(): void {
  document.documentElement.removeAttribute('data-tutorial-provider-reveal')
  document.documentElement.removeAttribute('data-tutorial-provider-reveal-name')
  document.documentElement.removeAttribute('data-tutorial-provider-reveal-direction')
  document.querySelectorAll('.provider-dropdown[data-tutorial-provider-reveal]').forEach(node => {
    clearDropdownRevealNode(node)
  })
}

/**
 * Marks the provider the spotlight should frame. Adding the animation class is
 * idempotent so a later layout pass does not restart the height animation.
 * The closed forward beat pins the ring to the header. Expanding and collapsing
 * frame the whole card so the ring grows or shrinks with the list.
 */
export function applyProviderRevealDom(reveal: TutorialProviderReveal, expandMs: number): void {
  document.documentElement.setAttribute('data-tutorial-provider-reveal', reveal.phase)
  document.documentElement.setAttribute('data-tutorial-provider-reveal-name', reveal.provider)
  document.documentElement.setAttribute('data-tutorial-provider-reveal-direction', reveal.direction)

  const dropdown = getProviderDropdownByName(reveal.provider)
  document.querySelectorAll('.provider-dropdown[data-tutorial-provider-reveal]').forEach(node => {
    if (node !== dropdown) clearDropdownRevealNode(node)
  })
  if (!dropdown) {
    window.dispatchEvent(new Event(TUTORIAL_FRAME_RESIZED_EVENT))
    return
  }

  dropdown.setAttribute('data-tutorial-provider-reveal', reveal.phase)
  dropdown.classList.add('mobile-tutorial-highlight')
  const header = dropdown.querySelector('.provider-header')
  const pinHeader = reveal.direction === 'forward' && reveal.phase === 'closed'
  if (pinHeader) {
    dropdown.setAttribute('data-tutorial-reveal-spotlight', 'header')
    header?.setAttribute('data-tutorial-reveal-spotlight', 'header')
  } else {
    dropdown.removeAttribute('data-tutorial-reveal-spotlight')
    header?.removeAttribute('data-tutorial-reveal-spotlight')
  }

  const animating = reveal.phase === 'expanding' || reveal.phase === 'collapsing'
  if (animating) {
    if (!dropdown.classList.contains('tutorial-provider-reveal')) {
      dropdown.classList.add('tutorial-provider-reveal')
    }
    dropdown.classList.toggle('tutorial-provider-reveal--collapse', reveal.phase === 'collapsing')
    dropdown.style.setProperty('--tutorial-provider-reveal-ms', `${Math.max(expandMs, 1)}ms`)
  } else {
    dropdown.classList.remove('tutorial-provider-reveal', 'tutorial-provider-reveal--collapse')
    dropdown.style.removeProperty('--tutorial-provider-reveal-ms')
  }
  window.dispatchEvent(new Event(TUTORIAL_FRAME_RESIZED_EVENT))
}

export function readProviderRevealTiming(): { closedMs: number; expandMs: number } {
  return providerExpandRevealTiming(prefersReducedTutorialMotion())
}

/**
 * Resolves when the provider list animation ends. Reduced motion has no
 * animation, so it uses the short fallback. A running animation that is paused
 * (a test holding the mid-expand frame) does not end until it is resumed;
 * the longer fallback still advances the step if the animation never ends.
 */
export function watchProviderRevealAnimation(
  provider: string,
  animationName: string,
  fallbackMs: number,
  onDone: () => void
): () => void {
  let settled = false
  const wait = prefersReducedTutorialMotion() ? fallbackMs : fallbackMs + 800
  const finish = () => {
    if (settled) return
    settled = true
    document.removeEventListener('animationend', onEnd)
    window.clearTimeout(safety)
    onDone()
  }
  const onEnd = (event: Event) => {
    if ((event as AnimationEvent).animationName !== animationName) return
    const dropdown = getProviderDropdownByName(provider)
    const target = event.target
    if (!dropdown || !(target instanceof Node) || !dropdown.contains(target)) return
    finish()
  }
  document.addEventListener('animationend', onEnd)
  const safety = window.setTimeout(finish, wait)
  return () => {
    if (settled) return
    settled = true
    document.removeEventListener('animationend', onEnd)
    window.clearTimeout(safety)
  }
}
