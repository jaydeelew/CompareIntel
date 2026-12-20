import type { CreditBalance } from '../../services/creditService'

interface CreditWarningBannerProps {
  message: string | null
  messageRef: React.RefObject<HTMLDivElement | null>
  isDismissible: boolean
  creditBalance: CreditBalance | null
  onDismiss: () => void
}

export function CreditWarningBanner({
  message,
  messageRef,
  isDismissible,
  creditBalance,
  onDismiss,
}: CreditWarningBannerProps) {
  if (!message) {
    return null
  }

  return (
    <div className="error-message" ref={messageRef as React.RefObject<HTMLDivElement | null>}>
      <span>⚠️ {message}</span>
      <div className="credit-warning-actions">
        {isDismissible && creditBalance && (
          <button className="dismiss-warning-button" onClick={onDismiss} title="Dismiss warning">
            Dismiss
          </button>
        )}
      </div>
    </div>
  )
}
