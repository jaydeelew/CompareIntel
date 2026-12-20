/**
 * Mobile model-tab swipe survives streaming DOM churn (detached touch targets).
 */
/// <reference types="@testing-library/jest-dom" />

import { act, fireEvent, render, screen } from '@testing-library/react'
import type React from 'react'
import { describe, expect, it, vi } from 'vitest'

import { createMockModelConversation } from '../../../__tests__/utils'
import { RESULT_TAB, createModelId } from '../../../types'
import { mobileSwipeHintPinTop } from '../../../utils/tutorialPositioning'
import { MOBILE_SWIPE_HINT_DISMISSED_KEY, ResultsDisplay } from '../ResultsDisplay'

vi.mock('../ResultCard', () => ({
  ResultCard: ({ modelId, swipeHint }: { modelId: string; swipeHint?: React.ReactNode }) => (
    <div data-testid="result-card" className="result-card" data-model-id={modelId}>
      <div className="result-header">header</div>
      {swipeHint != null ? <div className="results-tab-swipe-hint-slot">{swipeHint}</div> : null}
      <div className="conversation-content">
        <p className="mobile-swipe-touch-target">Streaming body for {modelId}</p>
        <pre className="code-block" data-testid={`code-${modelId}`}>
          <code>wide code</code>
        </pre>
      </div>
    </div>
  ),
}))

vi.mock('../../../hooks', async importOriginal => {
  const actual = await importOriginal<typeof import('../../../hooks')>()
  return {
    ...actual,
    useResponsive: () => ({
      isSmallLayout: true,
      isMobileLayout: true,
      isTabletLayout: false,
      isCapabilityIconRowLayout: false,
      isWideLayout: false,
      viewportWidth: 390,
      useModalForTooltips: true,
      isTouchDevice: true,
      prefersFinePointerHover: false,
    }),
  }
})

