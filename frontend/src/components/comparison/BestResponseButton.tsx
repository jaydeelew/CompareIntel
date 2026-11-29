import { usePrefersReducedMotion } from '../../hooks/useExpandFromOrigin'

export interface BestResponseButtonProps {
  modelName: string
  selected: boolean
  onToggle: () => void
  disabled?: boolean
}

function CheckMark() {
  return (
    <span className="best-response-check" aria-hidden="true">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
        <path
          d="M5 12.5l4.2 4.2L19 7.2"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  )
}

/**
 * Per-turn best-response control. Sits under the response body.
 * Unselected check is muted; selecting colors it. Reduced motion skips the transition.
 */
export function BestResponseButton({
  modelName,
  selected,
  onToggle,
  disabled = false,
}: BestResponseButtonProps) {
  const reducedMotion = usePrefersReducedMotion()
  const className = [
    'best-response-button',
    selected ? 'best-response-button--selected' : '',
    reducedMotion ? 'best-response-button--instant' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button
      type="button"
      className={className}
      data-testid="best-response-button"
      aria-pressed={selected}
      aria-label={
        selected ? `Clear Best Response for ${modelName}` : `Best Response for ${modelName}`
      }
      disabled={disabled}
      onClick={onToggle}
    >
      <span className="best-response-label">Best Response</span>
      <CheckMark />
    </button>
  )
}
