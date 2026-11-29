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

  it('keeps the hero tile flash and scopes a slower full-width fade to the card', () => {
    const animations = readFileSync(join(stylesDir, 'animations.css'), 'utf8')
    const hero = readFileSync(join(stylesDir, 'hero.css'), 'utf8')
    const results = readFileSync(join(stylesDir, 'results.css'), 'utf8')

    expect(animations).toMatch(/@keyframes logoFlashOpacity/)
    expect(animations).toMatch(/@keyframes logoFlashScale/)
    expect(hero).toMatch(/animation:\s*logoFlashOpacity 0\.8s ease-out/)
    expect(hero).toMatch(
      /\.logo-expand-flash\.active \.logo-expand-flash-img\s*\{[^}]*animation:\s*logoFlashScale 0\.8s ease-out/
    )
    expect(hero).toMatch(/animation:\s*logoFlashMobileOpacity 0\.8s ease-out/)
    expect(hero).toMatch(/animation:\s*logoFlashMobileScale 0\.8s ease-out/)
    expect(hero).not.toMatch(/\.hero-logo-flash\.active\s*\{[^}]*animation:/)
    expect(hero).toMatch(/\.logo-expand-flash\s*\{[^}]*pointer-events:\s*none/)
    expect(results).not.toMatch(/@keyframes logoFlash/)

    expect(results).toMatch(
      /\.result-card-logo-flash\.logo-expand-flash\.active\s*\{[^}]*animation:\s*resultCardLogoOpacity 1\.6s ease-out/
    )
    expect(results).toMatch(
      /\.result-card-logo-flash\.logo-expand-flash\.active \.logo-expand-flash-img\s*\{[^}]*animation:\s*resultCardLogoScale 1\.6s ease-out/
    )
    expect(results).toMatch(/@keyframes resultCardLogoOpacity[\s\S]*opacity:\s*0\.28/)
    expect(results).toMatch(/@keyframes resultCardLogoScale[\s\S]*transform:\s*scale\(1\)/)
    expect(results).toMatch(
      /\.result-card-logo-flash \.logo-expand-flash-img\s*\{[^}]*width:\s*100%/
    )
    expect(results).toMatch(/\.result-card-logo-flash\s*\{[^}]*overflow:\s*hidden/)
    expect(results).toMatch(/\.result-card-logo-flash\s*\{[^}]*pointer-events:\s*none/)
    expect(results).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.result-card-logo-flash\.logo-expand-flash\.active[\s\S]*?animation:\s*none/
    )
    expect(readFileSync(join(stylesDir, '../components/layout/Hero.tsx'), 'utf8')).toContain(
      '<LogoExpandFlash'
    )
  })
})
