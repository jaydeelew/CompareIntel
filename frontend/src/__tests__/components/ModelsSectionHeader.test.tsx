/**
 * Tests for ModelsSectionHeader component
 *
 * Verifies the hide premium models toggle works correctly on both desktop and mobile.
 */

import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  CLEAR_ALL_HINT_KEY,
  CLEAR_ALL_HINT_MESSAGE,
  CLEAR_ALL_HINT_TITLE,
  CLEAR_ALL_HINT_TOOLTIP_ID,
  COLLAPSE_ALL_HINT_KEY,
  COLLAPSE_ALL_HINT_MESSAGE,
  COLLAPSE_ALL_HINT_TITLE,
  COLLAPSE_ALL_HINT_TOOLTIP_ID,
  HIDE_PREMIUM_HINT_KEY,
  HIDE_PREMIUM_HINT_TITLE,
  HIDE_PREMIUM_LEGACY_DISMISSED_KEY,
  HIDE_PREMIUM_WHEN_HIDDEN_MESSAGE,
  HIDE_PREMIUM_WHEN_SHOWN_MESSAGE,
} from '../../components/comparison/modelActionHints'
import { ModelsSectionHeader } from '../../components/comparison/ModelsSectionHeader'
import { getTooltipModalSuppressed } from '../../components/comparison/tooltipModalStorage'
import { DESKTOP_ACTION_HINT_HOVER_DELAY_MS } from '../../hooks/useDelayedHover'
import type { ModelConversation, User } from '../../types'
import { act, fireEvent, renderWithProviders, screen, waitFor } from '../utils/test-utils'

// Create a mocked version that we can control
const mockUseResponsive = vi.fn()

// Mock useResponsive hook
vi.mock('../../hooks/useResponsive', () => ({
  useResponsive: () => mockUseResponsive(),
}))

