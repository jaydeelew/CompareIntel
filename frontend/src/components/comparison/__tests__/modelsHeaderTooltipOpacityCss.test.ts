import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const modelsCss = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../../../styles/models.css'),
  'utf8'
)

describe('model header tooltip opacity', () => {
  it('paints header hint bubbles with the shared opaque tooltip surface', () => {
    const rule = modelsCss.match(
      /\.models-header-controls \.tooltip-content\s*\{[^}]*background:\s*var\(--bg-elevated\)[^}]*\}/
    )
    expect(rule?.[0]).toMatch(/background:\s*var\(--bg-elevated\)/)
    expect(rule?.[0]).toMatch(/border:\s*1px solid var\(--border-color\)/)
    expect(rule?.[0]).toMatch(/box-shadow:\s*var\(--shadow-xl\)/)
    expect(rule?.[0]).not.toMatch(/opacity/)
  })

  it('does not fade the collapse and clear hint bubbles in', () => {
    const rule = modelsCss.match(/\.models-action-hint-bubble\s*\{[^}]*\}/)
    expect(rule?.[0]).toMatch(/transition:\s*visibility 0\.15s/)
    expect(rule?.[0]).not.toMatch(/opacity/)
  })

  it('paints the header tier info tooltip with the same opaque surface', () => {
    const rule = modelsCss.match(
      /\.models-section-header \.advanced-settings-tooltip\s*\{[^}]*background:\s*var\(--bg-elevated\)[^}]*\}/
    )
    expect(rule?.[0]).toMatch(/border:\s*1px solid var\(--border-color\)/)
    expect(rule?.[0]).toMatch(/box-shadow:\s*var\(--shadow-xl\)/)
    expect(rule?.[0]).toMatch(/transition:\s*visibility 0\.15s/)
    expect(rule?.[0]).not.toMatch(/opacity/)
  })
})
