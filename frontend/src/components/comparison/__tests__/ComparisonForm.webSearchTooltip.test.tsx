/**
 * Mobile web search sheet: Proceed gates the toggle, and closing the sheet
 * must not activate the Submit button underneath.
 */
/// <reference types="@testing-library/jest-dom" />

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import React, { createRef } from 'react'
import { BrowserRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createModelId } from '../../../types'
import { ComparisonForm, WEB_SEARCH_ENABLE_SHEET_MESSAGE } from '../ComparisonForm'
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
      viewportWidth: layoutStub.isMobileLayout ? 393 : 1200,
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

const webModel = {
  id: createModelId('openai/gpt-4'),
  name: 'GPT-4',
  description: 'Test model',
  category: 'gpt',
  provider: 'OpenAI',
  supports_web_search: true,
}

function renderForm(onSubmitClick = vi.fn()) {
  const textareaRef = createRef<HTMLTextAreaElement | null>()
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
        onSubmitClick={onSubmitClick}
        onContinueConversation={vi.fn()}
        onNewComparison={vi.fn()}
        renderUsagePreview={() => null}
        selectedModels={[webModel.id]}
        modelsByProvider={{ OpenAI: [webModel] }}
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
}

async function releaseHeldPress() {
  await new Promise(resolve => setTimeout(resolve, 40))
}

