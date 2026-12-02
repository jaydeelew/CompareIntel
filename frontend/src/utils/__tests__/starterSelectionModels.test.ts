import { describe, expect, it } from 'vitest'

import type { ModelsByProvider } from '../../types'
import {
  DEFAULT_MODEL_PRIORITY,
  getProvidersForModelIds,
  resolveStarterSelectionModelIds,
  selectStarterSelectionModels,
} from '../starterSelectionModels'

function createModel(id: string, provider: string, tier: 'unregistered' | 'paid' = 'unregistered') {
  return {
    id,
    name: id,
    description: 'test',
    category: provider.toLowerCase(),
    provider,
    available: true,
    tier_access: tier,
  }
}

describe('starterSelectionModels', () => {
  const registry: ModelsByProvider = {
    Anthropic: [createModel('anthropic/claude-sonnet-5.5', 'Anthropic')],
    OpenAI: [createModel('openai/gpt-5.2', 'OpenAI')],
    Google: [
      createModel('google/gemini-2.5-flash', 'Google'),
      createModel('google/gemma-4-31b-it', 'Google'),
    ],
    DeepSeek: [createModel('deepseek/deepseek-v4.1-flash-1017', 'DeepSeek')],
  }

  it('picks the same two models as Starter Selection priority list', () => {
    expect(resolveStarterSelectionModelIds(registry)).toEqual([
      'anthropic/claude-sonnet-5.5',
      'openai/gpt-5.2',
    ])
  })

  it('uses Gemini 3.8 Flash as the third starter model', () => {
    expect(DEFAULT_MODEL_PRIORITY[2]).toBe('google/gemini-3.8-flash')
    expect(DEFAULT_MODEL_PRIORITY).not.toContain('google/gemini-2.5-flash')
    expect(
      selectStarterSelectionModels(
        new Set([
          'google/gemini-2.5-flash',
          'google/gemini-3.8-flash',
          'deepseek/deepseek-v4.1-flash-1017',
        ])
      )
    ).toEqual(['google/gemini-3.8-flash', 'deepseek/deepseek-v4.1-flash-1017'])
  })

  it('falls back when fewer than two priority models exist', () => {
    const sparse: ModelsByProvider = {
      Google: [createModel('google/gemma-4-31b-it', 'Google')],
    }
    expect(selectStarterSelectionModels(new Set(['google/gemma-4-31b-it']))).toEqual([
      'google/gemma-4-31b-it',
    ])
    expect(resolveStarterSelectionModelIds(sparse)).toEqual(['google/gemma-4-31b-it'])
  })

  it('lists providers that host the resolved model ids', () => {
    const ids = resolveStarterSelectionModelIds(registry)
    expect(getProvidersForModelIds(registry, ids).sort()).toEqual(['Anthropic', 'OpenAI'])
  })
})
