/**
 * Registry ids that reuse Nov 2026 harness captures stored under a prior model id.
 */
export const HARNESS_CORPUS_MODEL_ID: Record<string, string> = {
  'stepfun/step-5': 'stepfun/step-5-preview',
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
