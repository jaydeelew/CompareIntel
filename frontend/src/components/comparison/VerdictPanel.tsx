import { lazy, Suspense, useMemo } from 'react'
import { Link } from 'react-router-dom'

import type { PerModelUsage } from '../../types/comparison'
import type { ModelConversation } from '../../types/conversation'
import {
  VERDICT_CHEAPEST_PILL,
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
} from '../../utils/verdictCopy'
import {
  formatListPricePerMillion,
  listPriceHint,
  lookupListPricePerMillion,
} from '../../utils/verdictListPrice'
import {
  collectVerdictModelRows,
  formatVerdictCost,
  formatVerdictLatency,
  highlightExtremes,
} from '../../utils/verdictMetrics'
import type { CommunityVoteRanking } from '../../utils/verdictUserVotes'

const VerdictRankings = lazy(() => import('./VerdictRankings'))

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
   * published user_votes catalog, or the dev preview when that flag is set.
   */
  communityVotes?: CommunityVoteRanking | null
  /** Signed verdict token. Its category is read only inside the expanded panel. */
  verdictToken?: string | null
  verdictConversationRaw?: string | number | null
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
  verdictToken = null,
  verdictConversationRaw = null,
}: VerdictPanelProps) {
  const rows = useMemo(
    () => collectVerdictModelRows(conversations, allModels, modelErrorStates, perModelUsage),
    [conversations, allModels, modelErrorStates, perModelUsage]
  )
  const { cheapestIds, fastestIds } = useMemo(() => highlightExtremes(rows), [rows])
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

        {expanded ? (
          <Suspense
            fallback={
              <section className="verdict-section" data-testid="verdict-popular-rating">
                <h3>{VERDICT_POPULAR_RATING}</h3>
              </section>
            }
          >
            <VerdictRankings
              conversations={conversations}
              allModels={allModels}
              onOpenHelpMeChoose={onOpenHelpMeChoose}
              communityVotes={communityVotes}
              verdictToken={verdictToken}
              verdictConversationRaw={verdictConversationRaw}
            />
          </Suspense>
        ) : (
          <section className="verdict-section" data-testid="verdict-popular-rating">
            <h3>{VERDICT_POPULAR_RATING}</h3>
          </section>
        )}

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
