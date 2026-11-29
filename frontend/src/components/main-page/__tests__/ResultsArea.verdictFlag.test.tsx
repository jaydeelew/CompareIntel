import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { createMockConversationMessage } from '../../../__tests__/utils'
import { isVerdictPanelEnabled } from '../../../config/featureFlags'
import { createModelId } from '../../../types'
import type { ResultsAreaProps } from '../ResultsArea'
import { ResultsArea } from '../ResultsArea'

vi.mock('../../../config/featureFlags', () => ({
  isVerdictPanelEnabled: vi.fn(),
}))

vi.mock('../../comparison/ResultsDisplay', () => ({
  ResultsDisplay: ({
    onToggleFavorite,
    favoriteModelIds,
    favoriteModelId,
  }: {
    onToggleFavorite?: (modelId: string) => void
    favoriteModelIds?: ReadonlySet<string>
    favoriteModelId?: string | null
  }) => (
    <div data-testid="results-display-stub">
      <span data-testid="stub-favorite">{favoriteModelId ?? ''}</span>
      {Array.from(favoriteModelIds ?? []).map(modelId => (
        <button
          key={modelId}
          type="button"
          data-testid="stub-best-response"
          data-model-id={modelId}
          onClick={() => onToggleFavorite?.(modelId)}
        >
          Best Response
        </button>
      ))}
    </div>
  ),
}))

const baseProps: ResultsAreaProps = {
  conversations: [
    {
      modelId: 'openai/gpt-4o',
      modelName: 'GPT-4o',
      messages: [
        {
          id: 'm1',
          role: 'user',
          content: 'Hello',
          timestamp: new Date().toISOString(),
        },
        {
          id: 'm2',
          role: 'assistant',
          content: 'Hi there',
          timestamp: new Date().toISOString(),
        },
      ],
    },
  ],
  closedCards: new Set(),
  allModels: [{ id: 'openai/gpt-4o', name: 'GPT-4o' }],
  activeResultTabs: {},
  modelProcessingStates: {},
  modelErrorStates: {},
  breakoutPhase: 'idle',
  isScrollLocked: false,
  showExportMenu: false,
  isMobileLayout: false,
  exportMenuRef: { current: null },
  onToggleScrollLock: vi.fn(),
  onToggleExportMenu: vi.fn(),
  onExport: vi.fn(),
  onShowAllResults: vi.fn(),
  onScreenshot: vi.fn(),
  onCopyResponse: vi.fn(),
  onCloseCard: vi.fn(),
  onSwitchTab: vi.fn(),
  onBreakout: vi.fn(),
  onHideOthers: vi.fn(),
  onCopyMessage: vi.fn(),
}

function readyProps(): ResultsAreaProps {
  const alpha = createModelId('openai/alpha')
  const beta = createModelId('openai/beta')
  return {
    ...baseProps,
    allModels: [
      { id: alpha, name: 'Alpha' },
      { id: beta, name: 'Beta' },
    ],
    conversations: [alpha, beta].map(modelId => ({
      modelId,
      messages: [
        createMockConversationMessage({ type: 'user', content: 'Hello' }),
        createMockConversationMessage({ type: 'assistant', content: `${modelId} reply` }),
      ],
    })),
  }
}

