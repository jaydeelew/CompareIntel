/**
 * Custom hook for Chromium-based browser speech recognition
 *
 * Uses native Web Speech API (Chrome/Edge/Safari)
 * Only supports browsers with native Web Speech API support
 *
 * Mobile: Stock/vanilla - non-continuous, just final results
 * Desktop: Custom handling with continuous mode for pause/resume
 *
 * Microphone failures open a guide (see micPermissionGuide) instead of a
 * one-line toast. Recognition still starts inside the click so the browser
 * keeps the user gesture.
 *
 * @example
 * ```typescript
 * const { isListening, isSupported, startListening, stopListening, error } =
 *   useSpeechRecognition((transcript, isFinal) => {
 *     setInput(baseInput + ' ' + transcript)
 *   })
 * ```
 */

import { useState, useRef, useCallback, useEffect } from 'react'

import {
  classifyMicFailure,
  collectMicClientSignals,
  micToastMessage,
  selectMicGuide,
  type MicClientSignals,
  type MicGuide,
  type MicIssueKind,
  type MicPermissionState,
} from '../utils/micPermissionGuide'

export interface UseSpeechRecognitionReturn {
  /** Whether speech recognition is currently active */
  isListening: boolean
  /** Whether speech recognition is supported in this browser */
  isSupported: boolean
  /** Start listening for speech */
  startListening: () => void
  /** Stop listening for speech */
  stopListening: () => void
  /** Short error message for a toast. Permission problems use `micGuide`. */
  error: string | null
  /** Structured microphone help, or null when no panel should show. */
  micGuide: MicGuide | null
  /** True while a denied session is being requested again. */
  micGuideBusy: boolean
  /** Close the microphone help panel. */
  dismissMicGuide: () => void
  /** Browser support type: 'native' (Web Speech API) or 'none' */
  browserSupport: 'native' | 'none'
  /** Whether running on mobile */
  isMobile: boolean
}

function isMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false
  }
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)
}

async function queryMicrophonePermission(): Promise<MicPermissionState> {
  try {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) return 'unknown'
    const status = await navigator.permissions.query({
      name: 'microphone' as PermissionName,
    })
    if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
      return status.state
    }
    return 'unknown'
  } catch {
    return 'unknown'
  }
}

async function probeMicrophone(): Promise<{
  errorName: string | null
  errorMessage: string | null
}> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    for (const track of stream.getTracks()) track.stop()
    return { errorName: null, errorMessage: null }
  } catch (err) {
    const errorName =
      err && typeof err === 'object' && 'name' in err && typeof err.name === 'string'
        ? err.name
        : null
    const errorMessage = err instanceof Error ? err.message : null
    return { errorName, errorMessage }
  }
}

