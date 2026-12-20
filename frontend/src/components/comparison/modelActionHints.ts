/**
 * Copy and storage ids for the enabled Collapse all / Clear all hints,
 * and the Hide/Show premium models hint.
 * Persistence goes through tooltipModalStorage (one key per hint).
 */

import { getTooltipModalSuppressed } from './tooltipModalStorage'

export const COLLAPSE_ALL_HINT_KEY = 'collapse-all-hint'
export const CLEAR_ALL_HINT_KEY = 'clear-all-hint'
export const HIDE_PREMIUM_HINT_KEY = 'hide-premium-models-hint'

export const COLLAPSE_ALL_HINT_TOOLTIP_ID = 'collapse-all-hint-tooltip'
export const CLEAR_ALL_HINT_TOOLTIP_ID = 'clear-all-hint-tooltip'

export const COLLAPSE_ALL_HINT_TITLE = 'Collapse all model providers'
export const COLLAPSE_ALL_HINT_MESSAGE =
  'Collapses every expanded provider group in the model list.'

export const CLEAR_ALL_HINT_TITLE = 'Clear all selections'
export const CLEAR_ALL_HINT_MESSAGE = 'Deselects every selected model.'

export const HIDE_PREMIUM_HINT_TITLE = 'Hide/Show Premium Models'
/** Premium models are currently in the list. Proceed hides them. */
export const HIDE_PREMIUM_WHEN_SHOWN_MESSAGE =
  'Proceed hides premium models and leaves only models available on your tier.'
/** Premium models are currently hidden. Proceed shows them. */
export const HIDE_PREMIUM_WHEN_HIDDEN_MESSAGE =
  'Proceed shows premium models in the selection list again.'

/**
 * Written by the previous Got-it sheet. Still skips the Proceed sheet so a
 * saved "Do not show again" keeps later taps direct.
 */
export const HIDE_PREMIUM_LEGACY_DISMISSED_KEY = 'premium-models-toggle-info-dismissed'

export function isHidePremiumHintSuppressed(): boolean {
  if (getTooltipModalSuppressed(HIDE_PREMIUM_HINT_KEY)) return true
  if (typeof localStorage === 'undefined') return false
  return localStorage.getItem(HIDE_PREMIUM_LEGACY_DISMISSED_KEY) === 'true'
}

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