describe('ResultsArea verdict feature flag', () => {
  it('does not render the verdict panel when the flag is off', () => {
    vi.mocked(isVerdictPanelEnabled).mockReturnValue(false)

    render(<ResultsArea {...baseProps} />)

    expect(screen.queryByTestId('verdict-panel')).not.toBeInTheDocument()
    expect(screen.queryByTestId('verdict-button')).not.toBeInTheDocument()
    expect(screen.queryByTestId('stub-best-response')).not.toBeInTheDocument()
  })

  it('shows a collapsed panel below the results only after a best response is selected', async () => {
    vi.mocked(isVerdictPanelEnabled).mockReturnValue(true)
    const user = userEvent.setup()
    const ready = readyProps()

    const view = render(
      <MemoryRouter>
        <ResultsArea {...ready} />
      </MemoryRouter>
    )

    expect(screen.queryByTestId('verdict-button')).not.toBeInTheDocument()
    expect(screen.queryByTestId('verdict-panel')).not.toBeInTheDocument()
    expect(screen.getAllByTestId('stub-best-response')).toHaveLength(2)

    await user.click(screen.getAllByTestId('stub-best-response')[0])

    const panel = screen.getByTestId('verdict-panel')
    const results = screen.getByTestId('results-display-stub')
    expect(panel.closest('.results-section')).toBeNull()
    expect(results.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(panel).not.toHaveClass('verdict-panel--expanded')
    expect(panel).not.toHaveClass('verdict-panel--sheet')
    expect(panel).not.toHaveClass('verdict-panel--popover')

    const toggle = screen.getByTestId('verdict-toggle')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveAttribute('aria-controls', 'verdict-panel-body')
    expect(screen.getByRole('heading', { name: 'Your verdict', hidden: true })).not.toBeVisible()
    expect(screen.getByTestId('verdict-current-pick')).toHaveTextContent('Alpha')

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(panel).toHaveClass('verdict-panel--expanded')
    expect(screen.getByRole('heading', { name: 'Your verdict' })).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Popular rating sites' })).toBeVisible()

    await user.click(screen.getAllByTestId('stub-best-response')[0])
    expect(screen.queryByTestId('verdict-panel')).not.toBeInTheDocument()

    view.rerender(
      <MemoryRouter>
        <ResultsArea {...ready} isTutorialActive />
      </MemoryRouter>
    )
    expect(screen.queryByTestId('verdict-button')).not.toBeInTheDocument()
    expect(screen.queryByTestId('verdict-panel')).not.toBeInTheDocument()
    expect(screen.queryByTestId('stub-best-response')).not.toBeInTheDocument()
  })

  it('collapses again when the pick moves to another model and stays inline on mobile', async () => {
    vi.mocked(isVerdictPanelEnabled).mockReturnValue(true)
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <ResultsArea {...readyProps()} isMobileLayout />
      </MemoryRouter>
    )

    const picks = screen.getAllByTestId('stub-best-response')
    await user.click(picks[0])
    await user.click(screen.getByTestId('verdict-toggle'))
    expect(screen.getByTestId('verdict-toggle')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByTestId('verdict-sheet-scrim')).not.toBeInTheDocument()

    await user.click(picks[1])
    expect(screen.getByTestId('verdict-panel')).toBeInTheDocument()
    expect(screen.getByTestId('verdict-toggle')).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByTestId('verdict-current-pick')).toHaveTextContent('Beta')
    expect(screen.getByRole('heading', { name: 'Your verdict', hidden: true })).not.toBeVisible()
  })

  it('keeps the panel hidden while a model is still running or only one succeeded', () => {
    vi.mocked(isVerdictPanelEnabled).mockReturnValue(true)
    const alpha = createModelId('openai/alpha')
    const one = {
      ...baseProps,
      conversations: [
        {
          modelId: alpha,
          messages: [
            createMockConversationMessage({ type: 'user', content: 'Hello' }),
            createMockConversationMessage({ type: 'assistant', content: 'Only one' }),
          ],
        },
      ],
    }
    const { rerender } = render(
      <MemoryRouter>
        <ResultsArea {...one} />
      </MemoryRouter>
    )
    expect(screen.queryByTestId('verdict-button')).not.toBeInTheDocument()
    expect(screen.queryByTestId('verdict-panel')).not.toBeInTheDocument()
    expect(screen.queryByTestId('stub-best-response')).not.toBeInTheDocument()

    rerender(
      <MemoryRouter>
        <ResultsArea
          {...one}
          isComparisonLoading
          conversations={[
            one.conversations[0],
            {
              modelId: createModelId('openai/beta'),
              messages: [
                createMockConversationMessage({ type: 'user', content: 'Hello' }),
                createMockConversationMessage({ type: 'assistant', content: 'Second' }),
              ],
            },
          ]}
        />
      </MemoryRouter>
    )
    expect(screen.queryByTestId('verdict-button')).not.toBeInTheDocument()
    expect(screen.queryByTestId('verdict-panel')).not.toBeInTheDocument()
  })
})
