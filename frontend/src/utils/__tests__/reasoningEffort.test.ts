import { describe, expect, it } from 'vitest'

import {
  formatMandatoryReasoningNotice,
  formatReasoningEffortIgnoredNotice,
  modelsIgnoringReasoningEffort,
  modelsWithMandatoryReasoning,
  normalizeReasoningEffort,
  selectionSupportsReasoningControl,
} from '../reasoningEffort'

const gpt5 = {
  id: 'openai/gpt-5',
  name: 'GPT-5',
  supports_reasoning_effort: true,
  supports_reasoning_toggle: false,
  reasoning_mandatory: true,
}
const haiku = {
  id: 'anthropic/claude-haiku-4.5',
  name: 'Claude Haiku 4.5',
  supports_reasoning_effort: false,
  supports_reasoning_toggle: true,
  reasoning_mandatory: false,
}
const commandA = {
  id: 'cohere/command-a',
  name: 'Command A',
  supports_reasoning_effort: false,
  supports_reasoning_toggle: false,
  reasoning_mandatory: false,
}

describe('normalizeReasoningEffort', () => {
  it('maps Default-like values to null and keeps user levels', () => {
    expect(normalizeReasoningEffort(null)).toBeNull()
    expect(normalizeReasoningEffort('default')).toBeNull()
    expect(normalizeReasoningEffort('none')).toBeNull()
    expect(normalizeReasoningEffort('off')).toBe('off')
    expect(normalizeReasoningEffort('HIGH')).toBe('high')
  })
})

describe('reasoning effort selection notices', () => {
  it('treats an empty selection as supporting the control', () => {
    expect(selectionSupportsReasoningControl([])).toBe(true)
  })

  it('disables the control when no selected model supports effort or toggle', () => {
    expect(selectionSupportsReasoningControl([commandA])).toBe(false)
    expect(selectionSupportsReasoningControl([gpt5, commandA])).toBe(true)
    expect(selectionSupportsReasoningControl([haiku])).toBe(true)
  })

  it('names models that ignore a non-Default effort', () => {
    expect(modelsIgnoringReasoningEffort([gpt5, commandA], 'high').map(m => m.name)).toEqual([
      'Command A',
    ])
    expect(modelsIgnoringReasoningEffort([haiku], 'off')).toEqual([])
    expect(modelsIgnoringReasoningEffort([haiku], 'low').map(m => m.name)).toEqual([
      'Claude Haiku 4.5',
    ])
    expect(modelsIgnoringReasoningEffort([commandA], null)).toEqual([])
  })

  it('names mandatory models only when Off is chosen', () => {
    expect(modelsWithMandatoryReasoning([gpt5, commandA], 'off').map(m => m.name)).toEqual([
      'GPT-5',
    ])
    expect(modelsWithMandatoryReasoning([gpt5], 'high')).toEqual([])
  })

  it('formats quiet notice copy', () => {
    expect(formatReasoningEffortIgnoredNotice(['Command A'])).toBe(
      'Command A ignores the reasoning effort setting.'
    )
    expect(formatMandatoryReasoningNotice(['GPT-5', 'GPT-5 Mini'])).toBe(
      'GPT-5 and GPT-5 Mini still use reasoning (cannot be turned off).'
    )
  })
})
