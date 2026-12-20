import { useEffect } from 'react'

import { getTutorialScrollRoot } from '../../utils/tutorialPositioning'
import { trackTutorialMotion } from '../../utils/tutorialSettle'

const SHIELD_ID = 'tutorial-interaction-shield'
const PORTAL_SELECTOR = '#tutorial-portal-root, #mobile-tutorial-portal-root'
const HIGHLIGHT_SELECTOR = '.tutorial-highlight, .mobile-tutorial-highlight'
const HOLE_PAD_PX = 8
const MODAL_SELECTOR = [
  '.disabled-button-info-overlay',
  '.auth-modal-overlay',
  '.modal-overlay',
  '[role="dialog"]',
].join(',')

type InertMark = { el: HTMLElement; was: boolean }

type ToolbarMark = {
  el: HTMLButtonElement
  wasInert: boolean
  pointerEvents: string
}

type DropdownControlMark = {
  el: HTMLElement
  wasInert: boolean
  tabIndex: string | null
  ariaDisabled: string | null
}

/**
 * Steps 9 and 10 (Access Your History, Save Model Selections). The composer
 * stays in the spotlight, which would otherwise leave every menu that is open
 * inside that spotlight clickable.
 */
const DROPDOWN_LOCK_STEPS = new Set(['history-dropdown', 'save-selection'])

/** Panels and toggles whose clickable contents stay inert on those steps. */
const DROPDOWN_SCOPE_SELECTOR = [
  '.history-inline-list',
  '.saved-selections-dropdown',
  '.help-me-choose',
  '.advanced-settings',
  '.provider-dropdown',
  '.model-search',
].join(',')

/**
 * Boxes that receive pointer hits. Descendants are `pointer-events: none`, so a
 * click lands on the box instead of passing through an `inert` row.
 * `display: contents` roots (Help me choose, Advanced) are not hosts; their
 * toggle and panel are. The suggestion list is its own host because it is
 * positioned outside the search box.
 */
const DROPDOWN_HOST_SELECTOR = [
  '.history-inline-list',
  '.saved-selections-dropdown',
  '.help-me-choose-toggle-wrap',
  '.help-me-choose-content',
  '.advanced-settings-toggle',
  '.advanced-settings-content',
  '.provider-dropdown',
  '.model-search',
  '.model-search-suggestions',
].join(',')

const DROPDOWN_CONTROL_SELECTOR = [
  'button',
  'a[href]',
  'input',
  'select',
  'textarea',
  'label',
  'summary',
  '[role="button"]',
  '[role="option"]',
  '[role="radio"]',
  '[role="checkbox"]',
  '[role="menuitem"]',
  '[role="switch"]',
  '[role="slider"]',
  '[role="tab"]',
  '[role="combobox"]',
  '.history-item',
  '.saved-selection-item',
  '.model-option',
  '.help-me-choose-model-entry',
].join(',')

const DROPDOWN_EVENT_TYPES = [
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'click',
  'dblclick',
  'auxclick',
  'keydown',
  'keyup',
  'beforeinput',
  'input',
  'change',
  'touchstart',
  'touchend',
] as const

function readTutorialStep(): string | null {
  if (typeof window === 'undefined') return null
  const fromWindow = (window as Window & { __TUTORIAL_CURRENT_STEP__?: string | null })
    .__TUTORIAL_CURRENT_STEP__
  if (fromWindow) return fromWindow
  return document.documentElement.getAttribute('data-tutorial-step')
}

/** Toolbar controls the current step actually uses. Everything else in the bar stays inert. */
function toolbarButtonKept(button: HTMLElement, step: string | null): boolean {
  if (!step) return false
  const submitStep =
    step === 'submit-comparison' || step === 'submit-comparison-2' || step === 'follow-up'
  if (
    submitStep &&
    (button.classList.contains('submit-button') ||
      button.getAttribute('data-testid') === 'comparison-submit-button')
  ) {
    return true
  }
  if (step === 'history-dropdown' && button.classList.contains('history-toggle-button')) return true
  if (step === 'save-selection' && button.classList.contains('saved-selections-button')) return true
  return false
}

