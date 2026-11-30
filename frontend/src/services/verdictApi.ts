/**
 * Best Response vote API. Called only while the verdict feature flag is on.
 */

import { apiClient } from './api/client'
import { ApiError } from './api/errors'

export interface VerdictRecord {
  comparison_id: string
  conversation_id: number | null
  turn_index: number
  winner_model_id: string | null
  category: string | null
  category_source: string | null
  counts_for_ranking: boolean
  is_anonymous: boolean
  selection_changes: number
  model_count: number
  persisted: boolean
}

export interface PutVerdictInput {
  conversationId?: number | null
  turnIndex?: number | null
  winnerModelId: string | null
  verdictToken?: string | null
  anonToken?: string | null
}

function anonHeaders(anonToken?: string | null): HeadersInit | undefined {
  if (!anonToken) return undefined
  return { 'X-Verdict-Anon-Token': anonToken }
}

function isMissing(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 401)
}

export async function getVerdict(
  comparisonId: string,
  anonToken?: string | null
): Promise<VerdictRecord | null> {
  try {
    const response = await apiClient.get<VerdictRecord>(`/verdicts/${comparisonId}`, {
      retry: false,
      enableCache: false,
      headers: anonHeaders(anonToken),
    })
    return response.data
  } catch (error) {
    if (isMissing(error)) return null
    throw error
  }
}

export async function putVerdict(input: PutVerdictInput): Promise<VerdictRecord> {
  const response = await apiClient.put<VerdictRecord>(
    '/verdicts',
    {
      conversation_id: input.conversationId ?? undefined,
      turn_index: input.turnIndex ?? undefined,
      winner_model_id: input.winnerModelId,
      verdict_token: input.verdictToken ?? undefined,
      anon_token: input.anonToken ?? undefined,
    },
    {
      retry: false,
      headers: anonHeaders(input.anonToken),
    }
  )
  return response.data
}
