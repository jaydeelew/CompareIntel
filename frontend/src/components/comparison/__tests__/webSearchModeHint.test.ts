import { describe, expect, it } from 'vitest'

import { webSearchModeHint } from '../webSearchModeHint'

describe('webSearchModeHint', () => {
  it('explains Auto, Always On, and Off', () => {
    expect(webSearchModeHint('auto').title).toBe('Web Search Auto')
    expect(webSearchModeHint('auto').message).toMatch(/automatically/)
    expect(webSearchModeHint('always_on').title).toBe('Web Search Always On')
    expect(webSearchModeHint('always_on').message).toMatch(/every selected text model/)
    expect(webSearchModeHint('off').title).toBe('Web Search Off')
    expect(webSearchModeHint('off').message).toMatch(/own knowledge/)
  })
})
