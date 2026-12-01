import { useMemo, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'

import type { PerModelUsage } from '../../types/comparison'
import type { ModelConversation } from '../../types/conversation'
import { BENCHMARK_BASED_LABEL } from '../../utils/verdictBenchmarkFallback'
import {
  VERDICT_CHEAPEST_PILL,
  VERDICT_COMMUNITY_SOURCE,
  VERDICT_COMMUNITY_VOTES,
  VERDICT_COST_HEADER,
  VERDICT_COST_MISSING,
  VERDICT_COST_TOOLTIP,
  VERDICT_FASTEST_PILL,
  VERDICT_HOW_THIS_WORKS,
  VERDICT_LATENCY_HEADER,
  VERDICT_LATENCY_TOOLTIP,
  VERDICT_METHODOLOGY_PATH,
  VERDICT_METRICS_HELP,
  VERDICT_PICK_FAVORITE,
  VERDICT_POPULAR_RATING,
  VERDICT_YOUR_VERDICT,
  verdictNoRankingData,
  verdictPartialDataNote,
} from '../../utils/verdictCopy'
import {
  formatListPricePerMillion,
  listPriceHint,
  lookupListPricePerMillion,
} from '../../utils/verdictListPrice'
import {
  collectLatestPrompt,
  collectVerdictModelRows,
  formatVerdictCost,
  formatVerdictLatency,
  highlightExtremes,
} from '../../utils/verdictMetrics'
import { popularRatingForPrompt } from '../../utils/verdictPopularRating'
import {
  communityVoteCoverage,
  communityWinnerFromCategory,
  type CommunityVoteRanking,
} from '../../utils/verdictUserVotes'

export interface VerdictPanelProps {
  /** Body is hidden until the header disclosure is expanded. */
  expanded: boolean
  onToggle: () => void
  conversations: ModelConversation[]
  allModels: Array<{ id: string; name: string }>
  modelErrorStates?: Record<string, boolean>
  perModelUsage?: Record<string, PerModelUsage>
  favoriteModelName: string | null
  onPickFavorite: () => void
  onOpenHelpMeChoose?: (options?: { scrollToCategoryId?: string }) => void
  /**
   * Qualified CompareIntel vote rows for this category. Omit to use a
   * user_votes catalog when one is published. A non-qualified ranking keeps
   * the public rating-site section and hides CompareIntel users.
   */
  communityVotes?: CommunityVoteRanking | null
}

function costTitle(costUsd: number | null, listPrice: number | null): string | undefined {
  if (costUsd != null) return VERDICT_COST_TOOLTIP
  if (listPrice != null) return `${VERDICT_COST_MISSING} ${listPriceHint(listPrice)}`
  return VERDICT_COST_MISSING
}

export function VerdictPanel({
  expanded,
  onToggle,
  conversations,
  allModels,
  modelErrorStates = {},
  perModelUsage,
  favoriteModelName,
  onPickFavorite,
  onOpenHelpMeChoose,
  communityVotes,
}: VerdictPanelProps) {
  const rows = useMemo(
    () => collectVerdictModelRows(conversations, allModels, modelErrorStates, perModelUsage),
    [conversations, allModels, modelErrorStates, perModelUsage]
  )
  const { cheapestIds, fastestIds } = useMemo(() => highlightExtremes(rows), [rows])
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
  const popularResolution = useMemo(
    () => popularRatingForPrompt(prompt, allModels, selectedModelIds),
    [prompt, allModels, selectedModelIds]
  )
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

    if (communityVotes) {
      const coverage = communityVoteCoverage(communityVotes, selectedModelIds, allModels)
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
  }, [allModels, communityVotes, popularResolution, selectedModelIds])

  const chooseHref = popular
    ? `/#help-me-choose=${encodeURIComponent(popular.categoryId)}`
    : '/#help-me-choose'

  const handleChooseClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!onOpenHelpMeChoose || !popular) return
    event.preventDefault()
    onOpenHelpMeChoose({ scrollToCategoryId: popular.categoryId })
  }

  const className = ['verdict-panel', expanded ? 'verdict-panel--expanded' : '']
    .filter(Boolean)
    .join(' ')

  return (
    <section
      id="verdict-panel"
      className={className}
      aria-labelledby="verdict-heading"
      data-testid="verdict-panel"
    >
      <h2 className="verdict-panel-toolbar" aria-labelledby="verdict-heading">
        <button
          type="button"
          className="verdict-disclosure"
          data-testid="verdict-toggle"
          aria-expanded={expanded}
          aria-controls="verdict-panel-body"
          onClick={onToggle}
        >
          <span id="verdict-heading" className="verdict-heading">
            Verdict
          </span>
          <span className="verdict-disclosure-pick">
            {!expanded && favoriteModelName ? favoriteModelName : ''}
          </span>
          <span className="verdict-disclosure-action">
            {expanded ? 'Collapse' : 'Expand'}
            <svg
              className="verdict-chevron"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </span>
        </button>
      </h2>

      <div id="verdict-panel-body" className="verdict-panel-body" hidden={!expanded}>
        <section className="verdict-section" data-testid="verdict-your-verdict">
          <h3>{VERDICT_YOUR_VERDICT}</h3>
          {favoriteModelName ? (
            <p className="verdict-pick" data-testid="verdict-current-pick">
              {favoriteModelName}
            </p>
          ) : (
            <button
              type="button"
              className="verdict-pick-prompt"
              data-testid="verdict-pick-favorite"
              onClick={onPickFavorite}
            >
              {VERDICT_PICK_FAVORITE}
            </button>
          )}
        </section>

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
              <p className="verdict-popular-meta" data-testid="verdict-popular-source">
                Source: {popular.source}
              </p>
              {popular.asOf ? (
                <p className="verdict-popular-meta" data-testid="verdict-popular-asof">
                  As of {popular.asOf}
                </p>
              ) : null}
              {popularNote ? (
                <p className="verdict-popular-meta" data-testid="verdict-popular-partial">
                  {popularNote}
                </p>
              ) : null}
              <p className="verdict-choose">
                Help Me Choose ·{' '}
                <a
                  href={chooseHref}
                  onClick={handleChooseClick}
                  data-testid="verdict-help-me-choose"
                >
                  {popular.categoryLabel}
                </a>
              </p>
            </>
          ) : popularResolution.category ? (
            <p className="verdict-popular-meta" data-testid="verdict-popular-empty">
              {noDataLine}
            </p>
          ) : (
            <p className="verdict-popular-meta">
              This prompt does not match a Help Me Choose category.{' '}
              <a href="/#help-me-choose" data-testid="verdict-help-me-choose">
                Help Me Choose
              </a>
            </p>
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
                  <span
                    className="verdict-winner-category"
                    data-testid="verdict-community-category"
                  >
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

        <p className="verdict-metrics-help">{VERDICT_METRICS_HELP}</p>
        <div className="verdict-metrics-scroll">
          <table className="verdict-metrics">
            <caption className="sr-only">
              {VERDICT_COST_HEADER} and {VERDICT_LATENCY_HEADER}
            </caption>
            <thead>
              <tr>
                <th scope="col">Model</th>
                <th scope="col" title={VERDICT_COST_TOOLTIP}>
                  <span className="verdict-th-main">Cost</span>
                  <span className="verdict-th-sub">this run, via OpenRouter</span>
                </th>
                <th scope="col" title={VERDICT_LATENCY_TOOLTIP}>
                  <span className="verdict-th-main">Response time</span>
                  <span className="verdict-th-sub">this run</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => {
                const listPrice = lookupListPricePerMillion(row.modelId)
                return (
                  <tr key={row.modelId}>
                    <th scope="row">{row.modelName}</th>
                    <td>
                      <span title={costTitle(row.costUsd, listPrice)}>
                        {formatVerdictCost(row.costUsd)}
                      </span>
                      {cheapestIds.has(row.modelId) && (
                        <span className="verdict-pill">{VERDICT_CHEAPEST_PILL}</span>
                      )}
                      {listPrice != null && (
                        <span className="verdict-list-price">
                          List {formatListPricePerMillion(listPrice)}
                        </span>
                      )}
                    </td>
                    <td>
                      <span title={VERDICT_LATENCY_TOOLTIP}>
                        {formatVerdictLatency(row.latencyMs)}
                      </span>
                      {fastestIds.has(row.modelId) && (
                        <span className="verdict-pill">{VERDICT_FASTEST_PILL}</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <p className="verdict-docs">
          <Link to={VERDICT_METHODOLOGY_PATH} data-testid="verdict-how-this-works">
            {VERDICT_HOW_THIS_WORKS}
          </Link>
        </p>
      </div>
    </section>
  )
}
