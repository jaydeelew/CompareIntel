/**
 * Benchmark-based rankings for the verdict panel.
 *
 * Phase 4 shows these Help Me Choose rows, labeled "benchmark-based", until a
 * category's user votes clear the thresholds. This module does not render the
 * panel. It only exposes the rows and their source_type so that fallback can
 * stay labeled as a public rating site.
 */

import {
  HELP_ME_CHOOSE_CATEGORIES,
  type HelpMeChooseSourceType,
} from '../data/helpMeChooseRecommendations'

export const BENCHMARK_BASED_LABEL = 'benchmark-based' as const

export interface BenchmarkFallbackRow {
  modelId: string
  /** 1-based rank. Null when the category is an unranked eligibility list. */
  rank: number | null
  source_type: HelpMeChooseSourceType
  source_name: string
  as_of: string
}

export interface VerdictBenchmarkFallback {
  label: typeof BENCHMARK_BASED_LABEL
  categoryId: string
  source_type: 'rating_site'
  source_name: string
  as_of: string
  unranked: boolean
  note: string | null
  rows: BenchmarkFallbackRow[]
}

/**
 * Public rating-site rows for one Help Me Choose category.
 * Returns null for user-vote or model-judged categories, and for unknown ids.
 */
export function benchmarkFallbackForCategory(categoryId: string): VerdictBenchmarkFallback | null {
  const category = HELP_ME_CHOOSE_CATEGORIES.find(item => item.id === categoryId)
  if (!category || category.source_type !== 'rating_site') {
    return null
  }
  const unranked = category.unranked === true
  return {
    label: BENCHMARK_BASED_LABEL,
    categoryId: category.id,
    source_type: category.source_type,
    source_name: category.source_name,
    as_of: category.as_of,
    unranked,
    note: category.source_note ?? null,
    rows: category.models.map((row, index) => ({
      modelId: row.modelId,
      rank: unranked ? null : index + 1,
      source_type: row.source_type,
      source_name: row.source_name,
      as_of: row.as_of,
    })),
  }
}
