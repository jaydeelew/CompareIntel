import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { DAILY_CREDIT_LIMITS } from '../../config/constants'
import { useCreditWarningManager } from '../useCreditWarningManager'

describe('useCreditWarningManager signed-out copy', () => {
  it('offers a free account without promising more models or history', () => {
    const { result } = renderHook(() => useCreditWarningManager())
    const exhausted = result.current.getCreditWarningMessage('none', 'unregistered', 0)
    const low = result.current.getCreditWarningMessage('low', 'unregistered', 12)

    for (const message of [exhausted, low]) {
      expect(message).toContain(String(DAILY_CREDIT_LIMITS.unregistered))
      expect(message).toContain(String(DAILY_CREDIT_LIMITS.free))
      expect(message).toContain('free-tier models')
      expect(message).toContain('7-day trial of paid models')
      expect(message).not.toContain('more history')
      expect(message).not.toContain('more models')
    }
    expect(low).toContain('12 credits left')
  })

  it('uses the free daily credit constant when a free account is out of credits', () => {
    const { result } = renderHook(() => useCreditWarningManager())
    const message = result.current.getCreditWarningMessage('none', 'free', 0)
    expect(message).toContain(`reset to ${DAILY_CREDIT_LIMITS.free}`)
  })
})
