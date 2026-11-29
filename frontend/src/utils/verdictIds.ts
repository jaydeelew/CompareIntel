/**
 * Identifiers for Best Response persistence.
 * Registered comparison ids match the backend SHA-256 derivation.
 */

import type { ModelConversation } from '../types/conversation'

const ANON_TOKEN_KEY = 'compareintel_verdict_anon_token'
const ID_PREFIX = 'compareintel-verdict'

export function currentTurnIndex(conversations: ModelConversation[]): number {
  let users = 0
  for (const conversation of conversations) {
    const count = conversation.messages.filter(message => message.type === 'user').length
    if (count > users) users = count
  }
  return Math.max(0, users - 1)
}

/** Server conversation ids are small integers. Local history ids are millisecond timestamps. */
export function parseServerConversationId(raw: string | number | null | undefined): number | null {
  if (raw == null || raw === '') return null
  const text = String(raw).trim()
  if (!/^[1-9]\d{0,9}$/.test(text)) return null
  return Number(text)
}

export async function comparisonIdFor(conversationId: number, turnIndex: number): Promise<string> {
  const bytes = new TextEncoder().encode(`${ID_PREFIX}:${conversationId}:${turnIndex}`)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join(
    ''
  )
  const raw = hex.slice(0, 32)
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}-${raw.slice(20)}`
}

const COMPARISON_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Read the comparison id out of a verdict token. The signature is not checked here. */
export function comparisonIdFromVerdictToken(token: string): string | null {
  const body = token.split('.')[0]
  if (!body) return null
  try {
    const normalized = body.replace(/-/g, '+').replace(/_/g, '/')
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
    const payload = JSON.parse(atob(padded)) as { comparison_id?: unknown }
    const comparisonId = payload.comparison_id
    if (typeof comparisonId !== 'string' || !COMPARISON_ID.test(comparisonId)) return null
    return comparisonId
  } catch {
    return null
  }
}

export function verdictComparisonSessionKey(comparisonId: string): string {
  return `compareintel_verdict_comparison:${comparisonId}`
}

export function getOrCreateAnonToken(): string {
  try {
    const existing = localStorage.getItem(ANON_TOKEN_KEY)
    if (existing && /^[A-Za-z0-9_-]{16,80}$/.test(existing)) return existing
    const created = crypto.randomUUID().replace(/-/g, '')
    localStorage.setItem(ANON_TOKEN_KEY, created)
    return created
  } catch {
    return crypto.randomUUID().replace(/-/g, '')
  }
}
