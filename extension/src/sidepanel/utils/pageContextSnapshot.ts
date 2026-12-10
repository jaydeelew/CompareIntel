import { DEFAULT_TAB_CONTEXT_SETTINGS } from '@compareintel/core'

export interface SavedPageContext {
  url: string
  title: string
  favIconUrl?: string
  source: 'active' | 'pinned'
  tabId?: number
}

export const MAX_PINNED_TABS = DEFAULT_TAB_CONTEXT_SETTINGS.maxPinnedTabs

export function normalizePageUrl(url: string): string {
  try {
    const parsed = new URL(url)
    parsed.hash = ''
    if (parsed.pathname.endsWith('/') && parsed.pathname.length > 1) {
      parsed.pathname = parsed.pathname.slice(0, -1)
    }
    return parsed.href
  } catch {
    return url
  }
}

export function samePageContexts(
  left: SavedPageContext[],
  right: SavedPageContext[]
): boolean {
  return (
    left.length === right.length &&
    left.every(
      (context, index) =>
        normalizePageUrl(context.url) === normalizePageUrl(right[index]?.url ?? '') &&
        context.source === right[index]?.source &&
        context.title === right[index]?.title &&
        context.favIconUrl === right[index]?.favIconUrl
    )
  )
}

function pinnedContexts(saved: SavedPageContext[]): SavedPageContext[] {
  return saved.filter((context) => context.source === 'pinned')
}

/** Keep user pins; replace the ephemeral active-tab chip. Never adds pins from live browser state. */
export function replaceActiveContext(
  saved: SavedPageContext[],
  activeTab: { url: string; title: string; favIconUrl?: string; tabId?: number } | null,
  sharePageContext: boolean
): SavedPageContext[] {
  const pinned = pinnedContexts(saved)
  const pinnedKeys = new Set(pinned.map((context) => normalizePageUrl(context.url)))

  if (!sharePageContext) return pinned

  if (!activeTab) {
    const active = saved.filter(
      (context) =>
        context.source === 'active' && !pinnedKeys.has(normalizePageUrl(context.url))
    )
    return [...active, ...pinned]
  }

  const key = normalizePageUrl(activeTab.url)
  if (pinnedKeys.has(key)) return pinned

  return [
    {
      url: activeTab.url,
      title: activeTab.title,
      favIconUrl: activeTab.favIconUrl,
      source: 'active',
      tabId: activeTab.tabId,
    },
    ...pinned,
  ]
}

/** Promote restored active pages to pins so they are not replaced by the current tab. */
export function promoteActiveContextsToPinned(saved: SavedPageContext[]): SavedPageContext[] {
  const next: SavedPageContext[] = []
  const seen = new Set<string>()
  for (const context of saved) {
    const key = normalizePageUrl(context.url)
    if (seen.has(key)) continue
    seen.add(key)
    next.push(context.source === 'active' ? { ...context, source: 'pinned' } : context)
  }
  return next
}

export function addPinnedContext(
  saved: SavedPageContext[],
  tab: { url: string; title: string; favIconUrl?: string; tabId?: number }
): SavedPageContext[] {
  const key = normalizePageUrl(tab.url)
  const pinnedEntry: SavedPageContext = {
    url: tab.url,
    title: tab.title,
    favIconUrl: tab.favIconUrl,
    source: 'pinned',
    tabId: tab.tabId,
  }
  const alreadyPinned = saved.some(
    (context) => context.source === 'pinned' && normalizePageUrl(context.url) === key
  )
  if (!alreadyPinned && pinnedContexts(saved).length >= MAX_PINNED_TABS) {
    return saved
  }

  let replaced = false
  const next = saved.map((context) => {
    if (normalizePageUrl(context.url) !== key) return context
    replaced = true
    return pinnedEntry
  })
  if (replaced) return next
  return [...next, pinnedEntry]
}

export function removePageContext(saved: SavedPageContext[], url: string): SavedPageContext[] {
  const key = normalizePageUrl(url)
  return saved.filter((context) => normalizePageUrl(context.url) !== key)
}

export function pageHost(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return ''
  }
}

export interface ActiveTabSnapshot {
  tab: { tabId: number; url: string; title: string; favIconUrl?: string } | null
  restrictionMessage: string | null
  actionInvocationId?: number
}

export interface PageContextAttachmentState {
  sharePageContext: boolean
  pageContexts: SavedPageContext[]
  appliedInvocationId: number
}

export interface PageContextAttachmentResult extends PageContextAttachmentState {
  accessMessage: string | null
  expand: boolean
}

/**
 * Toolbar clicks attach the opening tab. Later polls keep that chip until the
 * user removes it, and do not swap it for a tab Chrome will not let us read.
 */
export function applyActiveTabSnapshot(
  state: PageContextAttachmentState,
  snapshot: ActiveTabSnapshot,
): PageContextAttachmentResult {
  const invocationId = snapshot.actionInvocationId ?? 0
  const isNewInvocation = invocationId > state.appliedInvocationId
  const appliedInvocationId = Math.max(state.appliedInvocationId, invocationId)

  if (isNewInvocation) {
    if (snapshot.tab) {
      return {
        sharePageContext: true,
        pageContexts: replaceActiveContext(state.pageContexts, snapshot.tab, true),
        appliedInvocationId,
        accessMessage: null,
        expand: true,
      }
    }
    return {
      sharePageContext: false,
      pageContexts: replaceActiveContext(state.pageContexts, null, false),
      appliedInvocationId,
      accessMessage: snapshot.restrictionMessage,
      expand: true,
    }
  }

  const pageContexts = replaceActiveContext(
    state.pageContexts,
    snapshot.tab,
    state.sharePageContext,
  )
  const hasActive = pageContexts.some((context) => context.source === 'active')
  return {
    sharePageContext: state.sharePageContext,
    pageContexts,
    appliedInvocationId,
    accessMessage: hasActive ? null : snapshot.restrictionMessage,
    expand: false,
  }
}

/** Tab ids for every attached page chip. Removing a chip drops it from submit. */
export function tabIdsForPageContexts(
  contexts: SavedPageContext[],
  openTabs: Array<{ tabId: number; url: string }>,
): number[] {
  const byUrl = new Map(
    openTabs.map((tab) => [normalizePageUrl(tab.url), tab.tabId] as const),
  )
  const tabIds: number[] = []
  const seen = new Set<number>()
  for (const context of contexts) {
    const tabId = context.tabId ?? byUrl.get(normalizePageUrl(context.url))
    if (tabId == null || seen.has(tabId)) continue
    seen.add(tabId)
    tabIds.push(tabId)
  }
  return tabIds
}

export function matchOpenTabsToContexts(
  contexts: SavedPageContext[],
  openTabs: Array<{ tabId: number; url: string }>
): number[] {
  const byUrl = new Map(
    openTabs.map((tab) => [normalizePageUrl(tab.url), tab.tabId] as const)
  )
  const tabIds: number[] = []
  const seen = new Set<number>()
  for (const context of contexts) {
    if (context.source !== 'pinned') continue
    const tabId = context.tabId ?? byUrl.get(normalizePageUrl(context.url))
    if (tabId == null || seen.has(tabId)) continue
    seen.add(tabId)
    tabIds.push(tabId)
  }
  return tabIds
}
