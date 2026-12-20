import React, { useEffect, useRef, useState, Suspense, lazy } from 'react'

import type { StarterModelEntry } from '../../data/tutorialStepPlan'
import type { TutorialStep, TutorialState } from '../../hooks/useTutorial'
import { isFollowUpComposerReady } from '../../utils/followUpComposerReady'

import { useAdvanceSubmitWhenFollowUpComposerReady } from './useAdvanceSubmitWhenFollowUpComposerReady'
import { useDeferredTutorialSelectionAdvance } from './useDeferredTutorialSelectionAdvance'

// Lazy load TutorialOverlay to prevent blocking React mount
// This fixes the module export error that was preventing React from initializing
// Try default export first, fallback to named export
const TutorialOverlayLazy = lazy(() =>
  import('./TutorialOverlay').then(module => {
    // Try default export first, then named export
    const component = module.default || module.TutorialOverlay
    if (!component) {
      throw new Error('TutorialOverlay component not found in module')
    }
    return { default: component }
  })
)

interface TutorialControllerProps {
  // Tutorial state and functions (passed from parent to share state)
  tutorialState: TutorialState
  completeStep: (step: TutorialStep) => void
  skipTutorial: () => void
  // State to watch for completion detection
  firstStarterProviderExpanded?: boolean
  secondStarterProviderExpanded?: boolean
  firstModelSelected?: boolean
  secondModelSelected?: boolean
  bothModelsSelected?: boolean
  tutorialProviderNames?: readonly string[]
  tutorialModelIds?: readonly string[]
  tutorialVisibleStepOrder?: readonly TutorialStep[]
  tutorialStarterEntries?: readonly StarterModelEntry[]
  tutorialSplitModelSteps?: boolean
  hasPromptText?: boolean
  hasCompletedComparison?: boolean
  isFollowUpMode?: boolean
  hasBreakoutConversation?: boolean
  showHistoryDropdown?: boolean
  hasSavedSelection?: boolean
  // Loading state for submit-comparison steps
  isLoading?: boolean
  streamAnswerStarted?: boolean
  /** Set once the user has submitted a follow-up on step 5. */
  followUpSubmitStarted?: boolean
  /** Slide-open is still playing; opening the list must not advance the step. */
  deferProviderExpandCompletion?: boolean
  // Callbacks for when user performs actions
  onProviderExpanded?: () => void
  onModelsSelected?: () => void
  onPromptEntered?: () => void
  onComparisonComplete?: () => void
  onFollowUpActivated?: () => void
  onBreakoutCreated?: () => void
  onHistoryOpened?: () => void
  onSelectionSaved?: () => void
}

