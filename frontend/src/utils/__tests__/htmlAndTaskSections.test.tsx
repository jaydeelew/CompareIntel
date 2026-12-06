/**
 * Sections 8 and 12 of the stepfun/step-5 complex-scenarios reply.
 * The whole heading section must match the markdown-it + KaTeX reference.
 * The step-5-preview allowlist (em/strong/visible text only) must not be
 * able to hide a missing checkbox or a rewritten HTML tag.
 */
import { render } from '@testing-library/react'
import { beforeAll, describe, expect, it } from 'vitest'

import LatexRenderer from '../../components/LatexRenderer'
import { initializeRegistry } from '../../config/loadModelConfigs'
import { processMarkdownLists } from '../latex/lists'

import { BUG_CASES } from './renderingAudit/catalog'
import { compareSignatures } from './renderingAudit/compare'
import { renderReferenceHtml } from './renderingAudit/reference'
import { REFERENCE_ALLOWLIST } from './renderingAudit/referenceAllowlist'
import { loadBugSection } from './renderingAudit/section'
import { signatureFromElement, signatureFromHtml } from './renderingAudit/signature'

beforeAll(async () => {
  await initializeRegistry()
})

function renderLatex(markdown: string, modelId: string): HTMLElement {
  const { container } = render(<LatexRenderer modelId={modelId}>{markdown}</LatexRenderer>)
  return container.querySelector('.latex-content') as HTMLElement
}

function section(id: string): { markdown: string; modelId: string; root: HTMLElement } {
  const bug = BUG_CASES.find(entry => entry.id === id)
  if (!bug) throw new Error(`missing catalog entry ${id}`)
  const { section: markdown } = loadBugSection(bug)
  return { markdown, modelId: bug.modelId, root: renderLatex(markdown, bug.modelId) }
}

describe('stepfun/step-5 sections 8 and 12', () => {
  it('section 8 matches the reference, including the nested checkbox', () => {
    const { markdown, root } = section('34-nested-task-list')
    const result = compareSignatures(
      signatureFromHtml(renderReferenceHtml(markdown)),
      signatureFromElement(root)
    )
    expect(result.diffs, JSON.stringify(result.diffs, null, 2)).toEqual([])
    const checks = root.querySelectorAll('input[type="checkbox"]')
    expect(checks).toHaveLength(4)
    const nested = root.querySelector('li ul input[type="checkbox"]')
    expect(nested).toBeTruthy()
    expect(nested?.hasAttribute('checked')).toBe(true)
    expect(root.textContent ?? '').not.toMatch(/- \[x\]/)
  })

  it('section 12 matches the reference and renders raw HTML', () => {
    const { markdown, root } = section('35-html-tag-not-math')
    const result = compareSignatures(
      signatureFromHtml(renderReferenceHtml(markdown)),
      signatureFromElement(root)
    )
    expect(result.diffs, JSON.stringify(result.diffs, null, 2)).toEqual([])
    const text = root.textContent ?? ''
    expect(text).not.toContain('÷')
    expect(text).not.toContain('<b>')
    expect(text).not.toContain('</b>')
    expect(text).not.toContain('<div')
    expect(text).not.toContain('</div>')
    expect(root.querySelector('div[align="center"]')).toBeTruthy()
    expect(root.querySelector('b')?.textContent).toContain('Bold text')
    const display = root.querySelector('.katex-display')
    expect(display).toBeTruthy()
    expect(display?.textContent ?? '').toMatch(/Centered/)
  })

  it('folds an indented task item into the parent task placeholder', () => {
    const processed = processMarkdownLists('- [x] Parent\n  - [x] Child $a$\n- [ ] Sibling')
    expect(processed).toContain('<ul class="task-list">')
    expect(processed).toContain('Child')
    expect(processed).not.toContain('- [x]')
    expect(processed).not.toContain('__NESTED_TASK_')
  })

  it('does not allowlist the fields that hid the two defects', () => {
    const entry = REFERENCE_ALLOWLIST.find(
      item =>
        item.modelId === 'stepfun/step-5-preview' && item.promptName === '05-complex-scenarios'
    )
    expect(entry).toBeTruthy()
    expect(entry?.fields).not.toContain('taskChecks')
    expect(entry?.fields).not.toContain('literalHtmlTags')
  })
})
