import type { TextComposerAdvancedSettings } from '../types/textComposerAdvanced'

import { normalizeReasoningEffort, type UserReasoningEffort } from './reasoningEffort'

/** Fallback when no model is selected or a model omits max_output_tokens. */
export const DEFAULT_MAX_OUTPUT_TOKENS = 16384

/** Step size that keeps `max` reachable from `min` (256 → 16384 uses 256). */
export function maxOutputTokensSliderStep(min: number, max: number): number {
  const range = max - min
  if (range <= 16384) return 256
  if (range <= 65536) return 1024
  return 2048
}

export function getMaxOutputTokensCapForModels(
  selectedModelIds: string[],
  allModels: Array<{ id: string; max_output_tokens?: number }>
): number {
  if (selectedModelIds.length === 0) return DEFAULT_MAX_OUTPUT_TOKENS
  const caps = selectedModelIds
    .map(id => allModels.find(m => m.id === id)?.max_output_tokens ?? DEFAULT_MAX_OUTPUT_TOKENS)
    .filter((n): n is number => typeof n === 'number')
  return caps.length > 0 ? Math.max(256, Math.min(...caps)) : DEFAULT_MAX_OUTPUT_TOKENS
}

export function applyTextComposerAdvancedSettings(
  settings: TextComposerAdvancedSettings,
  modelIdsForCap: string[],
  allModels: Array<{ id: string; max_output_tokens?: number }>,
  setTemperature: (v: number) => void,
  setTopP: (v: number) => void,
  setMaxTokens: (v: number | null) => void,
  setReasoningEffort?: (v: UserReasoningEffort | null) => void
): void {
  setTemperature(Math.max(0, Math.min(2, settings.temperature)))
  setTopP(Math.max(0, Math.min(1, settings.topP)))
  const cap = getMaxOutputTokensCapForModels(modelIdsForCap, allModels)
  if (settings.maxTokens === null) setMaxTokens(null)
  else setMaxTokens(Math.min(settings.maxTokens, cap))
  setReasoningEffort?.(normalizeReasoningEffort(settings.reasoningEffort ?? null))
}
