/**
 * Mobile Voice Input sheet: the tap only opens the sheet. Proceed is the click
 * that starts listening, matching the Add File Proceed sheet.
 */
/// <reference types="@testing-library/jest-dom" />

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { BrowserRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createModelId } from '../../../types'
import { ComparisonForm } from '../ComparisonForm'
import type { HistoryProps, SelectionProps } from '../ComparisonFormTypes'
import { getTooltipModalSuppressed } from '../tooltipModalStorage'

const layoutStub = vi.hoisted(() => ({
  isMobileLayout: false,
  isTabletLayout: false,
  isTouchDevice: false,
  prefersFinePointerHover: true,
}))

const speechStub = vi.hoisted(() => ({
  isSupported: true,
  browserSupport: 'native' as 'native' | 'none',
  isListening: false,
  startListening: vi.fn(),
  stopListening: vi.fn(),
}))

vi.mock('../AttachmentChips', () => ({ AttachmentChips: () => null }))
vi.mock('../ContextWarning', () => ({ ContextWarning: () => null }))
vi.mock('../DisabledButtonInfoModal', () => ({ DisabledButtonInfoModal: () => null }))
vi.mock('../HistoryDropdown', () => ({ HistoryDropdown: () => null }))
vi.mock('../SavedSelectionsDropdown', () => ({ SavedSelectionsDropdown: () => null }))
vi.mock('../TokenUsageDisplay', () => ({ TokenUsageDisplay: () => null }))

vi.mock('../../../hooks', async importOriginal => {
  const actual = await importOriginal<typeof import('../../../hooks')>()
  return {
    ...actual,
    useResponsive: () => ({
      isSmallLayout: layoutStub.isMobileLayout,
      isMobileLayout: layoutStub.isMobileLayout,
      isTabletLayout: layoutStub.isTabletLayout,
      isCapabilityIconRowLayout: false,
      isWideLayout: !layoutStub.isMobileLayout,
      viewportWidth: layoutStub.isMobileLayout ? 412 : 1200,
      useModalForTooltips: layoutStub.isMobileLayout || layoutStub.isTabletLayout,
      isTouchDevice: layoutStub.isTouchDevice,
      prefersFinePointerHover: layoutStub.prefersFinePointerHover,
    }),
    useSpeechRecognition: () => ({
      isListening: speechStub.isListening,
      isSupported: speechStub.isSupported,
      startListening: speechStub.startListening,
      stopListening: speechStub.stopListening,
      error: null,
      browserSupport: speechStub.browserSupport,
    }),
  }
})

const PIXEL_UA =
  'Mozilla/5.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

const baseHistory: HistoryProps = {
  showHistoryDropdown: false,
  setShowHistoryDropdown: vi.fn(),
  conversationHistory: [],
  isLoadingHistory: false,
  historyLimit: 20,
  currentVisibleComparisonId: null,
  onLoadConversation: vi.fn(),
  onDeleteConversation: vi.fn(),
}

const baseSelection: SelectionProps = {
  savedModelSelections: [],
  onSaveModelSelection: () => ({ success: true }),
  onLoadModelSelection: vi.fn(),
  onDeleteModelSelection: vi.fn(),
  onSetDefaultSelection: vi.fn(),
  getDefaultSelectionId: () => null,
  getDefaultSelection: () => null,
  defaultSelectionOverridden: false,
  canSaveMoreSelections: true,
  maxSavedSelections: 5,
}

function setUserAgent(userAgent: string) {
  Object.defineProperty(window.navigator, 'userAgent', {
    configurable: true,
    get: () => userAgent,
  })
}

function voiceButton() {
  return screen.getByRole('button', { name: 'Start voice input' })
}

function renderForm() {
  const textareaRef = createRef<HTMLTextAreaElement | null>()
  render(
    <BrowserRouter>
      <ComparisonForm
        input="Compare these notes"
        setInput={vi.fn()}
        textareaRef={textareaRef}
        isFollowUpMode={false}
        isLoading={false}
        isAnimatingButton={false}
        isAnimatingTextarea={false}
        isAuthenticated={false}
        user={null}
        conversations={[]}
        historyProps={baseHistory}
        onSubmitClick={vi.fn()}
        onContinueConversation={vi.fn()}
        onNewComparison={vi.fn()}
        renderUsagePreview={() => null}
        selectedModels={[createModelId('openai/gpt-4')]}
        modelsByProvider={{}}
        creditsRemaining={50}
        selectionProps={baseSelection}
        fileProps={{ attachedFiles: [], setAttachedFiles: vi.fn() }}
      />
    </BrowserRouter>
  )
}

