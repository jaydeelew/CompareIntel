/**
 * Per-message copy buttons: the You header copies the raw prompt, and both
 * headers use the Proceed sheet on touch.
 */
/// <reference types="@testing-library/jest-dom" />

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { RESULT_TAB } from '../../../types'
import {
  COPY_RESPONSE_FORMATTED_MESSAGE,
  COPY_RESPONSE_FORMATTED_TITLE,
  COPY_RESPONSE_MESSAGE_HINT_KEY,
  COPY_RESPONSE_RAW_MESSAGE,
  COPY_RESPONSE_RAW_TITLE,
  COPY_USER_PROMPT_HINT_KEY,
  COPY_USER_PROMPT_HINT_MESSAGE,
  COPY_USER_PROMPT_HINT_TITLE,
} from '../../comparison/messageCopyActionHints'
import { getTooltipModalSuppressed } from '../../comparison/tooltipModalStorage'
import { MessageBubble } from '../MessageBubble'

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

const CASES = [
  {
    type: 'user' as const,
    tab: RESULT_TAB.FORMATTED,
    content: 'Compare **this** prompt',
    name: COPY_USER_PROMPT_HINT_TITLE,
    title: COPY_USER_PROMPT_HINT_TITLE,
    message: COPY_USER_PROMPT_HINT_MESSAGE,
    key: COPY_USER_PROMPT_HINT_KEY,
  },
  {
    type: 'assistant' as const,
    tab: RESULT_TAB.FORMATTED,
    content: 'Rendered **reply**',
    name: 'Copy formatted message',
    title: COPY_RESPONSE_FORMATTED_TITLE,
    message: COPY_RESPONSE_FORMATTED_MESSAGE,
    key: COPY_RESPONSE_MESSAGE_HINT_KEY,
  },
  {
    type: 'assistant' as const,
    tab: RESULT_TAB.RAW,
    content: 'Rendered **reply**',
    name: 'Copy raw message',
    title: COPY_RESPONSE_RAW_TITLE,
    message: COPY_RESPONSE_RAW_MESSAGE,
    key: COPY_RESPONSE_MESSAGE_HINT_KEY,
  },
]

