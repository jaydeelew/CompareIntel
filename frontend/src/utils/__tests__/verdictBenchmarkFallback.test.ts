import { describe, expect, it } from 'vitest'

import { HELP_ME_CHOOSE_CATEGORIES } from '../../data/helpMeChooseRecommendations'
import { BENCHMARK_BASED_LABEL, benchmarkFallbackForCategory } from '../verdictBenchmarkFallback'

describe('benchmarkFallbackForCategory', () => {
  it('labels rating-site categories as benchmark-based and keeps source fields', () => {
    for (const categoryId of ['general', 'product-comparison', 'web-research', 'coding']) {
      const fallback = benchmarkFallbackForCategory(categoryId)
      const category = HELP_ME_CHOOSE_CATEGORIES.find(item => item.id === categoryId)
      expect(fallback).not.toBeNull()
      expect(fallback?.label).toBe(BENCHMARK_BASED_LABEL)
      expect(fallback?.source_type).toBe('rating_site')
      expect(fallback?.source_name).toBe(category?.source_name)
      expect(fallback?.as_of).toBe(category?.as_of)
      expect(fallback?.rows[0]?.rank).toBe(1)
      expect(fallback?.rows[0]?.source_type).toBe('rating_site')
      expect(fallback?.rows.map(row => row.modelId)).toEqual(
        category?.models.map(row => row.modelId)
      )
    }
  })

  it('records that product comparison has no dedicated benchmark', () => {
    const fallback = benchmarkFallbackForCategory('product-comparison')
    expect(fallback?.note?.toLowerCase()).toContain('no dedicated')
  })

  it('returns null for an unknown category', () => {
    expect(benchmarkFallbackForCategory('not-a-category')).toBeNull()
  })
})
