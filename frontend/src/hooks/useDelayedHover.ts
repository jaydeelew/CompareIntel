import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * How long the pointer must rest on a desktop comparison action hint
 * before the bubble opens. Quick pass-overs and clicks cancel it.
 */
export const DESKTOP_ACTION_HINT_HOVER_DELAY_MS = 700

/**
 * Opens a desktop hover tooltip only after `delayMs` of continuous hover.
 * A delay of 0 leaves the caller on its existing CSS or instant hover path.
 * The pending timer is cleared on leave, on pointer down, and on unmount.
 */
export function useDelayedHover(delayMs: number, onOpen?: () => void) {
  const [open, setOpen] = useState(false)
  const timerRef = useRef<number | null>(null)
  const insideRef = useRef(false)
  const onOpenRef = useRef(onOpen)
  onOpenRef.current = onOpen

  const clearTimer = useCallback(() => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  useEffect(() => clearTimer, [clearTimer])

  const hide = useCallback(() => {
    insideRef.current = false
    clearTimer()
    setOpen(false)
  }, [clearTimer])

  const showNow = useCallback(() => {
    clearTimer()
    onOpenRef.current?.()
    setOpen(true)
  }, [clearTimer])

  const onPointerEnter = useCallback(() => {
    if (delayMs <= 0) return
    insideRef.current = true
    clearTimer()
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      if (!insideRef.current) return
      onOpenRef.current?.()
      setOpen(true)
    }, delayMs)
  }, [clearTimer, delayMs])

  const onPointerLeave = useCallback(() => {
    if (delayMs <= 0) return
    hide()
  }, [delayMs, hide])

  /** Drop a hover that has not opened yet. An already-open bubble stays up. */
  const cancelPending = useCallback(() => {
    if (delayMs <= 0) return
    clearTimer()
  }, [clearTimer, delayMs])

  const isPointerInside = useCallback(() => insideRef.current, [])

  return {
    open,
    onPointerEnter,
    onPointerLeave,
    cancelPending,
    showNow,
    hide,
    isPointerInside,
  }
}
