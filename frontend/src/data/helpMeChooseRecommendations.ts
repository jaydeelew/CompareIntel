/**
 * Help Me Choose - Model recommendations by use case
 *
 * Categories are displayed horizontally. Each category lists models ordered
 * ranked by benchmark score based on published benchmarks. Models may appear in multiple
 * categories; users select individual models.
 *
 * Inclusion rule: Only models with numeric benchmark scores from well-respected,
 * publicly available sources (LMArena leaderboards, VALS LegalBench, SWE-Bench Pro
 * public as a coding fallback, OpenRouter prices, LMSpeed) are included.
 * Models without benchmark scores are not added. Ranked model IDs
 * must exist in the active lineup (models_registry.json models_by_provider).
 *
 * Evidence format: Each entry includes the source (benchmark/reference) and
 * score. See /help-me-choose-methodology for full methodology.
 */

/** Public board, CompareIntel votes, or a CompareIntel model-judged evaluation. */
export type HelpMeChooseSourceType = 'rating_site' | 'user_votes' | 'model_judged'

export interface HelpMeChooseModelEntry {
  /** Model ID matching backend models registry */
  modelId: string
  /** Evidence/citation for tooltip (benchmark name, score, source URL) */
  evidence: string
  /**
   * Where the rank came from. Phase 4 shows rating_site rows as a
   * "benchmark-based" fallback until user votes clear the thresholds.
   */
  source_type: HelpMeChooseSourceType
  /** Board or dataset named on the row. */
  source_name: string
  /** ISO date the cited figure was current (board publish date, else fetch date). */
  as_of: string
}

export interface HelpMeChooseCategory {
  id: string
  label: string
  description: string
  /** Models ordered best-first based on benchmarks */
  models: HelpMeChooseModelEntry[]
  /** Optional tooltip for category-level info icon (e.g. how cost-effective or fast differs) */
  categoryInfoTooltip?: string
  source_type: HelpMeChooseSourceType
  source_name: string
  as_of: string
  /** Set when rows are eligible models with no public rank. */
  unranked?: boolean
  /** Extra caveat, such as Product Comparison having no dedicated benchmark. */
  source_note?: string
}

/** Stable id for the General column. Help Me Choose always shows it last. */
export const HELP_ME_CHOOSE_CATEGORY_GENERAL_ID = 'general' as const

/** Keep General at the end without reordering the other categories. */
export function helpMeChooseCategoriesWithGeneralLast<T extends { id: string }>(
  categories: readonly T[]
): T[] {
  const rest = categories.filter(category => category.id !== HELP_ME_CHOOSE_CATEGORY_GENERAL_ID)
  const general = categories.filter(category => category.id === HELP_ME_CHOOSE_CATEGORY_GENERAL_ID)
  return [...rest, ...general]
}

/**
 * Categories displayed left-to-right. Order within each category: best model
 * first, descending by benchmark score. Only models with numeric benchmark
 * evidence are included.
 */
/**
 * EDITING: When adding or updating models, edit ONLY the array below (after "= [").
 * The declaration must stay as: HelpMeChooseCategory[] = [
 * Do NOT add a duplicate block or put content between the type and "= [".
 */
