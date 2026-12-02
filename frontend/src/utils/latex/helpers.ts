import katex from 'katex'

import type { ModelRendererConfig } from '../../types/rendererConfig'

import { LITERAL_DOLLAR, literalDollarsToLatex } from './protection'
import { repairKatexSource } from './repairTex'

const DEFAULT_KATEX_OPTIONS = {
  throwOnError: false,
  strict: false,
  trust: (context: { command?: string }) =>
    ['\\url', '\\href', '\\includegraphics'].includes(context.command || ''),
  macros: {
    '\\eqref': '\\href{###1}{(\\text{#1})}',
  },
  maxSize: 500,
  maxExpand: 1000,
}

/**
 * Rendered KaTeX is spliced back into text that still goes through line-based markdown
 * regexes (tables, emphasis, headings). Keep it on one line (SVG path data contains
 * newlines) and entity-encode characters those regexes treat as syntax, e.g. the `_` in
 * the `\sum_{i=1}` annotation or a `|` in `|x|`.
 */
const protectRenderedMath = (html: string): string =>
  html.replace(/\n/g, ' ').replace(/[_*|$`~[\]]/g, c => `&#${c.charCodeAt(0)};`)

export interface SafeRenderKatexOptions {
  /** Apply GFM table-cell `\\|` → `|` before KaTeX (absolute value, not norm). */
  gfmTableCell?: boolean
}

function prepareKatexSource(latex: string, gfmTableCell?: boolean): string {
  let cleanLatex = literalDollarsToLatex(latex)
    .trim()
    .replace(/<[^>]*>/g, '')
    .replace(/style="[^"]*"/g, '')

  if (gfmTableCell) {
    cleanLatex = cleanLatex.replace(/\\\|/g, '|')
  }

  return cleanLatex
    .replace(/\\\)\s*$/, '')
    .replace(/\\\]\s*$/, '')
    .trim()
}

function katexTrust(katexOptions: ModelRendererConfig['katexOptions'] | undefined) {
  const trustValue = katexOptions?.trust ?? DEFAULT_KATEX_OPTIONS.trust
  if (Array.isArray(trustValue)) {
    return (context: { command?: string }) => trustValue.includes(context.command || '')
  }
  return trustValue
}

interface KatexAttempt {
  html: string
  ok: boolean
}

function attemptKatex(
  source: string,
  displayMode: boolean,
  katexOptions: ModelRendererConfig['katexOptions'] | undefined
): KatexAttempt {
  if (!source) return { html: '', ok: true }
  const options = {
    ...DEFAULT_KATEX_OPTIONS,
    ...katexOptions,
    trust: katexTrust(katexOptions),
    displayMode,
  }
  try {
    const html = katex.renderToString(source, options)
    return { html, ok: !html.includes('katex-error') }
  } catch {
    return { html: '', ok: false }
  }
}

