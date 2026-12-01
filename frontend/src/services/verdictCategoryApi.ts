/**
 * Conversation category reads and re-tags.
 * Imported only by the lazy verdict category UI.
 */

import { apiClient } from './api/client'
import { ApiError } from './api/errors'

export interface VerdictCategoryRecord {
  conversation_id: number
  category: string | null
  category_source: string | null
  category_confidence: number | null
  classifier_version: string | null
}

function isMissing(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 401)
}

export async function getConversationCategory(
  conversationId: number
): Promise<VerdictCategoryRecord | null> {
  try {
    const response = await apiClient.get<VerdictCategoryRecord>(
      `/verdicts/conversations/${conversationId}/category`,
      { retry: false, enableCache: false }
    )
    return response.data
  } catch (error) {
    if (isMissing(error)) return null
    throw error
  }
}

export async function retagConversation(
  conversationId: number,
  category: string
): Promise<VerdictCategoryRecord> {
  const response = await apiClient.patch<VerdictCategoryRecord>(
    `/verdicts/conversations/${conversationId}/category`,
    { category },
    { retry: false }
  )
  return response.data
}
