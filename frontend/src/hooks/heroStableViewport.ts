/** Phone widths. Above this, the hero keeps the desktop viewport min-height. */
export const HERO_STABLE_PHONE_WIDTH_PX = 480

/** Custom property holding the small viewport height captured for the phone hero. */
export const HERO_STABLE_VIEWPORT_VAR = '--hero-stable-viewport'

/** 1 keeps the phone stack gaps. Lower values shrink them by the same factor. */
export const HERO_GAP_SCALE_VAR = '--hero-gap-scale'

/**
 * Overlap (px) treated as "the badges already clear the pricing line".
 * At or below this, the phone stack keeps scale 1.
 */
export const HERO_GAP_OVERLAP_PX = 0.5

/**
 * Extra overlap a phone browser tab adds when fitting the stack.
 *
 * The first paint measures while `.hero-input-section` is still translated
 * 30px down by `slideUpOnly` (its delay has not elapsed) and `.hero-content`'s
 * `fadeInUp` plus the badge-row shift have not reached their resting values.
 * In Chromium that first paint sits 40px below the resting stack: the full
 * 30px composer slide, plus about 10px of `.hero-content`'s fade that has not
 * finished. The fit strips in-flight translates and adds this reserve, so the
 * first load and a refit after rotation use one scale. Installed apps do not
 * add it.
 */
export const HERO_BROWSER_CARD_FIT_RESERVE_PX = 30 + 10

/** Resting overlap plus the browser-tab reserve. */
export function browserCardStackOverlap(restingOverlapPx: number): number {
  return restingOverlapPx + HERO_BROWSER_CARD_FIT_RESERVE_PX
}

/**
 * Gap scale that puts the stack on the pricing line.
 * Null means the stack already fits, so the custom property is removed.
 * 0 means even the collapsed stack still crosses the line.
 */
export function gapScaleForOverlap(atFull: number, atCollapsed: number): number | null {
  if (atFull <= HERO_GAP_OVERLAP_PX) return null
  if (atCollapsed >= atFull - HERO_GAP_OVERLAP_PX) return null
  if (atCollapsed > HERO_GAP_OVERLAP_PX) return 0
  const raw = (0 - atCollapsed) / (atFull - atCollapsed)
  return Math.min(1, Math.max(0, raw))
}

/**
 * Marks a phone stack whose gaps had to shrink (scale below 1).
 * Cleared at scale 1 and when the scale is removed. Stack spacing comes from
 * the custom property. This attribute still selects the shrunk-card button
 * layout, including on an installed app.
 */
export function applyHeroGapScale(root: HTMLElement, scale: number | null): void {
  if (scale == null || scale >= 1) delete root.dataset.heroCompact
  else root.dataset.heroCompact = 'true'
  if (scale == null) root.style.removeProperty(HERO_GAP_SCALE_VAR)
  else root.style.setProperty(HERO_GAP_SCALE_VAR, scale.toFixed(4))
}

/**
 * Phone browser tab: the viewport is at most 480px wide and the page is not
 * an installed app. The flipped card centers its demo button either way,
 * including when the stack already fits at scale 1.
 */
export function shouldMarkHeroBrowserCard(phoneWidth: boolean, installed: boolean): boolean {
  return phoneWidth && !installed
}

/** Sets or clears `data-hero-browser-card` without touching the gap scale. */
export function applyHeroBrowserCard(root: HTMLElement, active: boolean): void {
  if (active) root.dataset.heroBrowserCard = 'true'
  else delete root.dataset.heroBrowserCard
}

/**
 * Frames after mount when a browser tab may still correct a short viewport upward.
 * A shorter height in that window is the toolbar, which must not move the pin.
 */
export const HERO_VIEWPORT_SETTLE_FRAMES = 8

/** Installed-app display modes. None of these have a collapsing browser toolbar. */
export const INSTALLED_DISPLAY_MODE_QUERIES = [
  '(display-mode: standalone)',
  '(display-mode: fullscreen)',
  '(display-mode: minimal-ui)',
] as const

/** Heights within this many pixels are the same viewport sample. */
export const HERO_VIEWPORT_AGREE_PX = 1

export interface ViewportSnapshot {
  width: number
  portrait: boolean
}

/**
 * A phone toolbar show/hide changes only the height. Refresh the locked
 * viewport when there is no previous sample, the width changes, or the
 * orientation changes.
 */
export function shouldUpdateHeroStableViewport(
  previous: ViewportSnapshot | null,
  next: ViewportSnapshot
): boolean {
  if (previous == null) return true
  if (Math.abs(next.width - previous.width) > 1) return true
  return next.portrait !== previous.portrait
}

export interface ViewportHeightSample {
  /** `100svh` in px. 0 when it could not be measured. */
  svh: number
  innerHeight: number
  /** `visualViewport.height`, or null when the visual viewport is unavailable. */
  visualHeight: number | null
}

/**
 * Smallest positive reading. Android Chrome's `100svh` can be taller than the
 * toolbar-shown viewport; `innerHeight` and `visualViewport.height` report
 * that shorter visible height at load.
 */
export function smallestVisibleHeightPx(
  svh: number,
  innerHeight: number,
  visualHeight: number | null | undefined
): number {
  const samples = [svh, innerHeight]
  if (visualHeight != null) samples.push(visualHeight)
  const positive = samples.filter(value => Number.isFinite(value) && value > 0)
  if (positive.length === 0) return 0
  return Math.min(...positive)
}