function useMobileLayout() {
  layoutStub.isMobileLayout = true
  layoutStub.isTouchDevice = true
  layoutStub.prefersFinePointerHover = false
  setUserAgent(PIXEL_UA)
}

/** Pointer taps set the sheet's confirm-from-pointer flag, which arms the click guard. */
function tap(element: HTMLElement) {
  fireEvent.pointerDown(element, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
  fireEvent.click(element)
}

describe('ComparisonForm voice input touch sheet', () => {
  beforeEach(() => {
    localStorage.clear()
    speechStub.isSupported = true
    speechStub.browserSupport = 'native'
    speechStub.isListening = false
    speechStub.startListening.mockReset()
    speechStub.stopListening.mockReset()
    layoutStub.isMobileLayout = false
    layoutStub.isTabletLayout = false
    layoutStub.isTouchDevice = false
    layoutStub.prefersFinePointerHover = true
    setUserAgent(DESKTOP_UA)
  })

  it('starts listening on desktop and does not show a sheet', () => {
    renderForm()

    tap(voiceButton())

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Proceed' })).not.toBeInTheDocument()
    expect(speechStub.startListening).toHaveBeenCalledTimes(1)
  })

  it('opens the Voice Input sheet on tap and does not start listening', async () => {
    const user = userEvent.setup()
    useMobileLayout()
    renderForm()

    await user.click(voiceButton())

    expect(speechStub.startListening).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog', { name: 'Voice Input' })
    expect(dialog).toHaveTextContent('Start voice input')
    expect(screen.getByRole('button', { name: 'Proceed' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Got it' })).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Do not show again' })).toBeInTheDocument()
    expect(getTooltipModalSuppressed('voice')).toBe(false)
  })

  it('starts listening from Proceed and closes the sheet', () => {
    useMobileLayout()
    renderForm()
    tap(voiceButton())
    expect(speechStub.startListening).not.toHaveBeenCalled()

    const proceed = screen.getByRole('button', { name: 'Proceed' })
    fireEvent.pointerDown(proceed, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
    expect(speechStub.startListening).not.toHaveBeenCalled()
    fireEvent.click(proceed)

    expect(speechStub.startListening).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getTooltipModalSuppressed('voice')).toBe(false)
  })

  it('does not start listening when X, the backdrop, or Escape cancels', async () => {
    useMobileLayout()
    const user = userEvent.setup()
    renderForm()

    await user.click(voiceButton())
    tap(screen.getByRole('button', { name: 'Close' }))
    fireEvent.pointerUp(document.body, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(speechStub.startListening).not.toHaveBeenCalled()

    await user.click(voiceButton())
    const dialog = screen.getByRole('dialog', { name: 'Voice Input' })
    fireEvent.pointerDown(dialog, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
    fireEvent.pointerUp(document.body, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(speechStub.startListening).not.toHaveBeenCalled()

    await user.click(voiceButton())
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(speechStub.startListening).not.toHaveBeenCalled()
    expect(getTooltipModalSuppressed('voice')).toBe(false)
  })

  it('does not start listening when the phone Back button cancels', async () => {
    useMobileLayout()
    const user = userEvent.setup()
    renderForm()

    await user.click(voiceButton())
    expect(screen.getByRole('dialog', { name: 'Voice Input' })).toBeInTheDocument()
    fireEvent(window, new PopStateEvent('popstate'))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(speechStub.startListening).not.toHaveBeenCalled()
    expect(getTooltipModalSuppressed('voice')).toBe(false)
  })

  it('starts listening directly after Do not show again is saved from Proceed', async () => {
    useMobileLayout()
    const user = userEvent.setup()
    renderForm()

    await user.click(voiceButton())
    await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
    tap(screen.getByRole('button', { name: 'Proceed' }))

    expect(getTooltipModalSuppressed('voice')).toBe(true)
    expect(speechStub.startListening).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    tap(voiceButton())

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(speechStub.startListening).toHaveBeenCalledTimes(2)
  })

  it('saves Do not show again when X cancels, then the next tap starts listening', async () => {
    useMobileLayout()
    const user = userEvent.setup()
    renderForm()

    await user.click(voiceButton())
    await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
    tap(screen.getByRole('button', { name: 'Close' }))
    fireEvent.pointerUp(document.body, { pointerId: 1, button: 0, bubbles: true, cancelable: true })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(speechStub.startListening).not.toHaveBeenCalled()
    expect(getTooltipModalSuppressed('voice')).toBe(true)

    tap(voiceButton())

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(speechStub.startListening).toHaveBeenCalledTimes(1)
  })
})
