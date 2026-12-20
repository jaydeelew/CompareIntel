/**
 * Response-card header actions follow the Clear all selections Proceed sheet.
 */
/// <reference types="@testing-library/jest-dom" />

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockConversationMessage } from '../../../__tests__/utils/test-factories'
import { DESKTOP_ACTION_HINT_HOVER_DELAY_MS } from '../../../hooks/useDelayedHover'
import { createModelId } from '../../../types'
import {
  BREAKOUT_HINT_KEY,
  BREAKOUT_HINT_MESSAGE,
  BREAKOUT_HINT_TITLE,
  COPY_FORMATTED_HINT_KEY,
  COPY_FORMATTED_HINT_MESSAGE,
  COPY_FORMATTED_HINT_TITLE,
  COPY_RAW_HINT_KEY,
  COPY_RAW_HINT_MESSAGE,
  COPY_RAW_HINT_TITLE,
  HIDE_OTHERS_HINT_KEY,
  HIDE_OTHERS_HINT_MESSAGE,
  HIDE_OTHERS_HINT_TITLE,
  HIDE_RESULT_HINT_KEY,
  HIDE_RESULT_HINT_MESSAGE,
  HIDE_RESULT_HINT_TITLE,
} from '../responseCardActionHints'
import { ResultCard } from '../ResultCard'
import { getTooltipModalSuppressed } from '../tooltipModalStorage'

const responsiveState = vi.hoisted(() => ({
  isSmallLayout: false,
  isMobileLayout: false,
  isTabletLayout: false,
  isCapabilityIconRowLayout: false,
  isWideLayout: true,
  viewportWidth: 1200,
  useModalForTooltips: false,
  isTouchDevice: false,
  prefersFinePointerHover: true,
}))

vi.mock('../../../hooks', () => ({
  useResponsive: () => ({ ...responsiveState }),
}))

vi.mock('../../../services/linkPreviewService', () => ({
  fetchLinkPreview: vi.fn(),
  linkPreviewImageSrc: (url: string) => url,
}))

const ACTIONS = [
  {
    name: /screenshot entire conversation for/i,
    title: COPY_FORMATTED_HINT_TITLE,
    key: COPY_FORMATTED_HINT_KEY,
    prop: 'onScreenshot',
    allowDontShowAgain: true,
  },
  {
    name: /copy raw chat history from/i,
    title: COPY_RAW_HINT_TITLE,
    key: COPY_RAW_HINT_KEY,
    prop: 'onCopyResponse',
    allowDontShowAgain: true,
  },
  {
    name: /hide all other results except/i,
    title: HIDE_OTHERS_HINT_TITLE,
    key: HIDE_OTHERS_HINT_KEY,
    prop: 'onHideOthers',
    allowDontShowAgain: true,
  },
  {
    name: /hide result for/i,
    title: HIDE_RESULT_HINT_TITLE,
    key: HIDE_RESULT_HINT_KEY,
    prop: 'onClose',
    allowDontShowAgain: true,
  },
  {
    name: /break out conversation with/i,
    title: BREAKOUT_HINT_TITLE,
    key: BREAKOUT_HINT_KEY,
    prop: 'onBreakout',
    allowDontShowAgain: false,
  },
] as const

