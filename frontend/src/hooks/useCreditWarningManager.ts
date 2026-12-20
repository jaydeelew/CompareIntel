import { useCallback, useEffect, useRef, useState } from 'react'

import { DAILY_CREDIT_LIMITS, OVERAGE_USD_PER_CREDIT } from '../config/constants'
import { formatCreditsResetAtPhrase } from '../utils/date'

type CreditWarningType = 'low' | 'insufficient' | 'none' | 'overage_active' | 'overage_cap_hit'

/**
 * Signed-out users and free accounts share the same models-per-comparison and
 * history caps. A free account adds daily credits, free-tier models, and a trial.
 */
function unregisteredFreeAccountOffer(): string {
  return (
    `Credits will reset to ${DAILY_CREDIT_LIMITS.unregistered} tomorrow, or sign up for a free ` +
    `account to get ${DAILY_CREDIT_LIMITS.free} daily credits, access to free-tier models, and ` +
    'a 7-day trial of paid models.'
  )
}

export interface OverageContext {
  overage_enabled?: boolean
  overage_credits_used_this_period?: number
  overage_limit_credits?: number | null
}

export function useCreditWarningManager() {
  const [creditWarningMessage, setCreditWarningMessage] = useState<string | null>(null)
  const [creditWarningType, setCreditWarningType] = useState<CreditWarningType>('none')
  const [creditWarningDismissible, setCreditWarningDismissible] = useState(false)
  const creditWarningMessageRef = useRef<HTMLDivElement>(null)
  const prevCreditWarningMessageRef = useRef<string | null>(null)

  const scrollToCenterElement = useCallback((element: HTMLElement | null) => {
    if (!element) return

    setTimeout(() => {
      const elementRect = element.getBoundingClientRect()
      const elementTop = elementRect.top + window.scrollY
      const elementHeight = elementRect.height
      const windowHeight = window.innerHeight

      const scrollPosition = elementTop - windowHeight / 2 + elementHeight / 2

      window.scrollTo({
        top: Math.max(0, scrollPosition),
        behavior: 'smooth',
      })
    }, 100)
  }, [])

  useEffect(() => {
    if (creditWarningMessage && !prevCreditWarningMessageRef.current) {
      scrollToCenterElement(creditWarningMessageRef.current)
    }
    prevCreditWarningMessageRef.current = creditWarningMessage
  }, [creditWarningMessage, scrollToCenterElement])

  const getCreditWarningMessage = useCallback(
    (
      type: CreditWarningType,
      tier: string,
      creditsRemaining: number,
      estimatedCredits?: number,
      creditsResetAt?: string,
      overageCtx?: OverageContext,
      resetShowsUtc?: boolean
    ): string => {
      const useUtc = resetShowsUtc === true
      const resetPhrase = formatCreditsResetAtPhrase(creditsResetAt, { useUtc })
      const waitForReset =
        resetPhrase !== 'N/A'
          ? `or wait until your credits reset ${resetPhrase}.`
          : 'or wait until your credits reset at the start of your next billing period.'
      const isPaid = !['unregistered', 'free'].includes(tier)
      const ov = overageCtx ?? {}

      if (type === 'overage_cap_hit') {
        const used = ov.overage_credits_used_this_period ?? 0
        const cost = (used * OVERAGE_USD_PER_CREDIT).toFixed(2)
        return `You've reached your overage spending limit (${used.toLocaleString()} overage credits, $${cost}). Increase the limit in Settings → Billing & Overages ${waitForReset}`
      }

      if (type === 'overage_active') {
        return `Your monthly pool is exhausted — using overage credits at $${OVERAGE_USD_PER_CREDIT}/credit. Manage limits in Settings → Billing & Overages.`
      }

      if (type === 'none') {
        if (tier === 'unregistered') {
          return `You've run out of credits. ${unregisteredFreeAccountOffer()}`
        } else if (tier === 'free') {
          return `You've run out of credits. Credits will reset to ${DAILY_CREDIT_LIMITS.free} tomorrow. Use Account → Upgrade plan for paid monthly pools.`
        } else if (isPaid && ov.overage_enabled) {
          const capped = ov.overage_limit_credits != null
          const tailing = capped
            ? 'Raise your overage limit in Settings → Billing & Overages, or upgrade your plan.'
            : 'Upgrade your plan, or wait for your credits to reset.'
          return `Your monthly pool and overage budget are exhausted. Credits reset ${resetPhrase === 'N/A' ? 'at the start of your next billing period' : resetPhrase}. ${tailing}`
        } else if (isPaid) {
          return `You've run out of credits. Credits reset ${resetPhrase === 'N/A' ? 'at the start of your next billing period' : resetPhrase}. Enable pay-as-you-go overages in Settings → Billing & Overages, or wait for your credits to reset.`
        }
        return `You've run out of credits. Credits reset ${resetPhrase === 'N/A' ? 'at the start of your next billing period' : resetPhrase}.`
      }

      if (type === 'insufficient') {
        let extra = ''
        if (isPaid && !ov.overage_enabled) {
          extra = ' Or enable pay-as-you-go overages in Settings → Billing & Overages.'
        } else if (tier === 'free') {
          extra = ' Or upgrade to a paid plan for a larger monthly pool.'
        }
        return `This comparison needs about ${estimatedCredits?.toFixed(1) || 'X'} credits and you have ${Math.round(creditsRemaining)} left. Try selecting fewer models or shortening your input.${extra}`
      }

      // type === 'low'
      if (tier === 'unregistered') {
        return `You have ${Math.round(creditsRemaining)} credits left for today. ${unregisteredFreeAccountOffer()}`
      } else if (tier === 'free') {
        return `You have ${Math.round(creditsRemaining)} credits left for today. Credits will reset to ${DAILY_CREDIT_LIMITS.free} tomorrow. Paid plans add monthly pools — Account → Upgrade plan.`
      } else if (isPaid && ov.overage_enabled) {
        const capped = ov.overage_limit_credits != null
        if (capped) {
          const capDollars = ((ov.overage_limit_credits ?? 0) * OVERAGE_USD_PER_CREDIT).toFixed(2)
          return `You have ${Math.round(creditsRemaining)} credits left in your monthly pool. When it runs out, overages kick in at $${OVERAGE_USD_PER_CREDIT}/credit up to your $${capDollars} cap.`
        }
        return `You have ${Math.round(creditsRemaining)} credits left in your monthly pool. When it runs out, overages kick in at $${OVERAGE_USD_PER_CREDIT}/credit (no cap — set one in Settings → Billing & Overages).`
      } else if (isPaid) {
        return `You have ${Math.round(creditsRemaining)} credits left in your monthly billing cycle. Enable overages in Settings → Billing & Overages so you can keep using the service when credits run out.`
      }
      return `You have ${Math.round(creditsRemaining)} credits left in your monthly billing cycle.`
    },
    []
  )

  const isLowCreditWarningDismissed = useCallback(
    (tier: string, periodType: 'daily' | 'monthly', creditsResetAt?: string): boolean => {
      if (periodType === 'daily') {
        const today = new Date().toDateString()
        const dismissedDate = localStorage.getItem(`credit-warning-dismissed-${tier}-daily`)
        return dismissedDate === today
      }
      if (!creditsResetAt) return false
      const resetDate = new Date(creditsResetAt).toDateString()
      const dismissedResetDate = localStorage.getItem(`credit-warning-dismissed-${tier}-monthly`)
      return dismissedResetDate === resetDate
    },
    []
  )

  const dismissLowCreditWarning = useCallback(
    (tier: string, periodType: 'daily' | 'monthly', creditsResetAt?: string) => {
      if (periodType === 'daily') {
        const today = new Date().toDateString()
        localStorage.setItem(`credit-warning-dismissed-${tier}-daily`, today)
      } else if (creditsResetAt) {
        const resetDate = new Date(creditsResetAt).toDateString()
        localStorage.setItem(`credit-warning-dismissed-${tier}-monthly`, resetDate)
      }
      setCreditWarningMessage(null)
      setCreditWarningDismissible(false)
    },
    []
  )

  const OVERAGE_ACTIVE_DISMISSED_KEY = 'overage-active-dismissed'

  const isOverageActiveDismissed = useCallback((creditsResetAt?: string): boolean => {
    if (!creditsResetAt) return false
    const resetDate = new Date(creditsResetAt).toDateString()
    return localStorage.getItem(OVERAGE_ACTIVE_DISMISSED_KEY) === resetDate
  }, [])

  const dismissOverageActive = useCallback((creditsResetAt?: string) => {
    if (creditsResetAt) {
      const resetDate = new Date(creditsResetAt).toDateString()
      localStorage.setItem(OVERAGE_ACTIVE_DISMISSED_KEY, resetDate)
    }
    setCreditWarningMessage(null)
    setCreditWarningType('none')
    setCreditWarningDismissible(false)
  }, [])

  return {
    creditWarningMessage,
    setCreditWarningMessage,
    creditWarningType,
    setCreditWarningType,
    creditWarningDismissible,
    setCreditWarningDismissible,
    creditWarningMessageRef,
    getCreditWarningMessage,
    isLowCreditWarningDismissed,
    dismissLowCreditWarning,
    isOverageActiveDismissed,
    dismissOverageActive,
  }
}
