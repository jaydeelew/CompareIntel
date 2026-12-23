/**
 * Modal showing tooltip content for action buttons on touch.
 * Includes "Do not show again" checkbox. Reuses DisabledButtonInfoModal styling.
 *
 * Voice and Submit keep the "Got it" label and only remember dismissal on confirm.
 * Add File, the web search Auto / On / Off modes, the model-header sheets, and
 * the response-card header sheets pass confirmLabel="Proceed", persist a checked
 * dismissal on cancel, and trap the phone Back button. Breakout passes
 * showDontShowAgain={false} so that confirm cannot be skipped.
 *
 * A press that dismisses or confirms the sheet stays on the sheet until the
 * finger lifts. The rest of that gesture (pointerup, touchend, and the
 * synthesized click) is swallowed so it cannot focus or activate whatever sits
 * underneath — the composer Submit button, or the models header.
 */

import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import './DisabledButtonInfoModal.css'
import {
  holdPointerOnSheet,
  releaseSheetFocus,
  swallowFollowThroughTap,
} from './actionTooltipGestureGuard'
import { setTooltipModalSuppressed } from './tooltipModalStorage'

export type ComposerTooltipButtonId = 'add-file' | 'voice' | 'web-search' | 'submit'

/** History state marker so the phone Back button closes this sheet instead of leaving the page. */
const ACTION_TOOLTIP_HISTORY_KEY = 'ciActionTooltipSheet'

/**
 * Pops we started ourselves (closing with X / Proceed) must not be treated as the
 * user pressing Back on a sheet that opened before that popstate arrives.
 */
let programmaticHistoryPops = 0

function dropActionTooltipHistoryEntry() {
  programmaticHistoryPops += 1
  // Decrement after every popstate listener has seen the flag. Sheet listeners
  // registered before or after this one then ignore the pop we initiated.
  window.addEventListener(
    'popstate',
    () => {
      queueMicrotask(() => {
        if (programmaticHistoryPops > 0) programmaticHistoryPops -= 1
      })
    },
    { once: true }
  )
  window.history.back()
}

interface ActionButtonTooltipModalProps {
  isOpen: boolean
  onClose: () => void
  /** Called when the confirm button is clicked — perform the button's action */
  onConfirm: () => void
  /** localStorage suffix via tooltipModalStorage. One id per tooltip. */
  buttonId: string
  title: string
  message: string
  /** Confirm button label. Voice and Submit stay "Got it"; gated actions use "Proceed". */
  confirmLabel?: string
  /**
   * When true, X, tapping outside, Escape, and Back store "Do not show again"
   * if it is checked. Confirm always stores it. The action still runs only from confirm.
   */
  persistSuppressionOnDismiss?: boolean
  /** When true, the phone Back button dismisses the sheet the same way as X. */
  cancelOnBack?: boolean
  /**
   * When false, the sheet has no "Do not show again" checkbox and never stores
   * a dismissal. Breakout uses this so an accidental tap still asks every time.
   */
  showDontShowAgain?: boolean
}

