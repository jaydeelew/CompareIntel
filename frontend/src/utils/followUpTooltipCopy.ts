import type { TutorialStep } from '../hooks/useTutorial'

import type { FollowUpComposerSeat } from './followUpComposerSeat'

/**
 * Mobile body for "Continue the Conversation".
 * The hero composer sits above the replies, so this base sentence (written for
 * the composer under the replies) is rewritten when that seat is active.
 */
export const FOLLOW_UP_MOBILE_DESCRIPTION =
  'Review the responses from both models above by selecting their tabs or swiping to the next model. Then, type a follow-up.'

/**
 * Step 7 can anchor to the hero composer or the composer under the replies.
 * The replies are below the hero composer and above the lower one.
 * Other steps do not switch between those composers, so their copy stays put.
 */
export function tutorialTooltipDescription(
  step: TutorialStep,
  description: string,
  seat: FollowUpComposerSeat
): string {
  if (step !== 'follow-up') return description
  const direction = seat === 'top' ? 'below' : 'above'
  return description.replace(/models (?:above|below)\b/, `models ${direction}`)
}
