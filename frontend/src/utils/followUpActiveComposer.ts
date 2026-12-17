/**
 * Step 7 ("Continue the Conversation") shows two composers: the hero mirror
 * above Comparison Results and the portaled composer below them. The spotlight,
 * interactive cutout, and tooltip follow whichever one the reader is actually
 * looking at.
 *
 * The bottom composer stays pinned until the step has seated it. After that,
 * a small lead is required to switch so a boundary scroll does not flicker.
 */

export type FollowUpComposerSeat = 'top' | 'bottom'

export interface ComposerViewportBox {
  top: number
  bottom: number
  left: number
  right: number
  width: number
  height: number
}

/** A composer scoring under this is not meaningfully in view. */
export const FOLLOW_UP_COMPOSER_MEANINGFUL_SCORE = 0.34

/**
 * The other composer must lead by this much before the spotlight moves.
 * Near-equal scores (both partly on screen) keep the current seat.
 */
export const FOLLOW_UP_COMPOSER_SWITCH_MARGIN = 0.12

/** Stay on the seated bottom composer until the page moves at least this far. */
export const FOLLOW_UP_COMPOSER_SEAT_SCROLL_PX = 24

const HERO_COMPOSER = '.composer-hero-mirror .composer:not(.composer-placeholder)'
const PORTALED_COMPOSER = '[data-after-results-composer-slot] .composer:not(.composer-placeholder)'
const SEAT_ATTR = 'data-tutorial-follow-up-seat'

const listeners = new Set<() => void>()

let snapshot: FollowUpComposerSeat = 'bottom'
let armed = false
let seatedScrollTop: number | null = null
let visibleSticky = true

