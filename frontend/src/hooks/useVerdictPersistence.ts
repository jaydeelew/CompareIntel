/**
 * Keeps the Best Response highlight in sync with PUT/GET /verdicts.
 * The button still updates immediately. Network writes are debounced.
 */

import { useCallback, useEffect, useRef, useState } from 'react'

import { getVerdict, putVerdict } from '../services/verdictApi'
import type { ModelConversation } from '../types/conversation'
import {
  comparisonIdFor,
  currentTurnIndex,
  getOrCreateAnonToken,
  parseServerConversationId,
} from '../utils/verdictIds'
import { toggleFavorite } from '../utils/verdictSession'

const DEFAULT_DEBOUNCE_MS = 600

export interface UseVerdictPersistenceOptions {
  persist: boolean
  conversations: ModelConversation[]
  turnKey: string
  isAuthenticated: boolean
  serverConversationId: string | number | null
  verdictToken: string | null
  debounceMs?: number
}

interface PendingSave {
  winnerModelId: string | null
  conversationId: number | null
  turnIndex: number
  verdictToken: string | null
  anonToken: string | null
}

export function useVerdictPersistence({
  persist,
  conversations,
  turnKey,
  isAuthenticated,
  serverConversationId,
  verdictToken,
  debounceMs = DEFAULT_DEBOUNCE_MS,
}: UseVerdictPersistenceOptions): {
  favoriteModelId: string | null
  toggleFavorite: (modelId: string) => void
} {
  const [favoriteModelId, setFavoriteModelId] = useState<string | null>(null)
  const favoriteRef = useRef<string | null>(null)
  const pickedThisTurn = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<PendingSave | null>(null)
  const writeChain = useRef(Promise.resolve())
  const turnKeyRef = useRef(turnKey)
  turnKeyRef.current = turnKey
  favoriteRef.current = favoriteModelId

  const registeredId = isAuthenticated ? parseServerConversationId(serverConversationId) : null
  const turnIndex = currentTurnIndex(conversations)

  const flush = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
    const payload = pending.current
    pending.current = null
    if (!payload || !persist) return
    if (payload.conversationId == null && !payload.verdictToken) {
      pending.current = payload
      return
    }
    // Queue writes so an earlier request cannot land after a later pick.
    writeChain.current = writeChain.current
      .then(() =>
        putVerdict({
          conversationId: payload.conversationId,
          turnIndex: payload.turnIndex,
          winnerModelId: payload.winnerModelId,
          verdictToken: payload.verdictToken,
          anonToken: payload.anonToken,
        })
      )
      .then(record => {
        if (payload.verdictToken && record.comparison_id) {
          rememberAnonymousComparison(payload.verdictToken, record.comparison_id)
        }
      })
      .catch(() => {
        // The highlight stays. A 404 means the backend flag is off.
      })
  }, [persist])

  const schedule = useCallback(
    (payload: PendingSave) => {
      pending.current = payload
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        timer.current = null
        flush()
      }, debounceMs)
    },
    [debounceMs, flush]
  )

  const seenTurnKey = useRef(turnKey)
  useEffect(() => {
    if (seenTurnKey.current === turnKey) return
    seenTurnKey.current = turnKey
    flush()
  }, [flush, turnKey])

  const previousTurnKey = useRef(turnKey)
  useEffect(() => {
    const turnChanged = previousTurnKey.current !== turnKey
    previousTurnKey.current = turnKey
    if (turnChanged) {
      pickedThisTurn.current = false
      setFavoriteModelId(null)
    }
    const turnAtStart = turnKey
    let cancelled = false

    if (!persist) return () => {}

    const restore = async () => {
      try {
        if (registeredId != null) {
          const comparisonId = await comparisonIdFor(registeredId, turnIndex)
          const record = await getVerdict(comparisonId)
          if (cancelled || pickedThisTurn.current || turnKeyRef.current !== turnAtStart) return
          setFavoriteModelId(record?.winner_model_id ?? null)
          return
        }
        if (!verdictToken) return
        const anonToken = getOrCreateAnonToken()
        const stored = sessionStorage.getItem(sessionKey(verdictToken))
        if (!stored) return
        const parsed = JSON.parse(stored) as { comparisonId?: string }
        if (!parsed.comparisonId) return
        const record = await getVerdict(parsed.comparisonId, anonToken)
        if (cancelled || pickedThisTurn.current || turnKeyRef.current !== turnAtStart) return
        setFavoriteModelId(record?.winner_model_id ?? null)
      } catch {
        // Leave the highlight empty when restore fails.
      }
    }

    void restore()
    return () => {
      cancelled = true
    }
  }, [persist, registeredId, turnIndex, turnKey, verdictToken])

  useEffect(() => {
    return () => {
      flush()
    }
  }, [flush])

  const toggleFavoriteModel = useCallback(
    (modelId: string) => {
      const next = toggleFavorite(favoriteRef.current, modelId)
      pickedThisTurn.current = true
      setFavoriteModelId(next)
      if (!persist) return
      const payload: PendingSave = {
        winnerModelId: next,
        conversationId: registeredId,
        turnIndex,
        verdictToken: registeredId == null ? verdictToken : null,
        anonToken:
          registeredId == null && verdictToken && !isAuthenticated ? getOrCreateAnonToken() : null,
      }
      if (payload.conversationId == null && !payload.verdictToken) {
        pending.current = payload
        return
      }
      schedule(payload)
    },
    [isAuthenticated, persist, registeredId, schedule, turnIndex, verdictToken]
  )

  useEffect(() => {
    const payload = pending.current
    if (!persist || !payload) return
    if (registeredId != null && payload.conversationId == null) {
      schedule({
        ...payload,
        conversationId: registeredId,
        verdictToken: null,
        anonToken: null,
      })
      return
    }
    if (registeredId == null && verdictToken && !payload.verdictToken) {
      schedule({
        ...payload,
        verdictToken,
        anonToken: isAuthenticated ? null : getOrCreateAnonToken(),
      })
    }
  }, [isAuthenticated, persist, registeredId, schedule, verdictToken])

  return { favoriteModelId, toggleFavorite: toggleFavoriteModel }
}

function sessionKey(token: string): string {
  return `compareintel_verdict_token_pick:${token.slice(0, 32)}`
}

export function rememberAnonymousComparison(verdictToken: string, comparisonId: string): void {
  try {
    sessionStorage.setItem(sessionKey(verdictToken), JSON.stringify({ comparisonId }))
  } catch {
    // Session storage can be unavailable. The in-memory highlight still works.
  }
}
