/**
 * Copy and storage ids for the per-message copy buttons inside a result card.
 * Persistence goes through tooltipModalStorage (one key per action).
 * Formatted and raw views of a model response share one key: it is one button.
 */

import type { ResponseCardActionHint } from './responseCardActionHints'

export const COPY_USER_PROMPT_HINT_KEY = 'copy-user-prompt-hint'
export const COPY_USER_PROMPT_HINT_TOOLTIP_ID = 'copy-user-prompt-hint-tooltip'
export const COPY_USER_PROMPT_HINT_TITLE = 'Copy raw prompt text'
export const COPY_USER_PROMPT_HINT_MESSAGE = 'Copies the raw prompt text.'

export const COPY_RESPONSE_MESSAGE_HINT_KEY = 'copy-response-message-hint'
export const COPY_RESPONSE_MESSAGE_HINT_TOOLTIP_ID = 'copy-response-message-hint-tooltip'

export const COPY_RESPONSE_FORMATTED_TITLE = 'Screenshot formatted message'
export const COPY_RESPONSE_FORMATTED_MESSAGE = 'Copies a screenshot of this formatted message.'

export const COPY_RESPONSE_RAW_TITLE = 'Copy raw message'
export const COPY_RESPONSE_RAW_MESSAGE = 'Copies this message as plain text.'

export const COPY_USER_PROMPT_HINT: ResponseCardActionHint = {
  key: COPY_USER_PROMPT_HINT_KEY,
  title: COPY_USER_PROMPT_HINT_TITLE,
  message: COPY_USER_PROMPT_HINT_MESSAGE,
  tooltipId: COPY_USER_PROMPT_HINT_TOOLTIP_ID,
  allowDontShowAgain: true,
}

export const COPY_RESPONSE_FORMATTED_HINT: ResponseCardActionHint = {
  key: COPY_RESPONSE_MESSAGE_HINT_KEY,
  title: COPY_RESPONSE_FORMATTED_TITLE,
  message: COPY_RESPONSE_FORMATTED_MESSAGE,
  tooltipId: COPY_RESPONSE_MESSAGE_HINT_TOOLTIP_ID,
  allowDontShowAgain: true,
}

export const COPY_RESPONSE_RAW_HINT: ResponseCardActionHint = {
  key: COPY_RESPONSE_MESSAGE_HINT_KEY,
  title: COPY_RESPONSE_RAW_TITLE,
  message: COPY_RESPONSE_RAW_MESSAGE,
  tooltipId: COPY_RESPONSE_MESSAGE_HINT_TOOLTIP_ID,
  allowDontShowAgain: true,
}