function readInert(el: HTMLElement): boolean {
  return el.inert || el.hasAttribute('inert')
}

function writeInert(el: HTMLElement, inert: boolean): void {
  el.inert = inert
  if (inert) el.setAttribute('inert', '')
  else el.removeAttribute('inert')
}

function isDropdownLockStep(step: string | null): boolean {
  return step != null && DROPDOWN_LOCK_STEPS.has(step)
}

function eventElement(target: EventTarget | null): Element | null {
  if (target instanceof Element) return target
  if (target instanceof Node) return target.parentElement
  return null
}

/**
 * `inert` skips hit-testing, so a click on a menu row would land on whatever
 * sits underneath. Hosts stay hittable (their descendants do not) and this
 * capture listener drops the event. Controls inside the host are `inert` so
 * the keyboard cannot activate them.
 */
function swallowLockedDropdownEvent(event: Event): void {
  if (!isDropdownLockStep(readTutorialStep())) return
  const el = eventElement(event.target)
  if (!el) return
  if (el.closest(PORTAL_SELECTOR)) return
  if (
    el.closest(
      '.tutorial-tooltip, .mobile-tutorial-tooltip, .tutorial-close-button, .mobile-tutorial-close-button'
    )
  ) {
    return
  }
  // The step target opens the menu. Items inside the menu stay locked.
  if (el.closest('.history-toggle-button, .saved-selections-button')) return
  if (!el.closest(DROPDOWN_SCOPE_SELECTOR) && !el.closest('[data-tutorial-dropdown-host]')) return
  event.preventDefault()
  event.stopPropagation()
}

/**
 * While a tutorial step is showing, block every control that is not the
 * highlighted target or part of the tutorial card. The shield swallows
 * pointer events outside those targets. `inert` removes the rest from
 * keyboard focus. Both are cleared when the tutorial unmounts.
 */