describe('Message copy buttons', () => {
  beforeEach(() => {
    localStorage.clear()
    responsiveState.useModalForTooltips = false
    responsiveState.isMobileLayout = false
    responsiveState.isWideLayout = true
    responsiveState.isTouchDevice = false
    responsiveState.prefersFinePointerHover = true
    responsiveState.viewportWidth = 1200
  })

  function renderBubble(
    spec: (typeof CASES)[number],
    onCopyMessage = vi.fn(),
    content = spec.content
  ) {
    render(
      <MessageBubble
        id={`${spec.type}-1`}
        type={spec.type}
        content={content}
        timestamp="2024-01-01T12:00:00Z"
        activeTab={spec.tab}
        modelId="openai/gpt-4"
        modelName="GPT-4"
        onCopyMessage={onCopyMessage}
      />
    )
    return onCopyMessage
  }

  describe('desktop', () => {
    it('copies the raw prompt from You and keeps the response button labels', async () => {
      const user = userEvent.setup()
      const onUser = vi.fn()
      const onAssistant = vi.fn()
      render(
        <>
          <MessageBubble
            id="user-1"
            type="user"
            content="  Compare **this** prompt  "
            timestamp="2024-01-01T12:00:00Z"
            activeTab={RESULT_TAB.FORMATTED}
            modelId="openai/gpt-4"
            onCopyMessage={onUser}
          />
          <MessageBubble
            id="assistant-1"
            type="assistant"
            content="Rendered **reply**"
            timestamp="2024-01-01T12:00:01Z"
            activeTab={RESULT_TAB.FORMATTED}
            modelId="openai/gpt-4"
            modelName="GPT-4"
            onCopyMessage={onAssistant}
          />
        </>
      )

      expect(screen.getByText(COPY_USER_PROMPT_HINT_MESSAGE)).toBeInTheDocument()
      expect(screen.getByText(COPY_RESPONSE_FORMATTED_MESSAGE)).toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Proceed' })).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: COPY_USER_PROMPT_HINT_TITLE }))
      await user.click(screen.getByRole('button', { name: 'Copy formatted message' }))

      expect(onUser).toHaveBeenCalledTimes(1)
      expect(onUser).toHaveBeenCalledWith('Compare **this** prompt')
      expect(onAssistant).toHaveBeenCalledTimes(1)
      expect(onAssistant).toHaveBeenCalledWith('Rendered **reply**')
    })

    it('labels the raw-tab response button without changing its click', async () => {
      const user = userEvent.setup()
      const onCopy = renderBubble(CASES[2])

      expect(screen.getByText(COPY_RESPONSE_RAW_MESSAGE)).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Copy raw message' }))

      expect(onCopy).toHaveBeenCalledWith('Rendered **reply**')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('saves Do not show again from the You hover hint without copying', async () => {
      const user = userEvent.setup()
      const onCopy = renderBubble(CASES[0])

      await user.click(screen.getByTestId(`${COPY_USER_PROMPT_HINT_KEY}-dont-show-again`))

      expect(getTooltipModalSuppressed(COPY_USER_PROMPT_HINT_KEY)).toBe(true)
      expect(onCopy).not.toHaveBeenCalled()
      expect(screen.queryByText(COPY_USER_PROMPT_HINT_MESSAGE)).not.toBeInTheDocument()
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

    it.each(CASES)('opens Proceed for $title and copies only after Proceed', async spec => {
      const user = userEvent.setup()
      const onCopy = renderBubble(spec)
      const button = screen.getByRole('button', { name: spec.name })

      await user.click(button)

      expect(onCopy).not.toHaveBeenCalled()
      const dialog = screen.getByRole('dialog', { name: spec.title })
      expect(dialog).toHaveTextContent(spec.message)
      expect(screen.getByRole('button', { name: 'Proceed' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Got it' })).not.toBeInTheDocument()
      expect(screen.getByRole('checkbox', { name: 'Do not show again' })).toBeInTheDocument()
      if (spec.type === 'user') {
        expect(screen.queryByText('Screenshot formatted message')).not.toBeInTheDocument()
      }

      await user.click(screen.getByTestId('action-tooltip-modal-confirm'))

      expect(onCopy).toHaveBeenCalledTimes(1)
      expect(onCopy).toHaveBeenCalledWith(spec.content)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it.each(CASES)(
      'cancels $title from X, the backdrop, Escape, and Back without copying',
      async spec => {
        const user = userEvent.setup()
        const onCopy = renderBubble(spec)
        const button = () => screen.getByRole('button', { name: spec.name })

        await user.click(button())
        await user.click(screen.getByRole('button', { name: 'Close' }))
        expect(onCopy).not.toHaveBeenCalled()
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

        await user.click(button())
        fireEvent.click(screen.getByRole('dialog', { name: spec.title }))
        expect(onCopy).not.toHaveBeenCalled()
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

        await user.click(button())
        await user.keyboard('{Escape}')
        expect(onCopy).not.toHaveBeenCalled()
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

        await user.click(button())
        fireEvent(window, new PopStateEvent('popstate'))
        expect(onCopy).not.toHaveBeenCalled()
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        })
      }
    )

    it('saves Do not show again for the prompt on Proceed and on cancel', async () => {
      const user = userEvent.setup()
      const onCopy = renderBubble(CASES[0])
      const button = () => screen.getByRole('button', { name: COPY_USER_PROMPT_HINT_TITLE })

      await user.click(button())
      await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
      await user.click(screen.getByRole('button', { name: 'Close' }))

      expect(onCopy).not.toHaveBeenCalled()
      expect(getTooltipModalSuppressed(COPY_USER_PROMPT_HINT_KEY)).toBe(true)

      await user.click(button())
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(onCopy).toHaveBeenCalledTimes(1)
    })

    it('saves Do not show again for the response on Proceed, then later presses copy immediately', async () => {
      const user = userEvent.setup()
      const onCopy = renderBubble(CASES[1])

      await user.click(screen.getByRole('button', { name: 'Copy formatted message' }))
      await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
      await user.click(screen.getByRole('button', { name: 'Proceed' }))

      expect(getTooltipModalSuppressed(COPY_RESPONSE_MESSAGE_HINT_KEY)).toBe(true)
      expect(onCopy).toHaveBeenCalledTimes(1)

      await user.click(screen.getByRole('button', { name: 'Copy formatted message' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(onCopy).toHaveBeenCalledTimes(2)
    })

    it('keeps the response preference when the card switches to the raw tab', async () => {
      const user = userEvent.setup()
      const onCopy = vi.fn()
      const { rerender } = render(
        <MessageBubble
          id="assistant-1"
          type="assistant"
          content="Rendered **reply**"
          timestamp="2024-01-01T12:00:00Z"
          activeTab={RESULT_TAB.FORMATTED}
          modelId="openai/gpt-4"
          modelName="GPT-4"
          onCopyMessage={onCopy}
        />
      )

      await user.click(screen.getByRole('button', { name: 'Copy formatted message' }))
      await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
      await user.click(screen.getByRole('button', { name: 'Close' }))
      expect(onCopy).not.toHaveBeenCalled()

      rerender(
        <MessageBubble
          id="assistant-1"
          type="assistant"
          content="Rendered **reply**"
          timestamp="2024-01-01T12:00:00Z"
          activeTab={RESULT_TAB.RAW}
          modelId="openai/gpt-4"
          modelName="GPT-4"
          onCopyMessage={onCopy}
        />
      )

      await user.click(screen.getByRole('button', { name: 'Copy raw message' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(onCopy).toHaveBeenCalledTimes(1)
      expect(onCopy).toHaveBeenCalledWith('Rendered **reply**')
    })

    it('does not copy when the press that closes the sheet lands on the button', () => {
      const onCopy = renderBubble(CASES[0])
      const button = screen.getByRole('button', { name: COPY_USER_PROMPT_HINT_TITLE })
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

      expect(onCopy).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('does not copy twice when Proceed is released over the response button', () => {
      const onCopy = renderBubble(CASES[1])
      const button = screen.getByRole('button', { name: 'Copy formatted message' })
      fireEvent.click(button)

      const proceed = screen.getByRole('button', { name: 'Proceed' })
      fireEvent.pointerDown(proceed, { pointerId: 1, button: 0, bubbles: true, cancelable: true })
      fireEvent.click(proceed)
      fireEvent.click(button)

      expect(onCopy).toHaveBeenCalledTimes(1)
    })

    it('opens the sheet from touchend and ignores the synthesized click', () => {
      const onCopy = renderBubble(CASES[1])
      const button = screen.getByRole('button', { name: 'Copy formatted message' })

      fireEvent.touchEnd(button)
      fireEvent.click(button)

      expect(onCopy).not.toHaveBeenCalled()
      expect(
        screen.getByRole('dialog', { name: COPY_RESPONSE_FORMATTED_TITLE })
      ).toBeInTheDocument()
    })

    it('does not open a sheet or copy while the tutorial disables the button', () => {
      const onCopy = vi.fn()
      render(
        <MessageBubble
          id="user-1"
          type="user"
          content="Prompt"
          timestamp="2024-01-01T12:00:00Z"
          onCopyMessage={onCopy}
          copyButtonDisabled
        />
      )

      const button = screen.getByRole('button', { name: COPY_USER_PROMPT_HINT_TITLE })
      fireEvent.click(button)
      fireEvent.touchEnd(button)

      expect(onCopy).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })
})
