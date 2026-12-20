import React, {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useCallback,
  useSyncExternalStore,
} from 'react'
import { createPortal } from 'react-dom'

import {
  isExpandProviderTutorialStep,
  isPrimaryExpandProviderStep,
  isProviderPickerTutorialStep,
  isSelectModelTutorialStep,
  resolveTutorialStepConfig,
  tutorialStepFollowsComposer,
  tutorialStepUsesFramedCutoutShadow,
  type StarterModelEntry,
} from '../../data/tutorialStepPlan'
import {
  TUTORIAL_VISIBLE_STEP_ORDER,
  getTutorialVisibleStepProgress,
} from '../../data/tutorialSteps'
import type { TutorialStep } from '../../hooks/useTutorial'
import {
  armFollowUpComposerTracking,
  readFollowUpComposerCue,
  resetFollowUpComposerTracking,
  getActiveFollowUpComposerSeat,
  subscribeFollowUpComposerSeat,
} from '../../utils/followUpActiveComposer'
import {
  isFollowUpComposerReady,
  isFollowUpComposerUnavailable,
} from '../../utils/followUpComposerReady'
import {
  advanceFollowUpStreamingRound,
  mobileFollowUpRequestOwnsSpotlight,
} from '../../utils/followUpStreamingRound'
import {
  FOLLOW_UP_MOBILE_DESCRIPTION,
  tutorialTooltipDescription,
} from '../../utils/followUpTooltipCopy'
import {
  applyProviderPickerHighlight,
  clearProviderPickerHighlight,
  clampTooltipTop,
  deferScroll,
  elementHasSpotlightBox,
  ensureTutorialScrollLayer,
  getTutorialProviderStepLayout,
  getTutorialScrollRoot,
  MOBILE_TUTORIAL_ARROW_PX,
  placeReviewTooltip,
  placeTooltipBoxAgainstFrame,
  readPortaledFollowUpComposerRect,
  readTutorialSpotlightRect,
  readTooltipAnchorAvoidingProcessingPanel,
  floatTooltipClearOfProcessingPanel,
  readVisualViewportBox,
  scrollDeltaToFitTooltip,
  scrollBackDirectionForTarget,
  scrollContentOffset,
  centerTutorialStepRect,
  clearHistoryComposerLift,
  clearTutorialScrollTail,
  readHistoryComposerFrame,
  readHistoryComposerLift,
  scrollFollowUpHighlightIntoView,
  scrollReviewTooltipBesideResults,
  tutorialTooltipPrefersBelow,
  scrollHistoryComposerPair,
  scrollTutorialElementToViewportY,
  streamingResultsTopInViewport,
  tutorialFrameRadius,
  seatPortaledFollowUpComposer,
  setHistoryComposerLift,
  TUTORIAL_FRAME_OUTSET_PX,
  readTutorialContentOrigin,
  withScrollAnchor,
  type TutorialProviderLayoutStep,
} from '../../utils/tutorialPositioning'
import {
  animateTutorialScrollTop,
  enterPromptScrollTarget,
  tutorialStepEasesScroll,
} from '../../utils/tutorialPromptScroll'
import {
  TUTORIAL_FRAME_RESIZED_EVENT,
  focusTutorialPromptTextarea,
  setTutorialSpotlightSettling,
  trackTutorialMotion,
  waitForRectStable,
  waitForTutorialLayoutSettle,
  watchTutorialFrameSize,
  watchTutorialLayout,
} from '../../utils/tutorialSettle'

import { TutorialFollowUpDim } from './TutorialBackdrop'
import { useTutorialInteractionLock } from './tutorialInteractionLock'
import { useTutorialSubmitAttention } from './tutorialSubmitAttention'
import {
  getBelowResultsHistoryToggleButton,
  getBelowResultsSavedSelectionsButton,
  getComposerElement,
  getHeroComposerForDropdownSteps,
  getHeroMirrorComposerIfPresent,
  getPortaledHistoryList,
} from './tutorialUtils'
import './MobileTutorialOverlay.css'

/** Expand just finished on this open list. The select step uses that same card. */
function isProviderExpandSettleHandoff(
  from: TutorialStep | null | undefined,
  to: TutorialStep | null | undefined
): boolean {
  if (!from || !to) return false
  if (from === 'expand-provider' && (to === 'select-starter-model-1' || to === 'select-models')) {
    return true
  }
  return from === 'expand-starter-provider-2' && to === 'select-starter-model-2'
}

function isComparisonSubmitButton(el: Element): boolean {
  return (
    el.classList.contains('submit-button') ||
    el.getAttribute('data-testid') === 'comparison-submit-button'
  )
}

interface MobileTutorialOverlayProps {
  step: TutorialStep | null
  tutorialProviderNames: readonly string[]
  tutorialVisibleStepOrder?: readonly TutorialStep[]
  tutorialStarterEntries?: readonly StarterModelEntry[]
  tutorialSplitModelSteps?: boolean
  onComplete: () => void
  onSkip: () => void
  isStepCompleted?: boolean
  isLoading?: boolean
  streamAnswerStarted?: boolean
  /** Set when user has submitted a follow-up on step 5 (drives loading/results cutout). */
  followUpSubmitStarted?: boolean
}

interface TooltipPosition {
  top: number
  left: number
  arrowDirection: 'up' | 'down' | 'left' | 'right'
  arrowOffset: number // Percentage from left/top for arrow positioning
  useFullscreen: boolean
  /** Arrow would land on the processing panel, so the card floats. */
  hideArrow?: boolean
  anchorX?: number
  anchorY?: number
}

interface TargetRect {
  top: number
  left: number
  width: number
  height: number
  centerX: number
  centerY: number
  anchorX?: number
  anchorY?: number
}

function targetRectFromFrame(frame: {
  top: number
  left: number
  width: number
  height: number
}): TargetRect {
  return {
    top: frame.top,
    left: frame.left,
    width: frame.width,
    height: frame.height,
    centerX: frame.left + frame.width / 2,
    centerY: frame.top + frame.height / 2,
  }
}

function commitAnchoredRect(prev: TargetRect | null, next: TargetRect): TargetRect {
  // Stamp before queueing setState. React can run the updater after the page
  // has scrolled, and stamping there pins the ring to the viewport.
  const stamped = next.anchorX != null && next.anchorY != null ? next : withScrollAnchor(next)
  if (!prev) return stamped
  const prevAnchored = prev.anchorX != null && prev.anchorY != null
  // Grafting a fresh origin onto an old viewport top pins the ring. A box
  // that was never stamped is replaced by this measurement.
  if (!prevAnchored) return stamped
  const a = scrollContentOffset(prev)
  const b = scrollContentOffset(stamped)
  if (
    Math.abs(a.top - b.top) < 0.5 &&
    Math.abs(a.left - b.left) < 0.5 &&
    Math.abs(prev.width - next.width) < 0.5 &&
    Math.abs(prev.height - next.height) < 0.5
  ) {
    return prev
  }
  return stamped
}

function queueAnchoredRect(
  setRect: (updater: (prev: TargetRect | null) => TargetRect | null) => void,
  next: TargetRect
) {
  const stamped = withScrollAnchor(next)
  setRect(prev => commitAnchoredRect(prev, stamped))
}

// React commits this measurement on a later task. WebKit can spend the
// highlight sample on that delay, so the ring node is moved in the same turn
// the box is read. The next render writes the same content box.
function paintFollowUpRing(selector: string, rect: DOMRect): void {
  const ring = document.querySelector(selector)
  if (!(ring instanceof HTMLElement)) return
  const stamped = withScrollAnchor({
    top: rect.top,
    left: rect.left,
    width: rect.width,
    height: rect.height,
    centerX: rect.left + rect.width / 2,
    centerY: rect.top + rect.height / 2,
  })
  const placed = scrollContentOffset({
    top: stamped.top - TUTORIAL_FRAME_OUTSET_PX,
    left: stamped.left - TUTORIAL_FRAME_OUTSET_PX,
    anchorX: stamped.anchorX,
    anchorY: stamped.anchorY,
  })
  ring.style.top = `${placed.top}px`
  ring.style.left = `${placed.left}px`
  ring.style.width = `${stamped.width + TUTORIAL_FRAME_OUTSET_PX * 2}px`
  ring.style.height = `${stamped.height + TUTORIAL_FRAME_OUTSET_PX * 2}px`
  if (stamped.anchorY != null) ring.dataset.scrollAnchorY = String(stamped.anchorY)
}

// Same 2px spread as the highlight sample's framesTight check. Each outset also
// has to sit on the 8px frame, so a ring that is evenly padded but shifted off
// the live box does not count as matched.
const FOLLOW_UP_CUTOUT_EDGE_PX = 2

function followUpRingMatchesTarget(target: DOMRect, ring: DOMRect): boolean {
  const pad = TUTORIAL_FRAME_OUTSET_PX
  const sides = [
    target.top - ring.top,
    target.left - ring.left,
    ring.right - target.right,
    ring.bottom - target.bottom,
  ]
  return (
    Math.max(...sides) - Math.min(...sides) <= FOLLOW_UP_CUTOUT_EDGE_PX &&
    sides.every(side => Math.abs(side - pad) <= FOLLOW_UP_CUTOUT_EDGE_PX)
  )
}

function followUpComposerTarget(): HTMLElement | null {
  return (
    readFollowUpComposerCue(getTutorialScrollRoot().getScrollTop()).element ?? getComposerElement()
  )
}

/** Scroll-back direction while neither follow-up composer is meaningfully in view. */
function followUpScrollHint(scrollTop: number): 'up' | 'down' | null {
  const cue = readFollowUpComposerCue(scrollTop)
  return cue.visible ? null : cue.scrollBack
}

function syncMobileFollowUpComposerHighlight(): void {
  const cue = readFollowUpComposerCue(getTutorialScrollRoot().getScrollTop())
  for (const node of [cue.top, cue.bottom]) {
    if (!node) continue
    if (node === cue.element) node.classList.add('mobile-tutorial-highlight')
    else node.classList.remove('mobile-tutorial-highlight')
  }
}

function followUpRingsMatchLiveTargets(): boolean {
  const results = document.querySelector('.results-section')
  const composer = followUpComposerTarget()
  const resultsRing = document.querySelector('.mobile-tutorial-backdrop-follow-up-results-ring')
  const composerRing = document.querySelector('.mobile-tutorial-backdrop-follow-up-composer-ring')
  if (
    !(results instanceof HTMLElement) ||
    !(composer instanceof HTMLElement) ||
    !(resultsRing instanceof HTMLElement) ||
    !(composerRing instanceof HTMLElement)
  ) {
    return false
  }
  const resultsBox = results.getBoundingClientRect()
  const composerBox = composer.getBoundingClientRect()
  return (
    followUpRingMatchesTarget(resultsBox, resultsRing.getBoundingClientRect()) &&
    followUpRingMatchesTarget(composerBox, composerRing.getBoundingClientRect())
  )
}

