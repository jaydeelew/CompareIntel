import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react'

import {
  TUTORIAL_PROVIDER_EXPAND_RESERVE_PX,
  applyProviderRevealDom,
  clearProviderRevealDom,
  forwardExpandStepForProvider,
  readProviderRevealTiming,
  reverseProviderExpandHandoff,
  scrollProviderDropdownForExpand,
  watchProviderRevealAnimation,
  type TutorialProviderReveal,
} from '../utils/tutorialProviderExpandReveal'
import { TUTORIAL_FRAME_RESIZED_EVENT } from '../utils/tutorialSettle'

import type { TutorialStep } from './useTutorial'

interface UseTutorialProviderExpandRevealOptions {
  /** Phone and desktop. While false, the provider opens instantly. */
  enabled: boolean
  isActive: boolean
  step: TutorialStep | null
  firstProvider: string
  secondProvider: string
  openDropdowns: Set<string>
  setOpenDropdowns: Dispatch<SetStateAction<Set<string>>>
  completeStep: (step: TutorialStep) => void
}

export function useTutorialProviderExpandReveal({
  enabled,
  isActive,
  step,
  firstProvider,
  secondProvider,
  openDropdowns,
  setOpenDropdowns,
  completeStep,
}: UseTutorialProviderExpandRevealOptions): {
  /** While true, opening the provider must not advance the expand step. */
  deferProviderExpandCompletion: boolean
  /** Visual class for the provider row. Null when the tour is not revealing. */
  reveal: TutorialProviderReveal | null
  /** Returns true when the tap starts (or is swallowed by) the reveal. */
  interceptProviderToggle: (provider: string) => boolean
} {
  const [reveal, setReveal] = useState<TutorialProviderReveal | null>(null)
  const revealRef = useRef<TutorialProviderReveal | null>(null)
  const timersRef = useRef<number[]>([])
  const cancelRevealEndRef = useRef<(() => void) | null>(null)
  const trackRef = useRef<number | null>(null)
  const enabledRef = useRef(enabled && isActive)
  const stepRef = useRef(step)
  const firstRef = useRef(firstProvider)
  const secondRef = useRef(secondProvider)
  const openRef = useRef(openDropdowns)
  const completeRef = useRef(completeStep)
  const setOpenRef = useRef(setOpenDropdowns)
  const prevStepRef = useRef(step)

  enabledRef.current = enabled && isActive
  stepRef.current = step
  firstRef.current = firstProvider
  secondRef.current = secondProvider
  openRef.current = openDropdowns
  completeRef.current = completeStep
  setOpenRef.current = setOpenDropdowns

  const stopTracking = useCallback(() => {
    if (trackRef.current != null) {
      window.clearInterval(trackRef.current)
      trackRef.current = null
    }
  }, [])

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id)
    timersRef.current = []
    cancelRevealEndRef.current?.()
    cancelRevealEndRef.current = null
    stopTracking()
  }, [stopTracking])

  const finishReveal = useCallback(() => {
    clearTimers()
    revealRef.current = null
    setReveal(null)
    clearProviderRevealDom()
  }, [clearTimers])

  const startTracking = useCallback(
    (provider: string) => {
      stopTracking()
      trackRef.current = window.setInterval(() => {
        scrollProviderDropdownForExpand(provider, 0)
        window.dispatchEvent(new Event(TUTORIAL_FRAME_RESIZED_EVENT))
      }, 48)
    },
    [stopTracking]
  )

  const openProvider = useCallback((provider: string) => {
    setOpenRef.current(prev => {
      if (prev.has(provider)) return prev
      const next = new Set(prev)
      next.add(provider)
      return next
    })
  }, [])

  const closeProvider = useCallback((provider: string) => {
    setOpenRef.current(prev => {
      if (!prev.has(provider)) return prev
      const next = new Set(prev)
      next.delete(provider)
      return next
    })
  }, [])

  const begin = useCallback(
    (next: TutorialProviderReveal) => {
      clearTimers()
      revealRef.current = next
      setReveal(next)
      const timing = readProviderRevealTiming()
      applyProviderRevealDom(next, timing.expandMs)
      const reserve = next.phase === 'closed' ? TUTORIAL_PROVIDER_EXPAND_RESERVE_PX : 0
      scrollProviderDropdownForExpand(next.provider, reserve)
    },
    [clearTimers]
  )

  const interceptProviderToggle = useCallback(
    (provider: string): boolean => {
      if (!enabledRef.current) return false
      const active = revealRef.current
      if (active?.provider === provider) return true
      if (active) return false
      const expandStep = forwardExpandStepForProvider(
        stepRef.current,
        provider,
        firstRef.current,
        secondRef.current
      )
      if (!expandStep) return false
      if (openRef.current.has(provider)) return false

      const timing = readProviderRevealTiming()
      begin({ provider, step: expandStep, direction: 'forward', phase: 'closed' })
      const openTimer = window.setTimeout(() => {
        if (revealRef.current?.provider !== provider || revealRef.current.direction !== 'forward') {
          return
        }
        const expanding: TutorialProviderReveal = {
          provider,
          step: expandStep,
          direction: 'forward',
          phase: 'expanding',
        }
        revealRef.current = expanding
        setReveal(expanding)
        applyProviderRevealDom(expanding, timing.expandMs)
        openProvider(provider)
        scrollProviderDropdownForExpand(provider, TUTORIAL_PROVIDER_EXPAND_RESERVE_PX)
        startTracking(provider)
        cancelRevealEndRef.current?.()
        cancelRevealEndRef.current = watchProviderRevealAnimation(
          provider,
          'tutorial-provider-models-expand',
          timing.expandMs,
          () => {
            if (revealRef.current?.provider !== provider) return
            finishReveal()
            completeRef.current(expandStep)
          }
        )
      }, timing.closedMs)
      timersRef.current.push(openTimer)
      return true
    },
    [begin, finishReveal, openProvider, startTracking]
  )

  useEffect(() => {
    const previous = prevStepRef.current
    prevStepRef.current = step
    if (!enabled || !isActive) return
    const handoff = reverseProviderExpandHandoff(previous, step, firstProvider, secondProvider)
    if (!handoff || revealRef.current || !openRef.current.has(handoff.provider)) return

    const timing = readProviderRevealTiming()
    const expanded: TutorialProviderReveal = {
      provider: handoff.provider,
      step: handoff.step,
      direction: 'back',
      phase: 'expanded',
    }
    revealRef.current = expanded
    setReveal(expanded)
    applyProviderRevealDom(expanded, timing.expandMs)
    scrollProviderDropdownForExpand(handoff.provider, 0)

    const collapseTimer = window.setTimeout(() => {
      if (revealRef.current?.provider !== handoff.provider) return
      const collapsing: TutorialProviderReveal = {
        provider: handoff.provider,
        step: handoff.step,
        direction: 'back',
        phase: 'collapsing',
      }
      revealRef.current = collapsing
      setReveal(collapsing)
      applyProviderRevealDom(collapsing, timing.expandMs)
      startTracking(handoff.provider)
      cancelRevealEndRef.current?.()
      cancelRevealEndRef.current = watchProviderRevealAnimation(
        handoff.provider,
        'tutorial-provider-models-collapse',
        timing.expandMs,
        () => {
          if (revealRef.current?.provider !== handoff.provider) return
          closeProvider(handoff.provider)
          finishReveal()
        }
      )
    }, timing.closedMs)

    return () => {
      window.clearTimeout(collapseTimer)
      cancelRevealEndRef.current?.()
      cancelRevealEndRef.current = null
      if (
        revealRef.current?.direction === 'back' &&
        revealRef.current.provider === handoff.provider
      ) {
        stopTracking()
        revealRef.current = null
        setReveal(null)
        clearProviderRevealDom()
      }
    }
  }, [
    closeProvider,
    enabled,
    finishReveal,
    firstProvider,
    isActive,
    secondProvider,
    startTracking,
    step,
    stopTracking,
  ])

  useLayoutEffect(() => {
    if (!reveal) return
    const timing = readProviderRevealTiming()
    applyProviderRevealDom(reveal, timing.expandMs)
    const reserve = reveal.phase === 'closed' ? TUTORIAL_PROVIDER_EXPAND_RESERVE_PX : 0
    scrollProviderDropdownForExpand(reveal.provider, reserve)
  }, [reveal, openDropdowns])

  useEffect(() => {
    if (enabled && isActive) return
    clearTimers()
    if (revealRef.current) {
      revealRef.current = null
      setReveal(null)
      clearProviderRevealDom()
    }
  }, [clearTimers, enabled, isActive])

  useEffect(
    () => () => {
      clearTimers()
      clearProviderRevealDom()
    },
    [clearTimers]
  )

  return {
    deferProviderExpandCompletion: reveal?.direction === 'forward',
    reveal: enabled && isActive ? reveal : null,
    interceptProviderToggle,
  }
}
