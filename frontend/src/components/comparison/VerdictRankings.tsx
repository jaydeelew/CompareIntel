/**
 * Category winners for the expanded verdict panel.
 * Loaded only after Verdict is expanded so the ranking tables stay out of app-main.
 */

import { useId, useMemo, useState, type MouseEvent } from 'react'

import type { ModelConversation } from '../../types/conversation'
import { BENCHMARK_BASED_LABEL } from '../../utils/verdictBenchmarkFallback'
import {
  VERDICT_COMMUNITY_SOURCE,
  VERDICT_COMMUNITY_VOTES,
  VERDICT_POPULAR_RATING,
} from '../../utils/verdictCopy'
import { collectLatestPrompt } from '../../utils/verdictMetrics'
import {
  popularRatingForCategoryId,
  popularRatingForPrompt,
} from '../../utils/verdictPopularRating'
import { verdictNoRankingData, verdictPartialDataNote } from '../../utils/verdictRankingNote'
import {
  formatVerdictAsOf,
  verdictSourceLead,
  verdictSourceLinkLabel,
  type VerdictSourceLine,
} from '../../utils/verdictSourceLines'
import {
  communityVoteCoverage,
  communityWinnerFromCategory,
  devPreviewCommunityVotes,
  type CommunityVoteRanking,
} from '../../utils/verdictUserVotes'

import { useVerdictServerCategory } from './useVerdictServerCategory'
import { CategoryChange } from './VerdictCategoryChange'

