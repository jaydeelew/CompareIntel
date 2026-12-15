/**
 * Shows the one-shot success toast after account deletion reloads the signed-out home page.
 */

import { useEffect } from 'react'

import { consumeAccountDeletedNotice } from '../../utils/accountDeletion'
import { showNotification } from '../../utils/error'

export function AccountDeletedNotice() {
  useEffect(() => {
    const message = consumeAccountDeletedNotice()
    if (message) showNotification(message, 'success')
  }, [])

  return null
}
