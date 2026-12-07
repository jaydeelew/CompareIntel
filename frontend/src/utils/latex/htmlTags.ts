/**
 * Author HTML is not math. Tag names and attributes (`<div align="center">`,
 * `</div>`, `<b>`) must survive every implicit-LaTeX pass unchanged, then
 * come back as the original tags so the browser renders them.
 *
 * CommonMark raw HTML (`markdown-it` `html: true`) is the reference. This
 * path does not add a sanitizer; the rendered string still goes through
 * whatever the page already applies.
 */

const HTML_TAG_RE = /<\/?[A-Za-z][\w:-]*\b[^<>]*>/g
const AUTOLINK_TAG_RE = /^<\/?(?:https?:|mailto:)/i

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
 * Lift author tags out of the math pipeline, then put the same tags back.
 * `<b>Bold text</b>` stays a bold element. `<div align="center">` stays a
 * div. Neither is rewritten to KaTeX or to the characters `<b>`.
 */
export function shieldAuthorHtmlTags(text: string): ShieldedAuthorHtml {
  const vault: string[] = []
  const shielded = text.replace(HTML_TAG_RE, match => {
    if (isAutolinkAngle(match)) return match
    const token = `\uE014${vault.length}\uE015`
    vault.push(match)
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
