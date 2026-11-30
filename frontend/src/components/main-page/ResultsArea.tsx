/**
 * ResultsArea - Comparison results section component
 *
 * Encapsulates the results UI including:
 * - Results section header with controls
 * - Results display with conversation cards
 *
 * This component reduces MainPage complexity by owning
 * the results-related UI logic.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { isVerdictPanelEnabled } from '../../config/featureFlags'
import type { ExportFormat } from '../../hooks/useExport'
import { useVerdictPersistence } from '../../hooks/useVerdictPersistence'
import type { VerdictCategoryRecord } from '../../services/verdictApi'
import type { Model, ActiveResultTabs, ResultTab } from '../../types'
import type { ModelConversation } from '../../types/conversation'
import { modelDisplayLabel } from '../../utils/retiredConversationModels'
import { parseServerConversationId } from '../../utils/verdictIds'
import {
  comparisonFinishedForVerdict,
  successfulVerdictModelIds,
  verdictControlsVisible,
  verdictTurnKey,
} from '../../utils/verdictSession'
import { ResultsDisplay, ResultsSectionHeader, VerdictPanel } from '../comparison'
import { ErrorBoundary } from '../shared'

/** Breakout animation phase type */
type BreakoutPhase = 'idle' | 'fading-out' | 'hidden' | 'fading-in'

export interface ResultsAreaProps {
  // Data
  conversations: ModelConversation[]
  closedCards: Set<string>
  allModels: Model[]
  activeResultTabs: ActiveResultTabs

  // Processing state
  modelProcessingStates: Record<string, boolean>
  modelErrorStates: Record<string, boolean>
  breakoutPhase: BreakoutPhase
  /** True while a comparison request is in flight (model-tab auto-focus). */
  isComparisonLoading?: boolean

  // UI state
  isScrollLocked: boolean
  showExportMenu: boolean
  isMobileLayout: boolean
  /** When true, disables all result action buttons (not model tabs or formatted/raw tabs) */
  isTutorialActive?: boolean

  // Refs
  exportMenuRef: React.RefObject<HTMLDivElement>

  // Handlers
  onToggleScrollLock: () => void
  onToggleExportMenu: () => void
  onExport: (format: ExportFormat) => Promise<void>
  onShare?: () => void
  isSharing?: boolean
  canShare?: boolean
  onShowAllResults: () => void
  onScreenshot: (modelId: string) => void
  onCopyResponse: (modelId: string) => void
  onCloseCard: (modelId: string) => void
  onSwitchTab: (modelId: string, tab: ResultTab) => void
  onBreakout: (modelId: string) => void
  onHideOthers: (modelId: string) => void
  onCopyMessage: (modelId: string, messageId: string, content: string) => void
  streamingReasoningByModel?: Record<string, string>
  streamAnswerStartedByModel?: Record<string, boolean>
  /** Mobile capability demo: draw attention to model switcher tabs */
  highlightMobileCapabilityDemoModelTabs?: boolean
  onDismissMobileCapabilityDemoModelTabsHighlight?: () => void
  /** Bumps each time guided tutorial begins (resets mobile swipe hint between sessions). */
  tutorialSwipeHintNonce?: number
  /** Bumps when a capability-demo comparison finishes with tabbed multi-model results (Try a comparison). */
  capabilitySwipeHintNonce?: number
  /** Open Help Me Choose, optionally scrolled to a category */
  onOpenHelpMeChoose?: (options?: { scrollToCategoryId?: string }) => void
  webSearchEnabled?: boolean
  /** Signed-in history id. Local timestamp ids are ignored. */
  verdictAuthenticated?: boolean
  verdictServerConversationId?: string | number | null
  /** Stream token for an anonymous vote. Ignored while the verdict flag is off. */
  verdictToken?: string | null
  /** Delay before a pick is written. Tests use 0. */
  verdictSaveDelayMs?: number
  verdictCategory?: string | null
  verdictCategorySource?: string | null
  verdictCategoryConfidence?: number | null
}