describe('ComparisonForm web search touch sheet', () => {
  beforeEach(() => {
    localStorage.clear()
    speechStub.isSupported = false
    speechStub.browserSupport = 'none'
    speechStub.isListening = false
    layoutStub.isMobileLayout = false
    layoutStub.isTabletLayout = false
    layoutStub.isTouchDevice = false
    layoutStub.prefersFinePointerHover = true
  })

  it('toggles immediately on desktop and does not open a sheet', async () => {
    const user = userEvent.setup()
    renderForm()

    const webSearch = screen.getByTestId('web-search-button')
    await user.click(webSearch)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Proceed' })).not.toBeInTheDocument()
    expect(webSearch).toHaveClass('active')
    expect(webSearch).toHaveAttribute('aria-label', 'Web search enabled')

    await user.click(webSearch)
    expect(webSearch).not.toHaveClass('active')
    expect(webSearch).toHaveAttribute('aria-label', 'Enable web search')
  })

  it('shows Proceed and leaves web search off until Proceed is pressed', async () => {
    const user = userEvent.setup()
    useMobileLayout()
    renderForm()

    const webSearch = screen.getByTestId('web-search-button')
    await user.click(webSearch)

    expect(webSearch).not.toHaveClass('active')
    const dialog = screen.getByRole('dialog', { name: 'Web Search' })
    expect(dialog).toHaveTextContent(WEB_SEARCH_ENABLE_SHEET_MESSAGE)
    expect(screen.getByRole('button', { name: 'Proceed' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Got it' })).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Do not show again' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Proceed' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(webSearch).toHaveClass('active')
    expect(webSearch).toHaveAttribute('aria-label', 'Web search enabled')
  })

  it('does not enable web search or activate submit when a held close is released over submit', async () => {
    useMobileLayout()
    const onSubmitClick = renderForm()
    const user = userEvent.setup()

    await user.click(screen.getByTestId('web-search-button'))
    const close = screen.getByRole('button', { name: 'Close' })
    const submit = screen.getByTestId('comparison-submit-button')

    fireEvent.pointerDown(close, { pointerId: 1, button: 0, bubbles: true, cancelable: true })

    expect(screen.getByRole('dialog', { name: 'Web Search' })).toBeInTheDocument()
    expect(screen.getByTestId('web-search-button')).not.toHaveClass('active')
    expect(submit).not.toHaveFocus()
    expect(onSubmitClick).not.toHaveBeenCalled()

    await releaseHeldPress()

    fireEvent.touchEnd(submit)
    fireEvent.pointerUp(submit, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
    fireEvent.mouseDown(submit)
    fireEvent.mouseUp(submit)
    fireEvent.click(submit)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByTestId('web-search-button')).not.toHaveClass('active')
    expect(onSubmitClick).not.toHaveBeenCalled()
    expect(submit).not.toHaveFocus()

    await user.click(submit)
    expect(onSubmitClick).toHaveBeenCalledTimes(1)
  })

  it('lets a later programmatic click reach submit after the sheet closes', async () => {
    useMobileLayout()
    const onSubmitClick = renderForm()
    const user = userEvent.setup()

    await user.click(screen.getByTestId('web-search-button'))
    const close = screen.getByRole('button', { name: 'Close' })
    const submit = screen.getByTestId('comparison-submit-button')

    fireEvent.pointerDown(close, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
    fireEvent.pointerUp(document.body, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
    fireEvent.click(submit)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onSubmitClick).not.toHaveBeenCalled()

    await new Promise(resolve => setTimeout(resolve, 0))
    submit.click()

    expect(onSubmitClick).toHaveBeenCalledTimes(1)
  })

  it('does not enable web search when the backdrop press is released over submit', async () => {
    useMobileLayout()
    const onSubmitClick = renderForm()
    const user = userEvent.setup()

    await user.click(screen.getByTestId('web-search-button'))
    const dialog = screen.getByRole('dialog', { name: 'Web Search' })
    fireEvent.pointerDown(dialog, { pointerId: 1, button: 0, bubbles: true, cancelable: true })

    expect(dialog).toBeInTheDocument()
    expect(screen.getByTestId('web-search-button')).not.toHaveClass('active')

    await releaseHeldPress()

    const submit = screen.getByTestId('comparison-submit-button')
    fireEvent.pointerUp(submit, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
    fireEvent.click(submit)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByTestId('web-search-button')).not.toHaveClass('active')
    expect(onSubmitClick).not.toHaveBeenCalled()
    expect(submit).not.toHaveFocus()
  })

  it('leaves web search off when the sheet is dismissed with Escape', async () => {
    const user = userEvent.setup()
    useMobileLayout()
    renderForm()

    await user.click(screen.getByTestId('web-search-button'))
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByTestId('web-search-button')).not.toHaveClass('active')
    expect(getTooltipModalSuppressed('web-search')).toBe(false)
  })

  it('saves Do not show again when X cancels, then the next tap toggles without a sheet', async () => {
    const user = userEvent.setup()
    useMobileLayout()
    renderForm()

    const webSearch = screen.getByTestId('web-search-button')
    await user.click(webSearch)
    await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Close' }), {
      pointerId: 1,
      button: 0,
      bubbles: true,
      cancelable: true,
    })
    fireEvent.pointerUp(document.body, { pointerId: 1, button: 0, bubbles: true, cancelable: true })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(webSearch).not.toHaveClass('active')
    expect(getTooltipModalSuppressed('web-search')).toBe(true)

    await user.click(webSearch)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(webSearch).toHaveClass('active')

    await user.click(webSearch)
    expect(webSearch).not.toHaveClass('active')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('saves Do not show again when Proceed enables web search', async () => {
    const user = userEvent.setup()
    useMobileLayout()
    const onSubmitClick = renderForm()

    const webSearch = screen.getByTestId('web-search-button')
    await user.click(webSearch)
    await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
    const proceed = screen.getByRole('button', { name: 'Proceed' })
    fireEvent.pointerDown(proceed, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
    fireEvent.click(proceed)

    expect(getTooltipModalSuppressed('web-search')).toBe(true)
    expect(webSearch).toHaveClass('active')
    expect(onSubmitClick).not.toHaveBeenCalled()

    const submit = screen.getByTestId('comparison-submit-button')
    fireEvent.click(submit)
    expect(onSubmitClick).not.toHaveBeenCalled()
    expect(submit).not.toHaveFocus()

    await user.click(webSearch)
    expect(webSearch).not.toHaveClass('active')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('closes from the phone Back button without enabling web search', async () => {
    const user = userEvent.setup()
    useMobileLayout()
    renderForm()

    await user.click(screen.getByTestId('web-search-button'))
    expect(screen.getByRole('dialog', { name: 'Web Search' })).toBeInTheDocument()

    fireEvent(window, new PopStateEvent('popstate'))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(screen.getByTestId('web-search-button')).not.toHaveClass('active')
    expect(getTooltipModalSuppressed('web-search')).toBe(false)
  })

  it('keeps Got it on the other composer sheets', async () => {
    const user = userEvent.setup()
    useMobileLayout()
    speechStub.isSupported = true
    speechStub.browserSupport = 'native'
    renderForm()

    await user.click(screen.getByRole('button', { name: 'Start voice input' }))

    expect(screen.getByRole('button', { name: 'Got it' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Proceed' })).not.toBeInTheDocument()
  })
})
