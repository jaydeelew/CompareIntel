import fs from 'node:fs'
import path from 'node:path'

import { render } from '@testing-library/react'
import { beforeAll, describe, expect, it } from 'vitest'

import { initializeRegistry } from '../../config/loadModelConfigs'
import {
  compareSignatures,
  renderReferenceHtml,
  signatureFromElement,
  signatureFromHtml,
} from '../../utils/__tests__/renderingAudit'
import LatexRenderer from '../LatexRenderer'

beforeAll(async () => {
  await initializeRegistry()
})

const UNBROKEN = `UNBROKEN${'x'.repeat(180)}`

const INLINE_CODE_SECTION = `### Unbroken inline code

\`${UNBROKEN}\`

After.
`

const ADJACENT_SECTION = `### Adjacent expressions

$x$ $y$ $z$

$x$$y$$z$

\\(a\\)\\(b\\)\\(c\\)
`

function renderSection(markdown: string): HTMLElement {
  const { container } = render(
    <LatexRenderer modelId="openai/gpt-6.3-astra">{markdown}</LatexRenderer>
  )
  const el = container.querySelector('.latex-content')
  if (!el) throw new Error('latex-content missing')
  return el as HTMLElement
}

describe('full section: unbroken inline code', () => {
  it('keeps the whole token in one inline code span', () => {
    const el = renderSection(INLINE_CODE_SECTION)
    const code = el.querySelector('code.inline-code')
    expect(code?.textContent).toBe(UNBROKEN)
    expect(el.querySelectorAll('pre, .code-block, .code-block-direct')).toHaveLength(0)
    expect(el.textContent).toContain('After.')
    expect(el.querySelector('h3')?.textContent).toBe('Unbroken inline code')
  })

  it('wraps inline code at desktop widths and leaves fenced code on pre', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '../../styles/results.css'), 'utf8')
    const start = css.indexOf('.message-content .latex-content .inline-code {')
    const rule = css.slice(start, css.indexOf('}', start))
    expect(rule).toContain('overflow-wrap: anywhere')
    expect(rule).toContain('white-space: pre-wrap')
    expect(rule).not.toContain('nowrap')
    const fence = css.slice(
      css.indexOf('.message-content .latex-content .code-block code {'),
      css.indexOf('.message-content .latex-content .code-block code {') + 700
    )
    expect(fence).toContain('white-space: pre !important')
    expect(fence).toContain('overflow-wrap: normal !important')
  })
})

describe('full section: adjacent dollar expressions', () => {
  it('matches the reference and does not invent characters', () => {
    const el = renderSection(ADJACENT_SECTION)
    const reference = signatureFromHtml(renderReferenceHtml(ADJACENT_SECTION))
    const actual = signatureFromElement(el)
    const { pass, diffs } = compareSignatures(reference, actual)
    expect(pass, JSON.stringify(diffs, null, 2)).toBe(true)
    expect(actual.texSources).toEqual(['x', 'y', 'z', 'z', 'a', 'b', 'c'])
    expect(actual.texSources.join('')).not.toContain('xyyyz')
    expect(actual.visibleText).toContain('x$y$z')
    expect(actual.katexErrors).toEqual([])
  })

  it('still renders display math and currency dollars', () => {
    const el = renderSection('Price $5 and $10.\n\n$$E=mc^2$$\n\nThen $x$.')
    const actual = signatureFromElement(el)
    expect(actual.texSources).toEqual(['E=mc^2', 'x'])
    expect(actual.displayMathCount).toBe(1)
    expect(actual.visibleText).toContain('$5')
    expect(actual.visibleText).toContain('$10')
    expect(actual.katexErrors).toEqual([])
  })
})
