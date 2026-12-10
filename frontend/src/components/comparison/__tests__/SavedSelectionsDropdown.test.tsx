/// <reference types="@testing-library/jest-dom" />

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { SelectionProps } from '../ComparisonFormTypes'
import { SavedSelectionsDropdown } from '../SavedSelectionsDropdown'

const mockUseResponsive = vi.fn()

vi.mock('../../../hooks', async importOriginal => {
  const actual = await importOriginal<typeof import('../../../hooks')>()
  return {
    ...actual,
    useResponsive: () => mockUseResponsive(),
  }
})

const baseSelection: SelectionProps = {
  savedModelSelections: [],
  onSaveModelSelection: () => ({ success: true }),
  onLoadModelSelection: vi.fn(),
  onDeleteModelSelection: vi.fn(),
  onSetDefaultSelection: vi.fn(),
  getDefaultSelectionId: () => 'sel-1',
  getDefaultSelection: () => ({
    id: 'sel-1',
    name: 'Starter Selection',
    modelIds: ['model-a', 'model-b'],
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
  }),
  defaultSelectionOverridden: false,
  canSaveMoreSelections: true,
  maxSavedSelections: 5,
}

describe('SavedSelectionsDropdown default selection label tooltip', () => {
  beforeEach(() => {
    mockUseResponsive.mockReturnValue({
      isSmallLayout: false,
      isMobileLayout: false,
      isTabletLayout: false,
      isCapabilityIconRowLayout: false,
      isWideLayout: true,
      viewportWidth: 1200,
      useModalForTooltips: false,
      isTouchDevice: false,
      prefersFinePointerHover: true,
    })
  })

  it('uses StyledTooltip for the default selection name instead of a native title', () => {
    const { container } = render(
      <SavedSelectionsDropdown
        selectionProps={baseSelection}
        selectedModels={['model-a']}
        modelsByProvider={{
          OpenAI: [
            { id: 'model-a', name: 'Model Alpha' } as never,
            { id: 'model-b', name: 'Model Beta' } as never,
          ],
        }}
        isFollowUpMode={false}
      />
    )

    const label = screen.getByText('Starter Selection')
    expect(label).toHaveClass('default-selection-name')
    expect(label).not.toHaveAttribute('title')
    expect(label).toHaveAttribute('aria-label', 'Starter Selection, Model Alpha, Model Beta')

    const tooltipWrapper = container.querySelector('.default-selection-name-tooltip')
    expect(tooltipWrapper).toBeInTheDocument()
    expect(tooltipWrapper?.querySelector('.tooltip-content')).toHaveTextContent(
      'Model Alpha, Model Beta'
    )
  })

  it('omits StyledTooltip wrapper when composer tooltips are hidden', () => {
    const { container } = render(
      <SavedSelectionsDropdown
        selectionProps={baseSelection}
        selectedModels={['model-a']}
        modelsByProvider={{}}
        isFollowUpMode={false}
        hideTooltip
      />
    )

    expect(screen.getByText('Starter Selection')).toHaveAttribute('aria-label')
    expect(container.querySelector('.default-selection-name-tooltip')).toBeNull()
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })
})

const listedSelection: SelectionProps = {
  ...baseSelection,
  savedModelSelections: [
    {
      id: 'sel-daily',
      name: 'Daily',
      modelIds: ['model-a', 'model-b'],
      createdAt: '2020-01-01T00:00:00.000Z',
      updatedAt: '2020-01-01T00:00:00.000Z',
    },
  ],
  onLoadModelSelection: vi.fn(),
  getDefaultSelectionId: () => 'sel-daily',
  getDefaultSelection: () => ({
    id: 'sel-daily',
    name: 'Daily',
    modelIds: ['model-a', 'model-b'],
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
  }),
}

const catalog = {
  OpenAI: [
    { id: 'model-a', name: 'Claude Sonnet 5.5' } as never,
    { id: 'model-b', name: 'GPT 5.2' } as never,
  ],
}

function renderDropdown(selectionProps: SelectionProps = listedSelection) {
  return render(
    <SavedSelectionsDropdown
      selectionProps={selectionProps}
      selectedModels={['model-a']}
      modelsByProvider={catalog}
      isFollowUpMode={false}
      hideTooltip
    />
  )
}

