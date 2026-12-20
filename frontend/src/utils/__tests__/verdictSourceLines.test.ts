import { describe, expect, it } from 'vitest'

import {
  formatVerdictAsOf,
  verdictSourceLead,
  verdictSourceLines,
  verdictSourceLinkLabel,
} from '../verdictSourceLines'

describe('verdictSourceLines', () => {
  it('turns a Code Arena citation into a readable source with the board date', () => {
    expect(
      verdictSourceLines('Code Arena (LMArena webdev overall, arena.ai)', '2026-11-23')
    ).toEqual([
      {
        name: 'LM Arena Code Arena',
        measures: 'How people prefer coding answers',
        href: 'https://arena.ai',
        asOf: '2026-11-23',
      },
    ])
  })

  it('names SWE-Bench without inventing a link when the catalog has no domain', () => {
    expect(verdictSourceLines('SWE-Bench Pro public (Scale Labs)', '2026-11-27')).toEqual([
      {
        name: 'SWE-Bench Pro',
        measures: 'Share of real coding tasks the model solved',
        href: null,
        asOf: '2026-11-27',
      },
    ])
  })

  it('links LegalBench to the site named in the citation', () => {
    const [line] = verdictSourceLines('LegalBench (vals.ai)', '2026-11-27')
    expect(line?.name).toBe('VALS LegalBench')
    expect(line?.measures).toBe('Score on legal tasks')
    expect(line?.href).toBe('https://www.vals.ai')
  })

  it('names longer queries instead of the overall text board', () => {
    const [line] = verdictSourceLines('Longer queries (LMArena text, arena.ai)', '2026-11-22')
    expect(line?.name).toBe('LM Arena longer queries')
    expect(line?.measures).toBe('How people prefer answers to longer prompts')
    expect(line?.href).toBe('https://arena.ai')
    expect(verdictSourceLines('Document Arena (LMArena, arena.ai)', '2026-11-09')[0]?.name).toBe(
      'LM Arena documents'
    )
  })

  it('keeps creative writing distinct from the overall text board', () => {
    const writing = verdictSourceLines('Creative Writing (LMArena text, arena.ai)', '2026-11-22')
    const overall = verdictSourceLines(
      'Overall (LMArena text, style control, arena.ai)',
      '2026-11-22'
    )
    expect(writing[0]?.name).toBe('LM Arena Creative Writing')
    expect(overall[0]?.name).toBe('LM Arena text')
    expect(writing[0]?.href).toBe('https://arena.ai')
  })

  it('falls back to a cleaned name and a named domain', () => {
    expect(verdictSourceLines('Example board (results.example.com)', null)).toEqual([
      {
        name: 'Example board',
        measures: 'Public ranking for this category',
        href: 'https://results.example.com',
        asOf: null,
      },
    ])
  })

  it('returns no lines for a blank source', () => {
    expect(verdictSourceLines('   ', '2026-11-27')).toEqual([])
  })
})

describe('formatVerdictAsOf', () => {
  it('formats an ISO date in UTC so the day does not shift', () => {
    expect(formatVerdictAsOf('2026-11-23')).toBe('November 23, 2026')
    expect(formatVerdictAsOf(null)).toBeNull()
    expect(formatVerdictAsOf('published')).toBe('published')
  })
})

describe('verdictSourceLead', () => {
  it('names the category board the winner came from', () => {
    expect(verdictSourceLead('Best for coding')).toBe(
      'Highest on the Best for coding board among the models you compared. This ranking comes from public rating sites.'
    )
  })
})

describe('verdictSourceLinkLabel', () => {
  it('names the board and the site the link opens', () => {
    expect(verdictSourceLinkLabel('LM Arena longer queries', 'https://arena.ai')).toBe(
      'LM Arena longer queries on arena.ai'
    )
    expect(verdictSourceLinkLabel('VALS LegalBench', 'https://www.vals.ai')).toBe(
      'VALS LegalBench on vals.ai'
    )
    expect(verdictSourceLinkLabel('SWE-Bench Pro', null)).toBe('SWE-Bench Pro')
  })
})
