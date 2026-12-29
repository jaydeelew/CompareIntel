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

describe('disabled submit caret contrast', () => {
  const css = readFileSync(stylesPath, 'utf8')

  it('matches idle composer icon buttons while keeping disabled cursor', () => {
    const idleSubmit = declarationBlock(css, '.submit-button')
    const idleUpload = declarationBlock(css, '.file-upload-button')
    const idleVoice = declarationBlock(css, '.voice-button')
    const disabledSubmit = declarationBlock(css, '.submit-button.touch-disabled')
    const disabledHover = declarationBlock(css, '.submit-button.touch-disabled:hover')
    const disabledHoverPath = declarationBlock(css, '.submit-button.touch-disabled:hover svg path')

    expect(idleSubmit).toMatch(/border:\s*2px solid var\(--border-strong\)/)
    expect(idleSubmit).toMatch(/color:\s*var\(--text-muted\)/)
    expect(idleUpload).toMatch(/border:\s*2px solid var\(--border-strong\)/)
    expect(idleUpload).toMatch(/color:\s*var\(--text-muted\)/)
    expect(idleVoice).toMatch(/border:\s*2px solid var\(--border-strong\)/)
    expect(idleVoice).toMatch(/color:\s*var\(--text-muted\)/)

    expect(css).toMatch(
      /\.submit-button:disabled,\s*\.submit-button\.touch-disabled\s*\{[^}]*border-color:\s*var\(--border-strong\)[^}]*color:\s*var\(--text-muted\)[^}]*opacity:\s*1[^}]*cursor:\s*default/
    )
    expect(disabledSubmit).toMatch(/opacity:\s*1/)
    expect(disabledSubmit).not.toMatch(/opacity:\s*0\.5/)
    expect(disabledSubmit).not.toMatch(/--text-subtle/)
    expect(disabledSubmit).not.toMatch(/--border-color/)
    expect(disabledHover).toMatch(/opacity:\s*1/)
    expect(disabledHover).toMatch(/color:\s*var\(--text-muted\)/)
    expect(disabledHoverPath).toMatch(/stroke:\s*var\(--text-muted\)/)
  })

  it('keeps the emerald ready fill distinct from the idle caret', () => {
    const ready = declarationBlock(css, '.submit-button.submit-ready')
    expect(ready).toMatch(/background:\s*linear-gradient\(135deg, #10b981 0%, #059669 100%\)/)
    expect(ready).toMatch(/color:\s*#fff/)
  })

  it('does not paint a progress ring on a disabled submit', () => {
    expect(css).not.toMatch(/submit-progress-outline/)
    expect(css).not.toMatch(/pulseGlowSubmitProgressOutline/)
  })
})
