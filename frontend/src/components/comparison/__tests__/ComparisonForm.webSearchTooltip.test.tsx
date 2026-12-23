/**
 * Composer globe web search control: Auto / Always On / Off picker.
 * Desktop click opens a popover. Touch opens a sheet. Choosing a mode applies immediately.
 */
/// <reference types="@testing-library/jest-dom" />

import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import React, { createRef } from 'react'
import { BrowserRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ComparisonForm } from '../ComparisonForm'
import type { HistoryProps, SelectionProps } from '../ComparisonFormTypes'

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

async function openPicker(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByTestId('web-search-button'))
  return screen.findByTestId('web-search-mode-picker')
}

describe('ComparisonForm web search globe control', () => {
  beforeEach(() => {
    localStorage.clear()
    layoutStub.isMobileLayout = false
    layoutStub.isTabletLayout = false
    layoutStub.isTouchDevice = false
    layoutStub.prefersFinePointerHover = true
  })

  it('defaults to Auto with an A badge and lets any user pick Always On or Off', async () => {
    const user = userEvent.setup()
    const onChange = renderForm()

    const globe = await screen.findByTestId('web-search-button')
    expect(globe).toHaveAttribute('data-mode', 'auto')
    expect(globe).toHaveClass('active')
    expect(screen.getByTestId('web-search-auto-badge')).toHaveTextContent('A')
    expect(globe).toHaveAttribute('aria-haspopup', 'dialog')
    expect(globe).toHaveAttribute('aria-expanded', 'false')

    await openPicker(user)
    expect(globe).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByTestId('web-search-mode-auto')).toHaveAttribute('aria-checked', 'true')
    await user.click(screen.getByTestId('web-search-mode-always_on'))
    expect(onChange).toHaveBeenCalledWith('always_on')
    expect(screen.queryByTestId('web-search-mode-picker')).not.toBeInTheDocument()
  })

  it('closes the desktop picker on outside click, globe click, and Escape without changing mode', async () => {
    const user = userEvent.setup()
    const onChange = renderForm()

    await openPicker(user)
    fireEvent.pointerDown(document.body)
    expect(screen.queryByTestId('web-search-mode-picker')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()

    await openPicker(user)
    await user.click(screen.getByTestId('web-search-button'))
    expect(screen.queryByTestId('web-search-mode-picker')).not.toBeInTheDocument()

    await openPicker(user)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('web-search-mode-picker')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByTestId('web-search-button')).toHaveAttribute('data-mode', 'auto')
  })

  it('moves through desktop options with the keyboard', async () => {
    const user = userEvent.setup()
    renderForm()

    await openPicker(user)
    expect(screen.getByTestId('web-search-mode-auto')).toHaveFocus()
    fireEvent.keyDown(document, { key: 'ArrowDown' })
    expect(screen.getByTestId('web-search-mode-always_on')).toHaveFocus()
    fireEvent.keyDown(document, { key: 'End' })
    expect(screen.getByTestId('web-search-mode-off')).toHaveFocus()
  })

  it('marks the globe inactive when only image models are selected', async () => {
    const user = userEvent.setup()
    renderForm({
      selectedModels: [imageModel.id],
      modelsByProvider: { 'Black Forest Labs': [imageModel] },
    })
    const globe = await screen.findByTestId('web-search-button')
    expect(globe).toHaveAttribute('aria-disabled', 'true')
    expect(globe).toBeDisabled()
    await user.click(globe)
    expect(screen.queryByTestId('web-search-mode-picker')).not.toBeInTheDocument()
  })
})

describe('ComparisonForm web search mobile picker sheet', () => {
  beforeEach(() => {
    localStorage.clear()
    useMobileLayout()
  })

  it('opens the 3-option sheet from the globe and applies a mode immediately', async () => {
    const user = userEvent.setup()
    const onChange = renderForm()

    await openPicker(user)
    const dialog = screen.getByRole('dialog', { name: 'Web search' })
    expect(dialog).toHaveTextContent(
      'Searches the web automatically when current info helps; skips search for coding, writing, or math.'
    )
    expect(screen.queryByRole('button', { name: 'Proceed' })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Do not show again' })).not.toBeInTheDocument()

    await user.click(screen.getByTestId('web-search-mode-off'))
    expect(onChange).toHaveBeenCalledWith('off')
    expect(screen.queryByRole('dialog', { name: 'Web search' })).not.toBeInTheDocument()
  })

  it('cancels without changing the mode from X, the backdrop, or Escape', async () => {
    const user = userEvent.setup()
    const onChange = renderForm()

    await openPicker(user)
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Web search' })).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()

    await openPicker(user)
    fireEvent.click(screen.getByRole('dialog', { name: 'Web search' }).parentElement as HTMLElement)
    expect(screen.queryByRole('dialog', { name: 'Web search' })).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()

    await openPicker(user)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Web search' })).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByTestId('web-search-button')).toHaveAttribute('data-mode', 'auto')
  })

  it('does not open the sheet when only image models are selected', async () => {
    const user = userEvent.setup()
    const onChange = renderForm({
      selectedModels: [imageModel.id],
      modelsByProvider: { 'Black Forest Labs': [imageModel] },
    })

    const globe = await screen.findByTestId('web-search-button')
    expect(globe).toHaveAttribute('aria-disabled', 'true')
    await user.click(globe)
    expect(screen.queryByTestId('web-search-mode-picker')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })
})
