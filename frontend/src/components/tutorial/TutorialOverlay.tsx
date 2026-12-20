import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import {
  isProviderPickerTutorialStep,
  tutorialStepFollowsComposer,
  type StarterModelEntry,
} from '../../data/tutorialStepPlan'
import type { TutorialStep } from '../../hooks/useTutorial'
import { readFollowUpComposerCue } from '../../utils/followUpActiveComposer'
import { isFollowUpComposerReady } from '../../utils/followUpComposerReady'
import {
  getTutorialScrollRoot,
  readTutorialSpotlightRect,
  scrollBackDirectionForTarget,
  scrollTutorialRectToCenter,
  type ScrollBackDirection,
} from '../../utils/tutorialPositioning'
import { trackTutorialMotion } from '../../utils/tutorialSettle'

import { TutorialBackdrop } from './TutorialBackdrop'
import { useTutorialInteractionLock } from './tutorialInteractionLock'
import { TutorialTooltip } from './TutorialTooltip'
import { useTutorialOverlay } from './useTutorialOverlay'
import './TutorialOverlay.css'
import './MobileTutorialOverlay.css'

interface TutorialOverlayProps {
  step: TutorialStep | null
  tutorialProviderNames: readonly string[]
  tutorialVisibleStepOrder: readonly TutorialStep[]
  tutorialStarterEntries: readonly StarterModelEntry[]
  tutorialSplitModelSteps: boolean
  onComplete: () => void
  onSkip: () => void
  isStepCompleted?: boolean
  isLoading?: boolean
  /** When any model has started streaming an answer; used to switch loading cutout to results. */
  streamAnswerStarted?: boolean
  /** Set once the user has submitted a follow-up on step 5. */
  followUpSubmitStarted?: boolean
}

