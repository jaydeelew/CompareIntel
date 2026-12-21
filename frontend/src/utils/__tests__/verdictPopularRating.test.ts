import { describe, expect, it } from 'vitest'

import type { HelpMeChooseCategory } from '../../data/helpMeChooseRecommendations'
import {
  firstRankedAmongSelected,
  popularRatingForCategory,
  popularRatingForPrompt,
} from '../verdictPopularRating'
import { verdictNoRankingData, verdictPartialDataNote } from '../verdictRankingNote'

const models = [
  { id: 'openai/gpt-5', name: 'GPT-5' },
  { id: 'x-ai/grok-4.7', name: 'Grok 4.7' },
  { id: 'openai/gpt-4o-mini', name: 'GPT-4o mini' },
]

function category(ranked: Array<{ modelId: string; evidence?: string }>): HelpMeChooseCategory {
  return {
    id: 'coding',
    label: 'Best for coding',
    description: 'Code',
    source_type: 'rating_site',
    source_name: 'Code Arena',
    as_of: '2026-11-27',
    models: ranked.map(row => ({
      modelId: row.modelId,
      evidence: row.evidence ?? 'Code Arena score. Fetched 2026-11-27.',
      source_type: 'rating_site',
      source_name: 'Code Arena',
      as_of: '2026-11-27',
    })),
  }
}

describe('popularRatingForCategory', () => {
  it('names the best-ranked selected model and skips leaders outside the comparison', () => {
    const rating = popularRatingForCategory(
      category([
        { modelId: 'anthropic/claude-fable-5.2' },
        { modelId: 'x-ai/grok-4.7' },
        { modelId: 'openai/gpt-5' },
      ]),
      models,
      ['openai/gpt-5', 'x-ai/grok-4.7']
    )

    expect(rating?.modelId).toBe('x-ai/grok-4.7')
    expect(rating?.modelName).toBe('Grok 4.7')
    expect(rating?.source).toMatch(/Code Arena/)
    expect(rating?.source).not.toMatch(/votes/i)
  })

  it('breaks ties by catalog order, independent of selection order', () => {
    const tied = category([
      { modelId: 'openai/gpt-5', evidence: 'Arena Score 1500. Fetched 2026-11-27.' },
      { modelId: 'x-ai/grok-4.7', evidence: 'Arena Score 1500. Fetched 2026-11-27.' },
    ])

    expect(firstRankedAmongSelected(tied.models, ['x-ai/grok-4.7', 'openai/gpt-5'])?.modelId).toBe(
      'openai/gpt-5'
    )
    expect(popularRatingForCategory(tied, models, ['x-ai/grok-4.7', 'openai/gpt-5'])?.modelId).toBe(
      'openai/gpt-5'
    )
  })

  it('returns null when none of the selected models are ranked', () => {
    expect(
      popularRatingForCategory(category([{ modelId: 'anthropic/claude-fable-5.2' }]), models, [
        'openai/gpt-4o-mini',
      ])
    ).toBeNull()
    expect(popularRatingForCategory(category([{ modelId: 'openai/gpt-5' }]), models, [])).toBeNull()
  })
})

