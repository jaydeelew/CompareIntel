/**
 * Saved selections are sets of model ids. Order and repeated ids do not matter.
 */

export interface SavedSelectionModelSet {
  id: string
  name: string
  modelIds: readonly string[]
}

export function sameModelIdSet(left: readonly string[], right: readonly string[]): boolean {
  const a = new Set(left)
  const b = new Set(right)
  if (a.size !== b.size) return false
  for (const id of a) {
    if (!b.has(id)) return false
  }
  return true
}

export function alreadySavedAsMessage(name: string): string {
  return `Already saved as ${name}`
}

/**
 * Saved selection whose model ids are exactly the current set.
 * When several match, prefer the default selection.
 */
export function findMatchingSavedSelection<T extends SavedSelectionModelSet>(
  selections: readonly T[],
  modelIds: readonly string[],
  preferredId?: string | null
): T | undefined {
  if (modelIds.length === 0) return undefined
  const matches = selections.filter(selection => sameModelIdSet(selection.modelIds, modelIds))
  if (matches.length === 0) return undefined
  if (preferredId) {
    const preferred = matches.find(selection => selection.id === preferredId)
    if (preferred) return preferred
  }
  return matches[0]
}
