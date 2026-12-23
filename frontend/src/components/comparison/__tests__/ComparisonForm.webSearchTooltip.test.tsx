/**
 * Composer 3-way web search control: Auto / Always On / Off.
 * Desktop clicks apply immediately. Touch opens the Proceed sheet first.
 */
/// <reference types="@testing-library/jest-dom" />

import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import React, { createRef } from 'react'
import { BrowserRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ComparisonForm } from '../ComparisonForm'
import type { HistoryProps, SelectionProps } from '../ComparisonFormTypes'
import { getTooltipModalSuppressed } from '../tooltipModalStorage'
import { WEB_SEARCH_MODE_HINT_KEY, webSearchModeHint } from '../webSearchModeHint'

const layoutStub = vi.hoisted(() => ({
  isMobileLayout: false,
  isTabletLayout: false,
  isTouchDevice: false,
  prefersFinePointerHover: true,
}))

vi.mock('../AttachmentChips', () => ({ AttachmentChips: () => null }))
vi.mock('../ContextWarning', () => ({ ContextWarning: () => null }))
vi.mock('../DisabledButtonInfoModal', () => ({ DisabledButtonInfoModal: () => null }))
vi.mock('../FileUpload', () => ({
  FileUpload: React.forwardRef((_props, ref) => {
    React.useImperativeHandle(ref, () => ({
      openFilePicker: vi.fn(),
      processFile: vi.fn().mockResolvedValue(undefined),
    }))
    return <div data-testid="mock-file-upload" />
  }),
}))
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
      isSupported: false,
      browserSupport: 'none',
      isListening: false,
      startListening: vi.fn(),
      stopListening: vi.fn(),
    }),
  }
})

const baseHistory: HistoryProps = {
  showHistoryDropdown: false,
  setShowHistoryDropdown: vi.fn(),
  conversationHistory: [],
  onLoadConversation: vi.fn(),
  onDeleteConversation: vi.fn(),
  isLoadingHistory: false,
  historyDropdownRef: createRef<HTMLDivElement>(),
}

const baseSelection: SelectionProps = {
  savedSelections: [],
  onSaveCurrentSelection: vi.fn(),
  onLoadSavedSelection: vi.fn(),
  onDeleteSavedSelection: vi.fn(),
  onSetDefaultSelection: vi.fn(),
  getDefaultSelectionId: () => null,
  getDefaultSelection: () => null,
  defaultSelectionOverridden: false,
  canSaveMoreSelections: true,
  maxSavedSelections: 5,
}

const textModel = {
  id: 'openai/gpt-4o-mini',
  name: 'GPT-4o mini',
  description: 'Test model',
  category: 'gpt',
  provider: 'OpenAI',
}

const imageModel = {
  id: 'black-forest-labs/flux-3-1-image',
  name: 'Flux',
  description: 'Image model',
  category: 'image',
  provider: 'Black Forest Labs',
  supports_image_generation: true,
}

function renderForm(overrides: Partial<React.ComponentProps<typeof ComparisonForm>> = {}) {
  const textareaRef = createRef<HTMLTextAreaElement | null>()
  const onWebSearchModeChange = vi.fn()
  render(
    <BrowserRouter>
      <ComparisonForm
        input="Latest AI news"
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
        selectedModels={[textModel.id]}
        modelsByProvider={{ OpenAI: [textModel] }}
        creditsRemaining={50}
        selectionProps={baseSelection}
        fileProps={{ attachedFiles: [], setAttachedFiles: vi.fn() }}
        webSearchMode="auto"
        onWebSearchModeChange={onWebSearchModeChange}
        {...overrides}
      />
    </BrowserRouter>
  )
  return onWebSearchModeChange
}

function useMobileLayout() {
  layoutStub.isMobileLayout = true
  layoutStub.isTouchDevice = true
  layoutStub.prefersFinePointerHover = false
}