describe('ResultsDisplay mobile tab swipe', () => {
  it('changes model tab when touchend fires after the touch target node was removed', () => {
    const gpt = createModelId('gpt-4')
    const claude = createModelId('claude-3')

    render(
      <ResultsDisplay
        conversations={[
          createMockModelConversation({ modelId: gpt, modelName: 'GPT-4' }),
          createMockModelConversation({ modelId: claude, modelName: 'Claude' }),
        ]}
        closedCards={new Set()}
        allModels={[
          { id: gpt, name: 'GPT-4' },
          { id: claude, name: 'Claude' },
        ]}
        activeResultTabs={{
          [gpt]: RESULT_TAB.FORMATTED,
          [claude]: RESULT_TAB.FORMATTED,
        }}
        onCloseCard={vi.fn()}
        onSwitchTab={vi.fn()}
        onBreakout={vi.fn()}
        onHideOthers={vi.fn()}
        onCopyMessage={vi.fn()}
      />
    )

    const tabs = screen.getAllByRole('tab')
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')

    const zone = document.querySelector('.results-tab-content--swipe-zone')
    expect(zone).toBeTruthy()
    const touchTarget = document.querySelector('.mobile-swipe-touch-target')
    expect(touchTarget).toBeTruthy()

    const startX = 220
    const endX = 80
    const y = 300
    const touchPoint = { clientX: startX, clientY: y }
    fireEvent.touchStart(touchTarget!, {
      touches: [touchPoint],
      targetTouches: [touchPoint],
      changedTouches: [touchPoint],
    })
    touchTarget!.remove()

    const endPoint = { clientX: endX, clientY: y }
    fireEvent.touchEnd(window, {
      touches: [],
      changedTouches: [endPoint],
    })

    expect(tabs[0]).toHaveAttribute('aria-selected', 'false')
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true')
  })

  it('changes model tab when streaming drops changedTouches and only touchmove remains', () => {
    const gpt = createModelId('gpt-4')
    const claude = createModelId('claude-3')

    render(
      <ResultsDisplay
        conversations={[
          createMockModelConversation({ modelId: gpt, modelName: 'GPT-4' }),
          createMockModelConversation({ modelId: claude, modelName: 'Claude' }),
        ]}
        closedCards={new Set()}
        allModels={[
          { id: gpt, name: 'GPT-4' },
          { id: claude, name: 'Claude' },
        ]}
        activeResultTabs={{
          [gpt]: RESULT_TAB.FORMATTED,
          [claude]: RESULT_TAB.FORMATTED,
        }}
        onCloseCard={vi.fn()}
        onSwitchTab={vi.fn()}
        onBreakout={vi.fn()}
        onHideOthers={vi.fn()}
        onCopyMessage={vi.fn()}
      />
    )

    const tabs = screen.getAllByRole('tab')
    const touchTarget = document.querySelector('.mobile-swipe-touch-target')
    const start = { clientX: 280, clientY: 300 }
    fireEvent.touchStart(touchTarget!, {
      touches: [start],
      targetTouches: [start],
      changedTouches: [start],
    })
    const moved = { clientX: 90, clientY: 304 }
    fireEvent.touchMove(window, {
      touches: [moved],
      targetTouches: [moved],
      changedTouches: [moved],
    })
    touchTarget!.remove()
    fireEvent.touchEnd(window, {
      touches: [],
      changedTouches: [],
    })

    expect(tabs[0]).toHaveAttribute('aria-selected', 'false')
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true')
  })

  it('commits the swipe when the node under the finger is replaced and touchend never arrives', async () => {
    const gpt = createModelId('gpt-4')
    const claude = createModelId('claude-3')

    render(
      <ResultsDisplay
        conversations={[
          createMockModelConversation({ modelId: gpt, modelName: 'GPT-4' }),
          createMockModelConversation({ modelId: claude, modelName: 'Claude' }),
        ]}
        closedCards={new Set()}
        allModels={[
          { id: gpt, name: 'GPT-4' },
          { id: claude, name: 'Claude' },
        ]}
        activeResultTabs={{
          [gpt]: RESULT_TAB.FORMATTED,
          [claude]: RESULT_TAB.FORMATTED,
        }}
        onCloseCard={vi.fn()}
        onSwitchTab={vi.fn()}
        onBreakout={vi.fn()}
        onHideOthers={vi.fn()}
        onCopyMessage={vi.fn()}
      />
    )

    const tabs = screen.getAllByRole('tab')
    document.querySelectorAll('.results-tabs-header').forEach(el => {
      ;(el as HTMLElement).scrollTo = () => {}
    })
    const touchTarget = document.querySelector('.mobile-swipe-touch-target')
    const start = { clientX: 280, clientY: 300 }
    fireEvent.touchStart(touchTarget!, {
      touches: [start],
      targetTouches: [start],
      changedTouches: [start],
    })
    const moved = { clientX: 90, clientY: 304 }
    fireEvent.touchMove(window, {
      touches: [moved],
      targetTouches: [moved],
      changedTouches: [moved],
    })
    touchTarget!.remove()

    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 180))
    })

    expect(tabs[0]).toHaveAttribute('aria-selected', 'false')
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true')
  })

  it('does not switch models when the swipe starts on horizontally scrolling code', () => {
    const gpt = createModelId('gpt-4')
    const claude = createModelId('claude-3')

    render(
      <ResultsDisplay
        conversations={[
          createMockModelConversation({ modelId: gpt, modelName: 'GPT-4' }),
          createMockModelConversation({ modelId: claude, modelName: 'Claude' }),
        ]}
        closedCards={new Set()}
        allModels={[
          { id: gpt, name: 'GPT-4' },
          { id: claude, name: 'Claude' },
        ]}
        activeResultTabs={{
          [gpt]: RESULT_TAB.FORMATTED,
          [claude]: RESULT_TAB.FORMATTED,
        }}
        onCloseCard={vi.fn()}
        onSwitchTab={vi.fn()}
        onBreakout={vi.fn()}
        onHideOthers={vi.fn()}
        onCopyMessage={vi.fn()}
      />
    )

    const tabs = screen.getAllByRole('tab')
    const code = document.querySelector(`[data-testid="code-${gpt}"]`) as HTMLElement
    code.style.overflowX = 'auto'
    Object.defineProperty(code, 'clientWidth', { configurable: true, value: 160 })
    Object.defineProperty(code, 'scrollWidth', { configurable: true, value: 720 })

    const start = { clientX: 300, clientY: 240 }
    fireEvent.touchStart(code, {
      touches: [start],
      targetTouches: [start],
      changedTouches: [start],
    })
    const end = { clientX: 40, clientY: 244 }
    fireEvent.touchEnd(code, {
      touches: [],
      changedTouches: [end],
    })

    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(tabs[1]).toHaveAttribute('aria-selected', 'false')
  })

  it('pins the swipe pill only after its row scrolls above the header', () => {
    expect(mobileSwipeHintPinTop(120, 64)).toBeNull()
    expect(mobileSwipeHintPinTop(63, 64)).toBeNull()
    expect(mobileSwipeHintPinTop(62, 64)).toBe(72)
    expect(mobileSwipeHintPinTop(-40, 64)).toBe(72)
  })

  it('shows the swipe pill for a signed-out multi-model result and hides it after a swipe', () => {
    localStorage.removeItem(MOBILE_SWIPE_HINT_DISMISSED_KEY)
    const gpt = createModelId('gpt-4')
    const claude = createModelId('claude-3')
    const props = {
      conversations: [
        createMockModelConversation({ modelId: gpt, modelName: 'GPT-4' }),
        createMockModelConversation({ modelId: claude, modelName: 'Claude' }),
      ],
      closedCards: new Set<string>(),
      allModels: [
        { id: gpt, name: 'GPT-4' },
        { id: claude, name: 'Claude' },
      ],
      activeResultTabs: {
        [gpt]: RESULT_TAB.FORMATTED,
        [claude]: RESULT_TAB.FORMATTED,
      },
      onCloseCard: vi.fn(),
      onSwitchTab: vi.fn(),
      onBreakout: vi.fn(),
      onHideOthers: vi.fn(),
      onCopyMessage: vi.fn(),
    }

    const { unmount } = render(<ResultsDisplay {...props} />)
    expect(screen.queryByTestId('results-tab-swipe-hint')).not.toBeInTheDocument()
    unmount()

    render(<ResultsDisplay {...props} showSignedOutSwipeHint />)
    expect(screen.getByTestId('results-tab-swipe-hint')).toHaveTextContent('Swipe to switch models')

    const touchTarget = document.querySelector('.mobile-swipe-touch-target')
    expect(touchTarget).toBeTruthy()
    const start = { clientX: 280, clientY: 300 }
    fireEvent.touchStart(touchTarget!, {
      touches: [start],
      targetTouches: [start],
      changedTouches: [start],
    })
    const end = { clientX: 80, clientY: 304 }
    fireEvent.touchEnd(touchTarget!, {
      touches: [],
      changedTouches: [end],
    })

    expect(screen.queryByTestId('results-tab-swipe-hint')).not.toBeInTheDocument()
    expect(localStorage.getItem(MOBILE_SWIPE_HINT_DISMISSED_KEY)).toBe('true')
    expect(screen.getAllByRole('tab')[1]).toHaveAttribute('aria-selected', 'true')
  })

  it('does not show the signed-out swipe pill again after it was dismissed', () => {
    localStorage.setItem(MOBILE_SWIPE_HINT_DISMISSED_KEY, 'true')
    const gpt = createModelId('gpt-4')
    const claude = createModelId('claude-3')
    render(
      <ResultsDisplay
        conversations={[
          createMockModelConversation({ modelId: gpt, modelName: 'GPT-4' }),
          createMockModelConversation({ modelId: claude, modelName: 'Claude' }),
        ]}
        closedCards={new Set()}
        allModels={[
          { id: gpt, name: 'GPT-4' },
          { id: claude, name: 'Claude' },
        ]}
        activeResultTabs={{
          [gpt]: RESULT_TAB.FORMATTED,
          [claude]: RESULT_TAB.FORMATTED,
        }}
        showSignedOutSwipeHint
        onCloseCard={vi.fn()}
        onSwitchTab={vi.fn()}
        onBreakout={vi.fn()}
        onHideOthers={vi.fn()}
        onCopyMessage={vi.fn()}
      />
    )
    expect(screen.queryByTestId('results-tab-swipe-hint')).not.toBeInTheDocument()
    localStorage.removeItem(MOBILE_SWIPE_HINT_DISMISSED_KEY)
  })

  it('pins the tutorial swipe hint under the header and outside the response', () => {
    const gpt = createModelId('gpt-4')
    const claude = createModelId('claude-3')

    render(
      <ResultsDisplay
        conversations={[
          createMockModelConversation({ modelId: gpt, modelName: 'GPT-4' }),
          createMockModelConversation({ modelId: claude, modelName: 'Claude' }),
        ]}
        closedCards={new Set()}
        allModels={[
          { id: gpt, name: 'GPT-4' },
          { id: claude, name: 'Claude' },
        ]}
        activeResultTabs={{
          [gpt]: RESULT_TAB.FORMATTED,
          [claude]: RESULT_TAB.FORMATTED,
        }}
        isTutorialActive
        tutorialStep="follow-up"
        onCloseCard={vi.fn()}
        onSwitchTab={vi.fn()}
        onBreakout={vi.fn()}
        onHideOthers={vi.fn()}
        onCopyMessage={vi.fn()}
      />
    )

    const hint = screen.getByTestId('results-tab-swipe-hint')
    expect(hint).toHaveTextContent('Swipe to switch models')
    const body = document.querySelector('.conversation-content')
    const header = document.querySelector('.result-header')
    expect(body).toBeTruthy()
    expect(header).toBeTruthy()
    expect(body!.contains(hint)).toBe(false)
    expect(header!.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(hint.compareDocumentPosition(body!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('switches models from the bottom arrows and stops at the ends', () => {
    const gpt = createModelId('gpt-4')
    const claude = createModelId('claude-3')
    const gemini = createModelId('gemini')

    render(
      <ResultsDisplay
        conversations={[
          createMockModelConversation({ modelId: gpt, modelName: 'GPT-4' }),
          createMockModelConversation({ modelId: claude, modelName: 'Claude' }),
          createMockModelConversation({ modelId: gemini, modelName: 'Gemini' }),
        ]}
        closedCards={new Set()}
        allModels={[
          { id: gpt, name: 'GPT-4' },
          { id: claude, name: 'Claude' },
          { id: gemini, name: 'Gemini' },
        ]}
        activeResultTabs={{
          [gpt]: RESULT_TAB.FORMATTED,
          [claude]: RESULT_TAB.FORMATTED,
          [gemini]: RESULT_TAB.FORMATTED,
        }}
        onCloseCard={vi.fn()}
        onSwitchTab={vi.fn()}
        onBreakout={vi.fn()}
        onHideOthers={vi.fn()}
        onCopyMessage={vi.fn()}
      />
    )

    const previous = screen.getByRole('button', { name: 'Previous model' })
    const next = screen.getByRole('button', { name: 'Next model' })
    const pager = screen.getByTestId('results-model-pager')
    const card = screen.getByTestId('result-card')
    const shell = document.querySelector('.results-tabs-container')
    const chips = document.querySelector('.results-tabs-header')
    expect(previous).toBeDisabled()
    expect(next).toBeEnabled()
    expect(pager).toHaveTextContent('1 / 3')
    expect(card.contains(pager)).toBe(false)
    expect(shell?.contains(pager)).toBe(true)
    expect(shell?.contains(chips)).toBe(true)
    expect(shell?.contains(card)).toBe(true)
    expect(card.compareDocumentPosition(pager) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    fireEvent.click(next)
    expect(screen.getAllByRole('tab')[1]).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('results-model-pager')).toHaveTextContent('2 / 3')
    expect(screen.getByRole('button', { name: 'Previous model' })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Next model' }))
    expect(screen.getAllByRole('tab')[2]).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'Next model' })).toBeDisabled()
    expect(screen.getByTestId('results-model-pager')).toHaveTextContent('3 / 3')
  })

  it('hides the model pager when only one model is showing', () => {
    const gpt = createModelId('gpt-4')
    render(
      <ResultsDisplay
        conversations={[createMockModelConversation({ modelId: gpt, modelName: 'GPT-4' })]}
        closedCards={new Set()}
        allModels={[{ id: gpt, name: 'GPT-4' }]}
        activeResultTabs={{ [gpt]: RESULT_TAB.FORMATTED }}
        onCloseCard={vi.fn()}
        onSwitchTab={vi.fn()}
        onBreakout={vi.fn()}
        onHideOthers={vi.fn()}
        onCopyMessage={vi.fn()}
      />
    )
    expect(screen.queryByRole('button', { name: 'Previous model' })).toBeNull()
  })

  it('keeps the swipe pill on reply steps and drops a pinned copy on history and save', () => {
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element
    ) {
      const box = {
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: 0,
        height: 0,
        toJSON() {
          return {}
        },
      }
      if (this.classList?.contains('results-tab-swipe-hint-slot')) {
        return { ...box, top: -40, y: -40, bottom: 20, height: 60 }
      }
      if (this.classList?.contains('app-header-shell')) {
        return { ...box, bottom: 64, height: 64 }
      }
      return box
    })
    const header = document.createElement('div')
    header.className = 'app-header-shell'
    document.body.appendChild(header)

    const gpt = createModelId('gpt-4')
    const claude = createModelId('claude-3')
    const props = {
      conversations: [
        createMockModelConversation({ modelId: gpt, modelName: 'GPT-4' }),
        createMockModelConversation({ modelId: claude, modelName: 'Claude' }),
      ],
      closedCards: new Set<string>(),
      allModels: [
        { id: gpt, name: 'GPT-4' },
        { id: claude, name: 'Claude' },
      ],
      activeResultTabs: {
        [gpt]: RESULT_TAB.FORMATTED,
        [claude]: RESULT_TAB.FORMATTED,
      },
      onCloseCard: vi.fn(),
      onSwitchTab: vi.fn(),
      onBreakout: vi.fn(),
      onHideOthers: vi.fn(),
      onCopyMessage: vi.fn(),
    }

    try {
      localStorage.removeItem(MOBILE_SWIPE_HINT_DISMISSED_KEY)
      const { rerender } = render(
        <ResultsDisplay {...props} isTutorialActive tutorialStep="submit-comparison" />
      )
      expect(screen.queryByTestId('results-tab-swipe-hint')).not.toBeInTheDocument()

      rerender(<ResultsDisplay {...props} isTutorialActive tutorialStep="follow-up" />)
      const pinned = screen.getByTestId('results-tab-swipe-hint')
      expect(pinned).toHaveTextContent('Swipe to switch models')
      expect(pinned).toHaveClass('results-tab-swipe-hint--pinned')
      expect(document.body.contains(pinned)).toBe(true)
      expect(document.querySelector('.result-card')?.contains(pinned)).toBe(false)

      rerender(<ResultsDisplay {...props} isTutorialActive tutorialStep="view-follow-up-results" />)
      expect(screen.getByTestId('results-tab-swipe-hint')).toBeInTheDocument()

      rerender(<ResultsDisplay {...props} isTutorialActive tutorialStep="history-dropdown" />)
      expect(screen.queryByTestId('results-tab-swipe-hint')).not.toBeInTheDocument()
      fireEvent.scroll(window)
      expect(screen.queryByTestId('results-tab-swipe-hint')).not.toBeInTheDocument()

      rerender(<ResultsDisplay {...props} isTutorialActive tutorialStep="save-selection" />)
      expect(screen.queryByTestId('results-tab-swipe-hint')).not.toBeInTheDocument()

      rerender(
        <ResultsDisplay
          {...props}
          isTutorialActive={false}
          tutorialStep="history-dropdown"
          showSignedOutSwipeHint
        />
      )
      expect(screen.getByTestId('results-tab-swipe-hint')).toBeInTheDocument()
      expect(screen.getByTestId('results-tab-swipe-hint')).not.toHaveClass(
        'results-tab-swipe-hint--pinned'
      )
    } finally {
      header.remove()
      rect.mockRestore()
    }
  })
})
