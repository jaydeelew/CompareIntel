import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const stylesDir = join(dirname(fileURLToPath(import.meta.url)), '../../../styles')
const resultsCss = readFileSync(join(stylesDir, 'results.css'), 'utf8')
const heroCss = readFileSync(join(stylesDir, 'hero.css'), 'utf8')

describe('saved selections composer toolbar layout CSS', () => {
  it('groups the bookmark icon and default name in a tight cluster', () => {
    expect(resultsCss).toMatch(
      /\.saved-selections-bookmark-cluster\s*\{[^}]*display:\s*inline-flex/
    )
    expect(resultsCss).toMatch(/\.saved-selections-bookmark-cluster\s*\{[^}]*gap:\s*0\.3125rem/)
    expect(resultsCss).toMatch(
      /\.composer-toolbar \.saved-selections-bookmark-cluster \.saved-selections-button\s*\{[^}]*width:\s*18px/
    )
    expect(resultsCss).toMatch(
      /\.saved-selections-bookmark-cluster\s*\{[^}]*justify-content:\s*flex-start/
    )
  })

  it('pins composer action buttons to the right with margin-left auto', () => {
    expect(heroCss).toMatch(/\.composer-toolbar \.textarea-actions\s*\{[^}]*margin-left:\s*auto/)
  })

  it('paints an open saved-selections panel above the hero pricing line', () => {
    // The line is a direct child of .hero-section at z-index 10. The panel is
    // inside .hero-content (z-index 4), so only lowering the line (or lifting
    // the whole content layer) can change which one paints on top.
    expect(heroCss).toMatch(/\.hero-pricing-line\s*\{[^}]*z-index:\s*10/)
    expect(heroCss).toMatch(
      /\.hero-section:has\(\.saved-selections-dropdown\)\s*>\s*\.hero-pricing-line,\s*\.hero-section:has\(\.history-inline-list\)\s*>\s*\.hero-pricing-line\s*\{[^}]*z-index:\s*3/
    )
    const resting = heroCss.match(/\.hero-pricing-line\s*\{[^}]*z-index:\s*(\d+)/)
    const open = heroCss.match(
      /\.hero-section:has\(\.saved-selections-dropdown\)\s*>\s*\.hero-pricing-line[\s\S]*?z-index:\s*(\d+)/
    )
    expect(resting).not.toBeNull()
    expect(open).not.toBeNull()
    expect(Number(open?.[1])).toBeLessThan(4)
    expect(Number(open?.[1])).toBeLessThan(Number(resting?.[1]))
  })

  it('lifts the phone hero height cap while a composer panel is open', () => {
    const phoneStart = heroCss.indexOf('@media (max-width: 480px)')
    const phone = heroCss.slice(phoneStart)
    expect(phone).toMatch(/\.hero-section\s*\{[^}]*max-height:\s*calc\(/)
    expect(phone).toMatch(
      /\.hero-section:has\(\.history-inline-list\),\s*\.hero-section:has\(\.saved-selections-dropdown\)\s*\{[^}]*max-height:\s*none/
    )
    const openRule = phone.match(
      /\.hero-section:has\(\.history-inline-list\),\s*\.hero-section:has\(\.saved-selections-dropdown\)\s*\{[^}]*\}/
    )
    expect(openRule?.[0]).not.toMatch(/min-height:/)
  })

  it('keeps ellipsis truncation on long default selection names', () => {
    expect(resultsCss).toMatch(/\.default-selection-name\s*\{[^}]*text-overflow:\s*ellipsis/)
    expect(resultsCss).toMatch(/\.default-selection-name\s*\{[^}]*min-width:\s*0/)
    expect(resultsCss).toMatch(
      /\.saved-selections-bookmark-cluster > \.tooltip\.default-selection-name-tooltip,[\s\S]*?\{[^}]*justify-content:\s*flex-start/
    )
    expect(resultsCss).toMatch(
      /\.saved-selections-bookmark-cluster > \.tooltip\.default-selection-name-tooltip,[\s\S]*?\{[^}]*min-width:\s*0/
    )
    expect(resultsCss).toMatch(
      /\.saved-selections-bookmark-cluster > \.default-selection-name\s*\{[^}]*width:\s*max-content/
    )
  })
})
