import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const stylesPath = join(dirname(fileURLToPath(import.meta.url)), '../../../styles/hero.css')

/** Declaration body for a rule whose selector list ends with `selector`. */
function declarationBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`(?:^|[}\\n])\\s*${escaped}\\s*\\{`, 'm')
  const match = re.exec(css)
  if (!match) return ''
  const open = css.indexOf('{', match.index)
  let depth = 0
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++
    else if (css[i] === '}') {
      depth--
      if (depth === 0) return css.slice(open + 1, i)
    }
  }
  return ''
}

describe('recording mic icon color', () => {
  const css = readFileSync(stylesPath, 'utf8')

  it('keeps the idle mic on the muted text color', () => {
    const idle = declarationBlock(css, '.voice-button')
    const idleHover = declarationBlock(css, '.voice-button:hover:not(:disabled)')
    expect(idle).toMatch(/color:\s*var\(--text-muted\)/)
    expect(idleHover).toMatch(/color:\s*var\(--primary-light\)/)
    expect(idle).not.toMatch(/stroke:\s*#fff/)
    expect(idleHover).not.toMatch(/stroke:\s*#fff/)
  })

  it('paints the mic white while recording, including hover and focus', () => {
    const active = declarationBlock(css, '.voice-button.active')
    const activeHover = declarationBlock(css, '.voice-button.active:hover:not(:disabled)')
    const activeFocus = declarationBlock(css, '.voice-button.active:focus-visible')
    const activeSvg = declarationBlock(css, '.voice-button.active svg')
    const activePath = declarationBlock(css, '.voice-button.active svg path')
    const activeHoverPath = declarationBlock(
      css,
      '.voice-button.active:hover:not(:disabled) svg path'
    )

    expect(active).toMatch(/color:\s*#fff/)
    expect(activeHover).toMatch(/color:\s*#fff/)
    expect(activeFocus).toMatch(/color:\s*#fff/)
    expect(activeSvg).toMatch(/color:\s*#fff/)
    expect(activePath).toMatch(/stroke:\s*#fff/)
    expect(activeHoverPath).toMatch(/stroke:\s*#fff/)
    expect(activeHover).not.toMatch(/--primary-light/)
  })
})
