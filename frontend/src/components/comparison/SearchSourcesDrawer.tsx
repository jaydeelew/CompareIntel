import React, { useState } from 'react'

import type { SearchMetadata } from '../../types/webSearch'

function providerLabel(provider: string | null | undefined): string | null {
  if (!provider) return null
  if (provider === 'native') return 'Native search'
  if (provider === 'brave') return 'Brave'
  if (provider === 'openrouter_web') return 'OpenRouter web'
  return provider
}

function formatSearchedOn(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export interface SearchSourcesDrawerProps {
  metadata: SearchMetadata | null | undefined
  defaultOpen?: boolean
}

export const SearchSourcesDrawer: React.FC<SearchSourcesDrawerProps> = ({
  metadata,
  defaultOpen = false,
}) => {
  const [open, setOpen] = useState(defaultOpen)
  if (!metadata) return null
  const sourceCount = metadata.sources.length
  const queryCount = metadata.queries.length
  if (sourceCount === 0 && queryCount === 0) return null

  const pillLabel =
    sourceCount > 0
      ? `Web search · ${sourceCount} source${sourceCount === 1 ? '' : 's'}`
      : `Web search · ${queryCount} quer${queryCount === 1 ? 'y' : 'ies'}`
  const searchedOn = formatSearchedOn(metadata.searched_at)
  const provider = providerLabel(metadata.provider)

  return (
    <div className="search-sources-drawer" data-testid="search-sources-drawer">
      <button
        type="button"
        className="search-sources-drawer__toggle"
        aria-expanded={open}
        data-testid="search-sources-toggle"
        onClick={() => setOpen(value => !value)}
      >
        <span>{pillLabel}</span>
        {searchedOn ? (
          <span className="search-sources-drawer__badge" data-testid="searched-on-badge">
            Searched on {searchedOn}
          </span>
        ) : null}
        {provider ? <span className="search-sources-drawer__provider">{provider}</span> : null}
      </button>
      {open ? (
        <div className="search-sources-drawer__body" data-testid="search-sources-body">
          {queryCount > 0 ? (
            <div className="search-sources-drawer__section">
              <div className="search-sources-drawer__heading">Queries</div>
              <ul>
                {metadata.queries.map(query => (
                  <li key={query}>{query}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {sourceCount > 0 ? (
            <div className="search-sources-drawer__section">
              <div className="search-sources-drawer__heading">Sources</div>
              <ol>
                {metadata.sources.map((source, index) => (
                  <li key={`${source.url}-${index}`}>
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={source.title}
                    >
                      <span className="search-sources-drawer__title">{source.title}</span>
                      <span className="search-sources-drawer__domain">{source.domain}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