describe('popularRatingForPrompt', () => {
  it('uses the coding board for a coding prompt and only the compared models', () => {
    const resolution = popularRatingForPrompt('Write a Python function to parse JSON', models, [
      'openai/gpt-5',
      'openai/gpt-4o-mini',
    ])

    expect(resolution.category?.id).toBe('coding')
    expect(resolution.rating?.modelId).toBe('openai/gpt-5')
    expect(resolution.rating?.modelName).toBe('GPT-5')
    expect(resolution.rating?.categoryLabel).toBe('Best for coding')
    expect(resolution.rating?.sources).toEqual([
      {
        name: 'LM Arena Code Arena',
        measures: 'How people prefer coding answers',
        href: 'https://arena.ai',
        asOf: '2026-12-18',
      },
    ])
  })

  it('picks a different winner on the legal board than on the coding board', () => {
    const compared = ['openai/gpt-5', 'x-ai/grok-4.7']
    const coding = popularRatingForPrompt('Write a Python function to parse JSON', models, compared)
    const legal = popularRatingForPrompt(
      'Review this contract clause for a lawsuit',
      models,
      compared
    )

    expect(coding.category?.id).toBe('coding')
    expect(coding.rating?.modelId).toBe('x-ai/grok-4.7')
    expect(coding.rating?.categoryLabel).toBe('Best for coding')
    expect(legal.category?.id).toBe('legal')
    expect(legal.rating?.modelId).toBe('openai/gpt-5')
    expect(legal.rating?.categoryLabel).toBe('Best for legal')
    expect(legal.rating?.categoryId).not.toBe('general')
    expect(legal.rating?.sources[0]?.name).toBe('VALS LegalBench')
    expect(legal.rating?.sources[0]?.href).toBe('https://www.vals.ai')
  })

  it('uses the writing and vision boards instead of the general board', () => {
    const compared = ['openai/gpt-5', 'x-ai/grok-4.7']
    const writing = popularRatingForPrompt('Write an essay about rain', models, compared)
    const vision = popularRatingForPrompt('Describe this photo', models, compared)

    expect(writing.category?.id).toBe('writing')
    expect(writing.rating?.modelId).toBe('x-ai/grok-4.7')
    expect(writing.rating?.categoryLabel).toBe('Best for writing')
    expect(vision.category?.id).toBe('images')
    expect(vision.rating?.modelId).toBe('x-ai/grok-4.7')
    expect(vision.rating?.categoryLabel).toBe('Best for vision')
  })

  it('does not substitute the general board when the category has no selected models', () => {
    const resolution = popularRatingForPrompt(
      'Write a Python function to parse JSON',
      [
        ...models,
        { id: 'openai/gpt-5-mini', name: 'GPT-5 mini' },
        { id: 'mistralai/mistral-5-nano', name: 'Mistral 5 Nano' },
      ],
      ['openai/gpt-5-mini', 'mistralai/mistral-5-nano']
    )

    expect(resolution.category?.id).toBe('coding')
    expect(resolution.rating).toBeNull()
    expect(resolution.selectedCount).toBe(2)
    expect(resolution.coveredCount).toBe(0)
    expect(resolution.missingNames).toEqual(['GPT-5 mini', 'Mistral 5 Nano'])
    expect(verdictNoRankingData(resolution.category?.label ?? '')).toBe(
      'No ranking data for these models in Best for coding yet.'
    )
  })

  it('counts selected models that are missing from the category list', () => {
    const resolution = popularRatingForPrompt('Write a Python function to parse JSON', models, [
      'x-ai/grok-4.7',
      'openai/gpt-5',
      'openai/gpt-4o-mini',
    ])

    expect(resolution.rating?.modelId).toBe('x-ai/grok-4.7')
    expect(resolution.selectedCount).toBe(3)
    expect(resolution.coveredCount).toBe(2)
    expect(resolution.missingNames).toEqual(['GPT-4o mini'])
    expect(verdictPartialDataNote(2, 3, resolution.missingNames)).toBe(
      'Based on 2 of 3 selected models (no data for GPT-4o mini)'
    )
    expect(verdictPartialDataNote(1, 3, ['Mistral 5 Nano', 'GPT-5 mini'])).toBe(
      'Based on 1 of 3 selected models (no data for Mistral 5 Nano and GPT-5 mini)'
    )
  })

  it('leaves the category empty when the prompt does not match', () => {
    expect(popularRatingForPrompt('hello there', models, ['openai/gpt-5'])).toEqual({
      category: null,
      rating: null,
      selectedCount: 1,
      coveredCount: 0,
      missingNames: [],
    })
  })
})
