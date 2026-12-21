/**
 * Tests for Help Me Choose recommendations data
 *
 * Ensures benchmark-based ordering is correct: within each category, models
 * with comparable numeric scores must appear in descending order (best first).
 * Also fails CI if any ranked model is missing from the active lineup.
 */

import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, it, expect } from 'vitest'

import {
  HELP_ME_CHOOSE_CATEGORIES,
  helpMeChooseCategoriesWithGeneralLast,
} from '../helpMeChooseRecommendations'

/** Active lineup: models_registry.json models_by_provider (same catalog as GET /models). */
function loadActiveLineupIds(): Set<string> {
  const here = dirname(fileURLToPath(import.meta.url))
  const candidates = [
    join(here, '../../../../backend/data/models_registry.json'),
    '/data/models_registry.json',
  ]
  const registryPath = candidates.find(candidate => existsSync(candidate))
  if (!registryPath) {
    throw new Error(
      'models_registry.json not found. Help Me Choose must stay in sync with ' +
        'backend/data/models_registry.json models_by_provider.'
    )
  }
  const registry = JSON.parse(readFileSync(registryPath, 'utf-8')) as {
    models_by_provider?: Record<string, Array<{ id?: string }>>
  }
  const ids = new Set<string>()
  for (const models of Object.values(registry.models_by_provider ?? {})) {
    for (const model of models) {
      if (model.id) ids.add(model.id)
    }
  }
  if (ids.size === 0) {
    throw new Error('Active model lineup is empty (models_by_provider has no ids).')
  }
  return ids
}

/** Extract primary numeric score from evidence for ordering checks. Returns null if no comparable score. */
function extractPrimaryScore(categoryId: string, evidence: string): number | null {
  // Blended boards lead with a within-board percentile, then the raw score.
  const percentile = evidence.match(/Percentile\s+(\d+\.?\d*)\s*%/i)
  if (percentile) return parseFloat(percentile[1])
  const arenaScore = evidence.match(/Arena Score\s+(\d+\.?\d*)/i)
  if (arenaScore) return parseFloat(arenaScore[1])

  // Percentage (SWE-Bench, MMLU-Pro, etc.)
  const pctMatch = evidence.match(/(\d+\.?\d*)\s*%/)
  if (pctMatch) return parseFloat(pctMatch[1])

  // Mazur Writing Score (decimal, e.g. 8.561)
  if (categoryId === 'writing') {
    const mazurMatch = evidence.match(/Mazur[^:]*:\s*(\d+\.\d+)/i)
    if (mazurMatch) return parseFloat(mazurMatch[1])
    // Creative Writing Arena Elo (e.g. 1490 Elo or 1455–1461 Elo)
    const eloMatch = evidence.match(/(\d+)(?:\s*[–-]\s*\d+)?\s*Elo/i)
    if (eloMatch) return parseInt(eloMatch[1], 10)
  }

  // MRCR /100 (e.g. 93/100, 93.0/100, 76/100) - capture full number to avoid matching "0" from "93.0/100"
  const fracMatch = evidence.match(/(\d+\.?\d*)\s*\/\s*100\b/)
  if (fracMatch) return parseFloat(fracMatch[1])
  if (categoryId === 'long-context') {
    const mrcrMatch = evidence.match(/(?:llmdb|Michelangelo)[^:]*:\s*(\d+\.?\d*)/i)
    if (mrcrMatch) return parseFloat(mrcrMatch[1])
  }

  // Cost-effective: $X.XX/1M tokens
  if (categoryId === 'cost-effective') {
    const costMatch = evidence.match(/\$\s*(\d+\.?\d*)\s*\/\s*1\s*M/i)
    if (costMatch) return parseFloat(costMatch[1])
  }

  // Fast: XXX t/s (tokens per second)
  if (categoryId === 'fast') {
    const tpsMatch = evidence.match(/(\d+\.?\d*)\s*t\/s/i)
    if (tpsMatch) return parseFloat(tpsMatch[1])
  }

  // Image-generation: Text-to-Image Arena (kearai.com): 1237
  if (categoryId === 'image-generation') {
    const arenaMatch = evidence.match(/Arena[^:]*:\s*(\d+\.?\d*)/i)
    if (arenaMatch) return parseFloat(arenaMatch[1])
  }

  return null
}

