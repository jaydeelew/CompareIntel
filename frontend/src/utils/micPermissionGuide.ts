/**
 * Microphone permission guidance.
 *
 * Menu names follow current vendor documentation:
 * - Chrome desktop site settings: support.google.com/chrome/answer/114662
 *   (View site information to the left of the address; Microphone → Allow)
 * - Installed Chrome app: support.google.com/chrome/answer/9658361
 *   (app window More → App info → Settings)
 * - Edge installed app: Microsoft Learn "Use Progressive Web Apps in Microsoft Edge"
 *   (Settings and more → App info menu → App settings)
 * - Firefox: lock icon, "Use the Microphone", Connection secure → More information → Permissions
 * - Safari on Mac: Apple Safari User Guide, "Customize settings for each website"
 *   (Page menu → Website Settings → Microphone; Safari → Settings → Websites → Microphone).
 *   Some versions label the same panel Settings for This Website.
 * - iPhone Safari: Apple iPhone User Guide (aA / Page menu → Website Settings;
 *   Settings → Apps → Safari → Microphone)
 * - Samsung Internet: lock icon → Privacy info; menu → Settings → Sites and downloads →
 *   Site permissions → Microphone
 * - Windows: Settings → Privacy & security → Microphone (Microsoft Support)
 * - macOS: Apple menu → System Settings → Privacy & Security → Microphone
 */

export type MicIssueKind =
  | 'denied'
  | 'not-found'
  | 'in-use'
  | 'insecure'
  | 'unsupported'
  | 'os-blocked'
  | 'no-speech'
  | 'other'

export type MicPlatformId =
  | 'chrome-edge-desktop'
  | 'firefox-desktop'
  | 'safari-macos'
  | 'chrome-android'
  | 'samsung-internet'
  | 'ios-safari'
  | 'pwa-android'
  | 'pwa-desktop'
  | 'pwa-ios'
  | 'ios-other-browser'
  | 'generic'

export type MicOsName = 'windows' | 'macos' | 'ios' | 'android' | 'other'

export type MicPermissionState = 'granted' | 'denied' | 'prompt' | 'unknown'

export interface MicClientSignals {
  userAgent: string
  platform: string
  maxTouchPoints: number
  isSecureContext: boolean
  hasMediaDevices: boolean
  hasSpeechRecognition: boolean
  /**
   * True when an installed-app display mode matches: standalone, fullscreen,
   * minimal-ui, or window-controls-overlay. Desktop installed apps can report
   * window-controls-overlay instead of standalone; none of these have the
   * browser address bar the old toast described.
   */
  displayModeStandalone: boolean
  /** iOS `navigator.standalone`, set for a site added to the Home Screen. */
  navigatorStandalone: boolean
}

export interface MicSignalReader {
  userAgent: string
  platform: string
  maxTouchPoints: number
  isSecureContext: boolean
  hasMediaDevices: boolean
  hasSpeechRecognition: boolean
  matchesDisplayMode: (query: string) => boolean
  navigatorStandalone: boolean
}

export interface MicFailureInput {
  signals: Pick<MicClientSignals, 'isSecureContext' | 'hasMediaDevices' | 'hasSpeechRecognition'>
  errorName?: string | null
  errorMessage?: string | null
  speechError?: string | null
  permissionState?: MicPermissionState | null
}

export interface MicGuide {
  kind: MicIssueKind
  platform: MicPlatformId
  platformLabel: string
  title: string
  summary: string
  steps: readonly string[]
  showOtherDevices: boolean
}

const INSTALLED_DISPLAY_QUERIES = [
  '(display-mode: standalone)',
  '(display-mode: fullscreen)',
  '(display-mode: minimal-ui)',
  '(display-mode: window-controls-overlay)',
] as const