/** Broken array / doubled-brace / nested-delimiter source, not an unrelated typo. */
function isRecoverableMathFailure(source: string): boolean {
  if (/\\begin\{array\}(?!\s*\{)/.test(source)) return true
  if (/\\begin\{array\}/.test(source) && /&/.test(source)) return true
  if (/__DISPLAY_MATH_\d+__/.test(source)) return true
  if (/^(?:\\[ \t]+)?\\\(/.test(source.trim())) return true
  if (/\{\{/.test(source) && /\\(?:right|end)\b/.test(source)) return true
  return false
}

function escapeFallbackText(source: string): string {
  return source
    .split(LITERAL_DOLLAR)
    .join('$')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/**
 * Readable stand-in when recovery still cannot parse. Not KaTeX's red error span.
 */
function gracefulMathFallback(source: string, displayMode: boolean): string {
  const style = displayMode
    ? 'display:block;overflow-x:auto;max-width:100%;white-space:pre-wrap;margin:0.75em 0;color:inherit;'
    : 'overflow-x:auto;max-width:100%;white-space:pre-wrap;color:inherit;'
  return `<span class="katex-source-fallback" style="${style}">${escapeFallbackText(source.trim())}</span>`
}

export const safeRenderKatex = (
  latex: string,
  displayMode: boolean,
  katexOptions?: ModelRendererConfig['katexOptions'],
  renderOptions?: SafeRenderKatexOptions
): string => {
  const cleanLatex = prepareKatexSource(latex, renderOptions?.gfmTableCell)
  if (!cleanLatex) return ''

  const first = attemptKatex(cleanLatex, displayMode, katexOptions)
  if (first.ok) return protectRenderedMath(first.html)

  if (isRecoverableMathFailure(cleanLatex)) {
    const repaired = repairKatexSource(cleanLatex)
    if (repaired && repaired !== cleanLatex) {
      const second = attemptKatex(repaired, displayMode, katexOptions)
      if (second.ok) return protectRenderedMath(second.html)
    }
    const shown = repairKatexSource(cleanLatex) || cleanLatex
    return gracefulMathFallback(shown, displayMode)
  }

  if (first.html) return protectRenderedMath(first.html)

  const style = displayMode
    ? 'display: block; border: 1px solid #ccc; padding: 8px; margin: 8px 0; background: #f9f9f9;'
    : 'border: 1px solid #ccc; padding: 2px 4px; background: #f9f9f9;'
  return `<span style="${style} font-family: monospace; font-size: 0.9em;">${escapeFallbackText(latex.trim())}</span>`
}

export const looksMathematical = (content: string): boolean => {
  if (
    /\\(frac|int|sum|sqrt|cdot|times|neq|leq|geq|alpha|beta|gamma|pi|theta|infty|partial)\b/.test(
      content
    )
  ) {
    return true
  }
  if (/[=+\-×·÷±≠≤≥≈∞∑∏∫√²³⁴⁵⁶⁷⁸⁹⁰¹]/.test(content)) {
    return true
  }
  if (/[a-z0-9]\^[0-9{]/.test(content) || /[a-z0-9][²³⁴⁵⁶⁷⁸⁹⁰¹]/.test(content)) {
    return true
  }
  // `dx` / `dy` are derivatives. A `d` inside a word (`Product`, `rendered`) is not.
  if (/[a-z]'/.test(content) || /(?:^|[^a-z])d[a-z](?:[^a-z]|$)/.test(content)) {
    return true
  }
  return false
}

export const convertSquareRoots = (content: string): string => {
  let result = content

  const findMatchingParen = (str: string, startPos: number): number => {
    let depth = 1
    let pos = startPos + 1
    while (pos < str.length && depth > 0) {
      if (str[pos] === '(') depth++
      else if (str[pos] === ')') depth--
      pos++
    }
    return depth === 0 ? pos - 1 : -1
  }

  let searchPos = 0
  while (searchPos < result.length) {
    const sqrtIndex = result.indexOf('√', searchPos)
    if (sqrtIndex === -1) break

    if (sqrtIndex + 1 < result.length && result[sqrtIndex + 1] === '(') {
      const openParenPos = sqrtIndex + 1
      const closeParenPos = findMatchingParen(result, openParenPos)

      if (closeParenPos !== -1) {
        const innerContent = result.substring(openParenPos + 1, closeParenPos)
        result =
          result.substring(0, sqrtIndex) +
          `\\sqrt{${innerContent}}` +
          result.substring(closeParenPos + 1)
        searchPos = sqrtIndex + `\\sqrt{${innerContent}}`.length
        continue
      }
    }

    if (sqrtIndex + 1 < result.length && /^\d+/.test(result.substring(sqrtIndex + 1))) {
      const match = result.substring(sqrtIndex + 1).match(/^\d+/)
      if (match) {
        const num = match[0]
        result =
          result.substring(0, sqrtIndex) +
          `\\sqrt{${num}}` +
          result.substring(sqrtIndex + 1 + num.length)
        searchPos = sqrtIndex + `\\sqrt{${num}}`.length
        continue
      }
    }

    if (sqrtIndex + 1 < result.length && /^[a-zA-Z]+/.test(result.substring(sqrtIndex + 1))) {
      const match = result.substring(sqrtIndex + 1).match(/^[a-zA-Z]+/)
      if (match) {
        const letters = match[0]
        result =
          result.substring(0, sqrtIndex) +
          `\\sqrt{${letters}}` +
          result.substring(sqrtIndex + 1 + letters.length)
        searchPos = sqrtIndex + `\\sqrt{${letters}}`.length
        continue
      }
    }

    searchPos = sqrtIndex + 1
  }

  return result
}

export const looksProse = (content: string): boolean => {
  if (/https?:\/\//.test(content)) return true

  if (content.match(/[a-zA-Z]{15,}/) && !looksMathematical(content)) return true

  if (
    /^(where|note|for example|i\.e\.|e\.g\.|etc\.|see|vs\.|antiderivative|a constant|to |for |in |on |at |of |with |from |by )/i.test(
      content
    )
  ) {
    return true
  }

  if (/\s+(or|and)\s+/i.test(content)) {
    return true
  }

  const prosePhrases = [
    /coefficient\s+of/i,
    /constant\s+term/i,
    /leading\s+coefficient/i,
    /degree\s+of/i,
    /solution\s+to/i,
    /roots?\s+of/i,
    /value\s+of/i,
    /equation\s+of/i,
    /graph\s+of/i,
    /derivative\s+of/i,
    /integral\s+of/i,
  ]
  if (prosePhrases.some(pattern => pattern.test(content))) {
    return true
  }

  const wordCount = content.trim().split(/\s+/).length
  if (wordCount > 2) {
    if (
      wordCount > 3 ||
      /^(the|a|an)\s+/i.test(content) ||
      /\s+(of|to|for|in|on|at|with|from|by)\s+/i.test(content)
    ) {
      return true
    }
  }
  if (wordCount > 2 && !looksMathematical(content)) return true

  if (wordCount > 15 && !looksMathematical(content)) return true

  return false
}
