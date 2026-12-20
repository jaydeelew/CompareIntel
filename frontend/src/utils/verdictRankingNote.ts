/**
 * Empty and partial ranking notes. Imported only by the expanded verdict
 * rankings chunk so the sentences stay out of app-main.
 */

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
