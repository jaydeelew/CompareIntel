import { lazy, Suspense, useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { flushSync } from 'react-dom'
import { Link, useNavigate, useLocation } from 'react-router'

import '../styles/hero.css'
import '../styles/models.css'
import '../styles/results.css'

import { ExtensionSignedInBanner } from '../components/auth/ExtensionSignedInBanner'
import {
  type AttachedFile,
  type StoredAttachedFile,
  CreditsInfoModal,
  CREDITS_MESSAGE,
} from '../components/comparison'
import { Navigation, MockModeBanner } from '../components/layout'
import { ComparisonPageContent, ModalManager } from '../components/main-page'
import { DoneSelectingCard } from '../components/shared'
import {
  isTutorialSelectionAckLocked,
  lockTutorialSelectionAck,
} from '../components/tutorial/useDeferredTutorialSelectionAdvance'
import {
  getCreditAllocation,
  getDailyCreditLimit,
  OVERAGE_USD_PER_CREDIT,
} from '../config/constants'
import { useAuth } from '../contexts/AuthContext'
import {
  CAPABILITY_DEMO_PRESETS,
  CAPABILITY_DEMO_SUBMIT_DELAY_MS,
  pickTwoDemoModels,
} from '../data/capabilityDemoPresets'
import {
  buildTutorialRuntimeStepSequence,
  buildTutorialVisibleStepOrder,
  filterModelsForTutorialStep,
  isProviderPickerTutorialStep,
  resolveStarterModelEntries,
  resolveTutorialProviderNamesForStep,
  tutorialUsesSplitModelSteps,
} from '../data/tutorialStepPlan'
import {
  useConversationHistory,
  useBrowserFingerprint,
  useRateLimitStatus,
  useModelSelection,
  useModelComparison,
  useResponsive,
  useFileHandling,
  useConversationManager,
  useCreditWarningManager,
  useComparisonStreaming,
  useScrollManagement,
  useExport,
  useShareComparison,
  useModelManagement,
  useScreenshotCopy,
  useDoneSelectingCard,
  useCreditsRemaining,
  useTokenReload,
  useAuthStateEffects,
  usePersistedComposerAdvancedSettings,
  useAuthModals,
  useAuthIntentEffects,
  useBreakoutConversation,
  useExtensionAuthEffects,
  useExtensionHandoff,
  useGeolocation,
  useTutorialComplete,
  useSavedSelectionsComplete,
  useMainPageEffects,
  useDefaultTestComparison,
  usePerModeModelSelection,
  ANONYMOUS_STARTER_SYSTEM_KEY,
  isStarterSelectionDismissed,
  markStarterSelectionDismissed,
  clearStarterSelectionDismissed,
} from '../hooks'
import type { TutorialStep } from '../hooks/useTutorial'
import { ApiError, isCancellationError } from '../services/api/errors'
import { getRateLimitStatus, resetRateLimit } from '../services/compareService'
import { getCreditBalance, getSpendableCreditsRemaining } from '../services/creditService'
import type { CreditBalance } from '../services/creditService'
import { getAvailableModels } from '../services/modelsService'
import {
  createModelId,
  type ModelsByProvider,
  type ResultTab,
  type ActiveResultTabs,
} from '../types'
import { generateBrowserFingerprint } from '../utils'
import {
  contentSkipsPromptAlign,
  scrollContentToLatestUserPrompt,
} from '../utils/alignLatestUserPrompt'
import { removePlaceholderFromInput } from '../utils/attachmentInputUtils'
import { BILLING_UPDATED_EVENT } from '../utils/billingSync'
import { UNVERIFIED_EMAIL_COMPARISON_ERROR } from '../utils/comparisonValidation'
import { loadLocalConversationRecord } from '../utils/conversationAttachmentStore'
import { isErrorMessage } from '../utils/error'
import {
  getAllKnownAspectRatios,
  getAllKnownImageSizes,
  getDefaultCompatibleConfig,
  getIncompatibleModelsForConfig,
  getSupportedAspectRatiosForModels,
  getSupportedImageSizesForModels,
  hasCommonImageConfig,
} from '../utils/imageConfigValidation'
import logger from '../utils/logger'
import { inferModelModeForLoadedModels } from '../utils/modelModeInference'
import { isModelIdSelectableForUser } from '../utils/modelTierAccess'
import { splitModelIdsByMode } from '../utils/perModeModelSelection'
import { filterKnownModelIds, parseModelsQueryParam } from '../utils/preselectModelsFromQuery'
import { partitionConversationModels } from '../utils/retiredConversationModels'
import {
  saveSessionState,
  onSaveStateEvent,
  type PersistedSessionState,
} from '../utils/sessionState'
import {
  getProvidersForModelIds,
  resolveStarterSelectionModelIds,
} from '../utils/starterSelectionModels'
import {
  applyTextComposerAdvancedSettings,
  getMaxOutputTokensCapForModels,
} from '../utils/textComposerAdvancedRestore'
import { isReverseProviderExpandHandoff } from '../utils/tutorialProviderExpandHandoff'
import {
  filterModelsByProviderToImage,
  filterModelsByProviderToText,
  getModelNames,
  modelSupportsImageGeneration,
  modelSupportsVision,
} from '../utils/visionModels'

const TutorialManagerLazy = lazy(() =>
  import('../components/tutorial/TutorialManager').then(m => ({ default: m.TutorialManager }))
)
const MobileTutorialProviderRevealBridge = lazy(() =>
  import('../components/tutorial/MobileTutorialProviderRevealBridge').then(m => ({
    default: m.MobileTutorialProviderRevealBridge,
  }))
)

export function MainPage() {
  const { isAuthenticated, user, refreshUser, refreshToken, isLoading: authLoading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const currentView = 'main'

  const { browserFingerprint, setBrowserFingerprint } = useBrowserFingerprint()
  const { setUsageCount, fetchRateLimitStatus } = useRateLimitStatus({
    isAuthenticated,
    browserFingerprint,
  })
  const modelSelectionHook = useModelSelection({ isAuthenticated, user })
  const {
    selectedModels,
    setSelectedModels,
    originalSelectedModels,
    setOriginalSelectedModels,
    maxModelsLimit,
  } = modelSelectionHook

  // Note: Saved selections hook is called later (after useModelManagement)
  // to have access to all required dependencies

  const [accurateInputTokens, setAccurateInputTokens] = useState<number | null>(null)
  const [attachedFiles, setAttachedFiles] = useState<(AttachedFile | StoredAttachedFile)[]>([])
  const [webSearchMode, setWebSearchMode] =
    useState<import('../types/webSearch').WebSearchMode>('auto')
  const webSearchEnabled = webSearchMode !== 'off'
  const setWebSearchEnabled = (enabled: boolean) => setWebSearchMode(enabled ? 'auto' : 'off')
  const [conversationWebSearchMode, setConversationWebSearchMode] = useState<
    import('../types/webSearch').WebSearchMode | null
  >(null)
  const conversationWebSearchEnabled =
    conversationWebSearchMode == null ? null : conversationWebSearchMode !== 'off'
  const setConversationWebSearchEnabled = (enabled: boolean | null) =>
    setConversationWebSearchMode(enabled == null ? null : enabled ? 'auto' : 'off')
  const [temperature, setTemperature] = useState(0.7) // 0.0-2.0, controls response randomness
  const [topP, setTopP] = useState(1) // 0.0-1.0, nucleus sampling
  const [maxTokens, setMaxTokens] = useState<number | null>(null) // cap on output length
  const [reasoningEffort, setReasoningEffort] = useState<
    import('../utils/reasoningEffort').UserReasoningEffort | null
  >(null)
  const [defaultSelectionOverridden, setDefaultSelectionOverridden] = useState(() =>
    isStarterSelectionDismissed()
  )
  const [visionNoticeMessage, setVisionNoticeMessage] = useState<string | null>(null)
  const [modelMode, setModelMode] = useState<'text' | 'image'>('text')
  const [aspectRatio, setAspectRatio] = useState('1:1')
  const [imageSize, setImageSize] = useState('1K')
  const [imageConfigConflict, setImageConfigConflict] = useState<{
    conflictType:
      'advanced-setting-change' | 'model-add' | 'no-common-config' | 'auto-adjusted' | null
    settingKind?: 'aspect_ratio' | 'image_size'
    incompatibleModelIds: string[]
    previousAspectRatio?: string
    previousImageSize?: string
    /** Full image model selection (for modal copy when not identical to incompatibleModelIds) */
    allImageModelIds?: string[]
  }>({ conflictType: null, incompatibleModelIds: [] })
  /** After user dismisses "no common config", do not reopen until selection changes */
  const imageConflictImpossibleDismissedKeyRef = useRef<string | null>(null)
  const clearAllModeCachesRef = useRef<() => void>(() => {})

  const { userLocation } = useGeolocation({ isAuthenticated, user })

  /** Avoids re-running fingerprint + models init on every /auth/me object identity change. */
  const authBillingInitKey = useMemo(() => {
    if (!isAuthenticated || !user) return ''
    return [
      user.id,
      user.subscription_tier,
      user.monthly_credits_allocated ?? '',
      user.billing_period_start ?? '',
    ].join('|')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- billing primitives only; omit `user` object to avoid refreshUser() identity churn
  }, [
    isAuthenticated,
    user?.id,
    user?.subscription_tier,
    user?.monthly_credits_allocated,
    user?.billing_period_start,
  ])

  const { expandFiles, extractFileContentForStorage, getAttachedImagesForApi } = useFileHandling()

  const comparisonHook = useModelComparison()
  const {
    input,
    setInput,
    isLoading,
    setIsLoading,
    error,
    setError,
    response,
    setResponse,
    setProcessingTime,
    conversations,
    setConversations,
    clearStreamingReasoningUi,
    setStreamingReasoningByModel,
    setStreamAnswerStartedByModel,
    searchStatusByModel,
    setSearchStatusByModel,
    searchMetadataByModel,
    setSearchMetadataByModel,
    effectiveStreamingReasoningByModel,
    streamAnswerStartedByModel,
    isFollowUpMode,
    setIsFollowUpMode,
    closedCards,
    setClosedCards,
    activeResultTabs,
    setActiveResultTabs,
    currentAbortController,
    setCurrentAbortController,
    userCancelledRef,
    hasScrolledToResultsRef,
    lastAlignedRoundRef,
    autoScrollPausedRef,
    scrollListenersRef,
    userInteractingRef,
    lastScrollTopRef,
    isScrollLocked,
    setIsScrollLocked,
    isScrollLockedRef,
    syncingFromElementRef,
    lastSyncTimeRef,
    getFirstUserMessage,
  } = comparisonHook

  const streamAnswerStarted = useMemo(
    () => Object.values(streamAnswerStartedByModel).some(Boolean),
    [streamAnswerStartedByModel]
  )

  const effectiveWebSearchMode = useMemo(
    () =>
      isFollowUpMode && conversationWebSearchMode !== null
        ? conversationWebSearchMode
        : webSearchMode,
    [isFollowUpMode, conversationWebSearchMode, webSearchMode]
  )
  const effectiveWebSearchEnabled = effectiveWebSearchMode !== 'off'

  useEffect(() => {
    if (isFollowUpMode && conversationWebSearchMode === null) {
      setConversationWebSearchMode(webSearchMode)
    }
  }, [isFollowUpMode, conversationWebSearchMode, webSearchMode])

  const setInputRef = useRef(setInput)
  setInputRef.current = setInput

  const onRemoveAttachedImages = useCallback(() => {
    const imageFiles = attachedFiles.filter(
      (f): f is AttachedFile => 'base64Data' in f && !!f.base64Data
    )
    if (imageFiles.length === 0) return
    const remaining = attachedFiles.filter(
      f => !('base64Data' in f && (f as AttachedFile).base64Data)
    )
    setAttachedFiles(remaining)
    setVisionNoticeMessage(null)
    setVisionNoticeMessage(null)
    setVisionNoticeMessage(null)
    setInput((prev: string) => {
      let next = prev
      for (const f of imageFiles) {
        next = removePlaceholderFromInput(next, f.placeholder)
      }
      return next.trim()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setInput from useState is stable
  }, [attachedFiles, setAttachedFiles])

  const selectedModelsGridRef = useRef<HTMLDivElement>(null)
  const scrolledToTopRef = useRef<Set<string>>(new Set())
  const shouldScrollToTopAfterFormattingRef = useRef<boolean>(false)
  const lastSubmittedInputRef = useRef<string>('')
  const [modelsByProvider, setModelsByProvider] = useState<ModelsByProvider>({})
  const [isLoadingModels, setIsLoadingModels] = useState(true)
  // Track previous auth state to skip cache when auth changes (e.g., after login/registration)
  const prevIsAuthenticatedRef = useRef<boolean | null>(null)

  const refetchModels = useCallback(
    (forceSkipCache = false) => {
      setIsLoadingModels(true)
      if (forceSkipCache) {
        setError(null)
      }
      const authStateChanged =
        prevIsAuthenticatedRef.current !== null &&
        prevIsAuthenticatedRef.current !== isAuthenticated
      const skipCache = forceSkipCache || authStateChanged
      const doFetch = async () => {
        try {
          const data = await getAvailableModels(skipCache)
          if (data.models_by_provider && Object.keys(data.models_by_provider).length > 0) {
            setModelsByProvider(data.models_by_provider)
            setError(null)
          } else {
            logger.error('No models_by_provider data received')
            setError('No model data received from server')
          }
        } catch (err) {
          if (isCancellationError(err)) return
          const msg = err instanceof Error ? err.message : String(err)
          logger.error('Failed to fetch models:', msg)
          setError(`Failed to fetch models: ${msg}`)
        } finally {
          setIsLoadingModels(false)
          prevIsAuthenticatedRef.current = isAuthenticated
        }
      }
      doFetch()
    },
    [isAuthenticated, setError, setModelsByProvider]
  )
  const fetchModelsRef = useRef(refetchModels)
  fetchModelsRef.current = refetchModels

  const appliedModelsQueryRef = useRef(false)
  useEffect(() => {
    if (appliedModelsQueryRef.current) return
    const requested = parseModelsQueryParam(location.search)
    if (requested.length === 0) {
      appliedModelsQueryRef.current = true
      return
    }
    if (Object.keys(modelsByProvider).length === 0) return
    const known = filterKnownModelIds(requested, modelsByProvider).slice(0, maxModelsLimit)
    if (known.length > 0) {
      setSelectedModels(known)
      setOriginalSelectedModels(known)
    }
    appliedModelsQueryRef.current = true
  }, [
    location.search,
    maxModelsLimit,
    modelsByProvider,
    setOriginalSelectedModels,
    setSelectedModels,
  ])
  const [, setUserMessageTimestamp] = useState<string>('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const {
    isTouchDevice,
    isWideLayout,
    isMobileLayout,
    isCapabilityIconRowLayout,
    useModalForTooltips,
  } = useResponsive()
  const modelsSectionRef = useRef<HTMLDivElement>(null)
  const [isAnimatingButton, setIsAnimatingButton] = useState(false)
  const [isAnimatingTextarea, setIsAnimatingTextarea] = useState(false)
  const [capabilityDemoComposerPause, setCapabilityDemoComposerPause] = useState(false)
  const capabilityDemoSubmitTimeoutRef = useRef<ReturnType<typeof window.setTimeout> | null>(null)
  const capabilityDemoScheduledPromptRef = useRef<string | null>(null)
  // Model ids the capability demo just applied. Matching selections must not
  // dismiss Starter Selection; a later user edit clears this.
  const demoOverrideKeyRef = useRef<string | null>(null)
  // Set only when the user clears the selection themselves. A demo must not.
  const userDismissedStarterRef = useRef(false)
  const capabilityDemoWantTabsAttentionAfterThisRunRef = useRef(false)
  const capabilityDemoComparisonLoadingSeenRef = useRef(false)
  const prevIsLoadingForCapabilityDemoTabsRef = useRef(isLoading)
  const animationTimeoutRef = useRef<number | null>(null)
  const [isModelsHidden, setIsModelsHidden] = useState(false)
  const [hidePremiumModels, setHidePremiumModels] = useState(false)
  const [highlightMobileCapabilityDemoModelTabs, setHighlightMobileCapabilityDemoModelTabs] =
    useState(false)
  const [capabilityDemoTabsAttentionEpoch, setCapabilityDemoTabsAttentionEpoch] = useState(0)
  const [capabilitySwipeHintNonce, setCapabilitySwipeHintNonce] = useState(0)
  const [showCreditsInfoModal, setShowCreditsInfoModal] = useState(false)
  const [disabledButtonInfo, setDisabledButtonInfo] = useState<{
    button: 'collapse-all' | 'clear-all' | null
    message: string
  }>({ button: null, message: '' })
  const [disabledModelModalInfo, setDisabledModelModalInfo] = useState<{
    userTier: 'unregistered' | 'free'
    modelTierAccess: 'free' | 'paid'
    modelName?: string
  } | null>(null)
  const [modelTypeConflictType, setModelTypeConflictType] = useState<
    'text-to-image' | 'image-to-text' | null
  >(null)
  const [modelErrors, setModelErrors] = useState<{ [key: string]: boolean }>({})
  const [anonymousCreditsRemaining, setAnonymousCreditsRemaining] = useState<number | null>(null)
  const [creditBalance, setCreditBalance] = useState<CreditBalance | null>(null)
  const {
    creditWarningMessage,
    setCreditWarningMessage,
    creditWarningType,
    setCreditWarningType,
    creditWarningDismissible,
    setCreditWarningDismissible,
    creditWarningMessageRef,
    getCreditWarningMessage,
    isLowCreditWarningDismissed,
    dismissLowCreditWarning,
    isOverageActiveDismissed,
    dismissOverageActive,
  } = useCreditWarningManager()

  const { creditsRemaining } = useCreditsRemaining({
    isAuthenticated,
    user,
    creditBalance,
    anonymousCreditsRemaining,
    isFollowUpMode,
    setIsFollowUpMode,
  })

  const [, setAlreadyBrokenOutModels] = useState<Set<string>>(new Set())

  const { showExportMenu, setShowExportMenu, exportMenuRef, handleExport } = useExport({
    conversations,
    modelsByProvider,
    responseMetadata: response?.metadata,
    input,
    getFirstUserMessage,
  })

  const { isSharing, canShare, handleShare } = useShareComparison({
    conversations,
    modelsByProvider,
    input,
    getFirstUserMessage,
    isComparisonLoading: isLoading,
  })

  const {
    openDropdowns,
    setOpenDropdowns,
    toggleDropdown,
    collapseAllDropdowns,
    toggleAllForProvider,
    handleModelToggle,
    handleApplyRecommendation,
  } = useModelManagement({
    selectedModels,
    setSelectedModels,
    originalSelectedModels,
    maxModelsLimit,
    modelsByProvider,
    isAuthenticated,
    user,
    isFollowUpMode,
    error,
    setError,
    accurateInputTokens,
    onDeselectToEmpty: () => {
      userDismissedStarterRef.current = true
      setDefaultSelectionOverridden(true)
      markStarterSelectionDismissed()
    },
    hidePremiumModels,
  })

  const switchResultTab = useCallback(
    (modelId: string, tab: ResultTab) => {
      setActiveResultTabs((prev: ActiveResultTabs) => ({
        ...prev,
        [modelId]: tab,
      }))
    },
    [setActiveResultTabs]
  )

  const { handleScreenshot, handleCopyResponse, handleCopyMessage } = useScreenshotCopy({
    conversations,
    activeResultTabs,
    switchResultTab,
  })

  // Combined tutorial hook (replaces useTutorial + useTutorialEffects)
  const {
    tutorialState,
    startTutorial,
    skipTutorial,
    completeStep,
    resetTutorial: _resetTutorial,
    showWelcomeModal,
    setShowWelcomeModal,
    tutorialHasCompletedComparison,
    setTutorialHasCompletedComparison,
    tutorialHasBreakout,
    setTutorialHasBreakout,
    tutorialHasSavedSelection,
    setTutorialHasSavedSelection,
    followUpSubmitStarted,
  } = useTutorialComplete({
    currentView,
    locationPathname: location.pathname,
    conversations,
    isLoading,
    isFollowUpMode,
    isAuthenticated,
    authLoading,
  })

  const prevTutorialActiveForSwipeHintRef = useRef(false)
  const [tutorialSwipeHintNonce, setTutorialSwipeHintNonce] = useState(0)

  useEffect(() => {
    if (tutorialState.isActive && !prevTutorialActiveForSwipeHintRef.current) {
      setTutorialSwipeHintNonce(n => n + 1)
    }
    prevTutorialActiveForSwipeHintRef.current = tutorialState.isActive
  }, [tutorialState.isActive])

  const prevTutorialStepForSelectionRef = useRef<TutorialStep | null>(null)
  useEffect(() => {
    const step = tutorialState.currentStep
    const prevStep = prevTutorialStepForSelectionRef.current
    prevTutorialStepForSelectionRef.current = step

    if (!tutorialState.isActive) return

    if ((step === 'select-models' || step === 'select-starter-model-1') && prevStep !== step) {
      setSelectedModels([])
      setOriginalSelectedModels([])
      clearAllModeCachesRef.current()
      setDefaultSelectionOverridden(true)
    }
  }, [
    tutorialState.isActive,
    tutorialState.currentStep,
    setSelectedModels,
    setOriginalSelectedModels,
  ])

  /** Once the welcome modal was shown, Navigation can tell “Start” dismiss from “never shown”. */
  const welcomeModalEverShownRef = useRef(false)
  if (showWelcomeModal && !isAuthenticated) {
    welcomeModalEverShownRef.current = true
  }
  const [welcomeSkipFoldNonce, setWelcomeSkipFoldNonce] = useState(0)

  // Trial modal state (not part of tutorial)
  const [showTrialWelcomeModal, setShowTrialWelcomeModal] = useState(false)
  const [pendingTrialModalAfterVerification, setPendingTrialModalAfterVerification] =
    useState(false)
  const verificationCompletedAtRef = useRef<number | null>(null)

  const [modelsDropdownOpen, setModelsDropdownOpen] = useState<
    'help-me-choose' | 'advanced' | null
  >(null)
  /** When set, Help me choose scrolls this category into view horizontally after open */
  const [helpMeChooseScrollCategoryId, setHelpMeChooseScrollCategoryId] = useState<string | null>(
    null
  )

  const clearHelpMeChooseScrollCategory = useCallback(() => {
    setHelpMeChooseScrollCategoryId(null)
  }, [])

  const openHelpMeChoose = useCallback((options?: { scrollToCategoryId?: string }) => {
    setHelpMeChooseScrollCategoryId(options?.scrollToCategoryId ?? null)
    setIsModelsHidden(false)
    setModelsDropdownOpen('help-me-choose')
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        modelsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    })
  }, [])

  const handleModelsDropdownChange = useCallback((open: 'help-me-choose' | 'advanced' | null) => {
    setModelsDropdownOpen(open)
  }, [])

  useEffect(() => {
    if (modelsDropdownOpen !== 'help-me-choose') {
      setHelpMeChooseScrollCategoryId(null)
    }
  }, [modelsDropdownOpen])

  const allModelsFlatForComposer = useMemo(
    () => Object.values(modelsByProvider).flat(),
    [modelsByProvider]
  )

  // Follow-ups never target a model that has left the catalog. History load and
  // breakout set this directly; this effect also covers a catalog that arrives
  // later and any restore path that copied stored ids into the selection.
  useEffect(() => {
    if (!isFollowUpMode) return
    const selectedPartition = partitionConversationModels(selectedModels, modelsByProvider)
    const originalPartition = partitionConversationModels(originalSelectedModels, modelsByProvider)
    if (!selectedPartition.catalogReady) return
    if (selectedPartition.removed.length > 0) {
      setSelectedModels(selectedPartition.available)
    }
    if (originalPartition.removed.length > 0) {
      setOriginalSelectedModels(originalPartition.available)
    }
  }, [
    isFollowUpMode,
    modelsByProvider,
    originalSelectedModels,
    selectedModels,
    setOriginalSelectedModels,
    setSelectedModels,
  ])

  const followUpUnavailable = useMemo(() => {
    if (!isFollowUpMode || conversations.length === 0) return false
    const partition = partitionConversationModels(
      conversations.map(conversation => String(conversation.modelId)),
      modelsByProvider
    )
    return partition.catalogReady && partition.available.length === 0
  }, [conversations, isFollowUpMode, modelsByProvider])

  const carouselProviders = useMemo(
    () =>
      Object.entries(modelsByProvider)
        .filter(([, models]) => models.length > 0)
        .map(([provider]) => provider),
    [modelsByProvider]
  )

  const handleCarouselProviderClick = useCallback(
    (provider: string) => {
      const textProviders = filterModelsByProviderToText(modelsByProvider)
      const imageProviders = filterModelsByProviderToImage(modelsByProvider)
      const hasText = provider in textProviders
      const hasImage = provider in imageProviders

      if (hasImage && !hasText) {
        setDefaultSelectionOverridden(true)
        setModelMode('image')
      } else if (hasText && !hasImage) {
        setDefaultSelectionOverridden(true)
        setModelMode('text')
      }

      setIsModelsHidden(false)
      setOpenDropdowns(new Set([provider]))

      // The provider dropdowns are conditionally rendered (hidden when isModelsHidden
      // is true). After toggling the state, React needs to commit the render and the
      // browser needs to layout before the element exists in the DOM. Poll until it
      // appears, then scroll.
      let attempts = 0
      const tryScroll = () => {
        const el = document.querySelector(`.provider-dropdown[data-provider-name="${provider}"]`)
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' })
          return
        }
        attempts++
        if (attempts < 20) {
          setTimeout(tryScroll, 50)
        }
      }
      setTimeout(tryScroll, 60)
    },
    [setIsModelsHidden, setOpenDropdowns, modelsByProvider]
  )

  // Combined saved selections hook (replaces useSavedModelSelections + useSavedSelectionManager)
  const {
    savedSelections: savedModelSelections,
    deleteSelection: deleteModelSelection,
    setDefaultSelection,
    getDefaultSelection,
    canSaveMore: canSaveMoreSelections,
    maxSelections: maxSavedSelections,
    handleSaveSelection: handleSaveModelSelection,
    handleLoadSelection: handleLoadModelSelection,
    saveSelection: rawSaveSelection,
    patchSelection,
    getDefaultSelectionId,
  } = useSavedSelectionsComplete(
    {
      userId: user?.id,
      tier: user?.subscription_tier ?? 'unregistered',
      user,
      selectedModels,
      modelsByProvider,
      maxModelsLimit,
      response,
      conversations,
      onSelectionSaved: () => {
        if (tutorialState.currentStep === 'save-selection') {
          setTutorialHasSavedSelection(true)
        }
      },
      modelMode,
      temperature,
      topP,
      maxTokens,
      reasoningEffort,
      allModels: allModelsFlatForComposer,
      aspectRatio,
      imageSize,
    },
    {
      setSelectedModels,
      setOpenDropdowns,
      setConversations,
      setResponse,
      setDefaultSelectionOverridden,
      setModelMode,
      setTemperature,
      setTopP,
      setMaxTokens,
      setReasoningEffort,
      setAspectRatio,
      setImageSize,
    }
  )

  // Default "Starter Selection" for anonymous visitors
  useDefaultTestComparison({
    userId: user?.id,
    tier: user?.subscription_tier ?? 'unregistered',
    selectedModels,
    modelMode,
    modelsByProvider,
    modelsLoaded: !isLoadingModels && Object.keys(modelsByProvider).length > 0,
    isAuthenticated,
    savedSelections: savedModelSelections,
    canSaveMore: canSaveMoreSelections,
    maxSelections: maxSavedSelections,
    saveSelection: (name, modelIds, options) =>
      rawSaveSelection(name, modelIds, undefined, undefined, options),
    patchSelection,
    handleLoadSelection: handleLoadModelSelection,
    setDefaultSelection,
    getDefaultSelectionId,
    tutorialIsActive: tutorialState.isActive,
  })

  const isUntouchedStarterSelection = useMemo(() => {
    const starter = savedModelSelections.find(sel => sel.systemKey === ANONYMOUS_STARTER_SYSTEM_KEY)
    if (!starter || selectedModels.length !== starter.modelIds.length) return false
    return starter.modelIds.every(id => selectedModels.includes(id))
  }, [savedModelSelections, selectedModels])

  const {
    showDoneSelectingCard,
    setShowDoneSelectingCard,
    handleDoneSelecting,
    handleDismissDoneSelecting,
  } = useDoneSelectingCard(
    {
      selectedModelsCount: selectedModels.length,
      selectedModelsSignature: selectedModels.slice().sort().join(','),
      isModelsHidden,
      isFollowUpMode,
      modelsSectionRef,
      tutorialIsActive: tutorialState.isActive,
      suppressDoneSelectingCard:
        (isCapabilityIconRowLayout && capabilityDemoComposerPause) || isUntouchedStarterSelection,
    },
    {
      onCollapseAllDropdowns: collapseAllDropdowns,
      onSetIsModelsHidden: setIsModelsHidden,
      // The handler already scrolled to the top. preventScroll keeps a late focus
      // from jumping to the after-results composer: by 800ms the field may have
      // moved below the results, and the default focus scroll pulls the viewport
      // down so a swipe on the open result misses.
      onFocusTextarea: () => textareaRef.current?.focus({ preventScroll: true }),
    }
  )

  const errorMessageRef = useRef<HTMLDivElement>(null)

  const scrollToCenterElement = useCallback((element: HTMLElement | null) => {
    if (!element) return

    setTimeout(() => {
      const elementRect = element.getBoundingClientRect()
      const elementTop = elementRect.top + window.scrollY
      const elementHeight = elementRect.height
      const windowHeight = window.innerHeight

      const scrollPosition = elementTop - windowHeight / 2 + elementHeight / 2

      window.scrollTo({
        top: Math.max(0, scrollPosition),
        behavior: 'smooth',
      })
    }, 100)
  }, [])

  const handleDeleteActiveConversation = useCallback(() => {
    setIsFollowUpMode(false)
    setInput('')
    setConversations([])
    setResponse(null)
    setClosedCards(new Set())
    setError(null)
    setSelectedModels([])
    setOriginalSelectedModels([])
    clearAllModeCachesRef.current()
    setIsModelsHidden(false)
    setOpenDropdowns(new Set())
    setModelErrors({})
  }, [
    setIsFollowUpMode,
    setInput,
    setConversations,
    setResponse,
    setClosedCards,
    setError,
    setSelectedModels,
    setOriginalSelectedModels,
    setOpenDropdowns,
  ])

  const conversationHistoryHook = useConversationHistory({
    isAuthenticated,
    user,
    authLoading,
    onDeleteActiveConversation: handleDeleteActiveConversation,
  })

  const {
    conversationHistory,
    setConversationHistory,
    isLoadingHistory,
    setIsLoadingHistory,
    historyLimit,
    currentVisibleComparisonId,
    setCurrentVisibleComparisonId,
    showHistoryDropdown,
    setShowHistoryDropdown,
    syncHistoryAfterComparison,
    loadHistoryFromAPI,
    saveConversationToLocalStorage,
    deleteConversation,
    loadHistoryFromLocalStorage,
    toggleConversationSaved,
  } = conversationHistoryHook

  const {
    setupScrollListener,
    cleanupScrollListener,
    justLoadedFromHistoryRef,
    isScrollingToTopFromHistoryRef,
    isPageScrollingRef,
  } = useScrollManagement({
    conversations,
    isLoadingHistory,
    isScrollLocked,
    autoScrollPausedRef,
    scrollListenersRef,
    userInteractingRef,
    lastScrollTopRef,
    isScrollLockedRef,
    syncingFromElementRef,
    lastSyncTimeRef,
  })

  const [activeTabIndex, setActiveTabIndex] = useState<number>(0)

  const visibleConversations = useMemo(() => {
    return conversations.filter(conv => conv && conv.modelId && !closedCards.has(conv.modelId))
  }, [conversations, closedCards])

  const { modelErrorStates, modelProcessingStates } = useMemo(() => {
    const errorStates: Record<string, boolean> = {}
    const processingStates: Record<string, boolean> = {}

    conversations.forEach(conversation => {
      if (!conversation || !conversation.modelId) return

      const latestMessage = conversation.messages[conversation.messages.length - 1]
      const content = latestMessage?.content || ''
      const hasImages = (latestMessage?.images?.length ?? 0) > 0

      const rawModelId =
        selectedModels.find(m => createModelId(m) === conversation.modelId) ??
        originalSelectedModels.find(m => createModelId(m) === conversation.modelId)

      const hasBackendError =
        (rawModelId && modelErrors[rawModelId] === true) ||
        modelErrors[conversation.modelId] === true

      const modelHasCompleted =
        (rawModelId && rawModelId in modelErrors) || conversation.modelId in modelErrors
      const isLoadingDone = !isLoading

      const isEmptyContent =
        content.trim().length === 0 &&
        !hasImages &&
        latestMessage?.type === 'assistant' &&
        (modelHasCompleted || isLoadingDone)

      errorStates[conversation.modelId] = hasBackendError || isEmptyContent
      processingStates[conversation.modelId] = !modelHasCompleted && isLoading
    })

    return { modelErrorStates: errorStates, modelProcessingStates: processingStates }
  }, [conversations, selectedModels, originalSelectedModels, modelErrors, isLoading])

  const attemptFocusTextarea = useCallback(() => {
    if (!isTouchDevice && currentView === 'main' && textareaRef.current) {
      const textarea = textareaRef.current
      const rect = textarea.getBoundingClientRect()
      const isVisible = rect.width > 0 && rect.height > 0
      const isNotDisabled = !textarea.disabled

      if (isVisible && isNotDisabled) {
        const hasBlockingModal = document.querySelector(
          '.tutorial-welcome-backdrop, .tutorial-backdrop, [role="dialog"]'
        )

        if (!hasBlockingModal) {
          textarea.focus()
          return true
        }
      }
    }
    return false
  }, [isTouchDevice, currentView])

  useMainPageEffects({
    error,
    setError,
    errorMessageRef,
    scrollToCenterElement,
    activeTabIndex,
    visibleConversationsLength: visibleConversations.length,
    setActiveTabIndex,
    isTouchDevice,
    isMobileLayout,
    currentView,
    showWelcomeModal,
    tutorialState,
    attemptFocusTextarea,
    showHistoryDropdown,
    setShowHistoryDropdown,
    conversations,
    currentVisibleComparisonId,
    isAuthenticated,
    conversationHistory,
    selectedModels,
    setCurrentVisibleComparisonId,
    isLoading,
    userVerified: user?.is_verified ?? false,
    isFollowUpMode,
    activeResultTabs,
    scrolledToTopRef,
    conversationsForScroll: conversations,
    shouldScrollToTopAfterFormattingRef,
    selectedModelsForScroll: selectedModels,
    streamingReasoningByModel: effectiveStreamingReasoningByModel,
    autoScrollPausedRef,
    input,
  })

  const authModals = useAuthModals({ isAuthenticated, user, authLoading })
  const {
    isAuthModalOpen,
    authModalMode,
    loginEmail,
    showVerificationCodeModal,
    setShowVerificationCodeModal,
    showVerificationSuccessModal,
    setShowVerificationSuccessModal,
    showPasswordReset,
    anonymousMockModeEnabled,
    openLogin,
    openRegister,
    closeAuthModal,
    handlePasswordResetClose,
    openLoginAfterVerificationCode,
    handleVerified,
  } = authModals

  useAuthIntentEffects({ isAuthenticated, authLoading, openLogin, openRegister })

  const { showExtensionSignedInBanner, dismissExtensionSignedInBanner } = useExtensionAuthEffects({
    openLogin,
  })

  const handleExtensionHandoffHydrate = useCallback(
    (hydration: {
      input: string
      selectedModels: string[]
      conversations: typeof conversations
      conversationId: number | null
      isFollowUpMode: boolean
    }) => {
      setInput(hydration.input)
      if (hydration.selectedModels.length > 0) {
        setSelectedModels(hydration.selectedModels)
        setOriginalSelectedModels(hydration.selectedModels)
      }
      setConversations(hydration.conversations)
      setIsFollowUpMode(hydration.isFollowUpMode)
      setIsModelsHidden(hydration.isFollowUpMode)
      setClosedCards(new Set())
      setResponse(null)
      setError(null)
      if (hydration.isFollowUpMode && hydration.conversationId != null) {
        setCurrentVisibleComparisonId(String(hydration.conversationId))
      } else if (!hydration.isFollowUpMode) {
        setCurrentVisibleComparisonId(null)
      }
    },
    [
      setClosedCards,
      setConversations,
      setCurrentVisibleComparisonId,
      setError,
      setInput,
      setIsFollowUpMode,
      setIsModelsHidden,
      setOriginalSelectedModels,
      setResponse,
      setSelectedModels,
    ]
  )

  useExtensionHandoff({
    authLoading,
    isAuthenticated,
    refreshUser,
    onHydrate: handleExtensionHandoffHydrate,
    setBrowserFingerprint,
  })

  const resetUsage = async () => {
    try {
      const currentDisplayedConversations = [...conversations]
      const currentDisplayedComparisonId = currentVisibleComparisonId

      try {
        await resetRateLimit(browserFingerprint || undefined)
        setError(null)

        if (isAuthenticated) {
          setConversationHistory([])
          setConversations(currentDisplayedConversations)
          if (currentDisplayedConversations.length > 0 && currentDisplayedComparisonId) {
            setCurrentVisibleComparisonId(currentDisplayedComparisonId)
          } else {
            setCurrentVisibleComparisonId(null)
          }

          await refreshUser()
        } else {
          setUsageCount(0)
          localStorage.removeItem('compareintel_usage')

          localStorage.removeItem('compareintel_conversation_history')
          const keysToRemove: string[] = []
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i)
            if (key && key.startsWith('compareintel_conversation_')) {
              keysToRemove.push(key)
            }
          }
          keysToRemove.forEach(key => localStorage.removeItem(key))

          setConversationHistory([])
          setConversations(currentDisplayedConversations)
          if (currentDisplayedConversations.length > 0 && currentDisplayedComparisonId) {
            setCurrentVisibleComparisonId(currentDisplayedComparisonId)
          } else {
            setCurrentVisibleComparisonId(null)
          }

          await fetchRateLimitStatus()
        }
      } catch (error) {
        if (error instanceof ApiError) {
          logger.error(`Failed to reset: ${error.message}`)
        } else {
          logger.error('Reset error:', error)
        }
      }
    } catch (error) {
      logger.error('Unexpected error in resetUsage:', error)
    }
  }

  if (typeof window !== 'undefined') {
    ;(window as unknown as Record<string, unknown>).resetUsage = resetUsage
  }

  const filteredModelsByProvider =
    modelMode === 'image'
      ? filterModelsByProviderToImage(modelsByProvider)
      : filterModelsByProviderToText(modelsByProvider)

  const tutorialModelIds = useMemo(
    () => resolveStarterSelectionModelIds(filteredModelsByProvider),
    [filteredModelsByProvider]
  )

  const tutorialSplitModelSteps = useMemo(
    () => tutorialUsesSplitModelSteps(filteredModelsByProvider, tutorialModelIds),
    [filteredModelsByProvider, tutorialModelIds]
  )

  const tutorialStarterEntries = useMemo(
    () => resolveStarterModelEntries(filteredModelsByProvider, tutorialModelIds),
    [filteredModelsByProvider, tutorialModelIds]
  )

  const tutorialVisibleStepOrder = useMemo(
    () => buildTutorialVisibleStepOrder(tutorialSplitModelSteps),
    [tutorialSplitModelSteps]
  )

  // Desktop steps 1–4 keep the full provider list the user sees outside the
  // tutorial. Mobile still narrows the list so the highlighted card fits.
  const tutorialModelFilterActive =
    tutorialState.isActive &&
    isMobileLayout &&
    isProviderPickerTutorialStep(tutorialState.currentStep)

  const displayModelsByProvider = useMemo(
    () =>
      filterModelsForTutorialStep(
        filteredModelsByProvider,
        tutorialState.currentStep,
        tutorialModelFilterActive,
        tutorialModelIds
      ),
    [
      filteredModelsByProvider,
      tutorialState.currentStep,
      tutorialModelFilterActive,
      tutorialModelIds,
      isMobileLayout,
    ]
  )

  const tutorialProviderNames = useMemo(
    () => getProvidersForModelIds(displayModelsByProvider, tutorialModelIds),
    [displayModelsByProvider, tutorialModelIds]
  )

  const tutorialProviderNamesForStep = useMemo(
    () =>
      resolveTutorialProviderNamesForStep(
        tutorialState.currentStep,
        tutorialStarterEntries,
        tutorialProviderNames
      ),
    [tutorialState.currentStep, tutorialStarterEntries, tutorialProviderNames]
  )

  const handleStartTutorial = useCallback(() => {
    if (tutorialStarterEntries.length < 2 || !tutorialStarterEntries[0]?.provider) {
      return
    }
    startTutorial(buildTutorialRuntimeStepSequence(tutorialSplitModelSteps))
  }, [startTutorial, tutorialSplitModelSteps, tutorialStarterEntries])

  const idleProviderToggle = useCallback((_provider: string) => false, [])
  const [providerRevealBridge, setProviderRevealBridge] = useState<{
    deferProviderExpandCompletion: boolean
    reveal: {
      provider: string
      phase: 'closed' | 'expanding' | 'expanded' | 'collapsing'
    } | null
    interceptProviderToggle: (provider: string) => boolean
  }>({
    deferProviderExpandCompletion: false,
    reveal: null,
    interceptProviderToggle: idleProviderToggle,
  })
  const deferProviderExpandCompletion = providerRevealBridge.deferProviderExpandCompletion
  const tutorialProviderReveal = providerRevealBridge.reveal
  const interceptProviderToggle = providerRevealBridge.interceptProviderToggle
  useEffect(() => {
    void import('../components/tutorial/MobileTutorialProviderRevealBridge')
  }, [])

  const prevTutorialStepForDropdownRef = useRef<TutorialStep | null>(null)
  useEffect(() => {
    const step = tutorialState.currentStep
    const prevStep = prevTutorialStepForDropdownRef.current
    prevTutorialStepForDropdownRef.current = step
    if (!tutorialState.isActive) return

    if (
      isReverseProviderExpandHandoff(
        prevStep,
        step,
        tutorialStarterEntries[0]?.provider ?? '',
        tutorialStarterEntries[1]?.provider ?? ''
      )
    ) {
      return
    }

    if (step === 'expand-provider' && prevStep !== step && tutorialStarterEntries[0]?.provider) {
      const provider = tutorialStarterEntries[0].provider
      setOpenDropdowns(prev => {
        if (!prev.has(provider)) return prev
        const next = new Set(prev)
        next.delete(provider)
        return next
      })
      return
    }

    if (
      step === 'expand-starter-provider-2' &&
      prevStep !== step &&
      tutorialStarterEntries[1]?.provider
    ) {
      const provider = tutorialStarterEntries[1].provider
      setOpenDropdowns(prev => {
        if (!prev.has(provider)) return prev
        const next = new Set(prev)
        next.delete(provider)
        return next
      })
      return
    }

    const providersToOpen =
      step === 'select-models'
        ? tutorialProviderNames
        : step === 'select-starter-model-1'
          ? tutorialStarterEntries[0]?.provider
            ? [tutorialStarterEntries[0].provider]
            : []
          : step === 'select-starter-model-2'
            ? tutorialStarterEntries[1]?.provider
              ? [tutorialStarterEntries[1].provider]
              : []
            : []
    if (providersToOpen.length === 0) return
    setOpenDropdowns(prev => {
      const next = new Set(prev)
      let changed = false
      for (const provider of providersToOpen) {
        if (!next.has(provider)) {
          next.add(provider)
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [
    tutorialState.isActive,
    tutorialState.currentStep,
    tutorialProviderNames,
    tutorialStarterEntries,
    setOpenDropdowns,
  ])

  const allModels = Object.values(displayModelsByProvider).flat()

  /** Text/image toggle only — marks default as session-overridden so empty selection does not re-apply default */
  const handleModelModeChange = useCallback(
    (newMode: 'text' | 'image') => {
      if (newMode === modelMode) return
      setDefaultSelectionOverridden(true)
      setModelMode(newMode)
    },
    [modelMode]
  )

  const modelsLoadedForSelection = !isLoadingModels && Object.keys(modelsByProvider).length > 0

  const {
    clearAllModeCaches,
    getPerModeCacheSnapshot,
    hydratePerModeCache,
    rememberCurrentModeInCache,
  } = usePerModeModelSelection({
    modelMode,
    selectedModels,
    setSelectedModels,
    originalSelectedModels,
    setOriginalSelectedModels,
    modelsByProvider,
    isAuthenticated,
    user,
    maxModelsLimit,
    modelsLoaded: modelsLoadedForSelection,
  })
  clearAllModeCachesRef.current = clearAllModeCaches

  const handleRestoreSessionModels = useCallback(
    (savedState: PersistedSessionState) => {
      if (savedState.selectedModelsByMode) {
        const mode = savedState.modelMode ?? 'text'
        hydratePerModeCache(savedState.selectedModelsByMode, mode)
        setModelMode(mode)
        const active = savedState.selectedModelsByMode[mode] ?? savedState.selectedModels ?? []
        setSelectedModels(active)
        setOriginalSelectedModels(active)
        return
      }
      if (savedState.selectedModels && savedState.selectedModels.length > 0) {
        const split = splitModelIdsByMode(savedState.selectedModels, modelsByProvider)
        const targetMode = inferModelModeForLoadedModels(
          savedState.selectedModels,
          modelsByProvider
        )
        hydratePerModeCache(split, targetMode)
        setModelMode(targetMode)
        setSelectedModels(savedState.selectedModels)
        setOriginalSelectedModels(savedState.selectedModels)
      } else {
        clearAllModeCaches()
        setSelectedModels([])
        setOriginalSelectedModels([])
      }
    },
    [
      hydratePerModeCache,
      clearAllModeCaches,
      modelsByProvider,
      setSelectedModels,
      setOriginalSelectedModels,
    ]
  )

  /**
   * Image Advanced (aspect ratio, image size): when selected models shrink, swap for a new set,
   * or clear entirely, snap to defaults compatible with the current selection. Skips pure “add
   * only” updates so manual image config isn’t reset when adding another model.
   */
  const imageConfigUserTier = isAuthenticated ? user?.subscription_tier || 'free' : 'unregistered'

  const prevSelectedModelsForAdvancedRef = useRef<string[] | null>(null)
  useEffect(() => {
    const prev = prevSelectedModelsForAdvancedRef.current
    prevSelectedModelsForAdvancedRef.current = selectedModels
    if (justLoadedFromHistoryRef.current || isScrollingToTopFromHistoryRef.current) return
    if (prev === null) return

    const prevSet = new Set(prev.map(String))
    const nextSet = new Set(selectedModels.map(String))
    const removed = prev.some(id => !nextSet.has(String(id)))
    const added = selectedModels.some(id => !prevSet.has(String(id)))
    if (!removed && !added) return
    if (added && !removed) return

    const { aspectRatio: r, imageSize: s } = getDefaultCompatibleConfig(
      selectedModels,
      modelsByProvider,
      imageConfigUserTier
    )
    setAspectRatio(r)
    setImageSize(s)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs read for history-load guard only
  }, [selectedModels, modelsByProvider, imageConfigUserTier])

  // Effective max tokens cap: minimum of selected models' limits (matches backend logic)
  const effectiveMaxTokens = useMemo(
    () => getMaxOutputTokensCapForModels(selectedModels, allModels),
    [selectedModels, allModels]
  )

  // Clamp maxTokens when selection changes and effective cap drops below current value
  useEffect(() => {
    if (maxTokens !== null && maxTokens > effectiveMaxTokens) {
      setMaxTokens(effectiveMaxTokens)
    }
  }, [effectiveMaxTokens, maxTokens, setMaxTokens])

  const imageModelIds = useMemo(
    () => selectedModels.filter(id => modelSupportsImageGeneration(id, modelsByProvider)),
    [selectedModels, modelsByProvider]
  )

  // Image Advanced: open dropdown + modal when selection has no shared options, or auto-adjust when possible.
  useEffect(() => {
    if (imageModelIds.length === 0) {
      imageConflictImpossibleDismissedKeyRef.current = null
      setImageConfigConflict(prev =>
        prev.conflictType === 'no-common-config'
          ? { conflictType: null, incompatibleModelIds: [], allImageModelIds: undefined }
          : prev
      )
      return
    }

    if (justLoadedFromHistoryRef.current || isScrollingToTopFromHistoryRef.current) {
      return
    }

    const selectionKey = [...selectedModels].sort().join(',')

    if (!hasCommonImageConfig(selectedModels, modelsByProvider, imageConfigUserTier)) {
      setModelsDropdownOpen('advanced')
      if (imageConflictImpossibleDismissedKeyRef.current !== selectionKey) {
        setImageConfigConflict({
          conflictType: 'no-common-config',
          incompatibleModelIds: imageModelIds,
        })
      }
      return
    }

    imageConflictImpossibleDismissedKeyRef.current = null

    const incompatible = getIncompatibleModelsForConfig(
      selectedModels,
      aspectRatio,
      imageSize,
      modelsByProvider,
      imageConfigUserTier
    )

    if (incompatible.length === 0) {
      setImageConfigConflict(prev =>
        prev.conflictType === 'no-common-config'
          ? { conflictType: null, incompatibleModelIds: [], allImageModelIds: undefined }
          : prev
      )
      return
    }

    const { aspectRatio: r, imageSize: s } = getDefaultCompatibleConfig(
      selectedModels,
      modelsByProvider,
      imageConfigUserTier
    )
    if (r !== aspectRatio || s !== imageSize) {
      setAspectRatio(r)
      setImageSize(s)
      const isFirstAndOnlyModel = imageModelIds.length === 1
      if (!isFirstAndOnlyModel) {
        setModelsDropdownOpen('advanced')
        setImageConfigConflict({
          conflictType: 'auto-adjusted',
          incompatibleModelIds: incompatible,
          previousAspectRatio: aspectRatio,
          previousImageSize: imageSize,
          allImageModelIds: [...imageModelIds],
        })
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- justLoadedFromHistoryRef / isScrollingToTopFromHistoryRef
  }, [selectedModels, modelsByProvider, aspectRatio, imageSize, imageModelIds, imageConfigUserTier])

  const imageGenerationNoSharedImageOptions = useMemo(() => {
    const imageIds = selectedModels.filter(id => modelSupportsImageGeneration(id, modelsByProvider))
    if (imageIds.length === 0) return false
    return !hasCommonImageConfig(selectedModels, modelsByProvider, imageConfigUserTier)
  }, [selectedModels, modelsByProvider, imageConfigUserTier])

  const isImageGenerationConfigBlocked = useMemo(() => {
    const imageIds = selectedModels.filter(id => modelSupportsImageGeneration(id, modelsByProvider))
    if (imageIds.length === 0) return false
    if (!hasCommonImageConfig(selectedModels, modelsByProvider, imageConfigUserTier)) return true
    return (
      getIncompatibleModelsForConfig(
        selectedModels,
        aspectRatio,
        imageSize,
        modelsByProvider,
        imageConfigUserTier
      ).length > 0
    )
  }, [selectedModels, modelsByProvider, aspectRatio, imageSize, imageConfigUserTier])

  const revealImageConfigConflict = useCallback(() => {
    const imageIds = selectedModels.filter(id => modelSupportsImageGeneration(id, modelsByProvider))
    setModelsDropdownOpen('advanced')
    if (imageIds.length === 0) return
    if (!hasCommonImageConfig(selectedModels, modelsByProvider, imageConfigUserTier)) {
      setImageConfigConflict({
        conflictType: 'no-common-config',
        incompatibleModelIds: imageIds,
      })
      return
    }
    const incompatible = getIncompatibleModelsForConfig(
      selectedModels,
      aspectRatio,
      imageSize,
      modelsByProvider,
      imageConfigUserTier
    )
    if (incompatible.length > 0) {
      setImageConfigConflict({
        conflictType: 'model-add',
        incompatibleModelIds: incompatible,
      })
    }
  }, [selectedModels, modelsByProvider, aspectRatio, imageSize, imageConfigUserTier])

  // Image config options: derived from registry; unsupported options are disabled in UI.
  // Use allModelsByProvider (full model set) for capability lookup so we have complete
  // image_aspect_ratios and image_sizes from the registry for each selected image model.
  const allModelsByProvider = modelsByProvider
  const imageConfigOptions = useMemo(() => {
    const supportedRatios = getSupportedAspectRatiosForModels(selectedModels, allModelsByProvider)
    const supportedSizes = getSupportedImageSizesForModels(
      selectedModels,
      allModelsByProvider,
      imageConfigUserTier
    )
    const allRatios = getAllKnownAspectRatios(allModelsByProvider)
    const allSizes = getAllKnownImageSizes(allModelsByProvider)
    const defaults = getDefaultCompatibleConfig(
      selectedModels,
      allModelsByProvider,
      imageConfigUserTier
    )
    return {
      supportedAspectRatios: supportedRatios,
      supportedImageSizes: supportedSizes,
      allAspectRatios: allRatios,
      allImageSizes: allSizes,
      defaultAspectRatio: defaults.aspectRatio,
      defaultImageSize: defaults.imageSize,
    }
  }, [selectedModels, allModelsByProvider, imageConfigUserTier])

  const handleAspectRatioChange = useCallback((newRatio: string) => {
    setAspectRatio(newRatio)
  }, [])

  const handleImageSizeChange = useCallback((newSize: string) => {
    setImageSize(newSize)
  }, [])

  // Breakout conversation hook - must be after allModels is defined
  const { breakoutPhase, handleBreakout } = useBreakoutConversation(
    {
      isAuthenticated,
      currentVisibleComparisonId,
      allModels,
      modelsByProvider,
      textareaRef,
    },
    {
      loadHistoryFromAPI,
      loadConversationFromLocalStorage: id => loadLocalConversationRecord(String(id)),
      loadHistoryFromLocalStorage,
      saveConversationToLocalStorage,
      setConversationHistory,
      setConversations,
      setSelectedModels,
      setOriginalSelectedModels,
      setClosedCards,
      setIsFollowUpMode,
      setCurrentVisibleComparisonId,
      setInput,
      setError,
      setIsModelsHidden,
      setAlreadyBrokenOutModels,
      setTutorialHasBreakout,
    }
  )

  const { loadConversation, loadConversationFromAPI, loadConversationFromLocalStorage } =
    useConversationManager({
      isAuthenticated,
      showHistoryDropdown,
      loadHistoryFromAPI,
      loadHistoryFromLocalStorage,
      setConversationHistory,
      setIsLoadingHistory,
      setAlreadyBrokenOutModels,
      setConversations,
      setSelectedModels,
      setOriginalSelectedModels,
      setInput,
      setIsFollowUpMode,
      setClosedCards,
      setResponse,
      error,
      setError,
      setShowHistoryDropdown,
      setIsModelsHidden,
      collapseAllDropdowns,
      justLoadedFromHistoryRef,
      setCurrentVisibleComparisonId,
      setModelErrors,
      modelsByProvider,
      setModelMode,
      allModels,
      setTemperature,
      setTopP,
      setMaxTokens,
      setReasoningEffort,
      setAspectRatio,
      setImageSize,
      setAttachedFiles,
      setWebSearchEnabled,
      setConversationWebSearchEnabled,
      setWebSearchMode,
      setConversationWebSearchMode,
    })

  // Anonymous credits reset listener
  useEffect(() => {
    const handleAnonymousCreditsReset = async () => {
      if (!isAuthenticated) {
        if (browserFingerprint) {
          try {
            const creditBalance = await getCreditBalance(browserFingerprint)
            setAnonymousCreditsRemaining(creditBalance.credits_remaining)
            setCreditBalance(creditBalance)
          } catch (err) {
            if (isCancellationError(err)) return
            logger.error('Failed to refresh credit balance after reset:', err)
            setAnonymousCreditsRemaining(50)
          }
        } else {
          setAnonymousCreditsRemaining(50)
        }

        setError(currentError => {
          if (
            currentError &&
            (currentError.includes("You've run out of credits") ||
              currentError.includes('run out of credits') ||
              (currentError.includes('credits') && currentError.includes('reset')))
          ) {
            return null
          }
          return currentError
        })
      }
    }

    window.addEventListener('anonymousCreditsReset', handleAnonymousCreditsReset)
    return () => {
      window.removeEventListener('anonymousCreditsReset', handleAnonymousCreditsReset)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, browserFingerprint])

  // Token count reload effect
  useTokenReload(
    {
      currentVisibleComparisonId,
      conversations,
      isAuthenticated,
    },
    {
      loadConversationFromAPI,
      loadConversationFromLocalStorage,
      setConversations,
    }
  )

  // Refresh anonymous rate-limit status when models are selected (eligibility for requests).
  // Intentionally does not call refreshUser() for signed-in users here: toggling model checkboxes
  // does not change server-side credits; refreshUser would refetch /auth/me and setUser, causing
  // full re-renders and scroll/layout thrash (jumps/flashing) in the model-selection area.
  // Authenticated credit balances still refresh after comparisons and other explicit flows.
  useEffect(() => {
    if (isAuthenticated || !browserFingerprint || selectedModels.length === 0 || isLoading) {
      return
    }
    const timeoutId = setTimeout(() => {
      fetchRateLimitStatus()
    }, 300)
    return () => clearTimeout(timeoutId)
  }, [selectedModels.length, isLoading, browserFingerprint, isAuthenticated, fetchRateLimitStatus])

  // Page scroll detection
  useEffect(() => {
    let lastPageScrollTop = window.scrollY || document.documentElement.scrollTop
    let scrollTimeout: number | null = null

    const handlePageWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement
      const isCardContent = target.closest('.conversation-content')
      if (isCardContent) {
        return
      }
    }

    const handlePageTouchStart = () => {
      // Touch events handled by card scroll listeners
    }

    const handlePageScroll = () => {
      const currentScrollTop = window.scrollY || document.documentElement.scrollTop
      const scrollDelta = Math.abs(currentScrollTop - lastPageScrollTop)

      if (scrollDelta > 1) {
        isPageScrollingRef.current = true

        if (scrollTimeout !== null) {
          clearTimeout(scrollTimeout)
        }

        scrollTimeout = window.setTimeout(() => {
          isPageScrollingRef.current = false
          scrollTimeout = null
        }, 300)
      }

      lastPageScrollTop = currentScrollTop
    }

    document.addEventListener('wheel', handlePageWheel, { passive: true, capture: true })
    document.addEventListener('touchstart', handlePageTouchStart, { passive: true, capture: true })
    window.addEventListener('scroll', handlePageScroll, { passive: true })

    return () => {
      document.removeEventListener('wheel', handlePageWheel, { capture: true })
      document.removeEventListener('touchstart', handlePageTouchStart, { capture: true })
      window.removeEventListener('scroll', handlePageScroll)
      if (scrollTimeout !== null) {
        clearTimeout(scrollTimeout)
      }
    }
  }, [isPageScrollingRef])

  // Cleanup scroll listeners
  useEffect(() => {
    const scrollListeners = scrollListenersRef.current
    const userInteracting = userInteractingRef.current
    const lastScrollTop = lastScrollTopRef.current

    return () => {
      scrollListeners.forEach((_listener, modelId) => {
        const safeId = modelId.replace(/[^a-zA-Z0-9_-]/g, '-')
        const conversationContent = document.querySelector(
          `#conversation-content-${safeId}`
        ) as HTMLElement
        const listenerSet = scrollListeners.get(modelId)

        if (conversationContent && listenerSet) {
          conversationContent.removeEventListener('scroll', listenerSet.scroll)
          conversationContent.removeEventListener('wheel', listenerSet.wheel)
          conversationContent.removeEventListener('touchstart', listenerSet.touchstart)
          conversationContent.removeEventListener('mousedown', listenerSet.mousedown)
        }
      })
      scrollListeners.clear()
      userInteracting.clear()
      lastScrollTop.clear()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Align user sections across cards
  useEffect(() => {
    if (conversations.length === 0) return

    if (justLoadedFromHistoryRef.current || isScrollingToTopFromHistoryRef.current) return

    const firstConversation = conversations[0]
    const currentRound = firstConversation?.messages.filter(m => m.type === 'user').length || 0

    if (currentRound <= lastAlignedRoundRef.current) return

    const allModelsComplete = conversations.every(conv => {
      const userMessages = conv.messages.filter(m => m.type === 'user').length
      const aiMessages = conv.messages.filter(m => m.type === 'assistant').length
      return userMessages === currentRound && aiMessages === currentRound
    })

    if (!allModelsComplete) return

    setTimeout(() => {
      const cards = document.querySelectorAll('.result-card.conversation-card')
      cards.forEach(card => {
        const conversationContent = card.querySelector('.conversation-content')
        if (!(conversationContent instanceof HTMLElement)) return
        const round = conversationContent.querySelectorAll('.conversation-message.user').length
        if (round < 2 || contentSkipsPromptAlign(conversationContent, round)) return
        scrollContentToLatestUserPrompt(conversationContent)
      })

      lastAlignedRoundRef.current = currentRound
    }, 500)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations])

  // Animation scroll handler
  useEffect(() => {
    const handleScroll = () => {
      if (animationTimeoutRef.current !== null) {
        window.clearTimeout(animationTimeoutRef.current)
        animationTimeoutRef.current = null
      }
      setIsAnimatingButton(false)
      setIsAnimatingTextarea(false)

      if (modelsSectionRef.current) {
        const rect = modelsSectionRef.current.getBoundingClientRect()
        if (rect.top < window.innerHeight && rect.bottom > 0) {
          setIsAnimatingButton(false)
          setIsAnimatingTextarea(false)
        }
      }
    }

    window.addEventListener('scroll', handleScroll)
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  // Input change animation handler
  useEffect(() => {
    if (input.length > 0 && (isAnimatingButton || isAnimatingTextarea)) {
      if (animationTimeoutRef.current !== null) {
        window.clearTimeout(animationTimeoutRef.current)
        animationTimeoutRef.current = null
      }
      setIsAnimatingButton(false)
      setIsAnimatingTextarea(false)
    }
  }, [input, isAnimatingButton, isAnimatingTextarea])

  // Listen for save state event (triggered before logout when "remember state" is enabled)
  useEffect(() => {
    if (!user) return

    const cleanup = onSaveStateEvent(() => {
      rememberCurrentModeInCache()
      const selectedModelsByMode = getPerModeCacheSnapshot()
      saveSessionState({
        input,
        isFollowUpMode,
        webSearchEnabled: effectiveWebSearchEnabled,
        webSearchMode: effectiveWebSearchMode,
        conversationWebSearchEnabled,
        conversationWebSearchMode,
        temperature,
        topP,
        maxTokens,
        reasoningEffort,
        response,
        selectedModels,
        modelMode,
        selectedModelsByMode,
        conversations,
        userId: user.id,
      })
    })

    return cleanup
  }, [
    user,
    input,
    isFollowUpMode,
    effectiveWebSearchEnabled,
    effectiveWebSearchMode,
    conversationWebSearchEnabled,
    conversationWebSearchMode,
    temperature,
    topP,
    maxTokens,
    reasoningEffort,
    response,
    selectedModels,
    conversations,
    modelMode,
    rememberCurrentModeInCache,
    getPerModeCacheSnapshot,
  ])

  // Load usage and models on mount
  useEffect(() => {
    const initFingerprint = async () => {
      const fingerprint = await generateBrowserFingerprint()
      setBrowserFingerprint(fingerprint)

      try {
        if (isAuthenticated && user) {
          setUsageCount(user.credits_used_this_period || 0)

          try {
            const creditBalance = await getCreditBalance()
            setCreditBalance(creditBalance)
          } catch (error) {
            logger.error('Failed to fetch authenticated user credit balance:', error)
            if (user.monthly_credits_allocated !== undefined) {
              setCreditBalance({
                credits_allocated: user.monthly_credits_allocated || 0,
                credits_used_this_period: user.credits_used_this_period || 0,
                credits_remaining: Math.max(
                  0,
                  (user.monthly_credits_allocated || 0) - (user.credits_used_this_period || 0)
                ),
                total_credits_used: user.total_credits_used,
                credits_reset_at: user.credits_reset_at,
                billing_period_start: user.billing_period_start,
                billing_period_end: user.billing_period_end,
                period_type: user.billing_period_start ? 'monthly' : 'daily',
                subscription_tier: user.subscription_tier,
              })
            }
          }
        } else {
          try {
            const data = await getRateLimitStatus(fingerprint)
            const usageCount = data.daily_usage || data.fingerprint_usage || data.ip_usage || 0
            setUsageCount(usageCount)

            const today = new Date().toDateString()
            localStorage.setItem(
              'compareintel_usage',
              JSON.stringify({
                count: usageCount,
                date: today,
              })
            )

            try {
              const creditBalance = await getCreditBalance(fingerprint)
              setAnonymousCreditsRemaining(creditBalance.credits_remaining)
              setCreditBalance(creditBalance)
            } catch (error) {
              if (isCancellationError(error)) return
              logger.error('Failed to fetch anonymous credit balance:', error)
            }
          } catch (error) {
            if (isCancellationError(error)) {
              // Expected on unmount
            } else {
              logger.error('Failed to sync usage count from backend, using localStorage:', error)
            }
            const savedUsage = localStorage.getItem('compareintel_usage')
            const today = new Date().toDateString()

            if (savedUsage) {
              const usage = JSON.parse(savedUsage)
              if (usage.date === today) {
                setUsageCount(usage.count || 0)
              } else {
                setUsageCount(0)
              }
            }
          }
        }
      } catch (error) {
        if (isCancellationError(error)) {
          // Expected
        } else {
          logger.error('Failed to sync usage count with backend:', error)
        }
        const savedUsage = localStorage.getItem('compareintel_usage')
        const today = new Date().toDateString()

        if (savedUsage) {
          const usage = JSON.parse(savedUsage)
          if (usage.date === today) {
            setUsageCount(usage.count || 0)
          } else {
            setUsageCount(0)
          }
        }
      }
    }

    initFingerprint()

    fetchModelsRef.current()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by authBillingInitKey; omit `user` to avoid refreshUser() identity-only churn
  }, [isAuthenticated, authBillingInitKey, setBrowserFingerprint, setError, setUsageCount])

  useEffect(() => {
    if (!isAuthenticated) return
    const refreshBalance = () => {
      void (async () => {
        try {
          const balance = await getCreditBalance()
          setCreditBalance(balance)
          setUsageCount(balance.credits_used_this_period ?? 0)
        } catch (error) {
          if (isCancellationError(error)) return
          logger.error('Failed to refresh credit balance:', error)
        }
      })()
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refreshBalance()
    }
    window.addEventListener(BILLING_UPDATED_EVENT, refreshBalance)
    window.addEventListener('focus', refreshBalance)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.removeEventListener(BILLING_UPDATED_EVENT, refreshBalance)
      window.removeEventListener('focus', refreshBalance)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [isAuthenticated, setUsageCount])

  // Load default selection
  useEffect(() => {
    if (isLoadingModels || Object.keys(modelsByProvider).length === 0) {
      return
    }

    if (tutorialState.isActive) {
      return
    }

    if (defaultSelectionOverridden) {
      return
    }

    if (selectedModels.length > 0) {
      return
    }

    const defaultSelection = getDefaultSelection()
    if (!defaultSelection) {
      return
    }

    if (
      defaultSelection.systemKey === ANONYMOUS_STARTER_SYSTEM_KEY &&
      isStarterSelectionDismissed()
    ) {
      return
    }

    const modelIds = defaultSelection.modelIds

    const validModelIds = modelIds
      .map(id => String(id))
      .filter(modelId =>
        isModelIdSelectableForUser(modelId, modelsByProvider, isAuthenticated, user)
      )

    const limitedModelIds = validModelIds.slice(0, maxModelsLimit)

    if (limitedModelIds.length > 0) {
      const targetMode = inferModelModeForLoadedModels(limitedModelIds, modelsByProvider, {
        textComposerAdvanced: defaultSelection.textComposerAdvanced,
        imageComposerAdvanced: defaultSelection.imageComposerAdvanced,
      })
      setModelMode(targetMode)

      setSelectedModels(limitedModelIds)

      setOpenDropdowns(prev => {
        const newSet = new Set(prev)
        let hasChanges = false

        for (const [provider, providerModels] of Object.entries(modelsByProvider)) {
          if (providerModels) {
            const hasSelectedModels = providerModels.some(model =>
              limitedModelIds.includes(String(model.id))
            )

            if (hasSelectedModels && !newSet.has(provider)) {
              newSet.add(provider)
              hasChanges = true
            }
          }
        }

        return hasChanges ? newSet : prev
      })

      if (targetMode === 'text' && defaultSelection.textComposerAdvanced) {
        applyTextComposerAdvancedSettings(
          defaultSelection.textComposerAdvanced,
          limitedModelIds,
          allModelsFlatForComposer,
          setTemperature,
          setTopP,
          setMaxTokens,
          setReasoningEffort
        )
      }
      if (targetMode === 'image' && defaultSelection.imageComposerAdvanced) {
        setAspectRatio(defaultSelection.imageComposerAdvanced.aspectRatio)
        setImageSize(defaultSelection.imageComposerAdvanced.imageSize)
      }
    }
  }, [
    isLoadingModels,
    modelsByProvider,
    tutorialState.isActive,
    defaultSelectionOverridden,
    selectedModels.length,
    getDefaultSelection,
    maxModelsLimit,
    isAuthenticated,
    user,
    allModelsFlatForComposer,
    setSelectedModels,
    setOpenDropdowns,
    setModelMode,
    setTemperature,
    setTopP,
    setMaxTokens,
    setReasoningEffort,
    setAspectRatio,
    setImageSize,
  ])

  // Refetch credit balance
  useEffect(() => {
    if (!isAuthenticated && browserFingerprint && !user) {
      const shouldRefetch = anonymousCreditsRemaining === null || anonymousCreditsRemaining === 50
      if (shouldRefetch) {
        getCreditBalance(browserFingerprint)
          .then(balance => {
            if (balance.credits_remaining < 50) {
              setAnonymousCreditsRemaining(balance.credits_remaining)
              setCreditBalance(balance)
            }
          })
          .catch(error => {
            if (isCancellationError(error)) return
            logger.error('Failed to refetch anonymous credit balance:', error)
          })
      }
    }
  }, [browserFingerprint, isAuthenticated, user, anonymousCreditsRemaining])

  const hasAttachedImages = attachedFiles.some(
    f => 'base64Data' in f && (f as AttachedFile).base64Data
  )

  // When image is attached, auto-deselect any non-vision models so only vision-capable models remain
  useEffect(() => {
    if (!hasAttachedImages || selectedModels.length === 0) return
    const nonVisionIds = selectedModels.filter(id => !modelSupportsVision(id, modelsByProvider))
    if (nonVisionIds.length === 0) return
    setSelectedModels(prev => prev.filter(id => modelSupportsVision(id, modelsByProvider)))
    const names = getModelNames(nonVisionIds, modelsByProvider)
    const msg =
      names.length === 1
        ? `Removed ${names[0]} — it cannot process images. Please select a vision-capable model.`
        : `Removed ${names.join(', ')} — they cannot process images. Only vision-capable models are kept.`
    setVisionNoticeMessage(msg)
  }, [hasAttachedImages, selectedModels, modelsByProvider, setSelectedModels])

  // Persistent warning when image attached but selected model(s) cannot process images
  const nonVisionModelsWarning =
    hasAttachedImages && selectedModels.length > 0 && Object.keys(modelsByProvider).length > 0
      ? (() => {
          const nonVisionIds = selectedModels.filter(
            id => !modelSupportsVision(id, modelsByProvider)
          )
          if (nonVisionIds.length === 0) return null
          const names = getModelNames(nonVisionIds, modelsByProvider)
          return names.length === 1
            ? `${names[0]} cannot process images. Please select a vision-capable model from the list below or remove the image.`
            : `The following models cannot process images: ${names.join(', ')}. Please select vision-capable models from the list below or remove the image.`
        })()
      : null

  // Selected models grid scroll chaining
  useEffect(() => {
    const grid = selectedModelsGridRef.current
    if (!grid) return

    const handleWheel = (e: WheelEvent) => {
      const isAtTop = grid.scrollTop === 0
      const isAtBottom = grid.scrollHeight - grid.scrollTop - grid.clientHeight < 1

      if ((isAtTop && e.deltaY < 0) || (isAtBottom && e.deltaY > 0)) {
        e.preventDefault()
        window.scrollBy({
          top: e.deltaY * 0.5,
          left: 0,
          behavior: 'auto',
        })
        return
      }
    }

    grid.addEventListener('wheel', handleWheel, { passive: false })

    return () => {
      grid.removeEventListener('wheel', handleWheel)
    }
  }, [selectedModels.length])

  // Auth state change effects (login/logout state reset)
  useAuthStateEffects(
    {
      isAuthenticated,
      userId: user?.id,
      currentAbortController,
    },
    {
      setError,
      setInput,
      setResponse,
      setIsLoading,
      setConversations,
      setProcessingTime,
      setIsFollowUpMode,
      setCurrentVisibleComparisonId,
      setSelectedModels,
      setOriginalSelectedModels,
      setClosedCards,
      setActiveResultTabs,
      setShowDoneSelectingCard,
      setIsModelsHidden,
      setIsScrollLocked,
      setOpenDropdowns,
      setDefaultSelectionOverridden,
      setCreditBalance,
      setAnonymousCreditsRemaining,
      setCurrentAbortController,
      setWebSearchEnabled,
      setConversationWebSearchEnabled,
      setWebSearchMode,
      setConversationWebSearchMode,
      setTemperature,
      setTopP,
      setMaxTokens,
      setReasoningEffort,
      setAttachedFiles,
      hasScrolledToResultsRef,
      shouldScrollToTopAfterFormattingRef,
      clearStreamingReasoningUi,
      onRestoreSessionModels: handleRestoreSessionModels,
    }
  )

  usePersistedComposerAdvancedSettings({
    isAuthenticated,
    userId: user?.id,
    temperature,
    topP,
    maxTokens,
    reasoningEffort,
    aspectRatio,
    imageSize,
    setTemperature,
    setTopP,
    setMaxTokens,
    setReasoningEffort,
    setAspectRatio,
    setImageSize,
  })

  // Helper to get user-specific localStorage key for trial modal
  // This ensures each user gets their own "seen" flag
  const getTrialSeenKey = useCallback((email?: string) => {
    return email ? `trial-welcome-seen-${email}` : 'trial-welcome-seen'
  }, [])

  // Show trial welcome modal for users with active trial on page load/login
  // Note: For new registrations, the modal is shown via the 'registration-complete' event
  // This effect handles cases where user returns to the site while trial is still active
  const hasShownTrialModalRef = useRef(false)
  useEffect(() => {
    // Only run once per session and if user has active trial
    const trialSeenKey = getTrialSeenKey(user?.email)
    if (
      !hasShownTrialModalRef.current &&
      isAuthenticated &&
      user?.is_trial_active &&
      user?.is_verified &&
      !localStorage.getItem(trialSeenKey)
    ) {
      hasShownTrialModalRef.current = true
      // Delay to let page settle
      const timeout = setTimeout(() => {
        setShowTrialWelcomeModal(true)
      }, 1000)
      return () => clearTimeout(timeout)
    }
  }, [isAuthenticated, user?.is_trial_active, user?.is_verified, user?.email, getTrialSeenKey])

  // Listen for registration complete to refetch models (trial modal shown after verification)
  useEffect(() => {
    const handleRegistrationComplete = async () => {
      // Refetch models with cache bypass to get trial_unlocked status
      try {
        const data = await getAvailableModels(true) // Skip cache for fresh trial status
        if (data.models_by_provider && Object.keys(data.models_by_provider).length > 0) {
          setModelsByProvider(data.models_by_provider)
        }
      } catch (error) {
        logger.error('Failed to refetch models after registration:', error)
      }
      // Note: Trial welcome modal is shown after email verification, not registration
    }

    window.addEventListener('registration-complete', handleRegistrationComplete)
    return () => window.removeEventListener('registration-complete', handleRegistrationComplete)
  }, [])

  // Listen for verification complete to refetch models and schedule trial modal
  useEffect(() => {
    const handleVerificationComplete = async () => {
      // Record verification completion time for banner delay calculation
      verificationCompletedAtRef.current = Date.now()
      setPendingTrialModalAfterVerification(true)

      // Refetch models with cache bypass immediately
      try {
        const data = await getAvailableModels(true) // Skip cache for fresh trial status
        if (data.models_by_provider && Object.keys(data.models_by_provider).length > 0) {
          setModelsByProvider(data.models_by_provider)
        }
      } catch (error) {
        logger.error('Failed to refetch models after verification:', error)
      }

      // Actual modal display is handled in the effect below once user.is_verified updates
    }

    window.addEventListener('verification-complete', handleVerificationComplete)
    return () => window.removeEventListener('verification-complete', handleVerificationComplete)
  }, [user?.email, getTrialSeenKey])

  // Show trial modal after verification once user state is updated and success modal is closed
  useEffect(() => {
    if (!pendingTrialModalAfterVerification || !user?.is_verified) {
      return
    }

    // Don't show trial modal while success modal is still visible
    if (showVerificationSuccessModal) {
      return
    }

    const trialSeenKey = getTrialSeenKey(user?.email)
    if (localStorage.getItem(trialSeenKey)) {
      setPendingTrialModalAfterVerification(false)
      return
    }

    // Small delay after success modal closes before showing trial modal
    const timeout = setTimeout(() => {
      setShowTrialWelcomeModal(true)
      setPendingTrialModalAfterVerification(false)
    }, 500)

    return () => clearTimeout(timeout)
  }, [
    pendingTrialModalAfterVerification,
    user?.is_verified,
    user?.email,
    getTrialSeenKey,
    showVerificationSuccessModal,
  ])

  const resetAppStateForTutorial = () => {
    setInput('')
    setSelectedModels([])
    setOriginalSelectedModels([])
    clearAllModeCachesRef.current()
    setOpenDropdowns(new Set())
    setDefaultSelectionOverridden(true)
    if (typeof document !== 'undefined') {
      document.querySelectorAll('.mobile-tutorial-highlight, .tutorial-highlight').forEach(el => {
        el.classList.remove('mobile-tutorial-highlight', 'tutorial-highlight')
      })
    }
    setIsFollowUpMode(false)
    setConversations([])
    setResponse(null)
    setError(null)
    setClosedCards(new Set())
    setIsModelsHidden(false)
  }

  // Track model selection changes for default override. When user deselects models,
  // hide the default selection name from the toolbar. When selectedModels is empty
  // during initial load (models still loading), do not set overridden=true so the
  // Load default selection effect can run first and populate selectedModels.
  useEffect(() => {
    const selectionKey = [...selectedModels]
      .map(id => String(id))
      .sort()
      .join('\0')
    const demoDriven =
      demoOverrideKeyRef.current !== null && demoOverrideKeyRef.current === selectionKey
    if (!demoDriven) {
      demoOverrideKeyRef.current = null
    }

    const defaultSelection = getDefaultSelection()
    if (!defaultSelection) {
      return
    }

    if (selectedModels.length === 0) {
      // During initial load, models may not be loaded yet - don't set overridden
      // so the Load default selection effect can run and populate selectedModels
      const stillLoading = isLoadingModels || Object.keys(modelsByProvider).length === 0
      if (stillLoading) {
        return
      }
      // Hide the default name. Do not dismiss Starter Selection here: this also
      // runs when Start over or a demo clears the row, and that must still reload.
      setDefaultSelectionOverridden(true)
      return
    }

    const defaultModelIds = defaultSelection.modelIds.map(id => String(id)).sort()
    const currentModelIds = [...selectedModels].sort()

    const matchesDefault =
      defaultModelIds.length === currentModelIds.length &&
      defaultModelIds.every((id, index) => id === currentModelIds[index])

    if (matchesDefault) {
      setDefaultSelectionOverridden(false)
    } else {
      setDefaultSelectionOverridden(true)
      // A real change away from Starter Selection has to survive in-app
      // navigation. A capability demo does not, and Start over clears a demo
      // flag unless the user emptied the selection themselves.
      if (!demoDriven && defaultSelection.systemKey === ANONYMOUS_STARTER_SYSTEM_KEY) {
        markStarterSelectionDismissed()
      }
    }
  }, [selectedModels, getDefaultSelection, isLoadingModels, modelsByProvider])

  const handleCancel = () => {
    if (currentAbortController) {
      userCancelledRef.current = true
      currentAbortController.abort()
      setCurrentAbortController(null)
      setIsLoading(false)
    }
  }

  const closeResultCard = (modelId: string) => {
    setClosedCards(prev => new Set(prev).add(modelId))
  }

  const hideAllOtherModels = (currentModelId: string) => {
    const otherModelIds = conversations
      .map(conv => conv.modelId)
      .filter(id => id !== currentModelId)

    setClosedCards(prev => {
      const newSet = new Set(prev)
      otherModelIds.forEach(id => newSet.add(id))
      return newSet
    })
  }

  const showAllResults = () => {
    setClosedCards(new Set())
  }

  // Once a comparison has finished and results exist, use follow-up composer UX (no separate "Follow up" control).
  useEffect(() => {
    const hasActiveResults = conversations.length > 0 || response != null
    if (!hasActiveResults || isLoading) return
    setIsFollowUpMode(true)
    setIsModelsHidden(true)
  }, [conversations.length, response, isLoading, setIsFollowUpMode, setIsModelsHidden])

  const handleContinueConversation = () => {
    handleSubmitClick()
  }

  const handleNewComparison = () => {
    setIsFollowUpMode(false)
    setInput('')
    // The selection effect used to mark Starter Selection dismissed whenever the
    // models were not the starter, including a capability demo. That flag then
    // made this handler skip the reload. Only an explicit deselect keeps it.
    if (!userDismissedStarterRef.current) {
      clearStarterSelectionDismissed()
    }
    demoOverrideKeyRef.current = null
    setDefaultSelectionOverridden(false)
    // Empty the per-mode caches before applying the default, so a mode switch
    // cannot restore the demo pair or an empty cache over the load.
    clearAllModeCachesRef.current()
    setOriginalSelectedModels([])
    const defaultSelection = getDefaultSelection()
    const starterBlocked =
      defaultSelection?.systemKey === ANONYMOUS_STARTER_SYSTEM_KEY && isStarterSelectionDismissed()
    if (defaultSelection && !starterBlocked) {
      handleLoadModelSelection(defaultSelection.id)
    } else {
      setSelectedModels([])
    }
    collapseAllDropdowns()
    clearStreamingReasoningUi()
    setConversations([])
    setResponse(null)
    setClosedCards(new Set())
    setError(null)
    setIsModelsHidden(false)
    setCurrentVisibleComparisonId(null)
    setModelErrors({})
    setAttachedFiles([])
    setConversationWebSearchMode(null)

    window.scrollTo(0, 0)
    const scrollEl = document.scrollingElement ?? document.documentElement
    scrollEl.scrollTop = 0
    document.documentElement.scrollTop = 0
    document.body.scrollTop = 0
    const appEl = document.querySelector('.app') as HTMLElement | null
    if (appEl) appEl.scrollTop = 0
    const rootEl = document.getElementById('root')
    if (rootEl) rootEl.scrollTop = 0
  }

  const scrollConversationsToBottom = useCallback(() => {
    setTimeout(() => {
      const conversationContents = document.querySelectorAll('.conversation-content')
      conversationContents.forEach(content => {
        const userMessages = content.querySelectorAll('.conversation-message.user')
        if (userMessages.length > 0) {
          const lastUserMessage = userMessages[userMessages.length - 1]

          const messageRect = lastUserMessage.getBoundingClientRect()
          const containerRect = content.getBoundingClientRect()
          const relativeTop = messageRect.top - containerRect.top + content.scrollTop

          content.scrollTo({
            top: relativeTop,
            behavior: 'smooth',
          })
        } else {
          content.scrollTop = content.scrollHeight
        }
      })
    }, 100)
  }, [])

  const streamingConfig = useMemo(
    () => ({
      auth: { isAuthenticated, user, browserFingerprint, refreshToken },
      models: { selectedModels, modelsByProvider, originalSelectedModels },
      input: {
        input,
        attachedFiles,
        accurateInputTokens,
        webSearchEnabled: effectiveWebSearchEnabled,
        webSearchMode: effectiveWebSearchMode,
        conversationWebSearchEnabled,
        conversationWebSearchMode,
        userLocation,
        temperature,
        topP,
        maxTokens,
        reasoningEffort,
        modelMode,
        aspectRatio,
        imageSize,
        hasImageModels: selectedModels.some(id =>
          modelSupportsImageGeneration(id, modelsByProvider)
        ),
      },
      conversation: {
        conversations,
        isFollowUpMode,
        currentVisibleComparisonId,
      },
      credit: {
        creditBalance,
        anonymousCreditsRemaining,
        creditWarningType,
      },
      refs: {
        userCancelledRef,
        hasScrolledToResultsRef,
        scrolledToTopRef,
        shouldScrollToTopAfterFormattingRef,
        autoScrollPausedRef,
        userInteractingRef,
        lastScrollTopRef,
        lastAlignedRoundRef,
        isPageScrollingRef,
        scrollListenersRef,
        lastSubmittedInputRef,
      },
      modelErrors,
      suppressResultsAutoScroll: tutorialState.isActive,
    }),
    [
      isAuthenticated,
      user,
      browserFingerprint,
      refreshToken,
      selectedModels,
      modelsByProvider,
      originalSelectedModels,
      input,
      attachedFiles,
      accurateInputTokens,
      effectiveWebSearchEnabled,
      effectiveWebSearchMode,
      conversationWebSearchEnabled,
      conversationWebSearchMode,
      userLocation,
      temperature,
      topP,
      maxTokens,
      reasoningEffort,
      modelMode,
      aspectRatio,
      imageSize,
      conversations,
      isFollowUpMode,
      currentVisibleComparisonId,
      creditBalance,
      anonymousCreditsRemaining,
      creditWarningType,
      modelErrors,
      autoScrollPausedRef,
      hasScrolledToResultsRef,
      isPageScrollingRef,
      lastAlignedRoundRef,
      lastScrollTopRef,
      scrollListenersRef,
      userCancelledRef,
      userInteractingRef,
      tutorialState.isActive,
    ]
  )

  const streamingCallbacks = useMemo(
    () => ({
      state: {
        setError,
        setIsLoading,
        setResponse,
        setProcessingTime,
        setClosedCards,
        setModelErrors,
        setActiveResultTabs,
        setConversations,
        setInput,
        setIsModelsHidden,
        setShowDoneSelectingCard,
        setUserMessageTimestamp,
        setCurrentAbortController,
        setOriginalSelectedModels,
        setCurrentVisibleComparisonId,
        setAlreadyBrokenOutModels,
        setIsScrollLocked,
        setUsageCount,
        setIsFollowUpMode,
        setStreamingReasoningByModel,
        setStreamAnswerStartedByModel,
        setSearchStatusByModel,
        setSearchMetadataByModel,
        clearStreamingReasoningUi,
      },
      credit: {
        setAnonymousCreditsRemaining,
        setCreditBalance,
        setCreditWarningMessage,
        setCreditWarningType,
        setCreditWarningDismissible,
        dismissOverageActive,
      },
      helpers: {
        expandFiles,
        extractFileContentForStorage,
        getAttachedImagesForApi,
        setupScrollListener,
        cleanupScrollListener,
        saveConversationToLocalStorage,
        syncHistoryAfterComparison,
        loadHistoryFromAPI,
        getFirstUserMessage,
        getCreditWarningMessage,
        isLowCreditWarningDismissed,
        isOverageActiveDismissed,
        scrollConversationsToBottom,
        refreshUser,
      },
    }),
    [
      setError,
      setIsLoading,
      setResponse,
      setProcessingTime,
      setClosedCards,
      setModelErrors,
      setActiveResultTabs,
      setConversations,
      setInput,
      setIsModelsHidden,
      setShowDoneSelectingCard,
      setUserMessageTimestamp,
      setCurrentAbortController,
      setOriginalSelectedModels,
      setCurrentVisibleComparisonId,
      setAlreadyBrokenOutModels,
      setIsScrollLocked,
      setUsageCount,
      setIsFollowUpMode,
      setStreamingReasoningByModel,
      setStreamAnswerStartedByModel,
      setSearchStatusByModel,
      setSearchMetadataByModel,
      clearStreamingReasoningUi,
      setAnonymousCreditsRemaining,
      setCreditBalance,
      setCreditWarningMessage,
      setCreditWarningType,
      setCreditWarningDismissible,
      expandFiles,
      extractFileContentForStorage,
      getAttachedImagesForApi,
      setupScrollListener,
      cleanupScrollListener,
      saveConversationToLocalStorage,
      syncHistoryAfterComparison,
      loadHistoryFromAPI,
      getFirstUserMessage,
      getCreditWarningMessage,
      isLowCreditWarningDismissed,
      isOverageActiveDismissed,
      dismissOverageActive,
      scrollConversationsToBottom,
      refreshUser,
    ]
  )

  const { submitComparison } = useComparisonStreaming(streamingConfig, streamingCallbacks)

  const clearCapabilityDemoPendingSubmit = useCallback(() => {
    if (capabilityDemoSubmitTimeoutRef.current !== null) {
      window.clearTimeout(capabilityDemoSubmitTimeoutRef.current)
      capabilityDemoSubmitTimeoutRef.current = null
    }
    capabilityDemoScheduledPromptRef.current = null
    setCapabilityDemoComposerPause(false)
  }, [])

  const handleSubmitClick = () => {
    clearCapabilityDemoPendingSubmit()

    if (error && error.includes('Your input is too long for one or more of the selected models')) {
      setError(null)
    }

    if (animationTimeoutRef.current !== null) {
      window.clearTimeout(animationTimeoutRef.current)
      animationTimeoutRef.current = null
    }
    setIsAnimatingButton(false)
    setIsAnimatingTextarea(false)

    if (user && !user.is_verified) {
      setError(UNVERIFIED_EMAIL_COMPARISON_ERROR)
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }

    if (isImageGenerationConfigBlocked) {
      revealImageConfigConflict()
      modelsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }

    const userTier = isAuthenticated ? user?.subscription_tier || 'free' : 'unregistered'
    const creditsAllocated =
      creditBalance?.credits_allocated ??
      (isAuthenticated && user
        ? user.monthly_credits_allocated || getCreditAllocation(userTier)
        : getDailyCreditLimit(userTier) || getCreditAllocation(userTier))

    let currentCreditsRemaining: number
    if (!isAuthenticated && anonymousCreditsRemaining !== null) {
      currentCreditsRemaining = anonymousCreditsRemaining
    } else if (creditBalance !== null) {
      currentCreditsRemaining = getSpendableCreditsRemaining(creditBalance, userTier)
    } else if (isAuthenticated && user) {
      currentCreditsRemaining = Math.max(
        0,
        (user.monthly_credits_allocated || creditsAllocated) - (user.credits_used_this_period || 0)
      )
    } else {
      currentCreditsRemaining = creditsAllocated
    }

    if (currentCreditsRemaining <= 0) {
      const resetAt = creditBalance?.credits_reset_at
      const isPaid = !['unregistered', 'free'].includes(userTier)
      const ovCtx = {
        overage_enabled: creditBalance?.overage_enabled,
        overage_credits_used_this_period: creditBalance?.overage_credits_used_this_period,
        overage_limit_credits: creditBalance?.overage_limit_credits,
      }

      let warningType: 'overage_cap_hit' | 'none' = 'none'
      if (
        isPaid &&
        ovCtx.overage_enabled &&
        ovCtx.overage_limit_credits != null &&
        (ovCtx.overage_credits_used_this_period ?? 0) >= ovCtx.overage_limit_credits
      ) {
        warningType = 'overage_cap_hit'
      }

      const message = getCreditWarningMessage(
        warningType,
        userTier,
        0,
        0,
        resetAt,
        ovCtx,
        creditBalance?.credits_reset_shows_utc === true
      )
      setError(message)
      setCreditWarningMessage(null)
      setCreditWarningType(warningType)

      return
    }

    if (!isFollowUpMode) {
      setConversationWebSearchMode(webSearchMode)
    }

    submitComparison()
  }

  const handleSubmitClickRef = useRef(handleSubmitClick)
  handleSubmitClickRef.current = handleSubmitClick

  // --- Mobile capability-card demo handler ---
  const capabilityDemoLabels = useMemo(() => {
    if (!isCapabilityIconRowLayout) return undefined
    const labels: Record<string, string> = {}
    for (const [id, preset] of Object.entries(CAPABILITY_DEMO_PRESETS)) {
      labels[id] = preset.buttonLabel
    }
    return labels
  }, [isCapabilityIconRowLayout])

  const handleCapabilityDemo = useCallback(
    (tileId: string) => {
      if (isLoading || tutorialState.isActive || isFollowUpMode) return
      const preset = CAPABILITY_DEMO_PRESETS[tileId]
      if (!preset) return

      let pair = pickTwoDemoModels(tileId, modelsByProvider, isAuthenticated, user)
      let effectiveMode: 'text' | 'image' = preset.mode ?? 'text'

      // Fall back to text models when the user's tier has no image models available
      if (!pair && preset.mode === 'image') {
        pair = pickTwoDemoModels(tileId, modelsByProvider, isAuthenticated, user, 'text')
        effectiveMode = 'text'
      }
      if (!pair) return

      clearCapabilityDemoPendingSubmit()

      demoOverrideKeyRef.current = [...pair]
        .map(id => String(id))
        .sort()
        .join('\0')
      flushSync(() => {
        setInput(preset.prompt)
        setSelectedModels(pair!)
        setIsFollowUpMode(false)
        setAttachedFiles([])
        setDefaultSelectionOverridden(true)
        setModelMode(effectiveMode)
        if (effectiveMode === 'image') {
          setAspectRatio('1:1')
          setImageSize('1K')
        }
        setError(null)
      })

      capabilityDemoScheduledPromptRef.current = preset.prompt
      setCapabilityDemoComposerPause(true)

      requestAnimationFrame(() => {
        textareaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      })

      capabilityDemoSubmitTimeoutRef.current = window.setTimeout(() => {
        capabilityDemoSubmitTimeoutRef.current = null
        capabilityDemoScheduledPromptRef.current = null
        setCapabilityDemoComposerPause(false)
        if (isCapabilityIconRowLayout) {
          capabilityDemoWantTabsAttentionAfterThisRunRef.current = true
          capabilityDemoComparisonLoadingSeenRef.current = false
          setHighlightMobileCapabilityDemoModelTabs(false)
          setCapabilityDemoTabsAttentionEpoch(e => e + 1)
        }
        handleSubmitClickRef.current()
      }, CAPABILITY_DEMO_SUBMIT_DELAY_MS)
    },
    [
      isLoading,
      isFollowUpMode,
      tutorialState.isActive,
      modelsByProvider,
      isAuthenticated,
      user,
      clearCapabilityDemoPendingSubmit,
      setInput,
      setSelectedModels,
      setIsFollowUpMode,
      setAttachedFiles,
      setDefaultSelectionOverridden,
      setModelMode,
      setAspectRatio,
      setImageSize,
      setError,
      isCapabilityIconRowLayout,
    ]
  )

  const dismissMobileCapabilityDemoModelTabsHighlight = useCallback(() => {
    setHighlightMobileCapabilityDemoModelTabs(false)
  }, [])

  useEffect(() => {
    return () => {
      if (capabilityDemoSubmitTimeoutRef.current !== null) {
        window.clearTimeout(capabilityDemoSubmitTimeoutRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (!capabilityDemoComposerPause) return
    const scheduled = capabilityDemoScheduledPromptRef.current
    if (scheduled !== null && input !== scheduled) {
      clearCapabilityDemoPendingSubmit()
      capabilityDemoWantTabsAttentionAfterThisRunRef.current = false
      capabilityDemoComparisonLoadingSeenRef.current = false
    }
  }, [input, capabilityDemoComposerPause, clearCapabilityDemoPendingSubmit])

  useEffect(() => {
    if (!isCapabilityIconRowLayout) {
      capabilityDemoWantTabsAttentionAfterThisRunRef.current = false
      capabilityDemoComparisonLoadingSeenRef.current = false
      prevIsLoadingForCapabilityDemoTabsRef.current = isLoading
      setHighlightMobileCapabilityDemoModelTabs(false)
      return
    }

    const prev = prevIsLoadingForCapabilityDemoTabsRef.current
    prevIsLoadingForCapabilityDemoTabsRef.current = isLoading

    if (capabilityDemoWantTabsAttentionAfterThisRunRef.current && !prev && isLoading) {
      capabilityDemoComparisonLoadingSeenRef.current = true
    }

    if (
      capabilityDemoWantTabsAttentionAfterThisRunRef.current &&
      capabilityDemoComparisonLoadingSeenRef.current &&
      prev &&
      !isLoading
    ) {
      capabilityDemoWantTabsAttentionAfterThisRunRef.current = false
      capabilityDemoComparisonLoadingSeenRef.current = false

      const showResults = !!(response || conversations.length > 0)
      const visibleCount = conversations.filter(
        c => Boolean(c?.modelId) && !closedCards.has(c.modelId)
      ).length

      if (showResults && visibleCount >= 2) {
        setHighlightMobileCapabilityDemoModelTabs(true)
        setCapabilitySwipeHintNonce(n => n + 1)
      }
    }
  }, [isCapabilityIconRowLayout, isLoading, response, conversations, closedCards])

  useEffect(() => {
    if (!isCapabilityIconRowLayout || capabilityDemoTabsAttentionEpoch === 0) return
    const t = window.setTimeout(() => {
      if (
        capabilityDemoWantTabsAttentionAfterThisRunRef.current &&
        !capabilityDemoComparisonLoadingSeenRef.current
      ) {
        capabilityDemoWantTabsAttentionAfterThisRunRef.current = false
      }
    }, 6000)
    return () => window.clearTimeout(t)
  }, [capabilityDemoTabsAttentionEpoch, isCapabilityIconRowLayout])

  const renderUsagePreview = useCallback(() => {
    const regularToUse = selectedModels.length

    const poolExhausted =
      creditBalance !== null &&
      (creditBalance.credits_used_this_period ?? 0) >= creditBalance.credits_allocated
    const overageActive = poolExhausted && creditBalance?.overage_enabled === true
    const overageUsed = creditBalance?.overage_credits_used_this_period ?? 0
    const overageCost = (overageUsed * OVERAGE_USD_PER_CREDIT).toFixed(2)
    const overageLimit = creditBalance?.overage_limit_credits

    let creditsLabel: React.ReactNode
    if (overageActive) {
      const usagePart =
        overageLimit != null
          ? `${overageUsed.toLocaleString()} / ${overageLimit.toLocaleString()}`
          : `${overageUsed.toLocaleString()}`
      creditsLabel = (
        <>
          <strong>{usagePart}</strong> overage credits used (${overageCost})
        </>
      )
    } else {
      creditsLabel = (
        <>
          <strong>{Math.round(creditsRemaining)}</strong> credits remaining
        </>
      )
    }

    return (
      <div
        style={{
          marginTop: '0.5rem',
          fontSize: '0.825rem',
        }}
      >
        <span className="credits-remaining-wrapper">
          <span>
            <strong>{regularToUse}</strong> {regularToUse === 1 ? 'model' : 'models'} selected
            {' • '}
          </span>
          <Link to="/faq#credits-system" className="credits-remaining-link">
            {creditsLabel}
          </Link>
          <button
            type="button"
            className="credits-info-trigger"
            onClick={e => {
              e.preventDefault()
              setShowCreditsInfoModal(true)
            }}
            aria-label="Learn about credits"
          >
            {!useModalForTooltips && (
              <span className="credits-info-tooltip" role="tooltip">
                {CREDITS_MESSAGE}
              </span>
            )}
            <svg
              className="credits-info-icon"
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4" />
              <path d="M12 8h.01" />
            </svg>
          </button>
        </span>
      </div>
    )
  }, [selectedModels, creditsRemaining, creditBalance, setShowCreditsInfoModal])

  return (
    <div className="app">
      {user?.mock_mode_enabled && (
        <MockModeBanner isAnonymous={false} isDev={import.meta.env.DEV} />
      )}

      {!authLoading && !user && anonymousMockModeEnabled && (
        <MockModeBanner isAnonymous={true} isDev={true} />
      )}

      <>
        {showDoneSelectingCard && (
          <DoneSelectingCard onDone={handleDoneSelecting} onClose={handleDismissDoneSelecting} />
        )}

        <Navigation
          isAuthenticated={isAuthenticated}
          isAdmin={user?.is_admin || false}
          currentView={currentView}
          onViewChange={view => navigate(view === 'admin' ? '/admin' : '/')}
          onSignInClick={openLogin}
          onSignUpClick={openRegister}
          hideNavThemeToggleOnMobile
          tutorialWelcomeModalOpen={showWelcomeModal && !isAuthenticated}
          welcomeModalEverShown={welcomeModalEverShownRef.current}
          welcomeSkipFoldNonce={welcomeSkipFoldNonce}
        />

        <ExtensionSignedInBanner
          visible={showExtensionSignedInBanner}
          onDismiss={dismissExtensionSignedInBanner}
        />

        {/* Eager load: lazy ModalManager + Vite dev could load a second React copy and break hooks in modals. */}
        <ModalManager
          isAuthModalOpen={isAuthModalOpen}
          authModalMode={authModalMode}
          loginEmail={loginEmail}
          onAuthModalClose={closeAuthModal}
          showVerificationCodeModal={showVerificationCodeModal}
          showVerificationSuccessModal={showVerificationSuccessModal}
          showPasswordReset={showPasswordReset}
          userEmail={user?.email}
          onVerificationCodeModalClose={() => setShowVerificationCodeModal(false)}
          onVerificationCodeModalUseDifferentEmail={openLoginAfterVerificationCode}
          onVerificationComplete={handleVerified}
          onVerificationSuccessModalClose={() => setShowVerificationSuccessModal(false)}
          onPasswordResetClose={handlePasswordResetClose}
          disabledButtonInfo={disabledButtonInfo}
          onDisabledButtonInfoClose={() => setDisabledButtonInfo({ button: null, message: '' })}
          showTrialWelcomeModal={showTrialWelcomeModal}
          trialEndsAt={user?.trial_ends_at}
          trialUserEmail={user?.email}
          onTrialWelcomeModalClose={() => setShowTrialWelcomeModal(false)}
          disabledModelModalInfo={disabledModelModalInfo}
          onDisabledModelModalClose={() => setDisabledModelModalInfo(null)}
          onToggleHidePremiumModels={() => setHidePremiumModels(true)}
          onOpenSignUp={openRegister}
          modelTypeConflictType={modelTypeConflictType}
          onModelTypeConflictModalClose={() => setModelTypeConflictType(null)}
          imageConfigConflict={imageConfigConflict}
          aspectRatio={aspectRatio}
          imageSize={imageSize}
          modelsByProvider={modelsByProvider}
          onImageConfigConflictClose={() => {
            setModelsDropdownOpen('advanced')
            setImageConfigConflict(prev => {
              if (prev.conflictType === 'no-common-config') {
                imageConflictImpossibleDismissedKeyRef.current = [...selectedModels]
                  .sort()
                  .join(',')
              }
              return {
                conflictType: null,
                incompatibleModelIds: [],
                allImageModelIds: undefined,
              }
            })
          }}
        />

        <CreditsInfoModal
          isOpen={showCreditsInfoModal}
          onClose={() => setShowCreditsInfoModal(false)}
        />

        <ComparisonPageContent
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
          historyProps={{
            showHistoryDropdown,
            setShowHistoryDropdown,
            conversationHistory,
            isLoadingHistory,
            historyLimit,
            currentVisibleComparisonId,
            onLoadConversation: loadConversation,
            onDeleteConversation: deleteConversation,
            onToggleSaved: toggleConversationSaved,
          }}
          onSubmitClick={handleSubmitClick}
          onContinueConversation={handleContinueConversation}
          onNewComparison={handleNewComparison}
          renderUsagePreview={renderUsagePreview}
          selectedModels={selectedModels}
          followUpUnavailable={followUpUnavailable}
          modelsByProvider={displayModelsByProvider}
          onAccurateTokenCountChange={setAccurateInputTokens}
          creditsRemaining={creditsRemaining}
          selectionProps={{
            savedModelSelections,
            onSaveModelSelection: handleSaveModelSelection,
            onLoadModelSelection: handleLoadModelSelection,
            onDeleteModelSelection: deleteModelSelection,
            onSetDefaultSelection: setDefaultSelection,
            getDefaultSelectionId,
            getDefaultSelection,
            defaultSelectionOverridden,
            canSaveMoreSelections,
            maxSavedSelections,
          }}
          fileProps={{
            attachedFiles,
            setAttachedFiles,
            onExpandFiles: expandFiles,
            onRemoveAttachedImages,
          }}
          webSearchEnabled={effectiveWebSearchEnabled}
          webSearchMode={effectiveWebSearchMode}
          onWebSearchModeChange={isFollowUpMode ? undefined : setWebSearchMode}
          onWebSearchEnabledChange={isFollowUpMode ? undefined : setWebSearchEnabled}
          tutorialStep={tutorialState.currentStep}
          tutorialIsActive={tutorialState.isActive}
          modelsSectionRef={modelsSectionRef}
          creditWarningMessage={creditWarningMessage}
          creditWarningMessageRef={creditWarningMessageRef}
          creditWarningDismissible={creditWarningDismissible}
          creditBalance={creditBalance}
          onDismissCreditWarning={() => {
            if (creditWarningType === 'overage_active') {
              dismissOverageActive(creditBalance?.credits_reset_at)
            } else {
              const userTier = isAuthenticated ? user?.subscription_tier || 'free' : 'unregistered'
              const periodType =
                userTier === 'unregistered' || userTier === 'free' ? 'daily' : 'monthly'
              dismissLowCreditWarning(userTier, periodType, creditBalance?.credits_reset_at)
            }
          }}
          error={error}
          errorMessageRef={errorMessageRef}
          onDismissError={() => setError(null)}
          visionNoticeMessage={visionNoticeMessage}
          onDismissVisionNotice={() => setVisionNoticeMessage(null)}
          onOpenHelpMeChoose={openHelpMeChoose}
          imageGenerationSubmitBlocked={isImageGenerationConfigBlocked}
          imageGenerationNoSharedImageOptions={imageGenerationNoSharedImageOptions}
          onImageGenerationSubmitBlockedTap={revealImageConfigConflict}
          carouselProviders={carouselProviders}
          onCarouselProviderClick={handleCarouselProviderClick}
          capabilityDemoLabels={capabilityDemoLabels}
          onCapabilityDemo={isCapabilityIconRowLayout ? handleCapabilityDemo : undefined}
          composerDemoPauseHighlight={capabilityDemoComposerPause}
          modelsAreaProps={{
            hasAttachedImages,
            nonVisionModelsWarning,
            onOpenHelpMeChoose: openHelpMeChoose,
            helpMeChooseScrollCategoryId,
            onHelpMeChooseScrollCategoryDone: clearHelpMeChooseScrollCategory,
            onRemoveAttachedImages,
            modelMode,
            onModelModeChange: handleModelModeChange,
            modelsByProvider: displayModelsByProvider,
            allModelsByProvider: modelsByProvider,
            imageModelsDisabledForUnregistered: modelMode === 'image' && !isAuthenticated,
            isTutorialActive: tutorialState.isActive,
            tutorialProviderReveal,
            selectedModels,
            originalSelectedModels,
            openDropdowns,
            allModels,
            isLoadingModels,
            isLoading,
            isFollowUpMode,
            maxModelsLimit,
            hidePremiumModels,
            isModelsHidden,
            isAuthenticated,
            user,
            isWideLayout,
            isMobileLayout,
            response,
            conversations,
            modelsSectionRef,
            selectedModelsGridRef,
            onToggleDropdown: provider => {
              if (interceptProviderToggle(provider)) return
              toggleDropdown(provider)
            },
            onToggleModel: modelId => {
              const wouldAdd = !selectedModels.includes(modelId)
              // The select-step pause keeps the check visible. A second tap
              // would toggle it off and must be ignored until the step advances.
              if (!wouldAdd && isTutorialSelectionAckLocked(modelId)) return
              if (
                wouldAdd &&
                hasAttachedImages &&
                !modelSupportsVision(modelId, modelsByProvider)
              ) {
                setVisionNoticeMessage(
                  'This model cannot process images. Select a vision-capable model.'
                )
                return
              }
              if (wouldAdd) {
                const isImageGen = modelSupportsImageGeneration(modelId, modelsByProvider)
                const hasImageGen = selectedModels.some(id =>
                  modelSupportsImageGeneration(id, modelsByProvider)
                )
                const hasTextOnly = selectedModels.some(
                  id => !modelSupportsImageGeneration(id, modelsByProvider)
                )
                if (isImageGen && hasTextOnly) {
                  setModelTypeConflictType('text-to-image')
                  return
                }
                if (!isImageGen && hasImageGen) {
                  setModelTypeConflictType('image-to-text')
                  return
                }
              }
              const step = tutorialState.currentStep
              const ackTarget =
                tutorialState.isActive &&
                wouldAdd &&
                ((step === 'select-starter-model-1' && modelId === tutorialModelIds[0]) ||
                  (step === 'select-starter-model-2' && modelId === tutorialModelIds[1]))
              if (ackTarget) lockTutorialSelectionAck(modelId)
              handleModelToggle(modelId)
              if (wouldAdd) {
                const isImageGen = modelSupportsImageGeneration(modelId, modelsByProvider)
                setModelMode(isImageGen ? 'image' : 'text')
              }
            },
            onApplyCategoryPreset: modelIds => {
              const idsToApply = hasAttachedImages
                ? modelIds.filter(id => modelSupportsVision(id, modelsByProvider))
                : modelIds
              if (hasAttachedImages && idsToApply.length < modelIds.length) {
                setVisionNoticeMessage(
                  'Some models from this category cannot process images and were not added.'
                )
              }
              if (hasAttachedImages && idsToApply.length === 0) {
                setVisionNoticeMessage(
                  'No vision-capable models in this category. Try "Best for vision".'
                )
                return
              }
              const finalIds = idsToApply.length > 0 ? idsToApply : modelIds
              const allImageGen = finalIds.every(id =>
                modelSupportsImageGeneration(id, modelsByProvider)
              )
              const allText = finalIds.every(
                id => !modelSupportsImageGeneration(id, modelsByProvider)
              )
              if (allImageGen) setModelMode('image')
              else if (allText) setModelMode('text')
              handleApplyRecommendation(finalIds)
            },
            onToggleAllForProvider: toggleAllForProvider,
            onToggleModelsHidden: () => setIsModelsHidden(!isModelsHidden),
            onToggleHidePremiumModels: () => setHidePremiumModels(!hidePremiumModels),
            onCollapseAllDropdowns: collapseAllDropdowns,
            onShowDisabledButtonInfo: setDisabledButtonInfo,
            onClearAllModels: () => {
              userDismissedStarterRef.current = true
              setDefaultSelectionOverridden(true)
              markStarterSelectionDismissed()
              setSelectedModels([])
            },
            onSetDefaultSelectionOverridden: setDefaultSelectionOverridden,
            onClearConversations: () => {
              clearStreamingReasoningUi()
              setConversations([])
            },
            onClearResponse: () => setResponse(null),
            onExpandModelsSection: () => setIsModelsHidden(false),
            onError: setError,
            onShowDisabledModelModal: info => setDisabledModelModalInfo(info),
            onRetryModels: () => refetchModels(true),
            temperature,
            onTemperatureChange: setTemperature,
            topP,
            onTopPChange: setTopP,
            maxTokens,
            onMaxTokensChange: setMaxTokens,
            reasoningEffort,
            onReasoningEffortChange: setReasoningEffort,
            advancedSettings: { temperature, topP, maxTokens, reasoningEffort },
            maxTokensCap: effectiveMaxTokens,
            modelsDropdownOpen,
            onModelsDropdownChange: handleModelsDropdownChange,
            showImageConfig:
              modelMode === 'image' ||
              selectedModels.some(id => modelSupportsImageGeneration(id, modelsByProvider)),
            aspectRatio,
            onAspectRatioChange: handleAspectRatioChange,
            imageSize,
            onImageSizeChange: handleImageSizeChange,
            ...imageConfigOptions,
          }}
          onCancel={handleCancel}
          showResults={!!(response || conversations.length > 0)}
          showFloatingComposer={
            isFollowUpMode &&
            ((response?.metadata?.models_successful ?? 0) >= 1 ||
              conversations.some(c =>
                c.messages?.some(
                  m =>
                    m.type === 'assistant' &&
                    (m.content || '').trim().length > 0 &&
                    !isErrorMessage(m.content)
                )
              ))
          }
          resultsAreaProps={{
            conversations,
            closedCards,
            allModels: allModelsFlatForComposer,
            activeResultTabs,
            modelProcessingStates,
            modelErrorStates,
            breakoutPhase,
            isComparisonLoading: isLoading,
            isScrollLocked,
            showExportMenu,
            isMobileLayout,
            isTutorialActive: tutorialState.isActive,
            tutorialStep: tutorialState.currentStep,
            exportMenuRef,
            onToggleScrollLock: () => setIsScrollLocked(!isScrollLocked),
            onToggleExportMenu: () => setShowExportMenu(!showExportMenu),
            onExport: handleExport,
            onShare: handleShare,
            isSharing,
            canShare,
            onShowAllResults: showAllResults,
            onScreenshot: handleScreenshot,
            onCopyResponse: handleCopyResponse,
            onCloseCard: closeResultCard,
            onSwitchTab: switchResultTab,
            onBreakout: handleBreakout,
            onHideOthers: hideAllOtherModels,
            onCopyMessage: handleCopyMessage,
            streamingReasoningByModel: effectiveStreamingReasoningByModel,
            streamAnswerStartedByModel,
            searchStatusByModel,
            searchMetadataByModel,
            highlightMobileCapabilityDemoModelTabs:
              isCapabilityIconRowLayout && highlightMobileCapabilityDemoModelTabs,
            onDismissMobileCapabilityDemoModelTabsHighlight:
              dismissMobileCapabilityDemoModelTabsHighlight,
            tutorialSwipeHintNonce,
            capabilitySwipeHintNonce,
            showSignedOutSwipeHint: !isAuthenticated,
            onOpenHelpMeChoose: openHelpMeChoose,
            webSearchEnabled,
            verdictAuthenticated: isAuthenticated,
            verdictServerConversationId: currentVisibleComparisonId,
            verdictToken:
              typeof response?.metadata?.verdict_token === 'string'
                ? response.metadata.verdict_token
                : null,
          }}
        />

        {tutorialState.isActive ? (
          <Suspense fallback={null}>
            <MobileTutorialProviderRevealBridge
              enabled
              isActive
              step={tutorialState.currentStep}
              firstProvider={tutorialStarterEntries[0]?.provider ?? ''}
              secondProvider={tutorialStarterEntries[1]?.provider ?? ''}
              openDropdowns={openDropdowns}
              setOpenDropdowns={setOpenDropdowns}
              completeStep={completeStep}
              onChange={setProviderRevealBridge}
            />
          </Suspense>
        ) : null}
        <Suspense fallback={null}>
          <TutorialManagerLazy
            showWelcomeModal={showWelcomeModal}
            setShowWelcomeModal={setShowWelcomeModal}
            isAuthenticated={isAuthenticated}
            user={user}
            resetAppStateForTutorial={resetAppStateForTutorial}
            startTutorial={handleStartTutorial}
            skipTutorial={skipTutorial}
            isTouchDevice={isTouchDevice}
            currentView={currentView}
            isMobileLayout={isMobileLayout}
            modelsByProvider={displayModelsByProvider}
            tutorialModelIds={tutorialModelIds}
            tutorialSplitModelSteps={tutorialSplitModelSteps}
            tutorialStarterEntries={tutorialStarterEntries}
            tutorialVisibleStepOrder={tutorialVisibleStepOrder}
            tutorialProviderNamesForStep={tutorialProviderNamesForStep}
            openDropdowns={openDropdowns}
            selectedModels={selectedModels}
            input={input}
            tutorialState={tutorialState}
            completeStep={completeStep}
            isFollowUpMode={isFollowUpMode}
            tutorialHasCompletedComparison={tutorialHasCompletedComparison}
            tutorialHasBreakout={tutorialHasBreakout}
            tutorialHasSavedSelection={tutorialHasSavedSelection}
            showHistoryDropdown={showHistoryDropdown}
            isLoading={isLoading}
            streamAnswerStarted={streamAnswerStarted}
            followUpSubmitStarted={followUpSubmitStarted}
            deferProviderExpandCompletion={deferProviderExpandCompletion}
            setTutorialHasCompletedComparison={setTutorialHasCompletedComparison}
            setTutorialHasBreakout={setTutorialHasBreakout}
            setTutorialHasSavedSelection={setTutorialHasSavedSelection}
            onTutorialWelcomeSkipped={() => setWelcomeSkipFoldNonce(n => n + 1)}
          />
        </Suspense>
      </>
    </div>
  )
}
