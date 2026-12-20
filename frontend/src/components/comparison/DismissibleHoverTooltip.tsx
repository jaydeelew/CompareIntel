/**
 * Desktop hover/focus tooltip.
 * Callers that still offer "Do not show again" store dismissal with the same
 * helper as the touch tooltip modals. Card-header and model-pane hints pass
 * showDontShowAgain={false} and a hover delay so the bubble is text only.
 * Clicking the trigger still runs its own handler — the bubble does not intercept it.
 */

import {
  cloneElement,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type MouseEvent,
  type ReactElement,
} from 'react'

import { useDelayedHover } from '../../hooks/useDelayedHover'

import { setTooltipModalSuppressed, getTooltipModalSuppressed } from './tooltipModalStorage'

interface DismissibleHoverTooltipProps {
  /** Suffix passed to tooltipModalStorage (one key per tooltip). */
  storageKey: string
  /** Explanation shown in the bubble and referenced by aria-describedby. */
  message: string
  /** DOM id for the tooltip text. */
  tooltipId: string
  children: ReactElement<{ 'aria-describedby'?: string }>
  /**
   * When false, the bubble has no checkbox and never reads or writes
   * tooltipModalStorage. Defaults to the original dismissible hint.
   */
  showDontShowAgain?: boolean
  /**
   * When greater than 0, the bubble waits for a sustained pointer hover
   * instead of appearing on CSS :hover. Leave and pointer-down cancel it.
   */
  openDelayMs?: number
}

export function DismissibleHoverTooltip({
  storageKey,
  message,
  tooltipId,
  children,
  showDontShowAgain = true,
  openDelayMs = 0,
}: DismissibleHoverTooltipProps) {
  const [dismissed, setDismissed] = useState(() =>
    showDontShowAgain ? getTooltipModalSuppressed(storageKey) : false
  )
  const anchorRef = useRef<HTMLSpanElement>(null)
  const initiallyDismissed = useRef(dismissed)
  const delayed = openDelayMs > 0 && !dismissed
  const { open, onPointerEnter, onPointerLeave, cancelPending, showNow, hide, isPointerInside } =
    useDelayedHover(delayed ? openDelayMs : 0)

  useEffect(() => {
    if (dismissed && !initiallyDismissed.current) {
      anchorRef.current?.querySelector('button')?.focus()
    }
  }, [dismissed])

  const describedBy = dismissed
    ? children.props['aria-describedby']
    : [children.props['aria-describedby'], tooltipId].filter(Boolean).join(' ')

  const stopBubble = (event: MouseEvent) => {
    event.stopPropagation()
  }

  const dismiss = (event: ChangeEvent<HTMLInputElement>) => {
    event.stopPropagation()
    if (!event.target.checked) return
    setTooltipModalSuppressed(storageKey, true)
    setDismissed(true)
  }

  const onFocus = (event: FocusEvent<HTMLSpanElement>) => {
    if (!delayed) return
    const target = event.target
    if (target instanceof Element && target.matches(':focus-visible')) showNow()
  }

  const onBlur = (event: FocusEvent<HTMLSpanElement>) => {
    if (!delayed) return
    const next = event.relatedTarget
    if (next instanceof Node && anchorRef.current?.contains(next)) return
    if (isPointerInside()) return
    hide()
  }

  const className = [
    'tooltip',
    'models-action-hint',
    delayed ? 'models-action-hint--delayed' : '',
    delayed && open ? 'models-action-hint--open' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <span
      ref={anchorRef}
      className={className}
      onPointerEnter={delayed ? onPointerEnter : undefined}
      onPointerLeave={delayed ? onPointerLeave : undefined}
      onPointerDown={delayed ? cancelPending : undefined}
      onFocus={delayed ? onFocus : undefined}
      onBlur={delayed ? onBlur : undefined}
    >
      {cloneElement(children, {
        'aria-describedby': describedBy || undefined,
      })}
      {!dismissed && (
        <span
          className="tooltip-content models-action-hint-bubble"
          data-testid={`${tooltipId}-bubble`}
          onClick={stopBubble}
          onMouseDown={stopBubble}
        >
          <span id={tooltipId} role="tooltip">
            {message}
          </span>
          {showDontShowAgain && (
            <label
              className="action-tooltip-dont-show-again"
              onClick={stopBubble}
              onMouseDown={stopBubble}
            >
              <input
                type="checkbox"
                data-testid={`${storageKey}-dont-show-again`}
                onClick={stopBubble}
                onMouseDown={stopBubble}
                onChange={dismiss}
              />
              <span>Do not show again</span>
            </label>
          )}
        </span>
      )}
    </span>
  )
}
