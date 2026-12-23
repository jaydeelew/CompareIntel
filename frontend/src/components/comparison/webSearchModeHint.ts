/**
 * Mobile sheet copy for the composer Auto / Always On / Off web search control.
 * Persistence uses tooltipModalStorage with WEB_SEARCH_MODE_HINT_KEY.
 */

import type { WebSearchMode } from '../../types/webSearch'

export const WEB_SEARCH_MODE_HINT_KEY = 'web-search'

export function webSearchModeHint(mode: WebSearchMode): { title: string; message: string } {
  switch (mode) {
    case 'always_on':
      return {
        title: 'Web Search Always On',
        message:
          'Forces every selected text model to search the web first — guarantees clickable sources and citations and gives an apples-to-apples research comparison.',
      }
    case 'off':
      return {
        title: 'Web Search Off',
        message:
          'Disables web search so models answer strictly from their own knowledge — fastest and keeps prompts off search engines.',
      }
    default:
      return {
        title: 'Web Search Auto',
        message:
          "Searches the web automatically when a prompt benefits from current info (news, reviews, comparisons, recent docs) and skips search for coding, writing, or math — faster and cleaner when live data isn't needed.",
      }
  }
}
