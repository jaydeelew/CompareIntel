/**
 * Highest-ranked Help Me Choose model among the models in this comparison,
 * on the board for the prompt's category (coding, writing, vision, and so on).
 * The category list is best-first. A model that was not selected is skipped.
 * A category with no selected model does not fall back to the general board.
 * Source text and the catalog "Fetched" date come from the static evidence
 * strings. External vote totals are stripped so the panel does not surface
 * pool sizes.
 */

import {
  HELP_ME_CHOOSE_CATEGORIES,
  type HelpMeChooseCategory,
} from '../data/helpMeChooseRecommendations'

import { modelDisplayLabel } from './retiredConversationModels'
import { mapPromptToHelpMeChooseCategory } from './verdictCategory'
import { verdictSourceLines, type VerdictSourceLine } from './verdictSourceLines'

export interface PopularRating {
  categoryId: string
  categoryLabel: string
  modelId: string
  modelName: string
  source: string
  asOf: string | null
  /** Readable attribution for the board that ranked this winner. */
  sources: VerdictSourceLine[]
}

export interface PopularRatingResolution {
  /** Null when the prompt does not match a Help Me Choose category. */
  category: HelpMeChooseCategory | null
  /** Null when no selected model is on that category's ranked list. */
  rating: PopularRating | null
  /** Distinct models in this comparison. */
  selectedCount: number
  /** How many of those models appear on the category list. */
  coveredCount: number
  /** Display names of selected models that are absent from the category list. */
  missingNames: string[]
}

export function uniqueSelectedModelIds(selectedModelIds: readonly string[]): string[] {
  const seen = new Set<string>()
  const ids: string[] = []
  for (const modelId of selectedModelIds) {
    if (!modelId || seen.has(modelId)) continue
    seen.add(modelId)
    ids.push(modelId)
  }
  return ids
}

const FETCHED_RE = /Fetched\s+(\d{4}-\d{2}-\d{2})\.?/i
const VOTE_COUNT_RE = /,?\s*\d[\d,]*\s+votes\b/gi

export function ratingSourceAndDate(evidence: string): { source: string; asOf: string | null } {
  const fetched = evidence.match(FETCHED_RE)
  const asOf = fetched?.[1] ?? null
  const source = evidence
    .replace(FETCHED_RE, '')
    .replace(VOTE_COUNT_RE, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,)])/g, '$1')
    .trim()
    .replace(/[.\s]+$/, '')
  return { source, asOf }
}

/**
 * Earliest row whose id is in the comparison. The list is best-first, so this
 * is the winner. Equal ranks keep catalog order: the earlier row wins.
 */
export function firstRankedAmongSelected<T extends { modelId: string }>(
  ranked: readonly T[],
  selectedModelIds: readonly string[]
): T | null {
  if (selectedModelIds.length === 0 || ranked.length === 0) return null
  const selected = new Set(selectedModelIds)
  return ranked.find(row => selected.has(row.modelId)) ?? null
}

export function popularRatingForPrompt(
  prompt: string,
  allModels: Array<{ id: string; name: string }>,
  selectedModelIds: readonly string[]
): PopularRatingResolution {
  const match = mapPromptToHelpMeChooseCategory(prompt)
  const selectedIds = uniqueSelectedModelIds(selectedModelIds)
  if (!match.category) {
    return {
      category: null,
      rating: null,
      selectedCount: selectedIds.length,
      coveredCount: 0,
      missingNames: [],
    }
  }
  const ranked = new Set(match.category.models.map(row => row.modelId))
  const missingIds = selectedIds.filter(modelId => !ranked.has(modelId))
  return {
    category: match.category,
    rating: popularRatingForCategory(match.category, allModels, selectedIds),
    selectedCount: selectedIds.length,
    coveredCount: selectedIds.length - missingIds.length,
    missingNames: missingIds.map(modelId => modelDisplayLabel(modelId, allModels)),
  }
}

/** Server or user category. Null when that id is not a rating-site board. */
export function popularRatingForCategoryId(
  categoryId: string | null | undefined,
  allModels: Array<{ id: string; name: string }>,
  selectedModelIds: readonly string[]
): PopularRatingResolution | null {
  if (!categoryId || categoryId === 'cost-effective' || categoryId === 'fast') return null
  const category = HELP_ME_CHOOSE_CATEGORIES.find(item => item.id === categoryId) ?? null
  if (!category) return null
  const selectedIds = uniqueSelectedModelIds(selectedModelIds)
  const ranked = new Set(category.models.map(row => row.modelId))
  const missingIds = selectedIds.filter(modelId => !ranked.has(modelId))
  return {
    category,
    rating: popularRatingForCategory(category, allModels, selectedIds),
    selectedCount: selectedIds.length,
    coveredCount: selectedIds.length - missingIds.length,
    missingNames: missingIds.map(modelId => modelDisplayLabel(modelId, allModels)),
  }
}

export function popularRatingForCategory(
  category: HelpMeChooseCategory | null,
  allModels: Array<{ id: string; name: string }>,
  selectedModelIds: readonly string[]
): PopularRating | null {
  if (!category) return null
  const top = firstRankedAmongSelected(category.models, selectedModelIds)
  if (!top) return null
  const { source, asOf } = ratingSourceAndDate(top.evidence)
  return {
    categoryId: category.id,
    categoryLabel: category.label,
    modelId: top.modelId,
    modelName: modelDisplayLabel(top.modelId, allModels),
    source,
    asOf,
    sources: verdictSourceLines(top.source_name, top.as_of || asOf),
  }
}
