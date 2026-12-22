import type {
  SearchMetadata,
  SearchProviderName,
  SearchSource,
  SearchStatus,
  WebSearchMode,
} from '../types/webSearch'
import { isWebSearchMode, webSearchModeFromLegacy } from '../types/webSearch'

export function parseSearchSource(raw: unknown): SearchSource | null {
  if (!raw || typeof raw !== 'object') return null
  const item = raw as Record<string, unknown>
  const url = typeof item.url === 'string' ? item.url.trim() : ''
  if (!url) return null
  const domain =
    typeof item.domain === 'string' && item.domain.trim() ? item.domain.trim() : domainFromUrl(url)
  const title =
    typeof item.title === 'string' && item.title.trim() ? item.title.trim() : domain || url
  return {
    title,
    url,
    domain,
    searched_at: typeof item.searched_at === 'string' ? item.searched_at : null,
    provider: typeof item.provider === 'string' ? item.provider : null,
  }
}

export function parseSearchMetadata(raw: unknown): SearchMetadata | null {
  if (!raw || typeof raw !== 'object') return null
  const item = raw as Record<string, unknown>
  const queries = Array.isArray(item.queries)
    ? item.queries.filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
    : []
  const sources = Array.isArray(item.sources)
    ? item.sources.map(parseSearchSource).filter((s): s is SearchSource => s != null)
    : []
  if (queries.length === 0 && sources.length === 0) return null
  return {
    queries,
    sources,
    searched_at: typeof item.searched_at === 'string' ? item.searched_at : null,
    provider: typeof item.provider === 'string' ? item.provider : null,
  }
}

export function parseSearchStatusEvent(event: Record<string, unknown>): SearchStatus | null {
  const status = typeof event.status === 'string' ? event.status : ''
  if (!status) return null
  return {
    status,
    query: typeof event.query === 'string' ? event.query : undefined,
    url: typeof event.url === 'string' ? event.url : undefined,
    domain: typeof event.domain === 'string' ? event.domain : undefined,
  }
}

export function domainFromUrl(url: string): string {
  try {
    const host = new URL(url).hostname
    return host.startsWith('www.') ? host.slice(4) : host
  } catch {
    return ''
  }
}

export function formatSearchStatusLabel(status: SearchStatus | null | undefined): string | null {
  if (!status) return null
  if (status.status === 'reading') {
    const host = status.domain || (status.url ? domainFromUrl(status.url) : '')
    return host ? `Reading ${host}…` : 'Reading source…'
  }
  if (status.status === 'searching') {
    const query = status.query?.trim()
    if (!query) return 'Searching…'
    const clipped = query.length > 72 ? `${query.slice(0, 69)}…` : query
    return `Searching “${clipped}”`
  }
  return null
}

export function restoreWebSearchMode(data: {
  composer_web_search_mode?: string | null
  webSearchMode?: string | null
  composer_web_search_enabled?: boolean | null
  webSearchEnabled?: boolean | null
}): WebSearchMode | undefined {
  if (isWebSearchMode(data.composer_web_search_mode)) return data.composer_web_search_mode
  if (isWebSearchMode(data.webSearchMode)) return data.webSearchMode
  if (data.composer_web_search_enabled != null) {
    return webSearchModeFromLegacy(Boolean(data.composer_web_search_enabled))
  }
  if (data.webSearchEnabled != null) {
    return webSearchModeFromLegacy(Boolean(data.webSearchEnabled))
  }
  return undefined
}

export type { SearchMetadata, SearchProviderName, SearchSource, SearchStatus, WebSearchMode }
