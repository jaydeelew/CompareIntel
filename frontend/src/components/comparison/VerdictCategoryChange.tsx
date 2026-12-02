/**
 * Server category for the expanded verdict panel, plus the re-tag control.
 * Loaded only after Verdict is expanded so it stays out of the main chunk.
 */

import { useEffect, useId, useMemo, useState, type MouseEvent } from 'react'

import { HELP_ME_CHOOSE_CATEGORIES } from '../../data/helpMeChooseRecommendations'
import {
  getConversationCategory,
  retagConversation,
  type VerdictCategoryRecord,
} from '../../services/verdictCategoryApi'
import type { ModelConversation } from '../../types/conversation'
import { collectLatestPrompt } from '../../utils/verdictMetrics'
import {
  popularRatingForCategory,
  popularRatingForPrompt,
  type PopularRating,
} from '../../utils/verdictPopularRating'

function ratingForId(
  categoryId: string | null | undefined,
  allModels: Array<{ id: string; name: string }>
): PopularRating | null {
  if (!categoryId || categoryId === 'cost-effective' || categoryId === 'fast') return null
  const category = HELP_ME_CHOOSE_CATEGORIES.find(item => item.id === categoryId) ?? null
  return popularRatingForCategory(category, allModels)
}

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

export interface VerdictServerPopularProps {
  conversations: ModelConversation[]
  verdictToken?: string | null
  conversationRaw: string | number | null
  allModels: Array<{ id: string; name: string }>
  onOpenHelpMeChoose?: (options?: { scrollToCategoryId?: string }) => void
}

export default function VerdictServerPopular({
  conversations,
  verdictToken = null,
  conversationRaw,
  allModels,
  onOpenHelpMeChoose,
}: VerdictServerPopularProps) {
  const [override, setOverride] = useState<VerdictCategoryRecord | null>(null)
  const fromToken = useMemo(() => readTokenCategory(verdictToken), [verdictToken])
  const conversationId = parseConversationId(conversationRaw)
  const categoryId = override?.category ?? fromToken.category
  const source = override?.category_source ?? fromToken.source
  const confidence = override?.category_confidence ?? fromToken.confidence
  const prompt = useMemo(() => collectLatestPrompt(conversations), [conversations])
  const clientPopular = useMemo(
    () => popularRatingForPrompt(prompt, allModels),
    [allModels, prompt]
  )
  const popular = useMemo(
    () => ratingForId(categoryId, allModels) ?? clientPopular,
    [allModels, categoryId, clientPopular]
  )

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

  if (!popular) {
    return (
      <p className="verdict-popular-meta">
        This prompt does not match a Help Me Choose category.{' '}
        <a href="/#help-me-choose" data-testid="verdict-help-me-choose">
          Help Me Choose
        </a>
      </p>
    )
  }

  const chooseHref = `/#help-me-choose=${encodeURIComponent(popular.categoryId)}`
  const handleChooseClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!onOpenHelpMeChoose) return
    event.preventDefault()
    onOpenHelpMeChoose({ scrollToCategoryId: popular.categoryId })
  }

  return (
    <>
      <p className="verdict-popular-model" data-testid="verdict-popular-model">
        {popular.modelName}
      </p>
      <p className="verdict-popular-meta" data-testid="verdict-popular-source">
        Source: {popular.source}
      </p>
      {popular.asOf ? (
        <p className="verdict-popular-meta" data-testid="verdict-popular-asof">
          As of {popular.asOf}
        </p>
      ) : null}
      <p className="verdict-choose">
        Help Me Choose ·{' '}
        <a href={chooseHref} onClick={handleChooseClick} data-testid="verdict-help-me-choose">
          {popular.categoryLabel}
        </a>
        <CategoryChange
          categoryId={popular.categoryId}
          conversationId={conversationId}
          onResolved={apply}
        />
      </p>
    </>
  )
}

function CategoryChange({
  categoryId,
  conversationId,
  onResolved,
}: {
  categoryId: string
  conversationId: number | null
  onResolved: (record: VerdictCategoryRecord) => void
}) {
  const selectId = useId()
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(categoryId)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const options = useMemo(
    () =>
      HELP_ME_CHOOSE_CATEGORIES.filter(
        item => item.id !== 'cost-effective' && item.id !== 'fast'
      ).map(item => ({ id: item.id, label: item.label })),
    []
  )

  useEffect(() => {
    setValue(categoryId)
  }, [categoryId])

  const save = async () => {
    if (value === categoryId) {
      setOpen(false)
      return
    }
    if (conversationId == null) {
      onResolved({
        conversation_id: 0,
        category: value,
        category_source: 'user',
        category_confidence: 1,
        classifier_version: null,
      })
      setOpen(false)
      return
    }
    setSaving(true)
    setError(null)
    try {
      const record = await retagConversation(conversationId, value)
      onResolved(record)
      setOpen(false)
    } catch {
      setError('Could not save that category.')
    } finally {
      setSaving(false)
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        className="verdict-category-change"
        data-testid="verdict-category-change"
        onClick={() => setOpen(true)}
      >
        Change
      </button>
    )
  }

  return (
    <span className="verdict-category-form" data-testid="verdict-category-form">
      <label className="sr-only" htmlFor={selectId}>
        Category
      </label>
      <select
        id={selectId}
        data-testid="verdict-category-select"
        value={value}
        onChange={event => setValue(event.target.value)}
      >
        {options.map(option => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        data-testid="verdict-category-save"
        onClick={() => void save()}
        disabled={saving}
      >
        {saving ? 'Saving' : 'Save'}
      </button>
      <button type="button" onClick={() => setOpen(false)} disabled={saving}>
        Cancel
      </button>
      {error ? <span role="alert">{error}</span> : null}
    </span>
  )
}
