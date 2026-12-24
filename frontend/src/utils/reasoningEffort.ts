/**
 * User-facing Reasoning Effort for text Advanced settings.
 *
 * Default is stored as null and omitted from compare requests. Off / Low /
 * Medium / High map onto the backend contract (`off` | `low` | `medium` | `high`).
 */

import { formatModelNameList } from './advancedSettingsNotice'

export type UserReasoningEffort = 'off' | 'low' | 'medium' | 'high'

export const REASONING_EFFORT_CHIPS: ReadonlyArray<{
  id: 'default' | UserReasoningEffort
  label: string
  value: UserReasoningEffort | null
}> = [
  { id: 'default', label: 'Default', value: null },
  { id: 'off', label: 'Off', value: 'off' },
  { id: 'low', label: 'Low', value: 'low' },
  { id: 'medium', label: 'Medium', value: 'medium' },
  { id: 'high', label: 'High', value: 'high' },
]

export interface ReasoningCapabilityModel {
  id: string
  name: string
  supports_reasoning_effort?: boolean
  supports_reasoning_toggle?: boolean
  reasoning_mandatory?: boolean
}

export function normalizeReasoningEffort(value: unknown): UserReasoningEffort | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim().toLowerCase()
  if (
    normalized === 'off' ||
    normalized === 'low' ||
    normalized === 'medium' ||
    normalized === 'high'
  ) {
    return normalized
  }
  return null
}

export function modelHonorsReasoningEffort(
  model: ReasoningCapabilityModel,
  effort: UserReasoningEffort | null
): boolean {
  if (effort == null) return true
  if (model.supports_reasoning_effort === true) return true
  // Toggle-only models can turn reasoning off; Low/Medium/High only keep it on.
  if (effort === 'off' && model.supports_reasoning_toggle === true) return true
  return false
}

export function selectionSupportsReasoningControl(models: ReasoningCapabilityModel[]): boolean {
  if (models.length === 0) return true
  const known = models.filter(
    m => m.supports_reasoning_effort !== undefined || m.supports_reasoning_toggle !== undefined
  )
  if (known.length === 0) return true
  return known.some(
    m => m.supports_reasoning_effort === true || m.supports_reasoning_toggle === true
  )
}

export function modelsIgnoringReasoningEffort(
  models: ReasoningCapabilityModel[],
  effort: UserReasoningEffort | null
): ReasoningCapabilityModel[] {
  if (effort == null) return []
  return models.filter(m => {
    const hasCapabilityFlags =
      m.supports_reasoning_effort !== undefined || m.supports_reasoning_toggle !== undefined
    if (!hasCapabilityFlags) return false
    return !modelHonorsReasoningEffort(m, effort)
  })
}

export function modelsWithMandatoryReasoning(
  models: ReasoningCapabilityModel[],
  effort: UserReasoningEffort | null
): ReasoningCapabilityModel[] {
  if (effort !== 'off') return []
  return models.filter(m => m.reasoning_mandatory === true)
}

export function formatReasoningEffortIgnoredNotice(names: string[]): string {
  const list = formatModelNameList(names)
  const verb = names.length === 1 ? 'ignores' : 'ignore'
  return `${list} ${verb} the reasoning effort setting.`
}

export function formatMandatoryReasoningNotice(names: string[]): string {
  const list = formatModelNameList(names)
  const verb = names.length === 1 ? 'still uses' : 'still use'
  return `${list} ${verb} reasoning (cannot be turned off).`
}

export const REASONING_EFFORT_HELP =
  'Higher reasoning effort can use more of the response token budget and more credits.'

export const REASONING_EFFORT_UNSUPPORTED = 'None of the selected models support reasoning effort.'
