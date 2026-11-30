import { lazy, Suspense, useMemo, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'

import { HELP_ME_CHOOSE_CATEGORIES } from '../../data/helpMeChooseRecommendations'
import type { VerdictCategoryRecord } from '../../services/verdictApi'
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
  collectLatestPrompt,
  collectVerdictModelRows,
  formatVerdictCost,
  formatVerdictLatency,
  highlightExtremes,
} from '../../utils/verdictMetrics'
import {
  popularRatingForCategoryId,
  popularRatingForPrompt,
} from '../../utils/verdictPopularRating'

const VerdictCategoryChange = lazy(() => import('./VerdictCategoryChange'))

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
  /** Server category. The client keyword match is used only when this is empty. */
  verdictCategory?: string | null
  verdictCategorySource?: string | null
  verdictCategoryConfidence?: number | null
  verdictConversationId?: number | null
  onVerdictCategory?: (record: VerdictCategoryRecord) => void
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
  verdictCategory = null,
  verdictCategorySource = null,
  verdictCategoryConfidence = null,
  verdictConversationId = null,
  onVerdictCategory,
}: VerdictPanelProps) {
  const rows = useMemo(
    () => collectVerdictModelRows(conversations, allModels, modelErrorStates, perModelUsage),
    [conversations, allModels, modelErrorStates, perModelUsage]
  )
  const { cheapestIds, fastestIds } = useMemo(() => highlightExtremes(rows), [rows])
  const prompt = useMemo(() => collectLatestPrompt(conversations), [conversations])
  const backendPopular = useMemo(
    () => popularRatingForCategoryId(verdictCategory, allModels),
    [verdictCategory, allModels]
  )
  const clientPopular = useMemo(
    () => popularRatingForPrompt(prompt, allModels),
    [prompt, allModels]
  )
  const popular = backendPopular ?? clientPopular
  const categoryOptions = useMemo(
    () =>
      HELP_ME_CHOOSE_CATEGORIES.filter(
        item => item.id !== 'cost-effective' && item.id !== 'fast'
      ).map(item => ({ id: item.id, label: item.label })),
    []
  )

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
                {popular.modelName}
              </p>
              <p className="verdict-popular-meta" data-testid="verdict-popular-source">
                Source: {popular.source}
              </p>
              {popular.asOf ? (
                <p className="verdict-popular-meta" data-testid="verdict-popular-asof">
                  As of {popular.asOf}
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
                {expanded && onVerdictCategory ? (
                  <Suspense fallback={null}>
                    <VerdictCategoryChange
                      categoryId={popular.categoryId}
                      conversationId={verdictConversationId}
                      categorySource={verdictCategorySource}
                      categoryConfidence={verdictCategoryConfidence}
                      options={categoryOptions}
                      onResolved={onVerdictCategory}
                    />
                  </Suspense>
                ) : null}
              </p>
            </>
          ) : (
            <p className="verdict-popular-meta">
              This prompt does not match a Help Me Choose category.{' '}
              <a href="/#help-me-choose" data-testid="verdict-help-me-choose">
                Help Me Choose
              </a>
            </p>
          )}
        </section>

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
