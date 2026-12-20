/**
 * Registry ids that reuse Nov 2026 harness captures stored under a prior model id.
 */
export const HARNESS_CORPUS_MODEL_ID: Record<string, string> = {
  'stepfun/step-5': 'stepfun/step-5-preview',
  // deepseek/deepseek-v4.1-flash is not aliased. That id already labels the
  // retired pre-1017 captures, so mapping the v4-flash corpus onto it would
  // collapse two different reply sets onto one registry id.
  'z-ai/glm-5.4': 'z-ai/glm-5',
  'minimax/minimax-m4': 'minimax/minimax-m2.5',
  'qwen/qwen4-35b-a3b': 'qwen/qwen3-30b-a3b-instruct-2507',
}

export function corpusModelIdForRegistry(registryModelId: string): string {
  return HARNESS_CORPUS_MODEL_ID[registryModelId] ?? registryModelId
}

export function registryModelIdForCorpus(corpusModelId: string): string {
  for (const [registryId, harnessId] of Object.entries(HARNESS_CORPUS_MODEL_ID)) {
    if (harnessId === corpusModelId) {
      return registryId
    }
  }
  return corpusModelId
}