export function subscribeFollowUpComposerSeat(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getActiveFollowUpComposerSeat(): FollowUpComposerSeat {
  return snapshot
}

/** True once the follow-up step has finished seating the bottom composer. */
export function isFollowUpComposerTrackingArmed(): boolean {
  return armed
}

export function armFollowUpComposerTracking(scrollTop: number): void {
  armed = true
  seatedScrollTop = scrollTop
}

export function resetFollowUpComposerTracking(): void {
  armed = false
  seatedScrollTop = null
  visibleSticky = true
  publishSeat('bottom')
  if (typeof document !== 'undefined') {
    document.documentElement.removeAttribute(SEAT_ATTR)
  }
}

function publishSeat(seat: FollowUpComposerSeat): void {
  const changed = seat !== snapshot
  snapshot = seat
  if (typeof document !== 'undefined') {
    const root = document.documentElement
    if (root.getAttribute(SEAT_ATTR) !== seat) root.setAttribute(SEAT_ATTR, seat)
  }
  if (changed) {
    for (const listener of listeners) listener()
  }
}

export function composerBoxFromClientRect(
  rect: Pick<DOMRect, 'top' | 'bottom' | 'left' | 'right' | 'width' | 'height'> | null
): ComposerViewportBox | null {
  if (!rect || rect.width < 2 || rect.height < 2) return null
  return {
    top: rect.top,
    bottom: rect.bottom,
    left: rect.left,
    right: rect.right,
    width: rect.width,
    height: rect.height,
  }
}

/**
 * How strongly a composer occupies the viewport.
 * Visible fraction is weighted toward the viewport center so a composer
 * parked on the edge loses to one the reader is looking at.
 */
export function scoreComposerViewportPresence(
  box: ComposerViewportBox | null,
  viewportTop: number,
  viewportHeight: number
): number {
  if (!box || box.height < 2 || box.width < 2 || viewportHeight <= 0) return 0
  const viewBottom = viewportTop + viewportHeight
  const visible = Math.min(box.bottom, viewBottom) - Math.max(box.top, viewportTop)
  if (visible <= 1) return 0
  const visibleFraction = Math.min(1, visible / box.height)
  const center = (box.top + box.bottom) / 2
  const viewCenter = viewportTop + viewportHeight / 2
  const proximity = Math.max(0, 1 - Math.abs(center - viewCenter) / (viewportHeight / 2))
  return visibleFraction * (0.55 + 0.45 * proximity)
}

/**
 * The composer the spotlight should use, or null when neither is meaningfully
 * in view. `previous` is kept when the two scores are within the switch margin.
 */
export function chooseActiveFollowUpComposer(args: {
  top: ComposerViewportBox | null
  bottom: ComposerViewportBox | null
  viewportTop: number
  viewportHeight: number
  previous: FollowUpComposerSeat | null
}): FollowUpComposerSeat | null {
  const topScore = scoreComposerViewportPresence(args.top, args.viewportTop, args.viewportHeight)
  const bottomScore = scoreComposerViewportPresence(
    args.bottom,
    args.viewportTop,
    args.viewportHeight
  )
  const topOk = topScore >= FOLLOW_UP_COMPOSER_MEANINGFUL_SCORE
  const bottomOk = bottomScore >= FOLLOW_UP_COMPOSER_MEANINGFUL_SCORE
  if (!topOk && !bottomOk) return null
  if (topOk && !bottomOk) return 'top'
  if (bottomOk && !topOk) return 'bottom'
  const previous = args.previous
  if (previous === 'top' && topScore + FOLLOW_UP_COMPOSER_SWITCH_MARGIN >= bottomScore) return 'top'
  if (previous === 'bottom' && bottomScore + FOLLOW_UP_COMPOSER_SWITCH_MARGIN >= topScore) {
    return 'bottom'
  }
  return topScore >= bottomScore ? 'top' : 'bottom'
}

function outsideGap(
  box: ComposerViewportBox | null,
  viewportTop: number,
  viewBottom: number
): number {
  if (!box || box.height < 2 || box.width < 2) return Number.POSITIVE_INFINITY
  if (box.bottom <= viewportTop + 1) return viewportTop - box.bottom
  if (box.top >= viewBottom - 1) return box.top - viewBottom
  const center = (box.top + box.bottom) / 2
  return Math.abs(center - (viewportTop + (viewBottom - viewportTop) / 2))
}

function directionForBox(
  box: ComposerViewportBox | null,
  viewportTop: number,
  viewBottom: number,
  fallback: 'up' | 'down'
): 'up' | 'down' {
  if (!box) return fallback
  if (box.bottom <= viewportTop + 1) return 'up'
  if (box.top >= viewBottom - 1) return 'down'
  const center = (box.top + box.bottom) / 2
  return center < viewportTop + (viewBottom - viewportTop) / 2 ? 'up' : 'down'
}

/**
 * Which way to send the reader when neither composer is meaningfully in view.
 * The closer composer wins. A near tie keeps the seat they just left.
 */
export function followUpScrollBackDirection(args: {
  top: ComposerViewportBox | null
  bottom: ComposerViewportBox | null
  viewportTop: number
  viewportHeight: number
  previous: FollowUpComposerSeat
}): 'up' | 'down' {
  const viewBottom = args.viewportTop + args.viewportHeight
  const topGap = outsideGap(args.top, args.viewportTop, viewBottom)
  const bottomGap = outsideGap(args.bottom, args.viewportTop, viewBottom)
  const pickTop =
    topGap < bottomGap - FOLLOW_UP_COMPOSER_SEAT_SCROLL_PX ||
    (Math.abs(topGap - bottomGap) <= FOLLOW_UP_COMPOSER_SEAT_SCROLL_PX && args.previous === 'top')
  return directionForBox(
    pickTop ? args.top : args.bottom,
    args.viewportTop,
    viewBottom,
    pickTop ? 'up' : 'down'
  )
}

export interface FollowUpComposerCue {
  seat: FollowUpComposerSeat
  /** False when the active seat is not meaningfully in the layout viewport. */
  visible: boolean
  element: HTMLElement | null
  top: HTMLElement | null
  bottom: HTMLElement | null
  scrollBack: 'up' | 'down'
}

function elementBox(el: HTMLElement | null): ComposerViewportBox | null {
  if (!el) return null
  return composerBoxFromClientRect(el.getBoundingClientRect())
}

/**
 * Resolve the live follow-up composers.
 * Until `armFollowUpComposerTracking` runs, the bottom composer stays selected
 * so the opening seat is not stolen by the hero mirror.
 */
export function readFollowUpComposerCue(scrollTop = 0): FollowUpComposerCue {
  const root = typeof document === 'undefined' ? null : document
  const top = root?.querySelector(HERO_COMPOSER) as HTMLElement | null
  const bottom = root?.querySelector(PORTALED_COMPOSER) as HTMLElement | null
  const viewportHeight = typeof window === 'undefined' ? 0 : window.innerHeight
  const topBox = elementBox(top)
  const bottomBox = elementBox(bottom)
  const heldAtSeat =
    !armed ||
    (snapshot === 'bottom' &&
      seatedScrollTop != null &&
      Math.abs(scrollTop - seatedScrollTop) <= FOLLOW_UP_COMPOSER_SEAT_SCROLL_PX &&
      scoreComposerViewportPresence(bottomBox, 0, viewportHeight) >=
        FOLLOW_UP_COMPOSER_MEANINGFUL_SCORE - 0.08)
  const choice = heldAtSeat
    ? 'bottom'
    : chooseActiveFollowUpComposer({
        top: topBox,
        bottom: bottomBox,
        viewportTop: 0,
        viewportHeight,
        previous: snapshot,
      })
  const seat: FollowUpComposerSeat = choice ?? snapshot
  const activeBox = seat === 'top' ? topBox : bottomBox
  const activeScore = scoreComposerViewportPresence(activeBox, 0, viewportHeight)
  let visible = activeScore >= FOLLOW_UP_COMPOSER_MEANINGFUL_SCORE
  if (
    !visible &&
    visibleSticky &&
    seat === snapshot &&
    activeScore >= FOLLOW_UP_COMPOSER_MEANINGFUL_SCORE - 0.08
  ) {
    visible = true
  }
  visibleSticky = visible
  publishSeat(seat)
  const element = seat === 'top' ? top : bottom
  return {
    seat,
    visible,
    element,
    top,
    bottom,
    scrollBack: followUpScrollBackDirection({
      top: topBox,
      bottom: bottomBox,
      viewportTop: 0,
      viewportHeight,
      previous: seat,
    }),
  }
}

/** Tooltip stays locked under the bottom composer. The hero mirror may flip. */
export function followUpTooltipLocksBelow(): boolean {
  return snapshot !== 'top'
}
