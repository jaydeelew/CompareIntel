/**
 * Self-serve account deletion: open the confirmation, cancel it, keep the
 * destructive action disabled until the user types DELETE or their email,
 * clear auth on success, and show errors (including unverified email).
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '../../../services/api/errors'
import {
  ACCOUNT_DELETED_NOTICE_KEY,
  ACCOUNT_DELETED_NOTICE_MESSAGE,
} from '../../../utils/accountDeletion'
import { DeleteAccountControl } from '../DeleteAccountControl'

const EMAIL = 'person@example.com'

const mockLogout = vi.hoisted(() => vi.fn())
const mockDeleteAccount = vi.hoisted(() => vi.fn())
const mockCreateBillingPortalSession = vi.hoisted(() => vi.fn())

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ logout: mockLogout }),
}))

vi.mock('../../../services/authService', () => ({
  deleteAccount: () => mockDeleteAccount(),
}))

vi.mock('../../../services/billingService', () => ({
  createBillingPortalSession: () => mockCreateBillingPortalSession(),
}))

function renderControl(props: Partial<ComponentProps<typeof DeleteAccountControl>> = {}) {
  return render(<DeleteAccountControl email={EMAIL} {...props} />)
}

async function openDialog() {
  const user = userEvent.setup()
  renderControl()
  await user.click(screen.getByTestId('delete-account-button'))
  expect(screen.getByRole('dialog', { name: 'Delete account' })).toBeInTheDocument()
  return user
}

describe('DeleteAccountControl', () => {
  beforeEach(() => {
    mockLogout.mockReset()
    mockLogout.mockResolvedValue(undefined)
    mockDeleteAccount.mockReset()
    mockCreateBillingPortalSession.mockReset()
    sessionStorage.clear()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('opens a confirmation that explains permanent deletion before calling the API', async () => {
    await openDialog()

    expect(screen.getByText(/this permanently deletes the account for/i)).toBeInTheDocument()
    expect(screen.getByText(EMAIL)).toBeInTheDocument()
    expect(screen.getByText('Your sign-in and account credentials')).toBeInTheDocument()
    expect(screen.getByText('Saved comparison conversations')).toBeInTheDocument()
    expect(screen.getByText('Model presets and settings')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'support@compareintel.com' })).toHaveAttribute(
      'href',
      'mailto:support@compareintel.com'
    )
    expect(screen.queryByTestId('delete-account-billing-warning')).not.toBeInTheDocument()
    expect(screen.queryByTestId('delete-account-manage-billing')).not.toBeInTheDocument()
    expect(screen.queryByText(/forfeited/i)).not.toBeInTheDocument()
    expect(mockDeleteAccount).not.toHaveBeenCalled()
  })

  it('a click inside the dialog does not dismiss it', async () => {
    const user = await openDialog()

    await user.click(screen.getByRole('heading', { name: 'Delete account' }))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(mockDeleteAccount).not.toHaveBeenCalled()
  })

  it('Cancel closes the dialog without deleting', async () => {
    const user = await openDialog()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mockDeleteAccount).not.toHaveBeenCalled()
    expect(mockLogout).not.toHaveBeenCalled()
  })

  it('the close button dismisses the dialog without deleting', async () => {
    const user = await openDialog()

    await user.click(screen.getByRole('button', { name: 'Close' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mockDeleteAccount).not.toHaveBeenCalled()
  })

  it('Escape dismisses the dialog without deleting', async () => {
    const user = await openDialog()

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mockDeleteAccount).not.toHaveBeenCalled()
  })

  it('a backdrop click dismisses the dialog without deleting', async () => {
    await openDialog()

    fireEvent.click(screen.getByTestId('delete-account-backdrop'))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mockDeleteAccount).not.toHaveBeenCalled()
  })

  it('keeps the destructive button disabled until DELETE or the email is typed', async () => {
    const user = await openDialog()
    const submit = screen.getByTestId('delete-account-submit')
    const input = screen.getByLabelText(/type delete or your email address to confirm/i)

    expect(submit).toBeDisabled()

    await user.type(input, 'delete')
    expect(submit).toBeDisabled()

    await user.clear(input)
    await user.type(input, 'DELET')
    expect(submit).toBeDisabled()

    await user.clear(input)
    await user.type(input, '  DELETE  ')
    expect(submit).toBeEnabled()

    await user.clear(input)
    await user.type(input, 'Person@Example.com')
    expect(submit).toBeEnabled()

    expect(mockDeleteAccount).not.toHaveBeenCalled()
  })

  it('success queues the signed-out notice, clears auth the way logout does, and closes the dialog', async () => {
    mockDeleteAccount.mockResolvedValue({ message: 'Account deleted successfully' })
    const user = await openDialog()

    await user.type(
      screen.getByLabelText(/type delete or your email address to confirm/i),
      'DELETE'
    )
    await user.click(screen.getByTestId('delete-account-submit'))

    await waitFor(() => {
      expect(mockDeleteAccount).toHaveBeenCalledOnce()
      expect(mockLogout).toHaveBeenCalledOnce()
    })
    expect(mockDeleteAccount.mock.invocationCallOrder[0]).toBeLessThan(
      mockLogout.mock.invocationCallOrder[0]
    )
    expect(sessionStorage.getItem(ACCOUNT_DELETED_NOTICE_KEY)).toBe(ACCOUNT_DELETED_NOTICE_MESSAGE)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the API error and leaves the user signed in when deletion fails', async () => {
    mockDeleteAccount.mockRejectedValue(new ApiError('Database unavailable', 500, 'Server Error'))
    const user = await openDialog()

    await user.type(
      screen.getByLabelText(/type delete or your email address to confirm/i),
      'DELETE'
    )
    await user.click(screen.getByTestId('delete-account-submit'))

    expect(await screen.findByRole('alert')).toHaveTextContent('Database unavailable')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(mockLogout).not.toHaveBeenCalled()
    expect(sessionStorage.getItem(ACCOUNT_DELETED_NOTICE_KEY)).toBeNull()
  })

  it('tells an unverified user to verify their email when the backend rejects deletion', async () => {
    mockDeleteAccount.mockRejectedValue(
      new ApiError('Email verification required', 403, 'Forbidden')
    )
    const user = await openDialog()

    await user.type(screen.getByLabelText(/type delete or your email address to confirm/i), EMAIL)
    await user.click(screen.getByTestId('delete-account-submit'))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /verify your email before deleting your account/i
    )
    expect(screen.getByRole('alert')).toHaveTextContent('support@compareintel.com')
    expect(mockLogout).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('tells a paying user that deletion cancels Stripe immediately and offers Manage billing', async () => {
    renderControl({
      canManageBilling: true,
      billing: {
        subscriptionTier: 'pro',
        subscriptionStatus: 'active',
        stripeSubscriptionId: 'sub_paid',
        overageEnabled: false,
      },
    })
    const user = userEvent.setup()
    await user.click(screen.getByTestId('delete-account-button'))

    const warning = screen.getByTestId('delete-account-billing-warning')
    expect(warning).toHaveTextContent(
      'Deleting your account cancels your Stripe subscription immediately.'
    )
    expect(warning).toHaveTextContent(
      'The rest of the billing period is forfeited, with no prorated refund.'
    )
    expect(warning).toHaveTextContent(
      'Downgrading to the free plan instead keeps your current plan active until the end of the billing period.'
    )
    expect(screen.getByTestId('delete-account-manage-billing')).toBeEnabled()
    expect(screen.getByLabelText(/type delete or your email address to confirm/i)).toBeEnabled()
    expect(mockDeleteAccount).not.toHaveBeenCalled()
  })

  it('opens Manage billing from the paying-user dialog without deleting', async () => {
    mockCreateBillingPortalSession.mockResolvedValue('https://billing.stripe.com/p/session_test')
    const assign = vi.fn()
    const originalLocation = window.location
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { assign, href: originalLocation.href },
    })

    try {
      renderControl({
        canManageBilling: true,
        billing: {
          subscriptionTier: 'starter',
          subscriptionStatus: 'trialing',
          stripeSubscriptionId: 'sub_trial',
        },
      })
      const user = userEvent.setup()
      await user.click(screen.getByTestId('delete-account-button'))
      await user.click(screen.getByTestId('delete-account-manage-billing'))
      await waitFor(() => {
        expect(mockCreateBillingPortalSession).toHaveBeenCalledOnce()
      })
      expect(assign).toHaveBeenCalledWith('https://billing.stripe.com/p/session_test')
      expect(mockDeleteAccount).not.toHaveBeenCalled()
      expect(mockLogout).not.toHaveBeenCalled()
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    } finally {
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      })
    }
  })

  it('shows a Stripe failure and leaves the user signed in', async () => {
    mockDeleteAccount.mockRejectedValue(
      new ApiError(
        'We could not cancel your Stripe subscription, so your account was not deleted. You may still be charged. Please try again, or email support@compareintel.com.',
        502,
        'Bad Gateway'
      )
    )
    renderControl({
      canManageBilling: true,
      billing: {
        subscriptionTier: 'pro',
        subscriptionStatus: 'active',
        stripeSubscriptionId: 'sub_paid',
        overageEnabled: true,
      },
    })
    const user = userEvent.setup()
    await user.click(screen.getByTestId('delete-account-button'))
    await user.type(
      screen.getByLabelText(/type delete or your email address to confirm/i),
      'DELETE'
    )
    await user.click(screen.getByTestId('delete-account-submit'))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /could not cancel your Stripe subscription/i
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(mockLogout).not.toHaveBeenCalled()
    expect(sessionStorage.getItem(ACCOUNT_DELETED_NOTICE_KEY)).toBeNull()
  })
})
