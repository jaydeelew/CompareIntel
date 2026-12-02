import { describe, expect, it } from 'vitest'

import { safeRenderKatex } from '../latex/helpers'
import {
  normalizeBackslashSpaceBeforeInlineDelim,
  releaseDisplayMathWrappedInInlineDelimiters,
} from '../latex/mathRenderer'
import { repairKatexSource } from '../latex/repairTex'

const ARRAY = `\\begin{array}
\\displaystyle\\frac{{n(n+1)(2n+1)}}{{6}} &= \\textstyle\\sum\\limits _{K=l}^nn \\\\
&= \\left( {{ n}+l\\right)
\\end{array}`

describe('repairKatexSource', () => {
  it('turns an array with &= and no column spec into aligned and closes the extra brace', () => {
    const repaired = repairKatexSource(ARRAY)
    expect(repaired).toContain('\\begin{aligned}')
    expect(repaired).not.toContain('\\begin{array}')
    expect(repaired).toContain('\\left( {{ n}+l}\\right)')
    expect(repaired).toContain('\\displaystyle\\frac{{n(n+1)(2n+1)}}{{6}}')
    expect(repaired).toContain('\\textstyle\\sum\\limits _{K=l}^nn')

    const html = safeRenderKatex(repaired, true, { throwOnError: false, strict: false })
    expect(html).toContain('katex-display')
    expect(html).not.toContain('katex-error')
    expect(html).not.toContain('katex-source-fallback')
  })

  it('leaves a valid array with a column spec unchanged', () => {
    const src = '\\begin{array}{cc} a & b \\\\ c & d \\end{array}'
    expect(repairKatexSource(src)).toBe(src)
  })

  it('unwraps a backslash-space and \\( \\) that wrap a whole math body', () => {
    const src = '\\ \\((a+b)^{m}=a^{m}+ma^{m-1}b+\\ldots+b^{m}\\)'
    expect(repairKatexSource(src)).toBe('(a+b)^{m}=a^{m}+ma^{m-1}b+\\ldots+b^{m}')
  })
})

describe('inline delimiter normalization', () => {
  it('drops a backslash-space immediately before \\(', () => {
    expect(normalizeBackslashSpaceBeforeInlineDelim('\\ \\((a+b)\\)')).toBe('\\((a+b)\\)')
    expect(normalizeBackslashSpaceBeforeInlineDelim('keep \\\\ \\((a+b)\\)')).toBe(
      'keep \\\\ \\((a+b)\\)'
    )
  })

  it('releases a display placeholder wrapped in \\( \\)', () => {
    expect(releaseDisplayMathWrappedInInlineDelimiters('\\(\n__DISPLAY_MATH_8__\n\\)')).toBe(
      '__DISPLAY_MATH_8__'
    )
  })
})
