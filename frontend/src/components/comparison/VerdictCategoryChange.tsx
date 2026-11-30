/**
 * Change the stored Help Me Choose category for this conversation.
 * Loaded only after Verdict is expanded so it stays out of the main chunk.
 */

import { useEffect, useId, useState } from 'react'

import {
  getConversationCategory,
  retagConversation,
  type VerdictCategoryRecord,
} from '../../services/verdictApi'

export interface VerdictCategoryOption {
  id: string
  label: string
}

export interface VerdictCategoryChangeProps {
  categoryId: string
  conversationId: number | null
  categorySource: string | null
  categoryConfidence: number | null
  options: VerdictCategoryOption[]
  onResolved: (record: VerdictCategoryRecord) => void
}

export default function VerdictCategoryChange({
  categoryId,
  conversationId,
  categorySource,
  categoryConfidence,
  options,
  onResolved,
}: VerdictCategoryChangeProps) {
  const selectId = useId()
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(categoryId)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setValue(categoryId)
  }, [categoryId])

  useEffect(() => {
    if (conversationId == null) return
    let cancelled = false
    const pull = () => {
      void getConversationCategory(conversationId)
        .then(record => {
          if (!cancelled && record?.category) onResolved(record)
        })
        .catch(() => undefined)
    }
    pull()
    const unsure = categorySource === 'heuristic' && (categoryConfidence ?? 1) < 0.75
    const timer = unsure ? window.setTimeout(pull, 4000) : null
    return () => {
      cancelled = true
      if (timer != null) window.clearTimeout(timer)
    }
  }, [categoryConfidence, categorySource, conversationId, onResolved])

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
