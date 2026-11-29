/// <reference types="@testing-library/jest-dom" />

import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { useExpandFromOrigin, usePrefersReducedMotion } from '../useExpandFromOrigin'

function ExpandProbe({ active }: { active: boolean }) {
  const reducedMotion = usePrefersReducedMotion()
  const { stackElevated } = useExpandFromOrigin(active)
  return (
    <div
      data-testid="expand-probe"
      data-elevated={stackElevated ? 'true' : 'false'}
      data-reduced={reducedMotion ? 'true' : 'false'}
    />
  )
}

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

describe('useExpandFromOrigin', () => {
  it('elevates on the same flip the hero tile uses', () => {
    mockMotion(false)
    const { rerender } = render(<ExpandProbe active={false} />)
    expect(screen.getByTestId('expand-probe')).toHaveAttribute('data-elevated', 'false')
    rerender(<ExpandProbe active />)
    expect(screen.getByTestId('expand-probe')).toHaveAttribute('data-elevated', 'true')
    expect(screen.getByTestId('expand-probe')).toHaveAttribute('data-reduced', 'false')
  })

  it('still elevates when motion is reduced', () => {
    mockMotion(true)
    const { rerender } = render(<ExpandProbe active={false} />)
    rerender(<ExpandProbe active />)
    expect(screen.getByTestId('expand-probe')).toHaveAttribute('data-elevated', 'true')
    expect(screen.getByTestId('expand-probe')).toHaveAttribute('data-reduced', 'true')
  })
})