export function readViewportHeightSample(): ViewportHeightSample {
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:absolute;left:0;top:0;height:100svh;width:0;visibility:hidden;pointer-events:none;'
  document.documentElement.appendChild(probe)
  const svh = probe.getBoundingClientRect().height
  probe.remove()
  const visual = window.visualViewport?.height
  return {
    svh,
    innerHeight: window.innerHeight,
    visualHeight: visual == null || !Number.isFinite(visual) ? null : visual,
  }
}

/** Browser tab: min(100svh, innerHeight, visualViewport). That is the toolbar-shown height. */
export function browserVisibleHeightPx(sample: ViewportHeightSample): number {
  return smallestVisibleHeightPx(sample.svh, sample.innerHeight, sample.visualHeight)
}

/**
 * Installed app. There is no browser toolbar, but the first `innerHeight` /
 * `visualViewport` can still be short by about that toolbar until the status
 * bar layout settles, and `100svh` can stay short. The layout viewport is the
 * larger of `innerHeight` and `visualViewport`; a short `svh` must not win.
 */
export function installedVisibleHeightPx(sample: ViewportHeightSample): number {
  const samples: number[] = []
  if (Number.isFinite(sample.innerHeight) && sample.innerHeight > 0) {
    samples.push(sample.innerHeight)
  }
  if (sample.visualHeight != null && sample.visualHeight > 0) samples.push(sample.visualHeight)
  if (samples.length > 0) return Math.max(...samples)
  return Number.isFinite(sample.svh) && sample.svh > 0 ? sample.svh : 0
}

/** True when svh, innerHeight, and the visual viewport are the same height. */
export function viewportSamplesAgree(sample: ViewportHeightSample): boolean {
  const height = browserVisibleHeightPx(sample)
  if (!(height > 0)) return false
  const values = [sample.svh, sample.innerHeight]
  if (sample.visualHeight != null) values.push(sample.visualHeight)
  return values.every(
    value => Number.isFinite(value) && Math.abs(value - height) <= HERO_VIEWPORT_AGREE_PX
  )
}

export function matchesInstalledDisplay(
  match: (query: string) => boolean,
  navigatorStandalone = false
): boolean {
  if (navigatorStandalone) return true
  return INSTALLED_DISPLAY_MODE_QUERIES.some(query => match(query))
}

export function isInstalledDisplayMode(): boolean {
  if (typeof window === 'undefined') return false
  const nav = navigator as Navigator & { standalone?: boolean }
  return matchesInstalledDisplay(query => window.matchMedia(query).matches, nav.standalone === true)
}

const TEXT_ENTRY_SKIP_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'radio',
  'submit',
  'reset',
  'file',
  'image',
  'range',
  'color',
])

/** True while the keyboard is likely open on the composer or another text field. */
export function isHeroTextEntryFocused(active: EventTarget | null): boolean {
  if (!(active instanceof HTMLElement)) return false
  if (active.isContentEditable) return true
  if (active instanceof HTMLTextAreaElement) return true
  if (active instanceof HTMLInputElement) return !TEXT_ENTRY_SKIP_INPUT_TYPES.has(active.type)
  return false
}

export interface HeroPinDecisionInput {
  geometryChanged: boolean
  installed: boolean
  previousHeight: number
  nextHeight: number
  editableFocused: boolean
  /** Browser tab still on its first frames, before the toolbar can move. */
  browserSettling: boolean
  /** svh, innerHeight, and visualViewport report one height. */
  browserSamplesAgree: boolean
  /**
   * The viewport has left phone width since the last pin (a rotation through
   * landscape). The pin taken on the way back can be the hidden-address-bar
   * height, so a later shorter sample may shrink it.
   */
  browserShrinkAllowed?: boolean
}

/**
 * Whether to write a new phone-hero pin.
 *
 * A browser toolbar hide grows `innerHeight` and `visualViewport` while `100svh`
 * stays at the small viewport, so those samples disagree and the pin stays.
 * A real viewport change (or a standalone settle) moves the samples together.
 * Standalone has no toolbar: follow layout-height changes, including the
 * post-launch correction, but not a shrink while a text field is focused.
 *
 * The first frames may still correct a short browser sample upward. They must
 * not shrink it. WebKit can still be inside that window when a height-only
 * resize arrives, and adopting the shorter height is the toolbar show.
 *
 * A rotation through landscape is the exception. The portrait pin can be taken
 * while the address bar is hidden (every sample, including `100svh`, reports
 * the tall height). When the bar returns, the pin has to shrink to the visible
 * area. The caller drops that allowance once the shorter height's samples
 * agree, so a later toolbar show is refused again. A shrink while a text
 * field is focused is still the keyboard.
 */
export function shouldRefreshHeroPin(input: HeroPinDecisionInput): boolean {
  if (input.geometryChanged) return true
  if (!(input.nextHeight > 0)) return false
  if (Math.abs(input.nextHeight - input.previousHeight) <= HERO_VIEWPORT_AGREE_PX) return false
  if (input.installed) {
    if (input.editableFocused && input.nextHeight < input.previousHeight) return false
    return true
  }
  if (input.nextHeight < input.previousHeight) {
    if (input.editableFocused) return false
    return input.browserShrinkAllowed === true
  }
  if (input.browserSettling) return true
  return input.browserSamplesAgree
}

/** Visible height at sample time: min(100svh, innerHeight, visualViewport). */
export function readSmallViewportHeightPx(): number {
  const sample = readViewportHeightSample()
  return browserVisibleHeightPx(sample)
}
