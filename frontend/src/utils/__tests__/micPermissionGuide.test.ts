import { describe, expect, it } from 'vitest'

import {
  classifyMicFailure,
  collectMicClientSignals,
  isInstalledMicClient,
  listPlatformRecoveryGuides,
  micToastMessage,
  resolveMicPlatform,
  selectMicGuide,
  signalsFromReader,
  type MicClientSignals,
  type MicPlatformId,
} from '../micPermissionGuide'

const CHROME_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const EDGE_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'
const FIREFOX_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0'
const SAFARI_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15'
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const SAMSUNG =
  'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36'
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1'
const UNKNOWN =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) SomeBrowser/1.0'

function signals(overrides: Partial<MicClientSignals> = {}): MicClientSignals {
  return {
    userAgent: CHROME_WIN,
    platform: 'Win32',
    maxTouchPoints: 0,
    isSecureContext: true,
    hasMediaDevices: true,
    hasSpeechRecognition: true,
    displayModeStandalone: false,
    navigatorStandalone: false,
    ...overrides,
  }
}

function deniedText(client: MicClientSignals): string {
  return selectMicGuide('denied', client).steps.join(' ')
}

describe('mic permission detection', () => {
  it('reads standalone, window-controls-overlay, and iOS navigator.standalone', () => {
    const standalone = signalsFromReader({
      userAgent: CHROME_ANDROID,
      platform: 'Linux armv8l',
      maxTouchPoints: 5,
      isSecureContext: true,
      hasMediaDevices: true,
      hasSpeechRecognition: true,
      matchesDisplayMode: query => query === '(display-mode: standalone)',
      navigatorStandalone: false,
    })
    expect(standalone.displayModeStandalone).toBe(true)
    expect(isInstalledMicClient(standalone)).toBe(true)
    expect(resolveMicPlatform(standalone)).toBe('pwa-android')

    const overlay = signalsFromReader({
      userAgent: CHROME_WIN,
      platform: 'Win32',
      maxTouchPoints: 0,
      isSecureContext: true,
      hasMediaDevices: true,
      hasSpeechRecognition: true,
      matchesDisplayMode: query => query === '(display-mode: window-controls-overlay)',
      navigatorStandalone: false,
    })
    expect(overlay.displayModeStandalone).toBe(true)
    expect(resolveMicPlatform(overlay)).toBe('pwa-desktop')

    const iosHomeScreen = signalsFromReader({
      userAgent: IPHONE_SAFARI,
      platform: 'iPhone',
      maxTouchPoints: 5,
      isSecureContext: true,
      hasMediaDevices: true,
      hasSpeechRecognition: true,
      matchesDisplayMode: () => false,
      navigatorStandalone: true,
    })
    expect(iosHomeScreen.navigatorStandalone).toBe(true)
    expect(iosHomeScreen.displayModeStandalone).toBe(false)
    expect(resolveMicPlatform(iosHomeScreen)).toBe('pwa-ios')
  })

  it('collects live signals without throwing', () => {
    const live = collectMicClientSignals()
    expect(typeof live.userAgent).toBe('string')
    expect(typeof live.isSecureContext).toBe('boolean')
    expect(typeof live.hasMediaDevices).toBe('boolean')
    expect(typeof live.displayModeStandalone).toBe('boolean')
    expect(typeof live.navigatorStandalone).toBe('boolean')
  })

  it.each<[string, MicClientSignals, MicPlatformId]>([
    ['Chrome on a computer', signals(), 'chrome-edge-desktop'],
    ['Edge on a computer', signals({ userAgent: EDGE_WIN }), 'chrome-edge-desktop'],
    ['Firefox on a computer', signals({ userAgent: FIREFOX_WIN }), 'firefox-desktop'],
    ['Safari on a Mac', signals({ userAgent: SAFARI_MAC, platform: 'MacIntel' }), 'safari-macos'],
    ['Chrome on Android', signals({ userAgent: CHROME_ANDROID }), 'chrome-android'],
    ['Samsung Internet', signals({ userAgent: SAMSUNG }), 'samsung-internet'],
    ['Safari on iPhone', signals({ userAgent: IPHONE_SAFARI, platform: 'iPhone' }), 'ios-safari'],
    [
      'iPadOS Safari with a desktop user agent',
      signals({ userAgent: SAFARI_MAC, platform: 'MacIntel', maxTouchPoints: 5 }),
      'ios-safari',
    ],
    [
      'Chrome on iPhone',
      signals({ userAgent: IPHONE_CHROME, platform: 'iPhone' }),
      'ios-other-browser',
    ],
    [
      'installed Chrome on Android',
      signals({ userAgent: CHROME_ANDROID, displayModeStandalone: true }),
      'pwa-android',
    ],
    [
      'installed Samsung Internet',
      signals({ userAgent: SAMSUNG, displayModeStandalone: true }),
      'pwa-android',
    ],
    ['installed Chrome on a computer', signals({ displayModeStandalone: true }), 'pwa-desktop'],
    [
      'installed Edge on a computer',
      signals({ userAgent: EDGE_WIN, displayModeStandalone: true }),
      'pwa-desktop',
    ],
    [
      'Home Screen Safari',
      signals({ userAgent: IPHONE_SAFARI, platform: 'iPhone', navigatorStandalone: true }),
      'pwa-ios',
    ],
    ['an unknown browser', signals({ userAgent: UNKNOWN }), 'generic'],
  ])('resolves %s', (_label, client, platform) => {
    expect(resolveMicPlatform(client)).toBe(platform)
  })

  it('classifies secure, supported clients with no error as ready', () => {
    expect(classifyMicFailure({ signals: signals() })).toBeNull()
  })

  it('classifies an insecure page and a missing mediaDevices API as https', () => {
    expect(classifyMicFailure({ signals: signals({ isSecureContext: false }) })).toBe('insecure')
    expect(
      classifyMicFailure({
        signals: signals({ hasMediaDevices: false }),
        errorName: 'NotAllowedError',
      })
    ).toBe('insecure')
  })

  it('classifies a browser without speech recognition as unsupported', () => {
    expect(
      classifyMicFailure({
        signals: signals({ userAgent: FIREFOX_WIN, hasSpeechRecognition: false }),
      })
    ).toBe('unsupported')
  })

  it('classifies permission denial from the Permissions API and from NotAllowedError', () => {
    expect(classifyMicFailure({ signals: signals(), permissionState: 'denied' })).toBe('denied')
    expect(
      classifyMicFailure({
        signals: signals(),
        errorName: 'NotAllowedError',
        permissionState: 'prompt',
        speechError: 'not-allowed',
      })
    ).toBe('denied')
    expect(classifyMicFailure({ signals: signals(), speechError: 'service-not-allowed' })).toBe(
      'denied'
    )
  })

  it('classifies a missing microphone and a busy microphone separately', () => {
    expect(
      classifyMicFailure({
        signals: signals(),
        errorName: 'NotFoundError',
        speechError: 'audio-capture',
        permissionState: 'granted',
      })
    ).toBe('not-found')
    expect(
      classifyMicFailure({
        signals: signals(),
        errorName: 'NotReadableError',
        errorMessage: 'Could not start audio source',
        permissionState: 'granted',
      })
    ).toBe('in-use')
    expect(
      classifyMicFailure({
        signals: signals(),
        speechError: 'audio-capture',
        permissionState: 'granted',
      })
    ).toBe('in-use')
  })

  it('classifies a granted browser permission blocked by the operating system', () => {
    expect(
      classifyMicFailure({
        signals: signals(),
        errorName: 'NotAllowedError',
        errorMessage: 'Permission denied by system',
        permissionState: 'granted',
      })
    ).toBe('os-blocked')
    expect(
      classifyMicFailure({
        signals: signals(),
        errorName: 'NotReadableError',
        errorMessage: 'Permission denied by system',
        permissionState: 'granted',
      })
    ).toBe('os-blocked')
  })

  it('keeps no-speech and aborted out of the permission guide', () => {
    expect(classifyMicFailure({ signals: signals(), speechError: 'no-speech' })).toBe('no-speech')
    expect(classifyMicFailure({ signals: signals(), speechError: 'aborted' })).toBeNull()
    expect(micToastMessage('no-speech')).toBe('No speech detected. Please try again.')
    expect(micToastMessage('other', 'network')).toBe('Speech recognition error: network')
  })
})

