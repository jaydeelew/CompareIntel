import { promptDedupeKey } from './chatTitle'

/**
 * Recent-chat caps, matching HISTORY_ENTRY_LIMITS.
 * Keep in sync with backend/app/config/constants.py and frontend/src/config/constants.ts.
 * Unregistered is 3, the same history cap as a free account.
 */
export const RECENT_CHAT_LIMITS = {
  unregistered: 3,
  free: 3,
  starter: 10,
  starter_plus: 20,
  pro: 40,
  pro_plus: 80,
} as const

export type RecentChatTier = keyof typeof RECENT_CHAT_LIMITS

export function getRecentChatLimit(tier: string | null | undefined): number {
  if (tier && Object.prototype.hasOwnProperty.call(RECENT_CHAT_LIMITS, tier)) {
    return RECENT_CHAT_LIMITS[tier as RecentChatTier]
  }
  return RECENT_CHAT_LIMITS.unregistered
}

/**
 * Ceiling used when the signed-in tier is not known yet.
 * A background write must not drop chats a higher tier is allowed to keep.
 */
export const MAX_STORED_RECENT_CHATS = Math.max(...Object.values(RECENT_CHAT_LIMITS))

export interface RecentHistoryLocalChat {
  id: string
  title: string
  updatedAt: number
  saved?: boolean
  conversationId?: number | null
  sourceTabTitle?: string
}

export interface RecentHistoryServerSummary {
  id: number
  input_data: string
  created_at: string
  client_source?: string
  saved?: boolean
}

export type MergedRecentHistoryItem =
  | { kind: 'local'; chat: RecentHistoryLocalChat; saved: boolean; updatedAt: number }
  | { kind: 'server'; summary: RecentHistoryServerSummary; saved: boolean; updatedAt: number }

function isSaved(item: { saved?: boolean }): boolean {
  return item.saved === true
}

export function trimRecentChats<T extends { updatedAt: number; saved?: boolean }>(
  items: T[],
  max = getRecentChatLimit('unregistered')
): T[] {
  const sorted = [...items].sort((a, b) => b.updatedAt - a.updatedAt)
  const saved = sorted.filter(isSaved)
  const unsaved = sorted.filter((item) => !isSaved(item))
  const unsavedBudget = saved.length >= max ? 1 : Math.max(0, max - saved.length)
  return [...saved, ...unsaved.slice(0, unsavedBudget)].sort((a, b) => b.updatedAt - a.updatedAt)
}

export function mergeRecentHistory(params: {
  localChats: RecentHistoryLocalChat[]
  serverHistory: RecentHistoryServerSummary[]
  savedServerIds?: Iterable<number>
  max?: number | null
}): MergedRecentHistoryItem[] {
  const savedServerIds = new Set(params.savedServerIds ?? [])
  const seenServerIds = new Set<number>()
  const items: MergedRecentHistoryItem[] = []

  const seenPromptKeys = new Set<string>()

  for (const chat of params.localChats) {
    if (chat.conversationId != null) seenServerIds.add(chat.conversationId)
    const promptKey = promptDedupeKey(chat.title)
    if (promptKey && promptKey !== 'untitled comparison') seenPromptKeys.add(promptKey)
    items.push({
      kind: 'local',
      chat,
      saved:
        isSaved(chat) ||
        (chat.conversationId != null && savedServerIds.has(chat.conversationId)),
      updatedAt: chat.updatedAt,
    })
  }

  for (const summary of params.serverHistory) {
    if (seenServerIds.has(summary.id)) continue
    const promptKey = promptDedupeKey(summary.input_data)
    if (promptKey && seenPromptKeys.has(promptKey)) continue
    if (promptKey && promptKey !== 'untitled comparison') seenPromptKeys.add(promptKey)
    const updatedAt = new Date(summary.created_at).getTime()
    items.push({
      kind: 'server',
      summary,
      saved: savedServerIds.has(summary.id) || summary.saved === true,
      updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0,
    })
  }

  const sorted = items.sort((a, b) => b.updatedAt - a.updatedAt)
  if (params.max == null) return sorted
  return trimRecentChats(sorted, params.max)
}
