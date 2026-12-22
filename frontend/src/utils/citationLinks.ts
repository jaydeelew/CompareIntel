/**
 * Turn inline numeric citations such as [1] into source links, without
 * touching fenced/inline code or LaTeX math.
 */

import type { SearchSource } from '../types/webSearch'

import { extractCodeBlocks, restoreCodeBlocks } from './codeBlockPreservation'

const INLINE_CODE_RE = /`[^`\n]+`/g
const DISPLAY_MATH_RE = /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]/g
const INLINE_MATH_RE = /(?<!\$)\$(?!\$)(?:\\.|[^$\\\n])+?\$(?!\$)|\\\([\s\S]+?\\\)/g
const CITATION_RE = /\[(\d+)\](?!\()/g

function protectMatches(
  text: string,
  pattern: RegExp,
  prefix: string
): { text: string; slots: string[] } {
  const slots: string[] = []
  const next = text.replace(pattern, match => {
    const token = `%%${prefix}${slots.length}%%`
    slots.push(match)
    return token
  })
  return { text: next, slots }
}

function restoreSlots(text: string, prefix: string, slots: string[]): string {
  let restored = text
  for (let i = slots.length - 1; i >= 0; i--) {
    restored = restored.split(`%%${prefix}${i}%%`).join(slots[i])
  }
  return restored
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * Replace `[n]` with an anchor to `sources[n - 1]` when that source exists.
 * HTML is used so the formatted renderer keeps the visible `[n]` label and hover title.
 * Existing markdown links, code, and math stay unchanged.
 */
export function linkNumericCitations(text: string, sources: SearchSource[] | undefined): string {
  if (!text || !sources || sources.length === 0) return text

  const extraction = extractCodeBlocks(text)
  let processed = extraction.text

  const inline = protectMatches(processed, INLINE_CODE_RE, 'CITEIC')
  processed = inline.text
  const displayMath = protectMatches(processed, DISPLAY_MATH_RE, 'CITEDM')
  processed = displayMath.text
  const inlineMath = protectMatches(processed, INLINE_MATH_RE, 'CITEIM')
  processed = inlineMath.text

  processed = processed.replace(CITATION_RE, (full, rawIndex: string) => {
    const index = Number(rawIndex)
    if (!Number.isInteger(index) || index < 1 || index > sources.length) return full
    const source = sources[index - 1]
    if (!source?.url || !isSafeHttpUrl(source.url)) return full
    const title = escapeHtmlAttr(source.title || source.domain || source.url)
    const href = escapeHtmlAttr(source.url)
    return `<a href="${href}" title="${title}" target="_blank" rel="noopener noreferrer">[${rawIndex}]</a>`
  })

  processed = restoreSlots(processed, 'CITEIM', inlineMath.slots)
  processed = restoreSlots(processed, 'CITEDM', displayMath.slots)
  processed = restoreSlots(processed, 'CITEIC', inline.slots)
  return restoreCodeBlocks(processed, extraction)
}