export const MIC_PLATFORM_LABELS: Record<MicPlatformId, string> = {
  'chrome-edge-desktop': 'Chrome or Edge on a computer',
  'firefox-desktop': 'Firefox on a computer',
  'safari-macos': 'Safari on a Mac',
  'chrome-android': 'Chrome on Android',
  'samsung-internet': 'Samsung Internet',
  'ios-safari': 'Safari on iPhone or iPad',
  'pwa-android': 'Installed app on Android',
  'pwa-desktop': 'Installed app on a computer',
  'pwa-ios': 'Installed app on iPhone or iPad',
  'ios-other-browser': 'Chrome, Edge, or Firefox on iPhone or iPad',
  generic: 'Another browser',
}

const PLATFORM_ORDER: readonly MicPlatformId[] = [
  'chrome-edge-desktop',
  'firefox-desktop',
  'safari-macos',
  'chrome-android',
  'samsung-internet',
  'ios-safari',
  'pwa-android',
  'pwa-desktop',
  'pwa-ios',
  'ios-other-browser',
  'generic',
]

type BrowserFamily = 'samsung' | 'edge' | 'chrome' | 'firefox' | 'safari' | 'other'

function browserFamily(userAgent: string): BrowserFamily {
  if (/SamsungBrowser/i.test(userAgent)) return 'samsung'
  if (/EdgA\/|Edg\/|EdgiOS/i.test(userAgent)) return 'edge'
  if (/OPR\/|Opera/i.test(userAgent)) return 'other'
  if (/CriOS/i.test(userAgent)) return 'chrome'
  if (/FxiOS|Firefox/i.test(userAgent)) return 'firefox'
  if (/Chrome\/|Chromium/i.test(userAgent)) return 'chrome'
  if (/Safari/i.test(userAgent)) return 'safari'
  return 'other'
}

export function isIosClient(
  signals: Pick<MicClientSignals, 'userAgent' | 'platform' | 'maxTouchPoints'>
): boolean {
  if (/iPhone|iPad|iPod/i.test(signals.userAgent)) return true
  // iPadOS 13+ reports a desktop Macintosh UA. A touch Mac is an iPad.
  return signals.platform === 'MacIntel' && signals.maxTouchPoints > 1
}

export function isInstalledMicClient(
  signals: Pick<MicClientSignals, 'displayModeStandalone' | 'navigatorStandalone'>
): boolean {
  return signals.displayModeStandalone || signals.navigatorStandalone
}

export function resolveMicOs(signals: MicClientSignals): MicOsName {
  if (isIosClient(signals)) return 'ios'
  if (/Android/i.test(signals.userAgent)) return 'android'
  if (/Windows/i.test(signals.userAgent)) return 'windows'
  if (/Macintosh|Mac OS X/i.test(signals.userAgent)) return 'macos'
  return 'other'
}

export function resolveMicPlatform(signals: MicClientSignals): MicPlatformId {
  const installed = isInstalledMicClient(signals)
  const ios = isIosClient(signals)
  const android = /Android/i.test(signals.userAgent)
  const family = browserFamily(signals.userAgent)

  if (installed) {
    if (ios) return 'pwa-ios'
    if (android) return 'pwa-android'
    if (family === 'chrome' || family === 'edge') return 'pwa-desktop'
    return 'generic'
  }

  if (family === 'samsung') return 'samsung-internet'
  if (ios && family === 'safari') return 'ios-safari'
  if (ios && (family === 'chrome' || family === 'edge' || family === 'firefox')) {
    return 'ios-other-browser'
  }
  if (android && family === 'chrome') return 'chrome-android'
  if (!ios && !android && (family === 'chrome' || family === 'edge')) return 'chrome-edge-desktop'
  if (!ios && !android && family === 'firefox') return 'firefox-desktop'
  if (!ios && !android && family === 'safari') return 'safari-macos'
  return 'generic'
}