export const TutorialOverlay: React.FC<TutorialOverlayProps> = ({
  step,
  tutorialProviderNames,
  tutorialVisibleStepOrder,
  tutorialStarterEntries,
  tutorialSplitModelSteps,
  onComplete,
  onSkip,
  isStepCompleted = false,
  isLoading = false,
  streamAnswerStarted = false,
  followUpSubmitStarted = false,
}) => {
  const {
    overlayRef,
    dropdownWasOpenedRef,
    saveSelectionDropdownOpened,
    overlayPosition,
    isVisible,
    portalRoot,
    effectivePosition,
    tooltipHidesArrow,
    positionStabilized,
    spotlightSettling,
    dropdownCutout,
    buttonCutout,
    loadingStreamingCutout,
    targetCutout,
    isLoadingStreamingPhase,
    config,
    stepIndex,
    totalSteps,
    shouldExcludeTextarea,
    shouldExcludeDropdown,
    useRoundedCutout,
    textareaCutoutToUse,
    shouldHideTooltip,
  } = useTutorialOverlay(
    step,
    isLoading ?? false,
    streamAnswerStarted,
    tutorialProviderNames,
    tutorialVisibleStepOrder,
    tutorialStarterEntries,
    tutorialSplitModelSteps,
    followUpSubmitStarted
  )
  useTutorialInteractionLock(step != null)
  const [scrollBack, setScrollBack] = useState<ScrollBackDirection | null>(null)
  const scrollBackRef = useRef(scrollBack)
  scrollBackRef.current = scrollBack
  const providerKey = tutorialProviderNames.join('\0')
  // Last scroll offset while the spotlight still intersected the layout viewport.
  // Captured during settle too, so a scroll that finishes before the fade does
  // not become the baseline.
  const seatedScrollRef = useRef<{ step: TutorialStep; top: number } | null>(null)

  useEffect(() => {
    if (!step) {
      setScrollBack(null)
      return
    }
    const measure = () => {
      // Prompt, follow-up, and the provider steps (1–4). History and save keep
      // their Done button; replacing that card hid the control the tour clicks.
      const showsScrollBack =
        tutorialStepFollowsComposer(step) || isProviderPickerTutorialStep(step)
      if (!showsScrollBack) {
        if (scrollBackRef.current != null) setScrollBack(null)
        return
      }
      const scrollTop = getTutorialScrollRoot().getScrollTop()
      if (step === 'follow-up') {
        const cue = readFollowUpComposerCue(scrollTop)
        if (cue.visible) {
          seatedScrollRef.current = { step, top: scrollTop }
          if (scrollBackRef.current != null) setScrollBack(null)
          return
        }
        if (spotlightSettling || isLoadingStreamingPhase) {
          if (scrollBackRef.current != null) setScrollBack(null)
          return
        }
        const seatedFollowUp = seatedScrollRef.current
        const followUpScrolledAway =
          seatedFollowUp?.step === step && Math.abs(scrollTop - seatedFollowUp.top) > 24
        const followUpHint = followUpScrolledAway ? cue.scrollBack : null
        setScrollBack(prev => (prev === followUpHint ? prev : followUpHint))
        return
      }
      const target = readTutorialSpotlightRect(step, tutorialProviderNames)
      const targetOff = scrollBackDirectionForTarget(target, null, true)
      if (target && !targetOff) {
        seatedScrollRef.current = { step, top: scrollTop }
        if (scrollBackRef.current != null) setScrollBack(null)
        return
      }
      if (spotlightSettling || isLoadingStreamingPhase) {
        if (scrollBackRef.current != null) setScrollBack(null)
        return
      }
      const seated = seatedScrollRef.current
      const scrolledAway = seated?.step === step && Math.abs(scrollTop - seated.top) > 24
      // The fixed tooltip can stay on screen after the spotlight has left.
      // The hint is for that spotlight once a real scroll took it fully outside.
      const next = scrolledAway ? targetOff : null
      setScrollBack(prev => (prev === next ? prev : next))
    }
    measure()
    const stopMotion = trackTutorialMotion(measure)
    const interval = window.setInterval(measure, 150)
    return () => {
      stopMotion()
      window.clearInterval(interval)
    }
    // providerKey tracks the names without retriggering on a new array identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, providerKey, spotlightSettling, isLoadingStreamingPhase])

  if (!step) {
    return null
  }

  // The follow-up card waits until that composer is the highlighted target.
  const followUpComposerPending = step === 'follow-up' && !isFollowUpComposerReady()
  // No card while a comparison is still loading or its replies are still streaming.
  // A results frame that stays up after the round finishes is not a reason to
  // keep the card hidden: that card then sits on the composer.
  const hideTooltipWhileModelsWork =
    (isLoadingStreamingPhase && isLoading) ||
    ((step === 'submit-comparison' ||
      step === 'submit-comparison-2' ||
      step === 'follow-up' ||
      step === 'view-follow-up-results') &&
      isLoading) ||
    (step === 'submit-comparison' && streamAnswerStarted) ||
    (step === 'follow-up' && followUpSubmitStarted && streamAnswerStarted)

  const overlayUi = (
    <>
      <TutorialBackdrop
        step={step}
        suppressCutout={spotlightSettling && !isLoadingStreamingPhase}
        isLoadingStreamingPhase={isLoadingStreamingPhase}
        loadingStreamingCutout={loadingStreamingCutout}
        useRoundedCutout={useRoundedCutout}
        textareaCutoutToUse={textareaCutoutToUse}
        shouldExcludeTextarea={shouldExcludeTextarea}
        shouldExcludeDropdown={shouldExcludeDropdown}
        dropdownCutout={dropdownCutout}
        targetCutout={targetCutout}
        buttonCutout={buttonCutout}
      />

      {scrollBack && !spotlightSettling && !isLoadingStreamingPhase && (
        <div
          className={`mobile-tutorial-scroll-indicator scroll-${scrollBack}`}
          onClick={() => {
            if (step === 'follow-up') {
              const cue = readFollowUpComposerCue(getTutorialScrollRoot().getScrollTop())
              const node = cue.scrollBack === 'up' ? cue.top : cue.bottom
              const rect = node?.getBoundingClientRect()
              if (rect && rect.width > 1 && rect.height > 1) {
                scrollTutorialRectToCenter(rect)
                return
              }
            }
            const target = readTutorialSpotlightRect(step, tutorialProviderNames)
            if (target) scrollTutorialRectToCenter(target)
          }}
        >
          <span className="mobile-tutorial-scroll-icon">{scrollBack === 'up' ? '↑' : '↓'}</span>
          <span>Scroll back to continue</span>
        </div>
      )}

      {!scrollBack &&
        !hideTooltipWhileModelsWork &&
        !followUpComposerPending &&
        !shouldHideTooltip &&
        isVisible &&
        config && (
          <TutorialTooltip
            step={step}
            config={config}
            stepIndex={stepIndex}
            totalSteps={totalSteps}
            onComplete={onComplete}
            onSkip={onSkip}
            isStepCompleted={isStepCompleted}
            saveSelectionDropdownOpened={saveSelectionDropdownOpened}
            isHistoryDropdownOpened={dropdownWasOpenedRef.current}
            overlayRef={overlayRef}
            overlayPosition={overlayPosition}
            effectivePosition={effectivePosition}
            hideArrow={tooltipHidesArrow}
            positionStabilized={positionStabilized}
            settling={spotlightSettling}
          />
        )}
    </>
  )

  return portalRoot ? createPortal(overlayUi, portalRoot) : overlayUi
}

export default TutorialOverlay
