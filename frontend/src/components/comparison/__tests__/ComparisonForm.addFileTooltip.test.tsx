/**
 * Mobile Add File sheet: the tap only opens the sheet. Proceed is the click
 * that opens the file picker, and it has to stay inside that tap.
 */
/// <reference types="@testing-library/jest-dom" />

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { BrowserRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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
  isSupported: false,
  browserSupport: 'none' as 'native' | 'none',
  isListening: false,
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
      startListening: vi.fn(),
      stopListening: vi.fn(),
      error: null,
      browserSupport: speechStub.browserSupport,
    }),
  }
})

const PIXEL_UA =
  'Mozilla/5.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

const ADD_FILE_LABEL = 'Select, paste, or drag text and image files here'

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

const originalInputClick = HTMLInputElement.prototype.click
let fileClickCalls = 0

function setUserAgent(userAgent: string) {
  Object.defineProperty(window.navigator, 'userAgent', {
    configurable: true,
    get: () => userAgent,
  })
}

function fileInput(): HTMLInputElement {
  const input = document.querySelector('input[type="file"]')
  if (!(input instanceof HTMLInputElement)) throw new Error('file input missing')
  return input
}

function addFileButton() {
  return screen.getByRole('button', { name: ADD_FILE_LABEL })
}

function renderForm(onSubmitClick = vi.fn()) {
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
        onSubmitClick={onSubmitClick}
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
  return onSubmitClick
}

function useMobileLayout() {
  layoutStub.isMobileLayout = true
  layoutStub.isTouchDevice = true
  layoutStub.prefersFinePointerHover = false
  setUserAgent(PIXEL_UA)
}

function expectTextAndImageAccept(input: HTMLInputElement) {
  expect(input.accept).toContain('text/*')
  expect(input.accept).toContain('.txt')
  expect(input.accept).toContain('image/png')
  expect(input.accept).toContain('image/jpeg')
  expect(input.accept).toContain('image/webp')
  expect(input.accept).toContain('image/gif')
  expect(input.accept).toContain('.png')
}

