/**
 * Copy and storage ids for the enabled Collapse all / Clear all hints.
 * Persistence goes through tooltipModalStorage (one key per hint).
 */

export const COLLAPSE_ALL_HINT_KEY = 'collapse-all-hint'
export const CLEAR_ALL_HINT_KEY = 'clear-all-hint'

export const COLLAPSE_ALL_HINT_TOOLTIP_ID = 'collapse-all-hint-tooltip'
export const CLEAR_ALL_HINT_TOOLTIP_ID = 'clear-all-hint-tooltip'

export const COLLAPSE_ALL_HINT_TITLE = 'Collapse all model providers'
export const COLLAPSE_ALL_HINT_MESSAGE =
  'Collapses every expanded provider group in the model list.'

export const CLEAR_ALL_HINT_TITLE = 'Clear all selections'
export const CLEAR_ALL_HINT_MESSAGE = 'Deselects every selected model.'

export type ModelActionHintKey = typeof COLLAPSE_ALL_HINT_KEY | typeof CLEAR_ALL_HINT_KEY

export const MODEL_ACTION_HINTS: Record<
  ModelActionHintKey,
  { title: string; message: string; tooltipId: string }
> = {
  [COLLAPSE_ALL_HINT_KEY]: {
    title: COLLAPSE_ALL_HINT_TITLE,
    message: COLLAPSE_ALL_HINT_MESSAGE,
    tooltipId: COLLAPSE_ALL_HINT_TOOLTIP_ID,
  },
  [CLEAR_ALL_HINT_KEY]: {
    title: CLEAR_ALL_HINT_TITLE,
    message: CLEAR_ALL_HINT_MESSAGE,
    tooltipId: CLEAR_ALL_HINT_TOOLTIP_ID,
  },
}
