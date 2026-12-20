/**
 * The success toast is queued before logout navigates home, then shown once.
 */

import { render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import {
  ACCOUNT_DELETED_NOTICE_KEY,
  ACCOUNT_DELETED_NOTICE_MESSAGE,
} from '../../../utils/accountDeletion'
import { AccountDeletedNotice } from '../AccountDeletedNotice'

describe('AccountDeletedNotice', () => {
  afterEach(() => {
    sessionStorage.clear()
    document.querySelectorAll('[data-notification="true"]').forEach(node => node.remove())
  })

  it('shows the queued success toast on the next page load and does not repeat it', () => {
    sessionStorage.setItem(ACCOUNT_DELETED_NOTICE_KEY, ACCOUNT_DELETED_NOTICE_MESSAGE)

    const { unmount } = render(<AccountDeletedNotice />)

    expect(document.body).toHaveTextContent(ACCOUNT_DELETED_NOTICE_MESSAGE)
    expect(sessionStorage.getItem(ACCOUNT_DELETED_NOTICE_KEY)).toBeNull()

    unmount()
    document.querySelectorAll('[data-notification="true"]').forEach(node => node.remove())

    render(<AccountDeletedNotice />)
    expect(document.querySelector('[data-notification="true"]')).not.toBeInTheDocument()
  })

  it('shows nothing when no deletion notice is queued', () => {
    render(<AccountDeletedNotice />)
    expect(document.querySelector('[data-notification="true"]')).not.toBeInTheDocument()
  })
})
