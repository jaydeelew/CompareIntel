import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ProviderIcon } from './ProviderIcon'

describe('ProviderIcon', () => {
  it('renders the dedicated Qwen mark for image and text models', () => {
    const { container } = render(<ProviderIcon provider="Qwen" />)
    expect(container.querySelector('svg')).not.toBeNull()
    expect(container.textContent).not.toContain('Qw')
  })

  it('renders the Amazon smile instead of the abbreviation fallback', () => {
    const { container } = render(<ProviderIcon provider="Amazon" />)
    expect(container.querySelector('svg')).not.toBeNull()
    expect(container.textContent).not.toContain('Am')
  })

  it('renders the official Recraft mark instead of the abbreviation fallback', () => {
    const { container } = render(<ProviderIcon provider="Recraft" />)
    const svg = container.querySelector('svg')
    expect(svg).not.toBeNull()
    expect(svg?.getAttribute('viewBox')).toBe('0 0 40 40')
    expect(container.querySelector('path')?.getAttribute('fill')).toBe('currentColor')
    expect(container.textContent).not.toContain('Rc')
  })
})
