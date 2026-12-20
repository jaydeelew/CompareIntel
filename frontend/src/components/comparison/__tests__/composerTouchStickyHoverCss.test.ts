import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const stylesPath = join(dirname(fileURLToPath(import.meta.url)), '../../../styles/hero.css')

/** Top-level @media bodies, including nested rules. */
function mediaBlocks(css: string, query: string): string[] {
  const needle = `@media ${query}`
  const blocks: string[] = []
  let from = 0
  while (from < css.length) {
    const start = css.indexOf(needle, from)
    if (start === -1) break
    const open = css.indexOf('{', start)
    let depth = 0
    let end = open
    for (; end < css.length; end++) {
      if (css[end] === '{') depth++
      else if (css[end] === '}') {
        depth--
        if (depth === 0) break
      }
    }
    blocks.push(css.slice(open, end + 1))
    from = end + 1
  }
  return blocks
}

describe('composer touch sticky hover', () => {
  const css = readFileSync(stylesPath, 'utf8')
  const touch = mediaBlocks(css, '(hover: none), (pointer: coarse)').join('\n')

  it('returns inactive composer toggles to the resting grey on touch', () => {
    expect(touch).toContain('.web-search-button:hover:not(:disabled):not(.active)')
    expect(touch).toContain('.file-upload-button:hover:not(:disabled)')
    expect(touch).toContain('.voice-button:hover:not(:disabled):not(.active)')
    expect(touch).toContain(
      '.submit-button:not(.submit-ready):not(.submit-progress-outline):hover:not(:disabled)'
    )
    expect(touch).toMatch(
      /\.web-search-button:hover:not\(:disabled\):not\(\.active\)\s*\{[^}]*border-color:\s*var\(--border-strong\)\s*!important/
    )
    expect(touch).toMatch(
      /\.web-search-button:hover:not\(:disabled\):not\(\.active\) svg path\s*\{[^}]*stroke:\s*var\(--text-muted\)\s*!important/
    )
    expect(touch).not.toMatch(
      /\.web-search-button\.active:hover[\s\S]*border-color:\s*var\(--border-strong\)/
    )
  })

  it('keeps the accent hover for fine pointers and a keyboard focus ring', () => {
    expect(css).toMatch(
      /\.web-search-button:hover:not\(:disabled\):not\(\.active\)\s*\{[^}]*border-color:\s*var\(--primary-color\)\s*!important[^}]*color:\s*var\(--primary-light\)\s*!important/
    )
    expect(css).toMatch(
      /\.file-upload-button:focus-visible,\s*\.voice-button:focus-visible,\s*\.submit-button:focus-visible,\s*\.web-search-button:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--primary-color\)\s*!important/
    )
  })
})
