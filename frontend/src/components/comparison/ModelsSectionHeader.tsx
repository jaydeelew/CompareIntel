import { useState, type ReactElement } from 'react'

import { useResponsive } from '../../hooks'
import { DESKTOP_ACTION_HINT_HOVER_DELAY_MS } from '../../hooks/useDelayedHover'
import type { User, ModelConversation } from '../../types'
import { StyledTooltip } from '../shared'

import { ActionButtonTooltipModal } from './ActionButtonTooltipModal'
import { DismissibleHoverTooltip } from './DismissibleHoverTooltip'
import {
  CLEAR_ALL_HINT_KEY,
  CLEAR_ALL_HINT_MESSAGE,
  CLEAR_ALL_HINT_TOOLTIP_ID,
  COLLAPSE_ALL_HINT_KEY,
  COLLAPSE_ALL_HINT_MESSAGE,
  COLLAPSE_ALL_HINT_TOOLTIP_ID,
  HIDE_PREMIUM_HINT_KEY,
  HIDE_PREMIUM_HINT_TITLE,
  HIDE_PREMIUM_WHEN_HIDDEN_MESSAGE,
  HIDE_PREMIUM_WHEN_SHOWN_MESSAGE,
  isHidePremiumHintSuppressed,
  MODEL_ACTION_HINTS,
  type ModelActionHintKey,
} from './modelActionHints'
import {
  MODELS_COUNT_TIER_LIMITS_MODAL_STORAGE_KEY,
  TierLimitsInfoModal,
} from './TierLimitsInfoModal'
import { getTierListContent } from './tierLimitsListContent'
import { getTooltipModalSuppressed } from './tooltipModalStorage'

export interface ModelsSectionHeaderProps {
  /** Currently selected model IDs */
  selectedModels: string[]
  /** Maximum number of models allowed */
  maxModelsLimit: number
  /** Whether the models section is hidden/collapsed */
  isModelsHidden: boolean
  /** Whether in follow-up conversation mode */
  isFollowUpMode: boolean
  /** Whether user is authenticated */
  isAuthenticated: boolean
  /** Current user data */
  user: User | null
  /** Whether using wide layout (desktop) */
  isWideLayout: boolean
  /** Whether using mobile layout */
  isMobileLayout: boolean
  /** Whether premium models are hidden */
  hidePremiumModels: boolean
  /** Set of currently open provider dropdowns */
  openDropdowns: Set<string>
  /** Current response data (for clearing) */
  response: unknown
  /** Current conversations */
  conversations: ModelConversation[]
  /** Toggle models section visibility */
  onToggleModelsHidden: () => void
  /** Toggle premium models visibility */
  onToggleHidePremiumModels: () => void
  /** Collapse all provider dropdowns */
  onCollapseAllDropdowns: () => void
  /** Show disabled button info */
  onShowDisabledButtonInfo: (info: {
    button: 'collapse-all' | 'clear-all' | null
    message: string
  }) => void
  /** Clear all selected models */
  onClearAllModels: () => void
  /** Mark default selection as overridden */
  onSetDefaultSelectionOverridden: (overridden: boolean) => void
  /** Clear conversations */
  onClearConversations: () => void
  /** Clear response */
  onClearResponse: () => void
  /** Expand the models section */
  onExpandModelsSection: () => void
}

/**
 * Header component for the models selection section
 * Contains:
 * - Title and subtitle with tier info
 * - Hide premium models toggle (for free/unregistered tiers)
 * - Collapse all dropdowns button
 * - Clear all selections button
 * - Model count indicator
 * - Expand/collapse toggle
 */
