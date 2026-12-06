/**
 * Author HTML is not math. Tag names and attributes (`<div align="center">`,
 * `</div>`, `<b>`) must survive every implicit-LaTeX pass unchanged.
 *
 * Safe tags match the markdown-it reference (`html: true` plus the same
 * allowlist). Every other tag is escaped to text, which is what that
 * reference shows.
 */

const HTML_TAG_RE = /<\/?[A-Za-z][\w:-]*\b[^<>]*>/g
const AUTOLINK_TAG_RE = /^<\/?(?:https?:|mailto:)/i

/** Tags the reference renderer leaves as HTML. */
export const SAFE_AUTHOR_HTML_TAGS = new Set([
  'br',
  'sup',
  'sub',
  'details',
  'summary',
  'p',
  'div',
  'span',
  // The reference keeps a raw `<dir>` tag (same exception as its strip pass).
  'dir',
])

function isAutolinkAngle(tag: string): boolean {
  return AUTOLINK_TAG_RE.test(tag)
}

/**
 * Run `mapText` on everything that is not an HTML tag. Autolink angles
 * (`<https://…>`) stay in the text chunk so the autolink pass still sees them.
 */
export function mapOutsideHtmlTags(text: string, mapText: (chunk: string) => string): string {
  let out = ''
  let last = 0
  for (const match of text.matchAll(HTML_TAG_RE)) {
    const index = match.index ?? 0
    const tag = match[0]
    if (isAutolinkAngle(tag)) continue
    out += mapText(text.slice(last, index))
    out += tag
    last = index + tag.length
  }
  return out + mapText(text.slice(last))
}

export interface ShieldedAuthorHtml {
  text: string
  restore: (input: string) => string
}

/**
 * Lift author tags out of the math pipeline. Safe tags are restored as HTML.
 * Unsafe tags are restored as escaped text (`<b>` → the characters `<b>`).
 */
export function shieldAuthorHtmlTags(text: string): ShieldedAuthorHtml {
  const vault: string[] = []
  const shielded = text.replace(HTML_TAG_RE, match => {
    if (isAutolinkAngle(match)) return match
    const name = /^<\/?([A-Za-z][\w:-]*)/.exec(match)?.[1]?.toLowerCase() ?? ''
    const stored = SAFE_AUTHOR_HTML_TAGS.has(name)
      ? match
      : match.replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const token = `\uE014${vault.length}\uE015`
    vault.push(stored)
    return token
  })
  return {
    text: shielded,
    restore(input: string) {
      return input.replace(/\uE014(\d+)\uE015/g, (_placeholder, index: string) => {
        return vault[Number(index)] ?? ''
      })
    },
  }
}
