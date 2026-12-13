/**
 * One response-card header action.
 * Touch opens the same Proceed sheet as Clear all selections and runs the
 * action only from Proceed. Desktop keeps an immediate click. The five
 * response-card header hints wait for a sustained hover and show text only.
 * Per-message copy hints still use an immediate hover bubble with
 * "Do not show again".
 */

import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react'

import { useResponsive } from '../../hooks'
import { DESKTOP_ACTION_HINT_HOVER_DELAY_MS } from '../../hooks/useDelayedHover'
import { StyledTooltip } from '../shared'

import { ActionButtonTooltipModal } from './ActionButtonTooltipModal'
import { DismissibleHoverTooltip } from './DismissibleHoverTooltip'
import {
  BREAKOUT_HINT_KEY,
  COPY_FORMATTED_HINT_KEY,
  COPY_RAW_HINT_KEY,
  HIDE_OTHERS_HINT_KEY,
  HIDE_RESULT_HINT_KEY,
  type ResponseCardActionHint,
} from './responseCardActionHints'
import { getTooltipModalSuppressed } from './tooltipModalStorage'

/** Desktop hover for these hints is delayed and never reads or writes suppression. */
const PLAIN_DESKTOP_HINT_KEYS = new Set([
  COPY_FORMATTED_HINT_KEY,
  COPY_RAW_HINT_KEY,
  HIDE_OTHERS_HINT_KEY,
  HIDE_RESULT_HINT_KEY,
  BREAKOUT_HINT_KEY,
])

const SYNTHESIZED_CLICK_MS = 500

interface ResultCardHeaderButtonProps {
  hint: ResponseCardActionHint
  ariaLabel: string
  className: string
  disabled?: boolean
  onAction: () => void
  testId?: string
  /**
   * DOM id for the desktop hint. Defaults to hint.tooltipId.
   * Message rows pass a per-bubble id so follow-ups do not share one id.
   */
  tooltipId?: string
  children: ReactNode
}

export function ResultCardHeaderButton({
  hint,
  ariaLabel,
  className,
  disabled = false,
  onAction,
  testId,
  tooltipId,
  children,
}: ResultCardHeaderButtonProps) {
  const { useModalForTooltips } = useResponsive()
  const [open, setOpen] = useState(false)
  const ignoreClickRef = useRef(false)
  const ignoreTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (ignoreTimerRef.current != null) window.clearTimeout(ignoreTimerRef.current)
    }
  }, [])

  const activate = () => {
    if (disabled) return
    // Desktop hover never consults suppression. Touch still skips the sheet
    // after "Do not show again" was saved from the Proceed sheet.
    const suppressed =
      useModalForTooltips && hint.allowDontShowAgain && getTooltipModalSuppressed(hint.key)
    if (useModalForTooltips && !suppressed) {
      setOpen(true)
      return
    }
    onAction()
  }

  const handleClick = () => {
    if (ignoreClickRef.current) {
      ignoreClickRef.current = false
      if (ignoreTimerRef.current != null) {
        window.clearTimeout(ignoreTimerRef.current)
        ignoreTimerRef.current = null
      }
      return
    }
    activate()
  }

  const handleTouchEnd = (event: TouchEvent<HTMLButtonElement>) => {
    if (disabled) return
    // iOS often drops click when the finger moves slightly. preventDefault stops
    // the synthesized click so the action (or the sheet) cannot run twice.
    event.preventDefault()
    ignoreClickRef.current = true
    if (ignoreTimerRef.current != null) window.clearTimeout(ignoreTimerRef.current)
    ignoreTimerRef.current = window.setTimeout(() => {
      ignoreClickRef.current = false
      ignoreTimerRef.current = null
    }, SYNTHESIZED_CLICK_MS)
    activate()
  }

  const button = (
    <button
      type="button"
      className={className}
      disabled={disabled}
      data-testid={testId}
      onClick={handleClick}
      onTouchEnd={handleTouchEnd}
      aria-label={ariaLabel}
      aria-describedby={open ? 'action-tooltip-modal-message' : undefined}
    >
      {children}
    </button>
  )

  const plainDesktopHover = !useModalForTooltips && PLAIN_DESKTOP_HINT_KEYS.has(hint.key)

  const trigger = useModalForTooltips ? (
    button
  ) : plainDesktopHover && hint.allowDontShowAgain ? (
    <DismissibleHoverTooltip
      storageKey={hint.key}
      message={hint.message}
      tooltipId={tooltipId ?? hint.tooltipId}
      showDontShowAgain={false}
      openDelayMs={DESKTOP_ACTION_HINT_HOVER_DELAY_MS}
    >
      {button}
    </DismissibleHoverTooltip>
  ) : hint.allowDontShowAgain ? (
    <DismissibleHoverTooltip
      storageKey={hint.key}
      message={hint.message}
      tooltipId={tooltipId ?? hint.tooltipId}
    >
      {button}
    </DismissibleHoverTooltip>
  ) : (
    <StyledTooltip
      usePortal
      text={hint.title}
      openDelayMs={plainDesktopHover ? DESKTOP_ACTION_HINT_HOVER_DELAY_MS : 0}
    >
      {button}
    </StyledTooltip>
  )

  return (
    <>
      {trigger}
      {open && (
        <ActionButtonTooltipModal
          isOpen
          onClose={() => setOpen(false)}
          onConfirm={onAction}
          buttonId={hint.key}
          title={hint.title}
          message={hint.message}
          confirmLabel="Proceed"
          persistSuppressionOnDismiss={hint.allowDontShowAgain}
          cancelOnBack
          showDontShowAgain={hint.allowDontShowAgain}
        />
      )}
    </>
  )
}