function iosBrowserName(userAgent: string): string {
  const family = browserFamily(userAgent)
  if (family === 'edge') return 'Edge'
  if (family === 'firefox') return 'Firefox'
  if (family === 'chrome') return 'Chrome'
  return 'your browser'
}

function systemBrowserName(signals: MicClientSignals): string {
  const family = browserFamily(signals.userAgent)
  if (family === 'samsung') return 'Samsung Internet'
  if (family === 'edge') return 'Edge'
  if (family === 'firefox') return 'Firefox'
  if (family === 'safari') return 'Safari'
  if (family === 'chrome') return 'Chrome'
  return 'your browser'
}

const CHROME_EDGE_DESKTOP_STEPS = [
  'Click the site settings icon to the left of the address.',
  'Next to Microphone, choose Allow. If you only see Site settings, open Site settings, then set Microphone to Allow.',
  'Reload this page.',
] as const

const FIREFOX_DESKTOP_STEPS = [
  'Click the lock icon to the left of the address.',
  'Next to Use the Microphone, clear Blocked or Blocked Temporarily.',
  'If you need the full list, select Connection secure, then More information, open Permissions, and set Use the Microphone to Allow.',
  'Reload this page.',
] as const

const SAFARI_MAC_STEPS = [
  'Click the Page menu on the left side of the address field, then choose Website Settings. In the Safari menu, the same panel can be named Settings for This Website.',
  'Set Microphone to Allow.',
  'If Microphone is not listed there, choose Safari, then Settings, click Websites, click Microphone, and set this site to Allow.',
  'Reload this page.',
] as const

const CHROME_ANDROID_STEPS = [
  'Tap the tune icon to the left of the address.',
  'Tap Permissions.',
  'Tap Microphone, then Allow.',
  'Reload this page.',
] as const

const SAMSUNG_STEPS = [
  'Tap the lock icon to the left of the address.',
  'In Privacy info, turn Microphone on.',
  'If Microphone is not listed, open the menu, then Settings, then Sites and downloads, then Site permissions, then Microphone, and allow this site.',
  'Reload this page.',
] as const

const IOS_SAFARI_STEPS = [
  'Tap aA on the left of the address bar.',
  'Tap Website Settings.',
  'Tap Microphone, then Allow.',
  'If every site is blocked, open Settings, tap Apps, tap Safari, tap Microphone, and choose Ask or Allow. On older iOS, Safari is listed directly in Settings.',
  'Reload this page.',
] as const

const PWA_ANDROID_STEPS = [
  "Press and hold this app's icon.",
  'Tap App info.',
  'Tap Permissions.',
  'Tap Microphone, then Allow.',
  'If the phone blocks the microphone for the browser, open Settings, tap Apps, tap Chrome, tap Permissions, tap Microphone, and choose Allow only while using the app. If you use Edge or Samsung Internet, choose that app instead of Chrome.',
  'Open this app again and tap Try again.',
] as const

const PWA_DESKTOP_STEPS = [
  'Open the menu at the top of this app window. In Chrome it is labeled More. In Edge it is labeled Settings and more.',
  'Select App info, then Settings. In Edge, choose App settings.',
  'Set Microphone to Allow.',
  'Come back to this app and tap Try again.',
] as const

const PWA_IOS_SAFARI_STEPS = [
  'This installed app has no address bar. Open Settings, tap Apps, tap Safari, tap Microphone, and choose Ask or Allow. On older iOS, Safari is listed directly in Settings.',
  'To allow only this site, open it in Safari, tap aA, tap Website Settings, tap Microphone, then Allow.',
  'If Safari is blocked by the system, open Settings, tap Privacy & Security, tap Microphone, and turn Safari on.',
  'Return to this app and tap Try again.',
] as const

const GENERIC_STEPS = [
  "Open this site's settings in your browser. Use the lock, tune, or info icon beside the address, or the browser menu, then the site permissions page.",
  'Find Microphone and set it to Allow.',
  'If you installed this site as an app, open its menu or press and hold its icon, then App info, then Permissions, then Microphone, and choose Allow.',
  'On your phone or computer, allow the microphone for the browser in the system privacy settings.',
  'Reload this page and tap Try again.',
] as const