export const TutorialController: React.FC<TutorialControllerProps> = ({
  tutorialState,
  completeStep,
  skipTutorial,
  firstStarterProviderExpanded,
  secondStarterProviderExpanded,
  firstModelSelected,
  secondModelSelected,
  bothModelsSelected,
  tutorialVisibleStepOrder = [],
  tutorialModelIds = [],
  tutorialStarterEntries = [],
  tutorialSplitModelSteps = false,
  hasPromptText,
  hasCompletedComparison,
  isFollowUpMode,
  hasBreakoutConversation,
  showHistoryDropdown,
  hasSavedSelection,
  isLoading,
  streamAnswerStarted,
  followUpSubmitStarted,
  deferProviderExpandCompletion = false,
  tutorialProviderNames = [],
  onProviderExpanded,
  onModelsSelected,
  onPromptEntered,
  onComparisonComplete,
  onFollowUpActivated,
  onBreakoutCreated,
  onHistoryOpened,
  onSelectionSaved,
}) => {
  // Track tutorial session to force remount of TutorialOverlay when tutorial restarts
  const [tutorialSessionKey, setTutorialSessionKey] = useState(0)
  const previousStepRef = useRef<TutorialStep | null>(null)
  // Entering the first select step clears a preselected starter set in the parent effect.
  // That clear is not visible until the next render, so the selection still looks chosen
  // on entry. Completing here would skip the step before the user picks a model.
  const selectionClearedOnStepRef = useRef(false)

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

  // Increment session key when tutorial restarts (step goes to first step from any other state)
  // This handles both:
  // 1. Starting fresh (inactive -> active with first step)
  // 2. Restarting mid-tutorial (some step -> first step while still active)
  useEffect(() => {
    const currentStep = tutorialState.currentStep
    const previousStep = previousStepRef.current

    // Detect restart: step is now 'expand-provider' AND it wasn't 'expand-provider' before
    // (or was null before, meaning tutorial just started)
    if (currentStep === 'expand-provider' && previousStep !== 'expand-provider') {
      // Tutorial just started or restarted - increment key to force TutorialOverlay remount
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
    hasBreakoutConversation: false,
    showHistoryDropdown: false,
    hasSavedSelection: false,
  })

  // Detect completion of each step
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

    // Enter prompt completion - removed auto-advancement, user must click "Done with input"
    // This step now requires manual completion via button click

    // Submit comparison completion
    // The composer-ready hook advances this step after the box settles.
    // Completing here would show step 7 on the same frame the field mounts.
    // Keep the rising edge unconsumed until that field exists so a later
    // follow-up edge is not mistaken for this comparison.
    const deferSubmitUntilComposer =
      currentStep === 'submit-comparison' &&
      Boolean(hasCompletedComparison) &&
      !previousStateRef.current.hasCompletedComparison &&
      !isFollowUpComposerReady()

    // Same gate as mobile: the first comparison's completion flag is still true
    // on the render that lands on follow-up. Wait until this step's own submit.
    if (
      currentStep === 'follow-up' &&
      followUpSubmitStarted &&
      hasCompletedComparison &&
      !previousStateRef.current.hasCompletedComparison
    ) {
      completeStep('follow-up')
      onFollowUpActivated?.()
    }

    // Enter prompt 2 completion (step 6) - removed auto-advancement, user must click "Done with input"
    // This step now requires manual completion via button click

    // Submit comparison 2 completion (step 7)
    if (
      currentStep === 'submit-comparison-2' &&
      hasCompletedComparison &&
      !previousStateRef.current.hasCompletedComparison
    ) {
      completeStep('submit-comparison-2')
      onComparisonComplete?.()
    }

    // History dropdown completion - removed auto-advancement, user must click "Done" button
    // This step now requires manual completion via button click so user can see the dropdown
    // without it being dimmed before moving to the next step

    // Save selection completion - removed auto-advancement, user must click "Done" button
    // This step now requires manual completion via button click so user can see the dropdown
    // without it being dimmed before completing the tutorial

    // Update previous state
    previousStateRef.current = {
      firstStarterProviderExpanded: firstStarterProviderExpanded || false,
      secondStarterProviderExpanded: secondStarterProviderExpanded || false,
      firstModelSelected: firstModelSelected || false,
      secondModelSelected: secondModelSelected || false,
      bothModelsSelected: bothModelsSelected || false,
      hasPromptText: hasPromptText || false,
      hasCompletedComparison: deferSubmitUntilComposer ? false : hasCompletedComparison || false,
      isFollowUpMode: isFollowUpMode || false,
      hasBreakoutConversation: hasBreakoutConversation || false,
      showHistoryDropdown: showHistoryDropdown || false,
      hasSavedSelection: hasSavedSelection || false,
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
    hasBreakoutConversation,
    showHistoryDropdown,
    hasSavedSelection,
    completeStep,
    onProviderExpanded,
    onModelsSelected,
    onPromptEntered,
    onComparisonComplete,
    onFollowUpActivated,
    onBreakoutCreated,
    onHistoryOpened,
    onSelectionSaved,
  ])

  // Check if current step is completed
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
        // Step 6 - always show as completed (user clicks Done to continue)
        return true
      case 'history-dropdown':
        // Step 7 requires history dropdown to be open
        return showHistoryDropdown || false
      case 'save-selection': {
        // Step 8 requires saved selections dropdown to be open
        // Check if saved selections dropdown exists in DOM
        const savedSelectionsDropdown = document.querySelector('.saved-selections-dropdown')
        return savedSelectionsDropdown !== null
      }
      default:
        return false
    }
  }

  // Handle manual completion via button click
  useAdvanceSubmitWhenFollowUpComposerReady(
    tutorialState.currentStep,
    tutorialState.completedSteps.has('submit-comparison'),
    isLoading,
    completeStep,
    onComparisonComplete
  )

  const handleComplete = () => {
    if (!tutorialState.currentStep) return

    const currentStep = tutorialState.currentStep

    if (currentStep === 'view-follow-up-results') {
      completeStep(currentStep)
      // For dropdown steps (7 and 8), allow completion if dropdown was opened at some point
      // This prevents issues where clicking "Done" might close the dropdown before completion check
    } else if (currentStep === 'history-dropdown' || currentStep === 'save-selection') {
      // For dropdown steps, complete immediately when "Done" is clicked
      // The button is only enabled when dropdown is open, so we can safely complete
      completeStep(currentStep)
    } else if (isCurrentStepCompleted()) {
      // For other steps, check if step is completed
      completeStep(currentStep)
    }
  }

  if (!tutorialState.isActive) {
    return null
  }

  return (
    <Suspense fallback={null}>
      <TutorialOverlayLazy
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
    </Suspense>
  )
}
