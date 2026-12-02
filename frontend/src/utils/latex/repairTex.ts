/**
 * Recover model LaTeX that KaTeX rejects, after a first render has failed.
 * Valid math is never passed through here.
 *
 * - `\begin{array}` with no column spec, or with `&=` and too few columns,
 *   becomes `aligned` (or a one-column array when there is no `&`).
 * - An extra `{` before `\right` / `\end` (doubled braces) is closed.
 * - A math body that is only `\ \(` … `\)` or `\(` … `\)` is unwrapped,
 *   because `\(` is not a command inside math mode.
 */

function isEscaped(src: string, index: number): boolean {
  let slashes = 0
  for (let i = index - 1; i >= 0 && src[i] === '\\'; i--) slashes += 1
  return slashes % 2 === 1
}

function columnCount(spec: string): number {
  return (spec.match(/[lcr]/g) || []).length
}

function maxAmpersands(body: string): number {
  let max = 0
  for (const row of body.split(/\\\\/)) {
    const count = (row.match(/&/g) || []).length
    if (count > max) max = count
  }
  return max
}

/** `\begin{array}` lacking a usable column spec, including aligned-style `&=`. */
export function repairArrayEnvironments(src: string): string {
  return src.replace(
    /\\begin\{array\}(\s*\{[^{}]*\})?([\s\S]*?)\\end\{array\}/g,
    (full, spec: string | undefined, body: string) => {
      const amps = maxAmpersands(body)
      if (!spec) {
        if (amps > 0) return `\\begin{aligned}${body}\\end{aligned}`
        return `\\begin{array}{c}${body}\\end{array}`
      }
      const cols = columnCount(spec)
      if (amps > 0 && cols < amps + 1) {
        return `\\begin{aligned}${body}\\end{aligned}`
      }
      return full
    }
  )
}

/**
 * Close groups that are still open at `\right`, `\end`, or the end.
 * A `}` when nothing is open is dropped. `\{` / `\}` are left alone.
 */
export function repairUnbalancedBraces(src: string): string {
  let depth = 0
  let out = ''
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if ((ch === '{' || ch === '}') && isEscaped(src, i)) {
      out += ch
      continue
    }
    if (ch === '{') {
      depth += 1
      out += ch
      continue
    }
    if (ch === '}') {
      if (depth === 0) continue
      depth -= 1
      out += ch
      continue
    }
    if (ch === '\\' && (src.startsWith('\\right', i) || src.startsWith('\\end', i))) {
      while (depth > 0) {
        out += '}'
        depth -= 1
      }
    }
    out += ch
  }
  while (depth > 0) {
    out += '}'
    depth -= 1
  }
  return out
}

/** Strip a leading backslash-space and a delimiter pair that wraps the whole body. */
export function unwrapDelimitedMathBody(src: string): string {
  let s = src.trim()
  for (let guard = 0; guard < 4; guard++) {
    const stripped = s.replace(/^(?:\\[ \t]+)+/, '')
    if (stripped !== s) {
      s = stripped.trim()
      continue
    }
    if (s.startsWith('\\(') && s.endsWith('\\)')) {
      s = s.slice(2, -2).trim()
      continue
    }
    // prepareKatexSource drops a trailing `\)` / `\]` before recovery runs.
    if (s.startsWith('\\(') && !s.includes('\\)')) {
      s = s.slice(2).trim()
      continue
    }
    if (s.startsWith('\\[') && s.endsWith('\\]')) {
      s = s.slice(2, -2).trim()
      continue
    }
    if (s.startsWith('\\[') && !s.includes('\\]')) {
      s = s.slice(2).trim()
      continue
    }
    break
  }
  return s
}

export function repairKatexSource(src: string): string {
  return repairUnbalancedBraces(repairArrayEnvironments(unwrapDelimitedMathBody(src)))
}

/**
 * A backslash-space (markdown escaped space) glued to `\(` is not part of the
 * delimiter. `\ \((a+b)^{m}\)` should parse as inline math.
 */
export function normalizeBackslashSpaceBeforeInlineDelim(text: string): string {
  return text.replace(/(?<!\\)\\[ \t]+(?=\\\()/g, '')
}
