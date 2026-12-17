import React, {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type SetStateAction,
} from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'

import { BREAKPOINT_MOBILE, DAILY_CREDIT_LIMITS, TIER_PRICING } from '../../config/constants'
import { useSpeechRecognition, useResponsive } from '../../hooks'
import { heroPromptExtraPx } from '../../hooks/computeHeroPricingLineTop'
import { useCenteredPricingLine } from '../../hooks/useCenteredPricingLine'
import type { TutorialStep } from '../../hooks/useTutorial'
import type { User, ModelConversation } from '../../types'
import type { ModelsByProvider } from '../../types/models'
import { getFirstFileFromClipboard } from '../../utils/clipboardFiles'
import { showNotification } from '../../utils/error'
import {
  getActiveFollowUpComposerSeat,
  subscribeFollowUpComposerSeat,
} from '../../utils/followUpActiveComposer'
import { StyledTooltip } from '../shared'

import { ActionButtonTooltipModal, type ComposerTooltipButtonId } from './ActionButtonTooltipModal'
import { addFileInfoSheetMessage } from './addFileInfoSheetMessage'
import { AttachmentChips } from './AttachmentChips'
import type { FileProps, HistoryProps, SelectionProps } from './ComparisonFormTypes'
import { ContextWarning } from './ContextWarning'
import { DisabledButtonInfoModal } from './DisabledButtonInfoModal'
import {
  FileUpload,
  type AttachedFile,
  type FileUploadHandle,
  type StoredAttachedFile,
} from './FileUpload'
import { FormHeader } from './FormHeader'
import { HistoryDropdown } from './HistoryDropdown'
import { MicPermissionPanel } from './MicPermissionPanel'
import { SavedSelectionsDropdown } from './SavedSelectionsDropdown'
import { SelectedModelIcons } from './SelectedModelIcons'
import { TokenUsageDisplay, type TokenUsageInfo } from './TokenUsageDisplay'
import { getTooltipModalSuppressed } from './tooltipModalStorage'

/** Add File and web search ask before they act. Voice and Submit still say Got it. */
function composerSheetConfirmsWithProceed(buttonId: ComposerTooltipButtonId): boolean {
  return buttonId === 'add-file' || buttonId === 'web-search'
}

/** Touch sheet for turning web search on. Same shape as the clear/collapse hints. */
export const WEB_SEARCH_ENABLE_SHEET_MESSAGE = 'Enables web search for this comparison.'

/** Used if the sheet is open while web search is already on. */
export const WEB_SEARCH_DISABLE_SHEET_MESSAGE = 'Disables web search for this comparison.'

function submitIncompleteComposerTooltip(hasPrompt: boolean, hasModels: boolean): string {
  if (!hasPrompt && !hasModels) return 'Enter your input, and select models below'
  if (hasPrompt && !hasModels) return 'Before submitting, select models below'
  return 'Before submitting, enter your input'
}

function WebSearchGlobeIcon({ includeTestId = true }: { includeTestId?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ width: '20px', height: '20px', display: 'block' }}
      data-testid={includeTestId ? 'web-search-globe-icon' : undefined}
      aria-hidden
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <path
        d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function dataTransferHasFiles(dt: DataTransfer | null): boolean {
  if (!dt?.types) return false
  return Array.from(dt.types as unknown as string[]).includes('Files')
}

export type { AttachedFile, StoredAttachedFile }
export type { HistoryProps, SelectionProps, FileProps } from './ComparisonFormTypes'

interface ComparisonFormProps {
  input: string
  setInput: Dispatch<SetStateAction<string>>
  textareaRef: React.RefObject<HTMLTextAreaElement | null>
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
  renderUsagePreview: () => React.ReactNode
  selectedModels: string[]
  /** When true, this conversation has no models left to continue. */
  followUpUnavailable?: boolean
  modelsByProvider: ModelsByProvider
  onAccurateTokenCountChange?: (totalInputTokens: number | null) => void
  creditsRemaining: number
  selectionProps: SelectionProps
  fileProps: FileProps
  webSearchEnabled?: boolean
  onWebSearchEnabledChange?: (enabled: boolean) => void
  tutorialStep?: TutorialStep | null
  tutorialIsActive?: boolean
  modelsSectionRef?: React.RefObject<HTMLDivElement | null>
  composerFloating?: boolean
  /** Portals the “below hero” composer into this node (after results, before footer). Mobile: in-flow; desktop: fixed draggable + flow spacer. */
  afterResultsComposerSlotTarget?: HTMLElement | null
  /** When provided, enables hero CTA and FormHeader to open Help me choose (scroll, expand, open dropdown) */
  onOpenHelpMeChoose?: (options?: { scrollToCategoryId?: string }) => void
  /** When true, submit is blocked until image aspect ratio & size match all selected image models */
  imageGenerationSubmitBlocked?: boolean
  /**
   * When true with imageGenerationSubmitBlocked: models share no valid aspect+size combo;
   * tooltip directs user to change selection, not Advanced.
   */
  imageGenerationNoSharedImageOptions?: boolean
  /** Fired when user clicks submit while only blocked by image config (opens conflict UI) */
  onImageGenerationSubmitBlockedTap?: () => void
  /** Mobile capability demo: pulse composer while prefilled prompt is visible before auto-submit */
  composerDemoPauseHighlight?: boolean
}

