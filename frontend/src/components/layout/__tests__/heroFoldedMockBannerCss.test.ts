import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const stylesDir = join(dirname(fileURLToPath(import.meta.url)), '../../../styles')
const heroCss = readFileSync(join(stylesDir, 'hero.css'), 'utf8')
const bannersCss = readFileSync(join(stylesDir, 'banners.css'), 'utf8')

describe('folded short-laptop hero padding with the mock-mode banner', () => {
  it('shifts the sticky header by the banner offset', () => {
    expect(bannersCss).toMatch(
      /\.app:has\(\.mock-mode-banner\)\s+\.app-header-shell\s*\{[^}]*top:\s*3\.5rem/
    )
  })

  it('adds the banner offset to the folded Sign Up clearance', () => {
    const shortLaptop = heroCss.slice(
      heroCss.indexOf(
        '@media (min-width: 1101px) and (max-height: 768px) {\n  .app:has(.app-header-shell--folded)'
      )
    )
    expect(shortLaptop).toMatch(
      /\.app:has\(\.app-header-shell--folded\)\s+\.hero-section\s*\{[^}]*padding-top:\s*3\.5rem/
    )
    expect(shortLaptop).toMatch(
      /\.app:has\(\.mock-mode-banner\):has\(\.app-header-shell--folded\)\s+\.hero-section\s*\{[^}]*padding-top:\s*calc\(3\.5rem \+ 3\.5rem\)/
    )
  })
})
