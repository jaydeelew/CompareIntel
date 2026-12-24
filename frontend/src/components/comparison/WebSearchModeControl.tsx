/**
 * Composer web search control: a circular globe button plus a 3-option picker.
 * Desktop opens a popover. Touch / modal-tooltip layouts open a bottom sheet.
 */

import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import type { WebSearchMode } from '../../types/webSearch'

import './DisabledButtonInfoModal.css'
import { swallowFollowThroughTap } from './actionTooltipGestureGuard'

const SHEET_HISTORY_KEY = 'ciWebSearchModeSheet'
let programmaticHistoryPops = 0

function dropSheetHistoryEntry() {
  programmaticHistoryPops += 1
  window.addEventListener(
    'popstate',
    () => {
      queueMicrotask(() => {
        if (programmaticHistoryPops > 0) programmaticHistoryPops -= 1
      })
    },
    { once: true }
  )
  window.history.back()
}

const WEB_SEARCH_MODE_OPTIONS: Array<{
  mode: WebSearchMode
  label: string
  description: string
}> = [
  {
    mode: 'auto',
    label: 'Auto',
    description:
      'Searches the web automatically when current info helps; skips search for coding, writing, or math.',
  },
  {
    mode: 'always_on',
    label: 'Always On',
    description:
      'Forces every selected text model to search first for guaranteed sources and citations.',
  },
  {
    mode: 'off',
    label: 'Off',
    description:
      'Answers strictly from model knowledge — fastest and keeps prompts off search engines.',
  },
]

export interface WebSearchModeControlProps {
  mode: WebSearchMode
  onChange: (mode: WebSearchMode) => void
  disabled?: boolean
  locked?: boolean
  inactive?: boolean
  mirror?: boolean
  ariaLabel: string
  onDisabledTap?: () => void
  useSheet?: boolean
  isTouchDevice?: boolean
}

