import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockConversationMessage, createMockModelConversation } from '../../__tests__/utils'
import { getVerdict, putVerdict } from '../../services/verdictApi'
import type { ModelConversation } from '../../types/conversation'
import { comparisonIdFor } from '../../utils/verdictIds'
import { useVerdictPersistence } from '../useVerdictPersistence'

vi.mock('../../services/verdictApi', () => ({
  getVerdict: vi.fn(),
  putVerdict: vi.fn(),
}))

function conversationsForTurns(turns: number): ModelConversation[] {
  return ['openai/alpha', 'openai/beta'].map(modelId => {
    const messages = []
    for (let index = 0; index < turns; index += 1) {
      messages.push(
        createMockConversationMessage({ type: 'user', content: `prompt ${index}` }),
        createMockConversationMessage({ type: 'assistant', content: `${modelId} ${index}` })
      )
    }
    return createMockModelConversation({
      modelId: modelId as ModelConversation['modelId'],
      messages,
    })
  })
}

const record = {
  comparison_id: 'abb24325-7889-c4c5-2b90-3281a08d102c',
  conversation_id: 12,
  turn_index: 0,
  winner_model_id: 'openai/alpha' as string | null,
  category: 'coding',
  category_source: 'heuristic',
  counts_for_ranking: true,
  is_anonymous: false,
  selection_changes: 0,
  model_count: 2,
  persisted: true,
}

