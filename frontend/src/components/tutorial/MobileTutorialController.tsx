import React, { useEffect, useRef, useState } from 'react'

import type { StarterModelEntry } from '../../data/tutorialStepPlan'
import type { TutorialStep, TutorialState } from '../../hooks/useTutorial'
import { isFollowUpComposerReady } from '../../utils/followUpComposerReady'

import MobileTutorialOverlay from './MobileTutorialOverlay'
import { useAdvanceSubmitWhenFollowUpComposerReady } from './useAdvanceSubmitWhenFollowUpComposerReady'
import { useDeferredTutorialSelectionAdvance } from './useDeferredTutorialSelectionAdvance'

interface MobileTutorialControllerProps {
  tutorialState: TutorialState
  completeStep: (step: TutorialStep) => void
  skipTutorial: () => void
  firstStarterProviderExpanded?: boolean
  secondStarterProviderExpanded?: boolean
  firstModelSelected?: boolean
  secondModelSelected?: boolean
  bothModelsSelected?: boolean
  hasPromptText?: boolean
  hasCompletedComparison?: boolean
  isFollowUpMode?: boolean
  hasBreakoutConversation?: boolean
  showHistoryDropdown?: boolean
  hasSavedSelection?: boolean
  isLoading?: boolean
  streamAnswerStarted?: boolean
  followUpSubmitStarted?: boolean
  tutorialProviderNames?: readonly string[]
  tutorialModelIds?: readonly string[]
  tutorialVisibleStepOrder?: readonly TutorialStep[]
  tutorialStarterEntries?: readonly StarterModelEntry[]
  tutorialSplitModelSteps?: boolean
  onProviderExpanded?: () => void
  onModelsSelected?: () => void
  onPromptEntered?: () => void
  onComparisonComplete?: () => void
  onFollowUpActivated?: () => void
  onBreakoutCreated?: () => void
  onHistoryOpened?: () => void
  onSelectionSaved?: () => void
  /** The closed-then-expand handoff owns step completion until the list has opened. */
  deferProviderExpandCompletion?: boolean
}

