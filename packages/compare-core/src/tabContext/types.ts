export interface TabContextEntry {
  tabId: number
  url: string
  title: string
  text: string
  selection: string
  extractedAt: number
  favIconUrl?: string
}

export interface TabContextBundle {
  tabs: TabContextEntry[]
  tokenEstimate: number
  /** Tabs that were requested but could not be read (e.g. permission denied). */
  extractionFailures?: Array<{ tabId: number; url: string; title: string }>
}

export interface TabContextSettings {
  shareCurrentTab: boolean
  pinnedTabIds: number[]
  maxPinnedTabs: number
  maxCharsPerTab: number
}

export const DEFAULT_TAB_CONTEXT_SETTINGS: TabContextSettings = {
  shareCurrentTab: true,
  pinnedTabIds: [],
  maxPinnedTabs: 10,
  maxCharsPerTab: 50_000,
}

export interface PreloadedTabContent {
  url: string
  title: string
  text: string
  selection: string
}

export interface ActiveTabInfo {
  tabId: number
  url: string
  title: string
  favIconUrl?: string
}

export interface TabAccessRestriction {
  tabId: number
  message: string
}

export type TabContextMessage =
  | {
      type: 'GET_TAB_CONTEXT'
      tabIds: number[]
      includeSelection?: boolean
      preloaded?: Record<number, PreloadedTabContent>
    }
  | { type: 'GET_ACTIVE_TAB'; capture?: boolean }
  | { type: 'LIST_TABS'; allWindows?: boolean }
  | { type: 'PIN_TAB'; tabId: number }
  | { type: 'UNPIN_TAB'; tabId: number }
  | { type: 'SET_PINNED_TABS'; tabIds: number[] }
  | { type: 'GET_PINNED_TABS' }
  | { type: 'GET_SELECTION'; tabId: number }
  | { type: 'CLEAR_CONTEXT_CACHE' }

export type TabContextResponse =
  | { type: 'TAB_CONTEXT'; bundle: TabContextBundle }
  | {
      type: 'ACTIVE_TAB'
      tab: ActiveTabInfo | null
      restriction?: TabAccessRestriction
      /**
       * Increments each time the toolbar icon opens the panel on this tab.
       * Omitted when the active tab is not that click's tab.
       */
      actionInvocationId?: number
    }
  | { type: 'TABS_LIST'; tabs: Array<ActiveTabInfo & { pinned: boolean }> }
  | { type: 'PINNED_TABS'; tabIds: number[] }
  | { type: 'SELECTION'; text: string }
  | { type: 'ERROR'; message: string }
  | { type: 'OK' }
