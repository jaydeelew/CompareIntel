/**
 * Dismissible microphone help. Replaces the old one-line toast, which told
 * every browser to use an address-bar icon the installed app does not have.
 */

import React, { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { listPlatformRecoveryGuides, type MicGuide } from '../../utils/micPermissionGuide'

import './MicPermissionPanel.css'

interface MicPermissionPanelProps {
  guide: MicGuide
  busy?: boolean
  onDismiss: () => void
  onRetry: () => void
}

export const MicPermissionPanel: React.FC<MicPermissionPanelProps> = ({
  guide,
  busy = false,
  onDismiss,
  onRetry,
}) => {
  const titleId = useId()
  const summaryId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const [showOtherDevices, setShowOtherDevices] = useState(false)

  useEffect(() => {
    panelRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDismiss()
    }
    document.addEventListener('keydown', onKeyDown)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [onDismiss])

  // An http page cannot become https without a reload, which closes this sheet.
  const showRetry = guide.kind !== 'insecure'

  const otherDevices = listPlatformRecoveryGuides().map(item => {
    if (guide.kind === 'denied' && item.platform === guide.platform) {
      return { ...item, steps: guide.steps, platformLabel: guide.platformLabel }
    }
    return item
  })

  return createPortal(
    <div className="mic-permission-overlay" onClick={onDismiss}>
      <div
        ref={panelRef}
        className="mic-permission-panel"
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={summaryId}
        aria-busy={busy}
        data-testid="mic-permission-panel"
        onClick={event => event.stopPropagation()}
      >
        <div className="mic-permission-header">
          <h2 id={titleId}>{guide.title}</h2>
          <button
            type="button"
            className="mic-permission-close"
            onClick={onDismiss}
            aria-label="Dismiss"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>

        <div className="mic-permission-body">
          <p id={summaryId}>{guide.summary}</p>
          <ol className="mic-permission-steps">
            {guide.steps.map((step, index) => (
              <li key={`${index}-${step}`}>{step}</li>
            ))}
          </ol>

          {guide.showOtherDevices && (
            <div className="mic-permission-other">
              <button
                type="button"
                className="mic-permission-expander"
                aria-expanded={showOtherDevices}
                onClick={() => setShowOtherDevices(open => !open)}
              >
                {showOtherDevices
                  ? 'Hide steps for another device'
                  : 'Show steps for another device'}
              </button>
              {showOtherDevices && (
                <div className="mic-permission-other-list">
                  {otherDevices.map(item => (
                    <section key={item.platform}>
                      <h3>
                        {item.platformLabel}
                        {item.platform === guide.platform ? ' (this device)' : ''}
                      </h3>
                      <ol>
                        {item.steps.map((step, index) => (
                          <li key={`${item.platform}-${index}`}>{step}</li>
                        ))}
                      </ol>
                    </section>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="mic-permission-actions">
          {showRetry && (
            <button
              type="button"
              className="mic-permission-retry"
              onClick={onRetry}
              disabled={busy}
            >
              {busy ? 'Checking…' : 'Try again'}
            </button>
          )}
          <button type="button" className="mic-permission-dismiss" onClick={onDismiss}>
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
