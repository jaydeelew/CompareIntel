import React from 'react'

import type { WebSearchMode } from '../../types/webSearch'

const OPTIONS: Array<{ mode: WebSearchMode; label: string; shortLabel: string }> = [
  { mode: 'auto', label: 'Auto', shortLabel: 'Auto' },
  { mode: 'always_on', label: 'Always On', shortLabel: 'On' },
  { mode: 'off', label: 'Off', shortLabel: 'Off' },
]

export interface WebSearchModeControlProps {
  mode: WebSearchMode
  onChange: (mode: WebSearchMode) => void
  disabled?: boolean
  locked?: boolean
  inactive?: boolean
  compact?: boolean
  mirror?: boolean
  ariaLabel: string
  onDisabledTap?: () => void
}

export const WebSearchModeControl: React.FC<WebSearchModeControlProps> = ({
  mode,
  onChange,
  disabled = false,
  locked = false,
  inactive = false,
  compact = false,
  mirror = false,
  ariaLabel,
  onDisabledTap,
}) => {
  const blocked = disabled || locked || inactive
  return (
    <div
      className={[
        'web-search-mode-control',
        compact ? 'web-search-mode-control--compact' : '',
        locked ? 'web-search-locked' : '',
        inactive ? 'web-search-mode-control--inactive' : '',
        blocked ? 'web-search-mode-control--disabled' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      data-testid={mirror ? undefined : 'web-search-button'}
      role="radiogroup"
      aria-label={ariaLabel}
      aria-disabled={blocked}
    >
      {OPTIONS.map(option => {
        const selected = mode === option.mode
        return (
          <button
            key={option.mode}
            type="button"
            role="radio"
            aria-checked={selected}
            data-testid={mirror ? undefined : `web-search-mode-${option.mode}`}
            className={`web-search-mode-option${selected ? ' active' : ''}`}
            disabled={blocked && !locked}
            onClick={() => {
              if (blocked) {
                onDisabledTap?.()
                return
              }
              // Report the tap even when this mode is already selected so the
              // mobile sheet can explain Auto / On / Off before Proceed.
              onChange(option.mode)
            }}
          >
            {compact ? option.shortLabel : option.label}
          </button>
        )
      })}
    </div>
  )
}
