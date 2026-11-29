/**
 * GFM cell boundaries win over `$` pairing in the independent reference.
 * `\$` is a literal dollar. `\|` stays inside the cell and is a literal pipe.
 */
import fs from 'node:fs'
import path from 'node:path'

import { render } from '@testing-library/react'
import { beforeAll, describe, expect, it } from 'vitest'

import LatexRenderer from '../../../components/LatexRenderer'
import { initializeRegistry } from '../../../config/loadModelConfigs'

import { compareSignatures } from './compare'
import { renderReferenceHtml } from './reference'
import { extractHeadingSection, REPO_ROOT } from './section'
import { signatureFromElement, signatureFromHtml } from './signature'

const MODEL_ID = 'xiaomi/mimo-v2.6-pro'

beforeAll(async () => {
  await initializeRegistry()
})

function visibleRows(html: string): string[][] {
  const root = document.createElement('div')
  root.innerHTML = html
  return [...root.querySelectorAll('table')].map(table =>
    [...table.querySelectorAll('tr')].map(row =>
      [...row.querySelectorAll('th, td')].map(cell => {
        const clone = cell.cloneNode(true) as HTMLElement
        clone.querySelectorAll('.katex-mathml, annotation').forEach(node => node.remove())
        return (clone.textContent ?? '').replace(/\s+/g, ' ').trim()
      })
    )
  )
}

function texSources(html: string): string[] {
  const root = document.createElement('div')
  root.innerHTML = html
  return [...root.querySelectorAll('annotation[encoding="application/x-tex"]')].map(node =>
    (node.textContent ?? '').replace(/\s+/g, ' ').trim()
  )
}

function renderProduct(markdown: string): HTMLElement {
  const { container } = render(<LatexRenderer modelId={MODEL_ID}>{markdown}</LatexRenderer>)
  const root = container.querySelector('.latex-content')
  if (!root) throw new Error('missing .latex-content')
  return root as HTMLElement
}

function expectSectionMatches(markdown: string): void {
  const html = renderReferenceHtml(markdown)
  expect(html).toContain('<table')
  expect(html).not.toContain('katex-error')
  const reference = signatureFromHtml(html)
  const product = signatureFromElement(renderProduct(markdown))
  const result = compareSignatures(reference, product)
  expect(result.diffs, JSON.stringify(result.diffs, null, 2)).toEqual([])
}

describe('reference checker table pipes', () => {
  it('renders the mimo Sample Calculations cost table as one intact section', () => {
    const saved = JSON.parse(
      fs.readFileSync(
        path.join(
          REPO_ROOT,
          'rendering-harness/runs/2026-11-27-pr365/xiaomi_mimo-v2.6-pro_04-mixed-markdown-latex.json'
        ),
        'utf8'
      )
    ) as { response: string }
    const section = extractHeadingSection(saved.response, 'Sample Calculations')
    expect(section).toContain('| $0$ |')
    expect(section).toContain('marginal cost')

    const html = renderReferenceHtml(section)
    expect(visibleRows(html)).toEqual([
      [
        ['Units (q)', 'Fixed Cost', 'Variable Cost', 'Total Cost'],
        ['0', '$100', '$0', '$100'],
        ['10', '$100', '$50', '$150'],
        ['50', '$100', '$250', '$350'],
      ],
    ])
    expect(texSources(html)).toEqual([
      'q',
      '0',
      '\\$100',
      '\\$0',
      '\\$100',
      '10',
      '\\$100',
      '\\$50',
      '\\$150',
      '50',
      '\\$100',
      '\\$250',
      '\\$350',
      'MC = \\frac{dC}{dq} = 5',
      'AC(q) = \\frac{C(q)}{q} = \\frac{100}{q} + 5',
      'q \\to \\infty',
      'AC(q) \\to 5',
    ])
    expect(texSources(html).some(tex => tex === '|')).toBe(false)
    expectSectionMatches(section)
  })

  it('renders a currency-only table of \\$ cells without pairing across pipes', () => {
    const section = [
      '## Prices',
      '',
      '| Item | Cost | Note |',
      '| --- | --- | --- |',
      '| Widget | \\$100 | list |',
      '| Gadget | \\$0 | free |',
      '| Bundle | \\$1,200 | pair |',
      '',
    ].join('\n')
    const html = renderReferenceHtml(section)
    expect(visibleRows(html)).toEqual([
      [
        ['Item', 'Cost', 'Note'],
        ['Widget', '$100', 'list'],
        ['Gadget', '$0', 'free'],
        ['Bundle', '$1,200', 'pair'],
      ],
    ])
    expect(texSources(html)).toEqual([])
    expectSectionMatches(section)
  })

  it('renders real inline math inside every cell of the table', () => {
    const section = [
      '## Formulas',
      '',
      '| Name | Formula | Value |',
      '| --- | --- | --- |',
      '| Sum | $x^2 + y^2$ | $1$ |',
      '| Half | $\\frac{1}{2}$ | $0.5$ |',
      '',
    ].join('\n')
    const html = renderReferenceHtml(section)
    const rows = visibleRows(html)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveLength(3)
    expect(rows[0].every(row => row.length === 3)).toBe(true)
    expect(rows[0][0]).toEqual(['Name', 'Formula', 'Value'])
    expect(rows[0][1][0]).toBe('Sum')
    expect(rows[0][1][2]).toBe('1')
    expect(rows[0][2][0]).toBe('Half')
    expect(rows[0][2][2]).toBe('0.5')
    expect(rows[0][1][1]).not.toContain('$')
    expect(rows[0][2][1]).not.toContain('$')
    expect(texSources(html)).toEqual(['x^2 + y^2', '1', '\\frac{1}{2}', '0.5'])
    expectSectionMatches(section)
  })

  it('keeps \\| inside math in one cell', () => {
    const section = [
      '## Absolute value',
      '',
      '| Concept | Formula |',
      '| --- | --- |',
      '| Absolute | $f(x) = \\|x\\|$ |',
      '| Split | $a \\| b$ |',
      '',
    ].join('\n')
    const html = renderReferenceHtml(section)
    expect(visibleRows(html)).toEqual([
      [
        ['Concept', 'Formula'],
        ['Absolute', 'f(x)=∣x∣'],
        ['Split', 'a∣b'],
      ],
    ])
    expect(texSources(html)).toEqual(['f(x) = |x|', 'a | b'])
    expect(visibleRows(html)[0].every(row => row.length === 2)).toBe(true)
    expectSectionMatches(section)
  })
})
