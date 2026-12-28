import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * A long comparison reply must scroll inside .conversation-content. If a
 * message row can shrink, the card's scroll range collapses and the rest of
 * the answer is clipped.
 */
describe('comparison card keeps a single vertical scrollport', () => {
  const css = fs.readFileSync(path.resolve(__dirname, '../../../styles/models.css'), 'utf8')

  it('does not shrink conversation rows inside the max-height card body', () => {
    expect(css).toMatch(/\.conversation-content\s*>\s*\*\s*\{[^}]*flex-shrink:\s*0/)
    expect(css).toMatch(/\.conversation-message\s*\{[^}]*flex-shrink:\s*0/)
    expect(css).toMatch(/\.conversation-message\s*\{[^}]*min-height:\s*min-content/)
  })

  it('does not turn the message body into a nested vertical scroller', () => {
    const messageContent =
      css.match(/\n\.message-content \{[^}]*overflow-x:\s*clip[^}]*\}/)?.[0] ?? ''
    expect(messageContent).toMatch(/overflow-x:\s*clip/)
    expect(messageContent).toMatch(/overflow-y:\s*visible/)
    expect(messageContent).not.toMatch(/overflow-x:\s*hidden/)

    const resultOutput =
      css.match(/\.message-content \.result-output \{[^}]*overflow-x:\s*clip[^}]*\}/)?.[0] ?? ''
    expect(resultOutput).toMatch(/overflow-x:\s*clip/)
    expect(resultOutput).toMatch(/overflow-y:\s*visible/)
  })
})
