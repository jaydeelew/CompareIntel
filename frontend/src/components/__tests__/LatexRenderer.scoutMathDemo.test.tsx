/**
 * Llama 4 Scout formatted-math capability demo.
 * Strings are the broken fragments from the anonymous MATH card (Formatted tab).
 */
import fs from 'node:fs'
import path from 'node:path'

import { render } from '@testing-library/react'
import { beforeAll, describe, expect, it } from 'vitest'

import { initializeRegistry } from '../../config/loadModelConfigs'
import LatexRenderer from '../LatexRenderer'

const SCOUT = 'meta-llama/llama-4-scout'

/** Display array with no column spec, aligned `&=`, and a doubled open brace. */
const ARRAY_DISPLAY = `\\[
\\begin{array}
\\displaystyle\\frac{{n(n+1)(2n+1)}}{{6}} &= \\textstyle\\sum\\limits _{K=l}^nn \\\\
&= \\left( {{ n}+l\\right)
\\end{array}
\\]`

const BINOMIAL_INLINE = `\\ \\((a+b)^{m}=a^{m}+ma^{m-1}b+\\ldots+b^{m}\\)`

const LONG_SUM = '$$\\sum_{k=1}^n k^2 = \\frac13(n^3+3n^2+3n+1-(\\frac{n(n+1)(2n+1)}{6}))$$'

function renderReply(markdown: string): HTMLElement {
  const { container } = render(<LatexRenderer modelId={SCOUT}>{markdown}</LatexRenderer>)
  return container.querySelector('.latex-content') as HTMLElement
}

function visibleText(el: Element): string {
  const clone = el.cloneNode(true) as Element
  clone.querySelectorAll('.katex-mathml, .katex-source-fallback').forEach(node => node.remove())
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim()
}

function texSources(el: Element): string[] {
  return Array.from(el.querySelectorAll('annotation[encoding="application/x-tex"]')).map(
    node => node.textContent ?? ''
  )
}

beforeAll(async () => {
  await initializeRegistry()
})

describe('Llama 4 Scout math demo', () => {
  it('renders an array that uses &= and doubled braces instead of a red error', () => {
    const el = renderReply(ARRAY_DISPLAY)
    expect(el.querySelector('.katex-error')).toBeNull()
    expect(el.querySelector('.katex-source-fallback')).toBeNull()
    expect(el.innerHTML).not.toContain('font-family: monospace; font-size: 0.9em;')
    expect(el.querySelector('.katex-display')).not.toBeNull()
    const tex = texSources(el).join('\n')
    expect(tex).toContain('\\begin{aligned}')
    expect(tex).toContain('\\displaystyle')
    expect(tex).toContain('\\textstyle\\sum\\limits')
    expect(tex).toContain('\\left')
    expect(tex).not.toContain('\\begin{array}')
    expect(visibleText(el)).not.toContain('\\begin{array}')
    expect(visibleText(el)).not.toContain('\\frac')
  })

  it('restores a display placeholder after "Correcting and properly expanding (b-term-by-term)):"', () => {
    const earlier = Array.from({ length: 8 }, (_, i) => `$$a_{${i}} = ${i}$$`).join('\n\n')
    const markdown = `${earlier}

Correcting and properly expanding (b-term-by-term)):
\\(
\\[
\\begin{array}
\\displaystyle\\frac{{n}}{{2}} &= \\textstyle\\sum\\limits _{K=l}^nn \\\\
&= \\left( {{ n}+l\\right)
\\end{array}
\\]
\\)`
    const el = renderReply(markdown)
    expect(el.innerHTML).not.toContain('__DISPLAY_MATH_')
    expect(visibleText(el)).not.toContain('__DISPLAY_MATH_8__')
    expect(visibleText(el)).not.toContain('DISPLAY_MATH')
    expect(visibleText(el)).toContain('Correcting and properly expanding')
    // (b-term-by-term) is hyphenated prose beside a variable, not an expression.
    expect(visibleText(el)).toContain('(b-term-by-term)')
    expect(el.querySelector('.katex-error')).toBeNull()
    expect(el.querySelectorAll('.katex-display').length).toBeGreaterThanOrEqual(9)
    const tex = texSources(el).join('\n')
    expect(tex).not.toMatch(/b-term-by-term/)
    expect(tex).toContain('\\begin{aligned}')
    expect(tex).not.toContain('__DISPLAY_MATH_')
  })

  it('renders inline math written with a backslash-space before \\(', () => {
    const el = renderReply(`The binomial theorem says ${BINOMIAL_INLINE}.`)
    expect(el.querySelector('.katex-error')).toBeNull()
    expect(el.querySelector('.katex-source-fallback')).toBeNull()
    expect(visibleText(el)).not.toContain('\\ldots')
    expect(visibleText(el)).not.toContain('\\(')
    expect(visibleText(el)).toContain('The binomial theorem says')
    const tex = texSources(el)
    expect(tex.some(source => source.includes('(a+b)') && source.includes('\\ldots'))).toBe(true)
    expect(el.querySelector('.katex-display')).toBeNull()
    expect(el.querySelector('.katex')).not.toBeNull()
  })

  it('renders that same inline formula when it was captured inside display dollars', () => {
    const el = renderReply(`$$${BINOMIAL_INLINE}$$`)
    expect(el.querySelector('.katex-error')).toBeNull()
    expect(el.querySelector('.katex-source-fallback')).toBeNull()
    expect(visibleText(el)).not.toContain('__DISPLAY_MATH_')
    expect(visibleText(el)).not.toContain('\\(')
    const tex = texSources(el).join('\n')
    expect(tex).toContain('(a+b)')
    expect(tex).toContain('\\ldots')
  })

  it('renders the long sum-of-squares display that was clipped on mobile', () => {
    const el = renderReply(LONG_SUM)
    expect(el.querySelector('.katex-error')).toBeNull()
    const tex = texSources(el.querySelector('.katex-display')!)
    expect(tex[0]).toContain('\\sum_{k=1}^n k^2')
    expect(tex[0]).toContain('\\frac13(n^3+3n^2+3n+1-(')
  })

  it('lets display math scroll inside its container instead of clipping', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '../../styles/results.css'), 'utf8')
    const block = css.slice(css.indexOf('.latex-content .katex-display {'))
    expect(block).toMatch(/\.latex-content \.katex-display \{[^}]*overflow-x:\s*auto/s)
    expect(block).toMatch(/\.latex-content \.katex-display \{[^}]*max-width:\s*100%/s)
    expect(block).toMatch(/\.latex-content \.katex-display > \.katex \{[^}]*width:\s*max-content/s)
  })
})
