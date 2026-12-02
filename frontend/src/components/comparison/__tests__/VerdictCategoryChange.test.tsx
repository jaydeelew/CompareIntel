/**
 * Backend category wins over the client keyword match, and Change can re-tag it.
 */
/// <reference types="@testing-library/jest-dom" />

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import {
  createMockConversationMessage,
  createMockModelConversation,
} from '../../../__tests__/utils'
import { createModelId } from '../../../types'
import { VerdictPanel } from '../VerdictPanel'

vi.mock('../../../services/verdictCategoryApi', () => ({
  getConversationCategory: vi.fn().mockResolvedValue({
    conversation_id: 12,
    category: 'legal',
    category_source: 'model',
    category_confidence: 0.9,
    classifier_version: 'phase3-v1',
  }),
  retagConversation: vi.fn().mockResolvedValue({
    conversation_id: 12,
    category: 'writing',
    category_source: 'user',
    category_confidence: 1,
    classifier_version: 'phase3-v1',
  }),
}))

function renderPanel(ui: ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>)
}

function verdictToken(category: string, source = 'heuristic', confidence = 0.9): string {
  const body = btoa(
    JSON.stringify({
      category,
      category_source: source,
      category_confidence: confidence,
    })
  )
  return `${body}.test`
}

describe('Verdict category label', () => {
  it('uses the backend category when the client heuristic would not match', async () => {
    const modelId = createModelId('openai/gpt-4o-mini')
    renderPanel(
      <VerdictPanel
        expanded
        onToggle={vi.fn()}
        favoriteModelName={null}
        onPickFavorite={vi.fn()}
        verdictToken={verdictToken('general')}
        conversations={[
          createMockModelConversation({
            modelId,
            messages: [
              createMockConversationMessage({ type: 'user', content: 'hello there' }),
              createMockConversationMessage({ type: 'assistant', content: 'Hi!' }),
            ],
          }),
        ]}
        allModels={[{ id: modelId, name: 'GPT-4o mini' }]}
      />
    )

    await waitFor(() => {
      expect(screen.getByTestId('verdict-help-me-choose')).toHaveTextContent('General')
    })
    expect(screen.queryByText(/does not match a Help Me Choose category/i)).not.toBeInTheDocument()
  })

  it('shows Change and saves a new category for this conversation', async () => {
    const user = userEvent.setup()
    const modelId = createModelId('openai/gpt-4o-mini')
    const { retagConversation } = await import('../../../services/verdictCategoryApi')

    renderPanel(
      <VerdictPanel
        expanded
        onToggle={vi.fn()}
        favoriteModelName={null}
        onPickFavorite={vi.fn()}
        verdictToken={verdictToken('coding')}
        verdictConversationRaw={12}
        conversations={[
          createMockModelConversation({
            modelId,
            messages: [
              createMockConversationMessage({
                type: 'user',
                content: 'Write a Python function',
              }),
              createMockConversationMessage({ type: 'assistant', content: 'def f(): pass' }),
            ],
          }),
        ]}
        allModels={[{ id: modelId, name: 'GPT-4o mini' }]}
      />
    )

    await user.click(await screen.findByTestId('verdict-category-change'))
    await user.selectOptions(screen.getByTestId('verdict-category-select'), 'writing')
    await user.click(screen.getByTestId('verdict-category-save'))

    await waitFor(() => {
      expect(retagConversation).toHaveBeenCalledWith(12, 'writing')
    })
    expect(screen.getByTestId('verdict-help-me-choose')).toHaveTextContent('Best for writing')
  })
})