const WINDOWS_OS_STEPS = [
  'Select Start, then Settings, then Privacy & security, then Microphone.',
  'Turn on Microphone access.',
  'Turn on Let apps access your microphone.',
  'Turn on Let desktop apps access your microphone.',
  'Come back to this page and tap Try again.',
] as const

const MAC_OS_STEPS = [
  'Open the Apple menu, then System Settings.',
  'Click Privacy & Security, then Microphone.',
  'Turn on the switch for your browser.',
  'Quit the browser, open it again, and tap Try again.',
] as const

const OTHER_OS_STEPS = [
  'On Windows, select Start, then Settings, then Privacy & security, then Microphone. Turn on Microphone access, Let apps access your microphone, and Let desktop apps access your microphone.',
  'On a Mac, open the Apple menu, then System Settings, then Privacy & Security, then Microphone, and turn on your browser.',
  'Come back to this page and tap Try again.',
] as const

function iosOtherBrowserSteps(userAgent: string): readonly string[] {
  const name = iosBrowserName(userAgent)
  return [
    `Open Settings, tap Apps, tap ${name}, tap Microphone, and turn it on. If you use a different browser on this iPhone or iPad, choose Chrome, Edge, or Firefox instead.`,
    'Return to this page and tap Try again.',
  ]
}

function pwaIosSteps(userAgent: string): readonly string[] {
  const family = browserFamily(userAgent)
  if (family === 'chrome' || family === 'edge' || family === 'firefox') {
    const name = iosBrowserName(userAgent)
    return [
      `This installed app has no address bar. Open Settings, tap Apps, tap ${name}, tap Microphone, and turn it on.`,
      'Return to this app and tap Try again.',
    ]
  }
  return PWA_IOS_SAFARI_STEPS
}

function deniedSteps(platform: MicPlatformId, signals: MicClientSignals): readonly string[] {
  switch (platform) {
    case 'chrome-edge-desktop':
      return CHROME_EDGE_DESKTOP_STEPS
    case 'firefox-desktop':
      return FIREFOX_DESKTOP_STEPS
    case 'safari-macos':
      return SAFARI_MAC_STEPS
    case 'chrome-android':
      return CHROME_ANDROID_STEPS
    case 'samsung-internet':
      return SAMSUNG_STEPS
    case 'ios-safari':
      return IOS_SAFARI_STEPS
    case 'pwa-android':
      return PWA_ANDROID_STEPS
    case 'pwa-desktop':
      return PWA_DESKTOP_STEPS
    case 'pwa-ios':
      return pwaIosSteps(signals.userAgent)
    case 'ios-other-browser':
      return iosOtherBrowserSteps(signals.userAgent)
    case 'generic':
      return GENERIC_STEPS
  }
}

function osBlockedSteps(signals: MicClientSignals): readonly string[] {
  const app = systemBrowserName(signals)
  switch (resolveMicOs(signals)) {
    case 'windows':
      return WINDOWS_OS_STEPS
    case 'macos':
      return MAC_OS_STEPS
    case 'android':
      return [
        `Open Settings, tap Apps, tap ${app}, tap Permissions, tap Microphone.`,
        'Choose Allow only while using the app.',
        'Come back to this page and tap Try again.',
      ]
    case 'ios':
      return [
        `Open Settings, tap Privacy & Security, tap Microphone, and turn on ${app}.`,
        `Open Settings, tap Apps, tap ${app}, tap Microphone, and choose Ask or Allow. On older iOS, ${app} may be listed directly in Settings.`,
        'Come back to this page and tap Try again.',
      ]
    default:
      return OTHER_OS_STEPS
  }
}

