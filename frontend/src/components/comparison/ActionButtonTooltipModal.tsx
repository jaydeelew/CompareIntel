/**
 * Modal showing tooltip content for action buttons on touch.
 * Includes "Do not show again" checkbox. Reuses DisabledButtonInfoModal styling.
 *
 * Composer sheets keep the "Got it" label and only remember dismissal on confirm.
 * Model-header sheets pass confirmLabel="Proceed", persist a checked dismissal on
 * cancel, and trap the phone Back button.
 */

import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import './DisabledButtonInfoModal.css'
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
  /** Confirm button label. Composer sheets stay "Got it"; gated actions use "Proceed". */
  confirmLabel?: string
  /**
   * When true, X, tapping outside, Escape, and Back store "Do not show again"
   * if it is checked. Confirm always stores it. The action still runs only from confirm.
   */
  persistSuppressionOnDismiss?: boolean
  /** When true, the phone Back button dismisses the sheet the same way as X. */
  cancelOnBack?: boolean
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
}) => {
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const [dontShowAgain, setDontShowAgain] = useState(false)
  const dismissRef = useRef<() => void>(() => {})
  const historyTokenRef = useRef<string | null>(null)
  const sheetMountedRef = useRef(false)
  const pointerDismissedRef = useRef(false)

  const rememberSuppression = () => {
    if (dontShowAgain) {
      setTooltipModalSuppressed(buttonId, true)
    }
  }

  const handleDismiss = () => {
    if (persistSuppressionOnDismiss) {
      rememberSuppression()
    }
    onClose()
  }

  dismissRef.current = handleDismiss

  // Closing on pointerdown and canceling that event keeps the synthetic click
  // from landing on whatever sits under the sheet (the models header toggles
  // closed when that happens). Keyboard activation still arrives as a click.
  const dismissFromPointer = (event: React.PointerEvent) => {
    event.preventDefault()
    event.stopPropagation()
    pointerDismissedRef.current = true
    handleDismiss()
  }

  const dismissFromClick = (event: React.MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    if (pointerDismissedRef.current) {
      pointerDismissedRef.current = false
      return
    }
    handleDismiss()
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
    rememberSuppression()
    onConfirm()
    onClose()
  }

  if (!isOpen) return null

  // Portal to body: hero-input-section uses transform (slideUpOnly), which traps position:fixed
  // to that subtree so bottom-sheet CSS would align to the hero, not the viewport.
  return createPortal(
    <div
      className="disabled-button-info-overlay"
      onPointerDown={event => {
        if (event.target !== event.currentTarget) return
        dismissFromPointer(event)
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
            onPointerDown={dismissFromPointer}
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
          <label className="action-tooltip-dont-show-again">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={e => setDontShowAgain(e.target.checked)}
            />
            <span>Do not show again</span>
          </label>
        </div>
        <div className="disabled-button-info-footer">
          <button
            className="disabled-button-info-button"
            data-testid="action-tooltip-modal-confirm"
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
