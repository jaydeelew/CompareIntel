/**
 * Live web search types matching the backend contract from PR #528.
 */

export type WebSearchMode = 'auto' | 'always_on' | 'off'

export const DEFAULT_WEB_SEARCH_MODE: WebSearchMode = 'auto'

export type SearchProviderName = 'brave' | 'openrouter_web' | 'native'

export interface SearchSource {
  title: string
  url: string
  domain: string
  searched_at?: string | null
  provider?: SearchProviderName | string | null
}

export interface SearchMetadata {
  queries: string[]
  sources: SearchSource[]
  searched_at?: string | null
  provider?: SearchProviderName | string | null
}

export interface SearchStatus {
  status: 'searching' | 'reading' | string
  query?: string
  url?: string
  domain?: string
}

export function isWebSearchMode(value: unknown): value is WebSearchMode {
  return value === 'auto' || value === 'always_on' || value === 'off'
}

export function webSearchModeFromLegacy(enabled: boolean | null | undefined): WebSearchMode {
  return enabled ? 'auto' : 'off'
}