describe('ModelsSectionHeader', () => {
  const mockUser: User = {
    id: 1,
    email: 'test@example.com',
    subscription_tier: 'free',
    stripe_customer_id: null,
    stripe_subscription_id: null,
    trial_ends_at: null,
    is_active: true,
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
  }

  const defaultProps = {
    selectedModels: [],
    maxModelsLimit: 4,
    isModelsHidden: false,
    isFollowUpMode: false,
    isAuthenticated: true,
    user: mockUser,
    isWideLayout: true,
    isMobileLayout: false,
    hidePremiumModels: false,
    openDropdowns: new Set<string>(),
    response: null,
    conversations: [] as ModelConversation[],
    onToggleModelsHidden: vi.fn(),
    onToggleHidePremiumModels: vi.fn(),
    onCollapseAllDropdowns: vi.fn(),
    onShowDisabledButtonInfo: vi.fn(),
    onClearAllModels: vi.fn(),
    onSetDefaultSelectionOverridden: vi.fn(),
    onClearConversations: vi.fn(),
    onClearResponse: vi.fn(),
    onExpandModelsSection: vi.fn(),
  }

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    // Default to desktop mode
    mockUseResponsive.mockReturnValue({
      useModalForTooltips: false,
      isMobileLayout: false,
      isWideLayout: true,
    })
  })

  describe('Show Only Available Models Toggle', () => {
    it('renders show only available button for free tier users', () => {
      renderWithProviders(<ModelsSectionHeader {...defaultProps} />)

      const button = screen.getByLabelText('Show only available models')
      expect(button).toBeInTheDocument()
    })

    it('renders show only available button for unregistered users', () => {
      renderWithProviders(
        <ModelsSectionHeader {...defaultProps} isAuthenticated={false} user={null} />
      )

      const button = screen.getByLabelText('Show only available models')
      expect(button).toBeInTheDocument()
    })

    it('does not render show only available button for paid tier users', () => {
      const paidUser = { ...mockUser, subscription_tier: 'pro' }
      renderWithProviders(<ModelsSectionHeader {...defaultProps} user={paidUser} />)

      expect(screen.queryByLabelText('Show only available models')).not.toBeInTheDocument()
      expect(screen.queryByLabelText('Show all models')).not.toBeInTheDocument()
    })

    it('toggles hide premium models on desktop', async () => {
      const onToggle = vi.fn()
      renderWithProviders(
        <ModelsSectionHeader {...defaultProps} onToggleHidePremiumModels={onToggle} />
      )

      const button = screen.getByLabelText('Show only available models')
      await userEvent.click(button)

      expect(onToggle).toHaveBeenCalledTimes(1)
    })

    it('shows correct label when filter is active', () => {
      renderWithProviders(<ModelsSectionHeader {...defaultProps} hidePremiumModels={true} />)

      const button = screen.getByLabelText('Show all models')
      expect(button).toBeInTheDocument()
    })
  })

  describe('Mobile Show Only Available Models Toggle', () => {
    beforeEach(() => {
      mockUseResponsive.mockReturnValue({
        useModalForTooltips: true,
        isMobileLayout: true,
        isWideLayout: false,
      })
    })

    it('renders show only available button on mobile', () => {
      renderWithProviders(<ModelsSectionHeader {...defaultProps} isMobileLayout={true} />)

      const button = screen.getByLabelText('Show only available models')
      expect(button).toBeInTheDocument()
    })

    it('opens the Proceed sheet on tap and does not toggle yet', async () => {
      const user = userEvent.setup()
      const onToggle = vi.fn()

      renderWithProviders(
        <ModelsSectionHeader
          {...defaultProps}
          isMobileLayout={true}
          onToggleHidePremiumModels={onToggle}
        />
      )

      await user.click(screen.getByRole('button', { name: 'Show only available models' }))

      expect(onToggle).not.toHaveBeenCalled()
      const dialog = screen.getByRole('dialog', { name: HIDE_PREMIUM_HINT_TITLE })
      expect(dialog).toHaveAttribute('aria-describedby', 'action-tooltip-modal-message')
      expect(screen.getByText(HIDE_PREMIUM_WHEN_SHOWN_MESSAGE)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Proceed' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Got it' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Show only available models' })).toHaveAttribute(
        'aria-describedby',
        'action-tooltip-modal-message'
      )
    })

    it('describes showing premium models when they are already hidden', async () => {
      const user = userEvent.setup()
      const onToggle = vi.fn()

      renderWithProviders(
        <ModelsSectionHeader
          {...defaultProps}
          isMobileLayout={true}
          hidePremiumModels
          onToggleHidePremiumModels={onToggle}
        />
      )

      await user.click(screen.getByRole('button', { name: 'Show all models' }))

      expect(onToggle).not.toHaveBeenCalled()
      expect(screen.getByRole('dialog', { name: HIDE_PREMIUM_HINT_TITLE })).toBeInTheDocument()
      expect(screen.getByText(HIDE_PREMIUM_WHEN_HIDDEN_MESSAGE)).toBeInTheDocument()
      expect(screen.queryByText(HIDE_PREMIUM_WHEN_SHOWN_MESSAGE)).not.toBeInTheDocument()
    })

    it('toggles only when Proceed is pressed', async () => {
      const user = userEvent.setup()
      const onToggle = vi.fn()

      renderWithProviders(
        <ModelsSectionHeader
          {...defaultProps}
          isMobileLayout={true}
          onToggleHidePremiumModels={onToggle}
        />
      )

      await user.click(screen.getByRole('button', { name: 'Show only available models' }))
      expect(onToggle).not.toHaveBeenCalled()

      await user.click(screen.getByRole('button', { name: 'Proceed' }))

      expect(onToggle).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('cancels from X, the overlay, Escape, and Back without toggling', async () => {
      const user = userEvent.setup()
      const onToggle = vi.fn()

      renderWithProviders(
        <ModelsSectionHeader
          {...defaultProps}
          isMobileLayout={true}
          onToggleHidePremiumModels={onToggle}
        />
      )

      const button = screen.getByRole('button', { name: 'Show only available models' })

      await user.click(button)
      await user.click(screen.getByRole('button', { name: 'Close' }))
      expect(onToggle).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await user.click(button)
      fireEvent.click(screen.getByRole('dialog', { name: HIDE_PREMIUM_HINT_TITLE }))
      expect(onToggle).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await user.click(button)
      await user.keyboard('{Escape}')
      expect(onToggle).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await user.click(button)
      expect(screen.getByRole('dialog', { name: HIDE_PREMIUM_HINT_TITLE })).toBeInTheDocument()
      fireEvent(window, new PopStateEvent('popstate'))
      expect(onToggle).not.toHaveBeenCalled()
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })
      expect(getTooltipModalSuppressed(HIDE_PREMIUM_HINT_KEY)).toBe(false)
    })

    it('saves Do not show again when Proceed toggles, then later taps act immediately', async () => {
      const user = userEvent.setup()
      const onToggle = vi.fn()

      renderWithProviders(
        <ModelsSectionHeader
          {...defaultProps}
          isMobileLayout={true}
          onToggleHidePremiumModels={onToggle}
        />
      )

      await user.click(screen.getByRole('button', { name: 'Show only available models' }))
      await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
      await user.click(screen.getByTestId('action-tooltip-modal-confirm'))

      expect(getTooltipModalSuppressed(HIDE_PREMIUM_HINT_KEY)).toBe(true)
      expect(onToggle).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Show only available models' }))
      expect(onToggle).toHaveBeenCalledTimes(2)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('saves Do not show again when X cancels and does not toggle', async () => {
      const user = userEvent.setup()
      const onToggle = vi.fn()

      renderWithProviders(
        <ModelsSectionHeader
          {...defaultProps}
          isMobileLayout={true}
          onToggleHidePremiumModels={onToggle}
        />
      )

      await user.click(screen.getByRole('button', { name: 'Show only available models' }))
      await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
      await user.click(screen.getByRole('button', { name: 'Close' }))

      expect(onToggle).not.toHaveBeenCalled()
      expect(getTooltipModalSuppressed(HIDE_PREMIUM_HINT_KEY)).toBe(true)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Show only available models' }))
      expect(onToggle).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('still skips the sheet when the previous Got-it dismissal is stored', async () => {
      const user = userEvent.setup()
      localStorage.setItem(HIDE_PREMIUM_LEGACY_DISMISSED_KEY, 'true')
      const onToggle = vi.fn()

      renderWithProviders(
        <ModelsSectionHeader
          {...defaultProps}
          isMobileLayout={true}
          onToggleHidePremiumModels={onToggle}
        />
      )

      await user.click(screen.getByRole('button', { name: 'Show only available models' }))

      expect(onToggle).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(getTooltipModalSuppressed(HIDE_PREMIUM_HINT_KEY)).toBe(false)
    })

    it('button is not wrapped in clickable tooltip on mobile', () => {
      renderWithProviders(<ModelsSectionHeader {...defaultProps} isMobileLayout={true} />)

      const button = screen.getByLabelText('Show only available models')

      const parentSpan = button.parentElement
      expect(parentSpan?.classList.contains('tooltip')).toBe(false)
    })
  })

  describe('Other Controls', () => {
    it('renders collapse all button', () => {
      renderWithProviders(<ModelsSectionHeader {...defaultProps} />)

      const button = screen.getByLabelText('Collapse all model providers')
      expect(button).toBeInTheDocument()
    })

    it('renders clear all button', () => {
      renderWithProviders(<ModelsSectionHeader {...defaultProps} />)

      const button = screen.getByLabelText('Clear all selections')
      expect(button).toBeInTheDocument()
    })

    it('renders model count indicator', () => {
      renderWithProviders(
        <ModelsSectionHeader {...defaultProps} selectedModels={['model1', 'model2']} />
      )

      expect(screen.getByText(/2 of 4 selected/)).toBeInTheDocument()
    })
  })

  describe('Active collapse and clear hints', () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    const desktop = {
      useModalForTooltips: false,
      isMobileLayout: false,
      isWideLayout: true,
      isSmallLayout: false,
      isTabletLayout: false,
      isCapabilityIconRowLayout: false,
      viewportWidth: 1280,
      isTouchDevice: false,
      prefersFinePointerHover: true,
    }

    const mobile = {
      ...desktop,
      useModalForTooltips: true,
      isMobileLayout: true,
      isWideLayout: false,
      viewportWidth: 390,
      isTouchDevice: true,
      prefersFinePointerHover: false,
    }

    it('describes an enabled collapse button and keeps the click on the button', async () => {
      const user = userEvent.setup()
      const onCollapseAllDropdowns = vi.fn()
      const onToggleModelsHidden = vi.fn()
      mockUseResponsive.mockReturnValue(desktop)

      renderWithProviders(
        <ModelsSectionHeader
          {...defaultProps}
          openDropdowns={new Set(['OpenAI'])}
          onCollapseAllDropdowns={onCollapseAllDropdowns}
          onToggleModelsHidden={onToggleModelsHidden}
        />
      )

      const button = screen.getByRole('button', { name: 'Collapse all model providers' })
      expect(button).toBeEnabled()
      expect(button).toHaveAttribute('aria-describedby', COLLAPSE_ALL_HINT_TOOLTIP_ID)
      expect(screen.getByRole('tooltip', { name: COLLAPSE_ALL_HINT_MESSAGE })).toHaveAttribute(
        'id',
        COLLAPSE_ALL_HINT_TOOLTIP_ID
      )
      expect(screen.queryByText(CLEAR_ALL_HINT_MESSAGE)).not.toBeInTheDocument()

      await user.click(button)
      expect(onCollapseAllDropdowns).toHaveBeenCalledTimes(1)
      expect(onToggleModelsHidden).not.toHaveBeenCalled()
      expect(screen.getByText(COLLAPSE_ALL_HINT_MESSAGE)).toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('shows the collapse hint only after a sustained hover and never offers dismissal', () => {
      vi.useFakeTimers()
      mockUseResponsive.mockReturnValue(desktop)

      renderWithProviders(
        <ModelsSectionHeader {...defaultProps} openDropdowns={new Set(['OpenAI'])} />
      )

      const button = screen.getByRole('button', { name: 'Collapse all model providers' })
      const hint = button.closest('.models-action-hint')
      expect(hint).not.toBeNull()
      expect(screen.queryByRole('checkbox', { name: 'Do not show again' })).not.toBeInTheDocument()
      expect(
        screen.queryByTestId(`${COLLAPSE_ALL_HINT_KEY}-dont-show-again`)
      ).not.toBeInTheDocument()
      expect(button).toHaveAttribute('aria-describedby', COLLAPSE_ALL_HINT_TOOLTIP_ID)

      fireEvent.pointerEnter(hint!)
      act(() => {
        vi.advanceTimersByTime(DESKTOP_ACTION_HINT_HOVER_DELAY_MS - 1)
      })
      expect(hint).not.toHaveClass('models-action-hint--open')

      act(() => {
        vi.advanceTimersByTime(1)
      })
      expect(hint).toHaveClass('models-action-hint--open')
      expect(screen.getByRole('tooltip', { name: COLLAPSE_ALL_HINT_MESSAGE })).toBeInTheDocument()
      expect(getTooltipModalSuppressed(COLLAPSE_ALL_HINT_KEY)).toBe(false)

      fireEvent.pointerLeave(hint!)
      expect(hint).not.toHaveClass('models-action-hint--open')

      vi.useRealTimers()
    })

    it('does not show the collapse hint while the button is disabled', () => {
      mockUseResponsive.mockReturnValue(desktop)
      renderWithProviders(<ModelsSectionHeader {...defaultProps} openDropdowns={new Set()} />)

      const button = screen.getByRole('button', { name: 'Collapse all model providers' })
      expect(button).toBeDisabled()
      expect(button).not.toHaveAttribute('aria-describedby')
      expect(screen.queryByText(COLLAPSE_ALL_HINT_MESSAGE)).not.toBeInTheDocument()
      expect(
        screen.queryByTestId(`${COLLAPSE_ALL_HINT_KEY}-dont-show-again`)
      ).not.toBeInTheDocument()
    })

    it('describes an enabled clear button without blocking clear', async () => {
      const user = userEvent.setup()
      const onClearAllModels = vi.fn()
      const onSetDefaultSelectionOverridden = vi.fn()
      const onExpandModelsSection = vi.fn()
      mockUseResponsive.mockReturnValue(desktop)

      renderWithProviders(
        <ModelsSectionHeader
          {...defaultProps}
          selectedModels={['model-1']}
          onClearAllModels={onClearAllModels}
          onSetDefaultSelectionOverridden={onSetDefaultSelectionOverridden}
          onExpandModelsSection={onExpandModelsSection}
        />
      )

      const button = screen.getByRole('button', { name: 'Clear all selections' })
      expect(button).toHaveAttribute('aria-describedby', CLEAR_ALL_HINT_TOOLTIP_ID)
      expect(screen.getByRole('tooltip', { name: CLEAR_ALL_HINT_MESSAGE })).toBeInTheDocument()

      await user.click(button)
      expect(onClearAllModels).toHaveBeenCalledTimes(1)
      expect(onSetDefaultSelectionOverridden).toHaveBeenCalledWith(true)
      expect(onExpandModelsSection).toHaveBeenCalledTimes(1)
      expect(screen.getByText(CLEAR_ALL_HINT_MESSAGE)).toBeInTheDocument()
    })

    it('cancels the clear hint on press and ignores stored desktop suppression', () => {
      vi.useFakeTimers()
      localStorage.setItem(`composer-tooltip-modal-suppressed-${CLEAR_ALL_HINT_KEY}`, 'true')
      localStorage.setItem(`composer-tooltip-modal-suppressed-${COLLAPSE_ALL_HINT_KEY}`, 'true')
      const onClearAllModels = vi.fn()
      mockUseResponsive.mockReturnValue(desktop)

      renderWithProviders(
        <ModelsSectionHeader
          {...defaultProps}
          openDropdowns={new Set(['OpenAI'])}
          selectedModels={['model-1']}
          onClearAllModels={onClearAllModels}
        />
      )

      const button = screen.getByRole('button', { name: 'Clear all selections' })
      const hint = button.closest('.models-action-hint')
      expect(screen.getByText(CLEAR_ALL_HINT_MESSAGE)).toBeInTheDocument()
      expect(screen.getByText(COLLAPSE_ALL_HINT_MESSAGE)).toBeInTheDocument()
      expect(screen.queryByRole('checkbox', { name: 'Do not show again' })).not.toBeInTheDocument()
      expect(button).toHaveAttribute('aria-describedby', CLEAR_ALL_HINT_TOOLTIP_ID)

      fireEvent.pointerEnter(hint!)
      act(() => {
        vi.advanceTimersByTime(200)
      })
      fireEvent.pointerDown(button)
      fireEvent.click(button)
      act(() => {
        vi.advanceTimersByTime(DESKTOP_ACTION_HINT_HOVER_DELAY_MS)
      })

      expect(hint).not.toHaveClass('models-action-hint--open')
      expect(onClearAllModels).toHaveBeenCalledTimes(1)
      expect(getTooltipModalSuppressed(CLEAR_ALL_HINT_KEY)).toBe(true)

      vi.useRealTimers()
    })

    it('waits to show the available-models hint and does not suppress it', () => {
      vi.useFakeTimers()
      mockUseResponsive.mockReturnValue(desktop)
      renderWithProviders(<ModelsSectionHeader {...defaultProps} />)

      const button = screen.getByRole('button', { name: 'Show only available models' })
      const hint = button.closest('.tooltip')
      expect(hint).toHaveClass('tooltip--delayed')
      expect(hint).not.toHaveClass('tooltip--open')
      expect(screen.queryByRole('checkbox', { name: 'Do not show again' })).not.toBeInTheDocument()

      fireEvent.pointerEnter(hint!)
      act(() => {
        vi.advanceTimersByTime(DESKTOP_ACTION_HINT_HOVER_DELAY_MS - 1)
      })
      expect(hint).not.toHaveClass('tooltip--open')

      act(() => {
        vi.advanceTimersByTime(1)
      })
      expect(hint).toHaveClass('tooltip--open')
      expect(
        screen.getByRole('tooltip', { name: 'Show only available models' })
      ).toBeInTheDocument()

      fireEvent.pointerLeave(hint!)
      expect(hint).not.toHaveClass('tooltip--open')

      vi.useRealTimers()
    })

    it('does not show the clear hint in follow-up mode', () => {
      mockUseResponsive.mockReturnValue(desktop)
      renderWithProviders(
        <ModelsSectionHeader {...defaultProps} isFollowUpMode selectedModels={['model-1']} />
      )

      const button = screen.getByRole('button', { name: 'Cannot clear models during follow-up' })
      expect(button).toBeDisabled()
      expect(screen.queryByText(CLEAR_ALL_HINT_MESSAGE)).not.toBeInTheDocument()
    })

    it('shows the touch tooltip before the action and lets the checkbox be tabbed to', async () => {
      const user = userEvent.setup()
      const onCollapseAllDropdowns = vi.fn()
      mockUseResponsive.mockReturnValue(mobile)

      renderWithProviders(
        <ModelsSectionHeader
          {...defaultProps}
          openDropdowns={new Set(['OpenAI'])}
          onCollapseAllDropdowns={onCollapseAllDropdowns}
        />
      )

      const button = screen.getByRole('button', { name: 'Collapse all model providers' })
      await user.click(button)

      expect(onCollapseAllDropdowns).not.toHaveBeenCalled()
      const dialog = screen.getByRole('dialog', { name: COLLAPSE_ALL_HINT_TITLE })
      expect(dialog).toHaveAttribute('aria-describedby', 'action-tooltip-modal-message')
      expect(button).toHaveAttribute('aria-describedby', 'action-tooltip-modal-message')
      expect(screen.getByText(COLLAPSE_ALL_HINT_MESSAGE)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Proceed' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Got it' })).not.toBeInTheDocument()

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
      })
      await user.tab()
      expect(screen.getByRole('checkbox', { name: 'Do not show again' })).toHaveFocus()
    })

    it('runs collapse only when Proceed is pressed', async () => {
      const user = userEvent.setup()
      const onCollapseAllDropdowns = vi.fn()
      mockUseResponsive.mockReturnValue(mobile)

      renderWithProviders(
        <ModelsSectionHeader
          {...defaultProps}
          openDropdowns={new Set(['OpenAI'])}
          onCollapseAllDropdowns={onCollapseAllDropdowns}
        />
      )

      await user.click(screen.getByRole('button', { name: 'Collapse all model providers' }))
      expect(onCollapseAllDropdowns).not.toHaveBeenCalled()

      await user.click(screen.getByRole('button', { name: 'Proceed' }))

      expect(onCollapseAllDropdowns).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('cancels collapse from X, the overlay, Escape, and Back without changing providers', async () => {
      const user = userEvent.setup()
      const onCollapseAllDropdowns = vi.fn()
      mockUseResponsive.mockReturnValue(mobile)

      renderWithProviders(
        <ModelsSectionHeader
          {...defaultProps}
          openDropdowns={new Set(['OpenAI'])}
          onCollapseAllDropdowns={onCollapseAllDropdowns}
        />
      )

      const button = screen.getByRole('button', { name: 'Collapse all model providers' })

      await user.click(button)
      await user.click(screen.getByRole('button', { name: 'Close' }))
      expect(onCollapseAllDropdowns).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await user.click(button)
      fireEvent.click(screen.getByRole('dialog', { name: COLLAPSE_ALL_HINT_TITLE }))
      expect(onCollapseAllDropdowns).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await user.click(button)
      await user.keyboard('{Escape}')
      expect(onCollapseAllDropdowns).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await user.click(button)
      expect(screen.getByRole('dialog', { name: COLLAPSE_ALL_HINT_TITLE })).toBeInTheDocument()
      fireEvent(window, new PopStateEvent('popstate'))
      expect(onCollapseAllDropdowns).not.toHaveBeenCalled()
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })
      expect(getTooltipModalSuppressed(COLLAPSE_ALL_HINT_KEY)).toBe(false)
    })

    it('saves Do not show again when Proceed runs clear, then later presses act immediately', async () => {
      const user = userEvent.setup()
      const onClearAllModels = vi.fn()
      const onSetDefaultSelectionOverridden = vi.fn()
      const onExpandModelsSection = vi.fn()
      const onClearConversations = vi.fn()
      const onClearResponse = vi.fn()
      mockUseResponsive.mockReturnValue(mobile)

      renderWithProviders(
        <ModelsSectionHeader
          {...defaultProps}
          selectedModels={['model-1']}
          response={{ id: 'r1' }}
          conversations={[{ modelId: 'model-1', messages: [] }]}
          onClearAllModels={onClearAllModels}
          onSetDefaultSelectionOverridden={onSetDefaultSelectionOverridden}
          onExpandModelsSection={onExpandModelsSection}
          onClearConversations={onClearConversations}
          onClearResponse={onClearResponse}
        />
      )

      await user.click(screen.getByRole('button', { name: 'Clear all selections' }))
      expect(onClearAllModels).not.toHaveBeenCalled()
      expect(screen.getByRole('dialog', { name: CLEAR_ALL_HINT_TITLE })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Proceed' })).toBeInTheDocument()

      await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
      await user.click(screen.getByTestId('action-tooltip-modal-confirm'))

      expect(getTooltipModalSuppressed(CLEAR_ALL_HINT_KEY)).toBe(true)
      expect(onClearAllModels).toHaveBeenCalledTimes(1)
      expect(onSetDefaultSelectionOverridden).toHaveBeenCalledWith(true)
      expect(onExpandModelsSection).toHaveBeenCalledTimes(1)
      expect(onClearConversations).toHaveBeenCalledTimes(1)
      expect(onClearResponse).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Clear all selections' }))
      expect(onClearAllModels).toHaveBeenCalledTimes(2)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('saves Do not show again when Back cancels and does not run the action', async () => {
      const user = userEvent.setup()
      const onClearAllModels = vi.fn()
      mockUseResponsive.mockReturnValue(mobile)

      renderWithProviders(
        <ModelsSectionHeader
          {...defaultProps}
          selectedModels={['model-1']}
          onClearAllModels={onClearAllModels}
        />
      )

      await user.click(screen.getByRole('button', { name: 'Clear all selections' }))
      await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
      fireEvent(window, new PopStateEvent('popstate'))

      expect(onClearAllModels).not.toHaveBeenCalled()
      expect(getTooltipModalSuppressed(CLEAR_ALL_HINT_KEY)).toBe(true)
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      })

      await user.click(screen.getByRole('button', { name: 'Clear all selections' }))
      expect(onClearAllModels).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('saves Do not show again when X cancels and does not run the action', async () => {
      const user = userEvent.setup()
      const onCollapseAllDropdowns = vi.fn()
      mockUseResponsive.mockReturnValue(mobile)

      renderWithProviders(
        <ModelsSectionHeader
          {...defaultProps}
          openDropdowns={new Set(['OpenAI'])}
          onCollapseAllDropdowns={onCollapseAllDropdowns}
        />
      )

      await user.click(screen.getByRole('button', { name: 'Collapse all model providers' }))
      await user.click(screen.getByRole('checkbox', { name: 'Do not show again' }))
      await user.click(screen.getByRole('button', { name: 'Close' }))

      expect(onCollapseAllDropdowns).not.toHaveBeenCalled()
      expect(getTooltipModalSuppressed(COLLAPSE_ALL_HINT_KEY)).toBe(true)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Collapse all model providers' }))
      expect(onCollapseAllDropdowns).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('does not show the active hint when a touch button is disabled', async () => {
      const user = userEvent.setup()
      const onShowDisabledButtonInfo = vi.fn()
      const onClearAllModels = vi.fn()
      mockUseResponsive.mockReturnValue(mobile)

      renderWithProviders(
        <ModelsSectionHeader
          {...defaultProps}
          onShowDisabledButtonInfo={onShowDisabledButtonInfo}
          onClearAllModels={onClearAllModels}
        />
      )

      await user.click(screen.getByRole('button', { name: 'Clear all selections' }))

      expect(onClearAllModels).not.toHaveBeenCalled()
      expect(onShowDisabledButtonInfo).toHaveBeenCalledWith(
        expect.objectContaining({ button: 'clear-all' })
      )
      expect(screen.queryByRole('checkbox', { name: 'Do not show again' })).not.toBeInTheDocument()
      expect(screen.queryByText(CLEAR_ALL_HINT_MESSAGE)).not.toBeInTheDocument()
    })
  })
})
