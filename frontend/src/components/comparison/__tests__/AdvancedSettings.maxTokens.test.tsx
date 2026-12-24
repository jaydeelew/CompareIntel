import { fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { maxOutputTokensSliderStep } from '../../../utils/textComposerAdvancedRestore'
import { AdvancedSettings } from '../AdvancedSettings'

function renderSettings(overrides: Partial<ComponentProps<typeof AdvancedSettings>> = {}) {
  const props: ComponentProps<typeof AdvancedSettings> = {
    temperature: 0.7,
    onTemperatureChange: vi.fn(),
    topP: 1,
    onTopPChange: vi.fn(),
    maxTokens: null,
    onMaxTokensChange: vi.fn(),
    maxTokensCap: 16384,
    isExpanded: true,
    ...overrides,
  }
  return render(
    <MemoryRouter>
      <AdvancedSettings {...props} />
    </MemoryRouter>
  )
}

describe('AdvancedSettings max output tokens', () => {
  it('keeps 16384 reachable from the 256 minimum with the slider step', () => {
    expect(maxOutputTokensSliderStep(256, 16384)).toBe(256)
    expect((16384 - 256) % maxOutputTokensSliderStep(256, 16384)).toBe(0)
  })

  it('shows the 16,384 cap on the slider and hint', () => {
    renderSettings()
    const slider = document.getElementById('max-tokens-slider') as HTMLInputElement
    expect(slider).toHaveAttribute('max', '16384')
    expect(slider).toHaveAttribute('step', '256')
    expect(screen.getByText('(Auto or 256–16,384)')).toBeInTheDocument()
  })

  it('clamps the slider when the cap drops below the current value', () => {
    renderSettings({ maxTokens: 16384, maxTokensCap: 4096 })
    const slider = document.getElementById('max-tokens-slider') as HTMLInputElement
    expect(slider).toHaveAttribute('max', '4096')
    expect(slider).toHaveAttribute('value', '4096')
    expect(screen.getByText('(Auto or 256–4,096)')).toBeInTheDocument()
  })

  it('clamps typed values to the current cap', () => {
    const onMaxTokensChange = vi.fn()
    renderSettings({ maxTokensCap: 4096, onMaxTokensChange })
    const input = screen.getByLabelText('Max output tokens value')
    fireEvent.change(input, { target: { value: '16384' } })
    expect(onMaxTokensChange).toHaveBeenCalledWith(4096)
  })
})