describe('useVerdictPersistence', () => {
  beforeEach(() => {
    vi.mocked(getVerdict).mockReset()
    vi.mocked(putVerdict).mockReset()
    vi.mocked(getVerdict).mockResolvedValue(null)
    vi.mocked(putVerdict).mockImplementation(async input => ({
      ...record,
      winner_model_id: input.winnerModelId,
      turn_index: input.turnIndex ?? 0,
      comparison_id: 'saved',
    }))
    localStorage.clear()
    sessionStorage.clear()
  })

  it('keeps the highlight local when persistence is off', async () => {
    const { result } = renderHook(() =>
      useVerdictPersistence({
        persist: false,
        conversations: conversationsForTurns(1),
        turnKey: 'turn-0',
        isAuthenticated: true,
        serverConversationId: '12',
        verdictToken: null,
        debounceMs: 0,
      })
    )

    act(() => result.current.toggleFavorite('openai/alpha'))
    expect(result.current.favoriteModelId).toBe('openai/alpha')
    act(() => result.current.toggleFavorite('openai/alpha'))
    expect(result.current.favoriteModelId).toBeNull()
    expect(putVerdict).not.toHaveBeenCalled()
    expect(getVerdict).not.toHaveBeenCalled()
  })

  it('restores a saved pick when history reopens', async () => {
    vi.mocked(getVerdict).mockResolvedValue({ ...record, winner_model_id: 'openai/alpha' })
    const comparisonId = await comparisonIdFor(12, 0)

    const { result } = renderHook(() =>
      useVerdictPersistence({
        persist: true,
        conversations: conversationsForTurns(1),
        turnKey: 'turn-0',
        isAuthenticated: true,
        serverConversationId: '12',
        verdictToken: null,
        debounceMs: 0,
      })
    )

    await waitFor(() => expect(result.current.favoriteModelId).toBe('openai/alpha'))
    expect(getVerdict).toHaveBeenCalledWith(comparisonId)
  })

  it('leaves the highlight empty when the vote belongs to someone else', async () => {
    vi.mocked(getVerdict).mockResolvedValue(null)

    const { result } = renderHook(() =>
      useVerdictPersistence({
        persist: true,
        conversations: conversationsForTurns(1),
        turnKey: 'turn-0',
        isAuthenticated: true,
        serverConversationId: '12',
        verdictToken: null,
        debounceMs: 0,
      })
    )

    await waitFor(() => expect(getVerdict).toHaveBeenCalled())
    expect(result.current.favoriteModelId).toBeNull()
  })

  it('upserts, replaces the pick on the next turn, and clears it', async () => {
    const firstId = await comparisonIdFor(12, 0)
    const secondId = await comparisonIdFor(12, 1)
    vi.mocked(getVerdict).mockImplementation(async comparisonId => {
      if (comparisonId === firstId) return { ...record, winner_model_id: 'openai/alpha' }
      return null
    })

    const { result, rerender } = renderHook(
      (props: { turns: number; turnKey: string }) =>
        useVerdictPersistence({
          persist: true,
          conversations: conversationsForTurns(props.turns),
          turnKey: props.turnKey,
          isAuthenticated: true,
          serverConversationId: '12',
          verdictToken: null,
          debounceMs: 0,
        }),
      { initialProps: { turns: 1, turnKey: 'turn-0' } }
    )

    await waitFor(() => expect(result.current.favoriteModelId).toBe('openai/alpha'))

    rerender({ turns: 2, turnKey: 'turn-1' })
    // The highlight clears as soon as the turn changes. The next fetch waits
    // on comparisonIdFor, so the assertion has to wait for that call.
    await waitFor(() => expect(getVerdict).toHaveBeenCalledWith(secondId))
    expect(result.current.favoriteModelId).toBeNull()

    act(() => result.current.toggleFavorite('openai/beta'))
    expect(result.current.favoriteModelId).toBe('openai/beta')
    await waitFor(() => expect(putVerdict).toHaveBeenCalled())
    expect(putVerdict).toHaveBeenLastCalledWith(
      expect.objectContaining({
        conversationId: 12,
        turnIndex: 1,
        winnerModelId: 'openai/beta',
        verdictToken: null,
      })
    )

    act(() => result.current.toggleFavorite('openai/beta'))
    expect(result.current.favoriteModelId).toBeNull()
    await waitFor(() =>
      expect(putVerdict).toHaveBeenLastCalledWith(
        expect.objectContaining({
          conversationId: 12,
          turnIndex: 1,
          winnerModelId: null,
        })
      )
    )
  })

  it('sends a later pick after an earlier save finishes', async () => {
    let releaseFirst: (() => void) | null = null
    vi.mocked(putVerdict).mockImplementation(async input => {
      if (input.winnerModelId === 'openai/alpha') {
        await new Promise<void>(resolve => {
          releaseFirst = resolve
        })
      }
      return { ...record, winner_model_id: input.winnerModelId, comparison_id: 'saved' }
    })

    const { result } = renderHook(() =>
      useVerdictPersistence({
        persist: true,
        conversations: conversationsForTurns(1),
        turnKey: 'turn-0',
        isAuthenticated: true,
        serverConversationId: '12',
        verdictToken: null,
        debounceMs: 0,
      })
    )

    act(() => result.current.toggleFavorite('openai/alpha'))
    await waitFor(() => expect(putVerdict).toHaveBeenCalledTimes(1))
    act(() => result.current.toggleFavorite('openai/beta'))
    await waitFor(() => expect(result.current.favoriteModelId).toBe('openai/beta'))
    expect(putVerdict).toHaveBeenCalledTimes(1)

    await act(async () => {
      releaseFirst?.()
    })
    await waitFor(() => expect(putVerdict).toHaveBeenCalledTimes(2))
    expect(vi.mocked(putVerdict).mock.calls[1][0].winnerModelId).toBe('openai/beta')
  })

  it('stores an anonymous vote with the stream token and not a conversation id', async () => {
    const { result } = renderHook(() =>
      useVerdictPersistence({
        persist: true,
        conversations: conversationsForTurns(1),
        turnKey: 'anon-turn',
        isAuthenticated: false,
        serverConversationId: String(Date.now()),
        verdictToken: 'signed-token',
        debounceMs: 0,
      })
    )

    act(() => result.current.toggleFavorite('openai/alpha'))
    await waitFor(() => expect(putVerdict).toHaveBeenCalled())
    const body = vi.mocked(putVerdict).mock.calls[0][0]
    expect(body.conversationId).toBeNull()
    expect(body.verdictToken).toBe('signed-token')
    expect(body.anonToken).toMatch(/^[A-Za-z0-9_-]{16,80}$/)
    expect(body.winnerModelId).toBe('openai/alpha')
    await waitFor(() =>
      expect(sessionStorage.getItem('compareintel_verdict_comparison:saved')).toContain('saved')
    )
    expect(sessionStorage.getItem('compareintel_verdict_token_pick:signed-token')).toBeNull()
  })
})
