import React, { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { useResponsive } from '../../hooks'
import type { SavedModelSelection } from '../../hooks/useSavedModelSelections'
import type { ModelsByProvider } from '../../types/models'
import { showNotification } from '../../utils/error'
import { alreadySavedAsMessage, findMatchingSavedSelection } from '../../utils/savedSelectionMatch'
import { StyledTooltip } from '../shared'

import type { SelectionProps } from './ComparisonFormTypes'
import { DisabledButtonInfoModal } from './DisabledButtonInfoModal'
import { SavedModelSelectionsInfoModal } from './SavedModelSelectionsInfoModal'

const SAVED_SELECTIONS_INFO_TOOLTIP =
  'When you have one or more saved selections, you can set any of them as the default. The default selection auto-loads your preferred models each time you return.'

const SAVED_SELECTION_MODELS_HEADING = 'AI-Provider/Model Name'

function SavedSelectionsHeaderInfoIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
  )
}

function getModelNamesFromIds(modelIds: string[], modelsByProvider: ModelsByProvider): string {
  const idToName = new Map<string, string>()
  for (const providerModels of Object.values(modelsByProvider)) {
    for (const model of providerModels) {
      idToName.set(String(model.id), model.name)
    }
  }
  const names = modelIds.map(id => idToName.get(id)).filter((name): name is string => name != null)
  return names.length > 0 ? names.join(', ') : modelIds.join(', ')
}

/** One "Provider/Model" line per saved model, using the provider display name on the model. */
function getSavedSelectionModelLines(
  modelIds: string[],
  modelsByProvider: ModelsByProvider
): string {
  const idToLine = new Map<string, string>()
  for (const [providerKey, providerModels] of Object.entries(modelsByProvider)) {
    for (const model of providerModels) {
      const provider = model.provider?.trim() || providerKey
      idToLine.set(String(model.id), `${provider}/${model.name}`)
    }
  }
  const lines = modelIds
    .map(id => idToLine.get(String(id)))
    .filter((line): line is string => line != null)
  return lines.length > 0 ? lines.join('\n') : modelIds.join('\n')
}