describe('Result card header actions', () => {
  const model = {
    id: createModelId('gpt-4'),
    name: 'GPT-4',
  }
  const messages = [
    createMockConversationMessage({ type: 'user', content: 'Hello' }),
    createMockConversationMessage({ type: 'assistant', content: 'Hi there' }),
  ]

  beforeEach(() => {
    localStorage.clear()
    responsiveState.useModalForTooltips = false
    responsiveState.isMobileLayout = false
    responsiveState.isWideLayout = true
    responsiveState.isTouchDevice = false
    responsiveState.prefersFinePointerHover = true
    responsiveState.viewportWidth = 1200
  })

  function renderCard(handlers: Record<string, ReturnType<typeof vi.fn>> = {}) {
    const props = {
      onScreenshot: handlers.onScreenshot ?? vi.fn(),
      onCopyResponse: handlers.onCopyResponse ?? vi.fn(),
      onHideOthers: handlers.onHideOthers ?? vi.fn(),
      onClose: handlers.onClose ?? vi.fn(),
      onBreakout: handlers.onBreakout ?? vi.fn(),
      showBreakoutButton: true,
    }
    render(<ResultCard modelId={model.id} model={model} messages={messages} {...props} />)
    return props
  }

  describe('desktop', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    const HINT_MESSAGES = [
      COPY_FORMATTED_HINT_MESSAGE,
      COPY_RAW_HINT_MESSAGE,
      HIDE_OTHERS_HINT_MESSAGE,
      HIDE_RESULT_HINT_MESSAGE,
    ]

    function hintRoot(name: RegExp) {
      const root = screen.getByRole('button', { name }).closest('.models-action-hint')
      if (!root) throw new Error(`missing hint for ${name}`)
      return root
    }

    it('runs every action on click and shows text-only hints', async () => {
      const user = userEvent.setup()
      const props = renderCard()

      for (const action of ACTIONS) {
        expect(screen.queryByTestId(`${action.key}-dont-show-again`)).not.toBeInTheDocument()
      }
      expect(screen.queryByRole('checkbox', { name: 'Do not show again' })).not.toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      for (const message of HINT_MESSAGES) {
        expect(screen.getByText(message)).toBeInTheDocument()
      }
      expect(screen.queryByText(BREAKOUT_HINT_MESSAGE)).not.toBeInTheDocument()
      expect(
        screen.getByRole('tooltip', { name: COPY_FORMATTED_HINT_MESSAGE, hidden: true })
      ).toHaveTextContent('Copies a screenshot of this entire conversation.')

      for (const action of ACTIONS) {
        await user.click(screen.getByRole('button', { name: action.name }))
        expect(props[action.prop]).toHaveBeenCalledTimes(1)
        expect(getTooltipModalSuppressed(action.key)).toBe(false)
      }
    })

    it('keeps hints hidden during a brief hover and opens them after the delay', () => {
      vi.useFakeTimers()
      renderCard()
      expect(DESKTOP_ACTION_HINT_HOVER_DELAY_MS).toBeGreaterThanOrEqual(650)
      expect(DESKTOP_ACTION_HINT_HOVER_DELAY_MS).toBeLessThanOrEqual(700)

      const hideOthers = hintRoot(/hide all other results except/i)
      expect(hideOthers).not.toHaveClass('models-action-hint--open')

      fireEvent.pointerEnter(hideOthers)
      act(() => {
        vi.advanceTimersByTime(DESKTOP_ACTION_HINT_HOVER_DELAY_MS - 1)
      })
      expect(hideOthers).not.toHaveClass('models-action-hint--open')

      act(() => {
        vi.advanceTimersByTime(1)
      })
      expect(hideOthers).toHaveClass('models-action-hint--open')
      expect(screen.getByRole('tooltip', { name: HIDE_OTHERS_HINT_MESSAGE })).toBeInTheDocument()
      expect(screen.queryByRole('checkbox', { name: 'Do not show again' })).not.toBeInTheDocument()

      vi.useRealTimers()
    })

    it('cancels a pending hint when the pointer leaves or the button is pressed', () => {
      vi.useFakeTimers()
      const props = renderCard()
      const copyRaw = hintRoot(/copy raw chat history from/i)

      fireEvent.pointerEnter(copyRaw)
      act(() => {
        vi.advanceTimersByTime(200)
      })
      fireEvent.pointerLeave(copyRaw)
      act(() => {
        vi.advanceTimersByTime(DESKTOP_ACTION_HINT_HOVER_DELAY_MS)
      })
      expect(copyRaw).not.toHaveClass('models-action-hint--open')
      expect(props.onCopyResponse).not.toHaveBeenCalled()

      fireEvent.pointerEnter(copyRaw)
      act(() => {
        vi.advanceTimersByTime(200)
      })
      fireEvent.pointerDown(screen.getByRole('button', { name: /copy raw chat history from/i }))
      fireEvent.click(screen.getByRole('button', { name: /copy raw chat history from/i }))
      act(() => {
        vi.advanceTimersByTime(DESKTOP_ACTION_HINT_HOVER_DELAY_MS)
      })
      expect(copyRaw).not.toHaveClass('models-action-hint--open')
      expect(props.onCopyResponse).toHaveBeenCalledTimes(1)
      expect(getTooltipModalSuppressed(COPY_RAW_HINT_KEY)).toBe(false)

      vi.useRealTimers()
    })

    it('still shows a hint on desktop when tooltip suppression is already stored', () => {
      vi.useFakeTimers()
      localStorage.setItem(`composer-tooltip-modal-suppressed-${HIDE_OTHERS_HINT_KEY}`, 'true')
      localStorage.setItem(`composer-tooltip-modal-suppressed-${COPY_FORMATTED_HINT_KEY}`, 'true')
      renderCard()

      const hideOthers = hintRoot(/hide all other results except/i)
      expect(screen.getByText(HIDE_OTHERS_HINT_MESSAGE)).toBeInTheDocument()
      expect(screen.getByText(COPY_FORMATTED_HINT_MESSAGE)).toBeInTheDocument()
      expect(screen.queryByRole('checkbox', { name: 'Do not show again' })).not.toBeInTheDocument()

      fireEvent.pointerEnter(hideOthers)
      act(() => {
        vi.advanceTimersByTime(DESKTOP_ACTION_HINT_HOVER_DELAY_MS)
      })
      expect(hideOthers).toHaveClass('models-action-hint--open')
      expect(getTooltipModalSuppressed(HIDE_OTHERS_HINT_KEY)).toBe(true)

      vi.useRealTimers()
    })

    it('clears the hover timer on unmount', () => {
      vi.useFakeTimers()
      const clearSpy = vi.spyOn(window, 'clearTimeout')
      const { unmount } = render(
        <ResultCard modelId={model.id} model={model} messages={messages} onHideOthers={vi.fn()} />
      )
      fireEvent.pointerEnter(hintRoot(/hide all other results except/i))
      unmount()
      expect(clearSpy).toHaveBeenCalled()
      act(() => {
        vi.advanceTimersByTime(DESKTOP_ACTION_HINT_HOVER_DELAY_MS)
      })
      clearSpy.mockRestore()
      vi.useRealTimers()
    })

    it('opens the breakout hint only after the same hover delay', () => {
      vi.useFakeTimers()
      renderCard()
      const button = screen.getByTestId('breakout-button')
      const anchor = button.parentElement
      if (!anchor) throw new Error('missing breakout tooltip anchor')

      expect(screen.queryByRole('tooltip', { name: BREAKOUT_HINT_TITLE })).not.toBeInTheDocument()
      fireEvent.pointerEnter(anchor)
      act(() => {
        vi.advanceTimersByTime(DESKTOP_ACTION_HINT_HOVER_DELAY_MS - 1)
      })
      expect(screen.queryByRole('tooltip', { name: BREAKOUT_HINT_TITLE })).not.toBeInTheDocument()

      act(() => {
        vi.advanceTimersByTime(1)
      })
      expect(screen.getByRole('tooltip', { name: BREAKOUT_HINT_TITLE })).toBeInTheDocument()
      expect(screen.queryByText(BREAKOUT_HINT_MESSAGE)).not.toBeInTheDocument()
      expect(screen.queryByRole('checkbox', { name: 'Do not show again' })).not.toBeInTheDocument()

      fireEvent.pointerLeave(anchor)
      expect(screen.queryByRole('tooltip', { name: BREAKOUT_HINT_TITLE })).not.toBeInTheDocument()

      vi.useRealTimers()
    })
  })

  describe('touch', () => {
    beforeEach(() => {
      responsiveState.useModalForTooltips = true
      responsiveState.isMobileLayout = true
      responsiveState.isWideLayout = false
      responsiveState.isTouchDevice = true
      responsiveState.prefersFinePointerHover = false
      responsiveState.viewportWidth = 390
    })

    it.each(ACTIONS)('opens Proceed for $title and runs only after Proceed', async action => {
      const user = userEvent.setup()
      const props = renderCard()
      const button = screen.getByRole('button', { name: action.name })

      await user.click(button)

      expect(props[action.prop]).not.toHaveBeenCalled()
      const dialog = screen.getByRole('dialog', { name: action.title })
      expect(dialog).toBeInTheDocument()
      if (action.key === COPY_FORMATTED_HINT_KEY) {
        expect(dialog).toHaveTextContent(COPY_FORMATTED_HINT_MESSAGE)
      }
      expect(screen.getByRole('button', { name: 'Proceed' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Got it' })).not.toBeInTheDocument()
      if (action.allowDontShowAgain) {
        expect(screen.getByRole('checkbox', { name: 'Do not show again' })).toBeInTheDocument()
      } else {
        expect(
          screen.queryByRole('checkbox', { name: 'Do not show again' })
        ).not.toBeInTheDocument()
      }

      await user.click(screen.getByTestId('action-tooltip-modal-confirm'))

      expect(props[action.prop]).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it.each(ACTIONS)(
      'cancels $title from X, the backdrop, Escape, and Back without running',
      async action => {
        const user = userEvent.setup()
        const props = renderCard()
        const button = () => screen.getByRole('button', { name: action.name })

        await user.click(button())
        await user.click(screen.getByRole('button', { name: 'Close' }))
        expect(props[action.prop]).not.toHaveBeenCalled()
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

        await user.click(button())
        fireEvent.click(screen.getByRole('dialog', { name: action.title }))
        expect(props[action.prop]).not.toHaveBeenCalled()
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

        await user.click(button())
        await user.keyboard('{Escape}')
        expect(props[action.prop]).not.toHaveBeenCalled()
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

        await user.click(button())
        fireEvent(window, new PopStateEvent('popstate'))
        expect(props[action.prop]).not.toHaveBeenCalled()
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        })
      }
    )

    it('saves Do not show again on Proceed and on cancel for the four hints, never for breakout', async () => {
      const user = userEvent.setup()
      const props = renderCard()

      await user.click(screen.getByRole('button', { name: /screenshot entire conversation for/i }))
      await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
      await user.click(screen.getByRole('button', { name: 'Proceed' }))
      expect(getTooltipModalSuppressed(COPY_FORMATTED_HINT_KEY)).toBe(true)
      expect(props.onScreenshot).toHaveBeenCalledTimes(1)

      await user.click(screen.getByRole('button', { name: /screenshot entire conversation for/i }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(props.onScreenshot).toHaveBeenCalledTimes(2)

      await user.click(screen.getByRole('button', { name: /copy raw chat history from/i }))
      await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
      await user.click(screen.getByRole('button', { name: 'Close' }))
      expect(props.onCopyResponse).not.toHaveBeenCalled()
      expect(getTooltipModalSuppressed(COPY_RAW_HINT_KEY)).toBe(true)
      await user.click(screen.getByRole('button', { name: /copy raw chat history from/i }))
      expect(props.onCopyResponse).toHaveBeenCalledTimes(1)

      await user.click(screen.getByRole('button', { name: /hide all other results except/i }))
      await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
      fireEvent(window, new PopStateEvent('popstate'))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(props.onHideOthers).not.toHaveBeenCalled()
      expect(getTooltipModalSuppressed(HIDE_OTHERS_HINT_KEY)).toBe(true)

      await user.click(screen.getByRole('button', { name: /hide result for/i }))
      await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
      fireEvent.click(screen.getByRole('dialog', { name: HIDE_RESULT_HINT_TITLE }))
      expect(props.onClose).not.toHaveBeenCalled()
      expect(getTooltipModalSuppressed(HIDE_RESULT_HINT_KEY)).toBe(true)

      localStorage.setItem(`composer-tooltip-modal-suppressed-${BREAKOUT_HINT_KEY}`, 'true')
      await user.click(screen.getByRole('button', { name: /break out conversation with/i }))
      expect(screen.getByRole('dialog', { name: BREAKOUT_HINT_TITLE })).toBeInTheDocument()
      expect(screen.queryByRole('checkbox', { name: 'Do not show again' })).not.toBeInTheDocument()
      expect(props.onBreakout).not.toHaveBeenCalled()
      await user.click(screen.getByRole('button', { name: 'Close' }))
      expect(props.onBreakout).not.toHaveBeenCalled()
      expect(getTooltipModalSuppressed(BREAKOUT_HINT_KEY)).toBe(true)
    })

    it('does not run the action when the press that closes the sheet lands on the button', async () => {
      const props = renderCard()
      const button = screen.getByRole('button', { name: /screenshot entire conversation for/i })
      fireEvent.click(button)

      const close = screen.getByRole('button', { name: 'Close' })
      fireEvent.pointerDown(close, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
      fireEvent.pointerUp(document.body, {
        pointerId: 1,
        button: 0,
        bubbles: true,
        cancelable: true,
      })
      fireEvent.click(button)

      expect(props.onScreenshot).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('does not run the action twice when Proceed is released over the same button', () => {
      const props = renderCard()
      const button = screen.getByRole('button', { name: /copy raw chat history from/i })
      fireEvent.click(button)
      fireEvent.click(screen.getByRole('checkbox', { name: 'Do not show again' }))

      const proceed = screen.getByRole('button', { name: 'Proceed' })
      fireEvent.pointerDown(proceed, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
      fireEvent.click(proceed)
      fireEvent.click(button)

      expect(props.onCopyResponse).toHaveBeenCalledTimes(1)
    })

    it('opens the sheet from touchend and ignores the synthesized click', () => {
      const props = renderCard()
      const button = screen.getByRole('button', { name: /hide result for/i })

      fireEvent.touchEnd(button)
      fireEvent.click(button)

      expect(props.onClose).not.toHaveBeenCalled()
      expect(screen.getByRole('dialog', { name: HIDE_RESULT_HINT_TITLE })).toBeInTheDocument()
    })

    it('does not open a sheet or run an action while the tutorial disables the buttons', () => {
      const onScreenshot = vi.fn()
      render(
        <ResultCard
          modelId={model.id}
          model={model}
          messages={messages}
          isTutorialActive
          onScreenshot={onScreenshot}
        />
      )

      const button = screen.getByRole('button', { name: /screenshot entire conversation for/i })
      fireEvent.click(button)
      fireEvent.touchEnd(button)

      expect(onScreenshot).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })
})