export const ActionButtonTooltipModal: React.FC<ActionButtonTooltipModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  buttonId,
  title,
  message,
  confirmLabel = 'Got it',
  persistSuppressionOnDismiss = false,
  cancelOnBack = false,
  showDontShowAgain = true,
}) => {
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  const [dontShowAgain, setDontShowAgain] = useState(false)
  const dismissRef = useRef<() => void>(() => {})
  const historyTokenRef = useRef<string | null>(null)
  const sheetMountedRef = useRef(false)
  const pointerDismissedRef = useRef(false)
  /** Finger is down on X or the backdrop. The sheet stays up until it lifts. */
  const pendingDismissRef = useRef(false)
  const confirmFromPointerRef = useRef(false)

  const rememberSuppression = () => {
    if (showDontShowAgain && dontShowAgain) {
      setTooltipModalSuppressed(buttonId, true)
    }
  }

  const handleDismiss = () => {
    const pressInProgress = pendingDismissRef.current
    pendingDismissRef.current = false
    pointerDismissedRef.current = false
    if (pressInProgress) {
      releaseSheetFocus(overlayRef.current)
      swallowFollowThroughTap()
    }
    if (persistSuppressionOnDismiss) {
      rememberSuppression()
    }
    onClose()
  }

  dismissRef.current = handleDismiss

  // Keep the sheet mounted for the whole press. Unmounting on pointerdown lets
  // the later pointerup/click land on Submit (or collapse the models header).
  const beginPointerDismiss = (event: React.PointerEvent) => {
    if (event.cancelable) event.preventDefault()
    event.stopPropagation()
    pointerDismissedRef.current = true
    pendingDismissRef.current = true
    releaseSheetFocus(overlayRef.current)
    holdPointerOnSheet(event.currentTarget, event.pointerId)
  }

  const dismissFromClick = (event: React.MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    if (pendingDismissRef.current) {
      dismissRef.current()
      return
    }
    if (pointerDismissedRef.current) {
      pointerDismissedRef.current = false
      return
    }
    releaseSheetFocus(overlayRef.current)
    handleDismiss()
  }

  const noteConfirmPointer = (event: React.PointerEvent) => {
    confirmFromPointerRef.current = true
    holdPointerOnSheet(event.currentTarget, event.pointerId)
  }

  // mousedown's default focuses the control under the finger. Cancelling it
  // keeps a lingering press from moving focus onto Submit. Click still fires.
  const keepPressOffUnderlyingControls = (event: React.MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
  }

  useEffect(() => {
    if (!isOpen) return

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissRef.current()
    }

    document.addEventListener('keydown', handleEscape)
    closeButtonRef.current?.focus()

    return () => document.removeEventListener('keydown', handleEscape)
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return

    const finishPointerDismiss = (event: Event) => {
      if (!pendingDismissRef.current) return
      if (event.cancelable) event.preventDefault()
      event.stopPropagation()
      releaseSheetFocus(overlayRef.current)
      dismissRef.current()
    }

    window.addEventListener('pointerup', finishPointerDismiss, true)
    window.addEventListener('pointercancel', finishPointerDismiss, true)
    window.addEventListener('touchend', finishPointerDismiss, { capture: true, passive: false })
    window.addEventListener('touchcancel', finishPointerDismiss, { capture: true, passive: false })

    return () => {
      window.removeEventListener('pointerup', finishPointerDismiss, true)
      window.removeEventListener('pointercancel', finishPointerDismiss, true)
      window.removeEventListener('touchend', finishPointerDismiss, true)
      window.removeEventListener('touchcancel', finishPointerDismiss, true)
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen || !cancelOnBack) return

    sheetMountedRef.current = true

    if (
      !historyTokenRef.current ||
      window.history.state?.[ACTION_TOOLTIP_HISTORY_KEY] !== historyTokenRef.current
    ) {
      const token = `${buttonId}:${Math.random().toString(36).slice(2)}`
      const prior = window.history.state
      const priorRecord =
        prior && typeof prior === 'object' ? (prior as Record<string, unknown>) : {}
      const idx = typeof priorRecord.idx === 'number' ? priorRecord.idx + 1 : undefined
      try {
        window.history.pushState(
          {
            ...priorRecord,
            ...(idx !== undefined ? { idx } : {}),
            [ACTION_TOOLTIP_HISTORY_KEY]: token,
          },
          ''
        )
        historyTokenRef.current = token
      } catch {
        // Some embedded browsers reject pushState. Back then leaves the page as usual.
        return
      }
    }

    const onPopState = () => {
      if (programmaticHistoryPops > 0) return
      historyTokenRef.current = null
      dismissRef.current()
    }
    window.addEventListener('popstate', onPopState)

    return () => {
      sheetMountedRef.current = false
      window.removeEventListener('popstate', onPopState)
      const token = historyTokenRef.current
      // StrictMode remounts this effect immediately. Wait a microtask so that
      // remount can set sheetMountedRef again and keep the history entry.
      queueMicrotask(() => {
        if (sheetMountedRef.current) return
        if (!token || historyTokenRef.current !== token) return
        if (window.history.state?.[ACTION_TOOLTIP_HISTORY_KEY] !== token) {
          historyTokenRef.current = null
          return
        }
        historyTokenRef.current = null
        dropActionTooltipHistoryEntry()
      })
    }
  }, [isOpen, cancelOnBack, buttonId])

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [isOpen])

  const handleConfirm = () => {
    const fromPointer = confirmFromPointerRef.current
    confirmFromPointerRef.current = false
    pendingDismissRef.current = false
    releaseSheetFocus(overlayRef.current)
    rememberSuppression()
    // Run the action before the follow-through guard. Add File's input.click()
    // is an untrusted click in this same turn; installing the guard first calls
    // preventDefault on it, so the file chooser never opens. The click has to
    // stay inside this handler so mobile browsers still count it as a user gesture.
    onConfirm()
    if (fromPointer) swallowFollowThroughTap()
    onClose()
  }

  if (!isOpen) return null

  // Portal to body: hero-input-section uses transform (slideUpOnly), which traps position:fixed
  // to that subtree so bottom-sheet CSS would align to the hero, not the viewport.
  return createPortal(
    <div
      ref={overlayRef}
      className="disabled-button-info-overlay"
      onPointerDown={event => {
        if (event.target !== event.currentTarget) return
        beginPointerDismiss(event)
      }}
      onMouseDown={event => {
        if (event.target !== event.currentTarget) return
        keepPressOffUnderlyingControls(event)
      }}
      onClick={event => {
        if (event.target !== event.currentTarget) return
        dismissFromClick(event)
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="action-tooltip-modal-title"
      aria-describedby="action-tooltip-modal-message"
    >
      <div
        className="disabled-button-info-modal"
        onPointerDown={e => e.stopPropagation()}
        onClick={e => e.stopPropagation()}
        onKeyDown={e => {
          if (e.key === 'Escape') handleDismiss()
        }}
      >
        <div className="disabled-button-info-header">
          <h3 id="action-tooltip-modal-title">{title}</h3>
          <button
            ref={closeButtonRef}
            className="disabled-button-info-close"
            onPointerDown={beginPointerDismiss}
            onMouseDown={keepPressOffUnderlyingControls}
            onClick={dismissFromClick}
            aria-label="Close"
            type="button"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div className="disabled-button-info-content">
          <p id="action-tooltip-modal-message">{message}</p>
          {showDontShowAgain && (
            <label className="action-tooltip-dont-show-again">
              <input
                type="checkbox"
                checked={dontShowAgain}
                onChange={e => setDontShowAgain(e.target.checked)}
              />
              <span>Do not show again</span>
            </label>
          )}
        </div>
        <div className="disabled-button-info-footer">
          <button
            className="disabled-button-info-button"
            data-testid="action-tooltip-modal-confirm"
            onPointerDown={noteConfirmPointer}
            onMouseDown={keepPressOffUnderlyingControls}
            onClick={handleConfirm}
            type="button"
            autoFocus
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
