const pagerGapSize = new WeakMap<
  HTMLElement,
  { message: number; conversation: number; anchor: number }
>()

/**
 * Bottom of the response box the reader can see, ignoring transforms that
 * are still running. `.conversation-message` fades in with translateY, and
 * that moves the box toward the pager for 0.3s without a resize event.
 * A tall reply also scrolls inside `.conversation-content`, so the message
 * border can sit below that clip.
 */
function visibleResponseBottom(message: HTMLElement, boundary: HTMLElement): number {
  let bottom = message.getBoundingClientRect().bottom
  let node: HTMLElement | null = message
  while (node) {
    const transform = getComputedStyle(node).transform
    if (transform && transform !== 'none') {
      bottom -= new DOMMatrixReadOnly(transform).m42
    }
    if (node === boundary) break
    node = node.parentElement
  }
  const conversation = message.closest('.conversation-content')
  if (!(conversation instanceof HTMLElement)) return bottom
  return Math.min(bottom, conversation.getBoundingClientRect().bottom)
}

function anchorSize(anchor: { message: number; conversation: number; anchor: number }): {
  message: number
  conversation: number
  anchor: number
} {
  return {
    message: anchor.message,
    conversation: anchor.conversation,
    anchor: anchor.anchor,
  }
}

/** Rings are committed once the enter animation class is gone. A later padding write moves the composer under a tooltip that no longer follows it. */
function followUpRingsAreSettled(): boolean {
  const ring = document.querySelector('.mobile-tutorial-backdrop-follow-up-results-ring')
  return (
    ring instanceof HTMLElement &&
    !ring.classList.contains('mobile-tutorial-backdrop-cutout--enter')
  )
}

export function clearMobilePagerGap(inner: HTMLElement): void {
  pagerGapSize.delete(inner)
  inner.style.paddingBottom = ''
  const tabs = inner.querySelector('.results-tabs-container')
  if (tabs instanceof HTMLElement) tabs.style.marginBottom = ''
  const outer = inner.parentElement?.closest('.results-section')
  if (outer instanceof HTMLElement && outer !== inner) outer.style.paddingBottom = ''
}

/**
 * Bottom of whatever the reader sees directly above the pager.
 *
 * The Best Response control sits under the reply, outside `.message-content`.
 * Measuring from the bubble counts that control as empty space and copies it
 * below the pager. Once the control is on screen, the gap starts at the
 * button. Before it mounts (still streaming, or no pick control), the gap
 * starts at the reply box.
 */
function pagerGapAnchor(inner: HTMLElement): {
  bottom: number
  message: number
  conversation: number
  anchor: number
} | null {
  const messages = inner.querySelectorAll('.message-content')
  const message = messages[messages.length - 1]
  if (!(message instanceof HTMLElement)) return null
  const conversation = message.closest('.conversation-content')
  const messageHeight = message.getBoundingClientRect().height
  const conversationHeight =
    conversation instanceof HTMLElement ? conversation.getBoundingClientRect().height : 0
  const button = inner.querySelector('.best-response-button')
  if (button instanceof HTMLElement) {
    const rect = button.getBoundingClientRect()
    return {
      bottom: rect.bottom,
      message: messageHeight,
      conversation: conversationHeight,
      anchor: rect.height,
    }
  }
  return {
    bottom: visibleResponseBottom(message, inner),
    message: messageHeight,
    conversation: conversationHeight,
    anchor: 0,
  }
}

/**
 * The gap above the pager is the empty space under the visible card bottom.
 * Chrome and WebKit resolve the flex padding in that space differently, so a
 * fixed bottom padding cannot match both. Measure it and give the inner card
 * the same amount under the pager, after the stacked mobile spacers are removed.
 */
export function equalizeMobilePagerGap(inner: HTMLElement): void {
  const outer = inner.parentElement?.closest('.results-section')
  const tabs = inner.querySelector('.results-tabs-container')
  const pager = inner.querySelector('.results-model-pager')
  const anchor = pagerGapAnchor(inner)
  if (
    !(outer instanceof HTMLElement) ||
    outer === inner ||
    !(pager instanceof HTMLElement) ||
    !anchor
  ) {
    clearMobilePagerGap(inner)
    return
  }

  // The follow-up tooltip is placed once. Padding written after that moves
  // the composer and the results card while the rings are still catching up,
  // so Mobile Safari never sees a quiet highlight.
  if (followUpRingsAreSettled()) {
    if (!pagerGapSize.has(inner)) pagerGapSize.set(inner, anchorSize(anchor))
    return
  }

  if (tabs instanceof HTMLElement) tabs.style.marginBottom = '0px'
  outer.style.paddingBottom = '0px'

  const previous = pagerGapSize.get(inner)
  // Scrolling the page does not change these heights, but it does change the
  // rects. Rewriting padding from that noise moves the composer while a
  // tutorial cutout is mid-scroll. The anchor height changes when the Best
  // Response button mounts, which the bubble and scroller heights do not.
  // 2px matches the highlight settle rule: WebKit flex can report a 1px
  // change after our own padding write, and chasing it never goes quiet.
  if (
    previous &&
    Math.abs(previous.message - anchor.message) < 2 &&
    Math.abs(previous.conversation - anchor.conversation) < 2 &&
    Math.abs(previous.anchor - anchor.anchor) < 2
  ) {
    return
  }

  const above = pager.getBoundingClientRect().top - anchor.bottom
  const below = outer.getBoundingClientRect().bottom - pager.getBoundingClientRect().bottom
  const delta = below - above
  if (!Number.isFinite(delta)) return
  const size = {
    message: anchor.message,
    conversation: anchor.conversation,
    anchor: anchor.anchor,
  }
  if (Math.abs(delta) <= 0.5) {
    pagerGapSize.set(inner, size)
    return
  }

  const current = parseFloat(getComputedStyle(inner).paddingBottom) || 0
  const next = Math.max(0, current - delta)
  if (Math.abs(next - current) <= 0.5) {
    pagerGapSize.set(inner, size)
    return
  }
  inner.style.paddingBottom = `${Math.round(next * 100) / 100}px`
  // Store the heights from after the write. The pre-write bubble is a pixel
  // shorter on WebKit once padding lands, and saving that older height makes
  // the next pass write again. The results section and the composer then move
  // on every sample, so the follow-up rings never stay on their targets.
  const settled = pagerGapAnchor(inner)
  pagerGapSize.set(inner, settled ? anchorSize(settled) : size)
}