describe('Saved selection model info', () => {
  beforeEach(() => {
    mockUseResponsive.mockReturnValue({
      isSmallLayout: true,
      isMobileLayout: true,
      isTabletLayout: false,
      isCapabilityIconRowLayout: true,
      isWideLayout: false,
      viewportWidth: 390,
      useModalForTooltips: true,
      isTouchDevice: true,
      prefersFinePointerHover: false,
    })
    vi.mocked(listedSelection.onLoadModelSelection).mockClear()
  })

  it('titles the mobile sheet with the saved selection name', async () => {
    const user = userEvent.setup()
    renderDropdown()

    await user.click(screen.getByTestId('saved-selections-trigger'))
    await user.click(screen.getByRole('button', { name: 'Show models in Daily' }))

    const dialog = screen.getByRole('dialog', { name: 'Daily' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('heading', { name: 'Daily' })).toHaveClass('disabled-button-info-title')
    expect(screen.queryByRole('heading', { name: 'Info' })).not.toBeInTheDocument()
    expect(dialog).toHaveTextContent('Claude Sonnet 5.5, GPT 5.2')
    expect(screen.getByRole('button', { name: 'Close Daily' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Got it' })).toBeInTheDocument()
    expect(listedSelection.onLoadModelSelection).not.toHaveBeenCalled()
  })

  it('titles the default-selection sheet with that selection name', async () => {
    const user = userEvent.setup()
    renderDropdown()

    await user.click(screen.getByRole('button', { name: 'Daily, Claude Sonnet 5.5, GPT 5.2' }))

    expect(screen.getByRole('heading', { name: 'Daily' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Info' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog')).toHaveTextContent('Claude Sonnet 5.5, GPT 5.2')
    expect(screen.getByRole('button', { name: 'Close Daily' })).toBeInTheDocument()
  })

  it('wraps a long selection name in the sheet header beside the close button', async () => {
    const user = userEvent.setup()
    const longName = `${'Supercalifragilistic'.repeat(4)} selection`
    const longSelection: SelectionProps = {
      ...listedSelection,
      savedModelSelections: [
        {
          id: 'sel-long',
          name: longName,
          modelIds: ['model-a', 'model-b'],
          createdAt: '2020-01-01T00:00:00.000Z',
          updatedAt: '2020-01-01T00:00:00.000Z',
        },
      ],
      getDefaultSelectionId: () => 'sel-long',
      getDefaultSelection: () => ({
        id: 'sel-long',
        name: longName,
        modelIds: ['model-a', 'model-b'],
        createdAt: '2020-01-01T00:00:00.000Z',
        updatedAt: '2020-01-01T00:00:00.000Z',
      }),
    }
    renderDropdown(longSelection)

    await user.click(screen.getByTestId('saved-selections-trigger'))
    await user.click(screen.getByRole('button', { name: `Show models in ${longName}` }))

    const heading = screen.getByRole('heading', { name: longName })
    const close = screen.getByRole('button', { name: `Close ${longName}` })
    expect(heading).toHaveClass('disabled-button-info-title')
    expect(heading.parentElement).toContainElement(close)
    expect(screen.queryByRole('heading', { name: 'Info' })).not.toBeInTheDocument()
  })

  it('uses the selection name as the desktop tooltip heading', async () => {
    mockUseResponsive.mockReturnValue({
      isSmallLayout: false,
      isMobileLayout: false,
      isTabletLayout: false,
      isCapabilityIconRowLayout: false,
      isWideLayout: true,
      viewportWidth: 1440,
      useModalForTooltips: false,
      isTouchDevice: false,
      prefersFinePointerHover: true,
    })
    const user = userEvent.setup()
    renderDropdown()

    await user.click(screen.getByTestId('saved-selections-trigger'))
    await user.hover(screen.getByRole('button', { name: 'Show models in Daily' }))

    const tooltip = await waitFor(() => {
      const portaled = screen
        .getAllByRole('tooltip')
        .find(element => element.classList.contains('tooltip-content--portaled'))
      expect(portaled).toBeTruthy()
      return portaled
    })
    expect(tooltip?.querySelector('.tooltip-content-title')).toHaveTextContent('Daily')
    expect(tooltip).toHaveTextContent('Claude Sonnet 5.5, GPT 5.2')
    expect(tooltip?.querySelector('h3')).toBeNull()
    expect(tooltip).not.toHaveTextContent('Info')
  })
})

describe('saved selection info header CSS', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const modalCss = readFileSync(join(here, '../DisabledButtonInfoModal.css'), 'utf8')
  const resultsCss = readFileSync(join(here, '../../../styles/results.css'), 'utf8')
  const componentsCss = readFileSync(join(here, '../../../styles/components.css'), 'utf8')

  it('lets a long sheet title wrap without shrinking the close button', () => {
    expect(modalCss).toMatch(
      /\.disabled-button-info-header h3\.disabled-button-info-title\s*\{[^}]*min-width:\s*0/
    )
    expect(modalCss).toMatch(
      /\.disabled-button-info-header h3\.disabled-button-info-title\s*\{[^}]*overflow-wrap:\s*anywhere/
    )
    expect(modalCss).toMatch(/\.disabled-button-info-close\s*\{[^}]*flex-shrink:\s*0/)
  })

  it('keeps the per-selection info button from shrinking in the row', () => {
    expect(resultsCss).toMatch(
      /\.saved-selection-item > \.saved-selection-models-tooltip\s*\{[^}]*flex-shrink:\s*0/
    )
    expect(resultsCss).toMatch(/\.saved-selection-models-info\s*\{[^}]*flex-shrink:\s*0/)
  })

  it('wraps a long name inside the desktop tooltip heading', () => {
    expect(componentsCss).toMatch(/\.tooltip-content-title\s*\{[^}]*overflow-wrap:\s*anywhere/)
  })
})