/** Returns true if two scores are on comparable scales (e.g. both Mazur or both Elo for writing). */
function isSameScale(categoryId: string, scoreA: number, scoreB: number): boolean {
  if (categoryId === 'writing') {
    // Mazur: 0–10 scale; Elo: 1000+ scale
    const aMazur = scoreA < 20
    const bMazur = scoreB < 20
    if (aMazur !== bMazur) return false
  }
  // Arena Scores sit around 1000–2000. A leftover exam percent must not be
  // ordered against one.
  const aArena = scoreA >= 500
  const bArena = scoreB >= 500
  return aArena === bArena
}

/** Categories where lower score is better (e.g. cost-effective: cheaper first). */
const ASCENDING_CATEGORIES = new Set(['cost-effective'])

/** Categories that are capability lists (e.g. supports image input) rather than benchmark-ranked. */
const CAPABILITY_CATEGORIES = new Set(['images'])

/** Returns true if the model has a numeric benchmark score (should be included). */
function hasBenchmarkScore(categoryId: string, evidence: string): boolean {
  return extractPrimaryScore(categoryId, evidence) !== null
}

describe('helpMeChooseRecommendations', () => {
  describe('benchmark ordering', () => {
    for (const cat of HELP_ME_CHOOSE_CATEGORIES) {
      it(`orders ${cat.id} by primary benchmark (best first)`, () => {
        const models = cat.models

        for (let i = 1; i < models.length; i++) {
          const prevScore = extractPrimaryScore(cat.id, models[i - 1].evidence)
          const currScore = extractPrimaryScore(cat.id, models[i].evidence)

          if (
            prevScore !== null &&
            currScore !== null &&
            isSameScale(cat.id, prevScore, currScore)
          ) {
            const ascending = ASCENDING_CATEGORIES.has(cat.id)
            const ok = ascending ? prevScore <= currScore : prevScore >= currScore
            const msg = ascending
              ? `${cat.id}: ${models[i - 1].modelId} (${prevScore}) should be <= ${models[i].modelId} (${currScore})`
              : `${cat.id}: ${models[i - 1].modelId} (${prevScore}) should be >= ${models[i].modelId} (${currScore})`
            expect(ok, msg).toBe(true)
          }
        }
      })
    }
  })

  describe('data integrity', () => {
    it('has at least 2 models per category', () => {
      for (const cat of HELP_ME_CHOOSE_CATEGORIES) {
        expect(cat.models.length).toBeGreaterThanOrEqual(
          2,
          `Category ${cat.id} must have at least 2 models`
        )
      }
    })

    it('has unique model IDs within each category', () => {
      for (const cat of HELP_ME_CHOOSE_CATEGORIES) {
        const ids = cat.models.map(m => m.modelId)
        const unique = new Set(ids)
        expect(unique.size).toBe(ids.length, `Category ${cat.id} has duplicate model IDs`)
      }
    })

    it('has non-empty evidence for each model', () => {
      for (const cat of HELP_ME_CHOOSE_CATEGORIES) {
        for (const m of cat.models) {
          expect(m.evidence.trim().length).toBeGreaterThan(
            0,
            `Category ${cat.id}, model ${m.modelId} has empty evidence`
          )
        }
      }
    })

    it('only includes models with numeric benchmark scores', () => {
      for (const cat of HELP_ME_CHOOSE_CATEGORIES) {
        if (CAPABILITY_CATEGORIES.has(cat.id) || cat.unranked) continue
        for (const m of cat.models) {
          expect(
            hasBenchmarkScore(cat.id, m.evidence),
            `Category ${cat.id}, model ${m.modelId} must have a numeric benchmark score in evidence`
          ).toBe(true)
        }
      }
    })

    it('only ranks models that are in the active CompareIntel lineup', () => {
      const lineup = loadActiveLineupIds()
      const notInLineup: string[] = []
      for (const cat of HELP_ME_CHOOSE_CATEGORIES) {
        for (const model of cat.models) {
          if (!lineup.has(model.modelId)) {
            notInLineup.push(`${model.modelId} (category: ${cat.id})`)
          }
        }
      }
      expect(
        notInLineup,
        'Help Me Choose ranks models that are not in the active lineup ' +
          `(backend/data/models_registry.json models_by_provider): ${notInLineup.join(', ')}`
      ).toEqual([])
    })

    it('keeps General last and records a rating-site source on every category and row', () => {
      expect(HELP_ME_CHOOSE_CATEGORIES.at(-1)?.id).toBe('general')
      expect(helpMeChooseCategoriesWithGeneralLast(HELP_ME_CHOOSE_CATEGORIES).at(-1)?.id).toBe(
        'general'
      )
      const isoDate = /^\d{4}-\d{2}-\d{2}$/
      for (const cat of HELP_ME_CHOOSE_CATEGORIES) {
        expect(cat.source_type, cat.id).toBe('rating_site')
        expect(cat.source_name.length, cat.id).toBeGreaterThan(0)
        expect(cat.as_of, cat.id).toMatch(isoDate)
        for (const model of cat.models) {
          expect(model.source_type, `${cat.id}/${model.modelId}`).toBe('rating_site')
          expect(model.source_name.length, `${cat.id}/${model.modelId}`).toBeGreaterThan(0)
          expect(model.as_of, `${cat.id}/${model.modelId}`).toMatch(isoDate)
        }
      }
    })

    it('says product comparison has no dedicated benchmark', () => {
      const product = HELP_ME_CHOOSE_CATEGORIES.find(cat => cat.id === 'product-comparison')
      const reasoning = HELP_ME_CHOOSE_CATEGORIES.find(cat => cat.id === 'reasoning')
      expect(product?.source_note).toBe(
        'Product Comparison has no dedicated public leaderboard and uses the same LMArena hard-prompts board as Best for reasoning.'
      )
      expect(product?.source_name).toBe(reasoning?.source_name)
      expect(product?.models[0]?.source_name).toMatch(/Hard prompts/)
    })

    it('names both boards used by long context and legal', () => {
      const longContext = HELP_ME_CHOOSE_CATEGORIES.find(cat => cat.id === 'long-context')
      const legal = HELP_ME_CHOOSE_CATEGORIES.find(cat => cat.id === 'legal')
      expect(longContext?.source_name).toBe('LMArena Document Arena + Longer queries')
      expect(legal?.source_name).toBe('VALS LegalBench + LMArena legal prompts')
      expect(longContext?.models[0]?.source_name).toMatch(/Longer queries/)
      expect(legal?.models.some(model => /LegalBench/.test(model.source_name))).toBe(true)
      expect(legal?.models.some(model => /Legal and government/.test(model.source_name))).toBe(true)
    })

    it('limits web research to models that can search the web', () => {
      const here = dirname(fileURLToPath(import.meta.url))
      const registryPath = [
        join(here, '../../../../backend/data/models_registry.json'),
        '/data/models_registry.json',
      ].find(candidate => existsSync(candidate))
      if (!registryPath) throw new Error('models_registry.json not found')
      const registry = JSON.parse(readFileSync(registryPath, 'utf-8')) as {
        models_by_provider?: Record<
          string,
          Array<{
            id?: string
            supports_web_search?: boolean
            supports_image_generation?: boolean
            category?: string
          }>
        >
      }
      const byId = new Map<string, { web: boolean; image: boolean }>()
      for (const models of Object.values(registry.models_by_provider ?? {})) {
        for (const model of models) {
          if (!model.id) continue
          byId.set(model.id, {
            web: model.supports_web_search === true,
            image: model.supports_image_generation === true || model.category === 'Image',
          })
        }
      }
      const web = HELP_ME_CHOOSE_CATEGORIES.find(cat => cat.id === 'web-research')
      expect(web?.models.length).toBeGreaterThanOrEqual(2)
      for (const model of web?.models ?? []) {
        const row = byId.get(model.modelId)
        expect(row?.web, model.modelId).toBe(true)
        expect(row?.image, model.modelId).toBe(false)
      }
    })
  })
})
