/**
 * Copy and storage ids for the comparison response card header actions.
 * Persistence goes through tooltipModalStorage (one key per hint).
 * Breakout is confirmed every time and never offers "Do not show again".
 */

export const COPY_FORMATTED_HINT_KEY = 'copy-formatted-chat-hint'
export const COPY_RAW_HINT_KEY = 'copy-raw-chat-hint'
export const HIDE_OTHERS_HINT_KEY = 'hide-other-results-hint'
export const HIDE_RESULT_HINT_KEY = 'hide-result-hint'
export const BREAKOUT_HINT_KEY = 'breakout-chat-hint'

export const COPY_FORMATTED_HINT_TOOLTIP_ID = 'copy-formatted-chat-hint-tooltip'
export const COPY_RAW_HINT_TOOLTIP_ID = 'copy-raw-chat-hint-tooltip'
export const HIDE_OTHERS_HINT_TOOLTIP_ID = 'hide-other-results-hint-tooltip'
export const HIDE_RESULT_HINT_TOOLTIP_ID = 'hide-result-hint-tooltip'
export const BREAKOUT_HINT_TOOLTIP_ID = 'breakout-chat-hint-tooltip'

export const COPY_FORMATTED_HINT_TITLE = 'Copy formatted chat history'
export const COPY_FORMATTED_HINT_MESSAGE =
  'Copies this chat as rendered text you can paste into a document.'

export const COPY_RAW_HINT_TITLE = 'Copy raw chat history'
export const COPY_RAW_HINT_MESSAGE = 'Copies this chat as plain text.'

export const HIDE_OTHERS_HINT_TITLE = 'Hide all other results'
export const HIDE_OTHERS_HINT_MESSAGE = 'Hides every other result so this model fills the view.'

export const HIDE_RESULT_HINT_TITLE = 'Hide this result'
export const HIDE_RESULT_HINT_MESSAGE = 'Hides this result card. Show all results brings it back.'

export const BREAKOUT_HINT_TITLE = 'Continue with this model only'
export const BREAKOUT_HINT_MESSAGE =
  'Starts a follow-up with only this model, keeping the current chat.'

export interface ResponseCardActionHint {
  key: string
  title: string
  message: string
  tooltipId: string
  /** Breakout stays a confirm-every-time action, so it never offers this checkbox. */
  allowDontShowAgain: boolean
}

export const COPY_FORMATTED_HINT: ResponseCardActionHint = {
  key: COPY_FORMATTED_HINT_KEY,
  title: COPY_FORMATTED_HINT_TITLE,
  message: COPY_FORMATTED_HINT_MESSAGE,
  tooltipId: COPY_FORMATTED_HINT_TOOLTIP_ID,
  allowDontShowAgain: true,
}

export const COPY_RAW_HINT: ResponseCardActionHint = {
  key: COPY_RAW_HINT_KEY,
  title: COPY_RAW_HINT_TITLE,
  message: COPY_RAW_HINT_MESSAGE,
  tooltipId: COPY_RAW_HINT_TOOLTIP_ID,
  allowDontShowAgain: true,
}

export const HIDE_OTHERS_HINT: ResponseCardActionHint = {
  key: HIDE_OTHERS_HINT_KEY,
  title: HIDE_OTHERS_HINT_TITLE,
  message: HIDE_OTHERS_HINT_MESSAGE,
  tooltipId: HIDE_OTHERS_HINT_TOOLTIP_ID,
  allowDontShowAgain: true,
}

export const HIDE_RESULT_HINT: ResponseCardActionHint = {
  key: HIDE_RESULT_HINT_KEY,
  title: HIDE_RESULT_HINT_TITLE,
  message: HIDE_RESULT_HINT_MESSAGE,
  tooltipId: HIDE_RESULT_HINT_TOOLTIP_ID,
  allowDontShowAgain: true,
}

export const BREAKOUT_HINT: ResponseCardActionHint = {
  key: BREAKOUT_HINT_KEY,
  title: BREAKOUT_HINT_TITLE,
  message: BREAKOUT_HINT_MESSAGE,
  tooltipId: BREAKOUT_HINT_TOOLTIP_ID,
  allowDontShowAgain: false,
}
