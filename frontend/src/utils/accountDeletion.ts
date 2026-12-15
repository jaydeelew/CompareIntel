/**
 * Shared copy and checks for self-serve account deletion.
 * The notice is stored until the next page load because logout navigates away.
 */

import { ApiError } from '../services/api/errors'

export const ACCOUNT_DELETED_NOTICE_KEY = 'compareintel.account-deleted-notice'

export const ACCOUNT_DELETED_NOTICE_MESSAGE = 'Your account has been deleted.'

export const CANCEL_PAID_PLAN_MESSAGE = 'Cancel your paid plan before deleting your account.'

/** Same paid tiers as backend ``spend_cap.PAID_TIERS`` / the upgrade UI. */
const PAID_SUBSCRIPTION_TIERS = new Set(['starter', 'starter_plus', 'pro', 'pro_plus'])

const BILLING_BLOCK_STATUSES = new Set(['active', 'trialing'])

export interface AccountDeletionBilling {
  subscriptionTier?: string | null
  subscriptionStatus?: string | null
  stripeSubscriptionId?: string | null
  overageEnabled?: boolean | null
}

/**
 * Mirror of the delete-account billing guard. Used to warn before the request.
 * The backend remains the authority and answers 409 when this is true.
 */
export function isAccountDeletionBlockedByBilling(
  billing: AccountDeletionBilling | null | undefined
): boolean {
  if (!billing) return false
  if (billing.overageEnabled) return true
  const subscriptionId = (billing.stripeSubscriptionId || '').trim()
  if (!subscriptionId) return false
  const subscriptionStatus = (billing.subscriptionStatus || '').trim().toLowerCase()
  if (!BILLING_BLOCK_STATUSES.has(subscriptionStatus)) return false
  const tier = (billing.subscriptionTier || 'free').trim().toLowerCase()
  return PAID_SUBSCRIPTION_TIERS.has(tier) || subscriptionStatus === 'trialing'
}

const VERIFY_EMAIL_MESSAGE =
  'Verify your email before deleting your account. Check your inbox for the verification message, then try again. If you need help, email support@compareintel.com.'

const GENERIC_DELETE_ERROR =
  'Could not delete your account. Please try again, or email support@compareintel.com.'

export function queueAccountDeletedNotice(): void {
  sessionStorage.setItem(ACCOUNT_DELETED_NOTICE_KEY, ACCOUNT_DELETED_NOTICE_MESSAGE)
}

export function consumeAccountDeletedNotice(): string | null {
  const message = sessionStorage.getItem(ACCOUNT_DELETED_NOTICE_KEY)
  if (!message) return null
  sessionStorage.removeItem(ACCOUNT_DELETED_NOTICE_KEY)
  return message
}

/** DELETE (exact) or the signed-in email, ignoring surrounding space and email case. */
export function isDeleteAccountConfirmed(value: string, email: string): boolean {
  const typed = value.trim()
  if (typed === 'DELETE') return true
  const normalizedEmail = email.trim().toLowerCase()
  return normalizedEmail.length > 0 && typed.toLowerCase() === normalizedEmail
}

export function deleteAccountErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 403) {
    const detail = error.message.toLowerCase()
    if (detail.includes('verif') || detail.includes('email verification')) {
      return VERIFY_EMAIL_MESSAGE
    }
  }
  if (error instanceof ApiError && error.status === 409) {
    return error.message.trim() || CANCEL_PAID_PLAN_MESSAGE
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message
  }
  return GENERIC_DELETE_ERROR
}
