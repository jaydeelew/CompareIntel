import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * Screens up to 900px wide (the capability-icon breakpoint) must scroll wide
 * markdown tables and fenced code inside the response card. A flex item's
 * default min-width is the content's max-content, which otherwise pushes the
 * card past the viewport.
 */
describe('wide tables and code blocks scroll inside the card', () => {
  const css = fs.readFileSync(path.resolve(__dirname, '../../styles/results.css'), 'utf8')
  const start = css.indexOf('@media (max-width: 900px)')
  const block = css.slice(start, css.indexOf('@media (max-width: 480px)'))

  it('keeps the card chain from growing with the content', () => {
    expect(start).toBeGreaterThan(-1)
    expect(block).toContain('.result-card .conversation-message')
    expect(block).toContain('.results-grid > .result-card')
    expect(block).toMatch(/min-width:\s*0/)
    expect(block).toMatch(/max-width:\s*100%/)
  })

  it('scrolls tables and fenced code in their own container', () => {
    expect(block).toContain('.latex-content .markdown-table-scroll')
    expect(block).toContain('.code-block-direct')
    expect(block).toMatch(/overflow-x:\s*auto !important/)
    expect(block).toMatch(/overflow-y:\s*clip !important/)
    expect(block).toContain('width: max-content !important')
    expect(block).toContain('.code-block-direct pre')
    // Must outrank the 768px `pre:not(.code-block)` overflow-x:auto rule.
    // Otherwise the fence pre becomes a non-scrolling scrollport and a touch
    // on the code never pans the wide block.
    expect(block).toContain('.latex-content .code-block-direct pre')
    expect(block).toMatch(
      /\.latex-content \.code-block-direct pre[\s\S]*overflow-x:\s*visible !important/
    )
  })
})
