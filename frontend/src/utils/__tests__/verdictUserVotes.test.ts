import { describe, expect, it } from 'vitest'

import type { HelpMeChooseCategory } from '../../data/helpMeChooseRecommendations'
import { verdictPartialDataNote } from '../verdictRankingNote'
import {
  COMMUNITY_VOTE_MIN_OPPONENTS,
  COMMUNITY_VOTE_MIN_VOTES,
  communityVoteCoverage,
  communityWinnerFromCategory,
  devPreviewCommunityVotes,
  pickCommunityVoteWinner,
} from '../verdictUserVotes'

const models = [
  { id: 'openai/gpt-5', name: 'GPT-5' },
  { id: 'x-ai/grok-4.7', name: 'Grok 4.7' },
]

const selected = ['openai/gpt-5', 'x-ai/grok-4.7']

describe('pickCommunityVoteWinner', () => {
  it('returns the top-voted selected model and ignores a higher-voted outsider', () => {
    const winner = pickCommunityVoteWinner(
      {
        qualified: true,
        rows: [
          { modelId: 'anthropic/claude-fable-5.2', votes: 9000, opponents: 40 },
          { modelId: 'x-ai/grok-4.7', votes: 300, opponents: 6 },
          { modelId: 'openai/gpt-5', votes: 450, opponents: 7 },
        ],
      },
      selected,
      models
    )

    expect(winner).toEqual({ modelId: 'openai/gpt-5', modelName: 'GPT-5' })
  })

  it('breaks equal vote totals by model id', () => {
    const winner = pickCommunityVoteWinner(
      {
        qualified: true,
        rows: [
          { modelId: 'x-ai/grok-4.7', votes: 250, opponents: 9 },
          { modelId: 'openai/gpt-5', votes: 250, opponents: 5 },
        ],
      },
      ['x-ai/grok-4.7', 'openai/gpt-5'],
      models
    )

    expect(winner?.modelId).toBe('openai/gpt-5')
  })

  it('names the winner among models with vote data and lists the rest', () => {
    const coverage = communityVoteCoverage(
      {
        qualified: true,
        rows: [
          { modelId: 'openai/gpt-5', votes: 400, opponents: 6 },
          { modelId: 'example/outsider', votes: 9000, opponents: 30 },
        ],
      },
      ['x-ai/grok-4.7', 'openai/gpt-5', 'openai/gpt-4o-mini'],
      [...models, { id: 'openai/gpt-4o-mini', name: 'GPT-4o mini' }]
    )

    expect(coverage.winner).toEqual({ modelId: 'openai/gpt-5', modelName: 'GPT-5' })
    expect(coverage.coveredCount).toBe(1)
    expect(coverage.selectedCount).toBe(3)
    expect(coverage.missingNames).toEqual(['Grok 4.7', 'GPT-4o mini'])
    expect(
      verdictPartialDataNote(coverage.coveredCount, coverage.selectedCount, coverage.missingNames)
    ).toBe('Based on 1 of 3 selected models (no data for Grok 4.7 and GPT-4o mini)')
  })

  it('drops selected models that miss the per-model threshold', () => {
    const winner = pickCommunityVoteWinner(
      {
        qualified: true,
        rows: [
          {
            modelId: 'openai/gpt-5',
            votes: COMMUNITY_VOTE_MIN_VOTES - 1,
            opponents: COMMUNITY_VOTE_MIN_OPPONENTS,
          },
          {
            modelId: 'x-ai/grok-4.7',
            votes: COMMUNITY_VOTE_MIN_VOTES,
            opponents: COMMUNITY_VOTE_MIN_OPPONENTS - 1,
          },
        ],
      },
      selected,
      models
    )

    expect(winner).toBeNull()
  })

  it('keeps the fallback when the category has not qualified', () => {
    expect(
      pickCommunityVoteWinner(
        {
          qualified: false,
          rows: [{ modelId: 'openai/gpt-5', votes: 5000, opponents: 20 }],
        },
        selected,
        models
      )
    ).toBeNull()
    expect(pickCommunityVoteWinner(null, selected, models)).toBeNull()
    expect(
      pickCommunityVoteWinner(
        { qualified: true, rows: [{ modelId: 'openai/gpt-5', votes: 500, opponents: 6 }] },
        [],
        models
      )
    ).toBeNull()
  })
})

describe('communityWinnerFromCategory', () => {
  const base: HelpMeChooseCategory = {
    id: 'coding',
    label: 'Best for coding',
    description: 'Code',
    source_type: 'user_votes',
    source_name: 'CompareIntel users',
    as_of: '2026-12-01',
    models: [
      {
        modelId: 'anthropic/claude-fable-5.2',
        evidence: 'CompareIntel users.',
        source_type: 'user_votes',
        source_name: 'CompareIntel users',
        as_of: '2026-12-01',
      },
      {
        modelId: 'x-ai/grok-4.7',
        evidence: 'CompareIntel users.',
        source_type: 'user_votes',
        source_name: 'CompareIntel users',
        as_of: '2026-12-01',
      },
      {
        modelId: 'openai/gpt-5',
        evidence: 'CompareIntel users.',
        source_type: 'user_votes',
        source_name: 'CompareIntel users',
        as_of: '2026-12-01',
      },
    ],
  }

  it('uses catalog order for a qualified user-vote category', () => {
    expect(communityWinnerFromCategory(base, selected, models)?.modelId).toBe('x-ai/grok-4.7')
  })

  it('stays on the rating-site fallback for public boards and unranked lists', () => {
    expect(
      communityWinnerFromCategory({ ...base, source_type: 'rating_site' }, selected, models)
    ).toBeNull()
    expect(communityWinnerFromCategory({ ...base, unranked: true }, selected, models)).toBeNull()
    expect(communityWinnerFromCategory(base, ['example/missing'], models)).toBeNull()
  })
})

describe('devPreviewCommunityVotes', () => {
  it('is off unless the dev preview flag is set', () => {
    expect(devPreviewCommunityVotes('', selected)).toBeUndefined()
    expect(devPreviewCommunityVotes('?previewCommunityVotes=0', selected)).toBeUndefined()
  })

  it('qualifies a fixture whose winner is a selected model, not the outsider', () => {
    const ranking = devPreviewCommunityVotes('?previewCommunityVotes=1', [
      'x-ai/grok-4.7',
      'openai/gpt-5',
    ])
    const winner = pickCommunityVoteWinner(ranking, selected, models)

    expect(ranking?.qualified).toBe(true)
    expect(winner?.modelId).toBe('openai/gpt-5')
    expect(winner?.modelId).not.toBe('anthropic/claude-fable-5.2')
  })
})
