import { describe, expect, it } from 'vitest'

import type { ModelsByProvider } from '../../types'
import {
  buildTutorialRuntimeStepSequence,
  buildTutorialVisibleStepOrder,
  isAdjacentProviderPickerTransition,
  isPrimaryExpandProviderStep,
  resolveStarterModelEntries,
  resolveTutorialStepConfig,
  tutorialStepFollowsComposer,
  tutorialStepShowsModelSwipeHint,
  tutorialStepUsesFramedCutoutShadow,
  tutorialUsesSplitModelSteps,
} from '../tutorialStepPlan'

const REGISTRY: ModelsByProvider = {
  Anthropic: [
    {
      id: 'anthropic/claude-sonnet-5.5',
      name: 'Claude Sonnet 5.5',
      description: '',
      category: 'anthropic',
      provider: 'Anthropic',
      available: true,
      tier_access: 'unregistered',
    },
  ],
  OpenAI: [
    {
      id: 'openai/gpt-5.2',
      name: 'GPT-5.2',
      description: '',
      category: 'openai',
      provider: 'OpenAI',
      available: true,
      tier_access: 'unregistered',
    },
  ],
}

describe('tutorialStepPlan', () => {
  it('enables framed cutout shadow on every provider-picker and composer step', () => {
    expect(tutorialStepUsesFramedCutoutShadow('select-starter-model-1')).toBe(true)
    expect(tutorialStepUsesFramedCutoutShadow('expand-starter-provider-2')).toBe(true)
    expect(tutorialStepUsesFramedCutoutShadow('select-starter-model-2')).toBe(true)
    expect(tutorialStepUsesFramedCutoutShadow('select-models')).toBe(true)
    expect(tutorialStepUsesFramedCutoutShadow('enter-prompt')).toBe(true)
    expect(tutorialStepUsesFramedCutoutShadow('history-dropdown')).toBe(true)
    expect(tutorialStepUsesFramedCutoutShadow(null)).toBe(false)
  })

  it('follows the composer on the prompt and follow-up steps only', () => {
    expect(tutorialStepFollowsComposer('enter-prompt')).toBe(true)
    expect(tutorialStepFollowsComposer('enter-prompt-2')).toBe(true)
    expect(tutorialStepFollowsComposer('follow-up')).toBe(true)
    expect(tutorialStepFollowsComposer('history-dropdown')).toBe(false)
    expect(tutorialStepFollowsComposer('save-selection')).toBe(false)
    expect(tutorialStepFollowsComposer('view-follow-up-results')).toBe(false)
  })

  it('shows the mobile swipe pill only while the user is reading model replies', () => {
    expect(tutorialStepShowsModelSwipeHint('follow-up')).toBe(true)
    expect(tutorialStepShowsModelSwipeHint('view-follow-up-results')).toBe(true)
    expect(tutorialStepShowsModelSwipeHint('history-dropdown')).toBe(false)
    expect(tutorialStepShowsModelSwipeHint('save-selection')).toBe(false)
    expect(tutorialStepShowsModelSwipeHint('submit-comparison')).toBe(false)
    expect(tutorialStepShowsModelSwipeHint('enter-prompt')).toBe(false)
    expect(tutorialStepShowsModelSwipeHint('expand-provider')).toBe(false)
    expect(tutorialStepShowsModelSwipeHint(null)).toBe(false)
  })

  it('classifies provider step handoffs for smooth overlay transitions', () => {
    expect(isPrimaryExpandProviderStep('expand-provider')).toBe(true)
    expect(isPrimaryExpandProviderStep('expand-starter-provider-2')).toBe(false)
    expect(
      isAdjacentProviderPickerTransition('select-starter-model-1', 'expand-starter-provider-2')
    ).toBe(true)
    expect(isAdjacentProviderPickerTransition('select-starter-model-1', 'enter-prompt')).toBe(false)
  })

  it('walks exactly one follow-up', () => {
    for (const split of [true, false]) {
      const runtime = buildTutorialRuntimeStepSequence(split)
      expect(runtime.filter(step => step === 'follow-up')).toEqual(['follow-up'])
      expect(runtime).not.toContain('enter-prompt-2')
      expect(runtime).not.toContain('submit-comparison-2')
      const visible = buildTutorialVisibleStepOrder(split)
      expect(visible.filter(step => step === 'follow-up')).toEqual(['follow-up'])
      expect(visible).not.toContain('enter-prompt-2')
      expect(visible).not.toContain('submit-comparison-2')
    }
  })

  it('uses split provider steps when starter models span providers', () => {
    expect(tutorialUsesSplitModelSteps(REGISTRY)).toBe(true)
    const runtime = buildTutorialRuntimeStepSequence(true)
    expect(runtime).toContain('select-starter-model-1')
    expect(runtime).toContain('select-starter-model-2')
    expect(runtime).toContain('expand-starter-provider-2')
    expect(runtime).not.toContain('select-models')
    expect(buildTutorialVisibleStepOrder(true)).toHaveLength(10)
  })

  it('uses single select-models step when both models share a provider', () => {
    const single: ModelsByProvider = {
      Anthropic: [
        ...REGISTRY.Anthropic!,
        {
          id: 'openai/gpt-5.2',
          name: 'GPT-5.2',
          description: '',
          category: 'openai',
          provider: 'Anthropic',
          available: true,
          tier_access: 'unregistered',
        },
      ],
    }
    expect(tutorialUsesSplitModelSteps(single)).toBe(false)
    const runtime = buildTutorialRuntimeStepSequence(false)
    expect(runtime).toContain('select-models')
    expect(buildTutorialVisibleStepOrder(false)).toHaveLength(8)
  })

  it('builds step copy from real model display names', () => {
    const entries = resolveStarterModelEntries(REGISTRY)
    const cfg1 = resolveTutorialStepConfig('select-starter-model-1', entries, true)
    const cfg2 = resolveTutorialStepConfig('select-starter-model-2', entries, true)
    const cfgExpand = resolveTutorialStepConfig('expand-provider', entries, true)
    expect(cfg1.title).toBe('Select Claude Sonnet 5.5')
    expect(cfg1.description).toMatch(/Select this model to compare/)
    expect(cfgExpand.title).toBe('Expand Anthropic')
    expect(cfg2.title).toBe('Select GPT-5.2')
    expect(cfg1.description).not.toMatch(/Starter Selection/i)
  })
})