function tap(element: HTMLElement) {
  fireEvent.pointerDown(element, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
  fireEvent.click(element)
}

describe('ComparisonForm web search mode control', () => {
  beforeEach(() => {
    localStorage.clear()
    layoutStub.isMobileLayout = false
    layoutStub.isTabletLayout = false
    layoutStub.isTouchDevice = false
    layoutStub.prefersFinePointerHover = true
  })

  it('defaults to Auto and lets any user pick Always On or Off', async () => {
    const user = userEvent.setup()
    const onChange = renderForm()

    expect(await screen.findByTestId('web-search-mode-auto')).toHaveAttribute(
      'aria-checked',
      'true'
    )
    await user.click(screen.getByTestId('web-search-mode-always_on'))
    expect(onChange).toHaveBeenCalledWith('always_on')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await user.click(screen.getByTestId('web-search-mode-off'))
    expect(onChange).toHaveBeenCalledWith('off')
  })

  it('marks the control inactive when only image models are selected', async () => {
    renderForm({
      selectedModels: [imageModel.id],
      modelsByProvider: { 'Black Forest Labs': [imageModel] },
    })
    expect(await screen.findByTestId('web-search-button')).toHaveClass(
      'web-search-mode-control--inactive'
    )
    expect(screen.getByTestId('web-search-button')).toHaveAttribute('aria-disabled', 'true')
  })
})

describe('ComparisonForm web search mobile tooltip sheet', () => {
  beforeEach(() => {
    localStorage.clear()
    useMobileLayout()
  })

  it.each([
    ['auto', 'web-search-mode-auto', 'Web Search Auto'],
    ['always_on', 'web-search-mode-always_on', 'Web Search Always On'],
    ['off', 'web-search-mode-off', 'Web Search Off'],
  ] as const)(
    'opens the %s sheet on tap and does not change the mode yet',
    async (mode, testId, title) => {
      const user = userEvent.setup()
      const onChange = renderForm()
      const hint = webSearchModeHint(mode)

      await user.click(await screen.findByTestId(testId))

      const dialog = screen.getByRole('dialog', { name: title })
      expect(dialog).toHaveTextContent(hint.message)
      expect(screen.getByRole('button', { name: 'Proceed' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Got it' })).not.toBeInTheDocument()
      expect(screen.getByRole('checkbox', { name: 'Do not show again' })).toBeInTheDocument()
      expect(onChange).not.toHaveBeenCalled()
      expect(screen.getByTestId('web-search-mode-auto')).toHaveAttribute('aria-checked', 'true')
    }
  )

  it('applies the tapped mode only after Proceed', async () => {
    const user = userEvent.setup()
    const onChange = renderForm()

    await user.click(await screen.findByTestId('web-search-mode-off'))
    expect(onChange).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Proceed' }))

    expect(onChange).toHaveBeenCalledWith('off')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getTooltipModalSuppressed(WEB_SEARCH_MODE_HINT_KEY)).toBe(false)
  })

  it('cancels without changing the mode from X, the backdrop, or Escape', async () => {
    const user = userEvent.setup()
    const onChange = renderForm()

    await user.click(await screen.findByTestId('web-search-mode-always_on'))
    tap(screen.getByRole('button', { name: 'Close' }))
    fireEvent.pointerUp(document.body, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()

    await user.click(screen.getByTestId('web-search-mode-off'))
    const dialog = screen.getByRole('dialog', { name: 'Web Search Off' })
    fireEvent.pointerDown(dialog, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
    fireEvent.pointerUp(document.body, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()

    await user.click(screen.getByTestId('web-search-mode-auto'))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByTestId('web-search-mode-auto')).toHaveAttribute('aria-checked', 'true')
  })

  it('saves Do not show again from Proceed, then later taps apply immediately', async () => {
    const user = userEvent.setup()
    const onChange = renderForm()

    await user.click(await screen.findByTestId('web-search-mode-always_on'))
    await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
    await user.click(screen.getByRole('button', { name: 'Proceed' }))

    expect(getTooltipModalSuppressed(WEB_SEARCH_MODE_HINT_KEY)).toBe(true)
    expect(onChange).toHaveBeenCalledWith('always_on')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(screen.getByTestId('web-search-mode-off'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onChange).toHaveBeenCalledWith('off')
  })

  it('saves Do not show again when X cancels, then the next tap applies immediately', async () => {
    const user = userEvent.setup()
    const onChange = renderForm()

    await user.click(await screen.findByTestId('web-search-mode-off'))
    await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
    tap(screen.getByRole('button', { name: 'Close' }))
    fireEvent.pointerUp(document.body, { pointerId: 1, button: 0, bubbles: true, cancelable: true })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
    expect(getTooltipModalSuppressed(WEB_SEARCH_MODE_HINT_KEY)).toBe(true)

    await user.click(screen.getByTestId('web-search-mode-off'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onChange).toHaveBeenCalledWith('off')
  })

  it('does not open the sheet when only image models are selected', async () => {
    const user = userEvent.setup()
    const onChange = renderForm({
      selectedModels: [imageModel.id],
      modelsByProvider: { 'Black Forest Labs': [imageModel] },
    })

    const off = await screen.findByTestId('web-search-mode-off')
    expect(off).toBeDisabled()
    await user.click(off)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })
})
