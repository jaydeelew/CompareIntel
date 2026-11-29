/// <reference types="@testing-library/jest-dom" />

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { LogoExpandFlash } from '../LogoExpandFlash'

const stylesDir = join(dirname(fileURLToPath(import.meta.url)), '../../../styles')

function mockMotion(reduced: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
    matches: reduced && query === '(prefers-reduced-motion: reduce)',
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

describe('LogoExpandFlash', () => {
  it('plays the shared hero logo expand', () => {
    mockMotion(false)
    const { container } = render(
      <LogoExpandFlash active className="hero-logo-flash" imgClassName="hero-flash-logo-img" />
    )
    const flash = container.querySelector('.logo-expand-flash')
    expect(flash).toHaveClass('active', 'hero-logo-flash')
    expect(flash).not.toHaveClass('logo-expand-flash--reduced')
    const img = flash?.querySelector('img')
    expect(img).toHaveAttribute('src', '/brand/logo.svg')
    expect(img).toHaveClass('logo-expand-flash-img', 'hero-flash-logo-img')
    vi.restoreAllMocks()
  })

  it('does not add the playing class when motion is reduced', () => {
    mockMotion(true)
    const { container } = render(<LogoExpandFlash active />)
    const flash = container.querySelector('.logo-expand-flash')
    expect(flash).not.toHaveClass('active')
    expect(flash).toHaveClass('logo-expand-flash--reduced')
    vi.restoreAllMocks()
  })

  it('reuses the hero capability-tile logo keyframes instead of a second animation', () => {
    const animations = readFileSync(join(stylesDir, 'animations.css'), 'utf8')
    const hero = readFileSync(join(stylesDir, 'hero.css'), 'utf8')
    const results = readFileSync(join(stylesDir, 'results.css'), 'utf8')

    expect(animations).toMatch(/@keyframes logoFlashOpacity/)
    expect(animations).toMatch(/@keyframes logoFlashScale/)
    expect(hero).toMatch(/\.logo-expand-flash\.active\s*\{[^}]*animation:\s*logoFlashOpacity/)
    expect(hero).toMatch(
      /\.logo-expand-flash\.active \.logo-expand-flash-img\s*\{[^}]*animation:\s*logoFlashScale/
    )
    expect(hero).toMatch(/animation:\s*logoFlashMobileOpacity/)
    expect(hero).toMatch(/animation:\s*logoFlashMobileScale/)
    expect(hero).not.toMatch(/\.hero-logo-flash\.active\s*\{[^}]*animation:/)
    expect(results).not.toMatch(/@keyframes logoFlash/)
    expect(readFileSync(join(stylesDir, '../components/layout/Hero.tsx'), 'utf8')).toContain(
      '<LogoExpandFlash'
    )
  })
})
