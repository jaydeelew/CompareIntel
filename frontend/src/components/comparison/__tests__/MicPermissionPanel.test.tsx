/**
 * Microphone help panel: retry, dismiss, and the other-device steps.
 */
/// <reference types="@testing-library/jest-dom" />

import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { selectMicGuide, type MicClientSignals } from '../../../utils/micPermissionGuide'
import { MicPermissionPanel } from '../MicPermissionPanel'

function signals(overrides: Partial<MicClientSignals> = {}): MicClientSignals {
  return {
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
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

describe('MicPermissionPanel', () => {
  it('shows the denied steps, retries, and dismisses', () => {
    const onRetry = vi.fn()
    const onDismiss = vi.fn()
    render(
      <MicPermissionPanel
        guide={selectMicGuide('denied', signals())}
        onRetry={onRetry}
        onDismiss={onDismiss}
      />
    )

    expect(screen.getByRole('dialog', { name: 'Microphone is blocked' })).toBeInTheDocument()
    expect(screen.getByText(/site settings icon to the left of the address/i)).toBeInTheDocument()
    expect(screen.queryByText(/Firefox on a computer/i)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalledOnce()

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(onDismiss).toHaveBeenCalledOnce()
  })

  it('expands steps for every other platform', () => {
    render(
      <MicPermissionPanel
        guide={selectMicGuide('denied', signals())}
        onRetry={vi.fn()}
        onDismiss={vi.fn()}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show steps for another device' }))
    expect(screen.getByRole('button', { name: 'Hide steps for another device' })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
    expect(screen.getByRole('heading', { name: /Firefox on a computer/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Installed app on Android/i })).toBeInTheDocument()
    expect(screen.getByText(/Next to Use the Microphone/i)).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: /Chrome or Edge on a computer \(this device\)/i })
    ).toBeInTheDocument()
  })

  it('shows the https message without the other-device list', () => {
    render(
      <MicPermissionPanel
        guide={selectMicGuide('insecure', signals({ isSecureContext: false }))}
        onRetry={vi.fn()}
        onDismiss={vi.fn()}
      />
    )

    expect(screen.getByRole('dialog', { name: 'Open this page over https' })).toBeInTheDocument()
    expect(screen.getByText(/opened over https/i)).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Show steps for another device' })
    ).not.toBeInTheDocument()
  })

  it('disables Try again while a new request is in progress', () => {
    render(
      <MicPermissionPanel
        guide={selectMicGuide('denied', signals())}
        busy
        onRetry={vi.fn()}
        onDismiss={vi.fn()}
      />
    )
    expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled()
  })
})
