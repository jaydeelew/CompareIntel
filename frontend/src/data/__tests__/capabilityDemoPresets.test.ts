import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, it, expect } from 'vitest'

import type { ModelsByProvider, User } from '../../types'
import {
  CAPABILITY_DEMO_PRESETS,
  CAPABILITY_DEMO_SUBMIT_DELAY_MS,
  pickTwoDemoModels,
} from '../capabilityDemoPresets'

/** Minimal model factory. */
function m(
  id: string,
  provider: string,
  tierAccess: 'unregistered' | 'free' | 'paid' = 'unregistered',
  opts: {
    available?: boolean
    supports_image_generation?: boolean
    is_thinking_model?: boolean
  } = {}
) {
  return {
    id,
    name: id,
    description: '',
    category: '',
    provider,
    tier_access: tierAccess,
    available: opts.available ?? true,
    supports_image_generation: opts.supports_image_generation ?? false,
    is_thinking_model: opts.is_thinking_model ?? false,
  }
}

const FIXTURE: ModelsByProvider = {
  Google: [
    m('google/gemini-2.5-flash', 'Google'),
    m('google/gemma-4-31b-it', 'Google'),
    m('google/gemini-2.5-flash-image', 'Google', 'free', { supports_image_generation: true }),
  ],
  xAI: [m('x-ai/grok-4.20', 'xAI')],
  DeepSeek: [m('deepseek/deepseek-v4.1-flash-1017', 'DeepSeek')],
  OpenAI: [m('openai/gpt-oss-120b', 'OpenAI')],
  Meta: [m('meta-llama/llama-4-scout', 'Meta')],
  Microsoft: [m('microsoft/phi-4', 'Microsoft')],
  Qwen: [m('qwen/qwen3-coder-next', 'Qwen')],
}

describe('CAPABILITY_DEMO_PRESETS', () => {
  it('has entries for all four tile ids', () => {
    expect(Object.keys(CAPABILITY_DEMO_PRESETS)).toEqual(
      expect.arrayContaining([
        'natural-language',
        'code-generation',
        'formatted-math',
        'image-creation',
      ])
    )
  })

  it('image-creation hints are the two anonymous Google image models', () => {
    expect(CAPABILITY_DEMO_PRESETS['image-creation'].preferredModelIds).toEqual([
      'google/gemini-2.5-flash-image',
      'google/gemini-3.1-flash-lite-image',
    ])
  })

  it('each preset has a non-empty prompt and buttonLabel', () => {
    for (const preset of Object.values(CAPABILITY_DEMO_PRESETS)) {
      expect(preset.prompt.length).toBeGreaterThan(10)
      expect(preset.buttonLabel.length).toBeGreaterThan(0)
    }
  })

  it('uses a sensible delay before auto-submit after prefilling the composer', () => {
    expect(CAPABILITY_DEMO_SUBMIT_DELAY_MS).toBeGreaterThanOrEqual(1000)
    expect(CAPABILITY_DEMO_SUBMIT_DELAY_MS).toBeLessThanOrEqual(8000)
  })
})

