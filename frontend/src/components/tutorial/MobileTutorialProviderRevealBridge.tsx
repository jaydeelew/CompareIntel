import { useLayoutEffect } from 'react'

import { useTutorialProviderExpandReveal } from '../../hooks/useTutorialProviderExpandReveal'
import type { TutorialProviderReveal } from '../../utils/tutorialProviderExpandReveal'

export interface TutorialProviderRevealBridgeState {
  deferProviderExpandCompletion: boolean
  reveal: TutorialProviderReveal | null
  interceptProviderToggle: (provider: string) => boolean
}

type BridgeOptions = Parameters<typeof useTutorialProviderExpandReveal>[0]

/**
 * The reveal hook stays out of the initial bundle. MainPage mounts this while
 * either the phone or the desktop tour is running.
 */
export function MobileTutorialProviderRevealBridge({
  onChange,
  ...options
}: BridgeOptions & {
  onChange: (state: TutorialProviderRevealBridgeState) => void
}) {
  const api = useTutorialProviderExpandReveal(options)
  useLayoutEffect(() => {
    onChange({
      deferProviderExpandCompletion: api.deferProviderExpandCompletion,
      reveal: api.reveal,
      interceptProviderToggle: api.interceptProviderToggle,
    })
  }, [api.deferProviderExpandCompletion, api.interceptProviderToggle, api.reveal, onChange])
  useLayoutEffect(
    () => () => {
      onChange({
        deferProviderExpandCompletion: false,
        reveal: null,
        interceptProviderToggle: () => false,
      })
    },
    [onChange]
  )
  return null
}
