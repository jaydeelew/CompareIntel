import { describe, expect, it } from 'vitest'

import { TUTORIAL_STEPS_CONFIG } from '../../data/tutorialSteps'
import { FOLLOW_UP_MOBILE_DESCRIPTION, tutorialTooltipDescription } from '../followUpTooltipCopy'

const desktop = TUTORIAL_STEPS_CONFIG['follow-up'].description

describe('tutorialTooltipDescription', () => {
  it('says the replies are above the composer under the results', () => {
    expect(tutorialTooltipDescription('follow-up', desktop, 'bottom')).toBe(
      'Review the responses from both models above. Then, type a follow-up and click the green submit button.'
    )
    expect(tutorialTooltipDescription('follow-up', FOLLOW_UP_MOBILE_DESCRIPTION, 'bottom')).toBe(
      'Review the responses from both models above by selecting their tabs or swiping to the next model. Then, type a follow-up.'
    )
  })

  it('says the replies are below when the card is on the hero composer', () => {
    const desktopTop = tutorialTooltipDescription('follow-up', desktop, 'top')
    const mobileTop = tutorialTooltipDescription('follow-up', FOLLOW_UP_MOBILE_DESCRIPTION, 'top')

    expect(desktopTop).toBe(
      'Review the responses from both models below. Then, type a follow-up and click the green submit button.'
    )
    expect(mobileTop).toBe(
      'Review the responses from both models below by selecting their tabs or swiping to the next model. Then, type a follow-up.'
    )
    expect(desktopTop).not.toMatch(/models above/)
    expect(mobileTop).not.toMatch(/models above/)
  })

  it('leaves other steps alone, including ones that say below for a different reason', () => {
    const selectModels = TUTORIAL_STEPS_CONFIG['select-models'].description
    const followUpPrompt = TUTORIAL_STEPS_CONFIG['enter-prompt-2'].description
    const review = TUTORIAL_STEPS_CONFIG['view-follow-up-results'].description

    expect(tutorialTooltipDescription('select-models', selectModels, 'top')).toBe(selectModels)
    expect(tutorialTooltipDescription('enter-prompt-2', followUpPrompt, 'top')).toBe(followUpPrompt)
    expect(tutorialTooltipDescription('view-follow-up-results', review, 'top')).toBe(review)
    expect(selectModels).toMatch(/models below/)
    expect(followUpPrompt).toMatch(/text area below/)
  })

  it('is the only step whose body places the model responses above or below', () => {
    const hits = Object.values(TUTORIAL_STEPS_CONFIG).filter(step =>
      /responses from both models (above|below)/.test(
        `${step.description} ${step.mobileDescription ?? ''}`
      )
    )
    expect(hits.map(step => step.step)).toEqual(['follow-up'])
  })
})
