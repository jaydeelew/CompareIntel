import { describe, expect, it } from 'vitest'

import { formatSearchStatusLabel, parseSearchMetadata, restoreWebSearchMode } from '../webSearch'

describe('webSearch helpers', () => {
  it('parses search metadata from the backend payload', () => {
    const parsed = parseSearchMetadata({
      queries: ['best laptop 2026'],
      sources: [
        {
          title: 'Review',
          url: 'https://example.com/review',
          domain: 'example.com',
          searched_at: '2026-12-22T00:00:00Z',
          provider: 'brave',
        },
      ],
      searched_at: '2026-12-22T00:00:00Z',
      provider: 'brave',
    })
    expect(parsed?.sources[0]?.domain).toBe('example.com')
    expect(parsed?.queries).toEqual(['best laptop 2026'])
  })

  it('formats live search and reading labels', () => {
    expect(formatSearchStatusLabel({ status: 'searching', query: 'best laptop 2026' })).toBe(
      'Searching “best laptop 2026”'
    )
    expect(
      formatSearchStatusLabel({
        status: 'reading',
        url: 'https://example.com/a',
        domain: 'example.com',
      })
    ).toBe('Reading example.com…')
  })

  it('restores the 3-way mode and falls back from the legacy boolean', () => {
    expect(restoreWebSearchMode({ composer_web_search_mode: 'always_on' })).toBe('always_on')
    expect(restoreWebSearchMode({ composer_web_search_enabled: true })).toBe('auto')
    expect(restoreWebSearchMode({ webSearchEnabled: false })).toBe('off')
  })
})
