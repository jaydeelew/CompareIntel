/** Seat shared by the comparison form and the follow-up tutorial. */
export type FollowUpComposerSeat = 'top' | 'bottom'

const SEAT_ATTR = 'data-tutorial-follow-up-seat'
const listeners = new Set<() => void>()
let snapshot: FollowUpComposerSeat = 'bottom'

export function subscribeFollowUpComposerSeat(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getActiveFollowUpComposerSeat(): FollowUpComposerSeat {
  return snapshot
}

export function publishFollowUpComposerSeat(seat: FollowUpComposerSeat): void {
  const changed = seat !== snapshot
  snapshot = seat
  if (typeof document !== 'undefined') {
    const root = document.documentElement
    if (root.getAttribute(SEAT_ATTR) !== seat) root.setAttribute(SEAT_ATTR, seat)
  }
  if (changed) {
    for (const listener of listeners) listener()
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(SEAT_ATTR))
  }
}

export function clearFollowUpComposerSeatAttribute(): void {
  if (typeof document === 'undefined') return
  document.documentElement.removeAttribute(SEAT_ATTR)
}
