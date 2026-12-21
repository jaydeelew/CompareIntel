/**
 * Independent CommonMark/GFM + KaTeX reference.
 *
 * Does not import the product renderer, protection helpers, mathRenderer, or
 * production code-block HTML. Math delimiter policy is local:
 *   - `$$...$$`, `\[...\]`, `\(...\)` → KaTeX (skip empty/ellipsis/list-crossing)
 *   - `$...$` that is not currency → KaTeX (allowed enhancement vs CommonMark)
 *   - leftover mid-line `$$` does not pair with the next opener
 *   - a mid-line opener with a fence closer (`The formula is $$\nE\n$$`) is math
 *   - `($$)` / `($)` / `(\[ \])` / `(\( \))` are labels, not math
 * Structure (lists, emphasis, backtick pairing, GFM tables, task lists, GFM
 * footnotes, CommonMark autolinks, raw HTML, backslash escapes) comes
 * from markdown-it with `html: true` (CommonMark's default) plus plugins. TeX is an inline rule registered before
 * markdown-it's escape so `\,` / `\(` stay TeX while a leading backtick still
 * wins as a code span. `\$` is a literal dollar before `$` pairing. On GFM
 * table rows, cells are split on unescaped `|` before that pairing (`\|`
 * stays in the cell). Math is shielded only inside one cell, and only when
 * the formula itself contains `\|`, so a `$` cannot pair across a cell pipe.
 */
import katex from 'katex'
import MarkdownIt from 'markdown-it'
import footnote from 'markdown-it-footnote'
import taskLists from 'markdown-it-task-lists'

import { replaceAutolinksOutsideCode } from '../../latex/autolinks'

const LITERAL = '\uE000'
const FENCE_PH = (i: number) => `%%F${i}%%`
const TABLE_MATH_PH = (i: number) => `\uE002M${i}\uE002`

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/**
 * Annotation text compared across the reference and the product renderer.
 * Blockquote `>` markers are baked into display math when `> \[` is extracted
 * before quote stripping; GFM tables turn `\|` into `|` before KaTeX. Neither
 * is a different formula.
 */
export function normalizeComparableTex(value: string): string {
  let tex = value.replace(/\\\|/g, '|').replace(/\s+/g, ' ').trim()
  tex = tex.replace(/^(?:>\s*)+/, '').replace(/(?:\s*>)+$/, '')
  tex = tex.replace(/\}\s*>\s*/g, '} ')
  tex = tex.replace(/\\\\\s*>\s*/g, '\\\\ ')
  tex = tex.replace(/\s*>\s*(?=\\end\b)/g, ' ')
  return tex.replace(/\s+/g, ' ').trim()
}

function renderKatex(tex: string, displayMode: boolean): string {
  const source = tex.split(LITERAL).join('\\$').trim()
  try {
    return katex.renderToString(source, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    })
  } catch {
    return `<span class="katex-error">${source}</span>`
  }
}

function exampleInner(full: string): string {
  return full
    .replace(/^\$\$/, '')
    .replace(/\$\$$/, '')
    .replace(/^\\\[/, '')
    .replace(/\\\]$/, '')
    .replace(/^\\\(/, '')
    .replace(/\\\)$/, '')
    .replace(/^\$/, '')
    .replace(/\$$/, '')
    .trim()
}

function isEllipsisExample(full: string): boolean {
  const inner = exampleInner(full)
  return inner === '' || /^(\.{2,}|…)$/.test(inner)
}

function crossesListItem(full: string): boolean {
  return full
    .split('\n')
    .slice(1)
    .some(line => /^(?:[-*+]\s+|\d+\.\s+)/.test(line))
}

function leaveExample(full: string): string {
  return full
    .replace(/\$/g, LITERAL)
    .replace(/\\\[/g, '[')
    .replace(/\\\]/g, ']')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
}

interface Fence {
  language: string
  content: string
}

function fenceRunLength(line: string, index: number, char: string): number {
  let n = 0
  while (index + n < line.length && line[index + n] === char) n += 1
  return n
}

/**
 * CommonMark fences: opener length >= 3, closer is the same character and at
 * least as long. A 4-backtick fence can contain a 3-backtick line. Unclosed
 * fences stay in the markdown so markdown-it can run them to EOF.
 */