function SavedSelectionCard({
  selection,
  modelsByProvider,
  isFollowUpMode,
  isDefault,
  onLoad,
  onSetDefault,
  onDelete,
  setShowDropdown,
  useModalForTooltips,
}: {
  selection: SavedModelSelection
  modelsByProvider: ModelsByProvider
  isFollowUpMode: boolean
  isDefault: boolean
  onLoad: (id: string) => void
  onSetDefault: (id: string | null) => void
  onDelete: (id: string) => void
  setShowDropdown: (show: boolean) => void
  useModalForTooltips: boolean
}) {
  const metaRef = useRef<HTMLDivElement>(null)
  const [isTruncated, setIsTruncated] = useState(false)

  useEffect(() => {
    const el = metaRef.current
    if (!el) return
    const check = () => setIsTruncated(el.scrollWidth > el.clientWidth)
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [selection.modelIds, modelsByProvider])

  const modelNames = getModelNamesFromIds(selection.modelIds, modelsByProvider)
  const modelLines = getSavedSelectionModelLines(selection.modelIds, modelsByProvider)
  const tooltipTitle =
    isTruncated && modelNames
      ? isFollowUpMode
        ? `Cannot load during follow-up. Models: ${modelNames}`
        : modelNames
      : undefined

  return (
    <div className="saved-selection-item">
      <input
        type="checkbox"
        checked={isDefault}
        onChange={e => {
          e.stopPropagation()
          if (e.target.checked) {
            onSetDefault(selection.id)
            showNotification(`"${selection.name}" set as default selection`, 'success')
          } else {
            onSetDefault(null)
            showNotification('Default selection removed', 'success')
          }
        }}
        onClick={e => e.stopPropagation()}
        title={isDefault ? 'Default model selection' : 'Set as default model selection'}
        className="saved-selection-default-checkbox"
      />
      <div
        className="saved-selection-info"
        onClick={() => {
          if (isFollowUpMode) {
            showNotification('Cannot load saved selections during follow-up mode', 'error')
            return
          }
          onLoad(selection.id)
          setShowDropdown(false)
          showNotification(
            `Loaded "${selection.name}" (${selection.modelIds.length} model${selection.modelIds.length !== 1 ? 's' : ''})`,
            'success'
          )
        }}
        title={tooltipTitle}
        style={{ cursor: isFollowUpMode ? 'not-allowed' : 'pointer' }}
      >
        <div className="saved-selection-name">{selection.name}</div>
        <div ref={metaRef} className="saved-selection-meta">
          {modelNames}
        </div>
      </div>
      <StyledTooltip
        text={modelLines || 'No models in this selection'}
        modalTitle={SAVED_SELECTION_MODELS_HEADING}
        tooltipHeading={SAVED_SELECTION_MODELS_HEADING}
        usePortal={!useModalForTooltips}
        className="saved-selection-models-tooltip"
      >
        <button
          type="button"
          className="saved-selection-models-info"
          data-testid="saved-selection-models-info"
          aria-label={`Show models in ${selection.name}`}
        >
          <SavedSelectionsHeaderInfoIcon />
        </button>
      </StyledTooltip>
      <button
        type="button"
        className="saved-selection-delete"
        onClick={e => {
          e.stopPropagation()
          onDelete(selection.id)
          showNotification(`Deleted "${selection.name}"`, 'success')
        }}
        title={`Delete "${selection.name}"`}
      >
        ×
      </button>
    </div>
  )
}

function SaveCurrentSelectionButton({
  alreadySavedNote,
  alreadySavedNoteId,
  canSaveMoreSelections,
  isFollowUpMode,
  maxSavedSelections,
  saveBlockedForOtherReason,
  selectedModels,
  useModalForTooltips,
  onOpenDuplicateInfo,
  onStartSave,
}: {
  alreadySavedNote: string | null
  alreadySavedNoteId: string
  canSaveMoreSelections: boolean
  isFollowUpMode: boolean
  maxSavedSelections: number
  saveBlockedForOtherReason: boolean
  selectedModels: string[]
  useModalForTooltips: boolean
  onOpenDuplicateInfo: () => void
  onStartSave: () => void
}) {
  const matched = alreadySavedNote != null
  const button = (
    <button
      type="button"
      className={['saved-selections-add-btn', matched ? 'saved-selections-add-btn--matched' : '']
        .filter(Boolean)
        .join(' ')}
      data-testid="saved-selections-add-btn"
      onClick={() => {
        if (matched) {
          // Touch has no hover tooltip. A tap opens the same note as the desktop bubble.
          if (useModalForTooltips) onOpenDuplicateInfo()
          return
        }
        if (!canSaveMoreSelections) {
          showNotification(
            `Maximum of ${maxSavedSelections} saved selections reached. Delete one to save a new selection.`,
            'error'
          )
          return
        }
        if (selectedModels.length === 0) {
          showNotification('Please select at least one model to save', 'error')
          return
        }
        onStartSave()
      }}
      disabled={saveBlockedForOtherReason}
      aria-disabled={matched ? true : undefined}
      aria-describedby={matched ? alreadySavedNoteId : undefined}
      title={
        matched
          ? undefined
          : isFollowUpMode
            ? 'Cannot save selections during follow-up mode'
            : !canSaveMoreSelections
              ? `Maximum of ${maxSavedSelections} saved selections reached`
              : selectedModels.length === 0
                ? 'Select models to save'
                : 'Save current model selection'
      }
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <line x1="12" y1="5" x2="12" y2="19" />
        <line x1="5" y1="12" x2="19" y2="12" />
      </svg>
      Save Current Selection ({selectedModels.length} model
      {selectedModels.length !== 1 ? 's' : ''})
    </button>
  )

  if (!matched) return button

  return (
    <>
      <span id={alreadySavedNoteId} className="sr-only">
        {alreadySavedNote}
      </span>
      {useModalForTooltips ? (
        button
      ) : (
        <div className="saved-selections-add-tooltip">
          <StyledTooltip usePortal text={alreadySavedNote}>
            {button}
          </StyledTooltip>
        </div>
      )}
    </>
  )
}

export interface SavedSelectionsDropdownProps {
  selectionProps: SelectionProps
  selectedModels: string[]
  modelsByProvider: ModelsByProvider
  isFollowUpMode: boolean
  /** When provided, the dropdown panel renders into this container (e.g. as sibling of toolbar) instead of inline */
  dropdownContainerRef?: React.RefObject<HTMLElement | null>
  /** When true, the trigger tooltip is hidden (e.g. on mobile) */
  hideTooltip?: boolean
  /** When true with tooltip visible, render tooltip in a portal (avoids composer overflow clipping) */
  tooltipUsePortal?: boolean
  /** Extra classes for the bookmark button (tutorial highlight). */
  triggerClassName?: string
  /**
   * Incremented by Start Over. Closes this menu on mobile and desktop, including
   * a list left open when the tutorial ends.
   */
  closeRequest?: number
}

export function SavedSelectionsDropdown({
  selectionProps,
  selectedModels,
  modelsByProvider,
  isFollowUpMode,
  dropdownContainerRef,
  hideTooltip = false,
  tooltipUsePortal = false,
  triggerClassName = '',
  closeRequest = 0,
}: SavedSelectionsDropdownProps) {
  const {
    savedModelSelections,
    onSaveModelSelection,
    onLoadModelSelection,
    onDeleteModelSelection,
    onSetDefaultSelection,
    getDefaultSelectionId,
    getDefaultSelection,
    defaultSelectionOverridden,
    canSaveMoreSelections,
    maxSavedSelections,
  } = selectionProps

  const [showDropdown, setShowDropdown] = useState(false)
  const [saveSelectionName, setSaveSelectionName] = useState('')
  const [saveSelectionError, setSaveSelectionError] = useState<string | null>(null)
  const [isInSaveMode, setIsInSaveMode] = useState(false)
  const [showSavedSelectionsInfoModal, setShowSavedSelectionsInfoModal] = useState(false)
  const [duplicateInfoOpen, setDuplicateInfoOpen] = useState(false)
  const [headerInfoTooltip, setHeaderInfoTooltip] = useState<{
    centerX: number
    bottomY: number
  } | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const nameToggleRef = useRef<HTMLButtonElement>(null)
  const savedSelectionsPanelId = useId()
  const alreadySavedNoteId = useId()
  const { useModalForTooltips, isMobileLayout } = useResponsive()
  // Phones open the saved-selections menu from the name. Wider touch layouts
  // keep the tap sheet, and desktop keeps the hover tooltip.
  const nameTogglesMenu = !useModalForTooltips || isMobileLayout
  const saveBlockedForOtherReason =
    !canSaveMoreSelections || selectedModels.length === 0 || isFollowUpMode
  const matchingSavedSelection = saveBlockedForOtherReason
    ? undefined
    : findMatchingSavedSelection(savedModelSelections, selectedModels, getDefaultSelectionId())
  const alreadySavedNote = matchingSavedSelection
    ? alreadySavedAsMessage(matchingSavedSelection.name)
    : null

  useEffect(() => {
    if (!showDropdown || !alreadySavedNote) setDuplicateInfoOpen(false)
  }, [showDropdown, alreadySavedNote])

  const toggleSavedSelectionsDropdown = () => {
    setShowDropdown(!showDropdown)
    setIsInSaveMode(false)
    setSaveSelectionName('')
    setSaveSelectionError(null)
  }

  useEffect(() => {
    if (closeRequest === 0) return
    setShowDropdown(false)
    setIsInSaveMode(false)
    setSaveSelectionName('')
    setSaveSelectionError(null)
  }, [closeRequest])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const rawTarget = event.target
      const target =
        rawTarget instanceof Element
          ? rawTarget
          : rawTarget instanceof Node
            ? rawTarget.parentElement
            : null
      if (!target || !containerRef.current) return
      // The tutorial card sits outside this menu. A press on its Done button
      // must not close the menu first: Firefox drops the click when the card
      // moves between mousedown and mouseup, and the tour never finishes.
      const onTutorialCard = Boolean(
        target.closest(
          '#tutorial-portal-root, #mobile-tutorial-portal-root, .tutorial-tooltip, .mobile-tutorial-tooltip'
        )
      )
      // The selection name is the same toggle as the bookmark. Treating that
      // press as outside closes the menu on mousedown, then the click opens it.
      const onNameToggle = Boolean(
        rawTarget instanceof Node && nameToggleRef.current?.contains(rawTarget)
      )
      if (
        showDropdown &&
        containerRef.current &&
        !onNameToggle &&
        !containerRef.current.contains(target) &&
        !target.closest('.saved-selections-dropdown') &&
        !onTutorialCard
      ) {
        setShowDropdown(false)
        setIsInSaveMode(false)
        setSaveSelectionName('')
        setSaveSelectionError(null)
      }
    }

    if (showDropdown) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [showDropdown])

  const defaultSelection = getDefaultSelection()
  const defaultSelectionModelNames = defaultSelection
    ? getModelNamesFromIds(defaultSelection.modelIds, modelsByProvider)
    : ''
  const defaultSelectionTooltipText = defaultSelection
    ? getSavedSelectionModelLines(defaultSelection.modelIds, modelsByProvider) ||
      'Default model selection'
    : ''
  const defaultSelectionAriaModels = defaultSelectionModelNames || 'Default model selection'

  const defaultSelectionName = defaultSelection ? (
    <button
      type="button"
      ref={nameToggleRef}
      className="default-selection-name"
      aria-label={
        defaultSelectionAriaModels
          ? `${defaultSelection.name}, ${defaultSelectionAriaModels}`
          : defaultSelection.name
      }
      aria-expanded={nameTogglesMenu ? showDropdown : undefined}
      aria-controls={nameTogglesMenu ? savedSelectionsPanelId : undefined}
      onClick={nameTogglesMenu ? toggleSavedSelectionsDropdown : undefined}
    >
      {defaultSelection.name}
    </button>
  ) : null

  const triggerButton = (
    <button
      type="button"
      className={['saved-selections-button', showDropdown ? 'active' : '', triggerClassName]
        .filter(Boolean)
        .join(' ')}
      aria-label="Save or load model selections"
      aria-expanded={showDropdown}
      aria-controls={savedSelectionsPanelId}
      data-testid="saved-selections-trigger"
      onClick={toggleSavedSelectionsDropdown}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
      </svg>
    </button>
  )

  return (
    <div className="saved-selections-container" ref={containerRef}>
      <div className="saved-selections-bookmark-cluster">
        {hideTooltip ? (
          triggerButton
        ) : (
          <StyledTooltip usePortal={tooltipUsePortal} text="Save or load model selections">
            {triggerButton}
          </StyledTooltip>
        )}
        {!defaultSelectionOverridden && defaultSelection ? (
          useModalForTooltips && !isMobileLayout ? (
            <StyledTooltip
              text={defaultSelectionTooltipText}
              modalTitle={SAVED_SELECTION_MODELS_HEADING}
              tooltipHeading={SAVED_SELECTION_MODELS_HEADING}
              className="default-selection-name-tooltip"
            >
              {defaultSelectionName}
            </StyledTooltip>
          ) : hideTooltip || isMobileLayout ? (
            defaultSelectionName
          ) : (
            <StyledTooltip
              usePortal={tooltipUsePortal}
              text={defaultSelectionTooltipText}
              modalTitle={SAVED_SELECTION_MODELS_HEADING}
              tooltipHeading={SAVED_SELECTION_MODELS_HEADING}
              className="default-selection-name-tooltip"
            >
              {defaultSelectionName}
            </StyledTooltip>
          )
        ) : null}
      </div>

      {showDropdown &&
        (() => {
          const dropdownPanel = (
            <div
              id={savedSelectionsPanelId}
              className="saved-selections-dropdown"
              data-testid="saved-selections-dropdown"
            >
              <div className="saved-selections-content">
                <div className="saved-selections-header">
                  <div className="saved-selections-header-title-cluster">
                    <h4>Saved Model Selections</h4>
                    {useModalForTooltips ? (
                      <button
                        type="button"
                        className="saved-selections-header-info"
                        onClick={e => {
                          e.preventDefault()
                          e.stopPropagation()
                          setShowSavedSelectionsInfoModal(true)
                        }}
                        aria-label="Learn about setting a default saved model selection"
                      >
                        <SavedSelectionsHeaderInfoIcon />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="saved-selections-header-info saved-selections-header-info--desktop"
                        aria-label="Learn about setting a default saved model selection"
                        onClick={e => {
                          e.preventDefault()
                          e.stopPropagation()
                          setHeaderInfoTooltip(null)
                          setShowSavedSelectionsInfoModal(true)
                        }}
                        onMouseEnter={e => {
                          const rect = (
                            e.currentTarget as HTMLButtonElement
                          ).getBoundingClientRect()
                          setHeaderInfoTooltip({
                            centerX: rect.left + rect.width / 2,
                            bottomY: window.innerHeight - rect.top + 10,
                          })
                        }}
                        onMouseLeave={() => setHeaderInfoTooltip(null)}
                      >
                        <SavedSelectionsHeaderInfoIcon />
                      </button>
                    )}
                  </div>
                  <span className="saved-selections-count">
                    {savedModelSelections.length} / {maxSavedSelections}
                  </span>
                </div>

                {isInSaveMode ? (
                  <div className="saved-selections-save-form">
                    <input
                      type="text"
                      placeholder="Enter a name for this selection..."
                      value={saveSelectionName}
                      onChange={e => {
                        setSaveSelectionName(e.target.value)
                        setSaveSelectionError(null)
                      }}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          const result = onSaveModelSelection(saveSelectionName)
                          if (result.success) {
                            setSaveSelectionName('')
                            setIsInSaveMode(false)
                            showNotification('Model selection saved successfully!', 'success')
                          } else {
                            setSaveSelectionError(result.error || 'Failed to save selection')
                          }
                        } else if (e.key === 'Escape') {
                          setIsInSaveMode(false)
                          setSaveSelectionName('')
                          setSaveSelectionError(null)
                        }
                      }}
                      autoFocus
                      maxLength={50}
                      className="saved-selections-name-input"
                    />
                    <div className="saved-selections-save-actions">
                      <button
                        type="button"
                        className="saved-selections-save-btn"
                        onClick={() => {
                          const result = onSaveModelSelection(saveSelectionName)
                          if (result.success) {
                            setSaveSelectionName('')
                            setIsInSaveMode(false)
                            showNotification('Model selection saved successfully!', 'success')
                          } else {
                            setSaveSelectionError(result.error || 'Failed to save selection')
                          }
                        }}
                        disabled={!saveSelectionName.trim()}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="saved-selections-cancel-btn"
                        onClick={() => {
                          setIsInSaveMode(false)
                          setSaveSelectionName('')
                          setSaveSelectionError(null)
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                    {saveSelectionError && (
                      <div className="saved-selections-error">{saveSelectionError}</div>
                    )}
                  </div>
                ) : (
                  <SaveCurrentSelectionButton
                    alreadySavedNote={alreadySavedNote}
                    alreadySavedNoteId={alreadySavedNoteId}
                    canSaveMoreSelections={canSaveMoreSelections}
                    isFollowUpMode={isFollowUpMode}
                    maxSavedSelections={maxSavedSelections}
                    saveBlockedForOtherReason={saveBlockedForOtherReason}
                    selectedModels={selectedModels}
                    useModalForTooltips={useModalForTooltips}
                    onOpenDuplicateInfo={() => setDuplicateInfoOpen(true)}
                    onStartSave={() => setIsInSaveMode(true)}
                  />
                )}

                <div className="saved-selections-list-wrapper">
                  <div className="saved-selections-list">
                    {savedModelSelections.length === 0 ? (
                      <div className="saved-selections-empty">
                        No saved selections yet. Save your current model selection to quickly load
                        it later!
                      </div>
                    ) : (
                      savedModelSelections.map(selection => (
                        <SavedSelectionCard
                          key={selection.id}
                          selection={selection}
                          modelsByProvider={modelsByProvider}
                          isFollowUpMode={isFollowUpMode}
                          isDefault={getDefaultSelectionId() === selection.id}
                          onLoad={onLoadModelSelection}
                          onSetDefault={onSetDefaultSelection}
                          onDelete={onDeleteModelSelection}
                          setShowDropdown={setShowDropdown}
                          useModalForTooltips={useModalForTooltips}
                        />
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )
          const container = dropdownContainerRef?.current
          if (container) {
            return createPortal(dropdownPanel, container)
          }
          return dropdownPanel
        })()}
      <DisabledButtonInfoModal
        isOpen={duplicateInfoOpen}
        onClose={() => setDuplicateInfoOpen(false)}
        buttonType="save-selection"
        message={alreadySavedNote ?? ''}
      />
      {showSavedSelectionsInfoModal &&
        createPortal(
          <SavedModelSelectionsInfoModal
            isOpen={showSavedSelectionsInfoModal}
            onClose={() => setShowSavedSelectionsInfoModal(false)}
          />,
          document.body
        )}
      {!useModalForTooltips &&
        headerInfoTooltip &&
        createPortal(
          <div
            className="saved-selections-header-info-tooltip"
            role="tooltip"
            style={{
              left: headerInfoTooltip.centerX,
              bottom: headerInfoTooltip.bottomY,
              transform: 'translateX(-50%)',
            }}
          >
            {SAVED_SELECTIONS_INFO_TOOLTIP}
          </div>,
          document.body
        )}
    </div>
  )
}
