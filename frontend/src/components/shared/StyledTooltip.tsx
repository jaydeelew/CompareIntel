import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'

import { useResponsive } from '../../hooks'
import { useDelayedHover } from '../../hooks/useDelayedHover'

import '../comparison/DisabledButtonInfoModal.css'

const VIEWPORT_MARGIN_PX = 8

/** Keep tooltip bubble fully inside the viewport; when impossible, center horizontally. */
function clampTooltipCenterX(anchorCenterX: number, tooltipWidth: number): number {
  const half = tooltipWidth / 2
  const vw = window.innerWidth
  const minCenter = VIEWPORT_MARGIN_PX + half
  const maxCenter = vw - VIEWPORT_MARGIN_PX - half
  if (minCenter > maxCenter) {
    return vw / 2
  }
  return Math.max(minCenter, Math.min(maxCenter, anchorCenterX))
}

interface StyledTooltipProps {
  /** Tooltip text shown on hover */
  text: string
  /** Child element(s) to wrap - receives the tooltip on hover */
  children: ReactNode
  /** Optional className for the wrapper */
  className?: string
  /**
   * When true, the tooltip is rendered in `document.body` with fixed positioning so it is not
   * clipped by ancestors with `overflow: hidden` (e.g. the main composer card).
   */
  usePortal?: boolean
  /**
   * Heading for the touch sheet. When omitted, the sheet is titled "Info".
   */
  modalTitle?: string
  /**
   * Heading inside the hover tooltip. Omit to keep a single-line tooltip.
   * Set when the desktop popover should use the same heading as the sheet.
   */
  tooltipHeading?: string
  /**
   * When greater than 0, the desktop bubble waits for a sustained hover.
   * Pointer leave and pointer down cancel a bubble that has not opened yet.
   * Touch sheets ignore this and stay immediate.
   */
  openDelayMs?: number
}

function TooltipMessage({ text }: { text: string }) {
  const lines = text.split('\n')
  if (lines.length === 1) return <span className="tooltip-content-body">{text}</span>
  return (
    <span className="tooltip-content-body">
      {lines.map((line, index) => (
        <span key={index} className="tooltip-content-line">
          {line}
        </span>
      ))}
    </span>
  )
}

function TooltipText({ heading, text }: { heading?: string; text: string }) {
  const title = heading?.trim()
  if (!title) {
    if (!text.includes('\n')) return text
    return <TooltipMessage text={text} />
  }
  return (
    <>
      <span className="tooltip-content-title">{title}</span>
      <TooltipMessage text={text} />
    </>
  )
}

