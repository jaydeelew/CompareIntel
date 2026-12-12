/**
 * After a touch sheet closes, the browser can still deliver pointerup, touchend,
 * and a synthesized click to whatever is now under the finger. This guard
 * swallows that tail so Submit (or the models header) does not receive it.
 * A later pointerdown is a new tap and is left alone.
 */

const FOLLOW_THROUGH_MS = 800

const FOLLOW_THROUGH_EVENTS = [
  'pointerup',
  'pointercancel',
  'touchend',
  'touchcancel',
  'mousedown',
  'mouseup',
  'click',
] as const

let finishFollowThrough: (() => void) | null = null

/** Drops a gesture guard left by a sheet that has already closed. */
export function releaseActionTooltipGestureGuard(): void {
  finishFollowThrough?.()
}

/** Ignore the rest of the press that just closed or confirmed the sheet. */
export function swallowFollowThroughTap(): void {
  releaseActionTooltipGestureGuard()

  let finished = false

  const finish = () => {
    if (finished) return
    finished = true
    if (finishFollowThrough === finish) finishFollowThrough = null
    window.clearTimeout(timer)
    window.removeEventListener('pointerdown', onNewPress, true)
    for (const type of FOLLOW_THROUGH_EVENTS) {
      window.removeEventListener(type, onFollow, true)
    }
  }

  const onNewPress = () => {
    finish()
  }

  const onFollow = (event: Event) => {
    if (event.cancelable) event.preventDefault()
    event.stopPropagation()
    // A synthesized click focuses the button it lands on. Undo that so Submit
    // does not keep the focus ring after the sheet is gone.
    if (event.target instanceof HTMLButtonElement && document.activeElement === event.target) {
      event.target.blur()
    }
  }

  finishFollowThrough = finish
  window.addEventListener('pointerdown', onNewPress, true)
  for (const type of FOLLOW_THROUGH_EVENTS) {
    window.addEventListener(type, onFollow, { capture: true, passive: false })
  }
  const timer = window.setTimeout(finish, FOLLOW_THROUGH_MS)
}

export function releaseSheetFocus(root: HTMLElement | null) {
  const active = document.activeElement
  if (!(active instanceof HTMLElement)) return
  if (!root || root.contains(active)) active.blur()
}

export function holdPointerOnSheet(node: EventTarget | null, pointerId: number) {
  if (!(node instanceof Element) || typeof node.setPointerCapture !== 'function') return
  try {
    node.setPointerCapture(pointerId)
  } catch {
    // Some browsers reject capture on a button. The overlay still covers the page.
  }
}