export function ResultsArea({
  // Data
  conversations,
  closedCards,
  allModels,
  activeResultTabs,

  // Processing state
  modelProcessingStates,
  modelErrorStates,
  breakoutPhase,
  isComparisonLoading = false,

  // UI state
  isScrollLocked,
  showExportMenu,
  isMobileLayout,
  isTutorialActive = false,

  // Refs
  exportMenuRef,

  // Handlers - Note: Types updated to match underlying component requirements
  onToggleScrollLock,
  onToggleExportMenu,
  onExport,
  onShare,
  isSharing = false,
  canShare = true,
  onShowAllResults,
  onScreenshot,
  onCopyResponse,
  onCloseCard,
  onSwitchTab,
  onBreakout,
  onHideOthers,
  onCopyMessage,
  streamingReasoningByModel = {},
  streamAnswerStartedByModel = {},
  highlightMobileCapabilityDemoModelTabs = false,
  onDismissMobileCapabilityDemoModelTabsHighlight,
  tutorialSwipeHintNonce = 0,
  capabilitySwipeHintNonce = 0,
  onOpenHelpMeChoose,
  webSearchEnabled = false,
  verdictAuthenticated = false,
  verdictServerConversationId = null,
  verdictToken = null,
  verdictSaveDelayMs,
  verdictCategory = null,
  verdictCategorySource = null,
  verdictCategoryConfidence = null,
}: ResultsAreaProps) {
  const verdictEnabled = isVerdictPanelEnabled()
  const finished = comparisonFinishedForVerdict(
    conversations,
    modelProcessingStates,
    isComparisonLoading
  )
  const successIds = useMemo(
    () => successfulVerdictModelIds(conversations, modelErrorStates),
    [conversations, modelErrorStates]
  )
  const showVerdictControls = verdictControlsVisible({
    enabled: verdictEnabled,
    tutorialActive: isTutorialActive,
    finished,
    successCount: successIds.length,
  })
  const turnKey = useMemo(() => verdictTurnKey(conversations), [conversations])
  const [verdictExpanded, setVerdictExpanded] = useState(false)
  const [categoryOverride, setCategoryOverride] = useState<VerdictCategoryRecord | null>(null)
  useEffect(() => {
    setCategoryOverride(null)
  }, [turnKey])
  const onVerdictCategory = useCallback((record: VerdictCategoryRecord) => {
    setCategoryOverride(record)
  }, [])
  const shownCategory = categoryOverride?.category ?? verdictCategory
  const shownSource = categoryOverride?.category_source ?? verdictCategorySource
  const shownConfidence = categoryOverride?.category_confidence ?? verdictCategoryConfidence
  const verdictConversationId = verdictAuthenticated
    ? parseServerConversationId(verdictServerConversationId)
    : null
  const prevTurnKey = useRef(turnKey)
  const { favoriteModelId, toggleFavorite: toggleFavoriteModel } = useVerdictPersistence({
    persist: verdictEnabled,
    conversations,
    turnKey,
    isAuthenticated: verdictAuthenticated,
    serverConversationId: verdictServerConversationId,
    verdictToken,
    debounceMs: verdictSaveDelayMs,
  })

  useEffect(() => {
    if (prevTurnKey.current === turnKey) return
    prevTurnKey.current = turnKey
    setVerdictExpanded(false)
  }, [turnKey])

  useEffect(() => {
    if (!showVerdictControls) setVerdictExpanded(false)
  }, [showVerdictControls])

  const favoriteModelName = favoriteModelId
    ? modelDisplayLabel(
        favoriteModelId,
        allModels,
        conversations.find(conversation => conversation.modelId === favoriteModelId)?.modelName
      )
    : null

  const scrollToResultCards = useCallback(() => {
    const reduced =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const target = document.querySelector('.results-display-host .result-card, .result-card')
    target?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' })
  }, [])

  const toggleVerdict = useCallback(() => {
    setVerdictExpanded(expanded => !expanded)
  }, [])

  const onToggleFavorite = useCallback(
    (modelId: string) => {
      toggleFavoriteModel(modelId)
      setVerdictExpanded(false)
    },
    [toggleFavoriteModel]
  )

  const favoriteModelIds = useMemo(
    () => (showVerdictControls ? new Set(successIds) : new Set<string>()),
    [showVerdictControls, successIds]
  )
  const showVerdictPanel = showVerdictControls && favoriteModelId != null

  return (
    <ErrorBoundary>
      <>
        <section className="results-section">
          <ResultsSectionHeader
            conversationsCount={conversations.length}
            isScrollLocked={isScrollLocked}
            onToggleScrollLock={onToggleScrollLock}
            showExportMenu={showExportMenu}
            onToggleExportMenu={onToggleExportMenu}
            exportMenuRef={exportMenuRef}
            onExport={onExport}
            onShare={onShare}
            isSharing={isSharing}
            canShare={canShare}
            closedCardsCount={closedCards.size}
            onShowAllResults={onShowAllResults}
            isMobileLayout={isMobileLayout}
            isTutorialActive={isTutorialActive}
          />

          <div className="results-display-host">
            <ResultsDisplay
              conversations={conversations}
              closedCards={closedCards}
              allModels={allModels}
              activeResultTabs={activeResultTabs}
              modelProcessingStates={modelProcessingStates}
              modelErrorStates={modelErrorStates}
              breakoutPhase={breakoutPhase}
              isComparisonLoading={isComparisonLoading}
              onScreenshot={onScreenshot}
              onCopyResponse={onCopyResponse}
              onCloseCard={onCloseCard}
              onSwitchTab={onSwitchTab}
              onBreakout={onBreakout}
              onHideOthers={onHideOthers}
              onCopyMessage={onCopyMessage}
              isTutorialActive={isTutorialActive}
              streamingReasoningByModel={streamingReasoningByModel}
              streamAnswerStartedByModel={streamAnswerStartedByModel}
              highlightMobileCapabilityDemoModelTabs={highlightMobileCapabilityDemoModelTabs}
              onDismissMobileCapabilityDemoModelTabsHighlight={
                onDismissMobileCapabilityDemoModelTabsHighlight
              }
              tutorialSwipeHintNonce={tutorialSwipeHintNonce}
              capabilitySwipeHintNonce={capabilitySwipeHintNonce}
              webSearchEnabled={webSearchEnabled}
              favoriteModelIds={favoriteModelIds}
              favoriteModelId={showVerdictControls ? favoriteModelId : null}
              onToggleFavorite={showVerdictControls ? onToggleFavorite : undefined}
            />
          </div>
        </section>

        {showVerdictPanel ? (
          <VerdictPanel
            expanded={verdictExpanded}
            onToggle={toggleVerdict}
            conversations={conversations}
            allModels={allModels}
            modelErrorStates={modelErrorStates}
            favoriteModelName={favoriteModelName}
            onPickFavorite={scrollToResultCards}
            onOpenHelpMeChoose={onOpenHelpMeChoose}
            verdictCategory={shownCategory}
            verdictCategorySource={shownSource}
            verdictCategoryConfidence={shownConfidence}
            verdictConversationId={verdictConversationId}
            onVerdictCategory={onVerdictCategory}
          />
        ) : null}
      </>
    </ErrorBoundary>
  )
}
