/**
 * Extract external http(s) URLs from assistant answer text (markdown links + bare URLs).
 */

// Image embeds (`![alt](url)`) are not page links. Lookbehind keeps them out of the card list.
const MARKDOWN_LINK = /(?<!!)\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/gi
// `|` closes a markdown table cell. Leaving it on the URL makes the preview fetch miss.
const BARE_URL = /https?:\/\/[^\s<>\]"'|)]+/gi

/** Enough for a product table or bullet list from one reply, without a card wall. */
const MAX_LINK_PREVIEW_CARDS = 12

const LIST_ITEM_LINE = /^\s*([-*]|\d+\.)\s+/
const FENCED_CODE = /```[\s\S]*?```/g
const MARKDOWN_IMAGE = /!\[[^\]]*\]\([^)]*\)/g

function stripNonLinkSpans(text: string): string {
  return text.replace(FENCED_CODE, ' ').replace(MARKDOWN_IMAGE, ' ')
}

function normalizeUrl(raw: string): string | null {
  let url = raw.trim()
  url = url.replace(/^(?:<|&lt;)+/, '')
  // Table pipes, autolink closers, and emphasis markers stick to bare URLs.
  url = url.replace(/(?:[|`>]|\*+)+$/g, '')
  url = url.replace(/[),.]+$/g, '')
  url = url.replace(/[|`>]+$/g, '')
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }
    const host = parsed.hostname.toLowerCase()
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
      return null
    }
    return parsed.href
  } catch {
    return null
  }
}

/** Markdown links and bare URLs in the order they appear. */
function collectUrls(text: string, max?: number): string[] {
  const source = stripNonLinkSpans(text)
  const hits: { index: number; raw: string }[] = []

  let match: RegExpExecArray | null
  MARKDOWN_LINK.lastIndex = 0
  while ((match = MARKDOWN_LINK.exec(source)) !== null) {
    hits.push({ index: match.index, raw: match[1] })
  }
  BARE_URL.lastIndex = 0
  while ((match = BARE_URL.exec(source)) !== null) {
    hits.push({ index: match.index, raw: match[0] })
  }
  hits.sort((a, b) => a.index - b.index)

  const ordered: string[] = []
  const seen = new Set<string>()
  for (const hit of hits) {
    const url = normalizeUrl(hit.raw)
    if (!url || seen.has(url)) continue
    seen.add(url)
    ordered.push(url)
    if (max !== undefined && ordered.length >= max) break
  }
  return ordered
}

/** URLs in a single block, in the order they appear. */
export function extractUrlsFromBlock(text: string): string[] {
  return collectUrls(text)
}

export function extractExternalUrlsFromAnswer(
  text: string,
  max = MAX_LINK_PREVIEW_CARDS
): string[] {
  if (!text?.trim()) return []
  return collectUrls(text, max)
}

export interface AnswerContentBlock {
  text: string
  /** First-occurrence URLs in this block that should get inline previews (deduped globally). */
  previewUrls: string[]
}

/**
 * Split assistant markdown into paragraph / list-item blocks for inline link previews.
 */
export function splitAnswerIntoBlocksWithPreviewUrls(
  text: string,
  max = MAX_LINK_PREVIEW_CARDS
): AnswerContentBlock[] {
  if (!text?.trim()) return []

  const lines = text.split('\n')
  const rawBlocks: string[] = []
  let current: string[] = []

  const flush = () => {
    if (current.length === 0) return
    rawBlocks.push(current.join('\n'))
    current = []
  }

  for (const line of lines) {
    if (line.trim() === '') {
      flush()
      continue
    }
    const isListItem = LIST_ITEM_LINE.test(line)
    if (
      isListItem &&
      current.length > 0 &&
      LIST_ITEM_LINE.test(current[current.length - 1] ?? '')
    ) {
      flush()
    }
    current.push(line)
  }
  flush()

  const globalSeen = new Set<string>()
  let previewCount = 0

  return rawBlocks
    .map(blockText => {
      const previewUrls: string[] = []
      for (const candidate of extractUrlsFromBlock(blockText)) {
        const url = normalizeUrl(candidate)
        if (!url || globalSeen.has(url)) continue
        if (previewCount >= max) break
        globalSeen.add(url)
        previewUrls.push(url)
        previewCount++
      }
      return { text: blockText, previewUrls }
    })
    .filter(block => block.text.trim().length > 0)
}

export { MAX_LINK_PREVIEW_CARDS }
