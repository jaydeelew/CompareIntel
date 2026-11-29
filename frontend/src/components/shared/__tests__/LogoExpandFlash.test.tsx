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

  it('renders the logo without a fetchPriority unknown-prop warning', () => {
    mockMotion(false)
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const unknownProp = () =>
      error.mock.calls.some(args =>
        args.some(arg => typeof arg === 'string' && arg.includes('does not recognize'))
      )

    const plain = render(<LogoExpandFlash active />)
    expect(unknownProp()).toBe(false)
    plain.unmount()

    const hero = render(
      <LogoExpandFlash active imgProps={{ fetchpriority: 'high', decoding: 'async' }} />
    )
    expect(hero.container.querySelector('img')).toHaveAttribute('fetchpriority', 'high')
    expect(unknownProp()).toBe(false)
    hero.unmount()

    const { container } = render(
      <LogoExpandFlash active imgProps={{ fetchPriority: 'high', decoding: 'async' }} />
    )
    const img = container.querySelector('img')
    expect(img).toHaveAttribute('fetchpriority', 'high')
    expect(img).toHaveAttribute('decoding', 'async')
    expect(unknownProp()).toBe(false)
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

  it('keeps the hero tile flash and scopes a 0.7s full-width fade to the card', () => {
    const animations = readFileSync(join(stylesDir, 'animations.css'), 'utf8')
    const hero = readFileSync(join(stylesDir, 'hero.css'), 'utf8')
    const results = readFileSync(join(stylesDir, 'results.css'), 'utf8')

    const keyframes = (css: string, name: string) => {
      const header = `@keyframes ${name} {`
      const start = css.indexOf(header)
      expect(start, header).toBeGreaterThanOrEqual(0)
      let depth = 1
      let index = start + header.length
      while (index < css.length && depth > 0) {
        if (css[index] === '{') depth += 1
        else if (css[index] === '}') depth -= 1
        index += 1
      }
      return css.slice(start + header.length, index - 1)
    }
    const heroOpacity = keyframes(animations, 'logoFlashOpacity')
    const heroScale = keyframes(animations, 'logoFlashScale')
    expect(heroOpacity).toContain('opacity: 0.6')
    expect(heroOpacity).toContain('opacity: 0.4')
    expect(heroOpacity).toContain('opacity: 0.2')
    expect(heroOpacity).not.toContain('opacity: 0.15')
    expect(heroScale).toContain('transform: scale(0.8)')
    expect(heroScale).toContain('transform: scale(1.05)')
    expect(heroScale).toContain('transform: scale(0.9)')
    const mobileOpacity = keyframes(hero, 'logoFlashMobileOpacity')
    const mobileScale = keyframes(hero, 'logoFlashMobileScale')
    expect(mobileOpacity).toContain('opacity: 0.7')
    expect(mobileOpacity).toContain('opacity: 0.45')
    expect(mobileOpacity).toContain('opacity: 0.24')
    expect(mobileScale).toContain('transform: scale(1.45)')
    expect(hero).toMatch(/animation:\s*logoFlashOpacity 0\.8s ease-out/)
    expect(hero).toMatch(
      /\.logo-expand-flash\.active \.logo-expand-flash-img\s*\{[^}]*animation:\s*logoFlashScale 0\.8s ease-out/
    )
    expect(hero).toMatch(/animation:\s*logoFlashMobileOpacity 0\.8s ease-out/)
    expect(hero).toMatch(/animation:\s*logoFlashMobileScale 0\.8s ease-out/)
    expect(hero).not.toMatch(/animation:\s*logoFlashOpacity 1s/)
    expect(hero).not.toMatch(/animation:\s*logoFlashScale 1s/)
    expect(hero).not.toMatch(/animation:\s*logoFlashMobileOpacity 1s/)
    expect(hero).not.toMatch(/animation:\s*logoFlashMobileScale 1s/)
    expect(hero).not.toMatch(/\.hero-logo-flash\.active\s*\{[^}]*animation:/)
    expect(hero).toMatch(/\.logo-expand-flash\s*\{[^}]*pointer-events:\s*none/)
    expect(results).not.toMatch(/@keyframes logoFlash/)

    expect(results).toMatch(
      /\.result-card-logo-flash\.logo-expand-flash\.active\s*\{[^}]*animation:\s*resultCardLogoOpacity 0\.7s ease-out/
    )
    expect(results).toMatch(
      /\.result-card-logo-flash\.logo-expand-flash\.active \.logo-expand-flash-img\s*\{[^}]*animation:\s*resultCardLogoScale 0\.7s ease-out/
    )
    expect(results).not.toMatch(/animation:\s*resultCardLogo(?:Opacity|Scale) (?!0\.7s)/)
    const cardOpacity = keyframes(results, 'resultCardLogoOpacity')
    expect(cardOpacity).toContain('opacity: 0.15')
    expect(cardOpacity).not.toContain('opacity: 0.28')
    expect(results).toMatch(/\.best-response-check\s*\{[^}]*color:\s*var\(--text-subtle\)/)
    expect(results).toMatch(
      /\.best-response-button--selected \.best-response-check\s*\{[^}]*background:\s*var\(--success-color\)/
    )
    expect(results).not.toMatch(
      /\.best-response-button--selected \.best-response-check\s*\{[^}]*background:\s*var\(--primary-color\)/
    )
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
