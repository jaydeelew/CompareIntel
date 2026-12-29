/**
 * VerdictPanel — your pick, public rating snapshot, this-run metrics.
 */
/// <reference types="@testing-library/jest-dom" />

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import {
  createMockConversationMessage,
  createMockModelConversation,
} from '../../../__tests__/utils'
import { createModelId } from '../../../types'
import { VERDICT_METHODOLOGY_PATH } from '../../../utils/verdictCopy'
import { VerdictPanel } from '../VerdictPanel'

function renderPanel(ui: ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>)
}

describe('VerdictPanel', () => {
  it('shows your pick, the best ranked selected model, and cheapest/fastest pills', async () => {
    const user = userEvent.setup()
    const gpt = createModelId('openai/gpt-5')
    const cheap = createModelId('openai/gpt-4o-mini')
    const onOpenHelpMeChoose = vi.fn()
    const onPickFavorite = vi.fn()

    renderPanel(
      <VerdictPanel
        expanded
        onToggle={vi.fn()}
        favoriteModelName="GPT-4o mini"
        onPickFavorite={onPickFavorite}
        conversations={[
          createMockModelConversation({
            modelId: gpt,
            messages: [
              createMockConversationMessage({
                type: 'user',
                content: 'Write a Python function to parse JSON',
                timestamp: '2026-01-01T00:00:00.000Z',
              }),
              createMockConversationMessage({
                type: 'assistant',
                content: 'def parse_json(text):\n    return json.loads(text)',
                timestamp: '2026-01-01T00:00:02.000Z',
                cost_usd: 0.012,
                latency_ms: 2000,
              }),
            ],
          }),
          createMockModelConversation({
            modelId: cheap,
            messages: [
              createMockConversationMessage({
                type: 'user',
                content: 'Write a Python function to parse JSON',
                timestamp: '2026-01-01T00:00:00.000Z',
              }),
              createMockConversationMessage({
                type: 'assistant',
                content: 'def parse_json(text):\n    return json.loads(text)',
                timestamp: '2026-01-01T00:00:01.000Z',
                cost_usd: 0.001,
                latency_ms: 800,
              }),
            ],
          }),
        ]}
        allModels={[
          { id: gpt, name: 'GPT-5' },
          { id: cheap, name: 'GPT-4o mini' },
        ]}
        onOpenHelpMeChoose={onOpenHelpMeChoose}
      />
    )

    const panel = screen.getByTestId('verdict-panel')
    expect(panel).not.toHaveAttribute('role', 'dialog')
    expect(panel.tagName).not.toBe('ASIDE')
    expect(panel).toHaveClass('verdict-panel--expanded')
    expect(screen.getByTestId('verdict-toggle')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('heading', { name: 'Verdict' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Your verdict' })).toBeInTheDocument()
    expect(screen.getByTestId('verdict-current-pick')).toHaveTextContent('GPT-4o mini')
    expect(screen.queryByTestId('verdict-pick-favorite')).not.toBeInTheDocument()

    // VerdictRankings is lazy-loaded with the ranking tables. The first wait
    // covers that chunk; later tests reuse the already imported module.
    expect(
      await screen.findByTestId('verdict-popular-model', {}, { timeout: 15_000 })
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Popular rating sites' })).toBeInTheDocument()
    expect(screen.getAllByTestId('verdict-popular-model')).toHaveLength(1)
    expect(screen.getByTestId('verdict-popular-model')).toHaveTextContent('GPT-5')
    expect(screen.getByTestId('verdict-popular-category')).toHaveTextContent('Best for coding')
    expect(screen.queryByText('Claude Fable 5.2')).not.toBeInTheDocument()
    expect(screen.getByTestId('verdict-popular-source-lead')).toHaveTextContent(
      'Highest on the Best for coding board among the models you compared. This ranking comes from public rating sites.'
    )
    const sources = screen.getByTestId('verdict-popular-source')
    expect(sources.tagName).toBe('UL')
    expect(sources).toHaveTextContent('LM Arena Code Arena')
    expect(sources).toHaveTextContent('How people prefer coding answers')
    expect(sources).not.toHaveTextContent(/votes/i)
    expect(sources).not.toHaveTextContent(/percentile/i)
    expect(screen.getByTestId('verdict-popular-asof')).toHaveTextContent('As of December 23, 2026')
    const sourceLink = screen.getByRole('link', { name: /LM Arena Code Arena on arena.ai/i })
    expect(sourceLink).toHaveAttribute('href', 'https://arena.ai')
    expect(sourceLink).toHaveAttribute('target', '_blank')
    expect(sourceLink.getAttribute('rel')).toContain('noopener')
    const sourcesToggle = screen.getByRole('button', { name: 'Sources' })
    expect(sourcesToggle).toHaveAttribute('aria-expanded', 'true')
    expect(sourcesToggle).toHaveAttribute('aria-controls', sources.id)
    await user.click(sourcesToggle)
    expect(sourcesToggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByTestId('verdict-popular-source')).not.toBeVisible()
    await user.click(sourcesToggle)
    expect(screen.getByRole('link', { name: /LM Arena Code Arena/i })).toBeInTheDocument()
    expect(screen.getByTestId('verdict-popular-partial')).toHaveTextContent(
      'Based on 1 of 2 selected models (no data for GPT-4o mini)'
    )
    expect(screen.queryByText(/not enough votes/i)).not.toBeInTheDocument()
    expect(screen.getByTestId('verdict-community-fallback')).toHaveTextContent('benchmark-based')
    expect(screen.getByTestId('verdict-community-model')).toHaveTextContent('GPT-5')
    expect(screen.getByTestId('verdict-community-category')).toHaveTextContent('Best for coding')
    expect(screen.getByTestId('verdict-community-partial')).toHaveTextContent(
      'Based on 1 of 2 selected models (no data for GPT-4o mini)'
    )
    expect(screen.queryByTestId('verdict-community-source')).not.toBeInTheDocument()

    expect(screen.getByText('this run, via OpenRouter')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: /response time/i })).toBeInTheDocument()
    expect(screen.getByText('Cheapest here').closest('td')).toHaveTextContent('$0.0010')
    expect(screen.getByText('Fastest here').closest('td')).toHaveTextContent('800ms')
    expect(screen.getByText('List $0.38/1M')).toBeInTheDocument()

    const docsLink = screen.getByTestId('verdict-how-this-works')
    expect(docsLink).toHaveTextContent('How this works')
    expect(docsLink).toHaveAttribute('href', VERDICT_METHODOLOGY_PATH)

    await screen.findByTestId('verdict-category-change')
    const chooseLink = screen.getByTestId('verdict-help-me-choose')
    expect(chooseLink).toHaveTextContent('Best for coding')
    await user.click(chooseLink)
    expect(onOpenHelpMeChoose).toHaveBeenCalledWith({ scrollToCategoryId: 'coding' })
  })

  it('prompts to pick a favorite and scrolls via the callback when nothing is selected', async () => {
    const user = userEvent.setup()
    const onPickFavorite = vi.fn()
    const modelId = createModelId('openai/gpt-4o-mini')

    renderPanel(
      <VerdictPanel
        expanded
        onToggle={vi.fn()}
        favoriteModelName={null}
        onPickFavorite={onPickFavorite}
        conversations={[
          createMockModelConversation({
            modelId,
            messages: [
              createMockConversationMessage({
                type: 'user',
                content: 'hello there',
                timestamp: '2026-01-01T00:00:00.000Z',
              }),
              createMockConversationMessage({
                type: 'assistant',
                content: 'Hi!',
                cost_usd: null,
                latency_ms: null,
                timestamp: '2026-01-01T00:00:00.000Z',
              }),
            ],
          }),
        ]}
        allModels={[{ id: modelId, name: 'GPT-4o mini' }]}
        communityVotes={{
          qualified: true,
          rows: [{ modelId, votes: 800, opponents: 8 }],
        }}
      />
    )

    expect(screen.queryByTestId('verdict-current-pick')).not.toBeInTheDocument()
    expect(await screen.findByText(/does not match a Help Me Choose category/i)).toBeInTheDocument()
    expect(screen.queryByTestId('verdict-community-votes')).not.toBeInTheDocument()
    await user.click(screen.getByTestId('verdict-pick-favorite'))
    expect(onPickFavorite).toHaveBeenCalledTimes(1)
    expect(await screen.findByTestId('verdict-popular-rating')).toHaveTextContent(
      /does not match a Help Me Choose category/i
    )
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('List $0.38/1M')).toBeInTheDocument()
    expect(screen.queryByText('Cheapest here')).not.toBeInTheDocument()
    expect(screen.queryByText('Fastest here')).not.toBeInTheDocument()
  })

  it('keeps the verdict collapsed until the header control is activated', async () => {
    const user = userEvent.setup()
    const onToggle = vi.fn()
    const modelId = createModelId('openai/gpt-5')
    const panel = (
      <VerdictPanel
        expanded={false}
        onToggle={onToggle}
        favoriteModelName="GPT-5"
        onPickFavorite={vi.fn()}
        conversations={[
          createMockModelConversation({
            modelId,
            messages: [
              createMockConversationMessage({ type: 'user', content: 'hello there' }),
              createMockConversationMessage({ type: 'assistant', content: 'Hi!' }),
            ],
          }),
        ]}
        allModels={[{ id: modelId, name: 'GPT-5' }]}
      />
    )
    const view = renderPanel(panel)

    const toggle = screen.getByTestId('verdict-toggle')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveAttribute('aria-controls', 'verdict-panel-body')
    expect(screen.getByTestId('verdict-panel')).not.toHaveClass('verdict-panel--sheet')
    expect(screen.getByTestId('verdict-panel')).not.toHaveClass('verdict-panel--popover')
    expect(screen.queryByTestId('verdict-sheet-scrim')).not.toBeInTheDocument()
    expect(screen.queryByTestId('verdict-button')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Your verdict', hidden: true })).not.toBeVisible()
    expect(screen.getByTestId('verdict-current-pick')).not.toBeVisible()

    toggle.focus()
    await user.keyboard('{Enter}')
    expect(onToggle).toHaveBeenCalledTimes(1)

    view.rerender(
      <MemoryRouter>
        <VerdictPanel
          expanded
          onToggle={onToggle}
          favoriteModelName="GPT-5"
          onPickFavorite={vi.fn()}
          conversations={[
            createMockModelConversation({
              modelId,
              messages: [
                createMockConversationMessage({ type: 'user', content: 'hello there' }),
                createMockConversationMessage({ type: 'assistant', content: 'Hi!' }),
              ],
            }),
          ]}
          allModels={[{ id: modelId, name: 'GPT-5' }]}
        />
      </MemoryRouter>
    )
    expect(screen.getByTestId('verdict-toggle')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('heading', { name: 'Your verdict' })).toBeVisible()
    expect(screen.getByTestId('verdict-current-pick')).toBeVisible()
    expect(await screen.findByText(/does not match a Help Me Choose category/i)).toBeInTheDocument()
  })

  it('says when none of the compared models are on the rating list', async () => {
    const missing = createModelId('example/not-on-a-board')

    renderPanel(
      <VerdictPanel
        expanded
        onToggle={vi.fn()}
        favoriteModelName="Missing"
        onPickFavorite={vi.fn()}
        conversations={[
          createMockModelConversation({
            modelId: missing,
            messages: [
              createMockConversationMessage({
                type: 'user',
                content: 'Write a Python function to parse JSON',
              }),
              createMockConversationMessage({ type: 'assistant', content: 'def parse(): pass' }),
            ],
          }),
        ]}
        allModels={[{ id: missing, name: 'Missing' }]}
      />
    )

    expect(await screen.findByTestId('verdict-popular-empty')).toHaveTextContent(
      'No ranking data for these models in Best for coding yet.'
    )
    expect(screen.queryByTestId('verdict-popular-model')).not.toBeInTheDocument()
    expect(screen.queryByText('Claude Fable 5.2')).not.toBeInTheDocument()
    expect(screen.queryByText(/general/i)).not.toBeInTheDocument()
    expect(screen.getByTestId('verdict-community-fallback')).toHaveTextContent('benchmark-based')
    expect(screen.getByTestId('verdict-community-empty')).toHaveTextContent(
      'No ranking data for these models in Best for coding yet.'
    )
    expect(screen.queryByTestId('verdict-community-model')).not.toBeInTheDocument()
  })

  it('shows one community winner among the selected models when votes have qualified', async () => {
    const gpt = createModelId('openai/gpt-5')
    const grok = createModelId('x-ai/grok-4.7')

    renderPanel(
      <VerdictPanel
        expanded
        onToggle={vi.fn()}
        favoriteModelName="GPT-5"
        onPickFavorite={vi.fn()}
        conversations={[
          createMockModelConversation({
            modelId: grok,
            messages: [
              createMockConversationMessage({
                type: 'user',
                content: 'Write a Python function to parse JSON',
              }),
              createMockConversationMessage({ type: 'assistant', content: 'ok' }),
            ],
          }),
          createMockModelConversation({
            modelId: gpt,
            messages: [
              createMockConversationMessage({
                type: 'user',
                content: 'Write a Python function to parse JSON',
              }),
              createMockConversationMessage({ type: 'assistant', content: 'ok' }),
            ],
          }),
        ]}
        allModels={[
          { id: gpt, name: 'GPT-5' },
          { id: grok, name: 'Grok 4.7' },
        ]}
        communityVotes={{
          qualified: true,
          rows: [
            { modelId: 'anthropic/claude-fable-5.2', votes: 9000, opponents: 30 },
            { modelId: gpt, votes: 250, opponents: 6 },
            { modelId: grok, votes: 250, opponents: 8 },
          ],
        }}
      />
    )

    expect(await screen.findByTestId('verdict-popular-model')).toHaveTextContent('Grok 4.7')
    expect(screen.getAllByTestId('verdict-popular-model')).toHaveLength(1)
    expect(screen.getByTestId('verdict-popular-category')).toHaveTextContent('Best for coding')
    expect(screen.getAllByTestId('verdict-community-model')).toHaveLength(1)
    expect(screen.getByTestId('verdict-community-model')).toHaveTextContent('GPT-5')
    expect(screen.getByTestId('verdict-community-category')).toHaveTextContent('Best for coding')
    expect(screen.getByTestId('verdict-community-source')).toHaveTextContent('CompareIntel users')
    expect(screen.queryByText('Claude Fable 5.2')).not.toBeInTheDocument()
    expect(screen.queryByTestId('verdict-popular-partial')).not.toBeInTheDocument()
    expect(screen.queryByTestId('verdict-community-partial')).not.toBeInTheDocument()
    expect(screen.queryByTestId('verdict-community-fallback')).not.toBeInTheDocument()
  })

  it('names the best model that has data and lists the models that do not', async () => {
    const gpt = createModelId('openai/gpt-5')
    const grok = createModelId('x-ai/grok-4.7')
    const mini = createModelId('openai/gpt-4o-mini')

    renderPanel(
      <VerdictPanel
        expanded
        onToggle={vi.fn()}
        favoriteModelName="Grok 4.7"
        onPickFavorite={vi.fn()}
        conversations={[grok, gpt, mini].map(modelId =>
          createMockModelConversation({
            modelId,
            messages: [
              createMockConversationMessage({
                type: 'user',
                content: 'Write a Python function to parse JSON',
              }),
              createMockConversationMessage({ type: 'assistant', content: 'ok' }),
            ],
          })
        )}
        allModels={[
          { id: gpt, name: 'GPT-5' },
          { id: grok, name: 'Grok 4.7' },
          { id: mini, name: 'GPT-4o mini' },
        ]}
      />
    )

    expect(await screen.findByTestId('verdict-popular-model')).toHaveTextContent('Grok 4.7')
    expect(screen.getByTestId('verdict-popular-model')).not.toHaveTextContent('GPT-4o mini')
    expect(screen.getByTestId('verdict-popular-category')).toHaveTextContent('Best for coding')
    expect(screen.getByTestId('verdict-popular-partial')).toHaveTextContent(
      'Based on 2 of 3 selected models (no data for GPT-4o mini)'
    )
    expect(screen.getByTestId('verdict-community-fallback')).toHaveTextContent('benchmark-based')
    expect(screen.getByTestId('verdict-community-model')).toHaveTextContent('Grok 4.7')
    expect(screen.getByTestId('verdict-community-partial')).toHaveTextContent(
      'Based on 2 of 3 selected models (no data for GPT-4o mini)'
    )
    expect(screen.queryByText('Claude Fable 5.2')).not.toBeInTheDocument()
  })

  it('lists every selected model that is missing vote data', async () => {
    const gpt = createModelId('openai/gpt-5')
    const grok = createModelId('x-ai/grok-4.7')
    const claude = createModelId('anthropic/claude-fable-5.2')

    renderPanel(
      <VerdictPanel
        expanded
        onToggle={vi.fn()}
        favoriteModelName="GPT-5"
        onPickFavorite={vi.fn()}
        conversations={[claude, grok, gpt].map(modelId =>
          createMockModelConversation({
            modelId,
            messages: [
              createMockConversationMessage({
                type: 'user',
                content: 'Write a Python function to parse JSON',
              }),
              createMockConversationMessage({ type: 'assistant', content: 'ok' }),
            ],
          })
        )}
        allModels={[
          { id: gpt, name: 'GPT-5' },
          { id: grok, name: 'Grok 4.7' },
          { id: claude, name: 'Claude Fable 5.2' },
        ]}
        communityVotes={{
          qualified: true,
          rows: [
            { modelId: gpt, votes: 400, opponents: 6 },
            { modelId: grok, votes: 300, opponents: 6 },
          ],
        }}
      />
    )

    expect(await screen.findByTestId('verdict-popular-model')).toHaveTextContent('Claude Fable 5.2')
    expect(screen.queryByTestId('verdict-popular-partial')).not.toBeInTheDocument()
    expect(screen.getByTestId('verdict-community-model')).toHaveTextContent('GPT-5')
    expect(screen.getByTestId('verdict-community-model')).not.toHaveTextContent('Claude Fable 5.2')
    expect(screen.getByTestId('verdict-community-source')).toHaveTextContent('CompareIntel users')
    expect(screen.getByTestId('verdict-community-partial')).toHaveTextContent(
      'Based on 2 of 3 selected models (no data for Claude Fable 5.2)'
    )
    expect(screen.queryByTestId('verdict-community-fallback')).not.toBeInTheDocument()
  })

  it('labels the legal-board winner and does not use the general ranking', async () => {
    const gpt = createModelId('openai/gpt-5')
    const grok = createModelId('x-ai/grok-4.7')

    renderPanel(
      <VerdictPanel
        expanded
        onToggle={vi.fn()}
        favoriteModelName="GPT-5"
        onPickFavorite={vi.fn()}
        conversations={[
          createMockModelConversation({
            modelId: grok,
            messages: [
              createMockConversationMessage({
                type: 'user',
                content: 'Review this contract clause for a lawsuit',
              }),
              createMockConversationMessage({
                type: 'assistant',
                content: 'The clause is narrow.',
              }),
            ],
          }),
          createMockModelConversation({
            modelId: gpt,
            messages: [
              createMockConversationMessage({
                type: 'user',
                content: 'Review this contract clause for a lawsuit',
              }),
              createMockConversationMessage({
                type: 'assistant',
                content: 'The clause is narrow.',
              }),
            ],
          }),
        ]}
        allModels={[
          { id: gpt, name: 'GPT-5' },
          { id: grok, name: 'Grok 4.7' },
        ]}
      />
    )

    expect(await screen.findByTestId('verdict-popular-model')).toHaveTextContent('GPT-5')
    expect(screen.getByTestId('verdict-popular-category')).toHaveTextContent('Best for legal')
    expect(screen.getByTestId('verdict-popular-model')).not.toHaveTextContent('Grok 4.7')
    expect(screen.queryByTestId('verdict-popular-category')).not.toHaveTextContent('General')
    expect(screen.getByTestId('verdict-popular-source')).toHaveTextContent('VALS LegalBench')
    expect(screen.getByTestId('verdict-popular-source')).not.toHaveTextContent('LM Arena text')
    expect(screen.queryByTestId('verdict-popular-source-note')).not.toBeInTheDocument()
  })

  it('names the longer-queries board for a long-context winner', async () => {
    const gpt = createModelId('openai/gpt-5')
    const grok = createModelId('x-ai/grok-4.7')

    renderPanel(
      <VerdictPanel
        expanded
        onToggle={vi.fn()}
        favoriteModelName="Grok 4.7"
        onPickFavorite={vi.fn()}
        conversations={[grok, gpt].map(modelId =>
          createMockModelConversation({
            modelId,
            messages: [
              createMockConversationMessage({
                type: 'user',
                content: 'Summarize this long document',
              }),
              createMockConversationMessage({ type: 'assistant', content: 'Summary.' }),
            ],
          })
        )}
        allModels={[
          { id: gpt, name: 'GPT-5' },
          { id: grok, name: 'Grok 4.7' },
        ]}
      />
    )

    expect(await screen.findByTestId('verdict-popular-model')).toHaveTextContent('Grok 4.7')
    expect(screen.getByTestId('verdict-popular-category')).toHaveTextContent(
      'Best for long context'
    )
    expect(screen.getByTestId('verdict-popular-source')).toHaveTextContent(
      'LM Arena longer queries on arena.ai'
    )
    expect(screen.getByTestId('verdict-popular-source')).not.toHaveTextContent(
      'How people prefer general text answers'
    )
  })

  it('says product comparison uses the reasoning board', async () => {
    const gpt = createModelId('openai/gpt-5')
    const grok = createModelId('x-ai/grok-4.7')

    renderPanel(
      <VerdictPanel
        expanded
        onToggle={vi.fn()}
        favoriteModelName="Grok 4.7"
        onPickFavorite={vi.fn()}
        conversations={[grok, gpt].map(modelId =>
          createMockModelConversation({
            modelId,
            messages: [
              createMockConversationMessage({
                type: 'user',
                content: 'Which should I buy between these two phones?',
              }),
              createMockConversationMessage({ type: 'assistant', content: 'Compare the specs.' }),
            ],
          })
        )}
        allModels={[
          { id: gpt, name: 'GPT-5' },
          { id: grok, name: 'Grok 4.7' },
        ]}
      />
    )

    expect(await screen.findByTestId('verdict-popular-category')).toHaveTextContent(
      'Product Comparison'
    )
    expect(screen.getByTestId('verdict-popular-source-note')).toHaveTextContent(
      'Product Comparison has no dedicated public leaderboard and uses the same LMArena hard-prompts board as Best for reasoning.'
    )
    expect(screen.getByTestId('verdict-popular-source')).toHaveTextContent(
      'LM Arena hard prompts on arena.ai'
    )
  })

  it('labels the community section benchmark-based when votes have not qualified', async () => {
    const gpt = createModelId('openai/gpt-5')
    const grok = createModelId('x-ai/grok-4.7')

    renderPanel(
      <VerdictPanel
        expanded
        onToggle={vi.fn()}
        favoriteModelName="Grok 4.7"
        onPickFavorite={vi.fn()}
        conversations={[grok, gpt].map(modelId =>
          createMockModelConversation({
            modelId,
            messages: [
              createMockConversationMessage({
                type: 'user',
                content: 'Write a Python function to parse JSON',
              }),
              createMockConversationMessage({ type: 'assistant', content: 'ok' }),
            ],
          })
        )}
        allModels={[
          { id: gpt, name: 'GPT-5' },
          { id: grok, name: 'Grok 4.7' },
        ]}
        communityVotes={{
          qualified: false,
          rows: [
            { modelId: gpt, votes: 5000, opponents: 20 },
            { modelId: grok, votes: 100, opponents: 4 },
          ],
        }}
      />
    )

    expect(await screen.findByTestId('verdict-popular-model')).toHaveTextContent('Grok 4.7')
    expect(screen.getByTestId('verdict-popular-category')).toHaveTextContent('Best for coding')
    expect(screen.getByTestId('verdict-community-model')).toHaveTextContent('Grok 4.7')
    expect(screen.getByTestId('verdict-community-model')).not.toHaveTextContent('GPT-5')
    expect(screen.getByTestId('verdict-community-category')).toHaveTextContent('Best for coding')
    expect(screen.getByTestId('verdict-community-fallback')).toHaveTextContent('benchmark-based')
    expect(screen.queryByTestId('verdict-community-source')).not.toBeInTheDocument()
    expect(screen.queryByTestId('verdict-community-partial')).not.toBeInTheDocument()
    expect(screen.queryByText('Claude Fable 5.2')).not.toBeInTheDocument()
  })
})
