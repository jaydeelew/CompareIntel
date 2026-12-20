/**
 * Danger-zone control that permanently deletes the signed-in account.
 * Confirmation requires typing DELETE or the account email.
 */

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'

import { useAuth } from '../../contexts/AuthContext'
import { ApiError } from '../../services/api/errors'
import { deleteAccount } from '../../services/authService'
import { createBillingPortalSession } from '../../services/billingService'
import {
  type AccountDeletionBilling,
  accountDeletionCancelsPaidBilling,
  deleteAccountErrorMessage,
  isDeleteAccountConfirmed,
  queueAccountDeletedNotice,
} from '../../utils/accountDeletion'
import logger from '../../utils/logger'

interface DeleteAccountControlProps {
  email: string
  billing?: AccountDeletionBilling
  /** True when Settings can open the Stripe Customer Portal for this user. */
  canManageBilling?: boolean
}

export function DeleteAccountControl({
  email,
  billing,
  canManageBilling = false,
}: DeleteAccountControlProps) {
  const { logout } = useAuth()
  const [open, setOpen] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [portalBusy, setPortalBusy] = useState(false)
  const isDeletingRef = useRef(false)
  const cancelsPaidBilling = accountDeletionCancelsPaidBilling(billing)
  const showManageBilling = canManageBilling && cancelsPaidBilling

  const canConfirm = isDeleteAccountConfirmed(confirmation, email)

  const closeDialog = useCallback(() => {
    if (isDeletingRef.current) return
    setOpen(false)
    setConfirmation('')
    setError(null)
    setPortalBusy(false)
  }, [])

  const openDialog = () => {
    setConfirmation('')
    setError(null)
    setOpen(true)
  }

  const openBillingPortal = async () => {
    if (portalBusy || isDeletingRef.current) return
    setPortalBusy(true)
    try {
      const url = await createBillingPortalSession()
      window.location.assign(url)
    } catch (err: unknown) {
      logger.error('Failed to open billing portal from account deletion:', err)
      const message =
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'Billing portal could not be opened.'
      setError(message.trim() || 'Billing portal could not be opened.')
    } finally {
      setPortalBusy(false)
    }
  }

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      closeDialog()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, closeDialog])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!canConfirm || isDeletingRef.current) return

    isDeletingRef.current = true
    setIsDeleting(true)
    setError(null)
    try {
      await deleteAccount()
      queueAccountDeletedNotice()
      setOpen(false)
      await logout()
    } catch (err: unknown) {
      logger.error('Failed to delete account:', err)
      setError(deleteAccountErrorMessage(err))
      isDeletingRef.current = false
      setIsDeleting(false)
    }
  }

  return (
    <>
      <div className="settings-item">
        <div className="settings-item-info">
          <span className="settings-label">Delete account</span>
          <p className="settings-description">
            Permanently delete your account, saved conversations, and settings. This cannot be
            undone.
          </p>
        </div>
        <button
          type="button"
          className="settings-delete-btn settings-delete-account-trigger"
          onClick={openDialog}
          data-testid="delete-account-button"
        >
          Delete account
        </button>
      </div>

      {open &&
        createPortal(
          <div
            className="modal-overlay delete-account-overlay"
            data-testid="delete-account-backdrop"
            onClick={closeDialog}
          >
            <div
              className="modal-content delete-account-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-account-title"
              aria-describedby="delete-account-description"
              data-testid="delete-account-dialog"
              onClick={event => event.stopPropagation()}
            >
              <button
                type="button"
                className="modal-close"
                onClick={closeDialog}
                aria-label="Close"
                disabled={isDeleting}
              >
                ×
              </button>
              <h2 id="delete-account-title" className="modal-title">
                Delete account
              </h2>
              <div id="delete-account-description">
                <p className="delete-account-lead">
                  This permanently deletes the account for <strong>{email}</strong>. This cannot be
                  undone.
                </p>
                <p className="delete-account-note">What is removed:</p>
                <ul className="delete-account-list">
                  <li>Your sign-in and account credentials</li>
                  <li>Saved comparison conversations</li>
                  <li>Model presets and settings</li>
                </ul>
                <p className="delete-account-note">
                  Prompts already sent to AI providers may still be kept under those providers&apos;
                  policies. If you need help instead, email{' '}
                  <a href="mailto:support@compareintel.com">support@compareintel.com</a>.
                </p>
                {cancelsPaidBilling ? (
                  <div
                    className="delete-account-billing-warning"
                    data-testid="delete-account-billing-warning"
                  >
                    <p>Deleting your account cancels your Stripe subscription immediately.</p>
                    <p>The rest of the billing period is forfeited, with no prorated refund.</p>
                    <p>
                      Downgrading to the free plan instead keeps your current plan active until the
                      end of the billing period.
                    </p>
                    <p>
                      Pay-as-you-go is turned off. Overage you have already used is billed on that
                      cancellation. CompareIntel does not issue a refund or credit.
                    </p>
                    {showManageBilling ? (
                      <button
                        type="button"
                        className="modal-button-primary delete-account-manage-billing"
                        onClick={() => void openBillingPortal()}
                        disabled={portalBusy || isDeleting}
                        data-testid="delete-account-manage-billing"
                      >
                        {portalBusy ? 'Opening…' : 'Manage billing'}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <form onSubmit={event => void handleSubmit(event)}>
                <label className="delete-account-label" htmlFor="delete-account-confirm">
                  Type DELETE or your email address to confirm
                </label>
                <input
                  id="delete-account-confirm"
                  className="delete-account-input"
                  type="text"
                  value={confirmation}
                  onChange={event => setConfirmation(event.target.value)}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  disabled={isDeleting}
                  data-testid="delete-account-confirm-input"
                />
                {error ? (
                  <div
                    className="settings-message settings-error delete-account-error"
                    role="alert"
                  >
                    {error}
                  </div>
                ) : null}
                <div className="delete-account-actions">
                  <button
                    type="button"
                    className="settings-delete-btn cancel"
                    onClick={closeDialog}
                    disabled={isDeleting}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="settings-delete-btn confirm"
                    disabled={!canConfirm || isDeleting}
                    data-testid="delete-account-submit"
                  >
                    {isDeleting ? 'Deleting...' : 'Permanently delete account'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
