import { renderHook } from '@testing-library/react'
import { type RefObject } from 'react'
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'

import { useCenteredPricingLine } from '../useCenteredPricingLine'

describe('useCenteredPricingLine', () => {
  let mockElement: HTMLDivElement
  let mockHeroSection: HTMLDivElement
  let mockContainer: HTMLDivElement
  let mockCredits: HTMLDivElement

  beforeEach(() => {
    mockElement = document.createElement('div')
    mockHeroSection = document.createElement('div')
    mockContainer = document.createElement('div')
    mockCredits = document.createElement('div')

    mockHeroSection.className = 'hero-section'
    mockCredits.className = 'credits-remaining-wrapper'
    mockContainer.appendChild(mockCredits)
    mockContainer.appendChild(mockElement)
    mockHeroSection.appendChild(mockContainer)
    document.body.appendChild(mockHeroSection)

    // Mock getBoundingClientRect
    vi.spyOn(mockElement, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      bottom: 120,
      left: 0,
      right: 100,
      width: 100,
      height: 20,
      x: 0,
      y: 100,
      toJSON: () => {},
    })
    vi.spyOn(mockHeroSection, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      bottom: 500,
      left: 0,
      right: 100,
      width: 100,
      height: 500,
      x: 0,
      y: 0,
      toJSON: () => {},
    })
    vi.spyOn(mockContainer, 'getBoundingClientRect').mockReturnValue({
      top: 50,
      bottom: 400,
      left: 0,
      right: 100,
      width: 100,
      height: 350,
      x: 0,
      y: 50,
      toJSON: () => {},
    })
    vi.spyOn(mockCredits, 'getBoundingClientRect').mockReturnValue({
      top: 80,
      bottom: 100,
      left: 0,
      right: 100,
      width: 100,
      height: 20,
      x: 0,
      y: 80,
      toJSON: () => {},
    })

    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    Object.defineProperty(window, 'visualViewport', {
      value: {
        offsetTop: 0,
        height: 800,
        addEventListener: () => {},
        removeEventListener: () => {},
      },
      configurable: true,
    })

    // Mock offsetParent
    Object.defineProperty(mockElement, 'offsetParent', {
      get: () => mockContainer,
      configurable: true,
    })

    // Mock closest
    mockElement.closest = vi.fn((selector: string) => {
      if (selector === '.hero-section') return mockHeroSection
      return null
    })
  })

  afterEach(() => {
    document.body.removeChild(mockHeroSection)
    vi.restoreAllMocks()
  })

  it('leaves the line to CSS instead of writing an inline top', () => {
    const ref: RefObject<HTMLDivElement | null> = { current: mockElement }

    renderHook(() => useCenteredPricingLine(ref, true))

    return new Promise<void>(resolve => {
      setTimeout(() => {
        expect(mockElement.style.top).toBe('')
        expect(mockElement.style.bottom).toBe('')
        resolve()
      }, 50)
    })
  })

  it('should not position when disabled', () => {
    const ref: RefObject<HTMLDivElement | null> = { current: mockElement }

    renderHook(() => useCenteredPricingLine(ref, false))

    return new Promise<void>(resolve => {
      setTimeout(() => {
        expect(mockElement.style.top).toBe('')
        resolve()
      }, 50)
    })
  })

  it('should not position when element is null', () => {
    const ref: RefObject<HTMLDivElement | null> = { current: null }

    expect(() => {
      renderHook(() => useCenteredPricingLine(ref, true))
    }).not.toThrow()
  })

  it('clears a stale inline pin so the hero anchor can apply', () => {
    mockElement.style.top = '120px'
    mockElement.style.bottom = 'auto'
    const ref: RefObject<HTMLDivElement | null> = { current: mockElement }

    renderHook(() => useCenteredPricingLine(ref, true))

    return new Promise<void>(resolve => {
      setTimeout(() => {
        expect(mockElement.style.top).toBe('')
        expect(mockElement.style.bottom).toBe('')
        resolve()
      }, 50)
    })
  })
})
