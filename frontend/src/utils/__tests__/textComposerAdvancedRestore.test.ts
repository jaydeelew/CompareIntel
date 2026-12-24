import { describe, expect, it, vi } from 'vitest'

import {
  applyTextComposerAdvancedSettings,
  DEFAULT_MAX_OUTPUT_TOKENS,
  getMaxOutputTokensCapForModels,
  maxOutputTokensSliderStep,
} from '../textComposerAdvancedRestore'

describe('getMaxOutputTokensCapForModels', () => {
  const models = [
    { id: 'high', max_output_tokens: 32768 },
    { id: 'mid', max_output_tokens: 16384 },
    { id: 'low', max_output_tokens: 4096 },
    { id: 'missing' },
  ]

  it('uses the 16384 default when no model is selected', () => {
    expect(DEFAULT_MAX_OUTPUT_TOKENS).toBe(16384)
    expect(getMaxOutputTokensCapForModels([], models)).toBe(16384)
  })

  it('falls back to 16384 when a selected model omits max_output_tokens', () => {
    expect(getMaxOutputTokensCapForModels(['missing'], models)).toBe(16384)
  })

  it('uses the lowest selected-model cap, including values below 16384', () => {
    expect(getMaxOutputTokensCapForModels(['high', 'low'], models)).toBe(4096)
    expect(getMaxOutputTokensCapForModels(['mid'], models)).toBe(16384)
  })

  it('uses a slider step that can land on 16384 from 256', () => {
    expect(maxOutputTokensSliderStep(256, 16384)).toBe(256)
    expect((16384 - 256) % maxOutputTokensSliderStep(256, 16384)).toBe(0)
  })
})

describe('applyTextComposerAdvancedSettings', () => {
  it('clamps a saved maxTokens value when the selection cap drops', () => {
    const setTemperature = vi.fn()
    const setTopP = vi.fn()
    const setMaxTokens = vi.fn()

    applyTextComposerAdvancedSettings(
      { temperature: 0.7, topP: 1, maxTokens: 16384 },
      ['low'],
      [{ id: 'low', max_output_tokens: 4096 }],
      setTemperature,
      setTopP,
      setMaxTokens
    )

    expect(setMaxTokens).toHaveBeenCalledWith(4096)
  })

  it('restores a saved reasoning effort and falls back to Default', () => {
    const setTemperature = vi.fn()
    const setTopP = vi.fn()
    const setMaxTokens = vi.fn()
    const setReasoningEffort = vi.fn()

    applyTextComposerAdvancedSettings(
      { temperature: 0.7, topP: 1, maxTokens: null, reasoningEffort: 'medium' },
      ['low'],
      [{ id: 'low', max_output_tokens: 4096 }],
      setTemperature,
      setTopP,
      setMaxTokens,
      setReasoningEffort
    )
    expect(setReasoningEffort).toHaveBeenCalledWith('medium')

    applyTextComposerAdvancedSettings(
      { temperature: 0.7, topP: 1, maxTokens: null },
      ['low'],
      [{ id: 'low', max_output_tokens: 4096 }],
      setTemperature,
      setTopP,
      setMaxTokens,
      setReasoningEffort
    )
    expect(setReasoningEffort).toHaveBeenCalledWith(null)
  })
})
