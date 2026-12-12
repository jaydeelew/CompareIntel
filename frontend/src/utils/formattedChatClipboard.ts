/**
 * Turn a rendered comparison card into clipboard HTML.
 * Plain text stays the message source so code and math paste exactly.
 */

import type { ConversationMessage } from '../types'

import { serializeElementForClipboard } from './renderedClipboard'

const CHROME_SELECTOR = [
  '.reasoning-collapsible',
  '.copy-message-btn',
  '.code-copy-btn',
  '.code-block-header',
  '.message-time',
  '.link-preview-card',
  '.link-preview-preload',
  '.tooltip-content',
  'button',
].join(', ')

export function formatChatPlainText(messages: ConversationMessage[]): string {
  return messages
    .map(message => {
      const label = message.type === 'user' ? 'You' : 'Assistant'
      const parts = [(message.content || '').trim()]
      if (message.images && message.images.length > 0) {
        parts.push(message.images.join('\n'))
      }
      const body = parts.filter(Boolean).join('\n')
      return body ? `${label}:\n${body}` : ''
    })
    .filter(Boolean)
    .join('\n\n')
}

/**
 * HTML for a card that is showing the formatted tab.
 * Returns null on the raw tab, where `.latex-content` is not mounted.
 */
export function extractFormattedChatHtml(container: HTMLElement): string | null {
  if (!container.querySelector('.latex-content')) return null

  const clone = container.cloneNode(true) as HTMLElement
  clone.querySelectorAll(CHROME_SELECTOR).forEach(node => node.remove())
  clone.querySelectorAll('.message-type svg').forEach(node => node.remove())

  const payload = serializeElementForClipboard(clone)
  const body = payload.html.replace(/<meta charset="utf-8">/g, '').trim()
  if (!body) return null
  return payload.html
}

/** Last-resort HTML when the rendered view is not in the DOM. */
export function plainChatToSimpleHtml(plain: string): string {
  const escaped = plain.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const paragraphs = escaped
    .split(/\n{2,}/)
    .map(block => `<p>${block.replace(/\n/g, '<br>')}</p>`)
    .join('')
  return `<meta charset="utf-8">${paragraphs}`
}