function baseGuide(
  kind: MicIssueKind,
  signals: MicClientSignals,
  title: string,
  summary: string,
  steps: readonly string[],
  showOtherDevices: boolean
): MicGuide {
  const platform = resolveMicPlatform(signals)
  return {
    kind,
    platform,
    platformLabel: MIC_PLATFORM_LABELS[platform],
    title,
    summary,
    steps,
    showOtherDevices,
  }
}

export function selectMicGuide(kind: MicIssueKind, signals: MicClientSignals): MicGuide {
  switch (kind) {
    case 'denied':
      return baseGuide(
        kind,
        signals,
        'Microphone is blocked',
        'This site cannot use the microphone until you allow it.',
        deniedSteps(resolveMicPlatform(signals), signals),
        true
      )
    case 'os-blocked':
      return baseGuide(
        kind,
        signals,
        'The system is blocking the microphone',
        'The browser allows this site to use the microphone, but the operating system is blocking it.',
        osBlockedSteps(signals),
        true
      )
    case 'not-found':
      return baseGuide(
        kind,
        signals,
        'No microphone found',
        'The browser cannot find a microphone to use.',
        [
          'Connect a microphone, or check that the built-in microphone is available.',
          'In the system sound settings, choose that microphone as the input.',
          'Tap Try again.',
        ],
        false
      )
    case 'in-use':
      return baseGuide(
        kind,
        signals,
        'Microphone is in use',
        'Another app is using the microphone, so this page cannot start it.',
        [
          'Close other apps that are using the microphone, such as a call, meeting, or recording.',
          'Tap Try again.',
        ],
        false
      )
    case 'insecure':
      return baseGuide(
        kind,
        signals,
        'Open this page over https',
        'The microphone only works when the page is opened over https.',
        [
          'Look at the address. It needs to start with https://.',
          'If the address starts with http://, change it to https:// and load the page again.',
          'Tap the microphone button again after the page loads over https.',
        ],
        false
      )
    case 'unsupported':
      return baseGuide(
        kind,
        signals,
        'This browser cannot use voice input',
        'Voice input needs Chrome, Edge, or Safari.',
        ['Open this site in Chrome, Edge, or Safari.', 'Tap the microphone button again.'],
        false
      )
    case 'no-speech':
      return baseGuide(
        kind,
        signals,
        'No speech detected',
        'No speech was detected.',
        ['Tap Try again and speak after the microphone starts.'],
        false
      )
    case 'other':
      return baseGuide(
        kind,
        signals,
        'Voice input failed',
        'Voice input could not start.',
        ['Tap Try again.'],
        false
      )
  }
}

const EXAMPLE_USER_AGENTS: Record<MicPlatformId, string> = {
  'chrome-edge-desktop':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'firefox-desktop':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
  'safari-macos':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
  'chrome-android':
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  'samsung-internet':
    'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
  'ios-safari':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
  'pwa-android':
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  'pwa-desktop':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'pwa-ios':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
  'ios-other-browser':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  generic: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) SomeBrowser/1.0',
}

function exampleSignals(platform: MicPlatformId): MicClientSignals {
  const installed =
    platform === 'pwa-android' || platform === 'pwa-desktop' || platform === 'pwa-ios'
  return {
    userAgent: EXAMPLE_USER_AGENTS[platform],
    platform: platform === 'safari-macos' ? 'MacIntel' : 'Win32',
    maxTouchPoints: 0,
    isSecureContext: true,
    hasMediaDevices: true,
    hasSpeechRecognition: true,
    displayModeStandalone: installed,
    navigatorStandalone: platform === 'pwa-ios',
  }
}

/** Denied-path steps for every platform, for the "another device" expander. */
export function listPlatformRecoveryGuides(): MicGuide[] {
  return PLATFORM_ORDER.map(platform => selectMicGuide('denied', exampleSignals(platform)))
}