function extractFences(markdown: string): { text: string; fences: Fence[] } {
  const fences: Fence[] = []
  const lines = markdown.split('\n')
  const out: string[] = []
  let i = 0
  while (i < lines.length) {
    const opener = /^([ \t]{0,3})(`{3,})([^\n]*)$/.exec(lines[i])
    if (!opener || opener[3].includes('`')) {
      out.push(lines[i])
      i += 1
      continue
    }
    const fenceLen = opener[2].length
    const language = (/^([a-zA-Z0-9+#-]*)/.exec(opener[3])?.[1] || '').trim()
    let close = -1
    for (let j = i + 1; j < lines.length; j++) {
      const indent = /^[ \t]{0,3}/.exec(lines[j])?.[0].length ?? 0
      if (indent > 3) continue
      const rest = lines[j].slice(indent)
      if (rest[0] !== '`') continue
      if (fenceRunLength(rest, 0, '`') >= fenceLen) {
        close = j
        break
      }
    }
    if (close === -1) {
      out.push(lines[i])
      i += 1
      continue
    }
    const content = lines.slice(i + 1, close).join('\n')
    fences.push({ language, content: content.replace(/^\n+|\n+$/g, '') })
    out.push(FENCE_PH(fences.length - 1))
    i = close + 1
  }
  return { text: out.join('\n'), fences }
}

function isEscaped(src: string, i: number): boolean {
  let n = 0
  for (let j = i - 1; j >= 0 && src[j] === '\\'; j--) n += 1
  return n % 2 === 1
}

function hasUnescapedDollar(inner: string): boolean {
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === '$' && !isEscaped(inner, i)) return true
  }
  return false
}

function leftoverMidLineDoubleDollar(
  text: string,
  close: number,
  midLine: boolean,
  inner: string
): boolean {
  if (!midLine || !inner.includes('\n')) return false
  const closeLineEnd = text.indexOf('\n', close)
  const restOfCloseLine = text.slice(close + 2, closeLineEnd === -1 ? text.length : closeLineEnd)
  return /\S/.test(restOfCloseLine)
}

function literalizeLeftoverDollars(text: string): string {
  if (!text.includes('$$')) return text
  let out = ''
  let i = 0
  while (i < text.length) {
    if (text.startsWith('$$', i)) {
      const lineStart = text.lastIndexOf('\n', i - 1) + 1
      const midLine = /\S/.test(text.slice(lineStart, i))
      const close = text.indexOf('$$', i + 2)
      if (close === -1) {
        out += LITERAL + LITERAL
        i += 2
        continue
      }
      const inner = text.slice(i + 2, close)
      if (
        close === i + 2 ||
        hasUnescapedDollar(inner) ||
        leftoverMidLineDoubleDollar(text, close, midLine, inner)
      ) {
        out += LITERAL + LITERAL
        i += 2
        continue
      }
      out += text.slice(i, close + 2)
      i = close + 2
      continue
    }
    out += text[i]
    i += 1
  }
  return out
}

function protectParenthesizedLabels(text: string): string {
  return text
    .replace(/\(\$\$\)/g, `(${LITERAL}${LITERAL})`)
    .replace(/\(\$\)/g, `(${LITERAL})`)
    .replace(/\(\\\[\s*\\\]\)/g, match => match.replace('\\[', '[').replace('\\]', ']'))
    .replace(/\(\\\(\s*\\\)\)/g, match => match.replace('\\(', '(').replace('\\)', ')'))
}

/**
 * `\$` is a literal dollar, not a math delimiter. `\\$` keeps a real `$`
 * (escaped backslash, then a delimiter). `\\\$` is one visible backslash
 * plus a literal dollar. Inline code is left alone: CommonMark does not
 * treat backslashes inside a code span as escapes.
 */
function literalizeEscapedDollarSegment(segment: string): string {
  return segment.replace(/\\\\\\\$/g, `\\${LITERAL}`).replace(/(?<!\\)\\\$/g, LITERAL)
}

function literalizeEscapedDollarsOutsideCode(text: string): string {
  let out = ''
  let i = 0
  while (i < text.length) {
    if (text[i] !== '`') {
      const next = text.indexOf('`', i)
      const end = next === -1 ? text.length : next
      out += literalizeEscapedDollarSegment(text.slice(i, end))
      i = end
      continue
    }
    let n = 1
    while (i + n < text.length && text[i + n] === '`') n += 1
    const contentStart = i + n
    let j = contentStart
    let found = -1
    while (j < text.length) {
      if (text[j] !== '`') {
        j += 1
        continue
      }
      let m = 1
      while (j + m < text.length && text[j + m] === '`') m += 1
      if (m === n) {
        found = j
        break
      }
      j += m
    }
    if (found === -1) {
      out += literalizeEscapedDollarSegment(text.slice(i, i + n))
      i += n
      continue
    }
    out += text.slice(i, found + n)
    i = found + n
  }
  return out
}

/** A `|---|` delimiter row. Empty edge cells from a leading or trailing `|` are allowed. */
function isGfmSeparatorLine(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed || /[^|\-:\s]/.test(trimmed)) return false
  const parts = trimmed.split('|')
  let count = 0
  for (let i = 0; i < parts.length; i++) {
    const cell = parts[i].trim()
    if (!cell) {
      if (i !== 0 && i !== parts.length - 1) return false
      continue
    }
    if (!/^:?-+:?$/.test(cell)) return false
    count += 1
  }
  return count > 0
}

