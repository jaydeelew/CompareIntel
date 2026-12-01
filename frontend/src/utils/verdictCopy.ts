/**
 * User-facing Verdict copy. Labels are scoped to this CompareIntel run so
 * cost/latency are not read as global rankings or quality scores.
 */

export const VERDICT_METHODOLOGY_PATH = '/verdict-methodology'

export const VERDICT_COST_HEADER = 'Cost (this run, via OpenRouter)'
export const VERDICT_LATENCY_HEADER = 'Response time (this run)'
export const VERDICT_CHEAPEST_PILL = 'Cheapest here'
export const VERDICT_FASTEST_PILL = 'Fastest here'
export const VERDICT_YOUR_VERDICT = 'Your verdict'
export const VERDICT_PICK_FAVORITE = 'Pick a best response'
export const VERDICT_POPULAR_RATING = 'Popular rating sites'
export const VERDICT_COMMUNITY_VOTES = 'CompareIntel users'
export const VERDICT_COMMUNITY_SOURCE = 'CompareIntel users'

/** Shown when a matched category has no rows for the models in this comparison. */
export function verdictNoRankingData(categoryLabel: string): string {
  return `No ranking data for these models in ${categoryLabel} yet.`
}

function formatMissingModelNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  if (names.length === 2) return `${names[0]} and ${names[1]}`
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`
}

/**
 * Partial coverage note. Null when every selected model has data, or when
 * none do (that case uses the no-data line instead).
 */
export function verdictPartialDataNote(
  coveredCount: number,
  selectedCount: number,
  missingNames: readonly string[]
): string | null {
  if (coveredCount <= 0 || coveredCount >= selectedCount || missingNames.length === 0) return null
  return `Based on ${coveredCount} of ${selectedCount} selected models (no data for ${formatMissingModelNames(missingNames)})`
}

export const VERDICT_COST_TOOLTIP =
  'USD billed for this CompareIntel run as reported by OpenRouter. Not model quality and not a platform-independent price.'

export const VERDICT_LATENCY_TOOLTIP =
  'Time from request to finished reply on this CompareIntel run, including OpenRouter and the network. Not raw model speed.'

export const VERDICT_METRICS_HELP =
  'Cost is this run via OpenRouter. Response time includes OpenRouter and the network. Neither ranks model quality.'

export const VERDICT_COST_MISSING = 'OpenRouter did not report a cost for this run.'

export const VERDICT_HOW_THIS_WORKS = 'How this works'
