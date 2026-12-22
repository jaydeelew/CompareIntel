import { describe, expect, it } from 'vitest'

import { linkNumericCitations } from '../citationLinks'

const sources = [
  { title: 'First source', url: 'https://example.com/one', domain: 'example.com' },
  { title: 'Second source', url: 'https://docs.example.com/two', domain: 'docs.example.com' },
]

describe('linkNumericCitations', () => {
  it('links [1] and [2] to matching sources', () => {
    const linked = linkNumericCitations('See [1] and [2] for details.', sources)
    expect(linked).toContain(
      '<a href="https://example.com/one" title="First source" target="_blank" rel="noopener noreferrer">[1]</a>'
    )
    expect(linked).toContain(
      '<a href="https://docs.example.com/two" title="Second source" target="_blank" rel="noopener noreferrer">[2]</a>'
    )
  })

  it('leaves citations inside fenced code unchanged', () => {
    const input = 'Intro [1]\n```\nkeep [1] literal\n```\n'
    const linked = linkNumericCitations(input, sources)
    expect(linked).toContain('>[1]</a>')
    expect(linked).toContain('keep [1] literal')
    expect(linked).not.toContain('keep <a href="https://example.com/one"')
  })

  it('leaves citations inside inline code unchanged', () => {
    const linked = linkNumericCitations('Use `[2]` then cite [2].', sources)
    expect(linked).toContain('`[2]`')
    expect(linked).toContain('>[2]</a>')
  })

  it('leaves citations inside LaTeX unchanged', () => {
    const linked = linkNumericCitations('Math $[1]$ and display $$[2]$$ plus cite [1].', sources)
    expect(linked).toContain('$[1]$')
    expect(linked).toContain('$$[2]$$')
    expect(linked).toContain('>[1]</a>')
  })

  it('does not rewrite an existing markdown link', () => {
    const linked = linkNumericCitations('Already [1](https://other.example)', sources)
    expect(linked).toBe('Already [1](https://other.example)')
  })
})
