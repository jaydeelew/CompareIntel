/**
 * An unclosed fenced code block runs to the end of the document
 * (CommonMark/GFM). Truncated model replies must not leak the opener as
 * literal backticks or turn a `#` comment into a heading.
 */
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

const MODEL = 'openai/gpt-4o-mini'

/** Exact Scenario 3 excerpt from the truncated google/gemini-helium 05 reply. */
export const GEMINI_HELIUM_SCENARIO_3 = [
  '## Scenario 3: Code and Math Mixed',
  '',
  '```python',
  'import math',
  '',
  'def circle_area(r: float) -> float:',
  '    # Formula',
].join('\n')

function renderReply(markdown: string, modelId = MODEL): HTMLElement {
  const { container } = render(<LatexRenderer modelId={modelId}>{markdown}</LatexRenderer>)
  return container.querySelector('.latex-content') as HTMLElement
}

function blockCode(el: HTMLElement): string {
  return el.querySelector('pre code')?.textContent ?? ''
}

beforeAll(async () => {
  await initializeRegistry()
})

describe('unclosed fenced code blocks at EOF', () => {
  it('renders the gemini-helium Scenario 3 excerpt as a Python code block', () => {
    const el = renderReply(GEMINI_HELIUM_SCENARIO_3)
    expect(el.querySelector('h2')?.textContent).toContain('Scenario 3: Code and Math Mixed')
    expect(el.querySelector('pre code')).not.toBeNull()
    expect(blockCode(el)).toContain('# Formula')
    expect(blockCode(el)).toContain('import math')
    expect(el.querySelector('h1')).toBeNull()
    expect(el.textContent).not.toContain('```python')
    expect(el.textContent).not.toContain('```')
    const result = compareSignatures(
      signatureFromHtml(renderReferenceHtml(GEMINI_HELIUM_SCENARIO_3)),
      signatureFromElement(el)
    )
    expect(result.diffs, JSON.stringify(result.diffs, null, 2)).toEqual([])
  })

  it('keeps # comments and $math$ inside an unclosed tilde fence', () => {
    const markdown = ['~~~python', '# Formula', 'price = $50', 'slash = \\alpha'].join('\n')
    const el = renderReply(markdown)
    expect(blockCode(el)).toContain('# Formula')
    expect(blockCode(el)).toContain('price = $50')
    expect(blockCode(el)).toContain('slash = \\alpha')
    expect(el.querySelector('h1')).toBeNull()
    expect(el.querySelector('.katex')).toBeNull()
    expect(el.textContent).not.toContain('~~~')
  })

  it('still renders a closed fence and an inline code span', () => {
    const markdown = ['Use `print(1)` then:', '', '```python', 'print(1)', '```'].join('\n')
    const el = renderReply(markdown)
    expect(blockCode(el)).toBe('print(1)')
    expect(el.querySelector('code.inline-code')?.textContent).toBe('print(1)')
    expect(el.textContent).not.toContain('```')
  })

  it('keeps a nested 3-backtick line inside a 4-backtick fence', () => {
    const markdown = ['````markdown', '```python', 'print(1)', '```', '````'].join('\n')
    const el = renderReply(markdown)
    expect(blockCode(el)).toContain('```python')
    expect(blockCode(el)).toContain('print(1)')
    expect(el.querySelectorAll('pre code')).toHaveLength(1)
  })
})
