import { render } from '@testing-library/react'
import { beforeAll, describe, expect, it } from 'vitest'

import { initializeRegistry } from '../../config/loadModelConfigs'
import LatexRenderer from '../LatexRenderer'

beforeAll(async () => {
  await initializeRegistry()
})

const sources = [
  { title: 'Example review', url: 'https://example.com/review', domain: 'example.com' },
  { title: 'Docs', url: 'https://docs.example.com', domain: 'docs.example.com' },
]

describe('LatexRenderer numeric citations', () => {
  it('links [1] and [2] while leaving code and LaTeX untouched', () => {
    const markdown = [
      'Cited [1] and [2].',
      '',
      'Inline code `[1]` stays literal.',
      '',
      '```',
      'fenced [2]',
      '```',
      '',
      'Math $[1]$ and $$[2]$$.',
    ].join('\n')

    const { container } = render(
      <LatexRenderer citationSources={sources}>{markdown}</LatexRenderer>
    )

    const citationLinks = Array.from(container.querySelectorAll('a')).filter(anchor =>
      /^\[\d+\]$/.test(anchor.textContent || '')
    )
    expect(citationLinks).toHaveLength(2)
    expect(citationLinks[0]).toHaveAttribute('href', 'https://example.com/review')
    expect(citationLinks[0]).toHaveAttribute('title', 'Example review')
    expect(citationLinks[0]).toHaveAttribute('target', '_blank')
    expect(citationLinks[0]).toHaveAttribute('rel', 'noopener noreferrer')
    expect(citationLinks[1]).toHaveAttribute('href', 'https://docs.example.com')
    expect(citationLinks[1]).toHaveAttribute('title', 'Docs')

    expect(container.querySelector('code.inline-code')?.textContent).toBe('[1]')
    expect(container.textContent).toContain('fenced [2]')
    expect(container.querySelector('.katex')).toBeTruthy()
    expect(container.innerHTML).not.toContain('href="https://example.com/review "')
  })
})