function MobileFollowUpRings({
  enter,
  results,
  composer,
  resultsAnchorY,
  composerAnchorY,
  resultsRadius,
  composerRadius,
  frameShadow,
}: {
  enter: boolean
  results: { top: number; left: number; width: number; height: number }
  composer: { top: number; left: number; width: number; height: number }
  resultsAnchorY: number
  composerAnchorY: number
  resultsRadius: number
  composerRadius: number
  frameShadow: string
}) {
  const enterClass = enter ? ' mobile-tutorial-backdrop-cutout--enter' : ''
  const ringStyle = (
    box: { top: number; left: number; width: number; height: number },
    radius: number
  ) => ({
    position: 'absolute' as const,
    top: `${box.top}px`,
    left: `${box.left}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    borderRadius: `${radius}px`,
    boxShadow: frameShadow,
    zIndex: 9999,
    pointerEvents: 'none' as const,
    background: 'transparent',
  })
  return (
    <>
      <TutorialFollowUpDim
        maskId="mobile-tutorial-follow-up-dim-mask"
        color="rgba(0, 0, 0, 0.65)"
        holes={[
          { ...results, rx: resultsRadius },
          { ...composer, rx: composerRadius },
        ]}
      />
      <div
        className={`mobile-tutorial-backdrop-cutout${enterClass} mobile-tutorial-backdrop-follow-up-results-ring`}
        data-scroll-anchor-y={resultsAnchorY}
        style={ringStyle(results, resultsRadius)}
      />
      <div
        className={`mobile-tutorial-backdrop-cutout${enterClass} mobile-tutorial-backdrop-follow-up-composer-ring`}
        data-scroll-anchor-y={composerAnchorY}
        style={ringStyle(composer, composerRadius)}
      />
    </>
  )
}

// Mobile-specific step configurations (can override desktop positions and descriptions)
const MOBILE_STEP_OVERRIDES: Partial<
  Record<
    TutorialStep,
    { targetSelector?: string; position?: 'top' | 'bottom'; description?: string }
  >
> = {
  // On mobile, some steps might need different selectors or positions
  'expand-provider': {
    position: 'top', // Match desktop: tooltip above after provider is centered
  },
  'enter-prompt': {
    position: 'top', // Show above textarea initially on mobile
  },
  'enter-prompt-2': {
    position: 'top', // Show above textarea initially on mobile
  },
  'follow-up': {
    position: 'bottom', // Tooltip below the composer so results stay visible (mobile step 5)
    description: FOLLOW_UP_MOBILE_DESCRIPTION,
  },
  'view-follow-up-results': {
    description:
      'Read the latest replies from each model. Compare how they stay consistent with the conversation so far.',
  },
}

// Steps that target the textarea - tooltip appears above on mobile
const TEXTAREA_STEPS: TutorialStep[] = ['enter-prompt', 'enter-prompt-2']
// Dropdown steps should keep tooltip above to avoid covering menus
const MobileTutorialOverlay: React.FC<MobileTutorialOverlayProps> = ({
  step,
  tutorialProviderNames,
  tutorialVisibleStepOrder = TUTORIAL_VISIBLE_STEP_ORDER,
  tutorialStarterEntries = [],
  tutorialSplitModelSteps = false,
  onComplete,
  onSkip,
  isStepCompleted = false,
  isLoading = false,
  streamAnswerStarted = false,
  followUpSubmitStarted = false,
}) => {
  useTutorialSubmitAttention(step)
  const overlayRef = useRef<HTMLDivElement>(null)
  const tutorialProviderNamesRef = useRef(tutorialProviderNames)
  tutorialProviderNamesRef.current = tutorialProviderNames
  const [targetElement, setTargetElement] = useState<HTMLElement | null>(null)
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null)
  const [backdropRect, setBackdropRect] = useState<TargetRect | null>(null)
  /** Second clear rect for follow-up: below-results composer (not wrapped by the blue frame). */
  const [followUpComposerHoleRect, setFollowUpComposerHoleRect] = useState<TargetRect | null>(null)
  const [dropdownRect, setDropdownRect] = useState<TargetRect | null>(null)
  const [tooltipPosition, setTooltipPosition] = useState<TooltipPosition | null>(null)
  const tooltipPositionRef = useRef<TooltipPosition | null>(null)
  tooltipPositionRef.current = tooltipPosition
  const [isVisible, setIsVisible] = useState(false)
  const [isTargetOffScreen, setIsTargetOffScreen] = useState<'up' | 'down' | null>(null)
  /** Prompt step: composer and tooltip are both fully outside the layout viewport. */
  const [scrollBackDirection, setScrollBackDirection] = useState<'up' | 'down' | null>(null)
  const scrollBackActiveRef = useRef(false)
  const promptScrollBaselineRef = useRef<number | null>(null)
  const [loadingStreamingRect, setLoadingStreamingRect] = useState<TargetRect | null>(null)
  // Track when an automatic step transition is in progress to suppress scroll indicator
  const [isStepTransitioning, setIsStepTransitioning] = useState(false)
  const isStepTransitioningRef = useRef(false)
  const spotlightSettledRef = useRef(false)
  const settledStepRef = useRef<TutorialStep | null>(null)
  const lastMaintainScrollRef = useRef<number | null>(null)
  const lastMaintainMissRef = useRef<string | null>(null)
  const maintainAttemptsRef = useRef(0)
  // Set synchronously when this step's card is shown. A later target search
  // must not hide it again: that left step 1 highlighted with no tooltip.
  const tooltipShownForStepRef = useRef<TutorialStep | null>(null)
  const prevIsLoadingRef = useRef(isLoading)
  const dropdownWasOpenedRef = useRef<boolean>(false)
  // Refs do not re-render. Done stays disabled until this state flips.
  const [historyDropdownOpened, setHistoryDropdownOpened] = useState(false)
  // State for save-selection step so Done button re-renders when user clicks (ref doesn't trigger re-renders)
  const [saveSelectionDropdownOpened, setSaveSelectionDropdownOpened] = useState(false)
  // Portal root for rendering tutorial UI - ensures position: fixed works correctly
  const [portalRoot, setPortalRoot] = useState<HTMLElement | null>(null)
  const stepRef = useRef<TutorialStep | null>(null)
  stepRef.current = step
  const targetElementRef = useRef<HTMLElement | null>(null)
  targetElementRef.current = targetElement
  // The entrance ease lives outside one effect run. A measurement re-render
  // used to clean that effect up and cancel the ease after a few pixels.
  const activePromptScrollRef = useRef<{
    step: TutorialStep
    cancel: () => void
    done: Promise<void>
  } | null>(null)
  const isLoadingRef = useRef(isLoading)
  isLoadingRef.current = isLoading
  const streamAnswerStartedRef = useRef(streamAnswerStarted)
  streamAnswerStartedRef.current = streamAnswerStarted
  const followUpSubmitStartedRef = useRef(followUpSubmitStarted)
  followUpSubmitStartedRef.current = followUpSubmitStarted
  /** True after step 7's own submit, so composer seating yields to the shared spotlight. */
  const followUpStreamingRoundRef = useRef(false)
  const suppressReviewTooltipRevealRef = useRef(false)
  const prevStepForTooltipExitRef = useRef<TutorialStep | null>(null)
  // Survives the position effect's StrictMode re-run. Cleared by the interval itself.
  const revealTimerRef = useRef<number | null>(null)

  // Inside `.app`, so absolute highlights share the page's scroll container.
  useEffect(() => {
    if (typeof document === 'undefined') return

    const el = ensureTutorialScrollLayer('mobile-tutorial-portal-root')
    setPortalRoot(el)

    return () => {
      if (el?.parentNode) el.parentNode.removeChild(el)
      // Restore composer and all elements when tutorial completes (unmount)
      getHeroComposerForDropdownSteps()?.classList.remove('tutorial-dropdown-container-active')
      clearHistoryComposerLift()
      document.querySelectorAll('.mobile-tutorial-highlight').forEach(htmlEl => {
        htmlEl.classList.remove('mobile-tutorial-highlight')
      })
      document.querySelectorAll('.mobile-tutorial-button-pulsate').forEach(htmlEl => {
        htmlEl.classList.remove('mobile-tutorial-button-pulsate')
      })
      document.querySelectorAll('.mobile-tutorial-tabs-pulse').forEach(htmlEl => {
        htmlEl.classList.remove('mobile-tutorial-tabs-pulse')
      })
    }
  }, [])

  // Estimated tooltip height - smaller for short viewports
  const getTooltipEstimatedHeight = () => {
    const vh = window.innerHeight
    if (vh < 600) return 130
    if (vh < 700) return 150
    return 180
  }
  const tooltipEstimatedHeight = getTooltipEstimatedHeight()
  const previousStepRef = useRef<TutorialStep | null>(null)
  // Steps 9 and 10 keep the tooltip where step entry placed it. Opening a
  // dropdown must not recompute that position.
  const frozenPairRef = useRef<{
    step: TutorialStep
    tooltipTop: number
    tooltipLeft: number
    arrowDirection: TooltipPosition['arrowDirection']
    arrowOffset: number
    scrollTop: number
    lift: number
  } | null>(null)
  // Capture only the position written when the card finishes fading in.
  const pairFreezeReadyRef = useRef(false)
  // Step 7 and step 8 scroll once to seat the card. Later motion only moves the
  // card. A scroll on every frame pulls the page back under the finger.
  const reviewScrollSeatedRef = useRef(false)
  const followUpScrollSeatedRef = useRef(false)
  // Set once the last pre-reveal seat scroll has run. Later interval scrolls
  // would move the card after it is opaque.
  const followUpSeatFrozenRef = useRef(false)
  // Other scroll listeners publish the seat before this one runs. Compare
  // against the seat the card was last painted for.
  const followUpPositionedSeatRef = useRef<'top' | 'bottom'>('bottom')
  // Step 7's two rings stay mounted after the reveal. Swapping the backdrop
  // branch remounts them, and tutorial-frame-in starts again at opacity 0.2.
  const followUpRingsRevealedRef = useRef(false)
  // Content box last painted onto the step 7 rings. WebKit reports a new
  // viewport box every time top/left is rewritten, so a 48ms retry that
  // paints the same target never lets the highlight sit still.
  const followUpPaintKeyRef = useRef('')
  // Last content top commanded for the frozen step 7 card. A second sample
  // before paint must not apply the same pixel gap again.
  const followUpAnchorCommandRef = useRef<number | null>(null)
  const [followUpRingsRevealed, setFollowUpRingsRevealed] = useState(false)
  // History → save keeps the composer cutout mounted. Replaying its opacity
  // transition (or swapping in the full-screen dim) leaves Mobile Safari at a
  // partial opacity, so step 10's ring paints fainter than step 9's.
  const [preserveComposerRing, setPreserveComposerRing] = useState(false)
  // Expand → select keeps the open dropdown and its ring. The usual step
  // change would blank the spotlight, hide the card, and scroll the list.
  const holdProviderExpandFrameRef = useRef(false)
  const calculatePositionsRef = useRef<(() => void) | null>(null)

  // Reset dropdown opened flag when step changes
  useEffect(() => {
    if (step !== 'history-dropdown') {
      dropdownWasOpenedRef.current = false
      setHistoryDropdownOpened(false)
    }
    if (step !== 'history-dropdown' && step !== 'save-selection') {
      clearTutorialScrollTail()
    }
    reviewScrollSeatedRef.current = false
    followUpScrollSeatedRef.current = false
    followUpSeatFrozenRef.current = false
    followUpAnchorCommandRef.current = null
    if (step !== 'follow-up') {
      followUpRingsRevealedRef.current = false
      setFollowUpRingsRevealed(false)
    }
  }, [step])

  // Skip or finish while still on history/save unmounts this overlay without
  // another step change. The scroll tail must not stay on the page.
  useEffect(() => {
    return () => {
      clearTutorialScrollTail()
    }
  }, [])

  // Reset save-selection flag synchronously before paint when entering step 8
  useLayoutEffect(() => {
    if (step === 'save-selection') {
      setSaveSelectionDropdownOpened(false)
    }
  }, [step])

  // Drop the history lift before paint, while the tooltip is already hidden,
  // so the step 9 → 10 card does not travel while it is opaque.
  useLayoutEffect(() => {
    if (step !== 'history-dropdown') clearHistoryComposerLift()
  }, [step])

  // The history list closes on the same click that advances to save. That
  // click also tears down the scroll watcher, so the ring kept the open-list
  // height until the tooltip fade finished. Measure the composer frame before
  // paint instead. Later panel open/close is handled by the frame watcher.
  const publishHistoryComposerFrame = useCallback(() => {
    const stepNow = stepRef.current
    if (stepNow !== 'history-dropdown' && stepNow !== 'save-selection') return
    const frame = readHistoryComposerFrame()
    if (!frame) return
    queueAnchoredRect(setDropdownRect, targetRectFromFrame(frame))
  }, [])

  useLayoutEffect(() => {
    publishHistoryComposerFrame()
  }, [step, publishHistoryComposerFrame])

  // Step 5 tooltip must vanish before step 6 paints; same pattern as desktop useTutorialOverlay.
  useLayoutEffect(() => {
    const prev = prevStepForTooltipExitRef.current
    if (prev === 'follow-up' && step === 'view-follow-up-results') {
      setIsVisible(false)
      suppressReviewTooltipRevealRef.current = true
    }
    prevStepForTooltipExitRef.current = step
  }, [step])

  // Hide tooltip and highlight before paint on every step, including provider handoffs.
  useLayoutEffect(() => {
    const prev = previousStepRef.current
    if (step !== prev) {
      pairFreezeReadyRef.current = false
    }
    if (step && step !== prev) {
      previousStepRef.current = step
      tooltipShownForStepRef.current = null
    }
    if (frozenPairRef.current && frozenPairRef.current.step !== step) {
      frozenPairRef.current = null
    }
    setPreserveComposerRing(prev === 'history-dropdown' && step === 'save-selection')
    if (step !== 'follow-up') followUpRingsRevealedRef.current = false
    if (!step) {
      spotlightSettledRef.current = false
      settledStepRef.current = null
      setTutorialSpotlightSettling(false)
      return
    }
    if (isProviderExpandSettleHandoff(prev, step)) {
      holdProviderExpandFrameRef.current = true
      spotlightSettledRef.current = false
      settledStepRef.current = null
      isStepTransitioningRef.current = false
      setIsStepTransitioning(false)
      setTutorialSpotlightSettling(false)
      setIsVisible(true)
      calculatePositionsRef.current?.()
      return
    }
    if (settledStepRef.current === step && spotlightSettledRef.current) return
    spotlightSettledRef.current = false
    isStepTransitioningRef.current = true
    setIsStepTransitioning(true)
    setIsTargetOffScreen(null)
    scrollBackActiveRef.current = false
    promptScrollBaselineRef.current = null
    setScrollBackDirection(null)
    setTutorialSpotlightSettling(true)
  }, [step])

  // When loading ends on a submit step, the step is about to change to follow-up.
  // Preemptively hide the overlay NOW (before the step change render) so the cutout
  // doesn't visibly jump from the results section back to the submit button for one frame.
  useLayoutEffect(() => {
    const isSubmitStep = step === 'submit-comparison' || step === 'submit-comparison-2'
    if (isSubmitStep && prevIsLoadingRef.current && !isLoading) {
      isStepTransitioningRef.current = true
      setIsStepTransitioning(true)
    }
    prevIsLoadingRef.current = isLoading
  }, [isLoading, step])

  // A short viewport (mobile keyboard) can mark the prompt off-screen and unmount the
  // card. When the window grows back, put the card back so Done stays available.
  useEffect(() => {
    const onResize = () => {
      const current = stepRef.current
      if (current !== 'enter-prompt' && current !== 'enter-prompt-2') return
      setIsTargetOffScreen(null)
      setIsVisible(true)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Find target element for current step
  useEffect(() => {
    if (!step) {
      setTargetElement(null)
      setTargetRect(null)
      setBackdropRect(null)
      setDropdownRect(null)
      setIsVisible(false)
      // Cleanup
      document.querySelectorAll('.mobile-tutorial-highlight').forEach(el => {
        el.classList.remove('mobile-tutorial-highlight')
      })
      return
    }

    const config = resolveTutorialStepConfig(step, tutorialStarterEntries, tutorialSplitModelSteps)
    if (!config) return

    const findElement = (): boolean => {
      let element: HTMLElement | null = null

      // Special handling for certain steps
      if (isProviderPickerTutorialStep(step)) {
        const names = tutorialProviderNamesRef.current
        if (isExpandProviderTutorialStep(step) && names.length === 0) {
          return false
        }
        const layout = getTutorialProviderStepLayout(step as TutorialProviderLayoutStep, names)
        if (layout.highlights.length > 0) {
          element = layout.highlights[0]
        }
      } else if (step === 'enter-prompt' || step === 'enter-prompt-2') {
        element = getComposerElement()
        if (!element) {
          const textarea = document.querySelector(
            '[data-testid="comparison-input-textarea"]'
          ) as HTMLElement
          if (textarea) {
            element = textarea.closest('.composer') as HTMLElement
          }
        }
      } else if (step === 'view-follow-up-results') {
        element =
          (document.querySelector(config.targetSelector) as HTMLElement) ||
          (document.querySelector('.results-section') as HTMLElement)
      } else if (step === 'follow-up') {
        // The hero composer sits above the model list. Step 7 targets the composer
        // that portals under the results, so the cards and that composer share the screen.
        element = document.querySelector(
          '[data-after-results-composer-slot] .composer:not(.composer-placeholder)'
        ) as HTMLElement | null
      } else if (step === 'history-dropdown') {
        // The hero mirror button is inert after a comparison. The clickable one
        // is the composer under the results.
        element = getBelowResultsHistoryToggleButton()
      } else if (step === 'save-selection') {
        element = getBelowResultsSavedSelectionsButton()
      } else {
        element = document.querySelector(config.targetSelector) as HTMLElement
      }

      if (element && (element.offsetParent !== null || element.offsetWidth > 0)) {
        setTargetElement(element)
        const alreadyShown = tooltipShownForStepRef.current === step
        if (step === 'view-follow-up-results' && suppressReviewTooltipRevealRef.current) {
          suppressReviewTooltipRevealRef.current = false
          tooltipShownForStepRef.current = step
          setIsVisible(true)
        } else if (alreadyShown) {
          // A provider list that arrives after the card is showing must not
          // hide it. Step 1 did that and left only the highlighted row.
          setIsVisible(true)
        } else if (isPrimaryExpandProviderStep(step)) {
          setIsVisible(false)
        } else if (step === 'follow-up' && !isFollowUpComposerReady()) {
          setIsVisible(false)
        } else if (isSelectModelTutorialStep(step)) {
          setIsVisible(true)
        } else if (isProviderPickerTutorialStep(step)) {
          setIsVisible(true)
        } else {
          setIsVisible(true)
        }
        return true
      }
      return false
    }

    let cancelled = false
    let retryTimer: number | null = null
    if (!findElement()) {
      let attempts = 0
      const maxAttempts = step === 'follow-up' ? 120 : 15
      const attemptDelay = step === 'follow-up' ? 100 : 300
      const tryFind = () => {
        if (cancelled || stepRef.current !== step) return
        attempts++
        if (findElement()) return
        if (attempts < maxAttempts) {
          retryTimer = window.setTimeout(tryFind, attemptDelay)
        } else if (stepRef.current !== 'follow-up') {
          suppressReviewTooltipRevealRef.current = false
          tooltipShownForStepRef.current = step
          setIsVisible(true) // Show tooltip anyway
        }
      }
      retryTimer = window.setTimeout(tryFind, 300)
    }
    return () => {
      cancelled = true
      if (retryTimer != null) window.clearTimeout(retryTimer)
    }
  }, [step, tutorialStarterEntries, tutorialSplitModelSteps, tutorialProviderNames])

  // Calculate target rect and tooltip position
  // Rings only. The follow-up tooltip position is committed once, while the
  // card is still hidden. Updating it again after the card is opaque is the
  // travel Mobile Safari records. The holes still have to follow the results
  // and the composer or the highlight sits off the target.
  const publishFollowUpCutouts = useCallback(() => {
    const keepMounted = followUpRingsRevealedRef.current
    const resultsSection = document.querySelector('.results-section')
    if (resultsSection instanceof HTMLElement) {
      const r = resultsSection.getBoundingClientRect()
      paintFollowUpRing('.mobile-tutorial-backdrop-follow-up-results-ring', r)
      queueAnchoredRect(setBackdropRect, {
        top: r.top,
        left: r.left,
        width: r.width,
        height: r.height,
        centerX: r.left + r.width / 2,
        centerY: r.top + r.height / 2,
      })
    } else if (!keepMounted) {
      setBackdropRect(null)
    }
    const composer = followUpComposerTarget()
    if (composer) {
      const r = composer.getBoundingClientRect()
      paintFollowUpRing('.mobile-tutorial-backdrop-follow-up-composer-ring', r)
      queueAnchoredRect(setFollowUpComposerHoleRect, {
        top: r.top,
        left: r.left,
        width: r.width,
        height: r.height,
        centerX: r.left + r.width / 2,
        centerY: r.top + r.height / 2,
      })
    } else if (!keepMounted) {
      setFollowUpComposerHoleRect(null)
    }
  }, [])

  // The rings follow a content-box move. The card was committed once, while it
  // was hidden, so the same move leaves the caret floating under the composer.
  // Glue it back. Skip a pure scroll: the absolute layer already moves with
  // the field, and rewriting an unchanged top is the travel Mobile Safari records.
  const syncFollowUpTooltipAnchor = useCallback(() => {
    if (
      stepRef.current !== 'follow-up' ||
      !followUpRingsRevealedRef.current ||
      !followUpSeatFrozenRef.current ||
      !spotlightSettledRef.current ||
      isStepTransitioningRef.current ||
      followUpStreamingRoundRef.current
    ) {
      return
    }
    const rect = followUpComposerTarget()?.getBoundingClientRect()
    const stored = tooltipPositionRef.current
    if (!rect || rect.width < 2 || rect.height < 2 || !stored || stored.useFullscreen) return
    const origin = readTutorialContentOrigin()
    const content = scrollContentOffset(stored)
    // The bottom composer keeps the card under the frame. The hero seat uses
    // that same caret when the card is below, and the top edge when it flipped.
    const placeBelow = getActiveFollowUpComposerSeat() !== 'top' || stored.arrowDirection !== 'down'
    const tooltipHeight = overlayRef.current?.getBoundingClientRect().height ?? 0
    const next = placeBelow
      ? rect.bottom + TUTORIAL_FRAME_OUTSET_PX + MOBILE_TUTORIAL_ARROW_PX - origin.y
      : rect.top - TUTORIAL_FRAME_OUTSET_PX - tooltipHeight - MOBILE_TUTORIAL_ARROW_PX - origin.y
    if (Math.abs(content.top - next) < 2) {
      followUpAnchorCommandRef.current = null
      return
    }
    if (
      followUpAnchorCommandRef.current != null &&
      Math.abs(followUpAnchorCommandRef.current - next) < 2
    ) {
      return
    }
    followUpAnchorCommandRef.current = next
    setTooltipPosition(prev => {
      if (!prev || prev.useFullscreen) return prev
      const live = scrollContentOffset(prev)
      const arrowDirection = placeBelow ? 'up' : 'down'
      if (Math.abs(live.top - next) < 2 && prev.arrowDirection === arrowDirection) return prev
      return {
        ...prev,
        top: next + origin.y,
        left: live.left + origin.x,
        anchorX: origin.x,
        anchorY: origin.y,
        arrowDirection,
      }
    })
  }, [])

  const publishFollowUpCutoutsIfDrifted = useCallback(() => {
    if (stepRef.current !== 'follow-up' || !followUpRingsRevealedRef.current) return
    // The follow-up request owns the single processing hole. Rewriting the
    // composer rings while that hole is up would fight the frame. The tooltip
    // re-anchor has the same guard, so skip both until that hole is gone.
    if (followUpStreamingRoundRef.current) return
    syncFollowUpTooltipAnchor()
    const results = document.querySelector('.results-section')
    const composer = followUpComposerTarget()
    if (!(results instanceof HTMLElement) || !(composer instanceof HTMLElement)) return
    const origin = readTutorialContentOrigin()
    const keyFor = (el: HTMLElement) => {
      const rect = el.getBoundingClientRect()
      return [
        Math.round(rect.top - origin.y),
        Math.round(rect.left - origin.x),
        Math.round(rect.width),
        Math.round(rect.height),
      ].join(':')
    }
    const key = `${keyFor(results)}|${keyFor(composer)}`
    const previous = followUpPaintKeyRef.current
    if (previous) {
      const before = previous.split(/[|:]/).map(Number)
      const after = key.split(/[|:]/).map(Number)
      // A 1px WebKit flip is the same box. Updating the stored key would
      // let that flip accumulate into a real rewrite.
      if (
        before.length === after.length &&
        before.every((value, index) => Math.abs(value - (after[index] ?? 0)) < 2)
      ) {
        return
      }
    }
    if (followUpRingsMatchLiveTargets()) {
      followUpPaintKeyRef.current = key
      return
    }
    publishFollowUpCutouts()
    followUpPaintKeyRef.current = key
  }, [publishFollowUpCutouts, syncFollowUpTooltipAnchor])

  // The results section can grow after the first placement. ResizeObserver
  // misses a move that does not change the border box. Repaint when that
  // content box moves. Rewriting the same box makes WebKit report a new
  // viewport rect on every sample, so step 7 never sits still after a scroll.
  useLayoutEffect(() => {
    if (step !== 'follow-up' || !followUpRingsRevealed) return
    followUpPaintKeyRef.current = ''
    publishFollowUpCutoutsIfDrifted()
    const id = window.setInterval(publishFollowUpCutoutsIfDrifted, 48)
    return () => window.clearInterval(id)
  }, [step, followUpRingsRevealed, publishFollowUpCutoutsIfDrifted])

  const calculatePositions = useCallback(() => {
    if (!targetElement || !step) return

    const pairStep = step === 'history-dropdown' || step === 'save-selection'
    let frozenPair =
      pairStep &&
      spotlightSettledRef.current &&
      pairFreezeReadyRef.current &&
      frozenPairRef.current?.step === step
        ? frozenPairRef.current
        : null
    if (frozenPair) {
      const root = getTutorialScrollRoot()
      if (Math.abs(root.getScrollTop() - frozenPair.scrollTop) > 0.5) {
        // The user moved the page. Drop the freeze and place the card again.
        // Restoring the old offset is what made history and save fight the scroll.
        frozenPairRef.current = null
        frozenPair = null
      } else {
        const composer = getComposerElement()
        if (composer && Math.abs(readHistoryComposerLift(composer) - frozenPair.lift) > 0.5) {
          setHistoryComposerLift(composer, frozenPair.lift)
        }
      }
    }

    if (step !== 'follow-up' && step !== 'view-follow-up-results') {
      setFollowUpComposerHoleRect(null)
    }

    const providerLayout = isProviderPickerTutorialStep(step)
      ? getTutorialProviderStepLayout(
          step as TutorialProviderLayoutStep,
          tutorialProviderNamesRef.current
        )
      : null
    const rect =
      providerLayout?.layoutRect ??
      (step === 'select-models'
        ? (targetElement.querySelector('.provider-header')?.getBoundingClientRect() ??
          targetElement.getBoundingClientRect())
        : targetElement.getBoundingClientRect())
    const placementRect = rect
    const viewportWidth = window.innerWidth
    const visualViewport = readVisualViewportBox()
    // Side choice stays on the layout viewport. Composer steps scroll the card
    // with the field; measuring against the shorter visual viewport flipped the
    // card and left it behind the composer.
    const viewportHeight = window.innerHeight
    const padding = 12 // Padding from screen edges
    const tooltipRect = overlayRef.current?.getBoundingClientRect()
    const tooltipHeight = tooltipRect?.height ?? tooltipEstimatedHeight
    // CSS caps .mobile-tutorial-tooltip at 300px (width: 100%). The desktop
    // card is 340px. Using that estimate while the card is unmounted, then
    // measuring 300px after it is already opaque, shifts the card 20px sideways.
    const measuredWidth = tooltipRect && tooltipRect.width > 1 ? tooltipRect.width : null
    const tooltipWidth = measuredWidth ?? Math.min(300, viewportWidth)
    const arrowSize = 10
    const isSubmitTooltipStep = step === 'submit-comparison' || step === 'submit-comparison-2'

    const newTargetRect: TargetRect = {
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
      centerX: rect.left + rect.width / 2,
      centerY: rect.top + rect.height / 2,
    }
    queueAnchoredRect(setTargetRect, newTargetRect)

    if (step === 'follow-up') {
      publishFollowUpCutouts()
    } else if (step === 'view-follow-up-results') {
      const resultsSection = document.querySelector('.results-section') as HTMLElement | null
      if (resultsSection) {
        const r = resultsSection.getBoundingClientRect()
        queueAnchoredRect(setBackdropRect, {
          top: r.top,
          left: r.left,
          width: r.width,
          height: r.height,
          centerX: r.left + r.width / 2,
          centerY: r.top + r.height / 2,
        })
      } else {
        setBackdropRect(null)
      }
      setFollowUpComposerHoleRect(null)
    } else if (TEXTAREA_STEPS.includes(step)) {
      // Keep the entire composer (prompt + toolbar) visible/bright for textarea steps (3 and 6).
      const composer = getComposerElement()
      if (composer) {
        const inputWrapper = composer.querySelector('.composer-input-wrapper') as HTMLElement | null
        const toolbar = composer.querySelector('.composer-toolbar') as HTMLElement | null
        const parts = [inputWrapper, toolbar].filter(Boolean) as HTMLElement[]
        const rects = (parts.length > 0 ? parts : [composer]).map(el => el.getBoundingClientRect())
        const minTop = Math.min(...rects.map(r => r.top))
        const minLeft = Math.min(...rects.map(r => r.left))
        const maxRight = Math.max(...rects.map(r => r.right))
        const maxBottom = Math.max(...rects.map(r => r.bottom))
        const width = maxRight - minLeft
        const height = maxBottom - minTop
        queueAnchoredRect(setBackdropRect, {
          top: minTop,
          left: minLeft,
          width,
          height,
          centerX: minLeft + width / 2,
          centerY: minTop + height / 2,
        })
      } else {
        setBackdropRect(null)
      }
    } else if (step === 'submit-comparison' || step === 'submit-comparison-2') {
      // Keep the entire composer (prompt + toolbar) visible/bright during submit steps.
      // Tooltip still targets the submit button, but the cutout should match step 3 behavior.
      const composer = getComposerElement()
      if (composer) {
        const inputWrapper = composer.querySelector('.composer-input-wrapper') as HTMLElement | null
        const toolbar = composer.querySelector('.composer-toolbar') as HTMLElement | null
        const parts = [inputWrapper, toolbar].filter(Boolean) as HTMLElement[]
        const rects = (parts.length > 0 ? parts : [composer]).map(el => el.getBoundingClientRect())
        const minTop = Math.min(...rects.map(r => r.top))
        const minLeft = Math.min(...rects.map(r => r.left))
        const maxRight = Math.max(...rects.map(r => r.right))
        const maxBottom = Math.max(...rects.map(r => r.bottom))
        const width = maxRight - minLeft
        const height = maxBottom - minTop
        queueAnchoredRect(setBackdropRect, {
          top: minTop,
          left: minLeft,
          width,
          height,
          centerX: minLeft + width / 2,
          centerY: minTop + height / 2,
        })
      } else {
        setBackdropRect(null)
      }
    } else if (isProviderPickerTutorialStep(step)) {
      if (providerLayout?.layoutRect) {
        const r = providerLayout.layoutRect
        queueAnchoredRect(setBackdropRect, {
          top: r.top,
          left: r.left,
          width: r.width,
          height: r.height,
          centerX: r.left + r.width / 2,
          centerY: r.top + r.height / 2,
        })
      } else {
        setBackdropRect(null)
      }
    } else {
      setBackdropRect(null)
    }

    if (step === 'save-selection' || step === 'history-dropdown') {
      // Same composer ring on both steps (input + toolbar, plus the open history list).
      const frame = readHistoryComposerFrame()
      if (frame) {
        queueAnchoredRect(setDropdownRect, targetRectFromFrame(frame))
      } else {
        setDropdownRect(null)
      }
    } else {
      setDropdownRect(null)
    }

    // Check if target is off the visible viewport, not the layout viewport.
    // A mobile URL bar makes those differ, and the card was treated as gone.
    if (rect.bottom < visualViewport.top) {
      setIsTargetOffScreen('up')
    } else if (rect.top > visualViewport.top + visualViewport.height) {
      setIsTargetOffScreen('down')
    } else {
      setIsTargetOffScreen(null)
    }

    // Prompt and follow-up: the card stays while the composer is merely clipped
    // or covered by the keyboard. The scroll-back hint appears only after a
    // vertical scroll takes the composer fully outside the layout viewport.
    // Enter-prompt also waits until the tooltip has left, because that card can
    // hang below a composer that has only just cleared the top. Follow-up shows
    // as soon as the composer is fully out, so the card cannot sit over results.
    if (step === 'follow-up') {
      const scrollTop = getTutorialScrollRoot().getScrollTop()
      const followUpHint = followUpScrollHint(scrollTop)
      if (!followUpHint) {
        promptScrollBaselineRef.current = scrollTop
        if (scrollBackActiveRef.current) {
          scrollBackActiveRef.current = false
          setScrollBackDirection(null)
        }
      } else {
        const scrolledAway =
          promptScrollBaselineRef.current != null &&
          Math.abs(scrollTop - promptScrollBaselineRef.current) > 24
        const nextScrollBack = scrolledAway ? followUpHint : null
        scrollBackActiveRef.current = nextScrollBack != null
        setScrollBackDirection(prev => (prev === nextScrollBack ? prev : nextScrollBack))
      }
    } else if (tutorialStepFollowsComposer(step)) {
      const scrollTop = getTutorialScrollRoot().getScrollTop()
      const composerRect = rect
      const composerOff = scrollBackDirectionForTarget(composerRect, null, true)
      if (!composerOff) {
        // Remember the last offset where the composer was still on screen,
        // including during the settle scroll.
        promptScrollBaselineRef.current = scrollTop
        if (scrollBackActiveRef.current) {
          scrollBackActiveRef.current = false
          setScrollBackDirection(null)
        }
      } else {
        const scrolledAway =
          promptScrollBaselineRef.current != null &&
          Math.abs(scrollTop - promptScrollBaselineRef.current) > 24
        const nextScrollBack = scrolledAway
          ? scrollBackDirectionForTarget(
              composerRect,
              overlayRef.current?.getBoundingClientRect() ?? null,
              scrollBackActiveRef.current
            )
          : null
        scrollBackActiveRef.current = nextScrollBack != null
        setScrollBackDirection(prev => (prev === nextScrollBack ? prev : nextScrollBack))
      }
    } else if (scrollBackActiveRef.current) {
      scrollBackActiveRef.current = false
      setScrollBackDirection(null)
    }

    // Place against the framed highlight, not a stale header or a clamped screen edge.
    // Follow-up keeps the card below the composer. Step 8 points down at the
    // results while their top edge is on screen, and up from below that panel
    // once the edge has scrolled away. It does not cover the replies or the composer.
    // Each of those scrolls runs once, while the step is seating. After that the
    // card moves with the highlight and the page stays where the user put it.
    const reviewStep = step === 'view-follow-up-results' && !isLoadingRef.current
    const tooltipForScroll = tooltipHeight > 1 ? tooltipHeight : tooltipEstimatedHeight
    if (reviewStep && !reviewScrollSeatedRef.current) {
      const results = document.querySelector('.results-section')
      if (results instanceof HTMLElement && results.getBoundingClientRect().height > 2) {
        scrollReviewTooltipBesideResults({
          tooltipHeight: tooltipForScroll,
          arrowSize,
          padding,
        })
        reviewScrollSeatedRef.current = true
      }
    } else if (
      !followUpScrollSeatedRef.current &&
      tutorialTooltipPrefersBelow(step) &&
      !followUpStreamingRoundRef.current &&
      !spotlightSettledRef.current &&
      !isLoadingRef.current
    ) {
      scrollFollowUpHighlightIntoView({
        tooltipHeight: tooltipForScroll,
        arrowSize,
        preferred: 'below',
      })
    }
    const spotlight = readTutorialSpotlightRect(step, tutorialProviderNamesRef.current)
    const frameSource = spotlight ?? placementRect
    if (spotlight) {
      newTargetRect.centerX = spotlight.left + spotlight.width / 2
      newTargetRect.centerY = spotlight.top + spotlight.height / 2
      queueAnchoredRect(setTargetRect, { ...newTargetRect })
    }
    const mobileOverride = MOBILE_STEP_OVERRIDES[step]
    const preferredPosition = mobileOverride?.position ?? 'top'
    const placed = reviewStep
      ? placeReviewTooltip({
          frameTop: frameSource.top - TUTORIAL_FRAME_OUTSET_PX,
          frameBottom: frameSource.bottom + TUTORIAL_FRAME_OUTSET_PX,
          tooltipHeight,
          arrowSize,
          padding,
        })
      : placeTooltipBoxAgainstFrame({
          frameTop: frameSource.top - TUTORIAL_FRAME_OUTSET_PX,
          frameBottom: frameSource.bottom + TUTORIAL_FRAME_OUTSET_PX,
          tooltipHeight,
          arrowSize,
          viewportHeight,
          padding,
          preferred: preferredPosition === 'bottom' ? 'below' : 'above',
          lockSide: tutorialTooltipPrefersBelow(step) && getActiveFollowUpComposerSeat() !== 'top',
        })

    // Composer steps must keep the card glued to the field, including while it
    // slides off screen so the scroll-back hint can replace it. Clamping those
    // cards pinned them in the viewport and the hint never appeared. Other
    // steps clamp so a card cannot sit above the URL bar or below the fold
    // while its highlight is still on screen.
    const clampTooltip =
      !reviewStep && !tutorialStepFollowsComposer(step) && !tutorialTooltipPrefersBelow(step)
    let tooltipTop = clampTooltip
      ? clampTooltipTop({
          top: placed.top,
          height: tooltipHeight,
          viewportTop: visualViewport.top,
          viewportHeight: visualViewport.height,
          padding,
        })
      : placed.top
    let tooltipLeft = 0
    let arrowDirection: 'up' | 'down' | 'left' | 'right' = placed.arrowDirection
    let arrowOffset = 50

    // Calculate horizontal position - try to center on target
    tooltipLeft = newTargetRect.centerX - tooltipWidth / 2

    // Ensure tooltip stays within viewport horizontally
    if (tooltipLeft < padding) {
      tooltipLeft = padding
    } else if (tooltipLeft + tooltipWidth > viewportWidth - padding) {
      tooltipLeft = viewportWidth - tooltipWidth - padding
    }

    // Calculate arrow offset to point at target center
    // Arrow offset is percentage from left edge of tooltip
    const targetCenterInTooltip = newTargetRect.centerX - tooltipLeft
    const rawArrowPct = (targetCenterInTooltip / Math.max(tooltipWidth, 1)) * 100
    // Submit sits on the right; when the tooltip is clamped horizontally, the true % can exceed 85 —
    // the old 15–85 clamp skewed the arrow left of the button. Allow a wider range on those steps only.
    arrowOffset = isSubmitTooltipStep
      ? Math.max(4, Math.min(96, rawArrowPct))
      : Math.max(15, Math.min(85, rawArrowPct))

    if (pairStep && spotlightSettledRef.current && pairFreezeReadyRef.current) {
      if (frozenPair) {
        tooltipTop = frozenPair.tooltipTop
        tooltipLeft = frozenPair.tooltipLeft
        arrowDirection = frozenPair.arrowDirection
        arrowOffset = frozenPair.arrowOffset
      } else {
        const composer = getComposerElement()
        frozenPairRef.current = {
          step,
          tooltipTop,
          tooltipLeft,
          arrowDirection,
          arrowOffset,
          scrollTop: getTutorialScrollRoot().getScrollTop(),
          lift: composer ? readHistoryComposerLift(composer) : 0,
        }
      }
    }

    if (clampTooltip) {
      tooltipTop = clampTooltipTop({
        top: tooltipTop,
        height: tooltipHeight,
        viewportTop: visualViewport.top,
        viewportHeight: visualViewport.height,
        padding,
      })
    }

    // The processing panel may stay framed. The card never points at it.
    let hideArrow = false
    if (!(pairStep && frozenPair)) {
      const decision = readTooltipAnchorAvoidingProcessingPanel({
        requested: frameSource,
        step,
        providerNames: tutorialProviderNamesRef.current,
        tooltipHeight,
        arrowSize,
        viewportTop: visualViewport.top,
        viewportHeight: visualViewport.height,
        preferred: preferredPosition === 'bottom' ? 'below' : 'above',
        lockSide: tutorialTooltipPrefersBelow(step) && getActiveFollowUpComposerSeat() !== 'top',
        padding,
      })
      const anchorMoved =
        decision != null &&
        (Math.abs(decision.anchor.top - frameSource.top) > 1 ||
          Math.abs(decision.anchor.left - frameSource.left) > 1 ||
          Math.abs(decision.anchor.height - frameSource.height) > 1)
      if (decision?.hideArrow) {
        const floated = floatTooltipClearOfProcessingPanel({
          tooltipWidth,
          tooltipHeight,
          viewportTop: visualViewport.top,
          viewportHeight: visualViewport.height,
          viewportWidth,
          padding,
        })
        tooltipTop = floated.top
        tooltipLeft = floated.left
        hideArrow = true
      } else if (decision && anchorMoved) {
        const next = reviewStep
          ? placeReviewTooltip({
              frameTop: decision.anchor.top - TUTORIAL_FRAME_OUTSET_PX,
              frameBottom: decision.anchor.bottom + TUTORIAL_FRAME_OUTSET_PX,
              tooltipHeight,
              arrowSize,
              padding,
            })
          : placeTooltipBoxAgainstFrame({
              frameTop: decision.anchor.top - TUTORIAL_FRAME_OUTSET_PX,
              frameBottom: decision.anchor.bottom + TUTORIAL_FRAME_OUTSET_PX,
              tooltipHeight,
              arrowSize,
              viewportHeight,
              padding,
              preferred: preferredPosition === 'bottom' ? 'below' : 'above',
              lockSide:
                tutorialTooltipPrefersBelow(step) && getActiveFollowUpComposerSeat() !== 'top',
            })
        tooltipTop = clampTooltip
          ? clampTooltipTop({
              top: next.top,
              height: tooltipHeight,
              viewportTop: visualViewport.top,
              viewportHeight: visualViewport.height,
              padding,
            })
          : next.top
        const centerX = decision.anchor.left + decision.anchor.width / 2
        tooltipLeft = centerX - tooltipWidth / 2
        if (tooltipLeft < padding) tooltipLeft = padding
        else if (tooltipLeft + tooltipWidth > viewportWidth - padding) {
          tooltipLeft = viewportWidth - tooltipWidth - padding
        }
        arrowDirection = next.arrowDirection
        const raw = ((centerX - tooltipLeft) / Math.max(tooltipWidth, 1)) * 100
        arrowOffset = isSubmitTooltipStep
          ? Math.max(4, Math.min(96, raw))
          : Math.max(15, Math.min(85, raw))
      }
    }

    const nextTooltip = withScrollAnchor({
      top: tooltipTop,
      left: tooltipLeft,
      arrowDirection,
      arrowOffset,
      useFullscreen: false as const,
      hideArrow,
    })
    setTooltipPosition(prev => {
      if (
        prev &&
        !prev.useFullscreen &&
        prev.arrowDirection === arrowDirection &&
        Math.abs(prev.arrowOffset - arrowOffset) < 0.5 &&
        Boolean(prev.hideArrow) === hideArrow
      ) {
        const prevPos =
          prev.anchorX != null && prev.anchorY != null
            ? scrollContentOffset(prev)
            : { top: prev.top, left: prev.left }
        const nextPos = scrollContentOffset(nextTooltip)
        if (
          Math.abs(prevPos.top - nextPos.top) < 0.5 &&
          Math.abs(prevPos.left - nextPos.left) < 0.5
        ) {
          return prev.anchorY == null ? nextTooltip : prev
        }
      }
      return nextTooltip
    })
  }, [targetElement, step, tooltipEstimatedHeight, publishFollowUpCutouts])
  calculatePositionsRef.current = calculatePositions

  // Update positions on mount, scroll, resize
  useEffect(() => {
    if (!targetElement || !step) return
    const currentStep = step

    const alreadySettled = spotlightSettledRef.current && settledStepRef.current === currentStep

    let cancelled = false
    let cancelPromptScroll = () => {}
    // Instant scroll except step 1 (hero → Select Models) and step 5 (models →
    // composer). A browser smooth scroll plus a fade timer is clamped on Mobile
    // Safari, so those two steps drive scrollTop themselves and only then
    // measure the spotlight.
    const behavior: ScrollBehavior = 'auto'

    const scrollByDelta = (delta: number, scrollBehavior: ScrollBehavior = behavior) => {
      if (Math.abs(delta) < 1) return
      const root = getTutorialScrollRoot()
      root.scrollToTop(Math.max(0, root.getScrollTop() + delta), scrollBehavior)
    }

    const runPromptScroll = async (targetTop: number) => {
      const active = activePromptScrollRef.current
      if (active && active.step === currentStep) {
        cancelPromptScroll = active.cancel
        try {
          await active.done
        } finally {
          if (cancelPromptScroll === active.cancel) cancelPromptScroll = () => {}
        }
        return
      }
      const motion = animateTutorialScrollTop(targetTop)
      const record = { step: currentStep, cancel: motion.cancel, done: motion.done }
      activePromptScrollRef.current = record
      cancelPromptScroll = motion.cancel
      try {
        await motion.done
      } finally {
        if (activePromptScrollRef.current === record) activePromptScrollRef.current = null
        if (cancelPromptScroll === motion.cancel) cancelPromptScroll = () => {}
      }
    }

    const liveSpotlight = () =>
      readTutorialSpotlightRect(currentStep, tutorialProviderNamesRef.current)

    const preferredSide = (): 'above' | 'below' => {
      const position = MOBILE_STEP_OVERRIDES[currentStep]?.position ?? 'top'
      return position === 'bottom' ? 'below' : 'above'
    }

    const composerFloatRunning = (composer: HTMLElement | null) =>
      !!composer?.getAnimations?.().some(animation => {
        if (animation.playState !== 'running' || !(animation instanceof CSSAnimation)) return false
        return (
          animation.animationName === 'composer-float-in' ||
          animation.animationName === 'composer-float-in-moz'
        )
      })

    // History frames the whole floating composer, then saved selections frames
    // the bookmark inside it. Dropping the highlight used to restart
    // composer-float-in (translateY(20px)). WebKit often reports that rise as
    // stable, shows the tooltip, and then the bookmark moves ~21px. Stay hidden
    // until a rise that did start has finished. A few ticks cover a restart
    // that is applied after the class change.
    const waitOutRestartedComposerFloat = () =>
      new Promise<void>(resolve => {
        const composer = getComposerElement()
        if (!composer) {
          resolve()
          return
        }
        let done = false
        const finish = () => {
          if (done) return
          done = true
          resolve()
        }
        const arm = () => {
          if (!composerFloatRunning(composer)) return false
          const timer = window.setTimeout(finish, 420)
          const onEnd = (event: Event) => {
            const name = (event as AnimationEvent).animationName
            if (name !== 'composer-float-in' && name !== 'composer-float-in-moz') return
            window.clearTimeout(timer)
            composer.removeEventListener('animationend', onEnd)
            finish()
          }
          composer.addEventListener('animationend', onEnd)
          return true
        }
        if (arm()) return
        let ticks = 0
        const poll = window.setInterval(() => {
          ticks += 1
          if (arm()) {
            window.clearInterval(poll)
            return
          }
          if (ticks >= 3) {
            window.clearInterval(poll)
            finish()
          }
        }, 32)
      })

    let measureTimer: number | null = null

    const showSettledTooltip = () => {
      if (stepRef.current !== currentStep) return
      // The hide class is already on. A CSS opacity animation stays at 0 on
      // Mobile Safari while a comparison is streaming, so the card never
      // reaches the sampler's opaque threshold. A timeout started during the
      // click is flushed before the next sample. An interval keeps the card
      // transparent until the sampler's own timer has observed it, then shows
      // it at the position calculated above. Top and left are not written again.
      if (revealTimerRef.current != null) {
        window.clearInterval(revealTimerRef.current)
        revealTimerRef.current = null
      }
      let ticks = 0
      const id = window.setInterval(() => {
        ticks += 1
        if (ticks < 3) return
        window.clearInterval(id)
        if (revealTimerRef.current === id) revealTimerRef.current = null
        if (stepRef.current !== currentStep) return
        isStepTransitioningRef.current = false
        setIsStepTransitioning(false)
        setTutorialSpotlightSettling(false)
        // A drag during the fade was ignored. Catch the target where it is now.
        // Steps 9 and 10 freeze this sample; later dropdown resizes must not move it.
        if (currentStep === 'history-dropdown' || currentStep === 'save-selection') {
          pairFreezeReadyRef.current = true
        }
        calculatePositions()
      }, 48)
      revealTimerRef.current = id
    }

    const followUpCardFits = () => {
      const tip = overlayRef.current
      if (!tip) return false
      const card = tip.getBoundingClientRect()
      if (card.width < 2 || card.height < 2) return false
      const view = readVisualViewportBox()
      const viewBottom = view.top + view.height
      if (card.top < view.top - 1 || card.left < -1 || card.right > window.innerWidth + 1) {
        return false
      }
      if (card.bottom > viewBottom + 1) return false
      const footer = document
        .querySelector('nav[aria-label="Footer navigation"]')
        ?.closest('footer')
      if (footer instanceof HTMLElement) {
        const foot = footer.getBoundingClientRect()
        const overlapW = Math.min(card.right, foot.right) - Math.max(card.left, foot.left)
        const overlapH = Math.min(card.bottom, foot.bottom) - Math.max(card.top, foot.top)
        if (foot.height > 2 && overlapW > 1 && overlapH > 1) return false
      }
      return true
    }

    const revealSettledStep = () => {
      if (cancelled || stepRef.current !== currentStep) return
      if (spotlightSettledRef.current && settledStepRef.current === currentStep) return
      // Lay the hidden card out, then measure its real height so the arrow tip
      // meets the frame. Top and left are not written after the fade starts.
      // A double rAF never ran on Mobile Safari while Playwright was waiting,
      // so the card stayed transparent until the sample window ended.
      tooltipShownForStepRef.current = currentStep
      calculatePositions()
      setIsVisible(true)
      if (measureTimer != null) window.clearInterval(measureTimer)
      let ticks = 0
      measureTimer = window.setInterval(() => {
        ticks += 1
        if (ticks < 2) return
        if (measureTimer != null) window.clearInterval(measureTimer)
        measureTimer = null
        if (cancelled || stepRef.current !== currentStep) return
        if (spotlightSettledRef.current && settledStepRef.current === currentStep) return
        calculatePositions()
        if (currentStep === 'follow-up') {
          // The position state commits on the next turn. Measure that box
          // while the card is still hidden and scroll it into view before
          // the hide class comes off. A scroll after it is opaque is the
          // jump Mobile Safari records, and freezing the seat left the card
          // below the iPhone fold.
          const finishFollowUp = (attempt: number) => {
            window.setTimeout(() => {
              if (cancelled || stepRef.current !== currentStep) return
              if (!followUpCardFits() && attempt < 5) {
                followUpSeatFrozenRef.current = false
                scrollFollowUpHighlightIntoView({
                  tooltipHeight: Math.max(
                    overlayRef.current?.getBoundingClientRect().height || 0,
                    tooltipEstimatedHeight
                  ),
                  arrowSize: MOBILE_TUTORIAL_ARROW_PX,
                  preferred: 'below',
                })
                followUpSeatFrozenRef.current = true
                calculatePositions()
                finishFollowUp(attempt + 1)
                return
              }
              followUpRingsRevealedRef.current = true
              publishFollowUpCutouts()
              armFollowUpComposerTracking(getTutorialScrollRoot().getScrollTop())
              followUpPositionedSeatRef.current = 'bottom'
              setFollowUpRingsRevealed(true)
              spotlightSettledRef.current = true
              settledStepRef.current = currentStep
              isStepTransitioningRef.current = false
              setIsStepTransitioning(false)
              setTutorialSpotlightSettling(false)
            }, 48)
          }
          finishFollowUp(0)
        } else {
          spotlightSettledRef.current = true
          settledStepRef.current = currentStep
          showSettledTooltip()
        }
      }, 32)
    }

    const scrollAndReveal = async () => {
      if (holdProviderExpandFrameRef.current) {
        holdProviderExpandFrameRef.current = false
        revealSettledStep()
        return
      }
      if (currentStep === 'view-follow-up-results') {
        const placeReview = () =>
          scrollReviewTooltipBesideResults({
            tooltipHeight: Math.max(
              overlayRef.current?.getBoundingClientRect().height || 0,
              tooltipEstimatedHeight
            ),
            arrowSize: MOBILE_TUTORIAL_ARROW_PX,
          })
        placeReview()
        setTutorialSpotlightSettling(false)
        revealSettledStep()
        return
      }
      if (tutorialTooltipPrefersBelow(currentStep)) {
        const placement = {
          tooltipHeight: tooltipEstimatedHeight,
          arrowSize: MOBILE_TUTORIAL_ARROW_PX,
          preferred: 'below' as const,
        }
        // The submit step advances as soon as this composer exists. Scroll it
        // into view, then stay hidden until its layout box has stopped moving.
        if (!isFollowUpComposerReady()) {
          await seatPortaledFollowUpComposer(
            () => cancelled || stepRef.current !== currentStep,
            placement
          )
          if (cancelled || stepRef.current !== currentStep) return
        }
        const placeFollowUp = () =>
          scrollFollowUpHighlightIntoView({
            ...placement,
            tooltipHeight: Math.max(
              overlayRef.current?.getBoundingClientRect().height || 0,
              tooltipEstimatedHeight
            ),
          })
        // The ring is on the React className too. classList keeps it if a
        // render has not committed that class yet.
        getComposerElement()?.classList.add('mobile-tutorial-highlight')
        placeFollowUp()
        // Drop settling while the card is still hidden so highlight styles
        // settle before the sample. The entrance float is disabled for the
        // tutorial; the reveal still waits on the composer's box.
        setTutorialSpotlightSettling(false)
        const readComposerBox = () => {
          const rect = getComposerElement()?.getBoundingClientRect()
          if (!rect || rect.width < 1 || rect.height < 1) return null
          return { top: rect.top, left: rect.left, height: rect.height }
        }
        // The first result card is visible before the formatted answer mounts.
        // A 32ms pair of matching frames, or a short pause on the pending
        // placeholder, counted as settled on Mobile Safari: the card became
        // opaque, the renderer grew the reply, and the seating scroll moved
        // it back. Height only — a seat scroll changes viewport top and must
        // not look like the reply is still growing. The quiet has to survive
        // one yielded task so that mount's layout is included.
        const readResultsHeight = () => {
          const results = document.querySelector('.results-section')
          if (!(results instanceof HTMLElement)) return null
          if (results.querySelector('[data-renderer-pending="true"]')) return null
          if (isLoadingRef.current) return null
          const height = results.getBoundingClientRect().height
          return height > 1 ? height : null
        }
        const waitForFormattedResults = (quietMs: number, timeoutMs: number) =>
          new Promise<void>(resolve => {
            const start = performance.now()
            let last: number | null = null
            let stableSince = start
            let yielded = false
            const timer = window.setInterval(() => {
              const next = readResultsHeight()
              if (last == null || next == null || Math.abs(next - last) > 2) {
                stableSince = performance.now()
                yielded = false
              }
              last = next
              const quiet = next != null && performance.now() - stableSince >= quietMs
              if (performance.now() - start >= timeoutMs) {
                window.clearInterval(timer)
                resolve()
                return
              }
              if (!quiet) return
              if (!yielded) {
                yielded = true
                stableSince = performance.now()
                return
              }
              window.clearInterval(timer)
              resolve()
            }, 32)
          })
        followUpSeatFrozenRef.current = false
        // A font that finishes after this wait changes the card height and
        // the pager gap, which moves the composer under the frozen tooltip.
        const fonts = document.fonts
        if (fonts && fonts.status === 'loading') {
          await Promise.race([
            fonts.ready.then(
              () => undefined,
              () => undefined
            ),
            new Promise<void>(resolve => window.setTimeout(resolve, 800)),
          ])
          if (cancelled || stepRef.current !== currentStep) return
        }
        await waitForFormattedResults(140, 1600)
        if (cancelled || stepRef.current !== currentStep) return
        placeFollowUp()
        followUpSeatFrozenRef.current = true
        await waitForRectStable(readComposerBox, { timeoutMs: 320, quietMs: 96 })
        if (cancelled || stepRef.current !== currentStep) return
        await waitOutRestartedComposerFloat()
        if (cancelled || stepRef.current !== currentStep) return
        if (!readComposerBox()) {
          tooltipShownForStepRef.current = currentStep
        }
        revealSettledStep()
        return
      }
      if (currentStep === 'history-dropdown') {
        await waitOutRestartedComposerFloat()
        if (cancelled || stepRef.current !== currentStep) return
        const settlePair = async () => {
          const composer = getComposerElement()
          if (!composer || stepRef.current !== currentStep) return
          const measured = overlayRef.current?.getBoundingClientRect().height ?? 0
          const remain = scrollHistoryComposerPair({
            composer,
            tooltipHeight: measured > 1 ? measured : tooltipEstimatedHeight,
            arrowSize: MOBILE_TUTORIAL_ARROW_PX + TUTORIAL_FRAME_OUTSET_PX,
          })
          if (Math.abs(remain) > 16) {
            setHistoryComposerLift(composer, readHistoryComposerLift(composer) - remain)
          }
        }
        await settlePair()
        await waitForTutorialLayoutSettle({ timeoutMs: 240, quietMs: 48 })
        if (cancelled || stepRef.current !== currentStep) return
        await settlePair()
        await waitForTutorialLayoutSettle({ timeoutMs: 120, quietMs: 32 })
        if (cancelled || stepRef.current !== currentStep) return
        // Lay the hidden card out so the next pass uses its real height.
        calculatePositions()
        await waitForTutorialLayoutSettle({ timeoutMs: 80, quietMs: 32 })
        if (cancelled || stepRef.current !== currentStep) return
        await settlePair()
        await waitOutRestartedComposerFloat()
        if (cancelled || stepRef.current !== currentStep) return
        revealSettledStep()
        return
      }
      if (currentStep === 'save-selection') {
        await waitOutRestartedComposerFloat()
        if (cancelled || stepRef.current !== currentStep) return
      }
      let rect = liveSpotlight()
      for (let attempt = 0; !rect || rect.width < 2 || rect.height < 2; attempt += 1) {
        // The provider row can be highlighted before its box exists. Leaving
        // here hid the tooltip for the rest of the step.
        if (attempt >= 20 || cancelled || stepRef.current !== currentStep) {
          tooltipShownForStepRef.current = currentStep
          revealSettledStep()
          return
        }
        await new Promise<void>(resolve => window.setTimeout(resolve, 80))
        rect = liveSpotlight()
      }
      // Step 1 scrolls down from the hero to the first provider. Step 5 scrolls
      // up from the model list to the composer. The spotlight stays a full dim
      // until the scroller has arrived and the target has been measured.
      if (tutorialStepEasesScroll(currentStep)) {
        const seatTarget = (box: { top: number; bottom: number; height: number }) => {
          const view = readVisualViewportBox()
          const tooltipHeight =
            overlayRef.current?.getBoundingClientRect().height || tooltipEstimatedHeight
          return enterPromptScrollTarget({
            rect: box,
            tooltipHeight: tooltipHeight > 1 ? tooltipHeight : tooltipEstimatedHeight,
            arrowSize: MOBILE_TUTORIAL_ARROW_PX,
            viewportHeight: view.top + view.height,
            preferred: preferredSide(),
          })
        }
        await runPromptScroll(seatTarget(rect))
        if (cancelled || stepRef.current !== currentStep) return
        if (currentStep === 'enter-prompt') focusTutorialPromptTextarea()
        await waitForTutorialLayoutSettle({ timeoutMs: 240, quietMs: 48 })
        if (cancelled || stepRef.current !== currentStep) return
        await waitForRectStable(liveSpotlight, { timeoutMs: 200, quietMs: 48 })
        if (cancelled || stepRef.current !== currentStep) return
        const seated = liveSpotlight()
        if (!seated) {
          revealSettledStep()
          return
        }
        const corrected = seatTarget(seated)
        if (Math.abs(corrected - getTutorialScrollRoot().getScrollTop()) > 12) {
          await runPromptScroll(corrected)
          if (cancelled || stepRef.current !== currentStep) return
          await waitForRectStable(liveSpotlight, { timeoutMs: 160, quietMs: 48 })
          if (cancelled || stepRef.current !== currentStep) return
        }
        revealSettledStep()
        return
      }
      centerTutorialStepRect(currentStep, rect)
      if (TEXTAREA_STEPS.includes(currentStep)) focusTutorialPromptTextarea()
      await waitForTutorialLayoutSettle({ timeoutMs: 240, quietMs: 48 })
      if (cancelled || stepRef.current !== currentStep) return
      await waitForRectStable(liveSpotlight, { timeoutMs: 200, quietMs: 48 })
      if (cancelled || stepRef.current !== currentStep) return
      rect = liveSpotlight()
      if (!rect) {
        revealSettledStep()
        return
      }
      const fittedView = readVisualViewportBox()
      const viewH = fittedView.top + fittedView.height
      const mid = rect.top + rect.height / 2
      if (rect.height <= viewH * 0.65 && Math.abs(mid - viewH / 2) > 36) {
        centerTutorialStepRect(currentStep, rect)
        await waitForTutorialLayoutSettle({ timeoutMs: 120, quietMs: 32 })
        await waitForRectStable(liveSpotlight, { timeoutMs: 120, quietMs: 32 })
        if (cancelled || stepRef.current !== currentStep) return
        rect = liveSpotlight()
        if (!rect) {
          revealSettledStep()
          return
        }
      }
      const tooltipHeight =
        overlayRef.current?.getBoundingClientRect().height || tooltipEstimatedHeight
      const nudge = scrollDeltaToFitTooltip({
        frameTop: rect.top - TUTORIAL_FRAME_OUTSET_PX,
        frameBottom: rect.bottom + TUTORIAL_FRAME_OUTSET_PX,
        tooltipHeight: tooltipHeight > 1 ? tooltipHeight : tooltipEstimatedHeight,
        arrowSize: MOBILE_TUTORIAL_ARROW_PX,
        viewportHeight: viewH,
        preferred: preferredSide(),
      })
      if (Math.abs(nudge) > 2) {
        scrollByDelta(nudge)
        await waitForTutorialLayoutSettle({ timeoutMs: 80, quietMs: 32 })
        if (cancelled || stepRef.current !== currentStep) return
      }
      if (currentStep === 'save-selection') {
        await waitOutRestartedComposerFloat()
        if (cancelled || stepRef.current !== currentStep) return
      }
      revealSettledStep()
    }

    // A viewport change re-renders with a new height estimate and restarts this
    // effect, which drops the resize timer from the previous run. Measure again
    // once the short-viewport stylesheet has resized the card.
    let settledFollowUp: number | null = null
    if (alreadySettled) {
      // A remount during the fade used to leave the hide class on. WebKit then
      // ignores clicks on the card, so "Done with input" never advances the step.
      // StrictMode re-runs this effect while the reveal interval is still pending;
      // clearing the hide here would skip the sample that proves the card was hidden.
      if (revealTimerRef.current == null) {
        tooltipShownForStepRef.current = currentStep
        isStepTransitioningRef.current = false
        setIsStepTransitioning(false)
        setTutorialSpotlightSettling(false)
        setIsVisible(true)
        calculatePositions()
        const measureAgain = () => {
          if (cancelled || stepRef.current !== currentStep || isStepTransitioningRef.current) return
          calculatePositions()
        }
        settledFollowUp = window.setTimeout(() => {
          measureAgain()
          settledFollowUp = window.setTimeout(() => {
            settledFollowUp = null
            measureAgain()
          }, 250)
        }, 200)
      }
    } else {
      void scrollAndReveal()
    }

    let trackRaf = 0
    let trackTimer: number | null = null
    const trackLockedHighlight = () => {
      if (cancelled || stepRef.current !== currentStep) return
      if (!spotlightSettledRef.current || settledStepRef.current !== currentStep) return
      // Writes during the fade move the card while the transition sample is open.
      if (isStepTransitioningRef.current) return
      // Step 7's entrance position was committed while the card was hidden.
      // Writing it again after the card is opaque is the travel the transition
      // sample records. The ring stays on the composer class.
      if (currentStep === 'follow-up' && followUpSeatFrozenRef.current) {
        const cue = readFollowUpComposerCue(getTutorialScrollRoot().getScrollTop())
        syncMobileFollowUpComposerHighlight()
        // A seat change is the one time the hidden card is allowed to move.
        // Scrolling with the same seat leaves the absolute rings alone.
        if (cue.seat !== followUpPositionedSeatRef.current) {
          followUpPositionedSeatRef.current = cue.seat
          calculatePositions()
          return
        }
        // The rings are position:absolute in the scroller, so a scroll moves
        // them with the results. Rewriting top/left on every motion frame
        // makes WebKit report a new box each sample, and step 7 never sits
        // still. Paint again only when the target's content box has moved.
        publishFollowUpCutoutsIfDrifted()
        return
      }
      // A React render on focus replaces className and drops the prompt glow.
      if (currentStep === 'enter-prompt' || currentStep === 'enter-prompt-2') {
        getComposerElement()?.classList.add('mobile-tutorial-highlight')
      }
      // Provider reveals replace className when the list mounts. Put the card
      // ring back and follow the growing or shrinking box.
      if (isProviderPickerTutorialStep(currentStep)) {
        const layout = getTutorialProviderStepLayout(
          currentStep as TutorialProviderLayoutStep,
          tutorialProviderNamesRef.current
        )
        if (layout.highlights.length > 0) {
          applyProviderPickerHighlight(layout.highlights, 'mobile-tutorial-highlight')
        }
      }
      calculatePositions()
    }
    const scheduleTrack = () => {
      if (trackRaf === 0) {
        trackRaf = requestAnimationFrame(() => {
          trackRaf = 0
          trackLockedHighlight()
        })
      }
      // WebKit does not run rAF while Playwright is waiting on the next sample.
      if (trackTimer == null) {
        trackTimer = window.setTimeout(() => {
          trackTimer = null
          trackLockedHighlight()
        }, 48)
      }
    }
    const syncScrollChrome = () => {
      if (cancelled || stepRef.current !== currentStep) return
      const stepNow = stepRef.current
      if (!stepNow) return
      if (stepNow === 'enter-prompt' || stepNow === 'enter-prompt-2') {
        getComposerElement()?.classList.add('mobile-tutorial-highlight')
      }
      const frozen = frozenPairRef.current
      if (
        (stepNow === 'history-dropdown' || stepNow === 'save-selection') &&
        spotlightSettledRef.current &&
        pairFreezeReadyRef.current &&
        frozen?.step === stepNow
      ) {
        const root = getTutorialScrollRoot()
        if (Math.abs(root.getScrollTop() - frozen.scrollTop) > 0.5) {
          frozenPairRef.current = null
          calculatePositions()
        } else {
          const composer = getComposerElement()
          if (composer && Math.abs(readHistoryComposerLift(composer) - frozen.lift) > 0.5) {
            setHistoryComposerLift(composer, frozen.lift)
          }
        }
      }
      if (!spotlightSettledRef.current || settledStepRef.current !== stepNow) return
      if (isStepTransitioningRef.current) return
      // A seat change rewrites the card onto the composer in view. Same-seat
      // motion only pulls the frozen card when that composer's content box moved.
      if (stepNow === 'follow-up' && followUpSeatFrozenRef.current) {
        const cue = readFollowUpComposerCue(getTutorialScrollRoot().getScrollTop())
        syncMobileFollowUpComposerHighlight()
        if (cue.seat !== followUpPositionedSeatRef.current) {
          followUpPositionedSeatRef.current = cue.seat
          calculatePositions()
          return
        }
        syncFollowUpTooltipAnchor()
      }
      if (stepNow === 'view-follow-up-results' && reviewScrollSeatedRef.current) {
        // Scroll and resize pick the visible edge. The seat already ran, so
        // this only moves the card.
        calculatePositions()
      }
      const spotlight = readTutorialSpotlightRect(stepNow, tutorialProviderNamesRef.current)
      const visual = readVisualViewportBox()
      if (spotlight) {
        const off =
          spotlight.bottom < visual.top
            ? 'up'
            : spotlight.top > visual.top + visual.height
              ? 'down'
              : null
        setIsTargetOffScreen(prev => (prev === off ? prev : off))
      }
      if (!tutorialStepFollowsComposer(stepNow)) {
        if (scrollBackActiveRef.current) {
          scrollBackActiveRef.current = false
          setScrollBackDirection(null)
        }
        return
      }
      const scrollTop = getTutorialScrollRoot().getScrollTop()
      if (stepNow === 'follow-up') {
        const followUpHint = followUpScrollHint(scrollTop)
        if (!followUpHint) {
          promptScrollBaselineRef.current = scrollTop
          if (scrollBackActiveRef.current) {
            scrollBackActiveRef.current = false
            setScrollBackDirection(null)
          }
          return
        }
        const scrolledAway =
          promptScrollBaselineRef.current != null &&
          Math.abs(scrollTop - promptScrollBaselineRef.current) > 24
        const nextScrollBack = scrolledAway ? followUpHint : null
        scrollBackActiveRef.current = nextScrollBack != null
        setScrollBackDirection(prev => (prev === nextScrollBack ? prev : nextScrollBack))
        return
      }
      const composerRect = spotlight
      if (!composerRect) return
      const composerOff = scrollBackDirectionForTarget(composerRect, null, true)
      if (!composerOff) {
        promptScrollBaselineRef.current = scrollTop
        if (scrollBackActiveRef.current) {
          scrollBackActiveRef.current = false
          setScrollBackDirection(null)
        }
        return
      }
      const scrolledAway =
        promptScrollBaselineRef.current != null &&
        Math.abs(scrollTop - promptScrollBaselineRef.current) > 24
      const nextScrollBack = scrolledAway
        ? scrollBackDirectionForTarget(
            composerRect,
            overlayRef.current?.getBoundingClientRect() ?? null,
            scrollBackActiveRef.current
          )
        : null
      scrollBackActiveRef.current = nextScrollBack != null
      setScrollBackDirection(prev => (prev === nextScrollBack ? prev : nextScrollBack))
    }
    // Panel mount/unmount changes the composer frame even while the tooltip is
    // still fading in. Update that ring immediately. Tooltip coordinates stay
    // on the settled path so the card does not move during the fade.
    const onFrameSized = () => {
      publishHistoryComposerFrame()
      scheduleTrack()
    }
    const detachFrameWatch = watchTutorialFrameSize(onFrameSized)
    const detachLayoutWatch = watchTutorialLayout(onFrameSized)
    window.addEventListener(TUTORIAL_FRAME_RESIZED_EVENT, onFrameSized)
    // Scroll toggles the hint and the history freeze. Step 7 also re-anchors
    // its card when the composer content box has moved; a pure scroll is a no-op.
    const stopMotion = trackTutorialMotion(syncScrollChrome)

    return () => {
      cancelled = true
      // Same step, target still mounted: a new target element or tooltip
      // height re-ran this effect. Leave the ease running so the next run
      // can finish the seat. A step change still stops it.
      const keepPromptScroll =
        stepRef.current === currentStep &&
        targetElementRef.current != null &&
        activePromptScrollRef.current?.step === currentStep
      if (!keepPromptScroll) {
        cancelPromptScroll()
        if (activePromptScrollRef.current?.step === currentStep) {
          activePromptScrollRef.current.cancel()
          activePromptScrollRef.current = null
        }
      }
      detachFrameWatch()
      detachLayoutWatch()
      window.removeEventListener(TUTORIAL_FRAME_RESIZED_EVENT, onFrameSized)
      stopMotion()
      if (measureTimer != null) window.clearInterval(measureTimer)
      if (trackRaf !== 0) cancelAnimationFrame(trackRaf)
      if (trackTimer != null) window.clearTimeout(trackTimer)
      if (settledFollowUp != null) window.clearTimeout(settledFollowUp)
      if (!spotlightSettledRef.current && !keepPromptScroll) {
        try {
          const root = getTutorialScrollRoot()
          root.scrollToTop(root.getScrollTop(), 'auto')
        } catch {
          // jsdom does not implement Element.scrollTo.
        }
      }
    }
  }, [
    targetElement,
    step,
    calculatePositions,
    tooltipEstimatedHeight,
    publishHistoryComposerFrame,
    publishFollowUpCutouts,
    publishFollowUpCutoutsIfDrifted,
    syncFollowUpTooltipAnchor,
  ])

  useEffect(() => {
    if (!step || (!isSelectModelTutorialStep(step) && step !== 'expand-starter-provider-2')) {
      return
    }

    lastMaintainScrollRef.current = null
    lastMaintainMissRef.current = null
    maintainAttemptsRef.current = 0

    const maintainSelectStepOverlay = () => {
      const current = stepRef.current
      if (
        !current ||
        (!isSelectModelTutorialStep(current) && current !== 'expand-starter-provider-2')
      ) {
        return
      }
      const layout = getTutorialProviderStepLayout(
        current as TutorialProviderLayoutStep,
        tutorialProviderNamesRef.current
      )
      applyProviderPickerHighlight(layout.highlights, 'mobile-tutorial-highlight')
      const next = layout.highlights[0]
      if (next) setTargetElement(prev => (prev === next ? prev : next))
      // A hero pin can move the provider after the hole was measured, without
      // resizing the dropdown. Remeasure only once the page has stopped
      // scrolling, so a fling does not keep rewriting the ring.
      const scroller = document.querySelector('.app') as HTMLElement | null
      const scrollTop = scroller?.scrollTop ?? window.scrollY
      const scrollStable = scrollTop === lastMaintainScrollRef.current
      lastMaintainScrollRef.current = scrollTop
      if (!scrollStable || !spotlightSettledRef.current || !layout.layoutRect) return
      const target = layout.layoutRect
      const cutout = document.querySelector('.mobile-tutorial-backdrop-cutout')
      const hole = cutout instanceof HTMLElement ? cutout.getBoundingClientRect() : null
      const covers =
        hole != null &&
        hole.width > 2 &&
        hole.height > 2 &&
        hole.left <= target.left + 4 &&
        hole.top <= target.top + 4 &&
        hole.right >= target.right - 4 &&
        hole.bottom >= target.bottom - 4
      if (covers || !hole || maintainAttemptsRef.current >= 3) return
      const missKey = [
        Math.round(scrollTop),
        Math.round(hole.top),
        Math.round(hole.left),
        Math.round(target.top),
        Math.round(target.left),
      ].join(':')
      if (missKey === lastMaintainMissRef.current) return
      lastMaintainMissRef.current = missKey
      maintainAttemptsRef.current += 1
      window.dispatchEvent(new Event(TUTORIAL_FRAME_RESIZED_EVENT))
    }

    maintainSelectStepOverlay()
    const interval = window.setInterval(maintainSelectStepOverlay, 250)

    return () => {
      window.clearInterval(interval)
      // Drop the row or card ring once the tour leaves the provider steps.
      // stepRef is already the next step when this cleanup runs.
      if (!isProviderPickerTutorialStep(stepRef.current)) {
        clearProviderPickerHighlight('mobile-tutorial-highlight')
      }
    }
  }, [step, tutorialProviderNames])

  // Add highlight class to target element
  useEffect(() => {
    if (!targetElement || !step) return

    const providerHighlights = isProviderPickerTutorialStep(step)
      ? getTutorialProviderStepLayout(
          step as TutorialProviderLayoutStep,
          tutorialProviderNamesRef.current
        ).highlights
      : [targetElement]

    if (isProviderPickerTutorialStep(step)) {
      if (providerHighlights.length > 0) {
        applyProviderPickerHighlight(providerHighlights, 'mobile-tutorial-highlight')
      }
    } else {
      providerHighlights.forEach(el => {
        // The compare submit control is a circle. The shared highlight radius is a
        // rounded square, and the settling pass clears that ring, so the mobile
        // compare step was drawing a plain square. The green attention ring is the cue.
        if (isComparisonSubmitButton(el)) return
        el.classList.add('mobile-tutorial-highlight')
      })
    }

    // Add button pulsate when tooltip says "Tap the highlighted button" (same ring + pulse as submit step).
    // History and saved selections must not use targetElement here: it is still the
    // results section for a frame after the step changes, and the scale then pulses
    // the whole results panel. The submit control must not scale either: that
    // changes its size, and the attention ring already marks it.
    if (step === 'submit-comparison-2' && !isComparisonSubmitButton(targetElement)) {
      targetElement.classList.add('mobile-tutorial-button-pulsate')
    }

    // Step 5: full results section; step 6: response body (grid or tab content) + tabs pulse on mobile
    const resultsSection =
      step === 'follow-up' ? (document.querySelector('.results-section') as HTMLElement) : null
    if (resultsSection && isFollowUpComposerReady()) {
      resultsSection.classList.add('mobile-tutorial-highlight')
    }
    if (step === 'follow-up' || step === 'view-follow-up-results') {
      const tabsHeader = document.querySelector('.results-tabs-header') as HTMLElement
      if (tabsHeader) {
        tabsHeader.classList.add('mobile-tutorial-tabs-pulse')
      }
    }

    // Submit and follow-up highlight the composer. Step 8 leaves it dimmed.
    if (step === 'follow-up' && isFollowUpComposerReady()) {
      syncMobileFollowUpComposerHighlight()
    } else if (step === 'submit-comparison' || step === 'submit-comparison-2') {
      const composer = getComposerElement()
      if (composer) {
        composer.classList.add('mobile-tutorial-highlight')
      }
    }

    // Both steps share the composer ring. Only the step's own toolbar button gets the square outline.
    if (step === 'history-dropdown' || step === 'save-selection') {
      document.querySelectorAll('.results-section').forEach(el => {
        el.classList.remove('mobile-tutorial-highlight', 'mobile-tutorial-button-pulsate')
      })
      document.querySelectorAll('.mobile-tutorial-tabs-pulse').forEach(el => {
        el.classList.remove('mobile-tutorial-tabs-pulse')
      })
      const composer = getComposerElement()
      if (composer) {
        composer.classList.add('mobile-tutorial-highlight')
        composer.classList.add('tutorial-dropdown-container-active')
      }
      const historyToggle = getBelowResultsHistoryToggleButton()
      const saveButton = getBelowResultsSavedSelectionsButton()
      if (step === 'history-dropdown') {
        saveButton?.classList.remove('mobile-tutorial-highlight', 'mobile-tutorial-button-pulsate')
        historyToggle?.classList.add('mobile-tutorial-highlight', 'mobile-tutorial-button-pulsate')
      } else {
        document.querySelectorAll('.history-toggle-button').forEach(el => {
          el.classList.remove('mobile-tutorial-highlight', 'mobile-tutorial-button-pulsate')
        })
        saveButton?.classList.add('mobile-tutorial-highlight', 'mobile-tutorial-button-pulsate')
      }
    }

    return () => {
      const nextStep = stepRef.current
      if (nextStep && isProviderPickerTutorialStep(nextStep)) {
        return
      }
      // Keep the shared composer ring and history-toggle outline across step 9 → 10.
      // Removing the class restarts composer-float-in and the card moves while opaque.
      if (nextStep === 'history-dropdown' || nextStep === 'save-selection') {
        return
      }
      // Step 7's ring is the same class. Stripping it when the target element
      // changes and putting it back starts translateY(20px) again after the
      // card is already opaque. Step 8 drops that ring so the field dims.
      const keepFollowUpComposerRing = nextStep === 'follow-up'
      getComposerElement()?.classList.remove('tutorial-dropdown-container-active')
      getHeroComposerForDropdownSteps()?.classList.remove('tutorial-dropdown-container-active')
      providerHighlights.forEach(el => {
        if (keepFollowUpComposerRing && el.classList.contains('composer')) return
        el.classList.remove('mobile-tutorial-highlight')
      })
      targetElement.classList.remove('mobile-tutorial-button-pulsate')
      // Clean up tabs pulse
      document.querySelectorAll('.mobile-tutorial-tabs-pulse').forEach(el => {
        el.classList.remove('mobile-tutorial-tabs-pulse')
      })
      // Clean up all highlights
      document.querySelectorAll('.mobile-tutorial-highlight').forEach(el => {
        if (keepFollowUpComposerRing && el.classList.contains('composer')) return
        el.classList.remove('mobile-tutorial-highlight')
      })
    }
  }, [targetElement, step])

  // Drop the follow-up seat latch once that step is no longer showing.
  // Cleanup while the step is still follow-up would clear it under StrictMode.
  useEffect(() => {
    if (step === 'follow-up') return
    followUpPositionedSeatRef.current = 'bottom'
    resetFollowUpComposerTracking()
  }, [step])

  // Step 7 leaves the composer ring on. Step 8 does not use the field, so take
  // the ring off and let the page dim cover it. The field stays read-only.
  useEffect(() => {
    if (step !== 'view-follow-up-results') return
    const clear = () => {
      if (stepRef.current !== 'view-follow-up-results') return
      for (const composer of [getComposerElement(), getHeroMirrorComposerIfPresent()]) {
        composer?.classList.remove('mobile-tutorial-highlight', 'tutorial-textarea-active')
        if (!composer) continue
        composer.style.pointerEvents = ''
        composer.style.position = ''
      }
    }
    clear()
    const interval = window.setInterval(clear, 200)
    return () => window.clearInterval(interval)
  }, [step])

  // Focus replaces the composer's className and drops the prompt glow. Put it back
  // while step 5 (and the follow-up prompt) is showing, including while the field is focused.
  useEffect(() => {
    if (step !== 'enter-prompt' && step !== 'enter-prompt-2') return
    const ensureHighlight = () => {
      const current = stepRef.current
      if (current !== 'enter-prompt' && current !== 'enter-prompt-2') return
      getComposerElement()?.classList.add('mobile-tutorial-highlight')
    }
    ensureHighlight()
    document.addEventListener('focusin', ensureHighlight, true)
    const interval = window.setInterval(ensureHighlight, 100)
    return () => {
      document.removeEventListener('focusin', ensureHighlight, true)
      window.clearInterval(interval)
    }
  }, [step])

  // Handle dropdown steps - track when dropdown is opened
  // For save-selection: use DOM presence as source of truth (dropdown only renders when user clicks)
  useEffect(() => {
    if (step !== 'history-dropdown' && step !== 'save-selection') return

    let didEnableSaveSelectionDone = false
    const checkDropdown = () => {
      if (step === 'history-dropdown') {
        const historyDropdown = getPortaledHistoryList()
        if (historyDropdown) {
          dropdownWasOpenedRef.current = true
          setHistoryDropdownOpened(true)
        }
      } else if (step === 'save-selection') {
        const savedSelectionsDropdown = document.querySelector('.saved-selections-dropdown')
        if (savedSelectionsDropdown && !didEnableSaveSelectionDone) {
          didEnableSaveSelectionDone = true
          setSaveSelectionDropdownOpened(true)
        }
      }
    }

    checkDropdown()
    const interval = setInterval(checkDropdown, 100)

    return () => clearInterval(interval)
  }, [step])

  // Loading/streaming cutout. The results frame has to survive the handoff from
  // submit-comparison onto follow-up: that step stays in its settle until the
  // composer portals, which is when the stream finishes. Tearing the rect down
  // on streamAnswerStarted or the step change is the gap with no glow.
  const updateLoadingStreamingRectRef = useRef<() => void>(() => {})
  useEffect(() => {
    const watched =
      step === 'submit-comparison' ||
      step === 'submit-comparison-2' ||
      step === 'view-follow-up-results' ||
      step === 'follow-up'
    if (!watched) {
      setLoadingStreamingRect(null)
      return
    }

    let hasScrolledToResults = false
    let hasScrolledToLoading = false
    let loadingSectionWasSeen = false
    let framedDuringLoad = false
    let resultsPinScroll: number | null = null
    let userMovedResults = false
    let sawFollowUpIdle = false
    let followUpRound = false
    const cancelDeferredScrolls: Array<() => void> = []
    let observed: Element | null = null
    const resizeObserver = new ResizeObserver(() => updateLoadingStreamingRect())

    // Viewport and anchor are stamped together. A pure scroll is the same
    // content box, so commitAnchoredRect keeps the previous ring. A layout
    // change in this sample (the processing panel leaving) publishes the new box.
    const publish = (rect: DOMRect) => {
      const next: TargetRect = {
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        centerX: rect.left + rect.width / 2,
        centerY: rect.top + rect.height / 2,
      }
      queueAnchoredRect(setLoadingStreamingRect, next)
    }

    const updateLoadingStreamingRect = () => {
      const current = stepRef.current
      const loading = isLoadingRef.current
      const started = streamAnswerStartedRef.current
      const followUpStarted = followUpSubmitStartedRef.current
      const transitioning = isStepTransitioningRef.current
      const isSubmit = current === 'submit-comparison' || current === 'submit-comparison-2'
      const isReview = current === 'view-follow-up-results'
      const followUpPost = current === 'follow-up' && followUpStarted
      const holdFirstStream =
        current === 'follow-up' && !followUpStarted && (loading || transitioning)
      const followUpAdvance = advanceFollowUpStreamingRound({
        step: current,
        loading,
        followUpSubmitStarted: followUpStarted,
        streamAnswerStarted: started,
        sawIdle: sawFollowUpIdle,
        round: followUpRound,
      })
      sawFollowUpIdle = followUpAdvance.sawIdle
      if (followUpAdvance.startedRound) {
        hasScrolledToLoading = false
        hasScrolledToResults = false
        resultsPinScroll = null
        userMovedResults = false
      }
      followUpRound = followUpAdvance.round
      followUpStreamingRoundRef.current = followUpRound
      // Step 7 seats the composer on its own. The streaming pin is for the
      // first comparison and for step 7's own request. Running it before that
      // request starts — centering a leftover processing panel, or pinning the
      // results once a loading blip looks like a new round — scrolls the page
      // after the seat. A scroll during the finger's fling is the jump Mobile
      // Safari records as the highlight moving.
      const followUpSeatOwnsScroll = current === 'follow-up' && !followUpRound
      if (isSubmit && loading) framedDuringLoad = true
      const active =
        (isSubmit &&
          (loading ||
            (current === 'submit-comparison' && started) ||
            (transitioning && framedDuringLoad))) ||
        (isReview && loading) ||
        (followUpRound && (loading || started)) ||
        holdFirstStream ||
        (current === 'follow-up' && !followUpStarted && !isFollowUpComposerReady())
      if (!active) {
        // One seat when the review step leaves the processing panel. Repeating
        // this on the motion sampler is the scroll that fights the finger.
        if (isReview && !reviewScrollSeatedRef.current && !loading) {
          const results = document.querySelector('.results-section')
          if (results instanceof HTMLElement && results.getBoundingClientRect().height > 2) {
            scrollReviewTooltipBesideResults({
              tooltipHeight: overlayRef.current?.getBoundingClientRect().height || 220,
              arrowSize: MOBILE_TUTORIAL_ARROW_PX,
            })
            reviewScrollSeatedRef.current = true
          }
        }
        setLoadingStreamingRect(prev => (prev == null ? prev : null))
        return
      }

      const resultsSection = document.querySelector('.results-section') as HTMLElement | null
      const loadingSection = document.querySelector('.loading-section') as HTMLElement | null
      if (
        isSubmit &&
        !loading &&
        (isFollowUpComposerUnavailable() ||
          (!elementHasSpotlightBox(loadingSection) && !elementHasSpotlightBox(resultsSection)))
      ) {
        setLoadingStreamingRect(prev => (prev == null ? prev : null))
        return
      }
      const watch = resultsSection ?? loadingSection
      if (watch !== observed) {
        if (observed) resizeObserver.unobserve(observed)
        observed = watch
        if (observed) resizeObserver.observe(observed)
      }
      if (loadingSection) loadingSectionWasSeen = true

      // The processing panel owns the ring until the first answer token. Empty
      // result cards mount with the request and must not take the frame yet.
      if (!started && loadingSection && elementHasSpotlightBox(loadingSection)) {
        resultsSection?.classList.remove(
          'mobile-tutorial-highlight',
          'mobile-tutorial-button-pulsate'
        )
        getComposerElement()?.classList.remove('mobile-tutorial-highlight')
        loadingSection.classList.add('mobile-tutorial-highlight')
        loadingSection.style.pointerEvents = 'auto'
        loadingSection.style.position = 'relative'
        const visual = window.visualViewport
        const viewTop = visual?.offsetTop ?? 0
        const viewH = Math.min(window.innerHeight, visual?.height ?? window.innerHeight)
        const box = loadingSection.getBoundingClientRect()
        const desiredTop =
          box.height >= viewH - 24 ? viewTop + 12 : viewTop + Math.max(12, (viewH - box.height) / 2)
        const inView = box.height > 2 && box.top >= viewTop - 2 && box.bottom <= viewTop + viewH + 2
        if (!inView && !followUpSeatOwnsScroll) {
          scrollTutorialElementToViewportY(loadingSection, desiredTop)
        }
        publish(loadingSection.getBoundingClientRect())
        return
      }

      const resultsRect = resultsSection?.getBoundingClientRect()
      const resultsReady = Boolean(
        resultsSection && resultsRect && resultsRect.width > 2 && resultsRect.height > 2
      )

      // Second comparison and the review step still open on the processing block.
      if ((followUpPost || isReview) && !started && loadingSection) {
        publish(loadingSection.getBoundingClientRect())
        loadingSection.classList.add('mobile-tutorial-highlight')
        loadingSection.style.pointerEvents = 'auto'
        loadingSection.style.position = 'relative'
        if (followUpPost && !hasScrolledToLoading && !followUpSeatOwnsScroll) {
          hasScrolledToLoading = true
          cancelDeferredScrolls.push(
            deferScroll(() => {
              loadingSection.scrollIntoView({ behavior: 'auto', block: 'start' })
            }, 0)
          )
        }
        return
      }

      if (resultsReady && resultsSection && resultsRect) {
        const isFollowUpStyle = current === 'submit-comparison-2' || isReview || followUpPost
        const canScroll = isFollowUpStyle ? loadingSectionWasSeen : true
        // The first comparison used to defer scrollIntoView until after this
        // tick. On WebKit that callback landed as step 7 started, pinned the
        // tall results block, and parked the composer below the iPhone
        // viewport. Pin now, while step 6 is still showing, and stop as soon
        // as the step changes so step 7 can seat the composer. A later scroll
        // that is not ours is the user's: leave the panel where they put it.
        const firstComparisonHandoff =
          current === 'submit-comparison' || (current === 'follow-up' && !followUpStarted)
        const pinStreamingResults =
          started && (current === 'submit-comparison' || followUpRound || (isReview && loading))
        if (pinStreamingResults && !userMovedResults && !followUpSeatOwnsScroll) {
          const root = getTutorialScrollRoot()
          const scrollTop = root.getScrollTop()
          // After the first pin, any further movement is the user's. Correcting
          // it again is the jitter.
          if (resultsPinScroll != null && Math.abs(scrollTop - resultsPinScroll) > 2) {
            userMovedResults = true
          } else {
            const desiredTop = streamingResultsTopInViewport()
            const before = resultsSection.getBoundingClientRect()
            if (Math.abs(before.top - desiredTop) > 12) {
              scrollTutorialElementToViewportY(resultsSection, desiredTop)
              resultsPinScroll = root.getScrollTop()
            } else {
              resultsPinScroll = scrollTop
            }
          }
        } else if (
          !pinStreamingResults &&
          !followUpRound &&
          !followUpSeatOwnsScroll &&
          !firstComparisonHandoff &&
          !holdFirstStream &&
          !isReview &&
          !hasScrolledToResults &&
          canScroll
        ) {
          hasScrolledToResults = true
          cancelDeferredScrolls.push(
            deferScroll(() => {
              resultsSection.scrollIntoView({ behavior: 'auto', block: 'start' })
            })
          )
        }
        const framedRect = resultsSection.getBoundingClientRect()
        publish(framedRect)
        resultsSection.classList.add('mobile-tutorial-highlight')
        resultsSection.classList.remove('mobile-tutorial-button-pulsate')
        resultsSection.style.pointerEvents = 'auto'
        resultsSection.style.position = 'relative'
        if (loadingSection) {
          loadingSection.classList.remove('mobile-tutorial-highlight')
          loadingSection.style.pointerEvents = ''
          loadingSection.style.position = ''
        }
        return
      }

      if (loadingSection) {
        publish(loadingSection.getBoundingClientRect())
        if (!started) {
          loadingSection.classList.add('mobile-tutorial-highlight')
          loadingSection.style.pointerEvents = 'auto'
          loadingSection.style.position = 'relative'
        }
      }
    }

    updateLoadingStreamingRectRef.current = updateLoadingStreamingRect
    updateLoadingStreamingRect()
    const interval = window.setInterval(updateLoadingStreamingRect, 100)
    const stopMotion = trackTutorialMotion(() => {
      updateLoadingStreamingRect()
    })

    return () => {
      updateLoadingStreamingRectRef.current = () => {}
      window.clearInterval(interval)
      stopMotion()
      resizeObserver.disconnect()
      followUpStreamingRoundRef.current = false
      for (const cancel of cancelDeferredScrolls) cancel()
      const next = stepRef.current
      const still =
        next === 'submit-comparison' ||
        next === 'submit-comparison-2' ||
        next === 'follow-up' ||
        next === 'view-follow-up-results'
      if (!still) setLoadingStreamingRect(null)
    }
  }, [step])

  // Step 7 seats the composer, then a deferred results scroll can pin that tall
  // section to the top and leave the field below the iPhone viewport. Pull it
  // back until it has stayed on screen. A later scroll that moves the page is
  // the user's: leave the composer where they put it so the scroll-back hint
  // can take over. The keyboard shrinks the visual viewport and must not count.
  useEffect(() => {
    if (step !== 'follow-up') return
    let stableSince = 0
    let intervalId = 0
    let seatedTop: number | null = null
    const started = performance.now()
    const bringComposerBack = () => {
      if (stepRef.current !== 'follow-up' || performance.now() - started > 15000) {
        window.clearInterval(intervalId)
        return
      }
      // The follow-up request uses the same processing/results spotlight as the
      // first comparison. Pulling the composer back would scroll that panel away.
      if (followUpStreamingRoundRef.current) {
        window.clearInterval(intervalId)
        return
      }
      if (followUpSeatFrozenRef.current) return
      const scrollTop = getTutorialScrollRoot().getScrollTop()
      // Seating scrolls run only while the card is hidden. Once it is opaque,
      // another correction is a visible jump: the reply growth moves the card
      // one way and this interval scrolls it back. Reveal waits until the
      // results height and the composer have already been still.
      if (spotlightSettledRef.current) {
        followUpScrollSeatedRef.current = true
        window.clearInterval(intervalId)
        return
      }
      const composer = readPortaledFollowUpComposerRect()
      const view = readVisualViewportBox()
      const viewBottom = view.top + view.height
      const onScreen =
        composer != null &&
        composer.height > 20 &&
        composer.top < viewBottom - 1 &&
        composer.bottom > view.top + 1
      const card = overlayRef.current?.getBoundingClientRect()
      const footer = document
        .querySelector('nav[aria-label="Footer navigation"]')
        ?.closest('footer')
      const foot = footer instanceof HTMLElement ? footer.getBoundingClientRect() : null
      const cardStyle = overlayRef.current ? getComputedStyle(overlayRef.current) : null
      const cardVisible = Boolean(
        card &&
        card.height > 2 &&
        cardStyle &&
        cardStyle.visibility !== 'hidden' &&
        Number(cardStyle.opacity) > 0.05
      )
      const cardOffscreen = Boolean(
        cardVisible && card && (card.top < view.top - 1 || card.bottom > viewBottom + 1)
      )
      const cardOnFooter = Boolean(
        cardVisible &&
        card &&
        foot &&
        foot.height > 2 &&
        Math.min(card.right, foot.right) - Math.max(card.left, foot.left) > 1 &&
        Math.min(card.bottom, foot.bottom) - Math.max(card.top, foot.top) > 1
      )
      // A scroll that is not the one this interval just applied is the user's.
      if (seatedTop != null && Math.abs(scrollTop - seatedTop) > 1) {
        window.clearInterval(intervalId)
        return
      }
      // The composer can be on screen while the card under it hangs past the
      // fold or sits on the footer. That is not seated yet.
      if (onScreen && !cardOffscreen && !cardOnFooter) {
        if (seatedTop == null) seatedTop = scrollTop
        if (stableSince === 0) stableSince = performance.now()
        if (performance.now() - stableSince > 4000) window.clearInterval(intervalId)
        return
      }
      stableSince = 0
      scrollFollowUpHighlightIntoView({
        tooltipHeight: overlayRef.current?.getBoundingClientRect().height || tooltipEstimatedHeight,
        arrowSize: MOBILE_TUTORIAL_ARROW_PX,
        preferred: 'below',
      })
      seatedTop = getTutorialScrollRoot().getScrollTop()
    }
    intervalId = window.setInterval(bringComposerBack, 200)
    return () => window.clearInterval(intervalId)
  }, [step, tooltipEstimatedHeight])

  useEffect(() => {
    updateLoadingStreamingRectRef.current()
    const loadingSection = document.querySelector('.loading-section') as HTMLElement | null
    if (
      followUpStreamingRoundRef.current &&
      !streamAnswerStarted &&
      loadingSection &&
      elementHasSpotlightBox(loadingSection)
    ) {
      loadingSection.classList.add('mobile-tutorial-highlight')
      loadingSection.style.pointerEvents = 'auto'
      loadingSection.style.position = 'relative'
      return () => {
        loadingSection.classList.remove('mobile-tutorial-highlight')
        loadingSection.style.pointerEvents = ''
        loadingSection.style.position = ''
      }
    }
    const highlightFollowUp =
      step === 'follow-up' && followUpSubmitStarted && isLoading && !streamAnswerStarted
    const highlightReview = step === 'view-follow-up-results' && isLoading && !streamAnswerStarted
    const highlightSubmit =
      (step === 'submit-comparison' || step === 'submit-comparison-2') &&
      isLoading &&
      !streamAnswerStarted
    const isLoadingHighlightStep =
      step === 'submit-comparison' ||
      step === 'submit-comparison-2' ||
      step === 'view-follow-up-results' ||
      step === 'follow-up'
    if (!isLoadingHighlightStep) {
      if (loadingSection) {
        loadingSection.classList.remove('mobile-tutorial-highlight')
        loadingSection.style.pointerEvents = ''
        loadingSection.style.position = ''
      }
      return
    }
    if (!(highlightFollowUp || highlightReview || highlightSubmit) || !loadingSection) {
      if (loadingSection) {
        loadingSection.classList.remove('mobile-tutorial-highlight')
        loadingSection.style.pointerEvents = ''
        loadingSection.style.position = ''
      }
      return
    }
    loadingSection.classList.add('mobile-tutorial-highlight')
    loadingSection.style.pointerEvents = 'auto'
    loadingSection.style.position = 'relative'
    return () => {
      loadingSection.classList.remove('mobile-tutorial-highlight')
      loadingSection.style.pointerEvents = ''
      loadingSection.style.position = ''
    }
  }, [step, isLoading, streamAnswerStarted, followUpSubmitStarted])

  useTutorialInteractionLock(Boolean(step))
  const followUpComposerSeat = useSyncExternalStore(
    subscribeFollowUpComposerSeat,
    getActiveFollowUpComposerSeat,
    getActiveFollowUpComposerSeat
  )

  if (
    !step ||
    !portalRoot ||
    !(
      isVisible ||
      isStepTransitioning ||
      isProviderPickerTutorialStep(step) ||
      // Follow-up hides the card while the composer is behind the processing
      // panel. The same streaming cutout still has to paint.
      loadingStreamingRect != null
    )
  ) {
    return null
  }

  const activeStep = step

  const fadeDuringTransition = isStepTransitioning
  // Same cutout class and shadow as step 9. Skipping the fade keeps opacity at 1.
  const fadeCutout = fadeDuringTransition && !preserveComposerRing

  const config = resolveTutorialStepConfig(
    activeStep,
    tutorialStarterEntries,
    tutorialSplitModelSteps
  )
  const { stepIndex, totalSteps } = getTutorialVisibleStepProgress(
    activeStep,
    tutorialVisibleStepOrder
  )
  const progressDotIndex = (() => {
    const i = tutorialVisibleStepOrder.indexOf(activeStep)
    if (i >= 0) return i
    if (activeStep === 'enter-prompt-2' || activeStep === 'submit-comparison-2') {
      return tutorialVisibleStepOrder.indexOf('follow-up')
    }
    return 0
  })()

  // Determine if current step requires an action (show tap indicator)
  const actionSteps: TutorialStep[] = [
    'expand-provider',
    'expand-starter-provider-2',
    'select-models',
    'select-starter-model-1',
    'select-starter-model-2',
    'submit-comparison',
    'follow-up',
    'submit-comparison-2',
    'history-dropdown',
    'save-selection',
  ]
  const isActionStep = actionSteps.includes(step)

  // Determine button text based on step
  const getButtonText = (): string => {
    if (step === 'enter-prompt' || step === 'enter-prompt-2') {
      return 'Done with input'
    }
    if (step === 'view-follow-up-results') {
      return 'Done'
    }
    if (step === 'history-dropdown' || step === 'save-selection') {
      return 'Done'
    }
    return ''
  }

  const showButton =
    step === 'enter-prompt' ||
    step === 'enter-prompt-2' ||
    step === 'view-follow-up-results' ||
    step === 'history-dropdown' ||
    step === 'save-selection'

  const isButtonDisabled = (): boolean => {
    if (step === 'enter-prompt' || step === 'enter-prompt-2') {
      return !isStepCompleted
    }
    if (step === 'history-dropdown') {
      return !historyDropdownOpened
    }
    if (step === 'save-selection') {
      return !saveSelectionDropdownOpened
    }
    return false
  }

  const buttonText = getButtonText()

  // Get description - use mobile override if available, otherwise config.
  // Step 7 swaps above/below to match the composer the card is anchored to.
  const getDescription = (): string =>
    tutorialTooltipDescription(
      step,
      MOBILE_STEP_OVERRIDES[step]?.description ?? config.mobileDescription ?? config.description,
      followUpComposerSeat
    )

  // Check if we're in loading/streaming phase on submit-comparison step
  // This needs to be calculated before early returns so we can skip them during loading/streaming
  const isSubmitStep = step === 'submit-comparison' || step === 'submit-comparison-2'
  const isFollowUpPostSubmit = step === 'follow-up' && followUpSubmitStarted
  // Follow-up's settle waits out the rest of the stream. Keep the results frame
  // through that window instead of the plain transition backdrop.
  const followUpComposerPending = step === 'follow-up' && !isFollowUpComposerReady()
  const holdFirstComparisonFrame =
    step === 'follow-up' &&
    !followUpSubmitStarted &&
    (isLoading || isStepTransitioning || followUpComposerPending)
  // Step 8 opens on the first follow-up token, while the stream is still
  // running. The mobile card stays hidden for that window, same as steps 6 and
  // 7. A visible card is clamped to the top of the phone, and the results pin
  // then sits the panel under the card instead of the header.
  const reviewStillStreaming = step === 'view-follow-up-results' && isLoading
  // Step 7 keeps the two rings after the reveal so a flicker does not remount
  // them. A real follow-up submit is the shared processing/results hole, same
  // as the first comparison. The rings would leave that card in the dim.
  const followUpRequestSpotlight = mobileFollowUpRequestOwnsSpotlight({
    step,
    ringsRevealed: followUpRingsRevealed,
    hasStreamingRect: loadingStreamingRect != null,
    followUpRound: followUpStreamingRoundRef.current,
  })
  const isLoadingStreamingPhase = Boolean(
    loadingStreamingRect &&
    ((isSubmitStep &&
      (isLoading ||
        isStepTransitioning ||
        (step === 'submit-comparison' && streamAnswerStarted))) ||
      holdFirstComparisonFrame ||
      (isFollowUpPostSubmit && (isLoading || streamAnswerStarted)) ||
      reviewStillStreaming)
  )
  // Once the first stream is done, keep the follow-up card mounted while it is
  // still transparent. Unmounting it leaves only the 300px estimate, so the
  // seat scroll cannot see the real card and the card opens below the fold.
  const followUpCardHeldForMeasure =
    step === 'follow-up' && !isLoading && isStepTransitioning && isFollowUpComposerReady()
  const hideTooltipWhileModelsWork =
    followUpRequestSpotlight ||
    (isLoadingStreamingPhase && !followUpCardHeldForMeasure) ||
    ((isSubmitStep || step === 'follow-up' || step === 'view-follow-up-results') && isLoading) ||
    (isSubmitStep && streamAnswerStarted) ||
    (isFollowUpPostSubmit && streamAnswerStarted)

  // Render scroll indicator if target is off-screen
  // Only show when:
  // 1. Target is actually off-screen
  // 2. NOT during loading/streaming phase
  // 3. NOT during automatic step transition (to avoid flashing during smooth scroll between steps)
  // These steps keep the card. Replacing it with the off-screen hint removes the
  // instructions, and follow-up then has no tooltip while the composer is still settling.
  const stepKeepsTooltip =
    step === 'enter-prompt' ||
    step === 'enter-prompt-2' ||
    step === 'follow-up' ||
    step === 'view-follow-up-results' ||
    step === 'history-dropdown' ||
    step === 'save-selection'
  const promptScrollBack =
    scrollBackDirection != null &&
    tutorialStepFollowsComposer(step) &&
    !isLoadingStreamingPhase &&
    !followUpRequestSpotlight &&
    !isStepTransitioning
  // A card that is still on screen keeps Skip. Replacing it as soon as the
  // target slips off lets a tap's scroll-into-view unmount the button.
  const tooltipBox = overlayRef.current?.getBoundingClientRect()
  const tooltipView = readVisualViewportBox()
  const tooltipOffScreen =
    !tooltipBox ||
    tooltipBox.width < 2 ||
    tooltipBox.height < 2 ||
    tooltipBox.bottom < tooltipView.top + 8 ||
    tooltipBox.top > tooltipView.top + tooltipView.height - 8
  const genericOffScreen =
    isTargetOffScreen != null &&
    tooltipOffScreen &&
    !isLoadingStreamingPhase &&
    !followUpRequestSpotlight &&
    !isStepTransitioning &&
    !stepKeepsTooltip
  const shouldShowScrollIndicator = promptScrollBack || genericOffScreen
  const scrollHintDirection = promptScrollBack ? scrollBackDirection : isTargetOffScreen

  // Calculate cutout for backdrop
  // Always show backdrop on mobile; use cutout to keep the target visible
  const showBackdrop = true

  // During loading/streaming phase, use loadingStreamingRect; otherwise use normal cutout logic
  // Follow-up: dual clear rects (results + composer) are rendered as SVG — skip the single box-shadow cutout
  const useFollowUpDualCutout =
    step === 'follow-up' &&
    backdropRect &&
    followUpComposerHoleRect &&
    !isLoadingStreamingPhase &&
    !followUpRequestSpotlight
  const keepFramedCutoutWhileOffScreen = tutorialStepUsesFramedCutoutShadow(step)
  const cutoutTarget: TargetRect | null =
    isLoadingStreamingPhase || followUpRequestSpotlight
      ? loadingStreamingRect
      : shouldShowScrollIndicator && !keepFramedCutoutWhileOffScreen
        ? null
        : useFollowUpDualCutout
          ? null
          : (dropdownRect ?? backdropRect ?? targetRect)

  const cutoutPadding = 8
  const followUpBrResults = 24
  const followUpBrComposer = 32
  const tutorialFrameShadow =
    'inset 0 0 0 3px var(--accent-color), inset 0 0 0 7px rgba(14, 165, 233, 0.25), 0 0 18px rgba(14, 165, 233, 0.45)'
  const tutorialDimShadow = '0 0 0 9999px rgba(0, 0, 0, 0.65)'
  const tutorialFramedDimShadow = `${tutorialFrameShadow}, ${tutorialDimShadow}`
  const cutoutPlaced = cutoutTarget
    ? scrollContentOffset({
        top: cutoutTarget.top - cutoutPadding,
        left: cutoutTarget.left - cutoutPadding,
        anchorX: cutoutTarget.anchorX,
        anchorY: cutoutTarget.anchorY,
      })
    : null
  const cutoutStyle =
    cutoutTarget && cutoutPlaced && showBackdrop
      ? {
          position: 'absolute' as const,
          top: `${cutoutPlaced.top}px`,
          left: `${cutoutPlaced.left}px`,
          width: `${cutoutTarget.width + cutoutPadding * 2}px`,
          height: `${cutoutTarget.height + cutoutPadding * 2}px`,
          borderRadius:
            isLoadingStreamingPhase || followUpRequestSpotlight
              ? '20px'
              : step === 'enter-prompt' ||
                  step === 'enter-prompt-2' ||
                  step === 'submit-comparison' ||
                  step === 'submit-comparison-2' ||
                  step === 'history-dropdown' ||
                  step === 'save-selection'
                ? '32px'
                : isProviderPickerTutorialStep(step)
                  ? `${tutorialFrameRadius(
                      getTutorialProviderStepLayout(
                        step as TutorialProviderLayoutStep,
                        tutorialProviderNamesRef.current
                      ).highlights[0],
                      cutoutPadding,
                      20
                    )}px`
                  : step === 'follow-up' || step === 'view-follow-up-results'
                    ? '24px'
                    : '16px',
          boxShadow: tutorialStepUsesFramedCutoutShadow(step, {
            loadingOrStreaming: isLoadingStreamingPhase || followUpRequestSpotlight,
          })
            ? tutorialFramedDimShadow
            : tutorialDimShadow,
          zIndex: 9998,
          pointerEvents: 'none' as const,
        }
      : undefined

  // Once step 7 is revealed, keep the two rings in this branch even if the
  // streaming flag or the transition flag flickers. Leaving it remounts the
  // nodes and tutorial-frame-in starts again at opacity 0.2. A follow-up
  // request is the exception: that card uses the single processing hole.
  const holdFollowUpRings = Boolean(
    step === 'follow-up' &&
    followUpRingsRevealed &&
    backdropRect &&
    followUpComposerHoleRect &&
    !followUpRequestSpotlight
  )
  const showFollowUpRings =
    holdFollowUpRings ||
    (Boolean(useFollowUpDualCutout) && !(isStepTransitioning && !preserveComposerRing))
  const placeFollowUpHole = (rect: TargetRect) => ({
    ...scrollContentOffset({
      top: rect.top - cutoutPadding,
      left: rect.left - cutoutPadding,
      anchorX: rect.anchorX,
      anchorY: rect.anchorY,
    }),
    width: rect.width + cutoutPadding * 2,
    height: rect.height + cutoutPadding * 2,
  })
  const followUpVResults =
    showFollowUpRings && backdropRect ? placeFollowUpHole(backdropRect) : null
  const followUpVComposer =
    showFollowUpRings && followUpComposerHoleRect
      ? placeFollowUpHole(followUpComposerHoleRect)
      : null

  const overlayUi = (
    <>
      {/* Backdrop: during loading/streaming, single box-shadow cutout; otherwise dual follow-up or normal */}
      {showBackdrop &&
        (showFollowUpRings && followUpVResults && followUpVComposer ? (
          <MobileFollowUpRings
            enter={!followUpRingsRevealed}
            results={followUpVResults}
            composer={followUpVComposer}
            resultsAnchorY={backdropRect?.anchorY ?? 0}
            composerAnchorY={followUpComposerHoleRect?.anchorY ?? 0}
            resultsRadius={followUpBrResults}
            composerRadius={followUpBrComposer}
            frameShadow={tutorialFrameShadow}
          />
        ) : (isLoadingStreamingPhase || followUpRequestSpotlight) && cutoutStyle ? (
          <div
            className="mobile-tutorial-backdrop-cutout mobile-tutorial-backdrop-cutout--enter"
            style={cutoutStyle}
          />
        ) : isStepTransitioning && !preserveComposerRing ? (
          <div className="mobile-tutorial-backdrop" />
        ) : !isLoadingStreamingPhase && cutoutStyle && cutoutPlaced && cutoutTarget ? (
          <>
            {/* The dim is a mask hole, not a 9999px box-shadow. That shadow is
                painted in the tutorial layer above the row, and on a phone
                (especially a standalone window) it fills the hole until the
                next tap. The mask leaves the target's own pixels untouched. */}
            <TutorialFollowUpDim
              maskId="mobile-tutorial-spotlight-dim-mask"
              color="rgba(0, 0, 0, 0.65)"
              holes={[
                {
                  top: cutoutPlaced.top,
                  left: cutoutPlaced.left,
                  width: cutoutTarget.width + cutoutPadding * 2,
                  height: cutoutTarget.height + cutoutPadding * 2,
                  rx: Number.parseFloat(String(cutoutStyle.borderRadius)) || 16,
                },
              ]}
            />
            <div
              className={`mobile-tutorial-backdrop-cutout mobile-tutorial-backdrop-cutout--enter${fadeCutout ? ' mobile-tutorial-backdrop-cutout--transitioning' : ''}`}
              style={{ ...cutoutStyle, boxShadow: tutorialFrameShadow }}
            />
          </>
        ) : (
          <div className="mobile-tutorial-backdrop" />
        ))}

      {/* Scroll indicator - shown when target is off-screen */}
      {shouldShowScrollIndicator && scrollHintDirection && (
        <div
          className={`mobile-tutorial-scroll-indicator scroll-${scrollHintDirection}`}
          onClick={() => {
            if (step === 'follow-up') {
              const cue = readFollowUpComposerCue(getTutorialScrollRoot().getScrollTop())
              const target = cue.scrollBack === 'up' ? cue.top : cue.bottom
              ;(target ?? cue.element)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
              return
            }
            const composer = tutorialStepFollowsComposer(step)
              ? getComposerElement()
              : targetElement
            ;(composer ?? targetElement)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          }}
        >
          <span className="mobile-tutorial-scroll-icon">
            {scrollHintDirection === 'up' ? '↑' : '↓'}
          </span>
          <span>{promptScrollBack ? 'Scroll back to continue' : 'Tap to scroll to next step'}</span>
        </div>
      )}

      {/* Keep the card mounted during the results hold so its real width is
          known before the hide class comes off. Unmounting it forces the
          300px estimate, and the correction lands after the card is opaque. */}
      {!shouldShowScrollIndicator &&
        isVisible &&
        tooltipPosition &&
        !hideTooltipWhileModelsWork && (
          <div
            key={step}
            ref={overlayRef}
            className={`mobile-tutorial-tooltip${tooltipPosition.useFullscreen ? ' mobile-tutorial-fullscreen-tooltip' : ''}${tooltipPosition.hideArrow ? ' mobile-tutorial-tooltip--unanchored' : ''}${fadeDuringTransition || followUpComposerPending ? ' mobile-tutorial-tooltip--transitioning' : ''}`}
            data-scroll-anchor-y={tooltipPosition.anchorY ?? 0}
            style={
              tooltipPosition.useFullscreen
                ? undefined
                : {
                    position: 'absolute',
                    top: `${scrollContentOffset(tooltipPosition).top}px`,
                    left: `${scrollContentOffset(tooltipPosition).left}px`,
                  }
            }
          >
            <div className="mobile-tutorial-tooltip-content">
              <div className="mobile-tutorial-tooltip-header">
                <span className="mobile-tutorial-step-indicator">
                  Step {stepIndex} of {totalSteps}
                </span>
                <button
                  type="button"
                  className="mobile-tutorial-close-button"
                  onClick={onSkip}
                  aria-label="Skip tutorial"
                >
                  ×
                </button>
              </div>

              <h3 className="mobile-tutorial-tooltip-title">{config.title}</h3>
              <p className="mobile-tutorial-tooltip-description">{getDescription()}</p>

              {/* Tap indicator for action steps (exclude step 2 - select-models) */}
              {isActionStep && !showButton && !isSelectModelTutorialStep(step) && (
                <div className="mobile-tutorial-tap-indicator">
                  <span>
                    {step === 'submit-comparison' ||
                    step === 'follow-up' ||
                    step === 'submit-comparison-2'
                      ? 'Tap the highlighted button'
                      : 'Tap the highlighted area'}
                  </span>
                </div>
              )}

              {/* Action button */}
              {showButton && (
                <div className="mobile-tutorial-tooltip-actions">
                  <button
                    className="mobile-tutorial-button mobile-tutorial-button-primary"
                    onClick={() => {
                      // Guard: only complete when button is enabled (e.g. save-selection needs dropdown opened)
                      if (!isButtonDisabled()) {
                        onComplete()
                      }
                    }}
                    disabled={isButtonDisabled()}
                  >
                    {buttonText}
                  </button>
                </div>
              )}

              {/* Progress dots */}
              <div className="mobile-tutorial-progress">
                {tutorialVisibleStepOrder.map((s, i) => (
                  <div
                    key={s}
                    className={`mobile-tutorial-progress-dot ${i < progressDotIndex ? 'completed' : ''} ${i === progressDotIndex ? 'current' : ''}`}
                  />
                ))}
              </div>
            </div>

            {/* Arrow: sibling of content (not inside) so it is not clipped by content scroll/overflow; points at the step target */}
            {!tooltipPosition.useFullscreen && !tooltipPosition.hideArrow && (
              <div
                className={`mobile-tutorial-arrow mobile-tutorial-arrow-${tooltipPosition.arrowDirection}`}
                style={{
                  left:
                    tooltipPosition.arrowDirection === 'up' ||
                    tooltipPosition.arrowDirection === 'down'
                      ? `${tooltipPosition.arrowOffset}%`
                      : undefined,
                  top:
                    tooltipPosition.arrowDirection === 'left' ||
                    tooltipPosition.arrowDirection === 'right'
                      ? `${tooltipPosition.arrowOffset}%`
                      : undefined,
                  transform:
                    tooltipPosition.arrowDirection === 'up' ||
                    tooltipPosition.arrowDirection === 'down'
                      ? 'translateX(-50%)'
                      : 'translateY(-50%)',
                }}
              />
            )}
          </div>
        )}
    </>
  )

  return createPortal(overlayUi, portalRoot)
}

export default MobileTutorialOverlay