/** Pointer taps set the sheet's confirm-from-pointer flag, which arms the click guard. */
function tap(element: HTMLElement) {
  fireEvent.pointerDown(element, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
  fireEvent.click(element)
}

describe('ComparisonForm add file touch sheet', () => {
  beforeEach(() => {
    localStorage.clear()
    fileClickCalls = 0
    speechStub.isSupported = false
    speechStub.browserSupport = 'none'
    speechStub.isListening = false
    layoutStub.isMobileLayout = false
    layoutStub.isTabletLayout = false
    layoutStub.isTouchDevice = false
    layoutStub.prefersFinePointerHover = true
    setUserAgent(DESKTOP_UA)
    HTMLInputElement.prototype.click = function (this: HTMLInputElement) {
      if (this.type === 'file') fileClickCalls += 1
      return originalInputClick.call(this)
    }
  })

  afterEach(() => {
    HTMLInputElement.prototype.click = originalInputClick
  })

  it('opens the file picker on desktop and does not show a sheet', () => {
    renderForm()
    const input = fileInput()
    expectTextAndImageAccept(input)
    const arrived: MouseEvent[] = []
    input.addEventListener('click', event => arrived.push(event))

    tap(addFileButton())

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Proceed' })).not.toBeInTheDocument()
    expect(fileClickCalls).toBe(1)
    expect(arrived).toHaveLength(1)
    expect(arrived[0]?.defaultPrevented).toBe(false)
  })

  it('opens the Add File sheet on tap and does not click the file input', async () => {
    const user = userEvent.setup()
    useMobileLayout()
    renderForm()
    const input = fileInput()
    expectTextAndImageAccept(input)
    expect(input.disabled).toBe(false)

    await user.click(addFileButton())

    expect(fileClickCalls).toBe(0)
    const dialog = screen.getByRole('dialog', { name: 'Add File' })
    expect(dialog).toHaveTextContent('Tap to choose text or image files to add')
    expect(screen.getByRole('button', { name: 'Proceed' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Got it' })).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Do not show again' })).toBeInTheDocument()
    expect(getTooltipModalSuppressed('add-file')).toBe(false)
  })

  it('clicks the file input synchronously from Proceed and does not cancel that click', () => {
    useMobileLayout()
    const onSubmitClick = renderForm()
    tap(addFileButton())
    expect(fileClickCalls).toBe(0)

    const input = fileInput()
    const arrived: MouseEvent[] = []
    input.addEventListener('click', event => arrived.push(event))
    const proceed = screen.getByRole('button', { name: 'Proceed' })

    fireEvent.pointerDown(proceed, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
    expect(fileClickCalls).toBe(0)
    fireEvent.click(proceed)

    expect(fileClickCalls).toBe(1)
    expect(arrived).toHaveLength(1)
    expect(arrived[0]?.defaultPrevented).toBe(false)
    expect(arrived[0]?.isTrusted).toBe(false)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onSubmitClick).not.toHaveBeenCalled()
    expect(getTooltipModalSuppressed('add-file')).toBe(false)
  })

  it('does not click the file input when X, the backdrop, or Escape cancels', async () => {
    useMobileLayout()
    const user = userEvent.setup()
    renderForm()

    await user.click(addFileButton())
    tap(screen.getByRole('button', { name: 'Close' }))
    fireEvent.pointerUp(document.body, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(fileClickCalls).toBe(0)

    await user.click(addFileButton())
    const dialog = screen.getByRole('dialog', { name: 'Add File' })
    fireEvent.pointerDown(dialog, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
    fireEvent.pointerUp(document.body, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(fileClickCalls).toBe(0)

    await user.click(addFileButton())
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(fileClickCalls).toBe(0)
    expect(getTooltipModalSuppressed('add-file')).toBe(false)
  })

  it('does not click the file input when the phone Back button cancels', async () => {
    useMobileLayout()
    const user = userEvent.setup()
    renderForm()

    await user.click(addFileButton())
    expect(screen.getByRole('dialog', { name: 'Add File' })).toBeInTheDocument()
    fireEvent(window, new PopStateEvent('popstate'))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(fileClickCalls).toBe(0)
    expect(getTooltipModalSuppressed('add-file')).toBe(false)
  })

  it('opens the picker directly after Do not show again is saved from Proceed', async () => {
    useMobileLayout()
    const user = userEvent.setup()
    renderForm()
    const input = fileInput()
    const arrived: MouseEvent[] = []
    input.addEventListener('click', event => arrived.push(event))

    await user.click(addFileButton())
    await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
    const callsBeforeProceed = fileClickCalls
    tap(screen.getByRole('button', { name: 'Proceed' }))

    expect(getTooltipModalSuppressed('add-file')).toBe(true)
    expect(fileClickCalls).toBe(callsBeforeProceed + 1)
    expect(arrived.at(-1)?.defaultPrevented).toBe(false)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    const callsBeforeDirect = fileClickCalls
    tap(addFileButton())

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(fileClickCalls).toBe(callsBeforeDirect + 1)
    expect(arrived.at(-1)?.defaultPrevented).toBe(false)
  })

  it('saves Do not show again when X cancels, then the next tap opens the picker', async () => {
    useMobileLayout()
    const user = userEvent.setup()
    renderForm()
    const input = fileInput()
    const arrived: MouseEvent[] = []
    input.addEventListener('click', event => arrived.push(event))

    await user.click(addFileButton())
    await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
    tap(screen.getByRole('button', { name: 'Close' }))
    fireEvent.pointerUp(document.body, { pointerId: 1, button: 0, bubbles: true, cancelable: true })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(fileClickCalls).toBe(0)
    expect(getTooltipModalSuppressed('add-file')).toBe(true)

    tap(addFileButton())

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(fileClickCalls).toBe(1)
    expect(arrived).toHaveLength(1)
    expect(arrived[0]?.defaultPrevented).toBe(false)
  })
})
