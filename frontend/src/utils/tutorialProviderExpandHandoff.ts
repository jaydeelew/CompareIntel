import type { TutorialStep } from '../hooks/useTutorial'

export function forwardExpandStepForProvider(
  step: TutorialStep | null | undefined,
  provider: string,
  firstProvider: string,
  secondProvider: string
): TutorialStep | null {
  if (!provider) return null
  if (step === 'expand-provider' && provider === firstProvider) return 'expand-provider'
  if (step === 'expand-starter-provider-2' && provider === secondProvider) {
    return 'expand-starter-provider-2'
  }
  return null
}

/** Select step → the expand step that opened that provider. */
export function reverseProviderExpandHandoff(
  from: TutorialStep | null | undefined,
  to: TutorialStep | null | undefined,
  firstProvider: string,
  secondProvider: string
): { provider: string; step: TutorialStep } | null {
  if (!from || !to) return null
  if (
    to === 'expand-provider' &&
    (from === 'select-starter-model-1' || from === 'select-models') &&
    firstProvider
  ) {
    return { provider: firstProvider, step: 'expand-provider' }
  }
  if (to === 'expand-starter-provider-2' && from === 'select-starter-model-2' && secondProvider) {
    return { provider: secondProvider, step: 'expand-starter-provider-2' }
  }
  return null
}

export function isReverseProviderExpandHandoff(
  from: TutorialStep | null | undefined,
  to: TutorialStep | null | undefined,
  firstProvider: string,
  secondProvider: string
): boolean {
  return reverseProviderExpandHandoff(from, to, firstProvider, secondProvider) != null
}
