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
    as_of: '2026-12-28',
    categoryInfoTooltip:
      'Ranked by average OpenRouter price per 1M tokens (prompt and completion). Only models under $1/1M are listed. Lower is better.',
    models: [
      {
        modelId: 'deepseek/deepseek-v4.1-flash-1214',
        evidence: 'Avg. $0.06/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'google/gemma-4-31b-it',
        evidence: 'Avg. $0.08/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'mistralai/mistral-5-nano',
        evidence: 'Avg. $0.08/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'qwen/qwen4-35b-a3b',
        evidence: 'Avg. $0.08/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'tencent/hy4-flash',
        evidence: 'Avg. $0.09/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'mistralai/mistral-small-3.2-24b-instruct',
        evidence: 'Avg. $0.14/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'deepseek/deepseek-v4.1-flash',
        evidence: 'Avg. $0.14/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'google/gemma-4-26b-a4b-it',
        evidence: 'Avg. $0.15/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'mistralai/mistral-5-flash',
        evidence: 'Avg. $0.16/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence: 'Avg. $0.16/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'deepseek/deepseek-v4.1-flash-1017',
        evidence: 'Avg. $0.17/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'minimax/minimax-m3.1-flash',
        evidence: 'Avg. $0.19/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'meta-llama/llama-4-scout',
        evidence: 'Avg. $0.20/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'meta/muse-ember-1.1',
        evidence: 'Avg. $0.21/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence: 'Avg. $0.21/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence: 'Avg. $0.22/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence: 'Avg. $0.22/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence: 'Avg. $0.30/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence: 'Avg. $0.30/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'nvidia/nemotron-3.5-super-vl',
        evidence: 'Avg. $0.31/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence: 'Avg. $0.32/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'openai/gpt-4o-mini',
        evidence: 'Avg. $0.38/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'qwen/qwen3-coder-next',
        evidence: 'Avg. $0.46/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'qwen/qwen3-coder-flash',
        evidence: 'Avg. $0.58/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence: 'Avg. $0.60/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence: 'Avg. $0.65/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence: 'Avg. $0.65/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'meta-llama/llama-4-maverick',
        evidence: 'Avg. $0.68/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'meta-llama/llama-3.3-70b-instruct',
        evidence: 'Avg. $0.69/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'tencent/hy4',
        evidence: 'Avg. $0.83/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
      {
        modelId: 'google/gemini-3.1-flash-lite-image',
        evidence: 'Avg. $0.88/1M tokens. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'OpenRouter list prices',
        as_of: '2026-12-28',
      },
    ],
  },
  {
    id: 'fast',
    label: 'Fastest responses',
    description: 'Highest throughput (tokens per second)',
    source_type: 'rating_site',
    source_name: 'LMSpeed',
    as_of: '2026-12-28',
    categoryInfoTooltip:
      'Ranked by output tokens per second from LMSpeed (lmspeed.net/leaderboard/model-speed). Higher is faster. Speed varies by provider and load.',
    models: [
      {
        modelId: 'nvidia/nemotron-3.5-super-vl',
        evidence: 'LMSpeed (lmspeed.net): 428 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence: 'LMSpeed (lmspeed.net): 235 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence: 'LMSpeed (lmspeed.net): 223 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence: 'LMSpeed (lmspeed.net): 176 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence: 'LMSpeed (lmspeed.net): 165 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'deepseek/deepseek-v4.1-flash-1017',
        evidence: 'LMSpeed (lmspeed.net): 153 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'stepfun/step-5',
        evidence: 'LMSpeed (lmspeed.net): 134 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence: 'LMSpeed (lmspeed.net): 133 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence: 'LMSpeed (lmspeed.net): 129 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence: 'LMSpeed (lmspeed.net): 120 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence: 'LMSpeed (lmspeed.net): 115 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'minimax/minimax-m3.1-flash',
        evidence: 'LMSpeed (lmspeed.net): 110 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence: 'LMSpeed (lmspeed.net): 96 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'meta-llama/llama-4-scout',
        evidence: 'LMSpeed (lmspeed.net): 91 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence: 'LMSpeed (lmspeed.net): 89 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'openai/gpt-5.3-codex',
        evidence: 'LMSpeed (lmspeed.net): 85 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence: 'LMSpeed (lmspeed.net): 83 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence: 'LMSpeed (lmspeed.net): 82 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'qwen/qwen3-coder-next',
        evidence: 'LMSpeed (lmspeed.net): 80 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence: 'LMSpeed (lmspeed.net): 73 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence: 'LMSpeed (lmspeed.net): 63 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence: 'LMSpeed (lmspeed.net): 62 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'meta-llama/llama-4-maverick',
        evidence: 'LMSpeed (lmspeed.net): 58 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence: 'LMSpeed (lmspeed.net): 50 t/s. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LMSpeed (lmspeed.net)',
        as_of: '2026-12-28',
      },
    ],
  },
  {
    id: 'coding',
    label: 'Best for coding',
    description: 'Code generation, debugging, refactoring',
    source_type: 'rating_site',
    source_name: 'LMArena Code Arena',
    as_of: '2026-12-28',
    categoryInfoTooltip:
      'Ranked by percentile within each board so scores from different benchmarks are not compared directly. Primary: LMArena Code Arena (webdev, human preference, arena.ai). Fallback for models missing there: SWE-Bench Pro public (Scale Labs). The note names the board the score came from.',
    models: [
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Percentile 100.0% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1938 (published 2026-12-23, 2226 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Percentile 98.9% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1820 (published 2026-12-23, 6724 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Percentile 98.3% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1815 (published 2026-12-23, 3696 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Percentile 97.2% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1779 (published 2026-12-23, 4516 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Percentile 96.6% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1771 (published 2026-12-23, 8872 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Percentile 95.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1762 (published 2026-12-23, 5166 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Percentile 94.9% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1758 (published 2026-12-23, 5538 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'google/gemini-helium',
        evidence:
          'Percentile 94.3% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1756 (published 2026-12-23, 3114 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Percentile 93.8% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1756 (published 2026-12-23, 4559 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'qwen/qwen4-max',
        evidence:
          'Percentile 91.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1736 (published 2026-12-23, 3251 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Percentile 90.9% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1732 (published 2026-12-23, 3070 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'deepseek/deepseek-v4.1-flash-1214',
        evidence:
          'Percentile 89.2% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1701 (published 2026-12-23, 5538 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Percentile 88.6% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1697 (published 2026-12-23, 4712 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Percentile 88.1% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1694 (published 2026-12-23, 7547 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Percentile 87.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1692 (published 2026-12-23, 19297 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'z-ai/glm-5.4',
        evidence:
          'Percentile 86.9% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1692 (published 2026-12-23, 3872 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Percentile 86.4% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1684 (published 2026-12-23, 7960 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Percentile 85.8% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1682 (published 2026-12-23, 8149 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'qwen/qwen3.8-max-0902',
        evidence:
          'Percentile 83.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1667 (published 2026-12-23, 35485 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Percentile 83.0% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1659 (published 2026-12-23, 25287 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'deepseek/deepseek-v4.1-flash-1017',
        evidence:
          'Percentile 82.4% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1657 (published 2026-12-23, 25621 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'mistralai/mistral-5-flash',
        evidence:
          'Percentile 81.8% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1657 (published 2026-12-23, 2290 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'meta/muse-ember-1.1',
        evidence:
          'Percentile 80.7% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1652 (published 2026-12-23, 3378 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'tencent/hy4',
        evidence:
          'Percentile 80.1% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1652 (published 2026-12-23, 6232 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Percentile 79.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1651 (published 2026-12-23, 15806 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Percentile 78.4% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1641 (published 2026-12-23, 11396 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Percentile 77.3% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1636 (published 2026-12-23, 11915 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Percentile 75.0% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1625 (published 2026-12-23, 13389 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Percentile 74.4% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1620 (published 2026-12-23, 16099 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'amazon/ergo-1.0',
        evidence:
          'Percentile 71.6% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1614 (published 2026-12-23, 2549 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Percentile 71.0% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1612 (published 2026-12-23, 27635 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Percentile 70.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1608 (published 2026-12-23, 17701 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'mistralai/mistral-5-nano',
        evidence:
          'Percentile 69.9% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1607 (published 2026-12-23, 2320 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence:
          'Percentile 68.8% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1595 (published 2026-12-23, 13828 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Percentile 67.0% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1585 (published 2026-12-23, 17487 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Percentile 65.3% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1582 (published 2026-12-23, 4570 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'minimax/minimax-m3.1-flash',
        evidence:
          'Percentile 64.8% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1582 (published 2026-12-23, 8233 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Percentile 64.2% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1581 (published 2026-12-23, 9906 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Percentile 63.6% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1581 (published 2026-12-23, 37163 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'tencent/hy4-flash',
        evidence:
          'Percentile 63.1% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1578 (published 2026-12-23, 3986 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Percentile 62.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1572 (published 2026-12-23, 5011 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'qwen/qwen4-35b-a3b',
        evidence:
          'Percentile 61.9% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1564 (published 2026-12-23, 1056 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Percentile 60.8% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1557 (published 2026-12-23, 17439 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Percentile 59.7% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1556 (published 2026-12-23, 17806 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Percentile 59.1% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1553 (published 2026-12-23, 10662 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Percentile 58.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1546 (published 2026-12-23, 18897 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Percentile 56.8% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1538 (published 2026-12-23, 8401 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Percentile 54.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1522 (published 2026-12-23, 22398 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Percentile 51.1% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1512 (published 2026-12-23, 15273 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Percentile 50.0% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1509 (published 2026-12-23, 9948 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Percentile 42.0% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1462 (published 2026-12-23, 1328 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Percentile 33.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1419 (published 2026-12-23, 1071 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Percentile 33.0% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1418 (published 2026-12-23, 3073 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'nvidia/nemotron-3.5-super-vl',
        evidence:
          'Percentile 31.2% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1407 (published 2026-12-23, 8525 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-5.3-codex',
        evidence:
          'Percentile 30.7% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1406 (published 2026-12-23, 2621 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Percentile 29.5% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1400 (published 2026-12-23, 20688 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence:
          'Percentile 26.3% within this board. SWE-Bench Pro public (Scale Labs): 16.20%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'SWE-Bench Pro public (Scale Labs)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Percentile 21.0% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1362 (published 2026-12-23, 6843 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Percentile 18.8% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1358 (published 2026-12-23, 14572 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-haiku-4.5',
        evidence:
          'Percentile 13.6% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1330 (published 2026-12-23, 28560 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence:
          'Percentile 10.2% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1274 (published 2026-12-23, 12586 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-5.1-codex-mini',
        evidence:
          'Percentile 6.8% within this board. Code Arena (LMArena webdev overall, arena.ai): Arena Score 1244 (published 2026-12-23, 1134 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Code Arena (LMArena webdev overall, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'meta-llama/llama-4-maverick',
        evidence:
          'Percentile 5.3% within this board. SWE-Bench Pro public (Scale Labs): 5.24%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'SWE-Bench Pro public (Scale Labs)',
        as_of: '2026-12-28',
      },
    ],
  },
  {
    id: 'writing',
    label: 'Best for writing',
    description: 'Prose, tone, character consistency',
    source_type: 'rating_site',
    source_name: 'LMArena Creative Writing',
    as_of: '2026-12-24',
    categoryInfoTooltip:
      'Ranked by LMArena Creative Writing Arena Score (style-controlled text, human preference). Higher is better.',
    models: [
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1549 (published 2026-12-24, 1128 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1546 (published 2026-12-24, 3332 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1526 (published 2026-12-24, 10508 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1526 (published 2026-12-24, 2539 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1519 (published 2026-12-24, 3607 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1515 (published 2026-12-24, 5978 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-helium',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1504 (published 2026-12-24, 1288 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1502 (published 2026-12-24, 3538 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1498 (published 2026-12-24, 15425 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1493 (published 2026-12-24, 29431 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1490 (published 2026-12-24, 11457 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1473 (published 2026-12-24, 8083 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1472 (published 2026-12-24, 9339 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1471 (published 2026-12-24, 7265 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1470 (published 2026-12-24, 12399 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1465 (published 2026-12-24, 11215 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1462 (published 2026-12-24, 5581 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1455 (published 2026-12-24, 3437 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1454 (published 2026-12-24, 4233 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1454 (published 2026-12-24, 3588 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1454 (published 2026-12-24, 4189 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1454 (published 2026-12-24, 10191 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1451 (published 2026-12-24, 10699 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1451 (published 2026-12-24, 802 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1450 (published 2026-12-24, 7974 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1449 (published 2026-12-24, 12044 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1447 (published 2026-12-24, 9461 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1440 (published 2026-12-24, 10852 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1437 (published 2026-12-24, 4989 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1436 (published 2026-12-24, 17458 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1432 (published 2026-12-24, 6149 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1432 (published 2026-12-24, 5509 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1423 (published 2026-12-24, 12791 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1421 (published 2026-12-24, 1207 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1419 (published 2026-12-24, 8263 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1414 (published 2026-12-24, 2603 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1408 (published 2026-12-24, 1651 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1406 (published 2026-12-24, 36375 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Creative Writing (LMArena text, arena.ai): Arena Score 1406 (published 2026-12-24, 17283 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Creative Writing (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
    ],
  },
  {
    id: 'images',
    label: 'Best for vision',
    description: 'Image understanding — photos, diagrams, screenshots, charts',
    source_type: 'rating_site',
    source_name: 'LMArena Vision Arena',
    as_of: '2026-12-23',
    categoryInfoTooltip:
      'Ranked by LMArena Vision Arena Score (style-controlled, human preference on image and text prompts). Higher is better.',
    models: [
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Vision Arena (lmarena.ai): 1364 (published 2026-12-23, 1080 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Vision Arena (lmarena.ai): 1299 (published 2026-12-23, 4532 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Vision Arena (lmarena.ai): 1298 (published 2026-12-23, 21898 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Vision Arena (lmarena.ai): 1298 (published 2026-12-23, 22352 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Vision Arena (lmarena.ai): 1293 (published 2026-12-23, 15973 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Vision Arena (lmarena.ai): 1292 (published 2026-12-23, 8369 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Vision Arena (lmarena.ai): 1290 (published 2026-12-23, 13258 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Vision Arena (lmarena.ai): 1286 (published 2026-12-23, 19030 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Vision Arena (lmarena.ai): 1285 (published 2026-12-23, 17955 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Vision Arena (lmarena.ai): 1285 (published 2026-12-23, 29639 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Vision Arena (lmarena.ai): 1282 (published 2026-12-23, 31584 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Vision Arena (lmarena.ai): 1282 (published 2026-12-23, 25995 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Vision Arena (lmarena.ai): 1281 (published 2026-12-23, 10165 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Vision Arena (lmarena.ai): 1280 (published 2026-12-23, 13780 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'deepseek/deepseek-v4.1-flash-1214',
        evidence:
          'Vision Arena (lmarena.ai): 1279 (published 2026-12-23, 1059 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Vision Arena (lmarena.ai): 1277 (published 2026-12-23, 16242 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Vision Arena (lmarena.ai): 1275 (published 2026-12-23, 26898 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Vision Arena (lmarena.ai): 1275 (published 2026-12-23, 55931 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Vision Arena (lmarena.ai): 1272 (published 2026-12-23, 6090 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'z-ai/glm-5.4',
        evidence:
          'Vision Arena (lmarena.ai): 1272 (published 2026-12-23, 3580 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Vision Arena (lmarena.ai): 1269 (published 2026-12-23, 4356 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Vision Arena (lmarena.ai): 1265 (published 2026-12-23, 16120 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Vision Arena (lmarena.ai): 1263 (published 2026-12-23, 7809 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Vision Arena (lmarena.ai): 1252 (published 2026-12-23, 1939 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Vision Arena (lmarena.ai): 1249 (published 2026-12-23, 11553 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Vision Arena (lmarena.ai): 1248 (published 2026-12-23, 1776 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Vision Arena (lmarena.ai): 1247 (published 2026-12-23, 6573 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Vision Arena (lmarena.ai): 1245 (published 2026-12-23, 33215 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'mistralai/mistral-5-flash',
        evidence:
          'Vision Arena (lmarena.ai): 1245 (published 2026-12-23, 3374 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Vision Arena (lmarena.ai): 1244 (published 2026-12-23, 19096 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Vision Arena (lmarena.ai): 1242 (published 2026-12-23, 28867 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Vision Arena (lmarena.ai): 1238 (published 2026-12-23, 11464 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Vision Arena (lmarena.ai): 1232 (published 2026-12-23, 7693 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Vision Arena (lmarena.ai): 1226 (published 2026-12-23, 39774 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'mistralai/mistral-5-nano',
        evidence:
          'Vision Arena (lmarena.ai): 1221 (published 2026-12-23, 3446 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'nvidia/nemotron-3.5-super-vl',
        evidence:
          'Vision Arena (lmarena.ai): 1208 (published 2026-12-23, 10153 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-5-mini',
        evidence:
          'Vision Arena (lmarena.ai): 1185 (published 2026-12-23, 28837 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence:
          'Vision Arena (lmarena.ai): 1148 (published 2026-12-23, 3912 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Vision Arena (lmarena.ai)',
        as_of: '2026-12-23',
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
          'Text-to-Image Arena (lmarena.ai): 1415 (published 2026-12-16, 27810 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'microsoft/mai-image-2.7',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1378 (published 2026-12-16, 6846 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'openai/gpt-image-2.6-flare',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1376 (published 2026-12-16, 27625 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'meta/muse-image-2',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1368 (published 2026-12-16, 7059 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'google/gemini-nano-banana-3',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1341 (published 2026-12-16, 9072 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'google/gemini-nano-banana-2.1',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1303 (published 2026-12-16, 79986 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'bytedance-seed/seedream-5-5',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1294 (published 2026-12-16, 19252 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'google/gemini-3.1-flash-image',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1256 (published 2026-12-16, 103849 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'google/gemini-3.1-flash-lite-image',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1249 (published 2026-12-16, 17117 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'google/gemini-3-pro-image',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1246 (published 2026-12-16, 184417 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'minimax/minimax-h3-image',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1200 (published 2026-12-16, 3295 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'black-forest-labs/flux.2-max',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1161 (published 2026-12-16, 120119 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'black-forest-labs/flux.2-pro',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1153 (published 2026-12-16, 218419 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'google/gemini-2.5-flash-image',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1148 (published 2026-12-16, 892666 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Text-to-Image Arena (lmarena.ai)',
        as_of: '2026-12-16',
      },
      {
        modelId: 'black-forest-labs/flux.2-klein-4b',
        evidence:
          'Text-to-Image Arena (lmarena.ai): 1070 (published 2026-12-16, 146722 votes). Fetched 2026-12-28.',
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
    as_of: '2026-12-24',
    categoryInfoTooltip:
      'Ranked by LMArena math-prompt Arena Score (style-controlled text, human preference). This is not a contest-math exam. Higher is better.',
    models: [
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1581 (published 2026-12-24, 258 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1532 (published 2026-12-24, 2341 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1524 (published 2026-12-24, 654 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1524 (published 2026-12-24, 613 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1521 (published 2026-12-24, 3464 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1520 (published 2026-12-24, 714 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1516 (published 2026-12-24, 4286 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1513 (published 2026-12-24, 6028 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1510 (published 2026-12-24, 581 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1509 (published 2026-12-24, 3714 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1508 (published 2026-12-24, 1270 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1504 (published 2026-12-24, 2429 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-helium',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1503 (published 2026-12-24, 266 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1503 (published 2026-12-24, 3214 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1502 (published 2026-12-24, 1933 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1500 (published 2026-12-24, 1683 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1500 (published 2026-12-24, 3397 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1500 (published 2026-12-24, 679 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1497 (published 2026-12-24, 1975 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1492 (published 2026-12-24, 2901 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1491 (published 2026-12-24, 3330 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1490 (published 2026-12-24, 241 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1490 (published 2026-12-24, 1121 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1488 (published 2026-12-24, 2394 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1487 (published 2026-12-24, 1231 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1484 (published 2026-12-24, 208 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1478 (published 2026-12-24, 2037 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1476 (published 2026-12-24, 602 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1473 (published 2026-12-24, 1158 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1470 (published 2026-12-24, 1718 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1468 (published 2026-12-24, 2482 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1467 (published 2026-12-24, 823 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1465 (published 2026-12-24, 2675 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1461 (published 2026-12-24, 3719 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1459 (published 2026-12-24, 1376 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1456 (published 2026-12-24, 3087 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1451 (published 2026-12-24, 8217 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1451 (published 2026-12-24, 5294 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1448 (published 2026-12-24, 1031 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1447 (published 2026-12-24, 1735 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1435 (published 2026-12-24, 1849 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1429 (published 2026-12-24, 2603 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1419 (published 2026-12-24, 3322 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'nvidia/nemotron-3.5-super-vl',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1417 (published 2026-12-24, 213 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1413 (published 2026-12-24, 1191 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5-mini',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1408 (published 2026-12-24, 1445 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-haiku-4.5',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1402 (published 2026-12-24, 8511 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1380 (published 2026-12-24, 1774 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1375 (published 2026-12-24, 1606 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1348 (published 2026-12-24, 492 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'meta-llama/llama-3.3-70b-instruct',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1296 (published 2026-12-24, 5774 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'cohere/command-a',
        evidence:
          'Math (LMArena text, arena.ai): Arena Score 1215 (published 2026-12-24, 9769 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Math (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
    ],
  },
  {
    id: 'reasoning',
    label: 'Best for reasoning',
    description: 'Math, logic, multi-step problem solving',
    source_type: 'rating_site',
    source_name: 'LMArena hard prompts',
    as_of: '2026-12-24',
    categoryInfoTooltip:
      'Ranked by LMArena hard-prompts Arena Score (style-controlled text, human preference). Higher is better.',
    models: [
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1571 (published 2026-12-24, 3182 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1554 (published 2026-12-24, 8702 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1548 (published 2026-12-24, 28040 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1543 (published 2026-12-24, 10077 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1530 (published 2026-12-24, 53127 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1526 (published 2026-12-24, 15687 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1525 (published 2026-12-24, 42657 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1522 (published 2026-12-24, 6573 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1519 (published 2026-12-24, 80805 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1516 (published 2026-12-24, 33965 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-helium',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1516 (published 2026-12-24, 3391 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1515 (published 2026-12-24, 26257 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1515 (published 2026-12-24, 47190 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1515 (published 2026-12-24, 9599 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1514 (published 2026-12-24, 41447 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1507 (published 2026-12-24, 27822 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1505 (published 2026-12-24, 2596 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1503 (published 2026-12-24, 45208 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1503 (published 2026-12-24, 9401 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1501 (published 2026-12-24, 23327 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1501 (published 2026-12-24, 44315 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1500 (published 2026-12-24, 49837 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1498 (published 2026-12-24, 14770 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1497 (published 2026-12-24, 34625 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1496 (published 2026-12-24, 22485 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1496 (published 2026-12-24, 9886 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1496 (published 2026-12-24, 41316 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1488 (published 2026-12-24, 25795 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1486 (published 2026-12-24, 15011 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1486 (published 2026-12-24, 25541 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1482 (published 2026-12-24, 6293 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1480 (published 2026-12-24, 13442 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1477 (published 2026-12-24, 7633 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1476 (published 2026-12-24, 33188 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1470 (published 2026-12-24, 3089 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'mistralai/mistral-5-flash',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1467 (published 2026-12-24, 3114 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1465 (published 2026-12-24, 22157 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1463 (published 2026-12-24, 63649 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1462 (published 2026-12-24, 100222 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1456 (published 2026-12-24, 46406 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1452 (published 2026-12-24, 13248 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1450 (published 2026-12-24, 18246 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1448 (published 2026-12-24, 14981 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'mistralai/mistral-5-nano',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1448 (published 2026-12-24, 3129 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1447 (published 2026-12-24, 26774 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-haiku-4.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1441 (published 2026-12-24, 94275 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'nvidia/nemotron-3.5-super-vl',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1433 (published 2026-12-24, 2481 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1420 (published 2026-12-24, 11908 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1413 (published 2026-12-24, 11488 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5-mini',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1405 (published 2026-12-24, 12798 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1362 (published 2026-12-24, 14607 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1356 (published 2026-12-24, 3768 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'meta-llama/llama-3.3-70b-instruct',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1321 (published 2026-12-24, 16946 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'cohere/command-a',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1252 (published 2026-12-24, 22394 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
    ],
  },
  {
    id: 'long-context',
    label: 'Best for long context',
    description: 'Large context windows (128K–1M+ tokens)',
    source_type: 'rating_site',
    source_name: 'LMArena Document Arena + Longer queries',
    as_of: '2026-12-24',
    categoryInfoTooltip:
      'Ranked by percentile within each board. Primary: LMArena Document Arena. Models missing from that snapshot are filled from the LMArena longer-query category. These are human preference scores, not a 1M-token recall exam. The note names the board.',
    models: [
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Percentile 100.0% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1553 (published 2026-12-24, 6020 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Percentile 100.0% within this board. Document Arena (LMArena, arena.ai): Arena Score 1585 (published 2026-12-23, 509 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Percentile 99.5% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1546 (published 2026-12-24, 19578 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Percentile 99.3% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1534 (published 2026-12-24, 6976 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Percentile 98.5% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1520 (published 2026-12-24, 10930 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Percentile 97.6% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1514 (published 2026-12-24, 6707 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-helium',
        evidence:
          'Percentile 96.6% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1510 (published 2026-12-24, 2497 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Percentile 96.2% within this board. Document Arena (LMArena, arena.ai): Arena Score 1509 (published 2026-12-23, 15999 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Percentile 94.3% within this board. Document Arena (LMArena, arena.ai): Arena Score 1507 (published 2026-12-23, 29264 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Percentile 93.2% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1496 (published 2026-12-24, 1634 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Percentile 91.8% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1490 (published 2026-12-24, 19654 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Percentile 91.0% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1488 (published 2026-12-24, 6373 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Percentile 90.8% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1488 (published 2026-12-24, 10242 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Percentile 89.8% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1486 (published 2026-12-24, 24047 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Percentile 88.7% within this board. Document Arena (LMArena, arena.ai): Arena Score 1495 (published 2026-12-23, 23174 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Percentile 88.1% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1481 (published 2026-12-24, 6745 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Percentile 86.2% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1479 (published 2026-12-24, 34120 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Percentile 84.9% within this board. Document Arena (LMArena, arena.ai): Arena Score 1485 (published 2026-12-23, 27118 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Percentile 84.3% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1475 (published 2026-12-24, 4383 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Percentile 82.8% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1471 (published 2026-12-24, 10427 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Percentile 82.6% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1470 (published 2026-12-24, 2079 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Percentile 81.1% within this board. Document Arena (LMArena, arena.ai): Arena Score 1482 (published 2026-12-23, 60780 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Percentile 79.2% within this board. Document Arena (LMArena, arena.ai): Arena Score 1482 (published 2026-12-23, 11230 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Percentile 78.9% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1460 (published 2026-12-24, 5105 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Percentile 77.2% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1455 (published 2026-12-24, 22116 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Percentile 76.8% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1454 (published 2026-12-24, 15141 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Percentile 73.6% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1447 (published 2026-12-24, 69141 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Percentile 73.6% within this board. Document Arena (LMArena, arena.ai): Arena Score 1474 (published 2026-12-23, 11992 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Percentile 72.4% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1443 (published 2026-12-24, 32066 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Percentile 71.7% within this board. Document Arena (LMArena, arena.ai): Arena Score 1472 (published 2026-12-23, 24709 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Percentile 71.4% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1442 (published 2026-12-24, 11567 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Percentile 69.8% within this board. Document Arena (LMArena, arena.ai): Arena Score 1472 (published 2026-12-23, 34977 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Percentile 68.0% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1435 (published 2026-12-24, 6776 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Percentile 67.9% within this board. Document Arena (LMArena, arena.ai): Arena Score 1470 (published 2026-12-23, 11531 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Percentile 64.2% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1427 (published 2026-12-24, 9222 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence:
          'Percentile 62.5% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1422 (published 2026-12-24, 12844 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'nvidia/nemotron-3.5-super-vl',
        evidence:
          'Percentile 58.6% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1412 (published 2026-12-24, 1702 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Percentile 58.5% within this board. Document Arena (LMArena, arena.ai): Arena Score 1463 (published 2026-12-23, 2795 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence:
          'Percentile 57.1% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1408 (published 2026-12-24, 4906 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence:
          'Percentile 51.3% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1389 (published 2026-12-24, 5339 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Percentile 49.1% within this board. Document Arena (LMArena, arena.ai): Arena Score 1455 (published 2026-12-23, 2993 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-5-mini',
        evidence:
          'Percentile 47.2% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1371 (published 2026-12-24, 5861 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Percentile 45.3% within this board. Document Arena (LMArena, arena.ai): Arena Score 1452 (published 2026-12-23, 7372 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Percentile 43.4% within this board. Document Arena (LMArena, arena.ai): Arena Score 1450 (published 2026-12-23, 11784 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Document Arena (LMArena, arena.ai)',
        as_of: '2026-12-23',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence:
          'Percentile 35.1% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1333 (published 2026-12-24, 1623 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence:
          'Percentile 31.7% within this board. Longer queries (LMArena text, arena.ai): Arena Score 1325 (published 2026-12-24, 6507 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Longer queries (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
    ],
  },
  {
    id: 'multilingual',
    label: 'Best for multilingual',
    description: 'Non-English languages, translation, cross-lingual understanding',
    source_type: 'rating_site',
    source_name: 'LMArena non-English',
    as_of: '2026-12-24',
    categoryInfoTooltip:
      'Ranked by LMArena non-English Arena Score (style-controlled text, human preference across non-English prompts). Higher is better.',
    models: [
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1539 (published 2026-12-24, 3514 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1520 (published 2026-12-24, 9250 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1515 (published 2026-12-24, 28242 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1509 (published 2026-12-24, 10599 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1496 (published 2026-12-24, 7355 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1493 (published 2026-12-24, 16137 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-helium',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1492 (published 2026-12-24, 3587 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1490 (published 2026-12-24, 34139 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1489 (published 2026-12-24, 80622 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1488 (published 2026-12-24, 47114 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1487 (published 2026-12-24, 25729 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1484 (published 2026-12-24, 9943 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1480 (published 2026-12-24, 43338 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1478 (published 2026-12-24, 34190 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1473 (published 2026-12-24, 36822 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1472 (published 2026-12-24, 20185 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1470 (published 2026-12-24, 35073 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1468 (published 2026-12-24, 27571 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1467 (published 2026-12-24, 34788 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1467 (published 2026-12-24, 10579 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1463 (published 2026-12-24, 51989 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1463 (published 2026-12-24, 19763 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1462 (published 2026-12-24, 31693 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1462 (published 2026-12-24, 2532 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1459 (published 2026-12-24, 10747 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1457 (published 2026-12-24, 38158 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1456 (published 2026-12-24, 15278 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1455 (published 2026-12-24, 22879 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1454 (published 2026-12-24, 15978 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1449 (published 2026-12-24, 14547 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1449 (published 2026-12-24, 21420 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1446 (published 2026-12-24, 5792 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1446 (published 2026-12-24, 3533 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1432 (published 2026-12-24, 54397 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1431 (published 2026-12-24, 22744 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1431 (published 2026-12-24, 35893 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1430 (published 2026-12-24, 7823 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1430 (published 2026-12-24, 102297 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1428 (published 2026-12-24, 37513 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'mistralai/mistral-5-flash',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1428 (published 2026-12-24, 3389 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1425 (published 2026-12-24, 17994 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1408 (published 2026-12-24, 28191 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1407 (published 2026-12-24, 13568 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'mistralai/mistral-5-nano',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1406 (published 2026-12-24, 3301 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1406 (published 2026-12-24, 18366 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-haiku-4.5',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1394 (published 2026-12-24, 86906 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'nvidia/nemotron-3.5-super-vl',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1391 (published 2026-12-24, 2470 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1385 (published 2026-12-24, 12893 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5-mini',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1378 (published 2026-12-24, 15225 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1371 (published 2026-12-24, 14153 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1337 (published 2026-12-24, 17045 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1328 (published 2026-12-24, 4534 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'meta-llama/llama-3.3-70b-instruct',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1284 (published 2026-12-24, 25211 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'cohere/command-a',
        evidence:
          'Non-English (LMArena text, arena.ai): Arena Score 1247 (published 2026-12-24, 35178 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Non-English (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
    ],
  },
  {
    id: 'legal',
    label: 'Best for legal',
    description: 'Legal reasoning, contract analysis, statutory interpretation',
    source_type: 'rating_site',
    source_name: 'VALS LegalBench + LMArena legal prompts',
    as_of: '2026-12-28',
    categoryInfoTooltip:
      'Ranked by percentile within each board. Primary: VALS LegalBench (legal tasks). Models missing there are filled from LMArena legal and government prompts. The note names the board and the raw score.',
    models: [
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Percentile 100.0% within this board. LegalBench (vals.ai): 89.12%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Percentile 100.0% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1541 (published 2026-12-24, 892 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Percentile 99.0% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1513 (published 2026-12-24, 1877 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Percentile 98.0% within this board. LegalBench (vals.ai): 88.3%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Percentile 98.0% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1509 (published 2026-12-24, 803 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Percentile 97.3% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1508 (published 2026-12-24, 1033 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Percentile 96.3% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1502 (published 2026-12-24, 956 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Percentile 95.0% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1500 (published 2026-12-24, 3122 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Percentile 94.8% within this board. LegalBench (vals.ai): 86.99%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Percentile 93.5% within this board. LegalBench (vals.ai): 86.97%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Percentile 92.2% within this board. LegalBench (vals.ai): 86.7%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Percentile 91.5% within this board. LegalBench (vals.ai): 86.52%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Percentile 89.5% within this board. LegalBench (vals.ai): 86.21%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Percentile 89.1% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1480 (published 2026-12-24, 1078 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Percentile 88.9% within this board. LegalBench (vals.ai): 86.04%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Percentile 88.8% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1480 (published 2026-12-24, 953 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Percentile 88.2% within this board. LegalBench (vals.ai): 86.02%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Percentile 87.6% within this board. LegalBench (vals.ai): 85.97%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Percentile 87.3% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1477 (published 2026-12-24, 1766 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Percentile 85.8% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1476 (published 2026-12-24, 1522 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Percentile 85.6% within this board. LegalBench (vals.ai): 85.3%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Percentile 84.6% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1474 (published 2026-12-24, 1641 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Percentile 84.3% within this board. LegalBench (vals.ai): 85.25%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Percentile 83.1% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1470 (published 2026-12-24, 324 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Percentile 81.0% within this board. LegalBench (vals.ai): 84.84%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Percentile 80.4% within this board. LegalBench (vals.ai): 84.74%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Percentile 79.1% within this board. LegalBench (vals.ai): 84.46%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Percentile 77.8% within this board. LegalBench (vals.ai): 84.39%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Percentile 73.4% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1448 (published 2026-12-24, 7400 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Percentile 73.2% within this board. LegalBench (vals.ai): 84.07%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Percentile 72.4% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1445 (published 2026-12-24, 3489 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Percentile 71.9% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1444 (published 2026-12-24, 967 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Percentile 71.6% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1444 (published 2026-12-24, 11840 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Percentile 70.6% within this board. LegalBench (vals.ai): 83.93%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Percentile 69.3% within this board. LegalBench (vals.ai): 83.81%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'google/gemini-helium',
        evidence:
          'Percentile 67.4% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1433 (published 2026-12-24, 275 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Percentile 66.9% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1432 (published 2026-12-24, 1353 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'tencent/hy4',
        evidence:
          'Percentile 66.7% within this board. LegalBench (vals.ai): 83.76%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Percentile 64.7% within this board. LegalBench (vals.ai): 83.57%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'deepseek/deepseek-v4.1-flash',
        evidence:
          'Percentile 62.7% within this board. LegalBench (vals.ai): 83.28%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence:
          'Percentile 59.5% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1414 (published 2026-12-24, 2021 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence:
          'Percentile 58.2% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1409 (published 2026-12-24, 1409 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence:
          'Percentile 55.7% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1400 (published 2026-12-24, 1554 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Percentile 55.6% within this board. LegalBench (vals.ai): 82.76%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'mistralai/mistral-5-nano',
        evidence:
          'Percentile 50.5% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1388 (published 2026-12-24, 188 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Percentile 49.7% within this board. LegalBench (vals.ai): 82.12%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'nvidia/nemotron-3.5-super-vl',
        evidence:
          'Percentile 45.8% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1375 (published 2026-12-24, 302 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5-mini',
        evidence:
          'Percentile 45.8% within this board. LegalBench (vals.ai): 81.77%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'anthropic/claude-haiku-4.5',
        evidence:
          'Percentile 44.4% within this board. LegalBench (vals.ai): 81.24%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Percentile 40.5% within this board. LegalBench (vals.ai): 80.32%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'meta-llama/llama-3.3-70b-instruct',
        evidence:
          'Percentile 37.8% within this board. Legal and government prompts (LMArena text, arena.ai): Arena Score 1343 (published 2026-12-24, 3153 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Legal and government prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'cohere/command-a',
        evidence:
          'Percentile 36.6% within this board. LegalBench (vals.ai): 79.7%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'meta-llama/llama-4-maverick',
        evidence:
          'Percentile 28.1% within this board. LegalBench (vals.ai): 77.81%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'x-ai/grok-4.20',
        evidence:
          'Percentile 27.5% within this board. LegalBench (vals.ai): 77.74%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Percentile 24.2% within this board. LegalBench (vals.ai): 76.08%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence:
          'Percentile 23.5% within this board. LegalBench (vals.ai): 75.94%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'meta-llama/llama-4-scout',
        evidence:
          'Percentile 20.3% within this board. LegalBench (vals.ai): 72.04%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence:
          'Percentile 1.3% within this board. LegalBench (vals.ai): 50.13%. Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'LegalBench (vals.ai)',
        as_of: '2026-12-28',
      },
    ],
  },
  {
    id: 'medical',
    label: 'Best for medical',
    description: 'Clinical knowledge, health information, medical reasoning',
    source_type: 'rating_site',
    source_name: 'LMArena medicine and healthcare prompts',
    as_of: '2026-12-24',
    categoryInfoTooltip:
      'Ranked by LMArena medicine and healthcare prompt Arena Score (human preference). This is not a physician-graded HealthBench score. Higher is better.',
    models: [
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1539 (published 2026-12-24, 2806 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1538 (published 2026-12-24, 799 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1534 (published 2026-12-24, 234 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1523 (published 2026-12-24, 1601 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1516 (published 2026-12-24, 4827 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1516 (published 2026-12-24, 6244 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1513 (published 2026-12-24, 897 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1512 (published 2026-12-24, 2651 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1509 (published 2026-12-24, 3404 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1508 (published 2026-12-24, 7643 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1503 (published 2026-12-24, 3088 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1503 (published 2026-12-24, 2603 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1501 (published 2026-12-24, 685 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1501 (published 2026-12-24, 4651 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1497 (published 2026-12-24, 2558 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1493 (published 2026-12-24, 4951 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1493 (published 2026-12-24, 3917 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1492 (published 2026-12-24, 831 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1491 (published 2026-12-24, 254 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1488 (published 2026-12-24, 2004 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1488 (published 2026-12-24, 5322 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1485 (published 2026-12-24, 3777 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1481 (published 2026-12-24, 1508 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1481 (published 2026-12-24, 2472 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1474 (published 2026-12-24, 973 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1474 (published 2026-12-24, 4749 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1474 (published 2026-12-24, 438 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1473 (published 2026-12-24, 2865 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-helium',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1472 (published 2026-12-24, 242 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1471 (published 2026-12-24, 1563 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1468 (published 2026-12-24, 822 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1467 (published 2026-12-24, 7194 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1464 (published 2026-12-24, 1440 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1462 (published 2026-12-24, 2844 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1460 (published 2026-12-24, 1771 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1458 (published 2026-12-24, 845 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1457 (published 2026-12-24, 3015 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1455 (published 2026-12-24, 2369 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1451 (published 2026-12-24, 5180 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1445 (published 2026-12-24, 220 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1440 (published 2026-12-24, 1175 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1433 (published 2026-12-24, 1184 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1430 (published 2026-12-24, 10370 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-haiku-4.5',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1425 (published 2026-12-24, 10317 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1423 (published 2026-12-24, 1717 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'nvidia/nemotron-3.5-super-vl',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1419 (published 2026-12-24, 302 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5-mini',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1409 (published 2026-12-24, 1431 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1409 (published 2026-12-24, 1480 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1367 (published 2026-12-24, 467 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1367 (published 2026-12-24, 1621 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'meta-llama/llama-3.3-70b-instruct',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1343 (published 2026-12-24, 2726 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'cohere/command-a',
        evidence:
          'Medicine and healthcare prompts (LMArena text, arena.ai): Arena Score 1287 (published 2026-12-24, 4198 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Medicine and healthcare prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
    ],
  },
  {
    id: 'product-comparison',
    label: 'Product Comparison',
    description: 'Buy-which, specs, and pros and cons',
    source_type: 'rating_site',
    source_name: 'LMArena hard prompts',
    as_of: '2026-12-24',
    source_note:
      'Product Comparison has no dedicated public leaderboard and uses the same LMArena hard-prompts board as Best for reasoning.',
    categoryInfoTooltip:
      'No dedicated product-comparison benchmark. Ranked by LMArena hard-prompts Arena Score (style-controlled text), the same public board as Best for reasoning. This is a human-preference proxy for buy-which and spec questions, not a shopping exam.',
    models: [
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1571 (published 2026-12-24, 3182 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1554 (published 2026-12-24, 8702 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1548 (published 2026-12-24, 28040 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1543 (published 2026-12-24, 10077 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1530 (published 2026-12-24, 53127 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1526 (published 2026-12-24, 15687 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1525 (published 2026-12-24, 42657 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1522 (published 2026-12-24, 6573 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1519 (published 2026-12-24, 80805 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1516 (published 2026-12-24, 33965 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-helium',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1516 (published 2026-12-24, 3391 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1515 (published 2026-12-24, 26257 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1515 (published 2026-12-24, 47190 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1515 (published 2026-12-24, 9599 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1514 (published 2026-12-24, 41447 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1507 (published 2026-12-24, 27822 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1505 (published 2026-12-24, 2596 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1503 (published 2026-12-24, 45208 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1503 (published 2026-12-24, 9401 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1501 (published 2026-12-24, 23327 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1501 (published 2026-12-24, 44315 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1500 (published 2026-12-24, 49837 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1498 (published 2026-12-24, 14770 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1497 (published 2026-12-24, 34625 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1496 (published 2026-12-24, 22485 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1496 (published 2026-12-24, 9886 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1496 (published 2026-12-24, 41316 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1488 (published 2026-12-24, 25795 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1486 (published 2026-12-24, 15011 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1486 (published 2026-12-24, 25541 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1482 (published 2026-12-24, 6293 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1480 (published 2026-12-24, 13442 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1477 (published 2026-12-24, 7633 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1476 (published 2026-12-24, 33188 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1470 (published 2026-12-24, 3089 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'mistralai/mistral-5-flash',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1467 (published 2026-12-24, 3114 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1465 (published 2026-12-24, 22157 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1463 (published 2026-12-24, 63649 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1462 (published 2026-12-24, 100222 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1456 (published 2026-12-24, 46406 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1452 (published 2026-12-24, 13248 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1450 (published 2026-12-24, 18246 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1448 (published 2026-12-24, 14981 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'mistralai/mistral-5-nano',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1448 (published 2026-12-24, 3129 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1447 (published 2026-12-24, 26774 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-haiku-4.5',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1441 (published 2026-12-24, 94275 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'nvidia/nemotron-3.5-super-vl',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1433 (published 2026-12-24, 2481 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1420 (published 2026-12-24, 11908 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1413 (published 2026-12-24, 11488 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5-mini',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1405 (published 2026-12-24, 12798 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1362 (published 2026-12-24, 14607 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1356 (published 2026-12-24, 3768 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'meta-llama/llama-3.3-70b-instruct',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1321 (published 2026-12-24, 16946 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'cohere/command-a',
        evidence:
          'Hard prompts (LMArena text, arena.ai): Arena Score 1252 (published 2026-12-24, 22394 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Hard prompts (LMArena text, arena.ai)',
        as_of: '2026-12-24',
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
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1249 (published 2026-11-19, 1077 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1228 (published 2026-11-19, 1202 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1227 (published 2026-11-19, 127296 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1222 (published 2026-11-19, 165940 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1213 (published 2026-11-19, 37774 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1213 (published 2026-11-19, 39953 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1210 (published 2026-11-19, 121123 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1208 (published 2026-11-19, 65680 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1206 (published 2026-11-19, 115851 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1201 (published 2026-11-19, 166671 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1195 (published 2026-11-19, 120996 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1194 (published 2026-11-19, 100556 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1194 (published 2026-11-19, 121970 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1190 (published 2026-11-19, 20707 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Search Arena (LMArena search, style control, arena.ai)',
        as_of: '2026-11-19',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Search Arena (LMArena search, style control, arena.ai): Arena Score 1161 (published 2026-11-19, 54537 votes). Fetched 2026-12-28.',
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
    as_of: '2026-12-24',
    categoryInfoTooltip:
      'Ranked by the LMArena overall text board with style control (human preference). Shown last. Higher is better.',
    models: [
      {
        modelId: 'openai/gpt-6.3-astra',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1552 (published 2026-12-24, 5330 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-carbon',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1529 (published 2026-12-24, 14039 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-argon',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1523 (published 2026-12-24, 44244 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-neon',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1518 (published 2026-12-24, 16030 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1505 (published 2026-12-24, 11116 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.6',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1503 (published 2026-12-24, 83631 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1503 (published 2026-12-24, 25067 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.7',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1501 (published 2026-12-24, 63679 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-3.8-flash',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1498 (published 2026-12-24, 126343 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'meta/muse-spark-1.3',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1497 (published 2026-12-24, 40757 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-helium',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1497 (published 2026-12-24, 5512 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1495 (published 2026-12-24, 15203 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-5',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1490 (published 2026-12-24, 72670 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k3',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1488 (published 2026-12-24, 53579 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.3',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1483 (published 2026-12-24, 44463 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'google/gemini-3.6-flash',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1483 (published 2026-12-24, 34945 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-opus-4.8',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1482 (published 2026-12-24, 62508 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.5',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1481 (published 2026-12-24, 67610 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-pro',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1481 (published 2026-12-24, 4021 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1480 (published 2026-12-24, 15559 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.2',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1475 (published 2026-12-24, 53469 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.2',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1475 (published 2026-12-24, 35435 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'z-ai/glm-5.3-flash',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1475 (published 2026-12-24, 79285 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5.4',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1475 (published 2026-12-24, 63579 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.1-terra',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1474 (published 2026-12-24, 16497 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1473 (published 2026-12-24, 23734 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1472 (published 2026-12-24, 69471 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.5',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1466 (published 2026-12-24, 38684 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1465 (published 2026-12-24, 24212 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'deepseek/deepseek-v4-pro',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1464 (published 2026-12-24, 9449 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'moonshotai/kimi-k2.6',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1462 (published 2026-12-24, 39265 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6.2-astra',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1459 (published 2026-12-24, 22199 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'minimax/minimax-m4',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1454 (published 2026-12-24, 5232 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'xiaomi/mimo-v2.6-flash',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1450 (published 2026-12-24, 54011 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'stepfun/step-5',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1448 (published 2026-12-24, 12125 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'mistralai/mistral-5-flash',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1443 (published 2026-12-24, 4893 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1443 (published 2026-12-24, 36001 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'x-ai/grok-4.3',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1442 (published 2026-12-24, 69530 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3.5-397b-a17b',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1441 (published 2026-12-24, 96669 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-6-luna',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1441 (published 2026-12-24, 161020 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1435 (published 2026-12-24, 31561 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'deepseek/deepseek-v3.2',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1425 (published 2026-12-24, 8943 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1424 (published 2026-12-24, 28626 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'mistralai/mistral-large-4-0',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1423 (published 2026-12-24, 20776 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'mistralai/mistral-5-nano',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1419 (published 2026-12-24, 4871 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'nvidia/nemotron-3.5-super-vl',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1415 (published 2026-12-24, 3989 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'anthropic/claude-haiku-4.5',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1414 (published 2026-12-24, 152785 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3-next-80b-a3b-instruct',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1399 (published 2026-12-24, 22608 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5-mini',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1390 (published 2026-12-24, 26654 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'qwen/qwen3-coder',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1387 (published 2026-12-24, 25108 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-oss-120b',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1352 (published 2026-12-24, 30049 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'openai/gpt-5-nano',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1338 (published 2026-12-24, 8111 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'meta-llama/llama-3.3-70b-instruct',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1318 (published 2026-12-24, 54452 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
      },
      {
        modelId: 'cohere/command-a',
        evidence:
          'Overall (LMArena text, style control, arena.ai): Arena Score 1262 (published 2026-12-24, 77554 votes). Fetched 2026-12-28.',
        source_type: 'rating_site',
        source_name: 'Overall (LMArena text, style control, arena.ai)',
        as_of: '2026-12-24',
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