export function ModelsSectionHeader({
  selectedModels,
  maxModelsLimit,
  isModelsHidden,
  isFollowUpMode,
  isAuthenticated,
  user,
  isWideLayout,
  isMobileLayout: _isMobileLayout,
  hidePremiumModels,
  openDropdowns,
  response,
  conversations,
  onToggleModelsHidden,
  onToggleHidePremiumModels,
  onCollapseAllDropdowns,
  onShowDisabledButtonInfo,
  onClearAllModels,
  onSetDefaultSelectionOverridden,
  onClearConversations,
  onClearResponse,
  onExpandModelsSection,
}: ModelsSectionHeaderProps) {
  // Get user tier for display and premium toggle visibility
  const { useModalForTooltips } = useResponsive()
  const userTier = isAuthenticated ? user?.subscription_tier || 'free' : 'unregistered'
  const showHidePremiumToggle = userTier === 'unregistered' || userTier === 'free'
  const [tierLimitsModalOpen, setTierLimitsModalOpen] = useState(false)
  const [tierLimitsModalFromSelectionCount, setTierLimitsModalFromSelectionCount] = useState(false)
  const [activeHint, setActiveHint] = useState<ModelActionHintKey | null>(null)
  const [premiumSheetOpen, setPremiumSheetOpen] = useState(false)
  const collapseEnabled = openDropdowns.size > 0
  const clearEnabled = selectedModels.length > 0 && !isFollowUpMode

  // Format tier name for display
  const formatTierName = () => {
    if (!isAuthenticated) return ' (Unregistered Tier)'
    if (!user?.subscription_tier) return ''
    const parts = user.subscription_tier
      .split('_')
      .map((word: string) => word.charAt(0).toUpperCase() + word.slice(1))
    // Replace "Plus" with "+" when it appears after another word
    const formatted = parts.length > 1 && parts[1] === 'Plus' ? parts[0] + '+' : parts.join(' ')
    return ` (${formatted} Tier)`
  }

  // Touch explains the toggle first. Hover tooltips do not gate the click.
  const handlePremiumToggleClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (useModalForTooltips && !isHidePremiumHintSuppressed()) {
      setPremiumSheetOpen(true)
      return
    }
    onToggleHidePremiumModels()
  }

  const gateActiveHint = (key: ModelActionHintKey) => {
    // Press-triggered sheet explains the action first. Hover tooltips do not gate the click.
    if (!useModalForTooltips || getTooltipModalSuppressed(key)) return false
    setActiveHint(key)
    return true
  }

  const performClearAll = () => {
    onClearAllModels()
    // Mark default selection as overridden so it doesn't auto-reload
    onSetDefaultSelectionOverridden(true)
    // Clear comparison results if they exist
    if (response || conversations.length > 0) {
      onClearConversations()
      onClearResponse()
    }
    // Expand the models section
    onExpandModelsSection()
  }

  // Handle collapse all button click
  const handleCollapseAllClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!collapseEnabled) {
      if (useModalForTooltips) {
        onShowDisabledButtonInfo({
          button: 'collapse-all',
          message:
            'This button collapses all expanded model provider dropdowns. It is currently disabled because no provider dropdowns are expanded. Expand a provider dropdown first to use this feature.',
        })
      }
      return
    }
    if (gateActiveHint(COLLAPSE_ALL_HINT_KEY)) return
    onCollapseAllDropdowns()
  }

  // Handle clear all button click
  const handleClearAllClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!clearEnabled) {
      if (useModalForTooltips) {
        const message = isFollowUpMode
          ? 'This button clears all selected models. It is currently disabled because you are in follow-up mode. Exit follow-up mode to clear your selections.'
          : 'This button clears all selected models from your comparison. It is currently disabled because no models are selected. Select at least one model first to use this feature.'
        onShowDisabledButtonInfo({
          button: 'clear-all',
          message,
        })
      }
      return
    }
    if (gateActiveHint(CLEAR_ALL_HINT_KEY)) return
    performClearAll()
  }

  const withActiveHint = (
    enabled: boolean,
    storageKey: ModelActionHintKey,
    message: string,
    tooltipId: string,
    disabledTooltip: string,
    button: ReactElement<{ 'aria-describedby'?: string }>
  ) => {
    if (useModalForTooltips) return button
    if (!enabled) {
      return (
        <StyledTooltip text={disabledTooltip} openDelayMs={DESKTOP_ACTION_HINT_HOVER_DELAY_MS}>
          {button}
        </StyledTooltip>
      )
    }
    return (
      <DismissibleHoverTooltip
        storageKey={storageKey}
        message={message}
        tooltipId={tooltipId}
        showDontShowAgain={false}
        openDelayMs={DESKTOP_ACTION_HINT_HOVER_DELAY_MS}
      >
        {button}
      </DismissibleHoverTooltip>
    )
  }

  const openTierLimitsFromInfo = (e: React.MouseEvent) => {
    e.stopPropagation()
    setTierLimitsModalFromSelectionCount(false)
    setTierLimitsModalOpen(true)
  }

  const closeTierLimitsModal = () => {
    setTierLimitsModalOpen(false)
    setTierLimitsModalFromSelectionCount(false)
  }

  const handleSelectionCountClick = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation()
    if (typeof localStorage !== 'undefined') {
      if (localStorage.getItem(MODELS_COUNT_TIER_LIMITS_MODAL_STORAGE_KEY)) return
    }
    setTierLimitsModalFromSelectionCount(true)
    setTierLimitsModalOpen(true)
  }

  const modelSelectionCollapseToggleBtn = (
    <button
      className="models-toggle-arrow"
      type="button"
      onClick={e => {
        e.stopPropagation()
        onToggleModelsHidden()
      }}
      aria-label={isModelsHidden ? 'Show model selection' : 'Hide model selection'}
      style={{
        padding: '0.5rem',
        fontSize: '1.25rem',
        border: 'none',
        outline: 'none',
        boxShadow: 'none',
        background: 'var(--bg-primary)',
        color: 'var(--primary-color)',
        borderRadius: '6px',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '36px',
        height: '36px',
        fontWeight: 'bold',
      }}
    >
      {isModelsHidden ? '▼' : '▲'}
    </button>
  )

  return (
    <div
      className="models-section-header"
      data-has-models={selectedModels.length > 0 && isWideLayout ? 'true' : undefined}
      onClick={onToggleModelsHidden}
      style={{
        // On wide layout, reserve space for the selected models column
        ...(isWideLayout && selectedModels.length > 0
          ? { paddingRight: 'calc(340px + 2rem + 2.5rem)' }
          : {}),
        ...(isWideLayout && selectedModels.length === 0
          ? { paddingRight: isModelsHidden ? 'calc(36px + 2rem)' : '0' }
          : {}),
        alignItems: 'center',
      }}
    >
      <div className="models-header-title">
        <h2 style={{ margin: 0 }}>
          {isFollowUpMode ? 'Selected Models (Follow-up Mode)' : 'Select Models to Compare'}
        </h2>
        <p
          style={{
            margin: '0.25rem 0 0 0',
            fontSize: '0.875rem',
            color: 'var(--text-secondary)',
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.25rem',
          }}
        >
          {isFollowUpMode ? (
            'You can deselect models or reselect previously selected ones (minimum 1 model required)'
          ) : (
            <>
              {`Choose up to ${maxModelsLimit} models${formatTierName()}`}
              {showHidePremiumToggle && (
                <>
                  {' '}
                  {useModalForTooltips ? (
                    <button
                      type="button"
                      className="advanced-settings-info-btn"
                      onClick={openTierLimitsFromInfo}
                      aria-label="Learn about tier limits"
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="12" r="10" />
                        <path d="M12 16v-4" />
                        <path d="M12 8h.01" />
                      </svg>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="advanced-settings-info-trigger"
                      onClick={openTierLimitsFromInfo}
                      aria-label="Learn about tier limits"
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="12" r="10" />
                        <path d="M12 16v-4" />
                        <path d="M12 8h.01" />
                      </svg>
                      {!useModalForTooltips && (
                        <span className="advanced-settings-tooltip" role="tooltip">
                          {getTierListContent()}
                        </span>
                      )}
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </p>
      </div>
      <div
        className="models-header-controls"
        style={{
          justifyContent: isWideLayout ? 'flex-end' : undefined,
          alignSelf: isWideLayout ? 'center' : undefined,
          marginLeft: isWideLayout ? 'auto' : undefined,
          marginTop: 0,
          position: isWideLayout ? 'absolute' : undefined,
          top: isWideLayout ? '50%' : undefined,
          right: isWideLayout ? '1rem' : undefined,
          transform: isWideLayout ? 'translateY(-50%)' : undefined,
        }}
      >
        <div className="models-header-buttons">
          {/* Show Only Available Models Toggle - only for anonymous and free tiers */}
          {showHidePremiumToggle && (
            <>
              {useModalForTooltips ? (
                <button
                  className={`hide-premium-button ${hidePremiumModels ? 'active' : ''}`}
                  onClick={handlePremiumToggleClick}
                  aria-label={hidePremiumModels ? 'Show all models' : 'Show only available models'}
                  aria-describedby={premiumSheetOpen ? 'action-tooltip-modal-message' : undefined}
                >
                  {hidePremiumModels ? (
                    /* Eye icon (hiding premium models - shows open eye to indicate "click to show") */
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                      aria-hidden="true"
                      preserveAspectRatio="xMidYMid meet"
                    >
                      <path
                        d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"
                        strokeWidth="1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <circle
                        cx="12"
                        cy="12"
                        r="3"
                        strokeWidth="1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  ) : (
                    /* Eye-off icon (showing all models - shows crossed eye to indicate "click to hide") */
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                      aria-hidden="true"
                      preserveAspectRatio="xMidYMid meet"
                    >
                      <path
                        d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"
                        strokeWidth="1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <line
                        x1="1"
                        y1="1"
                        x2="23"
                        y2="23"
                        strokeWidth="1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </button>
              ) : (
                <StyledTooltip
                  text={hidePremiumModels ? 'Show all models' : 'Show only available models'}
                  openDelayMs={DESKTOP_ACTION_HINT_HOVER_DELAY_MS}
                >
                  <button
                    className={`hide-premium-button ${hidePremiumModels ? 'active' : ''}`}
                    onClick={handlePremiumToggleClick}
                    aria-label={
                      hidePremiumModels ? 'Show all models' : 'Show only available models'
                    }
                  >
                    {hidePremiumModels ? (
                      /* Eye icon (hiding premium models - shows open eye to indicate "click to show") */
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                        aria-hidden="true"
                        preserveAspectRatio="xMidYMid meet"
                      >
                        <path
                          d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"
                          strokeWidth="1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <circle
                          cx="12"
                          cy="12"
                          r="3"
                          strokeWidth="1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    ) : (
                      /* Eye-off icon (showing all models - shows crossed eye to indicate "click to hide") */
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                        aria-hidden="true"
                        preserveAspectRatio="xMidYMid meet"
                      >
                        <path
                          d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"
                          strokeWidth="1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <line
                          x1="1"
                          y1="1"
                          x2="23"
                          y2="23"
                          strokeWidth="1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </button>
                </StyledTooltip>
              )}
            </>
          )}
          {withActiveHint(
            collapseEnabled,
            COLLAPSE_ALL_HINT_KEY,
            COLLAPSE_ALL_HINT_MESSAGE,
            COLLAPSE_ALL_HINT_TOOLTIP_ID,
            'Collapse all model providers',
            <button
              className={`collapse-all-button ${useModalForTooltips && !collapseEnabled ? 'touch-disabled' : ''}`}
              onClick={handleCollapseAllClick}
              disabled={!useModalForTooltips && !collapseEnabled}
              aria-label="Collapse all model providers"
              aria-describedby={
                activeHint === COLLAPSE_ALL_HINT_KEY ? 'action-tooltip-modal-message' : undefined
              }
            >
              {/* Double chevrons up icon (collapse all) */}
              <svg
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
                preserveAspectRatio="xMidYMid meet"
              >
                <path
                  d="M7 13l5-5 5 5M7 18l5-5 5 5"
                  strokeWidth="1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          )}
          {withActiveHint(
            clearEnabled,
            CLEAR_ALL_HINT_KEY,
            CLEAR_ALL_HINT_MESSAGE,
            CLEAR_ALL_HINT_TOOLTIP_ID,
            isFollowUpMode ? 'Cannot clear models during follow-up' : 'Clear all selections',
            <button
              className={`clear-all-button ${useModalForTooltips && !clearEnabled ? 'touch-disabled' : ''}`}
              onClick={handleClearAllClick}
              disabled={!useModalForTooltips && !clearEnabled}
              aria-label={
                isFollowUpMode ? 'Cannot clear models during follow-up' : 'Clear all selections'
              }
              aria-describedby={
                activeHint === CLEAR_ALL_HINT_KEY ? 'action-tooltip-modal-message' : undefined
              }
            >
              {/* Square with X icon (deselect all) */}
              <svg
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
                preserveAspectRatio="xMidYMid meet"
              >
                <rect
                  x="5"
                  y="5"
                  width="14"
                  height="14"
                  strokeWidth="1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M9 9l6 6M15 9l-6 6"
                  strokeWidth="1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          )}
        </div>
        <div className="models-header-right">
          <StyledTooltip text="Selections for your tier - click to learn more">
            <div
              role="button"
              tabIndex={0}
              className={`models-count-indicator ${selectedModels.length > 0 ? 'has-selected' : 'empty'}`}
              onClick={handleSelectionCountClick}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  handleSelectionCountClick(e)
                }
              }}
              aria-label={`${selectedModels.length} of ${maxModelsLimit} selected. Click to learn about tier limits.`}
            >
              {selectedModels.length} of {maxModelsLimit} selected
            </div>
          </StyledTooltip>
          {useModalForTooltips ? (
            modelSelectionCollapseToggleBtn
          ) : (
            <StyledTooltip text={isModelsHidden ? 'Show model selection' : 'Hide model selection'}>
              {modelSelectionCollapseToggleBtn}
            </StyledTooltip>
          )}
        </div>
      </div>

      <TierLimitsInfoModal
        isOpen={tierLimitsModalOpen}
        onClose={closeTierLimitsModal}
        fromSelectionCount={tierLimitsModalFromSelectionCount}
        selectedCount={selectedModels.length}
        maxModelsLimit={maxModelsLimit}
      />
      {activeHint && (
        <ActionButtonTooltipModal
          isOpen
          onClose={() => setActiveHint(null)}
          onConfirm={() => {
            if (activeHint === COLLAPSE_ALL_HINT_KEY) {
              onCollapseAllDropdowns()
            } else {
              performClearAll()
            }
          }}
          buttonId={activeHint}
          title={MODEL_ACTION_HINTS[activeHint].title}
          message={MODEL_ACTION_HINTS[activeHint].message}
          confirmLabel="Proceed"
          persistSuppressionOnDismiss
          cancelOnBack
        />
      )}
      {premiumSheetOpen && (
        <ActionButtonTooltipModal
          isOpen
          onClose={() => setPremiumSheetOpen(false)}
          onConfirm={onToggleHidePremiumModels}
          buttonId={HIDE_PREMIUM_HINT_KEY}
          title={HIDE_PREMIUM_HINT_TITLE}
          message={
            hidePremiumModels ? HIDE_PREMIUM_WHEN_HIDDEN_MESSAGE : HIDE_PREMIUM_WHEN_SHOWN_MESSAGE
          }
          confirmLabel="Proceed"
          persistSuppressionOnDismiss
          cancelOnBack
        />
      )}
    </div>
  )
}
