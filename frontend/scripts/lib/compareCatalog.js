/**
 * Pure helpers for /compare pages.
 * Pair lists come from the SEO snapshot. This module decides which pairs
 * are publishable and how their metadata and fact table are shaped.
 * Model names and spec values are filled in by generate-seo-catalog.js.
 */

export const COMPARE_INDEX_PAGE = {
  path: '/compare',
  title: 'AI Model Comparisons - CompareIntel',
  description:
    'Browse side-by-side AI model comparisons on CompareIntel: flagship, fast-tier, open-weight, and image-model matchups, with links to run both models live.',
  h1: 'AI model comparisons',
  priority: 0.8,
  changefreq: 'weekly',
}

/** Rows the compare page is allowed to show. Values come from the catalog. */
export const COMPARE_FACT_DEFS = [
  { key: 'provider', label: 'Provider' },
  { key: 'context', label: 'Context window' },
  { key: 'priceIn', label: 'Price (input)' },
  { key: 'priceOut', label: 'Price (output)' },
  { key: 'pricePerImage', label: 'Price (per image)' },
  { key: 'inputModalities', label: 'Input modalities' },
  { key: 'outputModalities', label: 'Output modalities' },
  { key: 'knowledgeCutoff', label: 'Knowledge cutoff' },
  { key: 'compareIntelAccess', label: 'On CompareIntel' },
]

function idSet(registry, key) {
  const raw = registry?.[key]
  if (!Array.isArray(raw)) return new Set()
  return new Set(raw.filter(Boolean).map(item => String(item)))
}

/**
 * Same tiers as backend `filter_models_by_tier`:
 * unregistered lists, then free_tier_additional_models, otherwise paid.
 * `image_free_tier_additional_models` does not grant free access by itself.
 * Returns null labels when the registry was not loaded, so we do not guess.
 */
export function compareIntelTier(modelId, registry) {
  if (!registry) return { tierAccess: null, tierLabel: null }
  const unregistered = new Set([
    ...idSet(registry, 'unregistered_tier_models'),
    ...idSet(registry, 'image_unregistered_tier_models'),
  ])
  const free = new Set([...unregistered, ...idSet(registry, 'free_tier_additional_models')])
  if (unregistered.has(modelId)) {
    return { tierAccess: 'unregistered', tierLabel: 'Available without an account' }
  }
  if (free.has(modelId)) {
    return { tierAccess: 'free', tierLabel: 'Free account' }
  }
  return { tierAccess: 'paid', tierLabel: 'Paid plan' }
}

export function buildComparePageMetadata(nameA, nameB, path, reason) {
  const h1 = `${nameA} vs ${nameB}`
  const title = `${h1}: side-by-side comparison | CompareIntel`
  const specs =
    'Side-by-side specs for provider, context window, pricing, modalities, knowledge cutoff, and CompareIntel availability.'
  const reasonSentence = reason ? reason.replace(/\.$/, '') : ''
  let description = reasonSentence ? `${h1}. ${reasonSentence}. ${specs}` : `${h1}. ${specs}`
  // Keep the editorial reason intact. Drop the shared spec sentence when the
  // combination would be cut off mid-phrase.
  if (description.length > 200 && reasonSentence) {
    description = `${h1}. ${reasonSentence}.`
  }
  return {
    path,
    title,
    description,
    h1,
    priority: 0.7,
    changefreq: 'weekly',
  }
}

export function buildFactRows(factsA, factsB) {
  return COMPARE_FACT_DEFS.map(def => ({
    key: def.key,
    label: def.label,
    a: factsA?.[def.key] || null,
    b: factsB?.[def.key] || null,
  })).filter(row => row.a || row.b)
}

/**
 * Drop pairs that cannot be published.
 * `knownIds` is the registry lineup when the registry loaded, otherwise null.
 * A null lineup skips every pair: we only publish models we can prove are
 * still in the registry (or, when the registry file is absent, the snapshot).
 */
export function selectComparePairs(pairs, { knownIds, skipIds, buildPath, sourceLabel, warn }) {
  const kept = []
  const seen = new Set()
  const skip = skipIds || new Set()
  const report = typeof warn === 'function' ? warn : () => {}
  const source = sourceLabel || 'model registry'

  for (const pair of pairs || []) {
    const left = pair?.a
    const right = pair?.b
    const label = `${left || '?'} vs ${right || '?'}`
    if (!left || !right) {
      report(`Skipping compare pair ${label}: missing a model id`)
      continue
    }
    if (!knownIds) {
      report(`Skipping compare pair ${label}: ${source} is unavailable`)
      continue
    }
    const missing = [left, right].filter(id => !knownIds.has(id))
    if (missing.length > 0) {
      report(
        `Skipping compare pair ${label}: not in the ${source} (${missing.join(', ')})`
      )
      continue
    }
    const skipped = [left, right].filter(id => skip.has(id))
    if (skipped.length > 0) {
      report(
        `Skipping compare pair ${label}: model is on the SEO skip list (${skipped.join(', ')})`
      )
      continue
    }
    if (left === right) {
      report(`Skipping compare pair ${label}: both sides are the same model`)
      continue
    }
    const path = pair.path || buildPath(left, right)
    if (!path || seen.has(path)) {
      report(`Skipping compare pair ${label}: duplicate path ${path}`)
      continue
    }
    seen.add(path)
    kept.push({
      a: left,
      b: right,
      path,
      reason: pair.reason || null,
    })
  }

  return kept
}
