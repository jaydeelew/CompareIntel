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
    const tooltip = tooltipWrapper?.querySelector('.tooltip-content')
    expect(tooltip?.querySelector('.tooltip-content-title')).toHaveTextContent(
      'AI-Provider/Model Name'
    )
    const lines = tooltip?.querySelectorAll('.tooltip-content-line')
    expect(lines).toHaveLength(2)
    expect(lines?.[0]).toHaveTextContent('OpenAI/Model Alpha')
    expect(lines?.[1]).toHaveTextContent('OpenAI/Model Beta')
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
  Anthropic: [{ id: 'model-a', name: 'Claude Sonnet 5.5', provider: 'Anthropic' } as never],
  OpenAI: [{ id: 'model-b', name: 'GPT 5.2', provider: 'OpenAI' } as never],
}

const MODELS_HEADING = 'AI-Provider/Model Name'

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

  it('titles the mobile sheet with the provider/model heading and lists each model on its own line', async () => {
    const user = userEvent.setup()
    renderDropdown()

    await user.click(screen.getByTestId('saved-selections-trigger'))
    await user.click(screen.getByRole('button', { name: 'Show models in Daily' }))

    const dialog = screen.getByRole('dialog', { name: MODELS_HEADING })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('heading', { name: MODELS_HEADING })).toHaveClass(
      'disabled-button-info-title'
    )
    expect(screen.queryByRole('heading', { name: 'Info' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Daily' })).not.toBeInTheDocument()
    const lines = dialog.querySelectorAll('.disabled-button-info-line')
    expect(lines).toHaveLength(2)
    expect(lines[0]).toHaveTextContent('Anthropic/Claude Sonnet 5.5')
    expect(lines[1]).toHaveTextContent('OpenAI/GPT 5.2')
    expect(screen.getByRole('button', { name: `Close ${MODELS_HEADING}` })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Got it' })).toBeInTheDocument()
    expect(listedSelection.onLoadModelSelection).not.toHaveBeenCalled()
  })

  it('uses the same heading and model lines for the default-selection sheet', async () => {
    const user = userEvent.setup()
    renderDropdown()

    await user.click(screen.getByRole('button', { name: 'Daily, Claude Sonnet 5.5, GPT 5.2' }))

    expect(screen.getByRole('heading', { name: MODELS_HEADING })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Info' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Daily' })).not.toBeInTheDocument()
    const lines = screen.getByRole('dialog').querySelectorAll('.disabled-button-info-line')
    expect(lines[0]).toHaveTextContent('Anthropic/Claude Sonnet 5.5')
    expect(lines[1]).toHaveTextContent('OpenAI/GPT 5.2')
    expect(screen.getByRole('button', { name: `Close ${MODELS_HEADING}` })).toBeInTheDocument()
  })

  it('lists provider and model name only, never the model description', async () => {
    const user = userEvent.setup()
    const description = 'Large hybrid reasoning model for long-context writing and coding'
    const longSelection: SelectionProps = {
      ...listedSelection,
      savedModelSelections: [
        {
          id: 'sel-long',
          name: 'Weekly',
          modelIds: ['model-long', 'model-b'],
          createdAt: '2020-01-01T00:00:00.000Z',
          updatedAt: '2020-01-01T00:00:00.000Z',
        },
      ],
    }
    render(
      <SavedSelectionsDropdown
        selectionProps={longSelection}
        selectedModels={['model-long']}
        modelsByProvider={{
          Nvidia: [
            {
              id: 'model-long',
              name: 'Nemotron 3 Ultra 550B A55B:Free',
              provider: 'Nvidia',
              description,
            } as never,
          ],
          OpenAI: [{ id: 'model-b', name: 'GPT 5.2', provider: 'OpenAI' } as never],
        }}
        isFollowUpMode={false}
        hideTooltip
      />
    )

    await user.click(screen.getByTestId('saved-selections-trigger'))
    await user.click(screen.getByRole('button', { name: 'Show models in Weekly' }))

    const dialog = screen.getByRole('dialog', { name: MODELS_HEADING })
    const lines = dialog.querySelectorAll('.disabled-button-info-line')
    expect(lines[0]).toHaveTextContent('Nvidia/Nemotron 3 Ultra 550B A55B:Free')
    expect(lines[1]).toHaveTextContent('OpenAI/GPT 5.2')
    expect(dialog).not.toHaveTextContent(description)
    expect(screen.getByRole('button', { name: `Close ${MODELS_HEADING}` })).toBeInTheDocument()
  })

  it('uses the provider/model heading on the desktop tooltip', async () => {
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
    expect(tooltip?.querySelector('.tooltip-content-title')).toHaveTextContent(MODELS_HEADING)
    const lines = tooltip?.querySelectorAll('.tooltip-content-line')
    expect(lines).toHaveLength(2)
    expect(lines?.[0]).toHaveTextContent('Anthropic/Claude Sonnet 5.5')
    expect(lines?.[1]).toHaveTextContent('OpenAI/GPT 5.2')
    expect(tooltip?.querySelector('h3')).toBeNull()
    expect(tooltip).not.toHaveTextContent('Info')
    expect(tooltip).not.toHaveTextContent('Daily')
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

  it('wraps each provider/model line in the sheet and the desktop tooltip', () => {
    expect(modalCss).toMatch(/\.disabled-button-info-line\s*\{[^}]*display:\s*block/)
    expect(modalCss).toMatch(/\.disabled-button-info-line\s*\{[^}]*overflow-wrap:\s*anywhere/)
    expect(componentsCss).toMatch(/\.tooltip-content-line\s*\{[^}]*display:\s*block/)
    expect(componentsCss).toMatch(/\.tooltip-content-line\s*\{[^}]*overflow-wrap:\s*anywhere/)
  })
})
