/**
 * Desktop hover/focus tooltip with a "Do not show again" checkbox.
 * Clicking the trigger still runs its own handler — the bubble does not intercept it.
 * Dismissal is stored with the same helper as the touch tooltip modals.
 */

import {
  cloneElement,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent,
  type ReactElement,
} from 'react'

import { setTooltipModalSuppressed, getTooltipModalSuppressed } from './tooltipModalStorage'

interface DismissibleHoverTooltipProps {
  /** Suffix passed to tooltipModalStorage (one key per tooltip). */
  storageKey: string
  /** Explanation shown in the bubble and referenced by aria-describedby. */
  message: string
  /** DOM id for the tooltip text. */
  tooltipId: string
  children: ReactElement<{ 'aria-describedby'?: string }>
}

export function DismissibleHoverTooltip({
  storageKey,
  message,
  tooltipId,
  children,
}: DismissibleHoverTooltipProps) {
  const [dismissed, setDismissed] = useState(() => getTooltipModalSuppressed(storageKey))
  const anchorRef = useRef<HTMLSpanElement>(null)
  const initiallyDismissed = useRef(dismissed)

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

  return (
    <span ref={anchorRef} className="tooltip models-action-hint">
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
        </span>
      )}
    </span>
  )
}
