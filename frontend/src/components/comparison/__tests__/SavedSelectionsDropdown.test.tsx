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

  it('uses StyledTooltip for the default selection name instead of a native title', async () => {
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

    await userEvent.setup().click(label)
    expect(screen.getByTestId('saved-selections-dropdown')).toBeInTheDocument()
    expect(container.querySelector('.default-selection-name-tooltip')).toBeInTheDocument()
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

  it('opens the saved selections menu from the name and closes it on a second tap', async () => {
    const user = userEvent.setup()
    const { container } = renderDropdown()
    const name = screen.getByRole('button', { name: 'Daily, Claude Sonnet 5.5, GPT 5.2' })

    expect(container.querySelector('.default-selection-name-tooltip')).toBeNull()
    expect(screen.queryByTestId('saved-selections-dropdown')).not.toBeInTheDocument()

    await user.click(name)

    expect(screen.getByTestId('saved-selections-dropdown')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Saved Model Selections' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(name).toHaveAttribute('aria-expanded', 'true')
    expect(name).toHaveAttribute('aria-controls')

    await user.click(name)

    expect(screen.queryByTestId('saved-selections-dropdown')).not.toBeInTheDocument()
    expect(name).toHaveAttribute('aria-expanded', 'false')
  })

  it('keeps the bookmark toggle when no saved selection name is shown', async () => {
    const user = userEvent.setup()
    renderDropdown({ ...listedSelection, defaultSelectionOverridden: true })

    expect(screen.queryByRole('button', { name: /Daily/ })).not.toBeInTheDocument()

    await user.click(screen.getByTestId('saved-selections-trigger'))
    expect(screen.getByTestId('saved-selections-dropdown')).toBeInTheDocument()
    await user.click(screen.getByTestId('saved-selections-trigger'))
    expect(screen.queryByTestId('saved-selections-dropdown')).not.toBeInTheDocument()
  })

  it('still opens the model sheet from the name on a tablet', async () => {
    mockUseResponsive.mockReturnValue({
      isSmallLayout: false,
      isMobileLayout: false,
      isTabletLayout: true,
      isCapabilityIconRowLayout: true,
      isWideLayout: false,
      viewportWidth: 900,
      useModalForTooltips: true,
      isTouchDevice: true,
      prefersFinePointerHover: false,
    })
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
    expect(screen.queryByTestId('saved-selections-dropdown')).not.toBeInTheDocument()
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

const desktopResponsive = {
  isSmallLayout: false,
  isMobileLayout: false,
  isTabletLayout: false,
  isCapabilityIconRowLayout: false,
  isWideLayout: true,
  viewportWidth: 1280,
  useModalForTooltips: false,
  isTouchDevice: false,
  prefersFinePointerHover: true,
}

const touchResponsive = {
  ...desktopResponsive,
  isSmallLayout: true,
  isMobileLayout: true,
  isCapabilityIconRowLayout: true,
  isWideLayout: false,
  viewportWidth: 390,
  useModalForTooltips: true,
  isTouchDevice: true,
  prefersFinePointerHover: false,
}

const starterModels = ['model-a', 'model-b']

function selectionWithModels(
  selections: SelectionProps['savedModelSelections'],
  defaultId: string | null = selections[0]?.id ?? null
): SelectionProps {
  const fallback = selections[0]
  return {
    ...baseSelection,
    savedModelSelections: selections,
    onSaveModelSelection: vi.fn(() => ({ success: true })),
    getDefaultSelectionId: () => defaultId,
    getDefaultSelection: () =>
      (defaultId ? selections.find(selection => selection.id === defaultId) : fallback) ?? null,
  }
}

function renderOpenSelections(
  selectionProps: SelectionProps,
  selectedModels: string[],
  responsive = desktopResponsive
) {
  mockUseResponsive.mockReturnValue(responsive)
  const view = render(
    <SavedSelectionsDropdown
      selectionProps={selectionProps}
      selectedModels={selectedModels}
      modelsByProvider={catalog}
      isFollowUpMode={false}
      hideTooltip
    />
  )
  return view
}

describe('Save current selection when the model set is already saved', () => {
  const starterSelection = selectionWithModels([
    {
      id: 'starter',
      name: 'Starter Selection',
      modelIds: ['model-a', 'model-b'],
      createdAt: '2020-01-01T00:00:00.000Z',
      updatedAt: '2020-01-01T00:00:00.000Z',
    },
  ])
  const alreadySaved = 'Already saved as Starter Selection'

  beforeEach(() => {
    mockUseResponsive.mockReturnValue(desktopResponsive)
    vi.mocked(starterSelection.onSaveModelSelection).mockClear()
  })

  async function openPanel() {
    const user = userEvent.setup()
    await user.click(screen.getByTestId('saved-selections-trigger'))
    return user
  }

  it('disables the button on desktop and explains the match on hover and focus', async () => {
    renderOpenSelections(starterSelection, ['model-b', 'model-a'])
    const user = await openPanel()

    const button = screen.getByTestId('saved-selections-add-btn')
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).not.toHaveAttribute('disabled')
    expect(button).toHaveClass('saved-selections-add-btn--matched')
    expect(button).toHaveAccessibleDescription(alreadySaved)
    expect(screen.queryByPlaceholderText(/Enter a name/)).not.toBeInTheDocument()

    button.focus()
    expect(await screen.findByRole('tooltip')).toHaveTextContent(alreadySaved)

    await user.hover(button)
    expect(screen.getByRole('tooltip')).toHaveTextContent(alreadySaved)

    await user.click(button)
    expect(screen.queryByPlaceholderText(/Enter a name/)).not.toBeInTheDocument()
    expect(starterSelection.onSaveModelSelection).not.toHaveBeenCalled()
  })

  it('turns the button active again when the selected models change', async () => {
    const view = renderOpenSelections(starterSelection, starterModels)
    const user = await openPanel()
    expect(screen.getByTestId('saved-selections-add-btn')).toHaveAttribute('aria-disabled', 'true')

    view.rerender(
      <SavedSelectionsDropdown
        selectionProps={starterSelection}
        selectedModels={['model-a']}
        modelsByProvider={catalog}
        isFollowUpMode={false}
        hideTooltip
      />
    )

    const button = screen.getByTestId('saved-selections-add-btn')
    expect(button).toBeEnabled()
    expect(button).not.toHaveAttribute('aria-disabled')
    expect(button).not.toHaveClass('saved-selections-add-btn--matched')
    expect(button).not.toHaveAccessibleDescription(alreadySaved)

    await user.click(button)
    expect(screen.getByPlaceholderText(/Enter a name/)).toBeInTheDocument()
  })

  it('names the default selection when another saved set matches too', async () => {
    const props = selectionWithModels(
      [
        {
          id: 'copy',
          name: 'Copy',
          modelIds: ['model-b', 'model-a'],
          createdAt: '2020-01-01T00:00:00.000Z',
          updatedAt: '2020-01-01T00:00:00.000Z',
        },
        {
          id: 'starter',
          name: 'Starter Selection',
          modelIds: ['model-a', 'model-b'],
          createdAt: '2020-01-01T00:00:00.000Z',
          updatedAt: '2020-01-01T00:00:00.000Z',
        },
      ],
      'starter'
    )
    renderOpenSelections(props, starterModels)
    await openPanel()

    expect(screen.getByTestId('saved-selections-add-btn')).toHaveAccessibleDescription(alreadySaved)
  })

  it('shows the same note in the touch sheet instead of opening the save form', async () => {
    renderOpenSelections(starterSelection, starterModels, touchResponsive)
    const user = await openPanel()

    const button = screen.getByTestId('saved-selections-add-btn')
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).toHaveClass('saved-selections-add-btn--matched')
    expect(button).toHaveAccessibleDescription(alreadySaved)

    await user.click(button)

    const dialog = screen.getByRole('dialog', { name: 'Save Current Selection' })
    expect(dialog).toHaveTextContent(alreadySaved)
    expect(screen.getByRole('button', { name: 'Got it' })).toBeInTheDocument()
    expect(screen.queryByPlaceholderText(/Enter a name/)).not.toBeInTheDocument()
    expect(starterSelection.onSaveModelSelection).not.toHaveBeenCalled()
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

  it('styles an already-saved selection like the disabled save button', () => {
    expect(resultsCss).toMatch(
      /\.saved-selections-add-btn:disabled,\s*\.saved-selections-add-btn\.saved-selections-add-btn--matched\s*\{[^}]*background:\s*var\(--bg-tertiary\)/
    )
    expect(resultsCss).toMatch(
      /\.saved-selections-add-btn:hover:not\(:disabled\):not\(\.saved-selections-add-btn--matched\)/
    )
  })

  it('wraps each provider/model line in the sheet and the desktop tooltip', () => {
    expect(modalCss).toMatch(/\.disabled-button-info-line\s*\{[^}]*display:\s*block/)
    expect(modalCss).toMatch(/\.disabled-button-info-line\s*\{[^}]*overflow-wrap:\s*anywhere/)
    expect(componentsCss).toMatch(/\.tooltip-content-line\s*\{[^}]*display:\s*block/)
    expect(componentsCss).toMatch(/\.tooltip-content-line\s*\{[^}]*overflow-wrap:\s*anywhere/)
  })
})