function WebSearchGlobeIcon({ includeTestId }: { includeTestId: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ width: '20px', height: '20px', display: 'block' }}
      data-testid={includeTestId ? 'web-search-globe-icon' : undefined}
      aria-hidden
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <path
        d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ModeOptionList({
  mode,
  labelledBy,
  optionRefs,
  onSelect,
  mirror,
}: {
  mode: WebSearchMode
  labelledBy: string
  optionRefs: React.MutableRefObject<Array<HTMLButtonElement | null>>
  onSelect: (mode: WebSearchMode) => void
  mirror: boolean
}) {
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="web-search-mode-picker-list">
      {WEB_SEARCH_MODE_OPTIONS.map((option, index) => {
        const selected = mode === option.mode
        return (
          <button
            key={option.mode}
            ref={node => {
              optionRefs.current[index] = node
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            data-testid={mirror ? undefined : `web-search-mode-${option.mode}`}
            className={`web-search-mode-picker-option${selected ? ' active' : ''}`}
            onClick={() => onSelect(option.mode)}
          >
            <span className="web-search-mode-picker-copy">
              <span className="web-search-mode-picker-label">{option.label}</span>
              <span className="web-search-mode-picker-description">{option.description}</span>
            </span>
            <span className="web-search-mode-picker-check" aria-hidden="true">
              {selected ? '✓' : ''}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export const WebSearchModeControl: React.FC<WebSearchModeControlProps> = ({
  mode,
  onChange,
  disabled = false,
  locked = false,
  inactive = false,
  mirror = false,
  ariaLabel,
  onDisabledTap,
  useSheet = false,
  isTouchDevice = false,
}) => {
  const blocked = disabled || locked || inactive
  const nativeDisabled = blocked && !locked && !isTouchDevice
  const highlighted = mode !== 'off'
  const buttonRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const [open, setOpen] = useState(false)
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({})
  const titleId = useId()
  const menuId = useId()

  const closePicker = useCallback((restoreFocus = true) => {
    setOpen(false)
    if (restoreFocus) buttonRef.current?.focus({ preventScroll: true })
  }, [])

  const selectMode = useCallback(
    (next: WebSearchMode) => {
      if (next !== mode) onChange(next)
      closePicker()
      if (useSheet) swallowFollowThroughTap()
    },
    [closePicker, mode, onChange, useSheet]
  )

  const placePopover = useCallback(() => {
    const button = buttonRef.current
    if (!button) return
    const rect = button.getBoundingClientRect()
    const width = Math.min(320, window.innerWidth - 16)
    const left = Math.min(
      Math.max(8, rect.left + rect.width / 2 - width / 2),
      window.innerWidth - width - 8
    )
    const measuredHeight = popoverRef.current?.offsetHeight ?? 0
    const height = measuredHeight > 0 ? measuredHeight : 312
    const openAbove = rect.top >= height + 12
    const unclampedTop = openAbove ? rect.top - height - 8 : rect.bottom + 8
    const top = Math.min(Math.max(8, unclampedTop), window.innerHeight - height - 8)
    setPopoverStyle({
      position: 'fixed',
      top,
      left,
      width,
    })
  }, [])

  useLayoutEffect(() => {
    if (!open || useSheet) return
    placePopover()
  }, [open, placePopover, useSheet])

  useEffect(() => {
    if (!open) return

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closePicker()
        return
      }
      if (useSheet) return
      const options = optionRefs.current.filter(Boolean) as HTMLButtonElement[]
      if (options.length === 0) return
      const currentIndex = options.findIndex(option => option === document.activeElement)
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const delta = event.key === 'ArrowDown' ? 1 : -1
        const nextIndex =
          currentIndex < 0 ? 0 : (currentIndex + delta + options.length) % options.length
        options[nextIndex]?.focus({ preventScroll: true })
      } else if (event.key === 'Home') {
        event.preventDefault()
        options[0]?.focus({ preventScroll: true })
      } else if (event.key === 'End') {
        event.preventDefault()
        options[options.length - 1]?.focus({ preventScroll: true })
      }
    }

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (buttonRef.current?.contains(target)) return
      if (popoverRef.current?.contains(target)) return
      closePicker(false)
    }

    const onReposition = () => {
      if (!useSheet) placePopover()
    }

    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('resize', onReposition)
    window.addEventListener('scroll', onReposition, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('resize', onReposition)
      window.removeEventListener('scroll', onReposition, true)
    }
  }, [closePicker, open, placePopover, useSheet])

  useEffect(() => {
    if (!open) return
    const selectedIndex = WEB_SEARCH_MODE_OPTIONS.findIndex(option => option.mode === mode)
    optionRefs.current[selectedIndex >= 0 ? selectedIndex : 0]?.focus({ preventScroll: true })
  }, [mode, open])

  useEffect(() => {
    if (!open || !useSheet) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const token = `web-search:${Math.random().toString(36).slice(2)}`
    try {
      const prior = window.history.state
      const priorRecord =
        prior && typeof prior === 'object' ? (prior as Record<string, unknown>) : {}
      window.history.pushState({ ...priorRecord, [SHEET_HISTORY_KEY]: token }, '')
    } catch {
      // Embedded browsers can reject pushState. Back then leaves the page as usual.
    }
    const onPopState = () => {
      if (programmaticHistoryPops > 0) return
      closePicker(false)
    }
    window.addEventListener('popstate', onPopState)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('popstate', onPopState)
      const state = window.history.state as Record<string, unknown> | null
      if (state?.[SHEET_HISTORY_KEY] === token) {
        dropSheetHistoryEntry()
      }
    }
  }, [closePicker, open, useSheet])

  const handleButtonClick = () => {
    if (blocked) {
      onDisabledTap?.()
      return
    }
    if (!open && !useSheet) placePopover()
    setOpen(current => !current)
  }

  const buttonClassName = [
    'textarea-icon-button',
    'web-search-button',
    highlighted ? 'active' : '',
    mode === 'auto' ? 'web-search-button--auto' : '',
    locked ? 'web-search-locked' : '',
    blocked && isTouchDevice ? 'touch-disabled' : '',
    inactive ? 'web-search-button--inactive' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const picker =
    open && !blocked
      ? createPortal(
          useSheet ? (
            <div
              className="disabled-button-info-overlay web-search-mode-sheet-overlay"
              role="presentation"
              onClick={event => {
                if (event.target === event.currentTarget) closePicker()
              }}
            >
              <div
                ref={popoverRef}
                className="disabled-button-info-modal web-search-mode-sheet"
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                id={menuId}
                data-testid={mirror ? undefined : 'web-search-mode-picker'}
                onClick={event => event.stopPropagation()}
              >
                <div className="disabled-button-info-header">
                  <h3 id={titleId}>Web search</h3>
                  <button
                    className="disabled-button-info-close"
                    type="button"
                    aria-label="Close"
                    onClick={() => closePicker()}
                  >
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>
                <div className="disabled-button-info-content">
                  <ModeOptionList
                    mode={mode}
                    labelledBy={titleId}
                    optionRefs={optionRefs}
                    onSelect={selectMode}
                    mirror={mirror}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div
              ref={popoverRef}
              className="web-search-mode-popover"
              role="dialog"
              aria-modal="false"
              aria-labelledby={titleId}
              id={menuId}
              data-testid={mirror ? undefined : 'web-search-mode-picker'}
              style={popoverStyle}
            >
              <p id={titleId} className="web-search-mode-popover-title">
                Web search
              </p>
              <ModeOptionList
                mode={mode}
                labelledBy={titleId}
                optionRefs={optionRefs}
                onSelect={selectMode}
                mirror={mirror}
              />
            </div>
          ),
          document.body
        )
      : null

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={buttonClassName}
        data-testid={mirror ? undefined : 'web-search-button'}
        data-mode={mode}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-disabled={blocked}
        disabled={nativeDisabled}
        onClick={handleButtonClick}
      >
        <WebSearchGlobeIcon includeTestId={!mirror} />
        {mode === 'auto' ? (
          <span
            className="web-search-auto-badge"
            data-testid={mirror ? undefined : 'web-search-auto-badge'}
            aria-hidden="true"
          >
            A
          </span>
        ) : null}
      </button>
      {picker}
    </>
  )
}