export function syncTutorialInteractionLock(): () => void {
  const marked: InertMark[] = []
  const toolbarMarks: ToolbarMark[] = []
  const dropdownControlMarks: DropdownControlMark[] = []
  let shield: SVGSVGElement | null = null
  let resizeObserver: ResizeObserver | null = null
  const observed = new Set<Element>()
  let mutationObserver: MutationObserver | null = null
  let raf = 0
  let timer: number | null = null
  let disposed = false
  const scrollRoot = document.querySelector('.app') as HTMLElement | null
  const previousOverflowAnchor = scrollRoot?.style.overflowAnchor ?? ''
  // WebKit scroll anchoring jumps the page when subtrees become inert, which
  // pulls the follow-up composer off screen and swaps the card for the scroll hint.
  if (scrollRoot) scrollRoot.style.overflowAnchor = 'none'

  const restoreInert = () => {
    for (const mark of marked) writeInert(mark.el, mark.was)
    marked.length = 0
  }

  const allowedElements = () => {
    const highlighted = Array.from(document.querySelectorAll(HIGHLIGHT_SELECTOR)).filter(
      el => !el.closest(PORTAL_SELECTOR)
    )
    const allowComposer = (node: Element | null, allowHeroMirror = false) => {
      const composer = node?.closest('.composer')
      if (!composer || composer.classList.contains('composer-placeholder')) return
      if (!allowHeroMirror && composer.closest('.composer-hero-mirror')) return
      if (highlighted.includes(composer)) return
      highlighted.push(composer)
    }
    // A highlight on the submit button must not inert the textarea beside it.
    // The hero mirror stays inert; the portaled composer is the one the user types in.
    highlighted.forEach(el => allowComposer(el))
    const slot = document.querySelector(
      '[data-after-results-composer-slot] .composer:not(.composer-placeholder)'
    )
    const portalText =
      document.querySelector('#tutorial-portal-root, #mobile-tutorial-portal-root')?.textContent ??
      ''
    const reviewStep = /Review the New Responses|Access Your History|Save Model/.test(portalText)
    const resultsHighlighted = highlighted.some(
      el => el.classList.contains('results-section') || el.classList.contains('loading-section')
    )
    // Step 5 focuses the prompt before the composer ring is on its className.
    // A render then drops that class. Without the ring, the focused textarea
    // itself is marked inert and WebKit will not accept the prompt.
    const stepNow = readTutorialStep()
    if (stepNow === 'enter-prompt' || stepNow === 'enter-prompt-2') {
      document.querySelectorAll('.composer:not(.composer-placeholder)').forEach(node => {
        if (!(node instanceof HTMLElement) || node.closest('.composer-hero-mirror')) return
        if (!highlighted.includes(node)) highlighted.push(node)
      })
    }
    // The follow-up composer is portaled after the results block, so a results
    // highlight does not contain it. Keep the composer that is in view live.
    // When the hero mirror is the active seat, the portaled field stays covered.
    const followUpHero =
      stepNow === 'follow-up' &&
      document.documentElement.getAttribute('data-tutorial-follow-up-seat') === 'top'
    if (slot && resultsHighlighted && !reviewStep && !followUpHero) allowComposer(slot)
    const composerHighlighted = highlighted.some(el => el.classList.contains('composer'))
    if (slot && composerHighlighted && !followUpHero) allowComposer(slot)
    if (followUpHero) {
      allowComposer(
        document.querySelector('.composer-hero-mirror .composer:not(.composer-placeholder)'),
        true
      )
    }
    if (composerHighlighted) {
      // Keep the open history and saved menus inside the spotlight hole. Steps
      // 9 and 10 lock the rows inside those menus separately.
      document.querySelectorAll('.history-inline-list, .saved-selections-dropdown').forEach(el => {
        if (el.closest('.composer-hero-mirror') || highlighted.includes(el)) return
        highlighted.push(el)
      })
    }
    // A modal opened from a hole in the shield (Add File, auth) must stay clickable.
    document.querySelectorAll(MODAL_SELECTOR).forEach(el => {
      if (el.closest(PORTAL_SELECTOR) || highlighted.includes(el)) return
      highlighted.push(el)
    })
    return highlighted
  }

  const restoreToolbar = () => {
    for (const mark of toolbarMarks) {
      writeInert(mark.el, mark.wasInert)
      mark.el.style.pointerEvents = mark.pointerEvents
      mark.el.removeAttribute('data-tutorial-toolbar-locked')
    }
    toolbarMarks.length = 0
  }

  const syncToolbar = () => {
    const step = readTutorialStep()
    const desired = new Set<HTMLButtonElement>()
    document.querySelectorAll('.composer-toolbar button').forEach(node => {
      if (!(node instanceof HTMLButtonElement)) return
      if (toolbarButtonKept(node, step)) return
      desired.add(node)
    })
    for (const mark of toolbarMarks) {
      if (desired.has(mark.el)) continue
      writeInert(mark.el, mark.wasInert)
      mark.el.style.pointerEvents = mark.pointerEvents
      mark.el.removeAttribute('data-tutorial-toolbar-locked')
    }
    const next: ToolbarMark[] = []
    for (const button of desired) {
      let mark = toolbarMarks.find(item => item.el === button)
      if (!mark) {
        mark = {
          el: button,
          wasInert: readInert(button),
          pointerEvents: button.style.pointerEvents,
        }
      }
      next.push(mark)
      if (!readInert(button)) writeInert(button, true)
      button.style.pointerEvents = 'none'
      button.setAttribute('data-tutorial-toolbar-locked', '')
    }
    toolbarMarks.length = 0
    toolbarMarks.push(...next)
  }

  const scrollBy = (deltaY: number) => {
    if (deltaY === 0) return
    try {
      const root = getTutorialScrollRoot()
      root.scrollToTop(root.getScrollTop() + deltaY)
    } catch {
      // jsdom does not implement Element.scrollTo.
    }
  }

  const ensureShield = (): SVGSVGElement => {
    if (shield?.isConnected) return shield
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    el.id = SHIELD_ID
    el.setAttribute('aria-hidden', 'true')
    el.style.position = 'fixed'
    el.style.inset = '0'
    el.style.zIndex = '9998'
    el.style.width = '100%'
    el.style.height = '100%'
    // The path, not the svg box, receives hits, so the even-odd holes stay open.
    el.style.pointerEvents = 'none'
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    // WebKit does not hit-test a transparent fill, so clicks fall through to the page.
    path.setAttribute('fill', 'rgba(0,0,0,0.02)')
    path.setAttribute('fill-rule', 'evenodd')
    path.setAttribute('pointer-events', 'fill')
    el.appendChild(path)
    const swallow = (event: Event) => {
      event.preventDefault()
      event.stopPropagation()
    }
    el.addEventListener('pointerdown', swallow)
    el.addEventListener('click', swallow)
    el.addEventListener(
      'wheel',
      event => {
        scrollBy(event.deltaY)
        event.preventDefault()
      },
      { passive: false }
    )
    let touchStartY = 0
    let touchStartScroll = 0
    el.addEventListener(
      'touchstart',
      event => {
        touchStartY = event.touches[0]?.clientY ?? 0
        try {
          touchStartScroll = getTutorialScrollRoot().getScrollTop()
        } catch {
          touchStartScroll = 0
        }
      },
      { passive: true }
    )
    el.addEventListener(
      'touchmove',
      event => {
        const y = event.touches[0]?.clientY ?? touchStartY
        let current = touchStartScroll
        try {
          current = getTutorialScrollRoot().getScrollTop()
        } catch {
          current = touchStartScroll
        }
        scrollBy(touchStartScroll + (touchStartY - y) - current)
        event.preventDefault()
      },
      { passive: false }
    )
    const parent = document.querySelector(PORTAL_SELECTOR) ?? document.body
    parent.appendChild(el)
    shield = el
    return el
  }

  const updateHoles = () => {
    if (disposed) return
    const el = ensureShield()
    const path = el.querySelector('path')
    if (!path) return
    const width = window.innerWidth
    const height = window.innerHeight
    let d = `M0,0 H${width} V${height} H0 Z`
    // Even-odd fill paints a point inside two holes. The submit button and the
    // history list are highlighted inside the composer, so those holes overlap
    // and the overlap becomes part of the shield. Merge overlapping holes.
    type Hole = { top: number; left: number; right: number; bottom: number }
    const overlaps = (a: Hole, b: Hole) =>
      a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom
    const holes: Hole[] = []
    for (const node of allowedElements()) {
      const rect = node.getBoundingClientRect()
      if (rect.width <= 2 || rect.height <= 2) continue
      let next: Hole = {
        top: Math.round(rect.top - HOLE_PAD_PX),
        left: Math.round(rect.left - HOLE_PAD_PX),
        right: Math.round(rect.right + HOLE_PAD_PX),
        bottom: Math.round(rect.bottom + HOLE_PAD_PX),
      }
      let merged = true
      while (merged) {
        merged = false
        for (let i = holes.length - 1; i >= 0; i--) {
          const hole = holes[i]
          if (!hole || !overlaps(hole, next)) continue
          next = {
            top: Math.min(next.top, hole.top),
            left: Math.min(next.left, hole.left),
            right: Math.max(next.right, hole.right),
            bottom: Math.max(next.bottom, hole.bottom),
          }
          holes.splice(i, 1)
          merged = true
        }
      }
      holes.push(next)
    }
    for (const hole of holes) {
      d += ` M${hole.left},${hole.top} H${hole.right} V${hole.bottom} H${hole.left} Z`
    }
    path.setAttribute('d', d)
  }

  const applyInert = () => {
    const allowed = allowedElements()
    const focused =
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : null
    const desired = new Set<HTMLElement>()
    const visit = (node: Element) => {
      if (node.id === SHIELD_ID || node.closest(PORTAL_SELECTOR)) return
      if (allowed.some(target => target === node)) return
      const containsAllowed = allowed.some(target => node.contains(target))
      // Setting inert on an ancestor of the focused prompt blurs it and WebKit
      // drops the typed text. Walk past that ancestor instead.
      const containsFocus = focused != null && focused !== node && node.contains(focused)
      if (!containsAllowed && !containsFocus) {
        if (node instanceof HTMLElement) desired.add(node)
        return
      }
      for (const child of Array.from(node.children)) visit(child)
    }
    for (const child of Array.from(document.body.children)) visit(child)

    // Leave elements that are already inert untouched. Clearing and resetting
    // inert on every frame blurs the prompt field and drops the typed text.
    const next: InertMark[] = []
    for (const el of desired) {
      const existing = marked.find(mark => mark.el === el)
      if (existing) {
        next.push(existing)
        if (!readInert(el)) writeInert(el, true)
      } else {
        next.push({ el, was: readInert(el) })
        writeInert(el, true)
      }
    }
    for (const mark of marked) {
      if (!desired.has(mark.el)) writeInert(mark.el, mark.was)
    }
    marked.length = 0
    marked.push(...next)
  }

  const bindResize = () => {
    if (typeof ResizeObserver === 'undefined') return
    if (!resizeObserver) {
      resizeObserver = new ResizeObserver(() => scheduleApply())
    }
    const next = new Set(allowedElements())
    for (const el of observed) {
      if (next.has(el)) continue
      resizeObserver.unobserve(el)
      observed.delete(el)
    }
    for (const el of next) {
      if (observed.has(el)) continue
      observed.add(el)
      resizeObserver.observe(el)
    }
  }

  const restoreDropdownControl = (mark: DropdownControlMark) => {
    writeInert(mark.el, mark.wasInert)
    if (mark.tabIndex == null) mark.el.removeAttribute('tabindex')
    else mark.el.setAttribute('tabindex', mark.tabIndex)
    if (mark.ariaDisabled == null) mark.el.removeAttribute('aria-disabled')
    else mark.el.setAttribute('aria-disabled', mark.ariaDisabled)
    mark.el.removeAttribute('data-tutorial-dropdown-locked')
  }

  const clearDropdownHosts = () => {
    document.querySelectorAll('[data-tutorial-dropdown-host]').forEach(node => {
      node.removeAttribute('data-tutorial-dropdown-host')
    })
  }

  const restoreDropdownLock = () => {
    for (const mark of dropdownControlMarks) restoreDropdownControl(mark)
    dropdownControlMarks.length = 0
    clearDropdownHosts()
  }

  const controlIsFocusable = (el: HTMLElement): boolean => {
    const tag = el.tagName
    if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return true
    if (tag === 'A' && el.hasAttribute('href')) return true
    if (el.hasAttribute('tabindex')) return true
    const role = el.getAttribute('role')
    return (
      role === 'button' ||
      role === 'option' ||
      role === 'radio' ||
      role === 'checkbox' ||
      role === 'switch' ||
      role === 'slider' ||
      role === 'combobox' ||
      role === 'tab' ||
      role === 'menuitem'
    )
  }

  const collectDropdownControls = (): HTMLElement[] => {
    const controls: HTMLElement[] = []
    document.querySelectorAll(DROPDOWN_SCOPE_SELECTOR).forEach(scope => {
      if (!(scope instanceof HTMLElement) || scope.closest(PORTAL_SELECTOR)) return
      scope.querySelectorAll(DROPDOWN_CONTROL_SELECTOR).forEach(node => {
        if (!(node instanceof HTMLElement)) return
        if (node.closest('.tutorial-tooltip, .mobile-tutorial-tooltip')) return
        if (node.closest('.history-toggle-button, .saved-selections-button')) return
        let parent = node.parentElement
        while (parent && parent !== scope) {
          if (parent.matches(DROPDOWN_CONTROL_SELECTOR)) return
          parent = parent.parentElement
        }
        controls.push(node)
      })
    })
    return controls
  }

  const syncDropdownLock = () => {
    if (!isDropdownLockStep(readTutorialStep())) {
      restoreDropdownLock()
      return
    }

    const hostNodes = new Set<HTMLElement>()
    document.querySelectorAll(DROPDOWN_HOST_SELECTOR).forEach(node => {
      if (!(node instanceof HTMLElement) || node.closest(PORTAL_SELECTOR)) return
      hostNodes.add(node)
      node.setAttribute('data-tutorial-dropdown-host', '')
    })
    document.querySelectorAll('[data-tutorial-dropdown-host]').forEach(node => {
      if (node instanceof HTMLElement && !hostNodes.has(node)) {
        node.removeAttribute('data-tutorial-dropdown-host')
      }
    })

    const desired = new Set(collectDropdownControls())
    for (const mark of dropdownControlMarks) {
      if (!desired.has(mark.el)) restoreDropdownControl(mark)
    }
    const next: DropdownControlMark[] = []
    for (const el of desired) {
      let mark = dropdownControlMarks.find(item => item.el === el)
      if (!mark) {
        mark = {
          el,
          wasInert: readInert(el),
          tabIndex: el.getAttribute('tabindex'),
          ariaDisabled: el.getAttribute('aria-disabled'),
        }
      }
      next.push(mark)
      // A host has to stay hittable so the click lands on the menu. Marking the
      // host inert would send that click through to the page behind it.
      const host = el.matches(DROPDOWN_HOST_SELECTOR)
      if (host) {
        if (readInert(el) && !mark.wasInert) writeInert(el, false)
      } else if (!readInert(el)) {
        writeInert(el, true)
      }
      if (controlIsFocusable(el)) el.setAttribute('tabindex', '-1')
      el.setAttribute('aria-disabled', 'true')
      el.setAttribute('data-tutorial-dropdown-locked', '')
    }
    dropdownControlMarks.length = 0
    dropdownControlMarks.push(...next)

    const active = document.activeElement
    if (
      active instanceof HTMLElement &&
      active !== document.body &&
      (active.closest(DROPDOWN_SCOPE_SELECTOR) != null ||
        active.hasAttribute('data-tutorial-dropdown-locked'))
    ) {
      active.blur()
    }
  }

  const apply = () => {
    if (disposed) return
    applyInert()
    syncToolbar()
    syncDropdownLock()
    updateHoles()
    bindResize()
  }

  const scheduleApply = () => {
    if (disposed) return
    if (raf === 0) {
      raf = requestAnimationFrame(() => {
        raf = 0
        apply()
      })
    }
    if (timer == null) {
      timer = window.setTimeout(() => {
        timer = null
        apply()
      }, 48)
    }
  }

  for (const type of DROPDOWN_EVENT_TYPES) {
    document.addEventListener(type, swallowLockedDropdownEvent, true)
  }

  apply()

  mutationObserver = new MutationObserver(records => {
    const relevant = records.some(record => {
      const node = record.target instanceof Element ? record.target : record.target.parentElement
      if (!node) return false
      return node.closest(`${PORTAL_SELECTOR}, #${SHIELD_ID}`) == null
    })
    if (!relevant) return
    scheduleApply()
  })
  mutationObserver.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class'],
  })
  // Step changes publish data-tutorial-step on <html> before the highlight class moves.
  mutationObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-tutorial-step', 'data-tutorial-follow-up-seat'],
  })

  // Scrolling only moves the holes. Re-running inert on each frame blurs the
  // prompt on WebKit and the typed text disappears before submit.
  const stopMotion = trackTutorialMotion(() => {
    if (disposed) return
    updateHoles()
  })

  return () => {
    disposed = true
    if (raf !== 0) cancelAnimationFrame(raf)
    if (timer != null) window.clearTimeout(timer)
    mutationObserver?.disconnect()
    resizeObserver?.disconnect()
    stopMotion()
    for (const type of DROPDOWN_EVENT_TYPES) {
      document.removeEventListener(type, swallowLockedDropdownEvent, true)
    }
    restoreDropdownLock()
    restoreToolbar()
    restoreInert()
    if (scrollRoot) scrollRoot.style.overflowAnchor = previousOverflowAnchor
    shield?.remove()
    shield = null
  }
}

export function useTutorialInteractionLock(active: boolean): void {
  useEffect(() => {
    if (!active) return
    return syncTutorialInteractionLock()
  }, [active])
}