/** Header, delimiter, and body lines of each GFM table. Cell pipes win over `$` pairing. */
function gfmTableLineSet(lines: string[]): Set<number> {
  const inTable = new Set<number>()
  for (let i = 0; i < lines.length - 1; i++) {
    if (!lines[i].includes('|') || isGfmSeparatorLine(lines[i])) continue
    if (!isGfmSeparatorLine(lines[i + 1])) continue
    inTable.add(i)
    inTable.add(i + 1)
    let j = i + 2
    while (j < lines.length && lines[j].trim() !== '') {
      const trimmed = lines[j].trim()
      if (!trimmed.includes('|')) break
      if (/^(?:#{1,6}(?:\s|$)|```|~~~|>|[-*+]\s|\d+\.\s)/.test(trimmed)) break
      inTable.add(j)
      j += 1
    }
    i = j - 1
  }
  return inTable
}

/**
 * Split on cell `|`. `\|` stays in the cell (a literal pipe, not a boundary).
 * A pipe whose preceding character is `\` is escaped, matching markdown-it.
 */
function mapCellsOnUnescapedPipes(line: string, mapCell: (cell: string) => string): string {
  let out = ''
  let start = 0
  let i = 0
  while (i < line.length) {
    if (line[i] === '\\' && line[i + 1] === '|') {
      i += 2
      continue
    }
    if (line[i] === '|') {
      out += mapCell(line.slice(start, i))
      out += '|'
      i += 1
      start = i
      continue
    }
    i += 1
  }
  out += mapCell(line.slice(start))
  return out
}

/** Currency `$5 … $10` is not one `$...$` math span. `$5x+3$` is math. */
function isCurrencyLikeSpan(segment: string, open: number, close: number): boolean {
  const content = segment.slice(open + 1, close)
  if (!content.trim()) return true
  const opensOnDigit = /\d/.test(segment.charAt(open + 1))
  if (/\s$/.test(content) && opensOnDigit) return true
  if (/\d/.test(segment.charAt(close + 1))) return true
  const hasMathSyntax = /[\\^_=+*/<>{}]/.test(content)
  if (!hasMathSyntax && /[A-Za-z]{2,}\s+[A-Za-z]{2,}/.test(content)) return true
  return false
}

type MarkdownItInstance = InstanceType<typeof MarkdownIt>

interface ShieldedMath {
  text: string
  vault: Map<string, { body: string; display: boolean }>
}

function shieldMathInTableRows(text: string): ShieldedMath {
  const vault = new Map<string, { body: string; display: boolean }>()
  let idx = 0
  const stash = (full: string, body: string, display: boolean) => {
    const ph = TABLE_MATH_PH(idx++)
    vault.set(ph, { body, display })
    return ph
  }

  const needsTableShield = (body: string) => /(?<!\\)\|/.test(body) || body.includes('\\|')

  const shieldSegment = (line: string): string => {
    let out = line
    const maybe = (full: string, body: string, display: boolean) =>
      needsTableShield(body) ? stash(full, body, display) : full
    out = out.replace(/\$\$([\s\S]+?)\$\$/g, (full, body) => maybe(full, body, true))
    out = out.replace(/\\\[([\s\S]+?)\\\]/g, (full, body) => maybe(full, body, true))
    out = out.replace(/\\\(([\s\S]+?)\\\)/g, (full, body) => maybe(full, body, false))
    out = out.replace(/(?<!\\)\$([^$\n]+?)(?<!\\)\$/g, (full, body) => {
      if (isCurrencyLikeSpan(full, 0, full.length - 1)) return full
      return maybe(full, body, false)
    })
    return out
  }

  const lines = text.split('\n')
  const tableLines = gfmTableLineSet(lines)
  for (let i = 0; i < lines.length; i++) {
    if (!tableLines.has(i) || isGfmSeparatorLine(lines[i])) continue
    // Pair `$` inside one cell. An unescaped `|` is already a cell boundary.
    lines[i] = mapCellsOnUnescapedPipes(lines[i], shieldSegment)
  }
  return { text: lines.join('\n'), vault }
}

function restoreShieldedTableMath(
  html: string,
  vault: Map<string, { body: string; display: boolean }>
): string {
  let out = html
  for (const [ph, { body, display }] of vault.entries()) {
    const rendered = renderKatex(body.replace(/\\\|/g, '|'), display)
    out = out.split(ph).join(rendered)
  }
  return out
}

function configureFootnoteRenderers(md: MarkdownItInstance): void {
  md.renderer.rules.footnote_ref = (tokens, idx) => {
    const { id, label } = tokens[idx].meta as { id: number; label: string }
    const n = id + 1
    const safe = escapeHtmlAttr(label)
    return `<sup class="footnote-ref"><a href="#fn-${safe}" id="fnref-${safe}">${n}</a></sup>`
  }
  md.renderer.rules.footnote_block_open = () => '<section class="footnotes"><ol>\n'
  md.renderer.rules.footnote_block_close = () => '</ol></section>\n'
  md.renderer.rules.footnote_open = (tokens, idx) => {
    const label = (tokens[idx].meta as { label: string }).label
    return `<li id="fn-${escapeHtmlAttr(label)}" class="footnote-def">`
  }
  md.renderer.rules.footnote_close = () => '</li>\n'
  md.renderer.rules.footnote_anchor = (tokens, idx) => {
    const label = (tokens[idx].meta as { label: string }).label
    const safe = escapeHtmlAttr(label)
    return ` <a href="#fnref-${safe}" class="footnote-backref" aria-label="Back to reference">↩</a>`
  }
}

/**
 * Consume TeX before markdown-it's escape rule so `\,` / `\\` stay TeX, while
 * backticks still win at a leading `` ` `` (code spans are not math).
 */
function registerTexMath(md: MarkdownItInstance): void {
  md.inline.ruler.before('escape', 'tex_math', (state, silent) => {
    const src = state.src
    const pos = state.pos
    const max = state.posMax
    if (pos >= max) return false

    const pushHtml = (html: string) => {
      const tok = state.push('html_inline', '', 0)
      tok.content = html
    }
    const pushText = (value: string) => {
      const tok = state.push('text', '', 0)
      tok.content = value
    }

    if (src.startsWith('$$', pos) && !isEscaped(src, pos)) {
      let close = -1
      for (let i = pos + 2; i < max - 1; i++) {
        if (src.startsWith('$$', i) && !isEscaped(src, i)) {
          close = i
          break
        }
      }
      if (close === -1) return false
      const inner = src.slice(pos + 2, close)
      const full = src.slice(pos, close + 2)
      if (close === pos + 2 || hasUnescapedDollar(inner)) return false
      if (!silent) {
        if (crossesListItem(full) || isEllipsisExample(full)) pushText(leaveExample(full))
        else pushHtml(renderKatex(inner, true))
      }
      state.pos = close + 2
      return true
    }

    if (src.startsWith('\\[', pos)) {
      const close = src.indexOf('\\]', pos + 2)
      if (close === -1 || close > max) return false
      const inner = src.slice(pos + 2, close)
      const full = src.slice(pos, close + 2)
      if (!silent) {
        if (crossesListItem(full) || isEllipsisExample(full)) pushText(leaveExample(full))
        else pushHtml(renderKatex(inner, true))
      }
      state.pos = close + 2
      return true
    }

    if (src.startsWith('\\(', pos)) {
      const close = src.indexOf('\\)', pos + 2)
      if (close === -1 || close > max) return false
      const inner = src.slice(pos + 2, close)
      const full = src.slice(pos, close + 2)
      if (!silent) {
        if (isEllipsisExample(full)) pushText(leaveExample(full))
        else pushHtml(renderKatex(inner, false))
      }
      state.pos = close + 2
      return true
    }

    if (src[pos] === '$' && src[pos + 1] !== '$') {
      let close = -1
      for (let i = pos + 1; i < max; i++) {
        if (src[i] === '\n') {
          const rest = src.slice(pos, max)
          if (!/\\begin\{(?:cases|align\*?|pmatrix|bmatrix|matrix|array)\}/.test(rest)) break
          continue
        }
        if (src[i] === '$' && src[i + 1] !== '$' && !isEscaped(src, i)) {
          close = i
          break
        }
      }
      if (close === -1) return false
      const inner = src.slice(pos + 1, close)
      const full = src.slice(pos, close + 1)
      // A backtick inside the candidate belongs to a code span (`uses $, like `^foo$``).
      // Returning false lets the backtick rule win instead of swallowing it as TeX.
      if (inner.includes('`')) return false
      if (isEllipsisExample(full)) {
        // Consume `$...$`. Leaving it unparsed lets the closing `$` open a new span
        // (`$...$ (e.g., $a^2$` became the TeX source `(e.g.,`).
        if (!silent) pushText(leaveExample(full))
        state.pos = close + 1
        return true
      }
      if (isCurrencyLikeSpan(src.slice(pos, Math.min(max, close + 2)), 0, close - pos)) {
        return false
      }
      const isMultilineEnv =
        full.includes('\n') &&
        /\\begin\{(?:cases|align\*?|pmatrix|bmatrix|matrix|array)\}/.test(inner)
      if (full.includes('\n') && !isMultilineEnv) return false
      if (!silent) pushHtml(renderKatex(inner, isMultilineEnv))
      state.pos = close + 1
      return true
    }

    return false
  })
}

/** linkify: false — bare http(s)/www parity uses markdown-it linkify-it rules via replaceAutolinksOutsideCode */
const md = new MarkdownIt({ html: true, linkify: false, breaks: false, typographer: false })
md.use(footnote)
md.use(taskLists, { enabled: true, label: true, labelAfter: false })
configureFootnoteRenderers(md)
registerTexMath(md)

export function renderReferenceHtml(markdown: string): string {
  if (!markdown.trim()) return ''

  const { text: fenced, fences } = extractFences(markdown)
  let text = protectParenthesizedLabels(fenced)
  text = literalizeLeftoverDollars(text)
  text = literalizeEscapedDollarsOutsideCode(text)
  const shielded = shieldMathInTableRows(text)
  text = shielded.text

  let html = md.render(text)
  html = restoreShieldedTableMath(html, shielded.vault)

  const fenceHtml = (i: string) => {
    const block = fences[Number(i)]
    if (!block) return ''
    const escaped = block.content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const lang = block.language ? ` class="language-${block.language}"` : ''
    // Mermaid is a diagram in the product renderer. The reference keeps the
    // fence source in a code element (the signature compared against the
    // product, which retains that source beside the SVG). RTL blocks use
    // dir="auto" the same way the product does, so direction is comparable.
    if (block.language.toLowerCase() === 'mermaid') {
      return `<div class="mermaid-diagram" data-language="mermaid" dir="ltr"><pre class="mermaid-source" dir="ltr"><code class="language-mermaid" dir="ltr">${escaped}</code></pre></div>`
    }
    return `<pre dir="ltr"><code${lang} dir="ltr">${escaped}</code></pre>`
  }
  html = html.replace(/<p>%%F(\d+)%%<\/p>/g, (_m, i: string) => fenceHtml(i))
  html = html.replace(/%%F(\d+)%%/g, (_m, i: string) => fenceHtml(i))
  html = html.split(LITERAL).join('$')
  html = applyReferenceBlockDirection(html)

  return replaceAutolinksOutsideCode(html)
}

/** Same per-block dir="auto" the product renderer applies to prose structure. */
function applyReferenceBlockDirection(html: string): string {
  return html.replace(
    /<(p|li|td|th|h[1-6]|blockquote|ul|ol)\b(?![^>]*\bdir\s*=)/gi,
    '<$1 dir="auto"'
  )
}
