import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  isTutorialSelectionAckLocked,
  lockTutorialSelectionAck,
  TUTORIAL_SELECTION_ACK_MS,
  unlockTutorialSelectionAck,
  useDeferredTutorialSelectionAdvance,
} from '../useDeferredTutorialSelectionAdvance'

describe('useDeferredTutorialSelectionAdvance', () => {
  afterEach(() => {
    unlockTutorialSelectionAck('anthropic/claude-sonnet-5.5')
    unlockTutorialSelectionAck('openai/gpt-5.2')
    vi.useRealTimers()
  })

  it('uses one pause under a second for every select step', () => {
    expect(TUTORIAL_SELECTION_ACK_MS).toBe(750)
    expect(TUTORIAL_SELECTION_ACK_MS).toBeGreaterThan(600)
    expect(TUTORIAL_SELECTION_ACK_MS).toBeLessThan(1000)
  })

  it('advances once after the pause and ignores an uncheck while the check is showing', () => {
    vi.useFakeTimers()
    const onAdvance = vi.fn()
    const modelId = 'anthropic/claude-sonnet-5.5'
    const { rerender, unmount } = renderHook(
      (enabled: boolean) => useDeferredTutorialSelectionAdvance({ enabled, modelId, onAdvance }),
      { initialProps: false }
    )

    rerender(true)
    expect(onAdvance).not.toHaveBeenCalled()
    expect(isTutorialSelectionAckLocked(modelId)).toBe(true)

    act(() => {
      vi.advanceTimersByTime(TUTORIAL_SELECTION_ACK_MS - 1)
    })
    expect(onAdvance).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(onAdvance).toHaveBeenCalledTimes(1)
    // The lock survives the advance until the step actually changes.
    expect(isTutorialSelectionAckLocked(modelId)).toBe(true)

    rerender(false)
    expect(isTutorialSelectionAckLocked(modelId)).toBe(false)
    act(() => {
      vi.advanceTimersByTime(TUTORIAL_SELECTION_ACK_MS)
    })
    expect(onAdvance).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('locks synchronously so a second tap in the same turn cannot uncheck', () => {
    const modelId = 'openai/gpt-5.2'
    lockTutorialSelectionAck(modelId)
    expect(isTutorialSelectionAckLocked(modelId)).toBe(true)
    unlockTutorialSelectionAck(modelId)
    expect(isTutorialSelectionAckLocked(modelId)).toBe(false)
  })
})
