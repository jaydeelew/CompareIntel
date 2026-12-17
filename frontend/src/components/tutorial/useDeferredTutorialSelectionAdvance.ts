import { useEffect, useRef } from 'react'

/**
 * How long a tutorial model check stays on screen before the select step advances.
 * Steps 2 and 4 share this so the pause cannot drift between them.
 *
 * 750ms is long enough to see the check land in the spotlight, and still
 * under a second. 500ms included the layout jump out of the hole, so the
 * bright checked box was only on screen for the tail of the pause.
 */
export const TUTORIAL_SELECTION_ACK_MS = 750

const lockedModelIds = new Set<string>()

export function isTutorialSelectionAckLocked(modelId: string): boolean {
  return lockedModelIds.has(modelId)
}

/** Hold a model selected for the pause. A second tap must not clear the check. */
export function lockTutorialSelectionAck(modelId: string): void {
  if (!modelId) return
  lockedModelIds.add(modelId)
}

export function unlockTutorialSelectionAck(modelId: string | null | undefined): void {
  if (!modelId) return
  lockedModelIds.delete(modelId)
}

/**
 * Once `enabled` is true the target model is already checked. Wait
 * {@link TUTORIAL_SELECTION_ACK_MS}, then advance once. The lock stays until
 * this step ends so a second tap during the pause cannot uncheck it or
 * schedule a second advance.
 */
export function useDeferredTutorialSelectionAdvance(options: {
  enabled: boolean
  modelId: string | null
  onAdvance: () => void
}): void {
  const onAdvanceRef = useRef(options.onAdvance)
  onAdvanceRef.current = options.onAdvance
  const { enabled, modelId } = options

  useEffect(() => {
    if (!enabled) {
      unlockTutorialSelectionAck(modelId)
      return
    }
    lockTutorialSelectionAck(modelId ?? '')
    let advanced = false
    const timer = window.setTimeout(() => {
      advanced = true
      onAdvanceRef.current()
    }, TUTORIAL_SELECTION_ACK_MS)
    return () => {
      window.clearTimeout(timer)
      // Keep the lock if the timer already asked the step to change. The next
      // effect run (step left, enabled false) releases it. Clearing it here
      // would open a gap where a queued tap unchecks the model.
      if (!advanced) unlockTutorialSelectionAck(modelId)
    }
  }, [enabled, modelId])
}
