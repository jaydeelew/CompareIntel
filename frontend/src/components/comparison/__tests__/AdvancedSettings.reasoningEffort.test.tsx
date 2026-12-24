import { fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { AdvancedSettings } from '../AdvancedSettings'

const gpt5 = {
  id: 'openai/gpt-5',
  name: 'GPT-5',
  supports_reasoning_effort: true,
  supports_reasoning_toggle: false,
  reasoning_mandatory: true,
}
const commandA = {
  id: 'cohere/command-a',
  name: 'Command A',
  supports_reasoning_effort: false,
  supports_reasoning_toggle: false,
  reasoning_mandatory: false,
}

function renderSettings(overrides: Partial<ComponentProps<typeof AdvancedSettings>> = {}) {
  const props: ComponentProps<typeof AdvancedSettings> = {
    temperature: 0.7,
    onTemperatureChange: vi.fn(),
    topP: 1,
    onTopPChange: vi.fn(),
    maxTokens: null,
    onMaxTokensChange: vi.fn(),
    reasoningEffort: null,
    onReasoningEffortChange: vi.fn(),
    reasoningModels: [gpt5],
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

describe('AdvancedSettings reasoning effort', () => {
  it('renders the five reasoning effort chips in text mode', () => {
    renderSettings()
    expect(screen.getByRole('radiogroup', { name: 'Reasoning effort' })).toBeInTheDocument()
    for (const label of ['Default', 'Off', 'Low', 'Medium', 'High']) {
      expect(screen.getByRole('radio', { name: label })).toBeInTheDocument()
    }
    expect(screen.getByRole('radio', { name: 'Default' })).toHaveAttribute('aria-checked', 'true')
  })

  it('hides the reasoning effort control in image mode', () => {
    renderSettings({ showImageConfig: true })
    expect(screen.queryByRole('radiogroup', { name: 'Reasoning effort' })).not.toBeInTheDocument()
    expect(screen.queryByText('Reasoning effort')).not.toBeInTheDocument()
  })

  it('maps chip clicks onto backend effort values', () => {
    const onReasoningEffortChange = vi.fn()
    renderSettings({ onReasoningEffortChange })
    fireEvent.click(screen.getByRole('radio', { name: 'Off' }))
    expect(onReasoningEffortChange).toHaveBeenCalledWith('off')
    fireEvent.click(screen.getByRole('radio', { name: 'High' }))
    expect(onReasoningEffortChange).toHaveBeenCalledWith('high')
    fireEvent.click(screen.getByRole('radio', { name: 'Default' }))
    expect(onReasoningEffortChange).toHaveBeenCalledWith(null)
  })

  it('treats Default as the unmodified baseline and resets back to it', () => {
    const onReasoningEffortChange = vi.fn()
    const { rerender } = renderSettings({ reasoningEffort: 'high', onReasoningEffortChange })
    expect(screen.getByRole('button', { name: 'Reset to defaults' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }))
    expect(onReasoningEffortChange).toHaveBeenCalledWith(null)

    rerender(
      <MemoryRouter>
        <AdvancedSettings
          temperature={0.7}
          onTemperatureChange={vi.fn()}
          topP={1}
          onTopPChange={vi.fn()}
          maxTokens={null}
          onMaxTokensChange={vi.fn()}
          reasoningEffort={null}
          onReasoningEffortChange={onReasoningEffortChange}
          reasoningModels={[gpt5]}
          maxTokensCap={16384}
          isExpanded
        />
      </MemoryRouter>
    )
    expect(screen.getByRole('button', { name: 'Reset to defaults' })).toBeDisabled()
  })

  it('shows a quiet note naming models that ignore the setting', () => {
    renderSettings({
      reasoningEffort: 'high',
      reasoningModels: [gpt5, commandA],
    })
    expect(screen.getByText('Command A ignores the reasoning effort setting.')).toBeInTheDocument()
  })

  it('shows a quiet note when Off is chosen for a mandatory-reasoning model', () => {
    renderSettings({
      reasoningEffort: 'off',
      reasoningModels: [gpt5],
    })
    expect(
      screen.getByText('GPT-5 still uses reasoning (cannot be turned off).')
    ).toBeInTheDocument()
  })

  it('disables the control when no selected model supports reasoning effort', () => {
    renderSettings({ reasoningModels: [commandA] })
    expect(
      screen.getByText('None of the selected models support reasoning effort.')
    ).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'High' })).toBeDisabled()
  })

  it('mentions token budget and credits in the help text', () => {
    renderSettings({ reasoningEffort: 'high' })
    expect(
      screen.getByText(
        'Higher reasoning effort can use more of the response token budget and more credits.'
      )
    ).toBeInTheDocument()
  })
})