/** Modal fallback for tablet / touch-slate viewports — reuses DisabledButtonInfoModal styling. */
function TooltipModal({
  text,
  title,
  onClose,
}: {
  text: string
  title?: string
  onClose: () => void
}) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const namedTitle = title?.trim() ?? ''
  const heading = namedTitle || 'Info'

  useEffect(() => {
    closeRef.current?.focus()
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handleKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  return createPortal(
    <div
      className="disabled-button-info-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="disabled-button-info-modal" onClick={e => e.stopPropagation()}>
        <div className="disabled-button-info-header">
          <h3 id={titleId} className={namedTitle ? 'disabled-button-info-title' : undefined}>
            {heading}
          </h3>
          <button
            ref={closeRef}
            className="disabled-button-info-close"
            onClick={onClose}
            aria-label={namedTitle ? `Close ${namedTitle}` : 'Close'}
            type="button"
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
          {text.includes('\n') ? (
            <p>
              {text.split('\n').map((line, index) => (
                <span key={index} className="disabled-button-info-line">
                  {line}
                </span>
              ))}
            </p>
          ) : (
            <p>{text}</p>
          )}
        </div>
        <div className="disabled-button-info-footer">
          <button className="disabled-button-info-button" onClick={onClose} type="button">
            Got it
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

export function StyledTooltip({
  text,
  children,
  className = '',
  usePortal = false,
  modalTitle,
  tooltipHeading,
  openDelayMs = 0,
}: StyledTooltipProps) {
  const { useModalForTooltips } = useResponsive()
  const anchorRef = useRef<HTMLSpanElement>(null)
  const tooltipRef = useRef<HTMLSpanElement>(null)
  const [instantOpen, setInstantOpen] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [pos, setPos] = useState<{ x: number; y: number; arrowLeftPx?: number }>({ x: 0, y: 0 })

  const syncPosition = useCallback(() => {
    const el = anchorRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const anchorCenterX = rect.left + rect.width / 2
    let centerX = anchorCenterX
    let arrowLeftPx: number | undefined

    const tooltipEl = tooltipRef.current
    if (tooltipEl) {
      const w = tooltipEl.offsetWidth
      if (w > 0) {
        centerX = clampTooltipCenterX(anchorCenterX, w)
        arrowLeftPx = anchorCenterX - centerX + w / 2
      }
    }

    setPos({ x: centerX, y: rect.top, arrowLeftPx })
  }, [])

  const delayed = openDelayMs > 0
  const {
    open: delayedOpen,
    onPointerEnter,
    onPointerLeave,
    cancelPending,
    showNow,
    hide: hideDelayed,
    isPointerInside,
  } = useDelayedHover(openDelayMs, syncPosition)
  const open = delayed ? delayedOpen : instantOpen

  const show = useCallback(() => {
    syncPosition()
    setInstantOpen(true)
  }, [syncPosition])

  const hide = useCallback(() => {
    setInstantOpen(false)
  }, [])

  useLayoutEffect(() => {
    if (!usePortal || !open) return
    syncPosition()
    const id = requestAnimationFrame(() => syncPosition())
    return () => cancelAnimationFrame(id)
  }, [usePortal, open, syncPosition, text])

  useEffect(() => {
    if (!usePortal || !open) return
    const onViewportChange = () => syncPosition()
    window.addEventListener('scroll', onViewportChange, true)
    window.addEventListener('resize', onViewportChange)
    return () => {
      window.removeEventListener('scroll', onViewportChange, true)
      window.removeEventListener('resize', onViewportChange)
    }
  }, [usePortal, open, syncPosition])

  useEffect(() => {
    if (!usePortal) return
    const root = anchorRef.current
    if (!root) return

    const onFocusIn = () => {
      if (delayed) {
        // A click focuses the control without :focus-visible. Only a keyboard
        // focus should open the bubble immediately.
        if (!root.querySelector(':focus-visible')) return
        showNow()
        return
      }
      setInstantOpen(true)
    }

    const onFocusOut = (e: FocusEvent) => {
      const next = e.relatedTarget as Node | null
      if (next && root.contains(next)) return
      if (delayed) {
        if (isPointerInside()) return
        hideDelayed()
        return
      }
      setInstantOpen(false)
    }

    root.addEventListener('focusin', onFocusIn)
    root.addEventListener('focusout', onFocusOut)
    return () => {
      root.removeEventListener('focusin', onFocusIn)
      root.removeEventListener('focusout', onFocusOut)
    }
  }, [usePortal, delayed, showNow, hideDelayed, isPointerInside])

  if (useModalForTooltips) {
    return (
      <>
        <span
          className={`tooltip ${className}`.trim()}
          onClick={e => {
            e.stopPropagation()
            setModalOpen(true)
          }}
          style={{ cursor: 'pointer' }}
        >
          {children}
        </span>
        {modalOpen && (
          <TooltipModal text={text} title={modalTitle} onClose={() => setModalOpen(false)} />
        )}
      </>
    )
  }

  if (!usePortal) {
    return (
      <span
        className={`tooltip${delayed ? ' tooltip--delayed' : ''}${delayed && open ? ' tooltip--open' : ''} ${className}`.trim()}
        onPointerEnter={delayed ? onPointerEnter : undefined}
        onPointerLeave={delayed ? onPointerLeave : undefined}
        onPointerDown={delayed ? cancelPending : undefined}
      >
        {children}
        <span className="tooltip-content" role="tooltip">
          <TooltipText heading={tooltipHeading} text={text} />
        </span>
      </span>
    )
  }

  return (
    <>
      <span
        ref={anchorRef}
        className={`tooltip tooltip--portal-anchor ${className}`.trim()}
        onMouseEnter={delayed ? undefined : show}
        onMouseLeave={delayed ? undefined : hide}
        onPointerEnter={delayed ? onPointerEnter : undefined}
        onPointerLeave={delayed ? onPointerLeave : undefined}
        onPointerDown={delayed ? cancelPending : undefined}
      >
        {children}
      </span>
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <span
            ref={tooltipRef}
            className={`tooltip-content tooltip-content--portaled ${className}`.trim()}
            role="tooltip"
            style={
              {
                left: pos.x,
                top: pos.y,
                ...(pos.arrowLeftPx != null
                  ? { '--tooltip-arrow-left': `${pos.arrowLeftPx}px` }
                  : {}),
              } as CSSProperties
            }
            onMouseLeave={delayed ? hideDelayed : hide}
          >
            <TooltipText heading={tooltipHeading} text={text} />
          </span>,
          document.body
        )}
    </>
  )
}
