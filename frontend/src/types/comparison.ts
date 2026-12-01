/**
 * Comparison-related types for CompareIntel
 *
 * These types define the structure of comparison requests, responses,
 * and metadata throughout the application.
 */

import type { ModelId } from './branded'

/**
 * Per-model usage already collected during the stream (OpenRouter usage).
 * Missing or null cost is shown as a dash — never estimated here.
 */
export interface PerModelUsage {
  prompt_tokens?: number
  completion_tokens?: number
  cost_usd?: number | null
}

/**
 * Metadata included with comparison responses
 */
export interface ComparisonMetadata {
  /** Length of the input data in characters */
  input_length: number
  /** Number of models requested for comparison */
  models_requested: number
  /** Number of models that successfully responded */
  models_successful: number
  /** Number of models that failed */
  models_failed: number
  /** ISO timestamp when the comparison was processed */
  timestamp: string
  /** Optional processing time in milliseconds */
  processing_time_ms?: number
  /** Credits used for this comparison */
  credits_used?: number
  /** Credits remaining after this comparison */
  credits_remaining?: number
  /** Estimated credits (before comparison) */
  estimated_credits?: number
  /** Total input tokens used */
  total_input_tokens?: number
  /** Total output tokens used */
  total_output_tokens?: number
  /** Legacy effective-token tally for analytics; billing is cost-based */
  total_effective_tokens?: number
  /** Whether overages are enabled for the user at the time of the comparison */
  overage_enabled?: boolean
  /** Overage credits consumed this billing period (post-comparison) */
  overage_credits_used_this_period?: number
  /** Max overage credits allowed (null = unlimited) */
  overage_limit_credits?: number | null
  /** Server conversation id, present after a signed-in comparison is stored */
  conversation_id?: number
  /** Per-model tokens and reported USD cost from the comparison stream */
  per_model_usage?: Record<string, PerModelUsage>
  /** Present on the complete event only when the API verdict flag is on. */
  verdict_token?: string
  comparison_id?: string
  verdict_category?: string | null
  /** heuristic, model, or user. Present with verdict_category when the API flag is on. */
  verdict_category_source?: string | null
  verdict_category_confidence?: number | null
}

/**
 * Full comparison response from the API
 */
export interface CompareResponse {
  /** Results keyed by model ID */
  results: Record<ModelId, string>
  /** Metadata about the comparison */
  metadata: ComparisonMetadata
}

/**
 * Result tab type for displaying comparison results
 */
export const RESULT_TAB = {
  FORMATTED: 'formatted',
  RAW: 'raw',
} as const

export type ResultTab = (typeof RESULT_TAB)[keyof typeof RESULT_TAB]

/**
 * Mapping of model IDs to their active result tab
 */
export type ActiveResultTabs = Record<ModelId, ResultTab>