function PopularSources({
  categoryLabel,
  sources,
  sourceNote,
}: {
  categoryLabel: string
  sources: readonly VerdictSourceLine[]
  sourceNote?: string | null
}) {
  const listId = useId()
  const [open, setOpen] = useState(true)
  if (sources.length === 0) return null
  return (
    <div className="verdict-sources">
      <p className="verdict-sources-lead" data-testid="verdict-popular-source-lead">
        {sourceNote ? 'Highest among the models you compared.' : verdictSourceLead(categoryLabel)}
      </p>
      {sourceNote ? (
        <p className="verdict-sources-note" data-testid="verdict-popular-source-note">
          {sourceNote}
        </p>
      ) : null}
      <button
        type="button"
        className="verdict-sources-toggle"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen(value => !value)}
      >
        Sources
      </button>
      <ul
        id={listId}
        className="verdict-sources-list"
        data-testid="verdict-popular-source"
        hidden={!open}
      >
        {sources.map(source => {
          const asOf = formatVerdictAsOf(source.asOf)
          const linkLabel = verdictSourceLinkLabel(source.name, source.href)
          return (
            <li key={`${source.name}-${source.asOf ?? ''}`} className="verdict-source">
              <span className="verdict-source-label">Source</span>
              {source.href ? (
                <a
                  className="verdict-source-link"
                  href={source.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {linkLabel}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              ) : (
                <span className="verdict-source-name">{source.name}</span>
              )}
              <span className="verdict-source-label">Measures</span>
              <span className="verdict-source-measures">{source.measures}</span>
              {asOf ? (
                <>
                  <span className="verdict-source-label">As of</span>
                  <span className="verdict-source-date" data-testid="verdict-popular-asof">
                    <span className="verdict-source-date-prefix">As of </span>
                    {asOf}
                  </span>
                </>
              ) : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export interface VerdictRankingsProps {
  conversations: ModelConversation[]
  allModels: Array<{ id: string; name: string }>
  onOpenHelpMeChoose?: (options?: { scrollToCategoryId?: string }) => void
  /**
   * Qualified CompareIntel vote rows for this category. Omit to use a
   * published user_votes catalog, or the dev preview when that flag is set.
   * A ranking that has not qualified keeps the benchmark-based label.
   */
  communityVotes?: CommunityVoteRanking | null
  /** Signed verdict token. Its category wins over the keyword match. */
  verdictToken?: string | null
  verdictConversationRaw?: string | number | null
}

export default function VerdictRankings({
  conversations,
  allModels,
  onOpenHelpMeChoose,
  communityVotes,
  verdictToken = null,
  verdictConversationRaw = null,
}: VerdictRankingsProps) {
  const prompt = useMemo(() => collectLatestPrompt(conversations), [conversations])
  const selectedModelIds = useMemo(() => {
    const ids: string[] = []
    const seen = new Set<string>()
    for (const conversation of conversations) {
      const modelId = conversation?.modelId
      if (!modelId || seen.has(modelId)) continue
      seen.add(modelId)
      ids.push(modelId)
    }
    return ids
  }, [conversations])
  const voteRanking =
    communityVotes !== undefined
      ? communityVotes
      : devPreviewCommunityVotes(
          typeof window === 'undefined' ? '' : window.location.search,
          selectedModelIds
        )
  const serverCategory = useVerdictServerCategory(verdictToken, verdictConversationRaw)
  const popularResolution = useMemo(() => {
    const fromServer = popularRatingForCategoryId(
      serverCategory.categoryId,
      allModels,
      selectedModelIds
    )
    return fromServer ?? popularRatingForPrompt(prompt, allModels, selectedModelIds)
  }, [allModels, prompt, selectedModelIds, serverCategory.categoryId])
  const popular = popularResolution.rating
  const categoryLabel = popularResolution.category?.label ?? null
  const popularNote = popular
    ? verdictPartialDataNote(
        popularResolution.coveredCount,
        popularResolution.selectedCount,
        popularResolution.missingNames
      )
    : null
  const noDataLine = categoryLabel ? verdictNoRankingData(categoryLabel) : null
  const community = useMemo(() => {
    // Vote rows belong to this prompt's category. With no category there is
    // no overall board to substitute.
    const category = popularResolution.category
    if (!category) return null
    const benchmarkNote = popularResolution.rating
      ? verdictPartialDataNote(
          popularResolution.coveredCount,
          popularResolution.selectedCount,
          popularResolution.missingNames
        )
      : null

    if (voteRanking) {
      const coverage = communityVoteCoverage(voteRanking, selectedModelIds, allModels)
      if (coverage.winner) {
        return {
          mode: 'votes' as const,
          modelName: coverage.winner.modelName,
          note: verdictPartialDataNote(
            coverage.coveredCount,
            coverage.selectedCount,
            coverage.missingNames
          ),
        }
      }
    } else if (category.source_type === 'user_votes') {
      const catalogWinner = communityWinnerFromCategory(category, selectedModelIds, allModels)
      if (catalogWinner) {
        return {
          mode: 'votes' as const,
          modelName: catalogWinner.modelName,
          note: benchmarkNote,
        }
      }
      return { mode: 'votes' as const, modelName: null, note: null }
    }

    if (category.source_type !== 'rating_site') {
      return { mode: 'votes' as const, modelName: null, note: null }
    }
    return {
      mode: 'benchmark' as const,
      modelName: popularResolution.rating?.modelName ?? null,
      note: benchmarkNote,
    }
  }, [allModels, popularResolution, selectedModelIds, voteRanking])

  const category = popularResolution.category
  const chooseHref = category
    ? `/#help-me-choose=${encodeURIComponent(category.id)}`
    : '/#help-me-choose'

  const handleChooseClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!onOpenHelpMeChoose || !category) return
    event.preventDefault()
    onOpenHelpMeChoose({ scrollToCategoryId: category.id })
  }

  const chooseLine = category ? (
    <p className="verdict-choose">
      Help Me Choose ·{' '}
      <a href={chooseHref} onClick={handleChooseClick} data-testid="verdict-help-me-choose">
        {category.label}
      </a>
      <CategoryChange
        categoryId={category.id}
        conversationId={serverCategory.conversationId}
        onResolved={serverCategory.apply}
      />
    </p>
  ) : (
    <p className="verdict-popular-meta">
      This prompt does not match a Help Me Choose category.{' '}
      <a href="/#help-me-choose" data-testid="verdict-help-me-choose">
        Help Me Choose
      </a>
    </p>
  )

  return (
    <>
      <section className="verdict-section" data-testid="verdict-popular-rating">
        <h3>{VERDICT_POPULAR_RATING}</h3>
        {popular ? (
          <>
            <p className="verdict-popular-model" data-testid="verdict-popular-model">
              <span className="verdict-winner-name">{popular.modelName}</span>
              <span className="verdict-winner-category" data-testid="verdict-popular-category">
                {popular.categoryLabel}
              </span>
            </p>
            <PopularSources
              categoryLabel={popular.categoryLabel}
              sources={popular.sources}
              sourceNote={popularResolution.category?.source_note}
            />
            {popularNote ? (
              <p className="verdict-popular-meta" data-testid="verdict-popular-partial">
                {popularNote}
              </p>
            ) : null}
            {chooseLine}
          </>
        ) : popularResolution.category ? (
          <>
            <p className="verdict-popular-meta" data-testid="verdict-popular-empty">
              {noDataLine}
            </p>
            {chooseLine}
          </>
        ) : (
          chooseLine
        )}
      </section>

      {community ? (
        <section className="verdict-section" data-testid="verdict-community-votes">
          <h3>{VERDICT_COMMUNITY_VOTES}</h3>
          {community.mode === 'benchmark' ? (
            <p className="verdict-popular-meta" data-testid="verdict-community-fallback">
              {BENCHMARK_BASED_LABEL}
            </p>
          ) : null}
          {community.modelName ? (
            <p className="verdict-popular-model" data-testid="verdict-community-model">
              <span className="verdict-winner-name">{community.modelName}</span>
              {categoryLabel ? (
                <span className="verdict-winner-category" data-testid="verdict-community-category">
                  {categoryLabel}
                </span>
              ) : null}
            </p>
          ) : (
            <p className="verdict-popular-meta" data-testid="verdict-community-empty">
              {noDataLine}
            </p>
          )}
          {community.mode === 'votes' && community.modelName ? (
            <p className="verdict-popular-meta" data-testid="verdict-community-source">
              Source: {VERDICT_COMMUNITY_SOURCE}
            </p>
          ) : null}
          {community.note ? (
            <p className="verdict-popular-meta" data-testid="verdict-community-partial">
              {community.note}
            </p>
          ) : null}
        </section>
      ) : null}
    </>
  )
}
