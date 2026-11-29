/**
 * Favorite controls on successful result cards.
 */
/// <reference types="@testing-library/jest-dom" />

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import {
  createMockConversationMessage,
  createMockModelConversation,
} from '../../../__tests__/utils'
import { createModelId } from '../../../types'
import {
  successfulVerdictModelIds,
  toggleFavorite,
  verdictControlsVisible,
} from '../../../utils/verdictSession'
import { ResultCard } from '../ResultCard'

vi.mock('../../../hooks', () => ({
  useResponsive: () => ({
    isSmallLayout: false,
    isMobileLayout: false,
    isTabletLayout: false,
    isCapabilityIconRowLayout: false,
    isWideLayout: true,
    viewportWidth: 1200,
    useModalForTooltips: false,
    isTouchDevice: false,
    prefersFinePointerHover: true,
  }),
}))

const alpha = createModelId('openai/alpha')
const beta = createModelId('openai/beta')
const failed = createModelId('openai/failed')

function cards() {
  return [
    createMockModelConversation({
      modelId: alpha,
      messages: [
        createMockConversationMessage({ type: 'user', content: 'Write python' }),
        createMockConversationMessage({ type: 'assistant', content: 'Alpha answer' }),
      ],
    }),
    createMockModelConversation({
      modelId: beta,
      messages: [
        createMockConversationMessage({ type: 'user', content: 'Write python' }),
        createMockConversationMessage({ type: 'assistant', content: 'Beta answer' }),
      ],
    }),
    createMockModelConversation({
      modelId: failed,
      messages: [
        createMockConversationMessage({ type: 'user', content: 'Write python' }),
        createMockConversationMessage({ type: 'assistant', content: 'Error: Model not available' }),
      ],
    }),
  ]
}

function FavoriteCards({
  tutorial = false,
  successCount,
}: {
  tutorial?: boolean
  successCount?: number
}) {
  const conversations = cards()
  const errorStates = { [failed]: true }
  const successes = successfulVerdictModelIds(conversations, errorStates)
  const show = verdictControlsVisible({
    enabled: true,
    tutorialActive: tutorial,
    finished: true,
    successCount: successCount ?? successes.length,
  })
  const visible = new Set(show ? successes : [])
  const [favorite, setFavorite] = useState<string | null>(null)

  return (
    <div>
      {conversations.map(conversation => (
        <ResultCard
          key={conversation.modelId}
          modelId={conversation.modelId}
          model={{ id: conversation.modelId, name: conversation.modelId }}
          messages={conversation.messages}
          isError={errorStates[conversation.modelId] === true}
          isTutorialActive={tutorial}
          showFavorite={visible.has(conversation.modelId)}
          favoriteSelected={favorite === conversation.modelId}
          onToggleFavorite={() =>
            setFavorite(current => toggleFavorite(current, conversation.modelId))
          }
          onCopyResponse={vi.fn()}
        />
      ))}
    </div>
  )
}

function cardOf(button: HTMLElement): HTMLElement {
  const card = button.closest('.result-card')
  if (!card) throw new Error('best response button is outside a result card')
  return card as HTMLElement
}

describe('best response buttons', () => {
  it('shows a single-select control under successful cards when two succeeded', async () => {
    const user = userEvent.setup()
    render(<FavoriteCards />)

    const buttons = screen.getAllByTestId('best-response-button')
    expect(buttons).toHaveLength(2)
    expect(screen.queryByTestId('favorite-button')).not.toBeInTheDocument()
    expect(
      document.querySelector('.header-buttons-container [data-testid="best-response-button"]')
    ).toBeNull()

    for (const button of buttons) {
      expect(button).toHaveAttribute('aria-pressed', 'false')
      expect(button).toHaveTextContent('Best Response')
      expect(button.querySelector('.best-response-check')).toBeTruthy()
      const content = cardOf(button).querySelector('.conversation-content')
      expect(content).toBeTruthy()
      expect(
        content!.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
    }

    buttons[0].focus()
    await user.keyboard('{Enter}')
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true')
    expect(buttons[0].getAttribute('aria-label')).toContain('Clear Best Response for')
    expect(buttons[1]).toHaveAttribute('aria-pressed', 'false')

    const selectedFlash = cardOf(buttons[0]).querySelector('[data-testid="logo-expand-flash"]')
    expect(selectedFlash).toHaveClass('logo-expand-flash', 'active', 'result-card-logo-flash')
    expect(selectedFlash?.querySelector('img')).toHaveAttribute('src', '/brand/logo.svg')
    expect(selectedFlash?.querySelector('img')).toHaveClass('logo-expand-flash-img')
    expect(cardOf(buttons[1]).querySelector('[data-testid="logo-expand-flash"]')).toBeNull()

    await user.click(buttons[1])
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'false')
    expect(buttons[1]).toHaveAttribute('aria-pressed', 'true')
    expect(cardOf(buttons[0]).querySelector('[data-testid="logo-expand-flash"]')).toBeNull()
    expect(cardOf(buttons[1]).querySelector('[data-testid="logo-expand-flash"]')).toHaveClass(
      'active'
    )

    await user.click(buttons[1])
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'false')
    expect(buttons[1]).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByTestId('logo-expand-flash')).not.toBeInTheDocument()
  })

  it('hides the control when fewer than two models succeeded or the tutorial is active', () => {
    const { rerender } = render(<FavoriteCards successCount={1} />)
    expect(screen.queryByTestId('best-response-button')).not.toBeInTheDocument()

    rerender(<FavoriteCards tutorial />)
    expect(screen.queryByTestId('best-response-button')).not.toBeInTheDocument()
  })

  it('skips the logo expand when motion is reduced', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
    const user = userEvent.setup()
    render(<FavoriteCards />)
    const button = screen.getAllByTestId('best-response-button')[0]
    await user.click(button)
    expect(button).toHaveClass('best-response-button--instant')
    expect(button).toHaveClass('best-response-button--selected')
    const flash = cardOf(button).querySelector('[data-testid="logo-expand-flash"]')
    expect(flash).toBeTruthy()
    expect(flash).not.toHaveClass('active')
    expect(flash).toHaveClass('logo-expand-flash--reduced')
    vi.restoreAllMocks()
  })
})
