/**
 * Globe button visual states and picker behavior.
 */
/// <reference types="@testing-library/jest-dom" />

import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { WebSearchModeControl } from '../WebSearchModeControl'

describe('WebSearchModeControl', () => {
  it('shows the Auto badge on the highlighted globe', () => {
    render(<WebSearchModeControl mode="auto" onChange={vi.fn()} ariaLabel="Web search Auto" />)
    const globe = screen.getByTestId('web-search-button')
    expect(globe).toHaveClass('active')
    expect(screen.getByTestId('web-search-auto-badge')).toHaveTextContent('A')
    expect(screen.getByTestId('web-search-globe-icon')).toBeInTheDocument()
  })

  it('highlights Always On without the Auto badge and mutes Off', () => {
    const { rerender } = render(
      <WebSearchModeControl mode="always_on" onChange={vi.fn()} ariaLabel="Web search Always On" />
    )
    expect(screen.getByTestId('web-search-button')).toHaveClass('active')
    expect(screen.queryByTestId('web-search-auto-badge')).not.toBeInTheDocument()

    rerender(<WebSearchModeControl mode="off" onChange={vi.fn()} ariaLabel="Web search Off" />)
    expect(screen.getByTestId('web-search-button')).not.toHaveClass('active')
    expect(screen.queryByTestId('web-search-auto-badge')).not.toBeInTheDocument()
  })

  it('opens the desktop picker and selects a mode', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<WebSearchModeControl mode="auto" onChange={onChange} ariaLabel="Web search Auto" />)

    await user.click(screen.getByTestId('web-search-button'))
    expect(screen.getByTestId('web-search-mode-picker')).toBeInTheDocument()
    expect(screen.getByText(/skips search for coding, writing, or math/i)).toBeInTheDocument()
    await user.click(screen.getByTestId('web-search-mode-off'))
    expect(onChange).toHaveBeenCalledWith('off')
    expect(screen.queryByTestId('web-search-mode-picker')).not.toBeInTheDocument()
  })

  it('does not open the picker when disabled', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <WebSearchModeControl
        mode="auto"
        onChange={onChange}
        disabled
        inactive
        ariaLabel="Web search is skipped for image generation."
      />
    )
    await user.click(screen.getByTestId('web-search-button'))
    expect(screen.queryByTestId('web-search-mode-picker')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('opens a sheet on mobile and closes it from the backdrop', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <WebSearchModeControl
        mode="auto"
        onChange={onChange}
        ariaLabel="Web search Auto"
        useSheet
        isTouchDevice
      />
    )
    await user.click(screen.getByTestId('web-search-button'))
    const dialog = screen.getByRole('dialog', { name: 'Web search' })
    expect(dialog).toBeInTheDocument()
    fireEvent.click(dialog.parentElement as HTMLElement)
    expect(screen.queryByRole('dialog', { name: 'Web search' })).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })
})