export const ComparisonForm = memo<ComparisonFormProps>(
  ({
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
    webSearchEnabled: webSearchEnabledProp,
    onWebSearchEnabledChange,
    tutorialStep,
    tutorialIsActive = false,
    modelsSectionRef,
    composerFloating = false,
    afterResultsComposerSlotTarget = null,
    onOpenHelpMeChoose,
    imageGenerationSubmitBlocked = false,
    imageGenerationNoSharedImageOptions = false,
    onImageGenerationSubmitBlockedTap,
    composerDemoPauseHighlight = false,
  }) => {
    const blockPromptStepForTutorial =
      tutorialIsActive && (tutorialStep === 'enter-prompt' || tutorialStep === 'enter-prompt-2')
    // Step 8 reviews the new responses and also blocks submit. Steps 9 and 10
    // keep the history and save controls, and the prompt stays read-only:
    // typing, paste, drop, dictation, and Enter do not change the text.
    const lockReviewComposer = tutorialIsActive && tutorialStep === 'view-follow-up-results'
    const lockComposerText =
      tutorialIsActive &&
      (tutorialStep === 'view-follow-up-results' ||
        tutorialStep === 'history-dropdown' ||
        tutorialStep === 'save-selection')
    const lockReviewComposerRef = useRef(false)
    const lockComposerTextRef = useRef(false)
    lockReviewComposerRef.current = lockReviewComposer
    lockComposerTextRef.current = lockComposerText

    const activeFollowUpSeat = useSyncExternalStore(
      subscribeFollowUpComposerSeat,
      getActiveFollowUpComposerSeat,
      getActiveFollowUpComposerSeat
    )
    const heroMirrorFollowUpLive =
      tutorialIsActive && tutorialStep === 'follow-up' && activeFollowUpSeat === 'top'
    const allowHeroMirrorTutorialPointer =
      tutorialIsActive && (tutorialStep === 'history-dropdown' || tutorialStep === 'save-selection')
    const heroMirrorInteractive = allowHeroMirrorTutorialPointer || heroMirrorFollowUpLive

    const { showHistoryDropdown, setShowHistoryDropdown } = historyProps
    const [savedSelectionsCloseRequest, setSavedSelectionsCloseRequest] = useState(0)
    const handleStartOver = () => {
      setShowHistoryDropdown(false)
      setSavedSelectionsCloseRequest(request => request + 1)
      onNewComparison()
    }
    const { attachedFiles, setAttachedFiles, onExpandFiles } = fileProps

    const [webSearchEnabledInternal, setWebSearchEnabledInternal] = useState(false)
    const webSearchEnabled =
      webSearchEnabledProp !== undefined ? webSearchEnabledProp : webSearchEnabledInternal
    const setWebSearchEnabled = onWebSearchEnabledChange || setWebSearchEnabledInternal

    const selectedModelsWithWebSearch = useMemo(() => {
      return selectedModels.filter(modelId => {
        const idStr = String(modelId)
        for (const providerModels of Object.values(modelsByProvider)) {
          const model = providerModels.find(m => String(m.id) === idStr)
          if (model?.supports_web_search) return true
        }
        return false
      })
    }, [selectedModels, modelsByProvider])
    const canEnableWebSearch = selectedModelsWithWebSearch.length > 0
    const webSearchLocked = isFollowUpMode
    const webSearchControlDisabled = webSearchLocked || !canEnableWebSearch || isLoading
    const webSearchFollowUpTooltip =
      'Web search is fixed for this conversation. Start over to change it.'

    const {
      isTouchDevice,
      isSmallLayout,
      isMobileLayout,
      isTabletLayout,
      prefersFinePointerHover,
      useModalForTooltips,
    } = useResponsive()
    /** Native disabled breaks portal tooltips and washes out the globe; follow-up uses aria-only lock on desktop. */
    const webSearchButtonNativeDisabled =
      !isTouchDevice && webSearchControlDisabled && !webSearchLocked
    const webSearchButtonClassName = [
      'textarea-icon-button',
      'web-search-button',
      webSearchEnabled ? 'active' : '',
      webSearchLocked ? 'web-search-locked' : '',
      webSearchControlDisabled && isTouchDevice ? 'touch-disabled' : '',
    ]
      .filter(Boolean)
      .join(' ')
    const isMobileOrTablet = isMobileLayout || isTabletLayout
    /** Touch-first toolbar (tap modals, no hover tooltips). False when viewport is wide or when user has a mouse on a narrow viewport. */
    const useTouchFirstComposerChrome = isMobileOrTablet && !prefersFinePointerHover
    /** Match models/help tooltips: no hover bubbles on tablet or wide touch slates — use ActionButton tooltip modals instead. */
    const showComposerStyledTooltips = !useModalForTooltips && !tutorialIsActive

    const [tokenUsageInfo, setTokenUsageInfo] = useState<TokenUsageInfo | null>(null)
    const [disabledButtonInfo, setDisabledButtonInfo] = useState<{
      button: 'websearch' | 'submit' | null
      message: string
    }>({ button: null, message: '' })

    const [tooltipModalButton, setTooltipModalButton] = useState<ComposerTooltipButtonId | null>(
      null
    )

    const [isDraggingOver, setIsDraggingOver] = useState(false)
    const [showPageFileDropOverlay, setShowPageFileDropOverlay] = useState(false)
    const fileDragDepthRef = useRef(0)
    const fileUploadRef = useRef<FileUploadHandle>(null)
    const mirrorTextareaRef = useRef<HTMLTextAreaElement>(null)
    const savedSelectionsDropdownSlotRef = useRef<HTMLDivElement>(null)
    const mirrorSavedSelectionsSlotRef = useRef<HTMLDivElement>(null)
    const baseInputWhenSpeechStartedRef = useRef<string>('')
    const mobileBaseInputRef = useRef<string>('')
    const pricingLineRef = useRef<HTMLDivElement>(null)
    const showHeroPricingLine = !isFollowUpMode && !isAuthenticated
    // The line is portaled onto the hero so `bottom: 1rem` is the hero border.
    // The composer’s transform would otherwise be the containing block.
    const [pricingHost, setPricingHost] = useState<HTMLElement | null>(null)
    useLayoutEffect(() => {
      const hero = document.querySelector('.hero-section')
      if (hero instanceof HTMLElement) setPricingHost(hero)
    }, [])
    const pricingLayoutRevision = useMemo(
      () =>
        [
          isFollowUpMode ? 1 : 0,
          composerFloating ? 1 : 0,
          tutorialIsActive ? 1 : 0,
          tutorialStep ?? '',
          selectedModels.length,
          creditsRemaining,
          isLoading ? 1 : 0,
          pricingHost ? 1 : 0,
        ].join('|'),
      [
        isFollowUpMode,
        composerFloating,
        tutorialIsActive,
        tutorialStep,
        selectedModels.length,
        creditsRemaining,
        isLoading,
        pricingHost,
      ]
    )
    useCenteredPricingLine(pricingLineRef, showHeroPricingLine, pricingLayoutRevision)
    const currentInputRef = useRef<string>(input)

    const handleSpeechResult = useCallback(
      (transcript: string, isFinal: boolean) => {
        if (lockComposerTextRef.current) return
        const isMobileMode =
          typeof navigator !== 'undefined' &&
          /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)

        if (isMobileMode) {
          const mobileBase = mobileBaseInputRef.current
          if (isFinal) {
            const newInput = mobileBase + (mobileBase && transcript ? ' ' : '') + transcript
            setInput(newInput)
            mobileBaseInputRef.current = newInput
          } else {
            const newInput = mobileBase + (mobileBase && transcript ? ' ' : '') + transcript
            setInput(newInput)
          }
        } else {
          const baseInput = baseInputWhenSpeechStartedRef.current
          const newInput = baseInput + (baseInput && transcript ? ' ' : '') + transcript
          setInput(newInput)
        }
      },
      [setInput]
    )

    const {
      isListening: isSpeechListening,
      isSupported: isSpeechSupported,
      startListening: startSpeechListening,
      stopListening: stopSpeechListening,
      error: speechError,
      micGuide,
      micGuideBusy,
      dismissMicGuide,
      browserSupport: speechBrowserSupport,
    } = useSpeechRecognition(handleSpeechResult)

    useEffect(() => {
      if (!lockComposerText) return
      textareaRef.current?.blur()
      stopSpeechListening()
    }, [lockComposerText, stopSpeechListening, textareaRef])

    useEffect(() => {
      if (speechError) showNotification(speechError, 'error')
    }, [speechError])

    useEffect(() => {
      currentInputRef.current = input
      if (!isSpeechListening) mobileBaseInputRef.current = input
    }, [input, isSpeechListening])

    const prevIsListeningRef = useRef<boolean>(false)
    useEffect(() => {
      const wasListening = prevIsListeningRef.current
      prevIsListeningRef.current = isSpeechListening
      if (isSpeechListening && !wasListening) {
        const currentInput = currentInputRef.current
        baseInputWhenSpeechStartedRef.current = currentInput
        mobileBaseInputRef.current = currentInput
      } else if (!isSpeechListening && wasListening) {
        baseInputWhenSpeechStartedRef.current = ''
      }
    }, [isSpeechListening])

    const inputTrimmed = input.trim()
    const tokenUsageExceeded = tokenUsageInfo?.isExceeded ?? false

    const getTooltipModalConfig = useCallback(
      (buttonId: ComposerTooltipButtonId): { title: string; message: string } => {
        switch (buttonId) {
          case 'add-file':
            return { title: 'Add File', message: addFileInfoSheetMessage(useModalForTooltips) }
          case 'voice':
            return {
              title: 'Voice Input',
              message: isSpeechListening ? 'Stop recording' : 'Start voice input',
            }
          case 'web-search':
            return {
              title: 'Web Search',
              message: webSearchLocked
                ? webSearchFollowUpTooltip
                : !canEnableWebSearch
                  ? 'Select a web-enabled model'
                  : webSearchEnabled
                    ? WEB_SEARCH_DISABLE_SHEET_MESSAGE
                    : WEB_SEARCH_ENABLE_SHEET_MESSAGE,
            }
          case 'submit':
            return {
              title: 'Submit',
              message:
                creditsRemaining <= 0
                  ? 'You have run out of credits'
                  : isLoading
                    ? 'Submit'
                    : !inputTrimmed || selectedModels.length === 0
                      ? submitIncompleteComposerTooltip(
                          inputTrimmed.length > 0,
                          selectedModels.length > 0
                        )
                      : imageGenerationSubmitBlocked
                        ? imageGenerationNoSharedImageOptions
                          ? 'These image models do not share any aspect ratio and resolution that works for all of them. Change your model selection—Advanced cannot fix this combination.'
                          : 'Adjust Advanced options below so aspect ratio and image size work for every selected image model.'
                        : isFollowUpMode && tokenUsageExceeded
                          ? 'Input capacity exceeded - inputs may be truncated'
                          : 'Submit',
            }
        }
      },
      [
        useModalForTooltips,
        isSpeechListening,
        canEnableWebSearch,
        webSearchEnabled,
        webSearchLocked,
        webSearchFollowUpTooltip,
        creditsRemaining,
        imageGenerationSubmitBlocked,
        imageGenerationNoSharedImageOptions,
        isLoading,
        inputTrimmed,
        selectedModels.length,
        isFollowUpMode,
        tokenUsageExceeded,
      ]
    )

    const handleTooltipModalConfirm = useCallback(
      (buttonId: ComposerTooltipButtonId) => {
        switch (buttonId) {
          case 'add-file':
            if (lockComposerTextRef.current) break
            fileUploadRef.current?.openFilePicker()
            break
          case 'voice':
            if (lockComposerTextRef.current) break
            if (isSpeechListening) stopSpeechListening()
            else startSpeechListening()
            break
          case 'web-search':
            if (!webSearchLocked) setWebSearchEnabled(true)
            break
          case 'submit':
            if (lockReviewComposerRef.current) break
            if (isFollowUpMode) onContinueConversation()
            else onSubmitClick()
            break
        }
      },
      [
        isSpeechListening,
        stopSpeechListening,
        startSpeechListening,
        setWebSearchEnabled,
        webSearchLocked,
        isFollowUpMode,
        onContinueConversation,
        onSubmitClick,
      ]
    )

    const handleDisabledButtonTap = useCallback(
      (button: 'websearch' | 'submit') => {
        if (!isTouchDevice) return
        let message = ''
        if (button === 'websearch') {
          if (webSearchLocked) {
            message = webSearchFollowUpTooltip
          } else if (!canEnableWebSearch) {
            message =
              'Web search requires at least one model that supports web search. Select a model with the 🌐 icon in the model selection area to enable this feature.'
          } else if (isLoading) {
            message =
              'Web search cannot be toggled while a comparison is in progress. Please wait for the current comparison to complete.'
          }
        } else if (button === 'submit') {
          if (creditsRemaining <= 0) {
            message =
              'You have run out of credits. Open the account menu → Upgrade plan to subscribe, use metered overage on paid tiers when enabled, or wait for your balance to reset.'
          } else if (isLoading) {
            message =
              'Please wait for the current comparison to complete before submitting a new one.'
          } else if (!input.trim() || selectedModels.length === 0) {
            if (!input.trim() && selectedModels.length === 0) {
              message = isFollowUpMode
                ? 'To submit a follow-up, please enter your question or code and ensure at least one model is selected.'
                : 'To submit, please enter a prompt in the text area and select at least one AI model to compare.'
            } else if (!input.trim()) {
              message = isFollowUpMode
                ? 'Please enter your follow-up question or code in the text area before submitting.'
                : 'Please enter a prompt in the text area before submitting.'
            } else {
              message =
                'Please select at least one AI model from the model selection area before submitting.'
            }
          }
        }
        if (message) setDisabledButtonInfo({ button, message })
      },
      [
        isTouchDevice,
        canEnableWebSearch,
        webSearchLocked,
        webSearchFollowUpTooltip,
        isLoading,
        creditsRemaining,
        isFollowUpMode,
        input,
        selectedModels.length,
      ]
    )

    const resetPageFileDrag = useCallback(() => {
      fileDragDepthRef.current = 0
      setShowPageFileDropOverlay(false)
      setIsDraggingOver(false)
    }, [])

    const blockGlobalFileDropOverlay = useCallback(() => {
      if (isLoading) return true
      if (tutorialIsActive) return true
      if (document.querySelector('.tutorial-welcome-backdrop')) return true
      return false
    }, [isLoading, tutorialIsActive])

    useEffect(() => {
      if (blockGlobalFileDropOverlay()) resetPageFileDrag()
    }, [blockGlobalFileDropOverlay, resetPageFileDrag])

    useEffect(() => {
      const onDragEnter = (e: DragEvent) => {
        if (!dataTransferHasFiles(e.dataTransfer)) return
        if (blockGlobalFileDropOverlay()) return
        e.preventDefault()
        fileDragDepthRef.current += 1
        if (fileDragDepthRef.current === 1) {
          setShowPageFileDropOverlay(true)
          setIsDraggingOver(true)
        }
      }

      const onDragLeave = (e: DragEvent) => {
        if (fileDragDepthRef.current === 0) return
        e.preventDefault()
        fileDragDepthRef.current -= 1
        if (fileDragDepthRef.current <= 0) {
          fileDragDepthRef.current = 0
          setShowPageFileDropOverlay(false)
          setIsDraggingOver(false)
        }
      }

      const onDragOver = (e: DragEvent) => {
        if (!dataTransferHasFiles(e.dataTransfer)) return
        if (blockGlobalFileDropOverlay()) return
        e.preventDefault()
      }

      const onDragEnd = () => {
        resetPageFileDrag()
      }

      window.addEventListener('dragenter', onDragEnter, true)
      window.addEventListener('dragleave', onDragLeave, true)
      window.addEventListener('dragover', onDragOver, true)
      window.addEventListener('dragend', onDragEnd, false)

      return () => {
        window.removeEventListener('dragenter', onDragEnter, true)
        window.removeEventListener('dragleave', onDragLeave, true)
        window.removeEventListener('dragover', onDragOver, true)
        window.removeEventListener('dragend', onDragEnd, false)
      }
    }, [blockGlobalFileDropOverlay, resetPageFileDrag])

    const handleDragEnter = useCallback((e: React.DragEvent<HTMLElement>) => {
      e.preventDefault()
      e.stopPropagation()
      if (dataTransferHasFiles(e.dataTransfer)) setIsDraggingOver(true)
    }, [])

    const handleDragOver = useCallback((e: React.DragEvent<HTMLElement>) => {
      e.preventDefault()
      e.stopPropagation()
      if (dataTransferHasFiles(e.dataTransfer)) setIsDraggingOver(true)
    }, [])

    const handleDragLeave = useCallback(
      (e: React.DragEvent<HTMLElement>) => {
        e.preventDefault()
        e.stopPropagation()
        if (showPageFileDropOverlay) return
        const relatedTarget = e.relatedTarget as Node | null
        const currentTarget = e.currentTarget
        if (!relatedTarget) {
          setIsDraggingOver(false)
          return
        }
        const composer = currentTarget.closest('.composer')
        if (composer && !composer.contains(relatedTarget)) setIsDraggingOver(false)
      },
      [showPageFileDropOverlay]
    )

    const handleDrop = useCallback(
      async (e: React.DragEvent<HTMLElement>) => {
        e.preventDefault()
        e.stopPropagation()
        resetPageFileDrag()
        if (lockComposerTextRef.current) return
        if (!dataTransferHasFiles(e.dataTransfer)) return
        const file = e.dataTransfer.files?.[0]
        if (!file) return
        await fileUploadRef.current?.processFile(file)
      },
      [resetPageFileDrag]
    )

    const processClipboardPaste = useCallback(async (event: Event) => {
      const clipboardData =
        'clipboardData' in event ? (event as ClipboardEvent).clipboardData : null
      const file = getFirstFileFromClipboard(clipboardData)
      if (!file) return
      event.preventDefault()
      await fileUploadRef.current?.processFile(file)
    }, [])

    // Native listener: programmatic paste in Firefox uses a plain Event with clipboardData;
    // React's onPaste can miss file payloads on that path in some browsers.
    useLayoutEffect(() => {
      const textarea = textareaRef.current
      if (!textarea) return undefined
      const listener = (event: Event) => {
        if (lockComposerTextRef.current) {
          event.preventDefault()
          return
        }
        void processClipboardPaste(event)
      }
      textarea.addEventListener('paste', listener)
      return () => textarea.removeEventListener('paste', listener)
    }, [processClipboardPaste, composerFloating, afterResultsComposerSlotTarget, textareaRef])

    const adjustTextareaHeight = useCallback(() => {
      if (!textareaRef.current) return
      const textarea = textareaRef.current
      const isMobile = window.innerWidth <= BREAKPOINT_MOBILE
      const computedStyle = window.getComputedStyle(textarea)
      const fontSize = parseFloat(computedStyle.fontSize)
      const lineHeight = parseFloat(computedStyle.lineHeight) || fontSize * (isMobile ? 1.25 : 1.6)
      const paddingTop = parseFloat(computedStyle.paddingTop)
      const paddingBottom = parseFloat(computedStyle.paddingBottom)
      const parsedMin = parseFloat(computedStyle.minHeight)
      const cssMinHeight =
        Number.isFinite(parsedMin) && parsedMin > 0 ? parsedMin : isMobile ? 40 : 44
      const maxLines = isMobile ? 3 : 5
      const maxLinesHeight = lineHeight * maxLines
      const maxHeight = maxLinesHeight + paddingTop + paddingBottom
      const calculatedMinHeight = lineHeight + paddingTop + paddingBottom
      const minHeight = Math.max(calculatedMinHeight, cssMinHeight)
      // Measure content height (minimal height + read + set final all in sync block - no visible collapse)
      textarea.style.height = '1px'
      const scrollHeight = textarea.scrollHeight
      const isEmpty = !input.trim()
      const newHeight = isEmpty
        ? cssMinHeight
        : Math.min(Math.max(scrollHeight, minHeight), maxHeight)
      textarea.style.height = `${newHeight}px`
      // Grow the hero by the same amount the prompt box grew. 0 while empty, so
      // the default stack stays at its pre-#403 offset from the hero top.
      const hero = textarea.closest('.hero-section')
      if (hero instanceof HTMLElement) {
        hero.style.setProperty(
          '--hero-prompt-extra',
          `${heroPromptExtraPx(newHeight, cssMinHeight)}px`
        )
      }
      if (scrollHeight > maxHeight) {
        textarea.style.overflowY = 'auto'
      } else {
        textarea.style.overflowY = 'hidden'
        textarea.scrollTop = 0
      }
    }, [input, textareaRef])

    const scrollToCurrentLine = useCallback(() => {
      if (!textareaRef.current) return
      const textarea = textareaRef.current
      const isMobile = window.innerWidth <= BREAKPOINT_MOBILE
      if (!isMobile) return
      if (textarea.scrollHeight > textarea.clientHeight) {
        textarea.scrollTop = textarea.scrollHeight - textarea.clientHeight
      }
    }, [textareaRef])

    useLayoutEffect(() => {
      adjustTextareaHeight()
      if (isSpeechListening) {
        scrollToCurrentLine()
      }
      // Keep mirror textarea height in sync with the real textarea so the hero
      // placeholder occupies exactly the same space — prevents layout shift.
      if (mirrorTextareaRef.current && textareaRef.current) {
        mirrorTextareaRef.current.style.height = textareaRef.current.style.height
        mirrorTextareaRef.current.style.overflowY = textareaRef.current.style.overflowY
      }
    }, [
      input,
      adjustTextareaHeight,
      isSpeechListening,
      scrollToCurrentLine,
      textareaRef,
      mirrorTextareaRef,
    ])

    useEffect(() => {
      if (!isTouchDevice && !tutorialStep && textareaRef.current) {
        const attemptFocus = () => {
          const textarea = textareaRef.current
          if (!textarea) return false
          const rect = textarea.getBoundingClientRect()
          if (rect.width > 0 && rect.height > 0 && !textarea.disabled) {
            const hasBlockingModal = document.querySelector(
              '.tutorial-welcome-backdrop, .tutorial-backdrop, [role="dialog"]'
            )
            if (!hasBlockingModal) {
              textarea.focus()
              return true
            }
          }
          return false
        }
        requestAnimationFrame(() => {
          if (attemptFocus()) return
          const t1 = setTimeout(() => {
            if (attemptFocus()) return
            setTimeout(attemptFocus, 300)
          }, 100)
          return () => clearTimeout(t1)
        })
      }
    }, [isTouchDevice, tutorialStep, textareaRef])

    useEffect(() => {
      let resizeTimeout: ReturnType<typeof setTimeout>
      const handleResize = () => {
        clearTimeout(resizeTimeout)
        resizeTimeout = setTimeout(() => requestAnimationFrame(adjustTextareaHeight), 100)
      }
      window.addEventListener('resize', handleResize)
      return () => {
        window.removeEventListener('resize', handleResize)
        clearTimeout(resizeTimeout)
      }
    }, [adjustTextareaHeight])

    useEffect(() => {
      const timer = setTimeout(adjustTextareaHeight, 0)
      return () => clearTimeout(timer)
    }, [adjustTextareaHeight])

    // Sync mirror textarea height whenever the floating state changes (mirror mounts/unmounts).
    useLayoutEffect(() => {
      if (composerFloating && mirrorTextareaRef.current && textareaRef.current) {
        mirrorTextareaRef.current.style.height = textareaRef.current.style.height
        mirrorTextareaRef.current.style.overflowY = textareaRef.current.style.overflowY
      }
    }, [composerFloating, textareaRef])

    const [afterResultsSlotFallback, setAfterResultsSlotFallback] = useState<HTMLElement | null>(
      null
    )
    useLayoutEffect(() => {
      if (!composerFloating) {
        setAfterResultsSlotFallback(null)
        return
      }
      if (afterResultsComposerSlotTarget) {
        setAfterResultsSlotFallback(null)
        return
      }
      const el = document.querySelector('[data-after-results-composer-slot]') as HTMLElement | null
      setAfterResultsSlotFallback(el)
    }, [composerFloating, afterResultsComposerSlotTarget])

    const afterResultsPortalHost = afterResultsComposerSlotTarget ?? afterResultsSlotFallback

    const hardSubmitDisabled =
      isLoading ||
      followUpUnavailable ||
      creditsRemaining <= 0 ||
      !input.trim() ||
      selectedModels.length === 0 ||
      (isFollowUpMode && tokenUsageExceeded)

    const submitImageConfigBlocked = imageGenerationSubmitBlocked
    const submitImageBlockTooltip =
      submitImageConfigBlocked && imageGenerationNoSharedImageOptions
        ? 'These image models do not share any aspect ratio and resolution that works for all of them. Change your model selection—Advanced cannot fix this combination.'
        : submitImageConfigBlocked
          ? 'Adjust Advanced options below so aspect ratio and image size work for every selected image model.'
          : ''

    const submitReady = !hardSubmitDisabled && !submitImageConfigBlocked
    const submitProgressOutline = input.trim().length > 0 || selectedModels.length > 0

    const voiceButtonAriaLabel = isSpeechListening ? 'Stop recording' : 'Start voice input'
    const webSearchButtonAriaLabel = webSearchLocked
      ? webSearchEnabled
        ? 'Web search enabled (fixed for this conversation)'
        : 'Web search off (fixed for this conversation)'
      : !canEnableWebSearch
        ? 'Select a web-enabled model'
        : webSearchEnabled
          ? 'Web search enabled'
          : 'Enable web search'
    const webSearchTooltipText = webSearchLocked
      ? webSearchFollowUpTooltip
      : !canEnableWebSearch
        ? 'Select a web-enabled model'
        : webSearchEnabled
          ? 'Web search enabled'
          : 'Enable web search'
    const submitButtonAriaLabel = followUpUnavailable
      ? 'Start a new comparison to continue'
      : creditsRemaining <= 0
        ? 'You have run out of credits'
        : !input.trim() || selectedModels.length === 0
          ? submitIncompleteComposerTooltip(input.trim().length > 0, selectedModels.length > 0)
          : submitImageBlockTooltip !== ''
            ? submitImageBlockTooltip
            : isFollowUpMode && tokenUsageExceeded
              ? 'Input capacity exceeded - inputs may be truncated'
              : isFollowUpMode
                ? 'Continue conversation'
                : 'Submit'

    const buildComposerContent = (mirror: boolean) => {
      const historyComposerSpotlight =
        !mirror &&
        tutorialIsActive &&
        (tutorialStep === 'history-dropdown' || tutorialStep === 'save-selection')
      // React owns this class. Adding it with classList and letting the next
      // render strip it restarts the floating composer's 20px entrance.
      const mirrorFollowUpEditable = mirror && heroMirrorFollowUpLive
      const followUpComposerSpotlight =
        tutorialIsActive &&
        tutorialStep === 'follow-up' &&
        (mirror ? activeFollowUpSeat === 'top' : activeFollowUpSeat !== 'top')
      const historyToggleSpotlight =
        !mirror && tutorialIsActive && tutorialStep === 'history-dropdown'
      const saveButtonSpotlight = !mirror && tutorialIsActive && tutorialStep === 'save-selection'
      const lockHistoryPrompt = !mirror && tutorialIsActive && tutorialStep === 'history-dropdown'
      const lockSavePrompt = !mirror && tutorialIsActive && tutorialStep === 'save-selection'
      const lockComposerInput = !mirror && lockComposerText
      const spotlightClass = (on: boolean) =>
        on ? (isMobileLayout ? 'mobile-tutorial-highlight' : 'tutorial-highlight') : ''
      const historyToggleClassName = [
        'history-toggle-button',
        showHistoryDropdown ? 'active' : '',
        spotlightClass(historyToggleSpotlight),
        historyToggleSpotlight && isMobileLayout ? 'mobile-tutorial-button-pulsate' : '',
      ]
        .filter(Boolean)
        .join(' ')
      const saveButtonClassName = [
        spotlightClass(saveButtonSpotlight),
        saveButtonSpotlight && isMobileLayout ? 'mobile-tutorial-button-pulsate' : '',
      ]
        .filter(Boolean)
        .join(' ')
      const composerClassName = [
        'composer',
        isAnimatingTextarea && !mirror ? 'animate-pulse-border' : '',
        composerDemoPauseHighlight && !mirror ? 'composer-demo-pause-highlight' : '',
        composerFloating && !mirror ? 'composer-floating' : '',
        spotlightClass(historyComposerSpotlight || followUpComposerSpotlight),
        historyComposerSpotlight ? 'tutorial-dropdown-container-active' : '',
        lockHistoryPrompt ? 'tutorial-history-input-locked' : '',
        lockSavePrompt ? 'tutorial-save-input-locked' : '',
        !mirror && lockReviewComposer ? 'tutorial-review-input-locked' : '',
      ]
        .filter(Boolean)
        .join(' ')
      return (
        <div className={composerClassName}>
          <div className="composer-input-wrapper">
            {attachedFiles.length > 0 && (
              <AttachmentChips
                attachedFiles={attachedFiles}
                setAttachedFiles={setAttachedFiles}
                setInput={setInput}
                disabled={isLoading}
                imageTooltipUsePortal={showComposerStyledTooltips}
              />
            )}
            <textarea
              id={mirror ? 'comparison-input-mirror' : 'comparison-input'}
              name={mirror ? undefined : 'comparisonPrompt'}
              ref={
                mirror ? mirrorTextareaRef : (textareaRef as React.RefObject<HTMLTextAreaElement>)
              }
              value={input}
              onChange={
                (mirror && !mirrorFollowUpEditable) || lockComposerInput
                  ? undefined
                  : e => setInput(e.target.value)
              }
              onBeforeInput={lockComposerInput ? event => event.preventDefault() : undefined}
              onPaste={lockComposerInput ? event => event.preventDefault() : undefined}
              onPointerDown={lockComposerInput ? event => event.preventDefault() : undefined}
              onFocus={lockComposerInput ? event => event.currentTarget.blur() : undefined}
              readOnly={(mirror && !mirrorFollowUpEditable) || lockComposerInput}
              disabled={!mirror && followUpUnavailable}
              tabIndex={(mirror && !mirrorFollowUpEditable) || lockComposerInput ? -1 : undefined}
              inputMode={lockComposerInput ? 'none' : undefined}
              aria-readonly={lockComposerInput || undefined}
              onKeyDown={
                mirror && !mirrorFollowUpEditable
                  ? undefined
                  : e => {
                      if (lockComposerInput) {
                        e.preventDefault()
                        return
                      }
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        if (blockPromptStepForTutorial) return
                        if (submitImageConfigBlocked && !hardSubmitDisabled) {
                          onImageGenerationSubmitBlockedTap?.()
                          return
                        }
                        if (hardSubmitDisabled) return
                        if (isFollowUpMode) onContinueConversation()
                        else onSubmitClick()
                      }
                    }
              }
              onDragEnter={mirror ? undefined : handleDragEnter}
              onDragOver={mirror ? undefined : handleDragOver}
              onDragLeave={mirror ? undefined : handleDragLeave}
              onDrop={mirror ? undefined : handleDrop}
              placeholder={
                followUpUnavailable
                  ? 'Start a new comparison to continue'
                  : isFollowUpMode
                    ? 'Continue your conversation here'
                    : 'Enter your input here...'
              }
              aria-label={
                followUpUnavailable
                  ? 'Start a new comparison to continue'
                  : isFollowUpMode
                    ? 'Continue your conversation'
                    : 'Enter your prompt to compare AI models'
              }
              className={`hero-input-textarea ${isDraggingOver && !mirror ? 'drag-over' : ''}`}
              rows={1}
              data-testid={mirror ? 'comparison-input-textarea-hero' : 'comparison-input-textarea'}
            />
          </div>

          <div
            className={`composer-toolbar ${isDraggingOver ? 'drag-over' : ''}`}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            {showComposerStyledTooltips ? (
              <StyledTooltip usePortal text="Load previous conversations">
                <button
                  type="button"
                  className={historyToggleClassName}
                  aria-label="Load previous conversations"
                  onClick={() => setShowHistoryDropdown(!showHistoryDropdown)}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>
              </StyledTooltip>
            ) : (
              <button
                type="button"
                className={historyToggleClassName}
                aria-label="Load previous conversations"
                onClick={() => setShowHistoryDropdown(!showHistoryDropdown)}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
            )}

            <SavedSelectionsDropdown
              selectionProps={selectionProps}
              selectedModels={selectedModels}
              modelsByProvider={modelsByProvider}
              isFollowUpMode={isFollowUpMode}
              triggerClassName={saveButtonClassName}
              dropdownContainerRef={
                mirror ? mirrorSavedSelectionsSlotRef : savedSelectionsDropdownSlotRef
              }
              hideTooltip={!showComposerStyledTooltips}
              tooltipUsePortal={showComposerStyledTooltips}
              closeRequest={savedSelectionsCloseRequest}
            />

            <div className="textarea-actions">
              <FileUpload
                ref={mirror ? undefined : fileUploadRef}
                attachedFiles={attachedFiles}
                setAttachedFiles={setAttachedFiles}
                input={input}
                setInput={setInput}
                textareaRef={textareaRef}
                disabled={isLoading || lockReviewComposer}
                isMobileLayout={useTouchFirstComposerChrome}
                hideTooltip={!showComposerStyledTooltips}
                tooltipUsePortal={showComposerStyledTooltips}
                onMobileButtonClick={
                  useTouchFirstComposerChrome && !isLoading && !lockReviewComposer
                    ? () => {
                        if (getTooltipModalSuppressed('add-file')) {
                          fileUploadRef.current?.openFilePicker()
                        } else {
                          setTooltipModalButton('add-file')
                        }
                      }
                    : undefined
                }
              />

              {(isFollowUpMode || input.trim().length > 0) && (
                <TokenUsageDisplay
                  input={input}
                  selectedModels={selectedModels}
                  conversations={conversations}
                  modelsByProvider={modelsByProvider}
                  isFollowUpMode={isFollowUpMode}
                  attachedFiles={attachedFiles}
                  onExpandFiles={onExpandFiles}
                  onAccurateTokenCountChange={onAccurateTokenCountChange}
                  onTokenUsageInfoChange={setTokenUsageInfo}
                  tutorialIsActive={tutorialIsActive}
                  hideTooltip={!showComposerStyledTooltips}
                  tooltipUsePortal={showComposerStyledTooltips}
                  isMobileLayout={useTouchFirstComposerChrome}
                  hideIndicator={isMobileLayout}
                />
              )}

              {isSpeechSupported &&
                speechBrowserSupport === 'native' &&
                (useTouchFirstComposerChrome ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (lockComposerText) return
                      if (isSpeechListening) {
                        stopSpeechListening()
                      } else if (getTooltipModalSuppressed('voice')) {
                        startSpeechListening()
                      } else {
                        setTooltipModalButton('voice')
                      }
                    }}
                    className={`textarea-icon-button voice-button ${isSpeechListening ? 'active' : ''}`}
                    aria-label={voiceButtonAriaLabel}
                    disabled={isLoading || lockReviewComposer}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                      style={{ width: '20px', height: '20px', display: 'block' }}
                    >
                      <path
                        d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill={isSpeechListening ? 'currentColor' : 'none'}
                      />
                      <path
                        d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                ) : showComposerStyledTooltips ? (
                  <StyledTooltip
                    usePortal
                    text={isSpeechListening ? 'Stop recording' : 'Start voice input'}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (lockComposerText) return
                        if (isSpeechListening) stopSpeechListening()
                        else startSpeechListening()
                      }}
                      className={`textarea-icon-button voice-button ${isSpeechListening ? 'active' : ''}`}
                      aria-label={voiceButtonAriaLabel}
                      disabled={isLoading || lockReviewComposer}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                        style={{ width: '20px', height: '20px', display: 'block' }}
                      >
                        <path
                          d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          fill={isSpeechListening ? 'currentColor' : 'none'}
                        />
                        <path
                          d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  </StyledTooltip>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (lockComposerText) return
                      if (isSpeechListening) stopSpeechListening()
                      else startSpeechListening()
                    }}
                    className={`textarea-icon-button voice-button ${isSpeechListening ? 'active' : ''}`}
                    aria-label={voiceButtonAriaLabel}
                    disabled={isLoading || lockReviewComposer}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                      style={{ width: '20px', height: '20px', display: 'block' }}
                    >
                      <path
                        d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill={isSpeechListening ? 'currentColor' : 'none'}
                      />
                      <path
                        d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                ))}

              {useTouchFirstComposerChrome ? (
                <button
                  type="button"
                  data-testid={mirror ? undefined : 'web-search-button'}
                  onClick={() => {
                    if (webSearchControlDisabled && isTouchDevice) {
                      handleDisabledButtonTap('websearch')
                    } else if (!webSearchControlDisabled) {
                      // Turning web search off is immediate. The sheet only gates turning it on.
                      if (webSearchEnabled) {
                        setWebSearchEnabled(false)
                      } else if (getTooltipModalSuppressed('web-search')) {
                        setWebSearchEnabled(true)
                      } else {
                        setTooltipModalButton('web-search')
                      }
                    }
                  }}
                  className={webSearchButtonClassName}
                  disabled={webSearchButtonNativeDisabled}
                  aria-label={webSearchButtonAriaLabel}
                  aria-disabled={webSearchControlDisabled}
                >
                  <WebSearchGlobeIcon includeTestId={!mirror} />
                </button>
              ) : showComposerStyledTooltips ? (
                <StyledTooltip usePortal text={webSearchTooltipText}>
                  <button
                    type="button"
                    data-testid={mirror ? undefined : 'web-search-button'}
                    onClick={() => {
                      if (webSearchControlDisabled && isTouchDevice)
                        handleDisabledButtonTap('websearch')
                      else if (!webSearchControlDisabled) setWebSearchEnabled(!webSearchEnabled)
                    }}
                    className={webSearchButtonClassName}
                    disabled={webSearchButtonNativeDisabled}
                    aria-label={webSearchButtonAriaLabel}
                    aria-disabled={webSearchControlDisabled}
                  >
                    <WebSearchGlobeIcon includeTestId={!mirror} />
                  </button>
                </StyledTooltip>
              ) : (
                <button
                  type="button"
                  data-testid={mirror ? undefined : 'web-search-button'}
                  onClick={() => {
                    if (webSearchControlDisabled && isTouchDevice)
                      handleDisabledButtonTap('websearch')
                    else if (!webSearchControlDisabled) setWebSearchEnabled(!webSearchEnabled)
                  }}
                  className={webSearchButtonClassName}
                  disabled={webSearchButtonNativeDisabled}
                  aria-label={webSearchButtonAriaLabel}
                  aria-disabled={webSearchControlDisabled}
                >
                  <WebSearchGlobeIcon includeTestId={!mirror} />
                </button>
              )}

              {useTouchFirstComposerChrome ? (
                <button
                  onMouseDown={event => {
                    // iOS uses the first tap on a focused prompt to dismiss the
                    // keyboard and never fires click. Keeping the focus lets this
                    // tap submit.
                    event.preventDefault()
                  }}
                  onClick={() => {
                    if (lockReviewComposer || blockPromptStepForTutorial) return
                    if (submitImageConfigBlocked && !hardSubmitDisabled) {
                      onImageGenerationSubmitBlockedTap?.()
                      return
                    }
                    if (hardSubmitDisabled && isTouchDevice) {
                      handleDisabledButtonTap('submit')
                    } else if (!hardSubmitDisabled) {
                      if (isFollowUpMode) onContinueConversation()
                      else onSubmitClick()
                    }
                  }}
                  disabled={!isTouchDevice && (hardSubmitDisabled || lockReviewComposer)}
                  className={`textarea-icon-button submit-button ${submitReady ? 'submit-ready' : ''} ${submitProgressOutline ? 'submit-progress-outline' : ''} ${isAnimatingButton ? 'animate-pulse-glow' : ''} ${
                    submitImageConfigBlocked && !hardSubmitDisabled
                      ? 'submit-blocked-image-config'
                      : ''
                  } ${hardSubmitDisabled && isTouchDevice ? 'touch-disabled' : ''}`}
                  data-testid={
                    mirror ? 'comparison-submit-button-hero' : 'comparison-submit-button'
                  }
                  aria-label={submitButtonAriaLabel}
                  aria-disabled={
                    hardSubmitDisabled || submitImageConfigBlocked || lockReviewComposer
                  }
                >
                  <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path
                      d="M7 14l5-5 5 5"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              ) : (
                (() => {
                  const isReadyToSubmit =
                    !isLoading &&
                    creditsRemaining > 0 &&
                    input.trim().length > 0 &&
                    selectedModels.length > 0 &&
                    !(isFollowUpMode && tokenUsageInfo?.isExceeded) &&
                    !submitImageConfigBlocked
                  const submitButton = (
                    <button
                      onMouseDown={event => {
                        // iOS uses the first tap on a focused prompt to dismiss the
                        // keyboard and never fires click. Keeping the focus lets this
                        // tap submit.
                        event.preventDefault()
                      }}
                      onClick={() => {
                        if (lockReviewComposer || blockPromptStepForTutorial) return
                        if (submitImageConfigBlocked && !hardSubmitDisabled) {
                          onImageGenerationSubmitBlockedTap?.()
                          return
                        }
                        if (hardSubmitDisabled && isTouchDevice) handleDisabledButtonTap('submit')
                        else if (!hardSubmitDisabled) {
                          if (isFollowUpMode) onContinueConversation()
                          else onSubmitClick()
                        }
                      }}
                      disabled={!isTouchDevice && (hardSubmitDisabled || lockReviewComposer)}
                      className={`textarea-icon-button submit-button ${submitReady ? 'submit-ready' : ''} ${submitProgressOutline ? 'submit-progress-outline' : ''} ${isAnimatingButton ? 'animate-pulse-glow' : ''} ${
                        submitImageConfigBlocked && !hardSubmitDisabled
                          ? 'submit-blocked-image-config'
                          : ''
                      } ${hardSubmitDisabled && isTouchDevice ? 'touch-disabled' : ''}`}
                      data-testid={
                        mirror ? 'comparison-submit-button-hero' : 'comparison-submit-button'
                      }
                      aria-label={submitButtonAriaLabel}
                      aria-disabled={
                        hardSubmitDisabled || submitImageConfigBlocked || lockReviewComposer
                      }
                    >
                      <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <path
                          d="M7 14l5-5 5 5"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  )
                  return isReadyToSubmit || isLoading || !showComposerStyledTooltips ? (
                    submitButton
                  ) : (
                    <StyledTooltip
                      usePortal
                      text={
                        creditsRemaining <= 0
                          ? 'You have run out of credits'
                          : !input.trim() || selectedModels.length === 0
                            ? submitIncompleteComposerTooltip(
                                input.trim().length > 0,
                                selectedModels.length > 0
                              )
                            : submitImageBlockTooltip !== ''
                              ? submitImageBlockTooltip
                              : isFollowUpMode && tokenUsageInfo?.isExceeded
                                ? 'Input capacity exceeded - inputs may be truncated'
                                : 'Submit'
                      }
                    >
                      {submitButton}
                    </StyledTooltip>
                  )
                })()
              )}
            </div>
          </div>

          <div
            ref={mirror ? mirrorSavedSelectionsSlotRef : savedSelectionsDropdownSlotRef}
            className="saved-selections-dropdown-slot"
          />

          {/* The hero mirror is an inert copy. A second open list unlocks the
              hero height lock and pushes the real composer down the page. */}
          {!mirror && (
            <HistoryDropdown
              historyProps={historyProps}
              isAuthenticated={isAuthenticated}
              userSubscriptionTier={user?.subscription_tier}
              isSmallLayout={isSmallLayout}
            />
          )}
        </div>
      )
    }

    const composerContent = buildComposerContent(false)
    const composerContentMirror = buildComposerContent(true)

    const buildUsageAndContextBelowComposer = (attachPricingLineRef: boolean) => (
      <>
        {!isFollowUpMode && (
          <div className="usage-preview-container">
            {renderUsagePreview()}
            <SelectedModelIcons
              selectedModels={selectedModels}
              modelsByProvider={modelsByProvider}
            />
          </div>
        )}
        {isFollowUpMode && conversations.length > 0 && (
          <ContextWarning tokenUsageInfo={tokenUsageInfo} renderUsagePreview={renderUsagePreview} />
        )}
        {showHeroPricingLine &&
          (() => {
            const pricingLine = (
              <div
                className="hero-pricing-line"
                ref={attachPricingLineRef ? pricingLineRef : undefined}
              >
                <span className="hero-pricing-free">
                  {DAILY_CREDIT_LIMITS.unregistered} free credits/day, {DAILY_CREDIT_LIMITS.free}{' '}
                  with a free account
                </span>
                <span className="hero-pricing-separator"> • </span>
                <span className="hero-pricing-paid">
                  Paid plans from $
                  {Math.min(
                    ...Object.entries(TIER_PRICING)
                      .filter(([tier]) => tier !== 'free' && tier !== 'unregistered')
                      .map(([, price]) => price)
                  )}
                  /month
                </span>
                <span className="hero-pricing-separator"> • </span>
                <Link to="/pricing" className="hero-pricing-link">
                  See plans
                </Link>
              </div>
            )
            // Only the hero copy is anchored to the section. The below-results
            // copy stays in its stack, where CSS hides it.
            return attachPricingLineRef && pricingHost
              ? createPortal(pricingLine, pricingHost)
              : pricingLine
          })()}
      </>
    )

    const stackedComposerUnit = (
      <>
        <FormHeader
          isFollowUpMode={isFollowUpMode}
          selectedModels={selectedModels}
          isLoading={isLoading}
          tutorialIsActive={tutorialIsActive}
          onNewComparison={handleStartOver}
          modelsSectionRef={modelsSectionRef}
          onOpenHelpMeChoose={onOpenHelpMeChoose}
        />
        {composerContent}
        {buildUsageAndContextBelowComposer(!composerFloating)}
      </>
    )

    const heroMirrorUnit = (
      <>
        <FormHeader
          isFollowUpMode={isFollowUpMode}
          selectedModels={selectedModels}
          isLoading={isLoading}
          tutorialIsActive={tutorialIsActive}
          onNewComparison={handleStartOver}
          modelsSectionRef={modelsSectionRef}
          onOpenHelpMeChoose={onOpenHelpMeChoose}
          interactive={false}
        />
        {composerContentMirror}
        {buildUsageAndContextBelowComposer(composerFloating)}
      </>
    )

    return (
      <>
        {showPageFileDropOverlay && typeof document !== 'undefined'
          ? createPortal(
              <div
                className="page-file-drop-overlay"
                data-testid="page-file-drop-overlay"
                role="presentation"
                onDragEnter={e => {
                  e.preventDefault()
                  e.stopPropagation()
                }}
                onDragOver={e => {
                  e.preventDefault()
                  e.stopPropagation()
                }}
                onDrop={handleDrop}
              >
                <span className="sr-only" role="status" aria-live="polite">
                  Drop zone active. Release the mouse button to attach your file.
                </span>
                <div className="page-file-drop-overlay-panel">
                  <p className="page-file-drop-overlay-title">Drop file to attach</p>
                  <p className="page-file-drop-overlay-hint">
                    Release the mouse button to add it to your prompt
                  </p>
                </div>
              </div>,
              document.body
            )
          : null}

        {composerFloating ? (
          <>
            <div
              className={
                allowHeroMirrorTutorialPointer
                  ? 'composer-hero-mirror composer-hero-mirror--tutorial-pointer'
                  : 'composer-hero-mirror'
              }
              inert={heroMirrorInteractive ? undefined : ''}
              aria-hidden={!heroMirrorInteractive}
            >
              {heroMirrorUnit}
            </div>
            {afterResultsPortalHost
              ? createPortal(
                  <div className="mobile-composer-in-flow-wrapper composer-below-results-stack">
                    {stackedComposerUnit}
                  </div>,
                  afterResultsPortalHost
                )
              : null}
          </>
        ) : (
          stackedComposerUnit
        )}

        {micGuide ? (
          <MicPermissionPanel
            guide={micGuide}
            busy={micGuideBusy}
            onDismiss={dismissMicGuide}
            onRetry={startSpeechListening}
          />
        ) : null}

        <DisabledButtonInfoModal
          isOpen={disabledButtonInfo.button !== null}
          onClose={() => setDisabledButtonInfo({ button: null, message: '' })}
          buttonType={disabledButtonInfo.button}
          message={disabledButtonInfo.message}
        />

        {tooltipModalButton && (
          <ActionButtonTooltipModal
            isOpen={true}
            onClose={() => setTooltipModalButton(null)}
            onConfirm={() => handleTooltipModalConfirm(tooltipModalButton)}
            buttonId={tooltipModalButton}
            title={getTooltipModalConfig(tooltipModalButton).title}
            message={getTooltipModalConfig(tooltipModalButton).message}
            confirmLabel={
              composerSheetConfirmsWithProceed(tooltipModalButton) ? 'Proceed' : 'Got it'
            }
            persistSuppressionOnDismiss={composerSheetConfirmsWithProceed(tooltipModalButton)}
            cancelOnBack={composerSheetConfirmsWithProceed(tooltipModalButton)}
          />
        )}
      </>
    )
  }
)

ComparisonForm.displayName = 'ComparisonForm'
