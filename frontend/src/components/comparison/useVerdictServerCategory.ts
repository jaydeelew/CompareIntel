/**
 * Server category for the expanded verdict panel.
 * Loaded only with the rankings chunk so it stays out of the main bundle.
 */

import { useEffect, useMemo, useState } from 'react'

import {
  getConversationCategory,
  type VerdictCategoryRecord,
} from '../../services/verdictCategoryApi'

function parseConversationId(raw: string | number | null | undefined): number | null {
  if (raw == null || raw === '') return null
  const text = String(raw).trim()
  if (!/^[1-9]\d{0,9}$/.test(text)) return null
  return Number(text)
}

function readTokenCategory(token: string | null | undefined): {
  category: string | null
  source: string | null
  confidence: number | null
} {
  const empty = { category: null, source: null, confidence: null }
  if (!token) return empty
  const body = token.split('.')[0]
  if (!body) return empty
  try {
    const normalized = body.replace(/-/g, '+').replace(/_/g, '/')
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
    const payload = JSON.parse(atob(padded)) as {
      category?: unknown
      category_source?: unknown
      category_confidence?: unknown
    }
    return {
      category: typeof payload.category === 'string' ? payload.category : null,
      source: typeof payload.category_source === 'string' ? payload.category_source : null,
      confidence:
        typeof payload.category_confidence === 'number' ? payload.category_confidence : null,
    }
  } catch {
    return empty
  }
}

export function useVerdictServerCategory(
  verdictToken: string | null | undefined,
  conversationRaw: string | number | null | undefined
) {
  const [override, setOverride] = useState<VerdictCategoryRecord | null>(null)
  const fromToken = useMemo(() => readTokenCategory(verdictToken), [verdictToken])
  const conversationId = parseConversationId(conversationRaw)
  const categoryId = override?.category ?? fromToken.category
  const source = override?.category_source ?? fromToken.source
  const confidence = override?.category_confidence ?? fromToken.confidence

  const apply = (record: VerdictCategoryRecord) => {
    setOverride(record)
  }

  useEffect(() => {
    setOverride(null)
  }, [verdictToken, conversationRaw])

  useEffect(() => {
    if (conversationId == null || source === 'user') return
    let cancelled = false
    const pull = () => {
      void getConversationCategory(conversationId)
        .then(record => {
          if (cancelled || !record?.category) return
          setOverride(record)
        })
        .catch(() => undefined)
    }
    pull()
    const unsure = source === 'heuristic' && (confidence ?? 1) < 0.75
    const timer = unsure ? window.setTimeout(pull, 4000) : null
    return () => {
      cancelled = true
      if (timer != null) window.clearTimeout(timer)
    }
  }, [confidence, conversationId, source])

  return { categoryId, conversationId, apply }
}
