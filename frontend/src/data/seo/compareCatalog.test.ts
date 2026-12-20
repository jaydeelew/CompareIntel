import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it, vi } from 'vitest'

import { compareIntelTier, selectComparePairs } from '../../../scripts/lib/compareCatalog.js'
import seoCatalog from '../generated/seoCatalog.json'

const registryPath = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../backend/data/models_registry.json'
)
const registry = JSON.parse(readFileSync(registryPath, 'utf-8')) as {
  models_by_provider: Record<string, Array<{ id: string }>>
}

function registryIds(): Set<string> {
  const ids = new Set<string>()
  for (const models of Object.values(registry.models_by_provider)) {
    for (const model of models) ids.add(model.id)
  }
  return ids
}

describe('selectComparePairs', () => {
  it('skips a pair whose model is missing from the registry and warns', () => {
    const warn = vi.fn()
    const kept = selectComparePairs(
      [
        {
          a: 'anthropic/claude-opus-5',
          b: 'openai/gpt-5.5',
          path: '/compare/claude-opus-5-vs-gpt-5-5',
          reason: 'kept',
        },
        {
          a: 'anthropic/claude-opus-5',
          b: 'missing/not-in-registry',
          path: '/compare/claude-opus-5-vs-not-in-registry',
          reason: 'dropped',
        },
      ],
      {
        knownIds: new Set(['anthropic/claude-opus-5', 'openai/gpt-5.5']),
        skipIds: new Set(),
        buildPath: (a: string, b: string) => `/compare/${a}-vs-${b}`,
        warn,
      }
    )

    expect(kept.map((pair: { path: string }) => pair.path)).toEqual([
      '/compare/claude-opus-5-vs-gpt-5-5',
    ])
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('not in the model registry (missing/not-in-registry)')
    )
  })

  it('keeps a pair when one model has no featured page id in the known set', () => {
    const kept = selectComparePairs(
      [{ a: 'moonshotai/kimi-k3', b: 'z-ai/glm-5.2', reason: 'open weight' }],
      {
        knownIds: new Set(['moonshotai/kimi-k3', 'z-ai/glm-5.2']),
        skipIds: new Set(),
        buildPath: () => '/compare/kimi-k3-vs-glm-5-2',
        warn: () => {},
      }
    )
    expect(kept).toHaveLength(1)
    expect(kept[0].path).toBe('/compare/kimi-k3-vs-glm-5-2')
  })
})

describe('compareIntelTier', () => {
  it('matches the registry allowlists', () => {
    expect(compareIntelTier('openai/gpt-5-nano', registry).tierLabel).toBe(
      'Available without an account'
    )
    expect(compareIntelTier('google/gemini-3.6-flash', registry).tierLabel).toBe('Free account')
    expect(compareIntelTier('anthropic/claude-opus-5', registry).tierLabel).toBe('Paid plan')
  })
})

describe('generated compare catalog', () => {
  it('only publishes pairs whose models are in the registry', () => {
    const ids = registryIds()
    expect(seoCatalog.comparePairs.length).toBeGreaterThanOrEqual(15)
    for (const pair of seoCatalog.comparePairs) {
      expect(ids.has(pair.a)).toBe(true)
      expect(ids.has(pair.b)).toBe(true)
      expect(pair.rows.some(row => row.key === 'compareIntelAccess')).toBe(true)
    }
  })

  it('omits the model-page link when the model is not featured', () => {
    const pair = seoCatalog.comparePairs.find(item => item.path === '/compare/kimi-k3-vs-glm-5-2')
    expect(pair).toBeDefined()
    const kimi = pair!.models.find(model => model.id === 'moonshotai/kimi-k3')
    const glm = pair!.models.find(model => model.id === 'z-ai/glm-5.2')
    expect(kimi?.modelPath).toBe('/models/kimi-k3')
    expect(glm?.modelPath).toBeNull()
    expect(glm?.name).toBe('Glm 5.2')
  })
})
