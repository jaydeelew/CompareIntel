import { describe, expect, it } from 'vitest'

import { createMockConversationMessage, createMockModelConversation } from '../../__tests__/utils'
import type { ModelConversation } from '../../types/conversation'
import { comparisonIdFor, currentTurnIndex, parseServerConversationId } from '../verdictIds'

function withUsers(modelId: string, userCount: number): ModelConversation {
  const messages = []
  for (let index = 0; index < userCount; index += 1) {
    messages.push(createMockConversationMessage({ type: 'user', content: `turn ${index}` }))
    messages.push(createMockConversationMessage({ type: 'assistant', content: 'reply' }))
  }
  return createMockModelConversation({
    modelId: modelId as ModelConversation['modelId'],
    messages,
  })
}

describe('verdict ids', () => {
  it('derives the same comparison id the API stores', async () => {
    await expect(comparisonIdFor(12, 0)).resolves.toBe('abb24325-7889-c4c5-2b90-3281a08d102c')
  })

  it('uses the latest user turn and ignores local timestamp ids', () => {
    expect(currentTurnIndex([withUsers('openai/a', 1), withUsers('openai/b', 1)])).toBe(0)
    expect(currentTurnIndex([withUsers('openai/a', 2), withUsers('openai/b', 2)])).toBe(1)
    expect(parseServerConversationId('42')).toBe(42)
    expect(parseServerConversationId(7)).toBe(7)
    expect(parseServerConversationId(String(Date.now()))).toBeNull()
    expect(parseServerConversationId(null)).toBeNull()
  })
})
