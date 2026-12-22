import React from 'react'

import type { SearchStatus } from '../../types/webSearch'
import { formatSearchStatusLabel } from '../../utils/webSearch'

export interface SearchStatusIndicatorProps {
  status: SearchStatus | null | undefined
}

export const SearchStatusIndicator: React.FC<SearchStatusIndicatorProps> = ({ status }) => {
  const label = formatSearchStatusLabel(status)
  if (!label) return null
  return (
    <div className="search-status-indicator" data-testid="search-status-indicator" role="status">
      <span className="search-status-indicator__dot" aria-hidden="true" />
      <span className="search-status-indicator__label">{label}</span>
    </div>
  )
}
