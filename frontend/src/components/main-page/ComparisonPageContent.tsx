/**
 * ComparisonPageContent - Main comparison view layout
 *
 * Composes the comparison form, model selection, and results into a single
 * section. Extracted from MainPage to reduce its size and improve clarity.
 */

import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { Dispatch, ReactNode, RefObject, SetStateAction } from 'react'

import { useComposerFloat } from '../../hooks/useComposerFloat'
import type { TutorialStep } from '../../hooks/useTutorial'
import type { CreditBalance } from '../../services/creditService'
import type { User, ModelsByProvider } from '../../types'
import type { ModelConversation } from '../../types/conversation'
import {
  ComparisonForm,
  ComparisonView,
  LoadingSection,
  type HistoryProps,
  type SelectionProps,
  type FileProps,
} from '../comparison'
import { Hero } from '../layout'
import { CreditWarningBanner, DismissibleErrorBanner, ErrorBoundary } from '../shared'
import { TrialExpiredBanner } from '../trial'

import type { ModelsAreaProps } from './ModelsArea'
import { ModelsArea } from './ModelsArea'
import type { ResultsAreaProps } from './ResultsArea'
import { ResultsArea } from './ResultsArea'

export interface ComparisonPageContentProps {
  // Form
  input: string
  setInput: Dispatch<SetStateAction<string>>
  textareaRef: RefObject<HTMLTextAreaElement | null>
  isFollowUpMode: boolean
  isLoading: boolean
  isAnimatingButton: boolean
  isAnimatingTextarea: boolean
  isAuthenticated: boolean
  user: User | null
  conversations: ModelConversation[]
  historyProps: HistoryProps
  onSubmitClick: () => void
  onContinueConversation: () => void
  onNewComparison: () => void
  renderUsagePreview: () => ReactNode
  selectedModels: string[]
  /** Follow-up cannot be sent because every model in the conversation has left the lineup. */
  followUpUnavailable?: boolean
  modelsByProvider: ModelsByProvider
  onAccurateTokenCountChange?: (totalInputTokens: number | null) => void
  creditsRemaining: number
  selectionProps: SelectionProps
  fileProps: FileProps
  webSearchEnabled?: boolean
  webSearchMode?: import('../../types/webSearch').WebSearchMode
  onWebSearchModeChange?: (mode: import('../../types/webSearch').WebSearchMode) => void
  onWebSearchEnabledChange?: (enabled: boolean) => void
  tutorialStep?: TutorialStep | null
  tutorialIsActive?: boolean
  modelsSectionRef?: RefObject<HTMLDivElement | null>

  // Credit warning
  creditWarningMessage: string | null
  creditWarningMessageRef: RefObject<HTMLDivElement | null>
  creditWarningDismissible: boolean
  creditBalance: CreditBalance | null
  onDismissCreditWarning: () => void

  // Error
  error: string | null
  errorMessageRef: RefObject<HTMLDivElement | null>
  onDismissError: () => void

  // Vision notice (dismissible error banner for image/model conflicts)
  visionNoticeMessage: string | null
  onDismissVisionNotice: () => void

  // Models
  modelsAreaProps: ModelsAreaProps
  /** When provided, scrolls to models, expands section, opens Help me choose dropdown */
  onOpenHelpMeChoose?: (options?: { scrollToCategoryId?: string }) => void
  /** Block compare until image aspect/size matches all selected image models */
  imageGenerationSubmitBlocked?: boolean
  /** True when selected image models share no common aspect ratio + size (Advanced cannot fix) */
  imageGenerationNoSharedImageOptions?: boolean
  /** Called when user activates submit while blocked (e.g. image config conflict) */
  onImageGenerationSubmitBlockedTap?: () => void

  /** Provider names for the floating carousel (shown when capability cards are hidden) */
  carouselProviders?: string[]
  /** Called when a carousel provider icon is clicked */
  onCarouselProviderClick?: (provider: string) => void

  /** Mobile-only: demo button labels per tile id (from capability presets). */
  capabilityDemoLabels?: Record<string, string>
  /** Mobile-only: called when user taps the demo CTA on a flipped capability tile. */
  onCapabilityDemo?: (tileId: string) => void
  /** Mobile demo pause: pulse composer while prefilled prompt is shown before auto-submit. */
  composerDemoPauseHighlight?: boolean

  // Loading
  onCancel: () => void

  // Results
  showResults: boolean
  showFloatingComposer?: boolean
  resultsAreaProps: ResultsAreaProps
}