describe('pickTwoDemoModels', () => {
  it('picks two models from different providers when possible', () => {
    const result = pickTwoDemoModels('natural-language', FIXTURE, false, null)
    expect(result).not.toBeNull()
    expect(result).toHaveLength(2)
    expect(result![0]).not.toBe(result![1])
  })

  it('prefers preferred model ids listed in the preset', () => {
    const result = pickTwoDemoModels('natural-language', FIXTURE, false, null)
    const preset = CAPABILITY_DEMO_PRESETS['natural-language']
    const preferred = new Set(preset.preferredModelIds)
    const matchCount = result!.filter(id => preferred.has(id)).length
    expect(matchCount).toBeGreaterThanOrEqual(1)
  })

  it('pins the three text demos to selectable unregistered models', () => {
    expect(CAPABILITY_DEMO_PRESETS['natural-language'].preferredModelIds).toEqual([
      'meta-llama/llama-4-scout',
      'microsoft/phi-4',
    ])
    expect(CAPABILITY_DEMO_PRESETS['code-generation'].preferredModelIds).toEqual([
      'qwen/qwen3-coder-next',
      'meta-llama/llama-4-scout',
    ])
    expect(CAPABILITY_DEMO_PRESETS['formatted-math'].preferredModelIds).toEqual([
      'meta-llama/llama-4-scout',
      'qwen/qwen3-coder-next',
    ])
    expect(CAPABILITY_DEMO_PRESETS['formatted-math'].prompt).not.toMatch(/[$\\]/)
    expect(pickTwoDemoModels('natural-language', FIXTURE, false, null)).toEqual([
      'meta-llama/llama-4-scout',
      'microsoft/phi-4',
    ])
    expect(pickTwoDemoModels('code-generation', FIXTURE, false, null)).toEqual([
      'qwen/qwen3-coder-next',
      'meta-llama/llama-4-scout',
    ])
    expect(pickTwoDemoModels('formatted-math', FIXTURE, false, null)).toEqual([
      'meta-llama/llama-4-scout',
      'qwen/qwen3-coder-next',
    ])
  })

  it('returns null when fewer than 2 selectable models', () => {
    const small: ModelsByProvider = {
      Google: [m('google/gemini-2.5-flash', 'Google')],
    }
    expect(pickTwoDemoModels('natural-language', small, false, null)).toBeNull()
  })

  it('returns null for unknown tile id', () => {
    expect(pickTwoDemoModels('nonexistent', FIXTURE, false, null)).toBeNull()
  })

  it('excludes image-generation models for text-mode tiles', () => {
    const result = pickTwoDemoModels('natural-language', FIXTURE, false, null)
    expect(result).not.toBeNull()
    expect(result).not.toContain('google/gemini-2.5-flash-image')
  })

  it('picks only image-generation models for image-mode tile (free user)', () => {
    const withImageModels: ModelsByProvider = {
      Google: [
        m('google/gemini-2.5-flash', 'Google'),
        m('google/gemini-2.5-flash-image', 'Google', 'free', { supports_image_generation: true }),
      ],
      OpenAI: [
        m('openai/gpt-oss-120b', 'OpenAI'),
        m('openai/gpt-5-image-mini', 'OpenAI', 'free', { supports_image_generation: true }),
      ],
    }
    const freeUser = { subscription_tier: 'free' } as User
    const result = pickTwoDemoModels('image-creation', withImageModels, true, freeUser)
    expect(result).not.toBeNull()
    expect(result).toHaveLength(2)
    result!.forEach(id => {
      expect(id).toMatch(/image/)
    })
    expect(result).not.toContain('google/gemini-2.5-flash')
    expect(result).not.toContain('openai/gpt-oss-120b')
  })

  it('returns null for image-mode tile when no image models available', () => {
    const textOnly: ModelsByProvider = {
      Google: [m('google/gemini-2.5-flash', 'Google')],
      xAI: [m('x-ai/grok-4.20', 'xAI')],
    }
    const freeUser = { subscription_tier: 'free' } as User
    expect(pickTwoDemoModels('image-creation', textOnly, true, freeUser)).toBeNull()
  })

  it('picks both anonymous Google image models, including the thinking lite model', () => {
    const anonymousImages: ModelsByProvider = {
      Google: [
        m('google/gemini-2.5-flash-image', 'Google', 'unregistered', {
          supports_image_generation: true,
        }),
        m('google/gemini-3.1-flash-lite-image', 'Google', 'unregistered', {
          supports_image_generation: true,
          is_thinking_model: true,
        }),
        m('google/gemini-3-pro-image', 'Google', 'paid', { supports_image_generation: true }),
      ],
      OpenAI: [m('openai/gpt-5-image', 'OpenAI', 'paid', { supports_image_generation: true })],
    }
    expect(pickTwoDemoModels('image-creation', anonymousImages, false, null)).toEqual([
      'google/gemini-2.5-flash-image',
      'google/gemini-3.1-flash-lite-image',
    ])
  })

  it('returns null for image-mode tile for unregistered users (no image models at unregistered tier)', () => {
    const withImageModels: ModelsByProvider = {
      Google: [
        m('google/gemini-2.5-flash', 'Google'),
        m('google/gemini-2.5-flash-image', 'Google', 'free', { supports_image_generation: true }),
      ],
    }
    expect(pickTwoDemoModels('image-creation', withImageModels, false, null)).toBeNull()
  })

  it('modeOverride lets image-mode tile fall back to text models', () => {
    const mixed: ModelsByProvider = {
      Google: [
        m('google/gemini-2.5-flash', 'Google'),
        m('google/gemini-2.5-flash-image', 'Google', 'free', { supports_image_generation: true }),
      ],
      xAI: [m('x-ai/grok-4.20', 'xAI')],
    }
    // Without override: unregistered user gets null (no image models)
    expect(pickTwoDemoModels('image-creation', mixed, false, null)).toBeNull()
    // With text override: picks text models instead
    const result = pickTwoDemoModels('image-creation', mixed, false, null, 'text')
    expect(result).not.toBeNull()
    expect(result).toHaveLength(2)
    expect(result).not.toContain('google/gemini-2.5-flash-image')
  })

  it('excludes unavailable models', () => {
    const withUnavailable: ModelsByProvider = {
      Google: [m('google/gemini-2.5-flash', 'Google', 'unregistered', { available: false })],
      xAI: [m('x-ai/grok-4.20', 'xAI')],
      DeepSeek: [m('deepseek/deepseek-v4.1-flash-1017', 'DeepSeek')],
    }
    const result = pickTwoDemoModels('natural-language', withUnavailable, false, null)
    expect(result).not.toBeNull()
    expect(result).not.toContain('google/gemini-2.5-flash')
  })

  it('excludes paid models for unregistered users', () => {
    const withPaid: ModelsByProvider = {
      Anthropic: [m('anthropic/claude-sonnet-5.5', 'Anthropic', 'paid')],
      Google: [m('google/gemini-2.5-flash', 'Google')],
      xAI: [m('x-ai/grok-4.20', 'xAI')],
    }
    const result = pickTwoDemoModels('natural-language', withPaid, false, null)
    expect(result).not.toBeNull()
    expect(result).not.toContain('anthropic/claude-sonnet-5.5')
  })

  it('excludes thinking models for faster demos', () => {
    const withThinking: ModelsByProvider = {
      Qwen: [m('qwen/qwen3.8-max-0902', 'Qwen', 'unregistered', { is_thinking_model: true })],
      DeepSeek: [m('deepseek/deepseek-v4.1-flash-1017', 'DeepSeek')],
      Google: [m('google/gemini-2.5-flash', 'Google')],
    }
    const result = pickTwoDemoModels('natural-language', withThinking, false, null)
    expect(result).not.toBeNull()
    expect(result).not.toContain('qwen/qwen3.8-max-0902')
  })

  it('text demos stay on non-thinking anonymous lineup models', () => {
    const here = dirname(fileURLToPath(import.meta.url))
    const registryPath = [
      join(here, '../../../../backend/data/models_registry.json'),
      '/data/models_registry.json',
    ].find(candidate => existsSync(candidate))
    expect(registryPath, 'models_registry.json').toBeTruthy()
    const registry = JSON.parse(readFileSync(registryPath!, 'utf-8')) as {
      models_by_provider: Record<
        string,
        Array<{
          id: string
          is_thinking_model?: boolean
          supports_image_generation?: boolean
          available?: boolean
        }>
      >
      unregistered_tier_models: string[]
      image_unregistered_tier_models: string[]
      free_tier_additional_models: string[]
    }
    const anonymous = new Set([
      ...registry.unregistered_tier_models,
      ...registry.image_unregistered_tier_models,
    ])
    const free = new Set(registry.free_tier_additional_models)
    const byId = new Map<string, { is_thinking_model?: boolean }>()
    const catalog: ModelsByProvider = {}
    for (const [provider, models] of Object.entries(registry.models_by_provider)) {
      catalog[provider] = models.map(model => {
        byId.set(model.id, model)
        const tier_access = anonymous.has(model.id)
          ? 'unregistered'
          : free.has(model.id)
            ? 'free'
            : 'paid'
        return { ...model, provider, tier_access, available: model.available ?? true }
      })
    }

    expect(byId.get('qwen/qwen4-35b-a3b')?.is_thinking_model).toBe(true)
    expect(anonymous.has('qwen/qwen4-35b-a3b')).toBe(true)

    for (const [tileId, preset] of Object.entries(CAPABILITY_DEMO_PRESETS)) {
      if ((preset.mode ?? 'text') === 'image') continue
      for (const id of preset.preferredModelIds) {
        expect(anonymous.has(id), `${tileId} ${id}`).toBe(true)
        expect(byId.get(id)?.is_thinking_model, `${tileId} ${id}`).not.toBe(true)
      }
      const pair = pickTwoDemoModels(tileId, catalog, false, null)
      expect(pair, tileId).not.toBeNull()
      for (const id of pair!) {
        expect(anonymous.has(id), `${tileId} picked ${id}`).toBe(true)
        expect(byId.get(id)?.is_thinking_model, `${tileId} picked ${id}`).not.toBe(true)
      }
      expect(pair).not.toContain('qwen/qwen4-35b-a3b')
    }
  })

  it('falls back to same-provider pair when only one provider available', () => {
    const singleProvider: ModelsByProvider = {
      Google: [m('google/gemini-2.5-flash', 'Google'), m('google/gemma-4-31b-it', 'Google')],
    }
    const result = pickTwoDemoModels('natural-language', singleProvider, false, null)
    expect(result).not.toBeNull()
    expect(result).toHaveLength(2)
    expect(result![0]).not.toBe(result![1])
  })
})
