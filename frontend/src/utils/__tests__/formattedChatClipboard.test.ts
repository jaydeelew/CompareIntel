import { describe, expect, it } from 'vitest'

import { createMessageId, createModelId } from '../../types'
import {
  extractFormattedChatHtml,
  formatChatPlainText,
  plainChatToSimpleHtml,
} from '../formattedChatClipboard'

describe('formattedChatClipboard', () => {
  it('builds plain text from user and assistant messages, including image URLs', () => {
    const plain = formatChatPlainText([
      {
        id: createMessageId('1'),
        type: 'user',
        content: 'Hello',
        timestamp: '2026-01-01T00:00:00Z',
      },
      {
        id: createMessageId('2'),
        type: 'assistant',
        content: 'Hi **there**',
        timestamp: '2026-01-01T00:00:00Z',
        images: ['https://cdn.example/a.png'],
      },
    ])

    expect(plain).toBe('You:\nHello\n\nAssistant:\nHi **there**\nhttps://cdn.example/a.png')
  })

  it('serializes rendered chat HTML and drops copy chrome', () => {
    const root = document.createElement('div')
    root.id = `conversation-content-${createModelId('gpt-4')}`
    root.innerHTML = `
      <div class="conversation-message">
        <div class="message-header">
          <span class="message-type"><svg><path /></svg><span>You</span></span>
          <span class="message-time">1:00</span>
          <button class="copy-message-btn" type="button">Copy</button>
        </div>
        <div class="message-content">
          <div class="latex-content"><p>Hello <strong>there</strong></p></div>
        </div>
      </div>
      <div class="reasoning-collapsible">hidden reasoning</div>
      <div class="link-preview-card">preview card</div>
    `
    document.body.appendChild(root)

    const html = extractFormattedChatHtml(root)
    expect(html).toContain('<strong>there</strong>')
    expect(html).toContain('You')
    expect(html).not.toContain('message-time')
    expect(html).not.toContain('copy-message-btn')
    expect(html).not.toContain('hidden reasoning')
    expect(html).not.toContain('preview card')
    expect(html).not.toContain('<svg')
    root.remove()
  })

  it('returns null when the card is on the raw tab', () => {
    const root = document.createElement('div')
    root.innerHTML = '<pre class="raw-output">plain source</pre>'
    expect(extractFormattedChatHtml(root)).toBeNull()
  })

  it('escapes plain text in the simple HTML fallback', () => {
    expect(plainChatToSimpleHtml('a <b> & c')).toContain('a &lt;b&gt; &amp; c')
    expect(plainChatToSimpleHtml('a <b> & c')).not.toContain('<b>')
  })
})