export function ComparisonPageContent({
  input,
  setInput,
  textareaRef,
  isFollowUpMode,
  isLoading,
  isAnimatingButton,
  isAnimatingTextarea,
  isAuthenticated,
  user,
  conversations,
  historyProps,
  onSubmitClick,
  onContinueConversation,
  onNewComparison,
  renderUsagePreview,
  selectedModels,
  followUpUnavailable = false,
  modelsByProvider,
  onAccurateTokenCountChange,
  creditsRemaining,
  selectionProps,
  fileProps,
  webSearchEnabled,
  webSearchMode,
  onWebSearchModeChange,
  onWebSearchEnabledChange,
  tutorialStep,
  tutorialIsActive,
  modelsSectionRef,
  creditWarningMessage,
  creditWarningMessageRef,
  creditWarningDismissible,
  creditBalance,
  onDismissCreditWarning,
  error,
  errorMessageRef,
  onDismissError,
  visionNoticeMessage,
  onDismissVisionNotice,
  modelsAreaProps,
  onOpenHelpMeChoose,
  imageGenerationSubmitBlocked = false,
  imageGenerationNoSharedImageOptions = false,
  onImageGenerationSubmitBlockedTap,
  carouselProviders,
  onCarouselProviderClick,
  capabilityDemoLabels,
  onCapabilityDemo,
  composerDemoPauseHighlight = false,
  onCancel,
  showResults,
  showFloatingComposer = false,
  resultsAreaProps,
}: ComparisonPageContentProps) {
  const composerFloating = useComposerFloat(
    showFloatingComposer !== undefined ? showFloatingComposer : showResults,
    tutorialIsActive ?? false
  )

  const [afterResultsComposerSlotTarget, setAfterResultsComposerSlotTarget] =
    useState<HTMLElement | null>(null)
  const setAfterResultsComposerSlotEl = useCallback((el: HTMLElement | null) => {
    setAfterResultsComposerSlotTarget(el)
  }, [])

  useLayoutEffect(() => {
    if (!showResults) {
      setAfterResultsComposerSlotTarget(null)
    }
  }, [showResults])

  const prevIsLoadingRef = useRef<boolean>(isLoading)

  // When the in-flow loading section disappears (on completion), it would normally pull
  // the results upward. If the user is currently anchored at the top of results, we
  // compensate before paint so the viewport stays visually stable.
  useLayoutEffect(() => {
    const wasLoading = prevIsLoadingRef.current
    prevIsLoadingRef.current = isLoading

    if (!wasLoading || isLoading || !showResults) return

    const resultsSection = document.querySelector('.results-section') as HTMLElement | null
    if (!resultsSection) return

    const top = resultsSection.getBoundingClientRect().top
    // Only correct small post-layout shifts (e.g. removing loading section or minor reflow).
    if (top < -8 && top > -320) {
      window.scrollBy({ top, left: 0, behavior: 'auto' })
    }
  }, [isLoading, showResults])

  return (
    <ComparisonView>
      <Hero
        carouselProviders={carouselProviders}
        onCarouselProviderClick={onCarouselProviderClick}
        capabilityDemoLabels={capabilityDemoLabels}
        onCapabilityDemo={onCapabilityDemo}
        capabilityTilesLocked={isFollowUpMode}
      >
        <ErrorBoundary>
          <ComparisonForm
            input={input}
            setInput={setInput}
            textareaRef={textareaRef}
            isFollowUpMode={isFollowUpMode}
            isLoading={isLoading}
            isAnimatingButton={isAnimatingButton}
            isAnimatingTextarea={isAnimatingTextarea}
            isAuthenticated={isAuthenticated}
            user={user}
            conversations={conversations}
            historyProps={historyProps}
            onSubmitClick={onSubmitClick}
            onContinueConversation={onContinueConversation}
            onNewComparison={onNewComparison}
            renderUsagePreview={renderUsagePreview}
            selectedModels={selectedModels}
            followUpUnavailable={followUpUnavailable}
            modelsByProvider={modelsByProvider}
            onAccurateTokenCountChange={onAccurateTokenCountChange}
            creditsRemaining={creditsRemaining}
            selectionProps={selectionProps}
            fileProps={fileProps}
            webSearchEnabled={webSearchEnabled}
            webSearchMode={webSearchMode}
            onWebSearchModeChange={onWebSearchModeChange}
            onWebSearchEnabledChange={onWebSearchEnabledChange}
            tutorialStep={tutorialStep}
            tutorialIsActive={tutorialIsActive}
            modelsSectionRef={modelsSectionRef}
            composerFloating={composerFloating}
            afterResultsComposerSlotTarget={showResults ? afterResultsComposerSlotTarget : null}
            onOpenHelpMeChoose={onOpenHelpMeChoose}
            imageGenerationSubmitBlocked={imageGenerationSubmitBlocked}
            imageGenerationNoSharedImageOptions={imageGenerationNoSharedImageOptions}
            onImageGenerationSubmitBlockedTap={onImageGenerationSubmitBlockedTap}
            composerDemoPauseHighlight={composerDemoPauseHighlight}
          />
        </ErrorBoundary>
      </Hero>

      <CreditWarningBanner
        message={creditWarningMessage}
        messageRef={creditWarningMessageRef}
        isDismissible={creditWarningDismissible}
        creditBalance={creditBalance}
        onDismiss={onDismissCreditWarning}
      />

      <DismissibleErrorBanner message={visionNoticeMessage} onDismiss={onDismissVisionNotice} />

      {isAuthenticated && user?.trial_ends_at && !user?.is_trial_active && (
        <TrialExpiredBanner trialEndsAt={user.trial_ends_at} onDismiss={() => {}} />
      )}

      {error && !(visionNoticeMessage && error === 'Please select at least one model') && (
        <div
          className="error-message"
          ref={errorMessageRef as React.RefObject<HTMLDivElement | null>}
          role="alert"
        >
          <span>⚠️ {error}</span>
          <button
            type="button"
            onClick={onDismissError}
            title="Dismiss"
            aria-label="Dismiss error message"
          >
            X
          </button>
        </div>
      )}

      <ModelsArea {...modelsAreaProps} />

      {isLoading && (
        <LoadingSection selectedModelsCount={selectedModels.length} onCancel={onCancel} />
      )}

      {showResults && <ResultsArea {...resultsAreaProps} />}

      {showResults && (
        <div
          ref={setAfterResultsComposerSlotEl}
          className="after-results-composer-slot"
          data-after-results-composer-slot
        />
      )}
    </ComparisonView>
  )
}
