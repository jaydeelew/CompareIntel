/**
 * Input capacity ring: visible on desktop, omitted on mobile.
 * Over-capacity reporting still runs when the ring is hidden.
 */
/// <reference types="@testing-library/jest-dom" />

import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { createMessageId, createModelId } from '../../../types'
import type { Model, ModelConversation } from '../../../types'
import { TokenUsageDisplay } from '../TokenUsageDisplay'

vi.mock('../../../services/compareService', () => ({
  estimateTokens: vi.fn(() =>
    Promise.resolve({
      input_tokens: 4,
      conversation_history_tokens: 0,
      total_input_tokens: 4,
    })
  ),
}))

function limitingModel(): Model {
  return {
    id: createModelId('openai/gpt-4'),
    name: 'GPT-4',
    description: '',
    category: 'gpt',
    provider: 'OpenAI',
    max_input_tokens: 50,
  }
}

function overCapacityConversation(): ModelConversation {
  return {
    modelId: createModelId('openai/gpt-4'),
    messages: [
      {
        id: createMessageId('m1'),
        type: 'user',
        content: 'prior turn',
        timestamp: '2026-01-01T00:00:00Z',
        input_tokens: 200,
      },
    ],
  }
}

const baseProps = {
  input: 'hello',
  selectedModels: [createModelId('openai/gpt-4')],
  conversations: [] as ModelConversation[],
  modelsByProvider: { OpenAI: [limitingModel()] },
  isFollowUpMode: false,
  attachedFiles: [],
}

describe('TokenUsageDisplay', () => {
  it('shows the capacity ring on desktop', () => {
    render(<TokenUsageDisplay {...baseProps} />)
    expect(document.querySelector('.token-usage-indicator')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Input Capacity Usage' })).not.toBeInTheDocument()
  })

  it('does not render the ring, tooltip, or info sheet on mobile', () => {
    render(<TokenUsageDisplay {...baseProps} hideIndicator isMobileLayout />)
    expect(document.querySelector('.token-usage-indicator')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Input Capacity Usage' })).not.toBeInTheDocument()
    expect(screen.queryByText(/of input capacity used/i)).not.toBeInTheDocument()
  })

  it('still reports over-capacity on mobile so submit can be blocked', async () => {
    const onTokenUsageInfoChange = vi.fn()
    render(
      <TokenUsageDisplay
        {...baseProps}
        hideIndicator
        isMobileLayout
        isFollowUpMode
        input=""
        conversations={[overCapacityConversation()]}
        onTokenUsageInfoChange={onTokenUsageInfoChange}
      />
    )

    expect(document.querySelector('.token-usage-indicator')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(onTokenUsageInfoChange).toHaveBeenCalledWith(
        expect.objectContaining({ isExceeded: true, totalInputTokens: 200 })
      )
    })
  })
})