export const HELP_ME_CHOOSE_CATEGORIES: HelpMeChooseCategory[] = [
  {
    id: 'cost-effective',
    label: 'Best value',
    description: 'Lowest cost per 1M tokens for high-volume use (under $1/1M)',
    source_type: 'rating_site',
    source_name: 'OpenRouter list prices',
    as_of: '2026-12-21',
    categoryInfoTooltip:
      'Ranked by average OpenRouter price per 1M tokens (prompt and completion). Only models under $1/1M are listed. Lower is better.',
    models: [
      {
        modelId: 'qwen/qwen4-35b-a3b',
        evidence: 'Avg. $0.08/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence: 'Avg. $0.10/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'microsoft/phi-4',
        evidence: 'Avg. $0.11/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence: 'Avg. $0.11/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'mistralai/mistral-small-3.2-24b-instruct',
        evidence: 'Avg. $0.14/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'google/gemma-4-26b-a4b-it',
        evidence: 'Avg. $0.15/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'tencent/hy4-flash',
        evidence: 'Avg. $0.18/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'minimax/minimax-m3.1-flash',
        evidence: 'Avg. $0.19/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'deepseek/deepseek-v4.1-flash-1017',
        evidence: 'Avg. $0.20/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'meta-llama/llama-4-scout',
        evidence: 'Avg. $0.20/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'meta/muse-ember-1.1',
        evidence: 'Avg. $0.21/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence: 'Avg. $0.21/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence: 'Avg. $0.22/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'google/gemma-4-31b-it',
        evidence: 'Avg. $0.30/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence: 'Avg. $0.30/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence: 'Avg. $0.30/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'deepseek/deepseek-v4.1-flash-1214',
        evidence: 'Avg. $0.32/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence: 'Avg. $0.32/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'deepseek/deepseek-v4.1-flash',
        evidence: 'Avg. $0.36/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'openai/gpt-4o-mini',
        evidence: 'Avg. $0.38/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'qwen/qwen3-coder-next',
        evidence: 'Avg. $0.46/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'qwen/qwen3-coder-flash',
        evidence: 'Avg. $0.58/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'mistralai/codestral-2508',
        evidence: 'Avg. $0.60/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence: 'Avg. $0.60/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence: 'Avg. $0.65/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence: 'Avg. $0.65/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'meta-llama/llama-4-maverick',
        evidence: 'Avg. $0.68/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'meta-llama/llama-3.3-70b-instruct',
        evidence: 'Avg. $0.69/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence: 'Avg. $0.82/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'tencent/hy4',
        evidence: 'Avg. $0.83/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
      {
        modelId: 'google/gemini-3.1-flash-lite-image',
        evidence: 'Avg. $0.88/1M tokens. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-21',
      },
    ],
  },
  {
    id: 'fast',
    label: 'Fastest responses',
    description: 'Highest throughput (tokens per second)',
    source_type: 'rating_site',
    source_name: 'LMSpeed',
    as_of: '2026-12-21',
    categoryInfoTooltip:
      'Ranked by output tokens per second from LMSpeed (lmspeed.net/leaderboard/model-speed). Higher is faster. Speed varies by provider and load.',
    models: [
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence: 'LMSpeed (lmspeed.net): 235 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence: 'LMSpeed (lmspeed.net): 223 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence: 'LMSpeed (lmspeed.net): 176 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence: 'LMSpeed (lmspeed.net): 165 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'deepseek/deepseek-v4.1-flash-1017',
        evidence: 'LMSpeed (lmspeed.net): 153 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'stepfun/step-5',
        evidence: 'LMSpeed (lmspeed.net): 134 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence: 'LMSpeed (lmspeed.net): 133 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence: 'LMSpeed (lmspeed.net): 129 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence: 'LMSpeed (lmspeed.net): 120 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence: 'LMSpeed (lmspeed.net): 115 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'minimax/minimax-m3.1-flash',
        evidence: 'LMSpeed (lmspeed.net): 110 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence: 'LMSpeed (lmspeed.net): 96 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'meta-llama/llama-4-scout',
        evidence: 'LMSpeed (lmspeed.net): 91 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence: 'LMSpeed (lmspeed.net): 89 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'openai/gpt-5.3-codex',
        evidence: 'LMSpeed (lmspeed.net): 85 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence: 'LMSpeed (lmspeed.net): 83 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence: 'LMSpeed (lmspeed.net): 82 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'qwen/qwen3-coder-next',
        evidence: 'LMSpeed (lmspeed.net): 80 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence: 'LMSpeed (lmspeed.net): 73 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence: 'LMSpeed (lmspeed.net): 63 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence: 'LMSpeed (lmspeed.net): 62 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'meta-llama/llama-4-maverick',
        evidence: 'LMSpeed (lmspeed.net): 58 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence: 'LMSpeed (lmspeed.net): 50 t/s. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-21',
      },
    ],
  },
  {
    id: 'coding',
    label: 'Best for coding',
    description: 'Code generation, debugging, refactoring',
    source_type: 'rating_site',
    source_name: 'LMArena Code Arena',
    as_of: '2026-12-21',
    categoryInfoTooltip:
      'Ranked by percentile within each board so scores from different benchmarks are not compared directly. Primary: LMArena Code Arena (webdev, human preference, arena.ai). Fallback for models missing there: SWE-Bench Pro public (Scale Labs). The note names the board the score came from.',
    models: [
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Percentile 100.0% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1942 (published 2026-12-18, 1875 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Percentile 99.4% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1819 (published 2026-12-18, 6453 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Percentile 98.8% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1818 (published 2026-12-18, 3433 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Percentile 98.3% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1777 (published 2026-12-18, 4273 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Percentile 97.7% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1771 (published 2026-12-18, 8650 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Percentile 96.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1759 (published 2026-12-18, 4846 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Percentile 95.9% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1757 (published 2026-12-18, 5014 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Percentile 94.8% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1755 (published 2026-12-18, 4300 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen4-max',
        evidence:
          'Percentile 92.4% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1738 (published 2026-12-18, 2944 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Percentile 91.9% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1732 (published 2026-12-18, 2791 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'deepseek/deepseek-v4.1-flash-1214',
        evidence:
          'Percentile 90.1% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1710 (published 2026-12-18, 2558 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Percentile 89.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1698 (published 2026-12-18, 4421 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Percentile 89.0% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1692 (published 2026-12-18, 19324 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Percentile 88.4% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1692 (published 2026-12-18, 7319 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.4',
        evidence:
          'Percentile 87.8% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1691 (published 2026-12-18, 3599 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Percentile 87.2% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1684 (published 2026-12-18, 7985 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Percentile 86.6% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1682 (published 2026-12-18, 7859 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3.8-max-0902',
        evidence:
          'Percentile 84.3% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1668 (published 2026-12-18, 33399 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Percentile 83.7% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1660 (published 2026-12-18, 25027 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'deepseek/deepseek-v4.1-flash-1017',
        evidence:
          'Percentile 82.6% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1657 (published 2026-12-18, 25726 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'tencent/hy4',
        evidence:
          'Percentile 82.0% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1652 (published 2026-12-18, 5952 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'meta/muse-ember-1.1',
        evidence:
          'Percentile 81.4% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1652 (published 2026-12-18, 3082 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Percentile 80.8% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1651 (published 2026-12-18, 15524 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Percentile 79.7% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1640 (published 2026-12-18, 11178 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Percentile 78.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1636 (published 2026-12-18, 11698 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Percentile 76.7% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1626 (published 2026-12-18, 12837 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Percentile 75.6% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1621 (published 2026-12-18, 15802 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'amazon/ergo-1.0',
        evidence:
          'Percentile 72.7% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1614 (published 2026-12-18, 2204 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Percentile 72.1% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1612 (published 2026-12-18, 27117 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Percentile 71.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1608 (published 2026-12-18, 17723 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence:
          'Percentile 70.3% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1595 (published 2026-12-18, 12559 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Percentile 68.6% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1584 (published 2026-12-18, 17224 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Percentile 66.9% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1582 (published 2026-12-18, 4574 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'minimax/minimax-m3.1-flash',
        evidence:
          'Percentile 66.3% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1581 (published 2026-12-18, 7973 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Percentile 65.7% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1580 (published 2026-12-18, 9803 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Percentile 65.1% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1580 (published 2026-12-18, 36292 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'tencent/hy4-flash',
        evidence:
          'Percentile 64.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1576 (published 2026-12-18, 3623 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Percentile 64.0% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1571 (published 2026-12-18, 4696 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen4-35b-a3b',
        evidence:
          'Percentile 63.4% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1564 (published 2026-12-18, 1069 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Percentile 62.2% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1558 (published 2026-12-18, 17438 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Percentile 61.6% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1556 (published 2026-12-18, 17808 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Percentile 60.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1553 (published 2026-12-18, 10677 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Percentile 59.9% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1546 (published 2026-12-18, 18907 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Percentile 58.1% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1538 (published 2026-12-18, 8407 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Percentile 55.2% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1522 (published 2026-12-18, 22385 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Percentile 52.3% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1513 (published 2026-12-18, 15257 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Percentile 51.7% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1509 (published 2026-12-18, 9957 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Percentile 43.0% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1462 (published 2026-12-18, 1326 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Percentile 34.3% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1419 (published 2026-12-18, 1073 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Percentile 33.7% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1418 (published 2026-12-18, 3075 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.3-codex',
        evidence:
          'Percentile 32.0% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1406 (published 2026-12-18, 2624 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Percentile 30.2% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1400 (published 2026-12-18, 20699 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence:
          'Percentile 26.3% within this board. SWE-Bench Pro public (Scale Labs): 16.20%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'SWE-Bench Pro public (Scale Labs)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Percentile 21.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1362 (published 2026-12-18, 6850 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Percentile 19.2% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1357 (published 2026-12-18, 14581 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-haiku-4.5',
        evidence:
          'Percentile 14.0% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1330 (published 2026-12-18, 28584 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence:
          'Percentile 10.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1274 (published 2026-12-18, 12594 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.1-codex-mini',
        evidence:
          'Percentile 7.0% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1244 (published 2026-12-18, 1134 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'meta-llama/llama-4-maverick',
        evidence:
          'Percentile 5.3% within this board. SWE-Bench Pro public (Scale Labs): 5.24%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'SWE-Bench Pro public (Scale Labs)',
        as_of: '2026-12-21',
      },
    ],
  },
  {
    id: 'writing',
    label: 'Best for writing',
    description: 'Prose, tone, character consistency',
    source_type: 'rating_site',
    source_name: 'LMArena Creative Writing',
    as_of: '2026-12-18',
    categoryInfoTooltip:
      'Ranked by LMArena Creative Writing Arena Score (style-controlled text, human preference). Higher is better.',
    models: [
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1545 (published 2026-12-18, 2831 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1534 (published 2026-12-18, 874 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1526 (published 2026-12-18, 10569 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1523 (published 2026-12-18, 2313 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1515 (published 2026-12-18, 5761 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1513 (published 2026-12-18, 3054 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1500 (published 2026-12-18, 2967 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1498 (published 2026-12-18, 15463 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1491 (published 2026-12-18, 25086 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1489 (published 2026-12-18, 11475 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1474 (published 2026-12-18, 8767 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1473 (published 2026-12-18, 8088 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1471 (published 2026-12-18, 7291 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1470 (published 2026-12-18, 12432 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1464 (published 2026-12-18, 10799 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1461 (published 2026-12-18, 5352 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1456 (published 2026-12-18, 3021 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1454 (published 2026-12-18, 4245 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1453 (published 2026-12-18, 3356 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1453 (published 2026-12-18, 9743 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1452 (published 2026-12-18, 3982 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1451 (published 2026-12-18, 7994 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1451 (published 2026-12-18, 10738 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1449 (published 2026-12-18, 804 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1449 (published 2026-12-18, 12061 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1446 (published 2026-12-18, 9492 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1440 (published 2026-12-18, 10879 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1438 (published 2026-12-18, 15688 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1436 (published 2026-12-18, 4737 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1433 (published 2026-12-18, 769 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1432 (published 2026-12-18, 6160 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1431 (published 2026-12-18, 5523 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1422 (published 2026-12-18, 12829 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1419 (published 2026-12-18, 7767 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1413 (published 2026-12-18, 2618 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1408 (published 2026-12-18, 1651 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1407 (published 2026-12-18, 34306 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1406 (published 2026-12-18, 17312 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1392 (published 2026-12-18, 9944 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
    ],
  },
  {
    id: 'images',
    label: 'Best for vision',
    description: 'Image understanding — photos, diagrams, screenshots, charts',
    source_type: 'rating_site',
    source_name: 'LMArena Vision Arena',
    as_of: '2026-11-25',
    categoryInfoTooltip:
      'Ranked by LMArena Vision Arena Score (style-controlled, human preference on image and text prompts). Higher is better.',
    models: [
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Vision Arena (lmarena.ai): 1302 (published 2026-11-25, 1776 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Vision Arena (lmarena.ai): 1299 (published 2026-11-25, 25450 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Vision Arena (lmarena.ai): 1298 (published 2026-11-25, 22041 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Vision Arena (lmarena.ai): 1292 (published 2026-11-25, 6457 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Vision Arena (lmarena.ai): 1292 (published 2026-11-25, 10812 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Vision Arena (lmarena.ai): 1290 (published 2026-11-25, 10812 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Vision Arena (lmarena.ai): 1285 (published 2026-11-25, 18104 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Vision Arena (lmarena.ai): 1285 (published 2026-11-25, 19202 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Vision Arena (lmarena.ai): 1285 (published 2026-11-25, 29897 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Vision Arena (lmarena.ai): 1282 (published 2026-11-25, 31848 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Vision Arena (lmarena.ai): 1280 (published 2026-11-25, 13896 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Vision Arena (lmarena.ai): 1280 (published 2026-11-25, 10268 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Vision Arena (lmarena.ai): 1278 (published 2026-11-25, 16329 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Vision Arena (lmarena.ai): 1275 (published 2026-11-25, 27102 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Vision Arena (lmarena.ai): 1274 (published 2026-11-25, 38935 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Vision Arena (lmarena.ai): 1266 (published 2026-11-25, 3463 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Vision Arena (lmarena.ai): 1265 (published 2026-11-25, 16226 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Vision Arena (lmarena.ai): 1264 (published 2026-11-25, 5903 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'deepseek/deepseek-v4.1-flash',
        evidence:
          'Vision Arena (lmarena.ai): 1262 (published 2026-11-25, 4195 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Vision Arena (lmarena.ai): 1249 (published 2026-11-25, 8429 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Vision Arena (lmarena.ai): 1247 (published 2026-11-25, 1802 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Vision Arena (lmarena.ai): 1247 (published 2026-11-25, 4439 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Vision Arena (lmarena.ai): 1246 (published 2026-11-25, 10865 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Vision Arena (lmarena.ai): 1245 (published 2026-11-25, 33444 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Vision Arena (lmarena.ai): 1241 (published 2026-11-25, 29056 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Vision Arena (lmarena.ai): 1235 (published 2026-11-25, 8456 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Vision Arena (lmarena.ai): 1232 (published 2026-11-25, 4410 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Vision Arena (lmarena.ai): 1226 (published 2026-11-25, 39811 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'openai/gpt-5-mini',
        evidence:
          'Vision Arena (lmarena.ai): 1186 (published 2026-11-25, 28874 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence:
          'Vision Arena (lmarena.ai): 1148 (published 2026-11-25, 3921 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-11-25',
      },
    ],
  },
  {
    id: 'image-generation',
    label: 'Best for image generation',
    description: 'Text-to-image — create images from prompts',
    source_type: 'rating_site',
    source_name: 'LMArena Text-to-Image Arena',
    as_of: '2026-12-16',
    categoryInfoTooltip:
      'Ranked by LMArena Text-to-Image Arena Score (human preference). Higher is better.',
    models: [
      {
        modelId: 'openai/gpt-image-2.6-sunburst',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1415 (published 2026-12-16, 27810 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'microsoft/mai-image-2.7',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1378 (published 2026-12-16, 6846 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'openai/gpt-image-2.6-flare',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1376 (published 2026-12-16, 27625 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'google/gemini-nano-banana-3',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1341 (published 2026-12-16, 9072 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'google/gemini-nano-banana-2.1',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1303 (published 2026-12-16, 79986 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'bytedance-seed/seedream-5-5',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1294 (published 2026-12-16, 19252 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'google/gemini-3.1-flash-image',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1256 (published 2026-12-16, 103849 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'google/gemini-3.1-flash-lite-image',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1249 (published 2026-12-16, 17117 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'google/gemini-3-pro-image',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1246 (published 2026-12-16, 184417 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'minimax/minimax-h3-image',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1200 (published 2026-12-16, 3295 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'black-forest-labs/flux.2-max',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1161 (published 2026-12-16, 120119 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'black-forest-labs/flux.2-pro',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1153 (published 2026-12-16, 218419 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'google/gemini-2.5-flash-image',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1148 (published 2026-12-16, 892666 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'black-forest-labs/flux.2-klein-4b',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1070 (published 2026-12-16, 146722 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
    ],
  },
  {
    id: 'math',
    label: 'Best for math',
    description: 'Arithmetic, algebra, competition math, multi-step problem solving',
    source_type: 'rating_site',
    source_name: 'LMArena math prompts',
    as_of: '2026-12-18',
    categoryInfoTooltip:
      'Ranked by LMArena math-prompt Arena Score (style-controlled text, human preference). This is not a contest-math exam. Higher is better.',
    models: [
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1590 (published 2026-12-18, 217 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1532 (published 2026-12-18, 2342 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1526 (published 2026-12-18, 548 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1524 (published 2026-12-18, 592 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1521 (published 2026-12-18, 3469 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1518 (published 2026-12-18, 541 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1516 (published 2026-12-18, 642 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1516 (published 2026-12-18, 4295 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1514 (published 2026-12-18, 5525 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1509 (published 2026-12-18, 1239 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1508 (published 2026-12-18, 3530 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1505 (published 2026-12-18, 2380 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1503 (published 2026-12-18, 636 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1503 (published 2026-12-18, 3215 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1501 (published 2026-12-18, 1867 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1500 (published 2026-12-18, 3405 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1500 (published 2026-12-18, 1686 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1496 (published 2026-12-18, 1906 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1492 (published 2026-12-18, 1096 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1492 (published 2026-12-18, 2909 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1491 (published 2026-12-18, 3336 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1488 (published 2026-12-18, 2393 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1486 (published 2026-12-18, 1192 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1482 (published 2026-12-18, 209 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1478 (published 2026-12-18, 2040 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1476 (published 2026-12-18, 605 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1475 (published 2026-12-18, 1115 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1474 (published 2026-12-18, 779 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1469 (published 2026-12-18, 1726 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1466 (published 2026-12-18, 2275 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1466 (published 2026-12-18, 2674 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1461 (published 2026-12-18, 3722 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1460 (published 2026-12-18, 1325 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1457 (published 2026-12-18, 3087 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1451 (published 2026-12-18, 5305 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1451 (published 2026-12-18, 7924 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1449 (published 2026-12-18, 961 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1447 (published 2026-12-18, 1677 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1435 (published 2026-12-18, 1849 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1429 (published 2026-12-18, 2607 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1419 (published 2026-12-18, 3326 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1412 (published 2026-12-18, 1194 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5-mini',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1407 (published 2026-12-18, 1444 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-haiku-4.5',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1402 (published 2026-12-18, 8517 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1380 (published 2026-12-18, 1773 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1375 (published 2026-12-18, 1606 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1348 (published 2026-12-18, 492 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'meta-llama/llama-3.3-70b-instruct',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1296 (published 2026-12-18, 5776 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'microsoft/phi-4',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1265 (published 2026-12-18, 2764 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'cohere/command-a',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1215 (published 2026-12-18, 9769 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
    ],
  },
  {
    id: 'reasoning',
    label: 'Best for reasoning',
    description: 'Math, logic, multi-step problem solving',
    source_type: 'rating_site',
    source_name: 'LMArena hard prompts',
    as_of: '2026-12-18',
    categoryInfoTooltip:
      'Ranked by LMArena hard-prompts Arena Score (style-controlled text, human preference). Higher is better.',
    models: [
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1568 (published 2026-12-18, 2429 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1552 (published 2026-12-18, 7463 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1548 (published 2026-12-18, 28215 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1540 (published 2026-12-18, 8662 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1530 (published 2026-12-18, 53175 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1526 (published 2026-12-18, 15157 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1525 (published 2026-12-18, 42696 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1522 (published 2026-12-18, 6117 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1517 (published 2026-12-18, 69455 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1516 (published 2026-12-18, 32791 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1516 (published 2026-12-18, 24951 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1515 (published 2026-12-18, 47277 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1514 (published 2026-12-18, 8201 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1513 (published 2026-12-18, 41507 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1507 (published 2026-12-18, 26615 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1505 (published 2026-12-18, 8346 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1504 (published 2026-12-18, 2594 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1504 (published 2026-12-18, 45228 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1501 (published 2026-12-18, 44368 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1501 (published 2026-12-18, 23369 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1499 (published 2026-12-18, 45452 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1498 (published 2026-12-18, 14218 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1497 (published 2026-12-18, 22511 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1496 (published 2026-12-18, 9302 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1496 (published 2026-12-18, 41352 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1496 (published 2026-12-18, 34679 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1488 (published 2026-12-18, 25837 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1486 (published 2026-12-18, 25558 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1486 (published 2026-12-18, 14346 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1483 (published 2026-12-18, 12798 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1481 (published 2026-12-18, 6301 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1476 (published 2026-12-18, 7673 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1475 (published 2026-12-18, 28422 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1471 (published 2026-12-18, 2000 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1465 (published 2026-12-18, 20925 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1463 (published 2026-12-18, 63763 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1462 (published 2026-12-18, 94217 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1456 (published 2026-12-18, 46477 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1450 (published 2026-12-18, 11830 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1450 (published 2026-12-18, 16829 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1449 (published 2026-12-18, 14985 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1447 (published 2026-12-18, 26788 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-haiku-4.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1441 (published 2026-12-18, 94372 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1420 (published 2026-12-18, 11917 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1413 (published 2026-12-18, 11492 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5-mini',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1405 (published 2026-12-18, 12795 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1362 (published 2026-12-18, 14612 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1356 (published 2026-12-18, 3771 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'meta-llama/llama-3.3-70b-instruct',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1321 (published 2026-12-18, 16951 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'microsoft/phi-4',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1278 (published 2026-12-18, 5747 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'cohere/command-a',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1252 (published 2026-12-18, 22394 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
    ],
  },
  {
    id: 'long-context',
    label: 'Best for long context',
    description: 'Large context windows (128K–1M+ tokens)',
    source_type: 'rating_site',
    source_name: 'LMArena Document Arena + Longer queries',
    as_of: '2026-12-18',
    categoryInfoTooltip:
      'Ranked by percentile within each board. Primary: LMArena Document Arena. Models missing from that snapshot are filled from the LMArena longer-query category. These are human preference scores, not a 1M-token recall exam. The note names the board.',
    models: [
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Percentile 100.0% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1550 (published 2026-12-18, 5162 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Percentile 99.8% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1545 (published 2026-12-18, 19771 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Percentile 99.5% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1545 (published 2026-12-18, 1790 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Percentile 99.3% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1530 (published 2026-12-18, 6018 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Percentile 98.5% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1521 (published 2026-12-18, 10577 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Percentile 98.3% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1517 (published 2026-12-18, 4028 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Percentile 97.9% within this board. Document Arena (LMArena, arena.ai): Arena Score 1509 (published 2026-11-30, 16105 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-11-30',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Percentile 97.5% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1515 (published 2026-12-18, 5732 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Percentile 95.8% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1502 (published 2026-12-18, 22005 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Percentile 95.7% within this board. Document Arena (LMArena, arena.ai): Arena Score 1507 (published 2026-11-30, 29352 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-11-30',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Percentile 93.6% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1495 (published 2026-12-18, 1632 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Percentile 92.4% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1491 (published 2026-12-18, 5672 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Percentile 91.4% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1488 (published 2026-12-18, 18839 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Percentile 91.2% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1488 (published 2026-12-18, 9903 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Percentile 90.0% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1485 (published 2026-12-18, 24122 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Percentile 89.4% within this board. Document Arena (LMArena, arena.ai): Arena Score 1495 (published 2026-11-30, 23250 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-11-30',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Percentile 87.5% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1481 (published 2026-12-18, 6379 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Percentile 86.5% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1479 (published 2026-12-18, 31203 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Percentile 85.1% within this board. Document Arena (LMArena, arena.ai): Arena Score 1485 (published 2026-11-30, 27210 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-11-30',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Percentile 84.3% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1475 (published 2026-12-18, 4381 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Percentile 83.6% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1471 (published 2026-12-18, 8678 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Percentile 83.1% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1470 (published 2026-12-18, 10018 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Percentile 83.0% within this board. Document Arena (LMArena, arena.ai): Arena Score 1484 (published 2026-11-30, 9219 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-11-30',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Percentile 81.9% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1468 (published 2026-12-18, 1369 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Percentile 80.9% within this board. Document Arena (LMArena, arena.ai): Arena Score 1482 (published 2026-11-30, 60926 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-11-30',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Percentile 79.2% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1460 (published 2026-12-18, 5139 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Percentile 77.7% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1456 (published 2026-12-18, 19042 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Percentile 77.0% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1453 (published 2026-12-18, 14338 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Percentile 74.0% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1447 (published 2026-12-18, 65323 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Percentile 73.0% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1443 (published 2026-12-18, 32146 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Percentile 72.3% within this board. Document Arena (LMArena, arena.ai): Arena Score 1474 (published 2026-11-30, 12037 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-11-30',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Percentile 71.6% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1442 (published 2026-12-18, 11582 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Percentile 70.2% within this board. Document Arena (LMArena, arena.ai): Arena Score 1472 (published 2026-11-30, 35077 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-11-30',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Percentile 68.9% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1435 (published 2026-12-18, 6787 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Percentile 68.1% within this board. Document Arena (LMArena, arena.ai): Arena Score 1471 (published 2026-11-30, 9617 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-11-30',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Percentile 64.5% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1426 (published 2026-12-18, 8241 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence:
          'Percentile 62.5% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1420 (published 2026-12-18, 11903 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence:
          'Percentile 57.8% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1408 (published 2026-12-18, 4916 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence:
          'Percentile 52.0% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1389 (published 2026-12-18, 5344 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Percentile 48.9% within this board. Document Arena (LMArena, arena.ai): Arena Score 1455 (published 2026-11-30, 3015 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-11-30',
      },
      {
        modelId: 'openai/gpt-5-mini',
        evidence:
          'Percentile 47.8% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1371 (published 2026-12-18, 5862 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Percentile 44.7% within this board. Document Arena (LMArena, arena.ai): Arena Score 1452 (published 2026-11-30, 7409 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-11-30',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Percentile 42.6% within this board. Document Arena (LMArena, arena.ai): Arena Score 1450 (published 2026-11-30, 11795 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-11-30',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence:
          'Percentile 35.5% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1333 (published 2026-12-18, 1624 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence:
          'Percentile 32.1% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1324 (published 2026-12-18, 6518 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
    ],
  },
  {
    id: 'multilingual',
    label: 'Best for multilingual',
    description: 'Non-English languages, translation, cross-lingual understanding',
    source_type: 'rating_site',
    source_name: 'LMArena non-English',
    as_of: '2026-12-18',
    categoryInfoTooltip:
      'Ranked by LMArena non-English Arena Score (style-controlled text, human preference across non-English prompts). Higher is better.',
    models: [
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1536 (published 2026-12-18, 2733 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1518 (published 2026-12-18, 7980 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1515 (published 2026-12-18, 28492 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1507 (published 2026-12-18, 9140 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1496 (published 2026-12-18, 6823 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1494 (published 2026-12-18, 15598 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1490 (published 2026-12-18, 34167 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1488 (published 2026-12-18, 47181 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1487 (published 2026-12-18, 24396 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1487 (published 2026-12-18, 68743 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1484 (published 2026-12-18, 8394 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1480 (published 2026-12-18, 43466 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1477 (published 2026-12-18, 32958 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1473 (published 2026-12-18, 36890 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1472 (published 2026-12-18, 9400 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1472 (published 2026-12-18, 20232 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1470 (published 2026-12-18, 35144 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1468 (published 2026-12-18, 26298 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1467 (published 2026-12-18, 34815 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1463 (published 2026-12-18, 19790 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1463 (published 2026-12-18, 47077 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1462 (published 2026-12-18, 31804 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1461 (published 2026-12-18, 2535 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1458 (published 2026-12-18, 10074 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1457 (published 2026-12-18, 38191 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1456 (published 2026-12-18, 14741 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1455 (published 2026-12-18, 22946 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1453 (published 2026-12-18, 15268 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1452 (published 2026-12-18, 2226 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1451 (published 2026-12-18, 13864 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1449 (published 2026-12-18, 21440 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1447 (published 2026-12-18, 5806 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1432 (published 2026-12-18, 54520 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1431 (published 2026-12-18, 7872 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1430 (published 2026-12-18, 30645 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1430 (published 2026-12-18, 21419 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1430 (published 2026-12-18, 95899 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1429 (published 2026-12-18, 37574 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1425 (published 2026-12-18, 18016 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1408 (published 2026-12-18, 28201 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1408 (published 2026-12-18, 12081 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1406 (published 2026-12-18, 16906 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-haiku-4.5',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1394 (published 2026-12-18, 87055 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1385 (published 2026-12-18, 12896 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5-mini',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1378 (published 2026-12-18, 15228 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1371 (published 2026-12-18, 14165 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1337 (published 2026-12-18, 17062 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1328 (published 2026-12-18, 4539 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'meta-llama/llama-3.3-70b-instruct',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1284 (published 2026-12-18, 25219 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'cohere/command-a',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1246 (published 2026-12-18, 35178 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'microsoft/phi-4',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1233 (published 2026-12-18, 10025 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
    ],
  },
  {
    id: 'legal',
    label: 'Best for legal',
    description: 'Legal reasoning, contract analysis, statutory interpretation',
    source_type: 'rating_site',
    source_name: 'VALS LegalBench + LMArena legal prompts',
    as_of: '2026-12-21',
    categoryInfoTooltip:
      'Ranked by percentile within each board. Primary: VALS LegalBench (legal tasks). Models missing there are filled from LMArena legal and government prompts. The note names the board and the raw score.',
    models: [
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Percentile 100.0% within this board. LegalBench (vals.ai): 89.12%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Percentile 99.8% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1540 (published 2026-12-18, 827 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Percentile 99.0% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1512 (published 2026-12-18, 771 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Percentile 98.8% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1512 (published 2026-12-18, 1843 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Percentile 98.0% within this board. LegalBench (vals.ai): 88.3%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Percentile 97.8% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1510 (published 2026-12-18, 902 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Percentile 97.2% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1508 (published 2026-12-18, 962 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Percentile 94.8% within this board. LegalBench (vals.ai): 86.99%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Percentile 94.8% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1499 (published 2026-12-18, 3050 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Percentile 93.5% within this board. LegalBench (vals.ai): 86.97%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Percentile 92.2% within this board. LegalBench (vals.ai): 86.7%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Percentile 91.5% within this board. LegalBench (vals.ai): 86.52%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Percentile 90.5% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1484 (published 2026-12-18, 902 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Percentile 89.5% within this board. LegalBench (vals.ai): 86.21%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Percentile 89.2% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1482 (published 2026-12-18, 1042 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Percentile 88.9% within this board. LegalBench (vals.ai): 86.04%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Percentile 88.2% within this board. LegalBench (vals.ai): 86.02%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Percentile 87.6% within this board. LegalBench (vals.ai): 85.97%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Percentile 87.2% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1477 (published 2026-12-18, 1734 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Percentile 86.5% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1476 (published 2026-12-18, 1499 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Percentile 85.6% within this board. LegalBench (vals.ai): 85.3%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Percentile 84.8% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1474 (published 2026-12-18, 1610 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Percentile 84.3% within this board. LegalBench (vals.ai): 85.25%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Percentile 83.0% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1469 (published 2026-12-18, 324 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Percentile 81.0% within this board. LegalBench (vals.ai): 84.84%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Percentile 80.4% within this board. LegalBench (vals.ai): 84.74%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Percentile 79.1% within this board. LegalBench (vals.ai): 84.46%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Percentile 77.8% within this board. LegalBench (vals.ai): 84.39%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Percentile 73.2% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1448 (published 2026-12-18, 7414 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Percentile 73.2% within this board. LegalBench (vals.ai): 84.07%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Percentile 72.2% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1445 (published 2026-12-18, 3246 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Percentile 72.0% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1445 (published 2026-12-18, 11424 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Percentile 71.0% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1442 (published 2026-12-18, 977 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Percentile 70.6% within this board. LegalBench (vals.ai): 83.93%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Percentile 69.3% within this board. LegalBench (vals.ai): 83.81%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Percentile 68.2% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1435 (published 2026-12-18, 1274 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'tencent/hy4',
        evidence:
          'Percentile 66.7% within this board. LegalBench (vals.ai): 83.76%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Percentile 64.7% within this board. LegalBench (vals.ai): 83.57%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'deepseek/deepseek-v4.1-flash',
        evidence:
          'Percentile 62.7% within this board. LegalBench (vals.ai): 83.28%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence:
          'Percentile 59.5% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1413 (published 2026-12-18, 1951 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence:
          'Percentile 58.2% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1408 (published 2026-12-18, 1410 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Percentile 55.6% within this board. LegalBench (vals.ai): 82.76%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence:
          'Percentile 55.5% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1400 (published 2026-12-18, 1554 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Percentile 49.7% within this board. LegalBench (vals.ai): 82.12%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'openai/gpt-5-mini',
        evidence:
          'Percentile 45.8% within this board. LegalBench (vals.ai): 81.77%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'anthropic/claude-haiku-4.5',
        evidence:
          'Percentile 44.4% within this board. LegalBench (vals.ai): 81.24%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Percentile 40.5% within this board. LegalBench (vals.ai): 80.32%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'meta-llama/llama-3.3-70b-instruct',
        evidence:
          'Percentile 38.0% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1343 (published 2026-12-18, 3153 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'cohere/command-a',
        evidence:
          'Percentile 36.6% within this board. LegalBench (vals.ai): 79.7%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'meta-llama/llama-4-maverick',
        evidence:
          'Percentile 28.1% within this board. LegalBench (vals.ai): 77.81%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'x-ai/grok-4.20',
        evidence:
          'Percentile 27.5% within this board. LegalBench (vals.ai): 77.74%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Percentile 24.2% within this board. LegalBench (vals.ai): 76.08%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence:
          'Percentile 23.5% within this board. LegalBench (vals.ai): 75.94%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'microsoft/phi-4',
        evidence:
          'Percentile 23.0% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1299 (published 2026-12-18, 1341 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'meta-llama/llama-4-scout',
        evidence:
          'Percentile 20.3% within this board. LegalBench (vals.ai): 72.04%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence:
          'Percentile 1.3% within this board. LegalBench (vals.ai): 50.13%. Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-21',
      },
    ],
  },
  {
    id: 'medical',
    label: 'Best for medical',
    description: 'Clinical knowledge, health information, medical reasoning',
    source_type: 'rating_site',
    source_name: 'LMArena medicine and healthcare prompts',
    as_of: '2026-12-18',
    categoryInfoTooltip:
      'Ranked by LMArena medicine and healthcare prompt Arena Score (human preference). This is not a physician-graded HealthBench score. Higher is better.',
    models: [
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1538 (published 2026-12-18, 2827 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1533 (published 2026-12-18, 747 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1524 (published 2026-12-18, 1581 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1520 (published 2026-12-18, 189 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1516 (published 2026-12-18, 4820 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1516 (published 2026-12-18, 6258 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1515 (published 2026-12-18, 819 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1512 (published 2026-12-18, 2656 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1509 (published 2026-12-18, 3363 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1508 (published 2026-12-18, 7046 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1503 (published 2026-12-18, 3037 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1503 (published 2026-12-18, 666 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1502 (published 2026-12-18, 2546 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1501 (published 2026-12-18, 4652 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1497 (published 2026-12-18, 2566 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1493 (published 2026-12-18, 766 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1492 (published 2026-12-18, 3916 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1490 (published 2026-12-18, 4689 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1488 (published 2026-12-18, 252 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1488 (published 2026-12-18, 5317 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1487 (published 2026-12-18, 2016 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1485 (published 2026-12-18, 3777 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1482 (published 2026-12-18, 1475 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1481 (published 2026-12-18, 2467 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1474 (published 2026-12-18, 439 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1474 (published 2026-12-18, 4751 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1474 (published 2026-12-18, 1552 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1473 (published 2026-12-18, 2870 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1473 (published 2026-12-18, 949 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1467 (published 2026-12-18, 7209 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1464 (published 2026-12-18, 783 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1463 (published 2026-12-18, 2842 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1461 (published 2026-12-18, 1408 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1460 (published 2026-12-18, 1777 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1457 (published 2026-12-18, 2763 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1457 (published 2026-12-18, 2303 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1457 (published 2026-12-18, 846 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1451 (published 2026-12-18, 5192 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1440 (published 2026-12-18, 1175 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1432 (published 2026-12-18, 10014 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1427 (published 2026-12-18, 1122 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-haiku-4.5',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1425 (published 2026-12-18, 10336 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1423 (published 2026-12-18, 1657 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1409 (published 2026-12-18, 1481 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5-mini',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1409 (published 2026-12-18, 1434 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1367 (published 2026-12-18, 1623 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1367 (published 2026-12-18, 469 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'meta-llama/llama-3.3-70b-instruct',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1343 (published 2026-12-18, 2727 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'cohere/command-a',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1287 (published 2026-12-18, 4198 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'microsoft/phi-4',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1273 (published 2026-12-18, 1037 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
    ],
  },
  {
    id: 'product-comparison',
    label: 'Product Comparison',
    description: 'Buy-which, specs, and pros and cons',
    source_type: 'rating_site',
    source_name: 'LMArena hard prompts',
    as_of: '2026-12-18',
    source_note:
      'Product Comparison has no dedicated public leaderboard and uses the same LMArena hard-prompts board as Best for reasoning.',
    categoryInfoTooltip:
      'No dedicated product-comparison benchmark. Ranked by LMArena hard-prompts Arena Score (style-controlled text), the same public board as Best for reasoning. This is a human-preference proxy for buy-which and spec questions, not a shopping exam.',
    models: [
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1568 (published 2026-12-18, 2429 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1552 (published 2026-12-18, 7463 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1548 (published 2026-12-18, 28215 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1540 (published 2026-12-18, 8662 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1530 (published 2026-12-18, 53175 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1526 (published 2026-12-18, 15157 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1525 (published 2026-12-18, 42696 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1522 (published 2026-12-18, 6117 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1517 (published 2026-12-18, 69455 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1516 (published 2026-12-18, 32791 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1516 (published 2026-12-18, 24951 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1515 (published 2026-12-18, 47277 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1514 (published 2026-12-18, 8201 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1513 (published 2026-12-18, 41507 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1507 (published 2026-12-18, 26615 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1505 (published 2026-12-18, 8346 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1504 (published 2026-12-18, 2594 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1504 (published 2026-12-18, 45228 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1501 (published 2026-12-18, 44368 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1501 (published 2026-12-18, 23369 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1499 (published 2026-12-18, 45452 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1498 (published 2026-12-18, 14218 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1497 (published 2026-12-18, 22511 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1496 (published 2026-12-18, 9302 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1496 (published 2026-12-18, 41352 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1496 (published 2026-12-18, 34679 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1488 (published 2026-12-18, 25837 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1486 (published 2026-12-18, 25558 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1486 (published 2026-12-18, 14346 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1483 (published 2026-12-18, 12798 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1481 (published 2026-12-18, 6301 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1476 (published 2026-12-18, 7673 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1475 (published 2026-12-18, 28422 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1471 (published 2026-12-18, 2000 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1465 (published 2026-12-18, 20925 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1463 (published 2026-12-18, 63763 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1462 (published 2026-12-18, 94217 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1456 (published 2026-12-18, 46477 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1450 (published 2026-12-18, 11830 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1450 (published 2026-12-18, 16829 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1449 (published 2026-12-18, 14985 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1447 (published 2026-12-18, 26788 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-haiku-4.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1441 (published 2026-12-18, 94372 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1420 (published 2026-12-18, 11917 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1413 (published 2026-12-18, 11492 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5-mini',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1405 (published 2026-12-18, 12795 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1362 (published 2026-12-18, 14612 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1356 (published 2026-12-18, 3771 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'meta-llama/llama-3.3-70b-instruct',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1321 (published 2026-12-18, 16951 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'microsoft/phi-4',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1278 (published 2026-12-18, 5747 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'cohere/command-a',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1252 (published 2026-12-18, 22394 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-18',
      },
    ],
  },
  {
    id: 'web-research',
    label: 'Web Research',
    description: 'Current facts, prices, and pages from web-search models',
    source_type: 'rating_site',
    source_name: 'LMArena Search Arena',
    as_of: '2026-11-19',
    categoryInfoTooltip:
      'Ranked by LMArena Search Arena Score (style control) among models with supports_web_search. The flag only decides who is eligible. The Arena Score is the quality rating. Higher is better.',
    models: [
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1249 (published 2026-11-19, 1077 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1228 (published 2026-11-19, 1202 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1227 (published 2026-11-19, 127296 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1222 (published 2026-11-19, 165940 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1213 (published 2026-11-19, 37774 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1213 (published 2026-11-19, 39953 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1210 (published 2026-11-19, 121123 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1208 (published 2026-11-19, 65680 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1206 (published 2026-11-19, 115851 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1201 (published 2026-11-19, 166671 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1195 (published 2026-11-19, 120996 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1194 (published 2026-11-19, 100556 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1194 (published 2026-11-19, 121970 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1190 (published 2026-11-19, 20707 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1161 (published 2026-11-19, 54537 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
    ],
  },
  {
    id: 'general',
    label: 'General',
    description: 'Overall quality when the prompt has no specialty',
    source_type: 'rating_site',
    source_name: 'LMArena text overall',
    as_of: '2026-12-18',
    categoryInfoTooltip:
      'Ranked by the LMArena overall text board with style control (human preference). Shown last. Higher is better.',
    models: [
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1550 (published 2026-12-18, 4143 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1527 (published 2026-12-18, 12069 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1523 (published 2026-12-18, 44564 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1514 (published 2026-12-18, 13829 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1507 (published 2026-12-18, 10305 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1504 (published 2026-12-18, 24236 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1503 (published 2026-12-18, 83742 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1501 (published 2026-12-18, 63760 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1497 (published 2026-12-18, 38714 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1496 (published 2026-12-18, 108650 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1494 (published 2026-12-18, 12936 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1490 (published 2026-12-18, 72828 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1488 (published 2026-12-18, 51763 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1485 (published 2026-12-18, 13832 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1482 (published 2026-12-18, 35024 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1482 (published 2026-12-18, 42595 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1482 (published 2026-12-18, 62624 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1481 (published 2026-12-18, 67730 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1480 (published 2026-12-18, 4024 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1475 (published 2026-12-18, 35481 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1475 (published 2026-12-18, 53603 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1475 (published 2026-12-18, 63657 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1475 (published 2026-12-18, 15497 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1474 (published 2026-12-18, 72155 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1473 (published 2026-12-18, 22883 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1472 (published 2026-12-18, 69533 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1465 (published 2026-12-18, 38763 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1465 (published 2026-12-18, 23171 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1464 (published 2026-12-18, 9462 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1461 (published 2026-12-18, 39314 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1461 (published 2026-12-18, 21194 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1458 (published 2026-12-18, 3336 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1450 (published 2026-12-18, 46282 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1448 (published 2026-12-18, 12183 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1442 (published 2026-12-18, 33993 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1442 (published 2026-12-18, 69660 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1441 (published 2026-12-18, 96845 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1441 (published 2026-12-18, 151642 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1435 (published 2026-12-18, 31585 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1425 (published 2026-12-18, 8952 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1423 (published 2026-12-18, 18556 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1422 (published 2026-12-18, 26410 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'anthropic/claude-haiku-4.5',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1414 (published 2026-12-18, 152995 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1399 (published 2026-12-18, 22617 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5-mini',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1390 (published 2026-12-18, 26662 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1387 (published 2026-12-18, 25128 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1352 (published 2026-12-18, 30073 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1338 (published 2026-12-18, 8115 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'meta-llama/llama-3.3-70b-instruct',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1318 (published 2026-12-18, 54465 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'cohere/command-a',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1262 (published 2026-12-18, 77554 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
      {
        modelId: 'microsoft/phi-4',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1256 (published 2026-12-18, 24126 votes). Fetched 2026-12-21.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-18',
      },
    ],
  },
]

/** Stable `id` for the "Best for vision" column (scroll Help me choose horizontally to this category). */
export const HELP_ME_CHOOSE_CATEGORY_IMAGES_ID = 'images' as const

/** Stable `id` for the "Best for image generation" (text-to-image) column. */
export const HELP_ME_CHOOSE_CATEGORY_IMAGE_GENERATION_ID = 'image-generation' as const

/** @deprecated Use HELP_ME_CHOOSE_CATEGORIES. Flattened for backwards compatibility during migration. */
export interface HelpMeChooseRecommendation {
  id: string
  label: string
  description: string
  modelIds: string[]
}

/** @deprecated Flatten categories to legacy format for any code still using it. */
export const HELP_ME_CHOOSE_RECOMMENDATIONS: HelpMeChooseRecommendation[] =
  HELP_ME_CHOOSE_CATEGORIES.map(cat => ({
    id: cat.id,
    label: cat.label,
    description: cat.description,
    modelIds: cat.models.map(m => m.modelId),
  }))
