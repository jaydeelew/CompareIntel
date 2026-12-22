import React, { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { useResponsive } from '../../hooks'
import { RESULT_TAB, type ResultTab, type ConversationMessage, type MessageType } from '../../types'
import type { SearchMetadata, SearchStatus } from '../../types/webSearch'
import { getSafeId } from '../../utils'
import {
  applyCardScrollSnapshot,
  clearManualCardScroll,
  clearPromptAlignPadding,
  contentSkipsPromptAlign,
  isVerticalCardScroll,
  markManualCardScroll,
  readCardScrollSnapshot,
  scrollContentToLatestUserPrompt,
  userManuallyScrolledCard,
  writeCardScrollSnapshot,
} from '../../utils/alignLatestUserPrompt'
import { isErrorMessage, isOutputTruncated } from '../../utils/error'
import { humanizeModelId } from '../../utils/retiredConversationModels'
import { MessageBubble } from '../conversation/MessageBubble'
import { LogoExpandFlash, StyledTooltip } from '../shared'

import { BestResponseButton } from './BestResponseButton'
import { ReasoningCollapsible } from './ReasoningCollapsible'
import {
  BREAKOUT_HINT,
  COPY_FORMATTED_HINT,
  COPY_RAW_HINT,
  HIDE_OTHERS_HINT,
  HIDE_RESULT_HINT,
} from './responseCardActionHints'
import { ResultCardHeaderButton } from './ResultCardHeaderButton'
const SearchSourcesDrawer = lazy(() =>
  import('./SearchSourcesDrawer').then(module => ({ default: module.SearchSourcesDrawer }))
)
const SearchStatusIndicator = lazy(() =>
  import('./SearchStatusIndicator').then(module => ({ default: module.SearchStatusIndicator }))
)

const SWIPE_HINT_ROW_MS = 250

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

/** In-flow row under the card header. Collapses when the hint is dismissed. */
function SwipeHintRow({
  hint,
  hideImmediately = false,
}: {
  hint: React.ReactNode
  hideImmediately?: boolean
}) {
  const visible = hint != null
  const retainedRef = useRef(hint)
  if (visible) retainedRef.current = hint
  const [phase, setPhase] = useState<'off' | 'open' | 'closing'>(visible ? 'open' : 'off')

  // A tutorial step change must drop the pill before paint. The close
  // animation is for a real swipe, and it would keep a fixed copy on screen
  // over the next tooltip.
  if (!visible && hideImmediately && phase !== 'off') {
    setPhase('off')
  }

  useEffect(() => {
    if (visible) {
      setPhase('open')
      return
    }
    if (hideImmediately || prefersReducedMotion()) {
      setPhase('off')
      return
    }
    setPhase(current => (current === 'off' ? 'off' : 'closing'))
  }, [visible, hideImmediately])

  useEffect(() => {
    if (phase !== 'closing') return
    const timer = window.setTimeout(() => setPhase('off'), SWIPE_HINT_ROW_MS + 30)
    return () => window.clearTimeout(timer)
  }, [phase])

  if (phase === 'off' || retainedRef.current == null) return null

  return (
    <div
      className={`results-tab-swipe-hint-slot${phase === 'closing' ? ' results-tab-swipe-hint-slot--closing' : ''}`}
    >
      <div className="results-tab-swipe-hint-slot-inner">{retainedRef.current}</div>
    </div>
  )
}

export interface Model {
  id: string
  name: string
  description?: string
  /** When true, show image-generation loading affordance until URLs arrive */
  supports_image_generation?: boolean
  supports_web_search?: boolean
}

export interface ResultCardProps {
  modelId: string
  model?: Model
  /** Resolved label (catalog name, stored name, or humanized id). */
  displayName?: string
  messages: ConversationMessage[]
  activeTab?: ResultTab
  isError?: boolean
  isProcessing?: boolean
  onScreenshot?: (modelId: string) => void
  onCopyResponse?: (modelId: string) => void
  onClose?: (modelId: string) => void
  onSwitchTab?: (modelId: string, tab: ResultTab) => void
  onBreakout?: (modelId: string) => void
  onHideOthers?: (modelId: string) => void
  onCopyMessage?: (
    modelId: string,
    messageId: string,
    content: string,
    messageType?: MessageType
  ) => void
  showBreakoutButton?: boolean
  /** Extra class for breakout animations (fading-out, hidden, fading-in) */
  breakoutClassName?: string
  /** Inline style for mobile tabbed display toggle */
  style?: React.CSSProperties
  className?: string
  /** When true, disables card action buttons (screenshot, copy, close, breakout, hide others, copy message) - not formatted/raw tabs */
  isTutorialActive?: boolean
  /** Show the per-turn best-response control. Failed, empty, and tutorial cards leave this false. */
  showFavorite?: boolean
  favoriteSelected?: boolean
  onToggleFavorite?: () => void
  /** Ephemeral streamed reasoning for the latest turn (not persisted). */
  streamingReasoning?: string
  /** True once visible answer tokens have arrived for this model in the current stream. */
  streamAnswerStarted?: boolean
  /**
   * Session had web search enabled. Link previews are not gated on this:
   * a reply can contain retailer links with the toggle off.
   */
  webSearchEnabled?: boolean
  searchStatus?: SearchStatus | null
  searchMetadata?: SearchMetadata | null
  /** Model is no longer in the catalog. Past messages stay readable. */
  retired?: boolean
  /**
   * Mobile model-switch hint. Rendered under the header and formatted/raw row,
   * outside the scrolling response.
   */
  swipeHint?: React.ReactNode
  /** Drop the hint row before paint instead of playing the swipe-dismiss collapse. */
  hideSwipeHintImmediately?: boolean
}

// Single model result card with formatted/raw toggle
export const ResultCard: React.FC<ResultCardProps> = ({
  modelId,
  model,
  displayName,
  messages,
  activeTab = RESULT_TAB.FORMATTED,
  isError = false,
  isProcessing = false,
  onScreenshot,
  onCopyResponse,
  onClose,
  onSwitchTab,
  onBreakout,
  onHideOthers,
  onCopyMessage,
  showBreakoutButton = false,
  breakoutClassName = '',
  style,
  className = '',
  isTutorialActive = false,
  showFavorite = false,
  favoriteSelected = false,
  onToggleFavorite,
  streamingReasoning = '',
  streamAnswerStarted = false,
  searchStatus = null,
  searchMetadata = null,
  retired = false,
  swipeHint = null,
  hideSwipeHintImmediately = false,
}) => {
  const safeMessages = messages && Array.isArray(messages) ? messages : []
  const lastAssistantIndex = safeMessages.reduce(
    (lastIdx, m, i) => (m.type === 'assistant' ? i : lastIdx),
    -1
  )
  const latestMessage = safeMessages[safeMessages.length - 1]
  const safeId = getSafeId(modelId || 'unknown')
  const hasImages = (latestMessage?.images?.length ?? 0) > 0
  const isImageGenModel = model?.supports_image_generation === true

  const hasError = (isError || isErrorMessage(latestMessage?.content)) && !hasImages
  const outputTruncated =
    !hasError && safeMessages.some(message => isOutputTruncated(message.content))
  const statusText = isProcessing
    ? 'Process'
    : hasError
      ? 'Failed'
      : outputTruncated
        ? 'Truncated'
        : 'Success'
  const statusClass = isProcessing
    ? 'process'
    : hasError
      ? 'error'
      : outputTruncated
        ? 'truncated'
        : 'success'

  const { isSmallLayout } = useResponsive()
  const showBestResponse = Boolean(showFavorite && !isTutorialActive && onToggleFavorite)
  const [showTooltip, setShowTooltip] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)
  const userRound = safeMessages.reduce((count, message) => {
    return message.type === 'user' ? count + 1 : count
  }, 0)

  useLayoutEffect(() => {
    const content = contentRef.current
    if (!content) return
    if (userRound < 2) {
      clearManualCardScroll(modelId)
      content.removeAttribute('data-manual-scroll-round')
      clearPromptAlignPadding(content)
      return
    }
    const snap = readCardScrollSnapshot(modelId, userRound)
    if (snap?.opened) {
      if (userManuallyScrolledCard(modelId, userRound)) {
        content.setAttribute('data-manual-scroll-round', String(userRound))
      }
      const restore = () => {
        const current = readCardScrollSnapshot(modelId, userRound)
        if (current) applyCardScrollSnapshot(content, current)
      }
      restore()
      const observer = new ResizeObserver(restore)
      observer.observe(content)
      return () => {
        writeCardScrollSnapshot(modelId, userRound, content)
        observer.disconnect()
      }
    }
    if (userManuallyScrolledCard(modelId, userRound)) {
      content.setAttribute('data-manual-scroll-round', String(userRound))
      return () => writeCardScrollSnapshot(modelId, userRound, content)
    }
    const align = () => {
      if (contentSkipsPromptAlign(content, userRound)) return
      if (!scrollContentToLatestUserPrompt(content)) return
      writeCardScrollSnapshot(modelId, userRound, content, { opened: true })
    }
    align()
    const observer = new ResizeObserver(align)
    observer.observe(content)
    for (const child of content.children) observer.observe(child)
    return () => {
      writeCardScrollSnapshot(modelId, userRound, content)
      observer.disconnect()
    }
  }, [modelId, userRound])

  useEffect(() => {
    const content = contentRef.current
    if (!content || userRound < 2) return
    let touchStartX = 0
    let touchStartY = 0
    const mark = () => markManualCardScroll(modelId, userRound, content)
    const remember = () => writeCardScrollSnapshot(modelId, userRound, content)
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) < 1) return
      mark()
      remember()
    }
    const onTouchStart = (event: TouchEvent) => {
      touchStartX = event.touches[0]?.clientX ?? 0
      touchStartY = event.touches[0]?.clientY ?? 0
    }
    const onTouchMove = (event: TouchEvent) => {
      const x = event.touches[0]?.clientX ?? touchStartX
      const y = event.touches[0]?.clientY ?? touchStartY
      const dx = Math.abs(x - touchStartX)
      const dy = Math.abs(y - touchStartY)
      // A sideways model-tab swipe can drift a few dozen pixels vertically.
      // That gesture changes cards; it is not a scroll inside this card.
      if (!isVerticalCardScroll(dx, dy)) return
      mark()
      remember()
    }
    const onMouseDown = (event: MouseEvent) => {
      if (event.target !== content) return
      mark()
      remember()
    }
    const onScroll = () => remember()
    content.addEventListener('wheel', onWheel, { passive: true })
    content.addEventListener('touchstart', onTouchStart, { passive: true })
    content.addEventListener('touchmove', onTouchMove, { passive: true })
    content.addEventListener('mousedown', onMouseDown)
    content.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      content.removeEventListener('wheel', onWheel)
      content.removeEventListener('touchstart', onTouchStart)
      content.removeEventListener('touchmove', onTouchMove)
      content.removeEventListener('mousedown', onMouseDown)
      content.removeEventListener('scroll', onScroll)
    }
  }, [modelId, userRound])

  const handleOutputLengthClick = () => {
    if (isSmallLayout) {
      setShowTooltip(true)
      // Auto-hide after 2 seconds
      setTimeout(() => {
        setShowTooltip(false)
      }, 2000)
    }
  }

  const visibleName =
    displayName?.trim() || model?.name || (retired ? humanizeModelId(modelId) : modelId)

  const combinedClassName = ['result-card', 'conversation-card', breakoutClassName, className]
    .filter(Boolean)
    .join(' ')

  const latestAssistantContent =
    lastAssistantIndex >= 0 ? safeMessages[lastAssistantIndex]?.content || '' : ''
  const showLinkPreviews =
    Boolean(model?.supports_web_search) &&
    !isProcessing &&
    latestAssistantContent.trim().length > 0 &&
    !hasError

  return (
    <div className={combinedClassName} style={style}>
      <div className="result-header">
        <div className="result-header-top">
          <div className="result-header-title-group">
            <StyledTooltip usePortal text={visibleName} className="result-card-title-tooltip">
              <h3>{visibleName}</h3>
            </StyledTooltip>
            {retired && (
              <span className="result-card-retired" title="No longer available">
                Retired
              </span>
            )}
          </div>
          <div className="header-buttons-container">
            {onScreenshot && (
              <ResultCardHeaderButton
                hint={COPY_FORMATTED_HINT}
                className="screenshot-card-btn"
                disabled={isTutorialActive}
                onAction={() => onScreenshot(modelId)}
                ariaLabel={`Screenshot entire conversation for ${visibleName}`}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="2" y="3" width="20" height="14" rx="2" />
                  <path d="M8 21h8" />
                  <path d="M12 17v4" />
                </svg>
              </ResultCardHeaderButton>
            )}
            {onCopyResponse && (
              <ResultCardHeaderButton
                hint={COPY_RAW_HINT}
                className="copy-response-btn"
                disabled={isTutorialActive}
                onAction={() => onCopyResponse(modelId)}
                ariaLabel={`Copy raw chat history from ${visibleName}`}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
              </ResultCardHeaderButton>
            )}
            {onHideOthers && (
              <ResultCardHeaderButton
                hint={HIDE_OTHERS_HINT}
                className="hide-others-btn"
                disabled={isTutorialActive}
                onAction={() => onHideOthers(modelId)}
                ariaLabel={`Hide all other results except ${visibleName}`}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="3" width="7" height="7" fill="currentColor" opacity="0.8" />
                  <rect x="14" y="3" width="7" height="7" />
                  <rect x="14" y="14" width="7" height="7" />
                  <rect x="3" y="14" width="7" height="7" />
                </svg>
              </ResultCardHeaderButton>
            )}
            {onClose && (
              <ResultCardHeaderButton
                hint={HIDE_RESULT_HINT}
                className="close-card-btn"
                disabled={isTutorialActive}
                onAction={() => onClose(modelId)}
                ariaLabel={`Hide result for ${visibleName}`}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                  <line x1="1" y1="1" x2="23" y2="23" />
                </svg>
              </ResultCardHeaderButton>
            )}
            {showBreakoutButton && onBreakout && !isError && !retired && (
              <ResultCardHeaderButton
                hint={BREAKOUT_HINT}
                className="breakout-card-btn"
                disabled={isTutorialActive}
                testId="breakout-button"
                onAction={() => onBreakout(modelId)}
                ariaLabel={`Break out conversation with ${visibleName}`}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M7 17L17 7" />
                  <path d="M7 7h10v10" />
                  <path d="M3 12v8a1 1 0 0 0 1 1h8" />
                </svg>
              </ResultCardHeaderButton>
            )}
          </div>
        </div>
        <div className="result-header-bottom">
          <span
            className={`output-length ${showTooltip ? 'tooltip-visible' : ''}`}
            onClick={handleOutputLengthClick}
            style={{ cursor: isSmallLayout ? 'pointer' : 'default' }}
          >
            {latestMessage?.content.length || 0}
            {isSmallLayout ? '' : ' chars'}
            {isSmallLayout && <span className="output-length-tooltip">Characters</span>}
          </span>
          <div className="result-tabs">
            <button
              className={`tab-button ${activeTab === RESULT_TAB.FORMATTED ? 'active' : ''}`}
              onClick={() => onSwitchTab?.(modelId, RESULT_TAB.FORMATTED)}
            >
              Formatted
            </button>
            <button
              className={`tab-button ${activeTab === RESULT_TAB.RAW ? 'active' : ''}`}
              onClick={() => onSwitchTab?.(modelId, RESULT_TAB.RAW)}
            >
              Raw
            </button>
          </div>
          <span className={`status ${statusClass}`}>{statusText}</span>
        </div>
      </div>
      <SwipeHintRow hint={swipeHint} hideImmediately={hideSwipeHintImmediately} />
      <div className="result-card-response">
        {showBestResponse && favoriteSelected ? (
          <LogoExpandFlash active className="result-card-logo-flash" testId="logo-expand-flash" />
        ) : null}
        <div
          ref={contentRef}
          className="conversation-content"
          id={`conversation-content-${safeId}`}
          data-model-id={modelId}
        >
          {safeMessages.map((message, index) => {
            const messageId = message.id ? String(message.id) : `msg-${index}`
            const uniqueKey = message.id ? `${String(message.id)}-${index}` : `msg-${index}`
            const isLatestAssistant =
              message.type === 'assistant' &&
              index === lastAssistantIndex &&
              lastAssistantIndex >= 0
            const imgCount = message.images?.length ?? 0
            const pendingGeneratedImage = Boolean(
              isImageGenModel && isProcessing && isLatestAssistant && imgCount === 0 && !isError
            )
            const showReasoningBeforeBubble =
              isLatestAssistant && Boolean(streamingReasoning?.trim())
            return (
              <React.Fragment key={uniqueKey}>
                {showReasoningBeforeBubble && (
                  <ReasoningCollapsible
                    text={streamingReasoning}
                    isProcessing={isProcessing}
                    answerStarted={streamAnswerStarted}
                  />
                )}
                {isLatestAssistant && isProcessing && !streamAnswerStarted ? (
                  <Suspense fallback={null}>
                    <SearchStatusIndicator status={searchStatus} />
                  </Suspense>
                ) : null}
                {isLatestAssistant ? (
                  <Suspense fallback={null}>
                    <SearchSourcesDrawer metadata={message.searchMetadata ?? searchMetadata} />
                  </Suspense>
                ) : message.searchMetadata ? (
                  <Suspense fallback={null}>
                    <SearchSourcesDrawer metadata={message.searchMetadata} />
                  </Suspense>
                ) : null}
                <MessageBubble
                  id={messageId}
                  type={message.type || 'assistant'}
                  content={message.content || ''}
                  images={message.images}
                  timestamp={message.timestamp || new Date().toISOString()}
                  activeTab={activeTab}
                  modelId={modelId}
                  modelName={model?.name}
                  pendingGeneratedImage={pendingGeneratedImage}
                  linkPreviewsEnabled={Boolean(
                    showLinkPreviews && isLatestAssistant && activeTab === RESULT_TAB.FORMATTED
                  )}
                  deferLinkPreviews={isProcessing}
                  streaming={Boolean(isProcessing && isLatestAssistant)}
                  citationSources={
                    (message.searchMetadata ?? (isLatestAssistant ? searchMetadata : null))?.sources
                  }
                  onCopyMessage={
                    onCopyMessage
                      ? content =>
                          onCopyMessage(
                            modelId,
                            messageId,
                            content,
                            message.type === 'user' ? 'user' : 'assistant'
                          )
                      : undefined
                  }
                  copyButtonDisabled={isTutorialActive}
                />
              </React.Fragment>
            )
          })}
        </div>
      </div>
      {showBestResponse && onToggleFavorite ? (
        <div className="best-response-footer">
          <BestResponseButton
            modelName={visibleName}
            selected={favoriteSelected}
            onToggle={onToggleFavorite}
          />
        </div>
      ) : null}
    </div>
  )
}

ResultCard.displayName = 'ResultCard'
