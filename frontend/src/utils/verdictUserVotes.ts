/**
 * CompareIntel user-vote winner for the verdict panel.
 *
 * A category shows a community winner only after its vote threshold is met.
 * Until then the caller keeps the public rating-site snapshot. When the
 * threshold is met, the winner is the top-voted model among the models in
 * this comparison. Models outside the comparison are ignored.
 */

import type { HelpMeChooseCategory } from '../data/helpMeChooseRecommendations'

import { modelDisplayLabel } from './retiredConversationModels'
import { firstRankedAmongSelected, uniqueSelectedModelIds } from './verdictPopularRating'

/** A listed model needs this many Best Response votes before it can win. */
export const COMMUNITY_VOTE_MIN_VOTES = 200

/** Those votes must be against at least this many different opponent models. */
export const COMMUNITY_VOTE_MIN_OPPONENTS = 5

export interface CommunityVoteRow {
  modelId: string
  votes: number
  opponents: number
}

export interface CommunityVoteRanking {
  /** False keeps the benchmark-based rating-site fallback. */
  qualified: boolean
  rows: readonly CommunityVoteRow[]
}

export interface CommunityVoteCoverage {
  winner: CommunityVoteWinner | null
  selectedCount: number
  coveredCount: number
  /** Selected models that have no qualifying vote row. */
  missingNames: string[]
}

export interface CommunityVoteWinner {
  modelId: string
  modelName: string
}

function compareWinners(a: CommunityVoteRow, b: CommunityVoteRow): number {
  if (b.votes !== a.votes) return b.votes - a.votes
  if (a.modelId < b.modelId) return -1
  if (a.modelId > b.modelId) return 1
  return 0
}

/**
 * Top-voted selected model. Returns null when the category has not qualified,
 * or when none of the selected models clear the per-model threshold.
 * Equal vote totals pick the lexicographically smaller model id.
 */
export function communityVoteCoverage(
  ranking: CommunityVoteRanking | null | undefined,
  selectedModelIds: readonly string[],
  allModels: Array<{ id: string; name: string }>
): CommunityVoteCoverage {
  const selectedIds = uniqueSelectedModelIds(selectedModelIds)
  const label = (modelId: string) => modelDisplayLabel(modelId, allModels)
  const empty: CommunityVoteCoverage = {
    winner: null,
    selectedCount: selectedIds.length,
    coveredCount: 0,
    missingNames: selectedIds.map(label),
  }
  if (!ranking?.qualified || selectedIds.length === 0) return empty
  const selected = new Set(selectedIds)
  const eligible = ranking.rows.filter(
    row =>
      selected.has(row.modelId) &&
      row.votes >= COMMUNITY_VOTE_MIN_VOTES &&
      row.opponents >= COMMUNITY_VOTE_MIN_OPPONENTS
  )
  const eligibleIds = new Set(eligible.map(row => row.modelId))
  const missingIds = selectedIds.filter(modelId => !eligibleIds.has(modelId))
  if (eligible.length === 0) {
    return { ...empty, missingNames: missingIds.map(label) }
  }
  const top = [...eligible].sort(compareWinners)[0]
  return {
    winner: {
      modelId: top.modelId,
      modelName: label(top.modelId),
    },
    selectedCount: selectedIds.length,
    coveredCount: selectedIds.length - missingIds.length,
    missingNames: missingIds.map(label),
  }
}

export function pickCommunityVoteWinner(
  ranking: CommunityVoteRanking | null | undefined,
  selectedModelIds: readonly string[],
  allModels: Array<{ id: string; name: string }>
): CommunityVoteWinner | null {
  return communityVoteCoverage(ranking, selectedModelIds, allModels).winner
}

/**
 * Catalog path. `user_votes` rows are already best-first and only published
 * once the category threshold is met. Any other source keeps the fallback.
 */
export function communityWinnerFromCategory(
  category: HelpMeChooseCategory | null,
  selectedModelIds: readonly string[],
  allModels: Array<{ id: string; name: string }>
): CommunityVoteWinner | null {
  if (!category || category.source_type !== 'user_votes' || category.unranked) return null
  const top = firstRankedAmongSelected(category.models, selectedModelIds)
  if (!top) return null
  return {
    modelId: top.modelId,
    modelName: modelDisplayLabel(top.modelId, allModels),
  }
}

/**
 * Dev-server fixture so the qualified section can be screenshotted.
 * Production builds drop the body because `import.meta.env.DEV` is false.
 * An unselected leaderboard leader is included with more votes than anyone
 * in the comparison, and must not become the winner.
 */
export function devPreviewCommunityVotes(
  search: string,
  selectedModelIds: readonly string[]
): CommunityVoteRanking | undefined {
  if (!import.meta.env.DEV) return undefined
  if (new URLSearchParams(search).get('previewCommunityVotes') !== '1') return undefined
  const selected = [...new Set(selectedModelIds.filter(Boolean))].sort()
  if (selected.length === 0) return undefined
  return {
    qualified: true,
    rows: [
      { modelId: 'anthropic/claude-fable-5.2', votes: 9000, opponents: 30 },
      ...selected.map((modelId, index) => ({
        modelId,
        votes: 400 - index * 50,
        opponents: 6,
      })),
    ],
  }
}
