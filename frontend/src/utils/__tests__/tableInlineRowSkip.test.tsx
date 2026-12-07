/**
 * openai/gpt-oss-120b 04-mixed-markdown-latex: `\\[2pt]` inside inline
 * `\(...\)` in a GFM cell must stay a TeX row break. The bracket display
 * matcher used to treat that second backslash as `\[` and swallow the
 * following rule, the Real-World heading, and the paragraph after it.
 */
import { render } from '@testing-library/react'
import { beforeAll, describe, expect, it } from 'vitest'

import LatexRenderer from '../../components/LatexRenderer'
import { initializeRegistry } from '../../config/loadModelConfigs'

import {
  BUG_CASES,
  compareSignatures,
  filterProseLatexEnhancementDiffs,
  loadBugSection,
  renderReferenceHtml,
  signatureFromElement,
  signatureFromHtml,
} from './renderingAudit'

beforeAll(async () => {
  await initializeRegistry()
})

describe('bug 36: inline \\\\[2pt] in a GFM table cell', () => {
  const bug = BUG_CASES.find(entry => entry.id === '36-table-inline-row-skip')

  it('matches the reference from Linear Algebra through the Example heading', () => {
    expect(bug).toBeTruthy()
    const { section } = loadBugSection(bug!)
    expect(section).toContain('Linear Algebra with Lists')
    expect(section).toContain('Real')
    expect(section).toContain('Example: Buying 10 Units')
    expect(section).not.toContain('Quick Recap')
    expect(section).toContain('\\\\[2pt]')

    const ref = signatureFromHtml(renderReferenceHtml(section))
    const { container } = render(<LatexRenderer modelId={bug!.modelId}>{section}</LatexRenderer>)
    const el = container.querySelector('.latex-content') as HTMLElement
    expect(el).toBeTruthy()
    const actual = signatureFromElement(el)
    const compared = compareSignatures(ref, actual)
    const diffs = filterProseLatexEnhancementDiffs(compared.diffs, section, actual)
    if (diffs.length) {
      expect.fail(
        diffs
          .map(
            diff =>
              `- ${diff.field}\n  expected: ${JSON.stringify(diff.expected).slice(0, 500)}\n  actual:   ${JSON.stringify(diff.actual).slice(0, 500)}`
          )
          .join('\n')
      )
    }

    expect(el.querySelector('.katex-error')).toBeNull()
    const rows = el.querySelectorAll('table tr')
    expect(rows).toHaveLength(4)
    const inverseCell = rows[3].children[1] as HTMLElement
    expect(inverseCell.querySelector('.katex-display')).toBeNull()
    const tex = inverseCell.querySelector('annotation')?.textContent ?? ''
    expect(tex).toContain('\\begin{pmatrix}')
    expect(tex).toContain('2pt')
    const glyphs = inverseCell.querySelector('.katex-html')?.textContent ?? ''
    expect(glyphs).not.toContain('\\begin{pmatrix}')
    expect(glyphs.length).toBeGreaterThan(0)

    const headings = Array.from(el.querySelectorAll('h2, h3')).map(node => node.textContent ?? '')
    expect(headings.some(text => text.includes('Real') && text.includes('World'))).toBe(true)
    expect(headings.some(text => text.includes('Example: Buying 10 Units'))).toBe(true)
    expect(el.textContent).toContain('fixed cost')
    expect(el.textContent).toContain('per unit produced')
  })
})