export function micToastMessage(kind: 'no-speech' | 'other', speechError?: string | null): string {
  if (kind === 'no-speech') return 'No speech detected. Please try again.'
  if (
    speechError &&
    speechError !== 'not-allowed' &&
    speechError !== 'service-not-allowed' &&
    speechError !== 'audio-capture' &&
    speechError !== 'aborted' &&
    speechError !== 'no-speech'
  ) {
    return `Speech recognition error: ${speechError}`
  }
  return 'Could not access the microphone. Please try again.'
}

/**
 * Map a microphone failure to a guide kind.
 * Returns null when nothing is wrong and listening can start.
 */
export function classifyMicFailure(input: MicFailureInput): MicIssueKind | null {
  const { signals } = input
  const errorName = input.errorName ?? null
  const speechError = input.speechError ?? null
  const permissionState = input.permissionState ?? null
  const message = (input.errorMessage ?? '').toLowerCase()

  if (speechError === 'aborted') return null
  if (speechError === 'no-speech') return 'no-speech'

  if (!signals.isSecureContext || !signals.hasMediaDevices) return 'insecure'

  if (
    errorName === 'NotFoundError' ||
    errorName === 'DevicesNotFoundError' ||
    errorName === 'OverconstrainedError'
  ) {
    return 'not-found'
  }

  const systemBlocked = /denied by system/.test(message)
  const granted = permissionState === 'granted'

  if (errorName === 'NotReadableError' || errorName === 'TrackStartError') {
    if ((granted || permissionState === 'unknown') && systemBlocked) return 'os-blocked'
    return 'in-use'
  }

  if (errorName === 'NotAllowedError' || errorName === 'PermissionDeniedError') {
    if (granted || systemBlocked) return 'os-blocked'
    return 'denied'
  }

  if (errorName === 'SecurityError') return 'denied'
  if (permissionState === 'denied') return 'denied'

  if (speechError === 'audio-capture') {
    return granted ? 'in-use' : 'not-found'
  }

  if (speechError === 'not-allowed' || speechError === 'service-not-allowed') {
    return 'denied'
  }

  if (errorName === 'AbortError') return 'other'

  if (!signals.hasSpeechRecognition && !errorName && !speechError) return 'unsupported'

  if (errorName || speechError) return 'other'

  return null
}

export function signalsFromReader(reader: MicSignalReader): MicClientSignals {
  const displayModeStandalone = INSTALLED_DISPLAY_QUERIES.some(query =>
    reader.matchesDisplayMode(query)
  )
  return {
    userAgent: reader.userAgent,
    platform: reader.platform,
    maxTouchPoints: reader.maxTouchPoints,
    isSecureContext: reader.isSecureContext,
    hasMediaDevices: reader.hasMediaDevices,
    hasSpeechRecognition: reader.hasSpeechRecognition,
    displayModeStandalone,
    navigatorStandalone: reader.navigatorStandalone,
  }
}

function readLiveMicReader(): MicSignalReader {
  const hasWindow = typeof window !== 'undefined'
  const nav = (typeof navigator !== 'undefined' ? navigator : undefined) as
    (Navigator & { standalone?: boolean }) | undefined
  return {
    userAgent: nav?.userAgent ?? '',
    platform: nav?.platform ?? '',
    maxTouchPoints: nav?.maxTouchPoints ?? 0,
    isSecureContext: hasWindow ? window.isSecureContext === true : false,
    hasMediaDevices: typeof nav?.mediaDevices?.getUserMedia === 'function',
    hasSpeechRecognition:
      hasWindow && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window),
    matchesDisplayMode: query => {
      if (!hasWindow || typeof window.matchMedia !== 'function') return false
      try {
        return window.matchMedia(query).matches
      } catch {
        return false
      }
    },
    navigatorStandalone: nav?.standalone === true,
  }
}

export function collectMicClientSignals(): MicClientSignals {
  return signalsFromReader(readLiveMicReader())
}