export function useSpeechRecognition(
  onResult: (transcript: string, isFinal: boolean) => void
): UseSpeechRecognitionReturn {
  const [isListening, setIsListening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [micGuide, setMicGuide] = useState<MicGuide | null>(null)
  const [micGuideBusy, setMicGuideBusy] = useState(false)
  const recognitionRef = useRef<SpeechRecognition | null>(null)
  const requestIdRef = useRef(0)
  const dismissedRef = useRef(false)
  const mountedRef = useRef(true)
  const isMobile = isMobileDevice()

  const hasNativeSupport =
    typeof window !== 'undefined' &&
    ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)

  const browserSupport: 'native' | 'none' = hasNativeSupport ? 'native' : 'none'
  const isSupported = hasNativeSupport

  const showFailure = useCallback(
    (kind: MicIssueKind | null, client: MicClientSignals, speechError?: string | null) => {
      if (!mountedRef.current) return
      if (dismissedRef.current || kind === null) {
        setMicGuideBusy(false)
        return
      }
      if (kind === 'no-speech' || kind === 'other') {
        setMicGuide(null)
        setMicGuideBusy(false)
        setError(micToastMessage(kind, speechError))
        return
      }
      setError(null)
      setMicGuide(selectMicGuide(kind, client))
      setMicGuideBusy(false)
    },
    []
  )

  const dismissMicGuide = useCallback(() => {
    dismissedRef.current = true
    setMicGuide(null)
    setMicGuideBusy(false)
  }, [])

  const startListening = useCallback(() => {
    const requestId = ++requestIdRef.current
    dismissedRef.current = false
    setError(null)

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onerror = null
        recognitionRef.current.onend = null
        recognitionRef.current.onstart = null
        recognitionRef.current.abort()
      } catch {
        // Ignore errors when cancelling a previous session.
      }
      recognitionRef.current = null
    }
    setIsListening(false)

    const signals = collectMicClientSignals()
    const early = classifyMicFailure({ signals })
    if (early === 'insecure' || early === 'unsupported') {
      showFailure(early, signals)
      return
    }

    setMicGuideBusy(true)

    try {
      const SpeechRecognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition
      const recognition = new SpeechRecognitionAPI()

      if (isMobile) {
        recognition.continuous = false
        recognition.interimResults = true
      } else {
        recognition.continuous = true
        recognition.interimResults = true
      }
      recognition.lang = 'en-US'

      recognition.onstart = () => {
        if (requestId !== requestIdRef.current) return
        setIsListening(true)
        setError(null)
        setMicGuide(null)
        setMicGuideBusy(false)
      }

      if (isMobile) {
        recognition.onresult = event => {
          const result = event.results[event.results.length - 1]
          const transcript = result[0].transcript
          const isFinal = result.isFinal

          if (transcript.trim()) {
            onResult(transcript.trim(), isFinal)
          }
        }
      } else {
        recognition.onresult = event => {
          let finalTranscript = ''
          let interimTranscript = ''

          for (let i = 0; i < event.results.length; i++) {
            const transcript = event.results[i][0].transcript

            if (event.results[i].isFinal) {
              finalTranscript += transcript
            } else {
              interimTranscript += transcript
            }
          }

          const fullTranscript = (finalTranscript + interimTranscript).trim()
          const isAllFinal = interimTranscript === '' && finalTranscript !== ''

          if (fullTranscript) {
            onResult(fullTranscript, isAllFinal)
          }
        }
      }

      recognition.onerror = event => {
        if (requestId !== requestIdRef.current) return
        const speechError = event.error
        if (speechError === 'aborted') return
        setIsListening(false)

        if (speechError === 'no-speech') {
          showFailure('no-speech', collectMicClientSignals(), speechError)
          return
        }

        if (
          speechError === 'not-allowed' ||
          speechError === 'service-not-allowed' ||
          speechError === 'audio-capture'
        ) {
          setMicGuideBusy(true)
          void (async () => {
            const fresh = collectMicClientSignals()
            const permissionState = await queryMicrophonePermission()
            if (requestId !== requestIdRef.current) return
            let errorName: string | null = null
            let errorMessage: string | null = null
            const shouldProbe =
              fresh.isSecureContext &&
              fresh.hasMediaDevices &&
              (speechError === 'audio-capture' || permissionState === 'granted')
            if (shouldProbe) {
              const probe = await probeMicrophone()
              errorName = probe.errorName
              errorMessage = probe.errorMessage
            }
            if (requestId !== requestIdRef.current) return
            const kind =
              classifyMicFailure({
                signals: fresh,
                speechError,
                permissionState,
                errorName,
                errorMessage,
              }) ?? 'other'
            showFailure(kind, fresh, speechError)
          })()
          return
        }

        showFailure('other', collectMicClientSignals(), speechError)
      }

      recognition.onend = () => {
        if (requestId !== requestIdRef.current) return
        setIsListening(false)
      }

      recognitionRef.current = recognition
      recognition.start()
    } catch {
      if (!mountedRef.current) return
      setMicGuide(null)
      setMicGuideBusy(false)
      setIsListening(false)
      setError('Failed to start speech recognition')
    }
  }, [isMobile, onResult, showFailure])

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {
        // Ignore errors when stopping
      }
      recognitionRef.current = null
    }

    setIsListening(false)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      stopListening()
    }
  }, [stopListening])

  return {
    isListening,
    isSupported,
    startListening,
    stopListening,
    error,
    micGuide,
    micGuideBusy,
    dismissMicGuide,
    browserSupport,
    isMobile,
  }
}