export const MobileTutorialController: React.FC<MobileTutorialControllerProps> = ({
  tutorialState,
  completeStep,
  skipTutorial,
  firstStarterProviderExpanded,
  secondStarterProviderExpanded,
  firstModelSelected,
  secondModelSelected,
  bothModelsSelected,
  hasPromptText,
  hasCompletedComparison,
  isFollowUpMode,
  showHistoryDropdown,
  isLoading,
  streamAnswerStarted,
  followUpSubmitStarted = false,
  tutorialProviderNames = [],
  tutorialModelIds = [],
  tutorialVisibleStepOrder = [],
  tutorialStarterEntries = [],
  tutorialSplitModelSteps = false,
  onProviderExpanded,
  onModelsSelected,
  onComparisonComplete,
  onFollowUpActivated,
  deferProviderExpandCompletion = false,
}) => {
  const [tutorialSessionKey, setTutorialSessionKey] = useState(0)
  const previousStepRef = useRef<TutorialStep | null>(null)
  // Entering the first select step clears a preselected starter set in the parent effect.
  // That clear is not visible until the next render, so the selection still looks chosen
  // on entry. Completing here would skip the step before the user picks a model.
  const selectionClearedOnStepRef = useRef(false)

  // The check has to paint before the tour moves on. Both select steps share
  // one pause so step 2 and step 4 do not drift apart.
  useDeferredTutorialSelectionAdvance({
    enabled:
      tutorialState.isActive &&
      tutorialState.currentStep === 'select-starter-model-1' &&
      Boolean(firstModelSelected) &&
      selectionClearedOnStepRef.current &&
      !tutorialState.completedSteps.has('select-starter-model-1'),
    modelId: tutorialModelIds[0] ?? null,
    onAdvance: () => {
      completeStep('select-starter-model-1')
      onModelsSelected?.()
    },
  })
  useDeferredTutorialSelectionAdvance({
    enabled:
      tutorialState.isActive &&
      tutorialState.currentStep === 'select-starter-model-2' &&
      Boolean(firstModelSelected) &&
      Boolean(secondModelSelected) &&
      !tutorialState.completedSteps.has('select-starter-model-2'),
    modelId: tutorialModelIds[1] ?? null,
    onAdvance: () => {
      completeStep('select-starter-model-2')
      onModelsSelected?.()
    },
  })

  useEffect(() => {
    const currentStep = tutorialState.currentStep
    const previousStep = previousStepRef.current

    if (currentStep === 'expand-provider' && previousStep !== 'expand-provider') {
      setTutorialSessionKey(prev => prev + 1)
    }

    previousStepRef.current = currentStep
  }, [tutorialState.currentStep])

  const previousStateRef = useRef({
    firstStarterProviderExpanded: false,
    secondStarterProviderExpanded: false,
    firstModelSelected: false,
    secondModelSelected: false,
    bothModelsSelected: false,
    hasPromptText: false,
    hasCompletedComparison: false,
    isFollowUpMode: false,
    showHistoryDropdown: false,
  })

  useEffect(() => {
    if (!tutorialState.isActive || !tutorialState.currentStep) return

    const currentStep = tutorialState.currentStep

    if (
      !deferProviderExpandCompletion &&
      currentStep === 'expand-provider' &&
      firstStarterProviderExpanded &&
      !previousStateRef.current.firstStarterProviderExpanded
    ) {
      completeStep('expand-provider')
      onProviderExpanded?.()
    }

    if (
      !deferProviderExpandCompletion &&
      currentStep === 'expand-starter-provider-2' &&
      secondStarterProviderExpanded &&
      !previousStateRef.current.secondStarterProviderExpanded
    ) {
      completeStep('expand-starter-provider-2')
      onProviderExpanded?.()
    }

    // Use completedSteps (not only rising-edge refs) so a fast second model select
    // on touch/WebKit cannot mark secondModelSelected in previousState before we enter step 2.
    const completed = tutorialState.completedSteps

    if (currentStep !== 'select-starter-model-1' && currentStep !== 'select-models') {
      selectionClearedOnStepRef.current = false
    } else if (
      (currentStep === 'select-starter-model-1' && !firstModelSelected) ||
      (currentStep === 'select-models' && !bothModelsSelected)
    ) {
      selectionClearedOnStepRef.current = true
    }

    if (
      currentStep === 'select-models' &&
      bothModelsSelected &&
      selectionClearedOnStepRef.current &&
      !completed.has('select-models')
    ) {
      completeStep('select-models')
      onModelsSelected?.()
    }

    // The composer-ready hook advances this step after the box settles.
    const deferSubmitUntilComposer =
      currentStep === 'submit-comparison' &&
      Boolean(hasCompletedComparison) &&
      !previousStateRef.current.hasCompletedComparison &&
      !isFollowUpComposerReady()

    // The first comparison sets hasCompletedComparison in the same commit the
    // result-card poll moves us onto follow-up. This effect runs before the
    // parent resets that flag, so an ungated rising edge skips the follow-up
    // step and the review card is already showing when the next transition
    // is sampled. A real follow-up has started a new request first.
    if (
      currentStep === 'follow-up' &&
      followUpSubmitStarted &&
      hasCompletedComparison &&
      !previousStateRef.current.hasCompletedComparison
    ) {
      completeStep('follow-up')
      onFollowUpActivated?.()
    }

    if (
      currentStep === 'submit-comparison-2' &&
      hasCompletedComparison &&
      !previousStateRef.current.hasCompletedComparison
    ) {
      completeStep('submit-comparison-2')
      onComparisonComplete?.()
    }

    previousStateRef.current = {
      firstStarterProviderExpanded: firstStarterProviderExpanded || false,
      secondStarterProviderExpanded: secondStarterProviderExpanded || false,
      firstModelSelected: firstModelSelected || false,
      secondModelSelected: secondModelSelected || false,
      bothModelsSelected: bothModelsSelected || false,
      hasPromptText: hasPromptText || false,
      hasCompletedComparison: deferSubmitUntilComposer ? false : hasCompletedComparison || false,
      isFollowUpMode: isFollowUpMode || false,
      showHistoryDropdown: showHistoryDropdown || false,
    }
  }, [
    tutorialState.isActive,
    tutorialState.currentStep,
    tutorialState.completedSteps,
    firstStarterProviderExpanded,
    secondStarterProviderExpanded,
    deferProviderExpandCompletion,
    firstModelSelected,
    secondModelSelected,
    bothModelsSelected,
    hasPromptText,
    hasCompletedComparison,
    followUpSubmitStarted,
    isFollowUpMode,
    showHistoryDropdown,
    completeStep,
    onProviderExpanded,
    onModelsSelected,
    onComparisonComplete,
    onFollowUpActivated,
  ])

  const isCurrentStepCompleted = (): boolean => {
    if (!tutorialState.currentStep) return false

    const currentStep = tutorialState.currentStep

    switch (currentStep) {
      case 'expand-provider':
        return firstStarterProviderExpanded || false
      case 'expand-starter-provider-2':
        return secondStarterProviderExpanded || false
      case 'select-starter-model-1':
        return firstModelSelected || false
      case 'select-starter-model-2':
        return (secondModelSelected && firstModelSelected) || false
      case 'select-models':
        return bothModelsSelected || false
      case 'enter-prompt':
        return hasPromptText || false
      case 'submit-comparison':
        return hasCompletedComparison || false
      case 'follow-up':
        return hasCompletedComparison || false
      case 'enter-prompt-2':
        return hasPromptText || false
      case 'submit-comparison-2':
        return hasCompletedComparison || false
      case 'view-follow-up-results':
        return true
      case 'history-dropdown':
        return showHistoryDropdown || false
      case 'save-selection': {
        const savedSelectionsDropdown = document.querySelector('.saved-selections-dropdown')
        return savedSelectionsDropdown !== null
      }
      default:
        return false
    }
  }

  useAdvanceSubmitWhenFollowUpComposerReady(
    tutorialState.currentStep,
    tutorialState.completedSteps.has('submit-comparison'),
    isLoading,
    completeStep,
    onComparisonComplete
  )

  // The follow-up reply is on screen before Safari clears isLoading. The review
  // card has to fade in during that tail, not after the stream flag drops.
  // Snapshot how many prompts are already in the card while this step is idle.
  // The first comparison can paint extra assistant nodes; those must not count
  // as the follow-up round or the review card appears before the user submits.
  const followUpUserBaselineRef = useRef<number | null>(null)
  useEffect(() => {
    if (tutorialState.currentStep !== 'follow-up' || followUpSubmitStarted || isLoading) {
      if (tutorialState.currentStep !== 'follow-up') followUpUserBaselineRef.current = null
      return
    }
    const capture = () => {
      const counts = Array.from(document.querySelectorAll('.result-card.conversation-card')).map(
        card => card.querySelectorAll('.conversation-message.user').length
      )
      const measured = counts.filter(count => count > 0)
      if (measured.length === 0) return
      followUpUserBaselineRef.current = Math.max(...measured)
    }
    capture()
    const id = window.setInterval(capture, 100)
    return () => window.clearInterval(id)
  }, [tutorialState.currentStep, followUpSubmitStarted, isLoading])

  useEffect(() => {
    if (tutorialState.currentStep !== 'follow-up') return
    if (tutorialState.completedSteps.has('follow-up')) return
    if (!followUpSubmitStarted) return
    const secondRoundIsVisible = () => {
      const baseline = followUpUserBaselineRef.current
      if (baseline == null) return false
      return Array.from(document.querySelectorAll('.result-card.conversation-card')).some(card => {
        const prompts = card.querySelectorAll('.conversation-message.user')
        if (prompts.length <= baseline) return false
        const replies = card.querySelectorAll('.conversation-message.assistant')
        if (replies.length < 2) return false
        return (replies[replies.length - 1]?.textContent ?? '').trim().length > 0
      })
    }
    if (secondRoundIsVisible()) {
      completeStep('follow-up')
      return
    }
    const id = window.setInterval(() => {
      if (!secondRoundIsVisible()) return
      window.clearInterval(id)
      completeStep('follow-up')
    }, 100)
    return () => window.clearInterval(id)
  }, [tutorialState.currentStep, tutorialState.completedSteps, completeStep, followUpSubmitStarted])

  const handleComplete = () => {
    if (!tutorialState.currentStep) return

    const currentStep = tutorialState.currentStep

    if (currentStep === 'view-follow-up-results') {
      completeStep(currentStep)
    } else if (currentStep === 'history-dropdown' || currentStep === 'save-selection') {
      completeStep(currentStep)
    } else if (isCurrentStepCompleted()) {
      completeStep(currentStep)
    }
  }

  if (!tutorialState.isActive) {
    return null
  }

  return (
    <MobileTutorialOverlay
      key={tutorialSessionKey}
      step={tutorialState.currentStep}
      tutorialProviderNames={tutorialProviderNames}
      tutorialVisibleStepOrder={tutorialVisibleStepOrder}
      tutorialStarterEntries={tutorialStarterEntries}
      tutorialSplitModelSteps={tutorialSplitModelSteps}
      onComplete={handleComplete}
      onSkip={skipTutorial}
      isStepCompleted={isCurrentStepCompleted()}
      isLoading={isLoading}
      streamAnswerStarted={streamAnswerStarted}
      followUpSubmitStarted={followUpSubmitStarted}
    />
  )
}
