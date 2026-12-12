/**
 * One response-card header action.
 * Touch opens the same Proceed sheet as Clear all selections and runs the
 * action only from Proceed. Desktop keeps an immediate click, with a hover
 * hint and "Do not show again" except on breakout.
 */

import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react'

import { useResponsive } from '../../hooks'
import { StyledTooltip } from '../shared'

import { ActionButtonTooltipModal } from './ActionButtonTooltipModal'
import { DismissibleHoverTooltip } from './DismissibleHoverTooltip'
import type { ResponseCardActionHint } from './responseCardActionHints'
import { getTooltipModalSuppressed } from './tooltipModalStorage'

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
    const suppressed = hint.allowDontShowAgain && getTooltipModalSuppressed(hint.key)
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

  const trigger = useModalForTooltips ? (
    button
  ) : hint.allowDontShowAgain ? (
    <DismissibleHoverTooltip
      storageKey={hint.key}
      message={hint.message}
      tooltipId={tooltipId ?? hint.tooltipId}
    >
      {button}
    </DismissibleHoverTooltip>
  ) : (
    <StyledTooltip usePortal text={hint.title}>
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