describe('mic permission message selection', () => {
  it('gives Chrome and Edge on a computer the site settings path', () => {
    for (const client of [signals(), signals({ userAgent: EDGE_WIN })]) {
      const guide = selectMicGuide('denied', client)
      expect(guide.platform).toBe('chrome-edge-desktop')
      expect(guide.showOtherDevices).toBe(true)
      expect(deniedText(client)).toContain('site settings icon to the left of the address')
      expect(deniedText(client)).toContain('Microphone')
      expect(deniedText(client)).toContain('Allow')
      expect(deniedText(client)).toContain('Reload this page')
    }
  })

  it('gives Firefox the lock icon and Use the Microphone', () => {
    const text = deniedText(signals({ userAgent: FIREFOX_WIN }))
    expect(text).toContain('lock icon to the left of the address')
    expect(text).toContain('Use the Microphone')
    expect(text).toContain('Connection secure')
    expect(text).toContain('Permissions')
  })

  it('gives Safari on a Mac Website Settings and Settings for This Website', () => {
    const text = deniedText(signals({ userAgent: SAFARI_MAC, platform: 'MacIntel' }))
    expect(text).toContain('Website Settings')
    expect(text).toContain('Settings for This Website')
    expect(text).toContain('Safari')
    expect(text).toContain('Microphone')
    expect(text).toContain('Allow')
  })

  it('gives Chrome on Android the tune icon, then Permissions, then Microphone', () => {
    const text = deniedText(signals({ userAgent: CHROME_ANDROID }))
    expect(text).toContain('tune icon to the left of the address')
    expect(text).toContain('Permissions')
    expect(text).toContain('Microphone')
    expect(text).toContain('Allow')
  })

  it('gives Samsung Internet the lock icon and Site permissions', () => {
    const text = deniedText(signals({ userAgent: SAMSUNG }))
    expect(text).toContain('lock icon')
    expect(text).toContain('Privacy info')
    expect(text).toContain('Sites and downloads')
    expect(text).toContain('Site permissions')
    expect(text).toContain('Microphone')
  })

  it('gives iOS Safari the aA menu and Settings > Apps > Safari > Microphone', () => {
    const text = deniedText(signals({ userAgent: IPHONE_SAFARI, platform: 'iPhone' }))
    expect(text).toContain('aA')
    expect(text).toContain('Website Settings')
    expect(text).toContain('Microphone')
    expect(text).toContain('Settings')
    expect(text).toContain('Safari')
  })

  it('gives an installed Android app App info, and Chrome when the system mic is off', () => {
    const text = deniedText(signals({ userAgent: CHROME_ANDROID, displayModeStandalone: true }))
    expect(text).toContain("Press and hold this app's icon")
    expect(text).toContain('App info')
    expect(text).toContain('Permissions')
    expect(text).toContain('Microphone')
    expect(text).toContain('Allow')
    expect(text).toContain('Settings')
    expect(text).toContain('Apps')
    expect(text).toContain('Chrome')
    expect(text).not.toContain('address bar')
  })

  it('gives an installed desktop app the window menu, App info, and Settings', () => {
    const text = deniedText(signals({ displayModeStandalone: true }))
    expect(text).toContain('More')
    expect(text).toContain('Settings and more')
    expect(text).toContain('App info')
    expect(text).toContain('Settings')
    expect(text).toContain('App settings')
    expect(text).toContain('Microphone')
    expect(text).not.toContain('address bar')
  })

  it('does not send an installed iPhone app to the address bar first', () => {
    const guide = selectMicGuide(
      'denied',
      signals({ userAgent: IPHONE_SAFARI, platform: 'iPhone', navigatorStandalone: true })
    )
    expect(guide.steps[0]).not.toContain('aA')
    expect(guide.steps[0]).toContain('no address bar')
    expect(guide.steps.join(' ')).toContain('Settings')
    expect(guide.steps.join(' ')).toContain('Safari')
    expect(guide.steps.join(' ')).toContain('Microphone')
    expect(guide.steps.join(' ')).toContain('Privacy & Security')
  })

  it('gives Chrome on iPhone the iOS Chrome microphone setting', () => {
    const text = deniedText(signals({ userAgent: IPHONE_CHROME, platform: 'iPhone' }))
    expect(text).toContain('Settings')
    expect(text).toContain('Chrome')
    expect(text).toContain('Microphone')
    expect(text).not.toContain('aA')
  })

  it('gives an unknown browser a generic path', () => {
    const guide = selectMicGuide('denied', signals({ userAgent: UNKNOWN }))
    expect(guide.platform).toBe('generic')
    expect(guide.steps.join(' ')).toContain('Microphone')
    expect(guide.steps.join(' ')).toContain('Allow')
  })

  it('lists every platform in the other-device guide', () => {
    const guides = listPlatformRecoveryGuides()
    expect(guides.map(guide => guide.platform)).toEqual([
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
    ])
    for (const guide of guides) {
      expect(guide.kind).toBe('denied')
      expect(guide.steps.length).toBeGreaterThan(0)
      expect(guide.platformLabel.length).toBeGreaterThan(0)
    }
  })

  it('describes Windows and macOS privacy settings when the system blocks an allowed mic', () => {
    const windows = selectMicGuide('os-blocked', signals())
    expect(windows.summary).toContain('operating system is blocking')
    expect(windows.steps.join(' ')).toContain('Privacy & security')
    expect(windows.steps.join(' ')).toContain('Let desktop apps access your microphone')
    expect(windows.showOtherDevices).toBe(true)

    const mac = selectMicGuide(
      'os-blocked',
      signals({ userAgent: SAFARI_MAC, platform: 'MacIntel' })
    )
    expect(mac.steps.join(' ')).toContain('System Settings')
    expect(mac.steps.join(' ')).toContain('Privacy & Security')
    expect(mac.steps.join(' ')).toContain('Microphone')
  })

  it('selects the non-permission messages without address-bar instructions', () => {
    const missing = selectMicGuide('not-found', signals())
    expect(missing.title).toBe('No microphone found')
    expect(missing.showOtherDevices).toBe(false)
    expect(missing.steps.join(' ')).not.toContain('address')
    expect(missing.steps.join(' ')).toContain('Tap Try again.')

    const busy = selectMicGuide('in-use', signals())
    expect(busy.title).toBe('Microphone is in use')
    expect(busy.steps.join(' ')).toContain('Close other apps')
    expect(busy.steps.join(' ')).toContain('Tap Try again.')

    const insecure = selectMicGuide('insecure', signals({ isSecureContext: false }))
    expect(insecure.title).toBe('Open this page over https')
    expect(insecure.summary).toContain('https')
    expect(insecure.steps).toEqual([
      'Look at the address. It needs to start with https://.',
      'If the address starts with http://, change it to https:// and load the page again.',
      'Tap the microphone button again after the page loads over https.',
    ])
    expect(insecure.steps.join(' ')).not.toMatch(/try again/i)

    const unsupported = selectMicGuide(
      'unsupported',
      signals({ userAgent: FIREFOX_WIN, hasSpeechRecognition: false })
    )
    expect(unsupported.summary).toContain('Chrome, Edge, or Safari')
  })
})
