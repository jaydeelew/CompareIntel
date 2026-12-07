import { mapOutsideHtmlTags } from './htmlTags'

/**
 * Detect lines that are bare LaTeX (commands like \frac{}{}, \sqrt{}, etc.
 * without $, $$, \(\), or \[\] delimiters) and wrap them in $$ for display
 * math rendering.
 *
 * Must run AFTER code block extraction and BEFORE math delimiter extraction.
 */
export function wrapBareLatexBlocks(text: string): string {
  const lines = text.split('\n')
  const result: string[] = []
  let i = 0
  let insideMathBlock = false

  while (i < lines.length) {
    const trimmed = lines[i].trim()

    // List-prefixed openers (`- \[`, `1. $$`) must count as math-block start.
    // Otherwise the inner `\sqrt{...}` line is wrapped in $$ and KaTeX sees
    // `\[ $$c=\sqrt{} $$ \]` (Phi-4 prompt 05).
    if (!insideMathBlock && /^(?:[-*+]\s+|\d+\.\s+)?\\\[\s*$/.test(trimmed)) {
      insideMathBlock = true
      result.push(lines[i])
      i++
      continue
    }
    if (insideMathBlock && /^(?:[-*+]\s+|\d+\.\s+)?\\\]\s*$/.test(trimmed)) {
      insideMathBlock = false
      result.push(lines[i])
      i++
      continue
    }
    if (!insideMathBlock && /^(?:[-*+]\s+|\d+\.\s+)?\$\$\s*$/.test(trimmed)) {
      insideMathBlock = true
      result.push(lines[i])
      i++
      continue
    }
    if (insideMathBlock && /^(?:[-*+]\s+|\d+\.\s+)?\$\$\s*$/.test(trimmed)) {
      insideMathBlock = false
      result.push(lines[i])
      i++
      continue
    }

    if (insideMathBlock) {
      result.push(lines[i])
      i++
      continue
    }

    if (isBareLatexLine(trimmed)) {
      const blockLines: string[] = [lines[i]]
      i++

      while (i < lines.length) {
        const t = lines[i].trim()
        if (isBareLatexLine(t)) {
          blockLines.push(lines[i])
          i++
        } else if (!t && blockLines.length > 0) {
          let peek = i + 1
          while (peek < lines.length && !lines[peek].trim()) peek++
          if (peek < lines.length && isBareLatexLine(lines[peek].trim())) {
            blockLines.push(lines[i])
            i++
          } else {
            break
          }
        } else {
          break
        }
      }

      // Bare `\frac` / `\sqrt` lines stay as CommonMark text. Wrapping them in
      // `$$` is custom recovery, not a `$...$` math enhancement.
      result.push(...blockLines)
    } else {
      result.push(lines[i])
      i++
    }
  }

  return result.join('\n')
}

function isBareLatexLine(line: string): boolean {
  if (!line) return false

  // Skip lines that already use $...$ or $$...$$ — re-wrapping yields $$**$...$**$$, which
  // breaks /\$\$([^$]+?)\$\$/ extraction and leaves visible dollar delimiters in the UI.
  if (/(?<!\$)\$([^$\n]+?)\$(?!\$)/.test(line)) {
    return false
  }
  if (/\$\$[\s\S]*?\$\$/.test(line)) {
    return false
  }

  if (
    /^\$\$/.test(line) ||
    /\$\$$/.test(line) ||
    /^\\\[/.test(line) ||
    /\\\]$/.test(line) ||
    /^\\\(/.test(line) ||
    /\\\)$/.test(line)
  ) {
    return false
  }

  if (/\\\(/.test(line) && /\\\)/.test(line)) return false

  if (/^[-*+]\s/.test(line) || /^\d+\.\s/.test(line)) return false

  if (/^__/.test(line)) return false

  const hasBracedCmd = /\\(?:frac|sqrt|binom|overline|underline|hat|bar|vec|tilde|boxed)\s*\{/.test(
    line
  )

  // Detect Unicode math operators (∫, ∑, ∇, …) combined with LaTeX-style
  // subscript/superscript notation (_{…}, ^{…}) or Unicode subscript digits.
  // This catches model output that uses a mix of Unicode symbols and LaTeX
  // notation but omits math-mode delimiters entirely.
  const hasUnicodeMathOperators = /[∫∑∏∮∬∭∇∀∃∈∉]/.test(line)
  const hasLatexSubSup = /[_^]\{/.test(line) || /[₀₁₂₃₄₅₆₇₈₉]/.test(line)
  const hasUnicodeMath = hasUnicodeMathOperators && hasLatexSubSup

  if (!hasBracedCmd && !hasUnicodeMath) return false

  const proseStarters =
    /^(Note|Where|If|Let|For|The|Since|Because|When|Then|Given|Assume|Suppose|Corrected|Replaced|Using|This|That|Here|Thus|Hence|Therefore|Also|So|Now|To|From|By|In|On|At|As|With|We|It|A|An)\b/i
  if (proseStarters.test(line)) return false

  const cmdCount = (line.match(/\\[a-zA-Z]+/g) || []).length
  const unicodeMathCount = (line.match(/[∫∑∏∮∬∭∇∀∃∈∉∞αβγδεζηθικλμνξπρστυφχψωΓΔΘΛΞΠΣΥΦΨΩ]/g) || [])
    .length

  const stripped = line
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[{}_^$\\|]/g, ' ')
    .replace(/[=+\-*/<>()[\],.:;!?0-9∫∇⋅∂ε₀ρμσπ∞²³⁴⁵⁶⁷⁸⁹⁰¹]/g, ' ')
    .replace(/[∑∏∮∬∭∀∃∈∉αβγδζηθικλμνξστυφχψωΓΔΘΛΞΠΣΥΦΨΩ→←⇒⇐·×÷±≤≥≈≠⊂⊃∪∩∅ℂℕℝℤℚ₁₂₃₄₅₆₇₈₉−‒–—]/g, ' ')
    .replace(/[\u{1D400}-\u{1D433}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  const proseWords = (stripped.match(/[a-zA-Z]{3,}/g) || []).filter(
    w =>
      ![
        'sin',
        'cos',
        'tan',
        'log',
        'exp',
        'lim',
        'sup',
        'inf',
        'max',
        'min',
        'det',
        'dim',
        'ker',
        'deg',
        'gcd',
        'lcm',
      ].includes(w.toLowerCase())
  )

  return cmdCount + unicodeMathCount > proseWords.length
}

/**
 * Convert Unicode math symbols, Greek letters, bold math, subscripts/superscripts,
 * and bare function names into their LaTeX equivalents so the content can be
 * rendered by KaTeX after being wrapped in display-math delimiters.
 *
 * Called by wrapBareLatexBlocks on detected bare-math lines BEFORE they are
 * wrapped in $$ and extracted – i.e. before fixLatexIssues runs.
 */
export function normalizeUnicodeMath(text: string): string {
  let r = text

  // Dash / minus variants → ASCII hyphen-minus
  r = r.replace(/[−‒–—]/g, '-')

  // Unicode subscript digits → LaTeX subscripts
  r = r
    .replace(/₀/g, '_0')
    .replace(/₁/g, '_1')
    .replace(/₂/g, '_2')
    .replace(/₃/g, '_3')
    .replace(/₄/g, '_4')
    .replace(/₅/g, '_5')
    .replace(/₆/g, '_6')
    .replace(/₇/g, '_7')
    .replace(/₈/g, '_8')
    .replace(/₉/g, '_9')

  // Unicode superscript digits → LaTeX superscripts
  const supEntries: [string, string][] = [
    ['²', '2'],
    ['³', '3'],
    ['⁴', '4'],
    ['⁵', '5'],
    ['⁶', '6'],
    ['⁷', '7'],
    ['⁸', '8'],
    ['⁹', '9'],
    ['⁰', '0'],
    ['¹', '1'],
  ]
  for (const [uc, digit] of supEntries) {
    const escaped = uc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    r = r.replace(new RegExp(`([a-zA-Z0-9)\\]])${escaped}`, 'g'), `$1^{${digit}}`)
    r = r.replace(new RegExp(escaped, 'g'), `^{${digit}}`)
  }

  // Mathematical Bold letters (U+1D400‒U+1D433)
  r = r.replace(/[\u{1D400}-\u{1D419}]/gu, ch => {
    const offset = ch.codePointAt(0)! - 0x1d400
    return `\\mathbf{${String.fromCharCode(65 + offset)}}`
  })
  r = r.replace(/[\u{1D41A}-\u{1D433}]/gu, ch => {
    const offset = ch.codePointAt(0)! - 0x1d41a
    return `\\mathbf{${String.fromCharCode(97 + offset)}}`
  })

  // Blackboard-bold
  r = r
    .replace(/ℂ/g, '\\mathbb{C}')
    .replace(/ℕ/g, '\\mathbb{N}')
    .replace(/ℝ/g, '\\mathbb{R}')
    .replace(/ℤ/g, '\\mathbb{Z}')
    .replace(/ℚ/g, '\\mathbb{Q}')

  // Multi-char operators first to avoid partial matches (∭ before ∫, etc.)
  r = r
    .replace(/∭/g, '\\iiint ')
    .replace(/∬/g, '\\iint ')
    .replace(/∮/g, '\\oint ')
    .replace(/∫/g, '\\int ')
    .replace(/∑/g, '\\sum ')
    .replace(/∏/g, '\\prod ')
    .replace(/∇/g, '\\nabla ')
    .replace(/∂/g, '\\partial ')
    .replace(/∀/g, '\\forall ')
    .replace(/∃/g, '\\exists ')
    .replace(/∈/g, '\\in ')
    .replace(/∉/g, '\\notin ')
    .replace(/∞/g, '\\infty ')
    .replace(/→/g, '\\to ')
    .replace(/←/g, '\\leftarrow ')
    .replace(/⇒/g, '\\Rightarrow ')
    .replace(/⇐/g, '\\Leftarrow ')
    .replace(/±/g, '\\pm ')
    .replace(/×/g, '\\times ')
    .replace(/÷/g, '\\div ')
    .replace(/≤/g, '\\leq ')
    .replace(/≥/g, '\\geq ')
    .replace(/≈/g, '\\approx ')
    .replace(/≠/g, '\\neq ')
    .replace(/⊂/g, '\\subset ')
    .replace(/⊃/g, '\\supset ')
    .replace(/∪/g, '\\cup ')
    .replace(/∩/g, '\\cap ')
    .replace(/∅/g, '\\emptyset ')
    .replace(/⋅/g, '\\cdot ')
    .replace(/·/g, '\\cdot ')

  // Greek lowercase
  r = r
    .replace(/α/g, '\\alpha ')
    .replace(/β/g, '\\beta ')
    .replace(/γ/g, '\\gamma ')
    .replace(/δ/g, '\\delta ')
    .replace(/ε/g, '\\varepsilon ')
    .replace(/ζ/g, '\\zeta ')
    .replace(/η/g, '\\eta ')
    .replace(/θ/g, '\\theta ')
    .replace(/ι/g, '\\iota ')
    .replace(/κ/g, '\\kappa ')
    .replace(/λ/g, '\\lambda ')
    .replace(/μ/g, '\\mu ')
    .replace(/ν/g, '\\nu ')
    .replace(/ξ/g, '\\xi ')
    .replace(/π/g, '\\pi ')
    .replace(/ρ/g, '\\rho ')
    .replace(/σ/g, '\\sigma ')
    .replace(/τ/g, '\\tau ')
    .replace(/υ/g, '\\upsilon ')
    .replace(/φ/g, '\\varphi ')
    .replace(/χ/g, '\\chi ')
    .replace(/ψ/g, '\\psi ')
    .replace(/ω/g, '\\omega ')

  // Greek uppercase (only those that differ from Latin)
  r = r
    .replace(/Γ/g, '\\Gamma ')
    .replace(/Δ/g, '\\Delta ')
    .replace(/Θ/g, '\\Theta ')
    .replace(/Λ/g, '\\Lambda ')
    .replace(/Ξ/g, '\\Xi ')
    .replace(/Π/g, '\\Pi ')
    .replace(/Σ/g, '\\Sigma ')
    .replace(/Υ/g, '\\Upsilon ')
    .replace(/Φ/g, '\\Phi ')
    .replace(/Ψ/g, '\\Psi ')
    .replace(/Ω/g, '\\Omega ')

  // Bare math function names → \cmd (longer names first to avoid partial match)
  const fns = [
    'arcsin',
    'arccos',
    'arctan',
    'sinh',
    'cosh',
    'tanh',
    'sin',
    'cos',
    'tan',
    'cot',
    'sec',
    'csc',
    'log',
    'ln',
    'exp',
    'lim',
    'max',
    'min',
    'sup',
    'det',
    'dim',
    'ker',
    'deg',
    'gcd',
    'infty',
  ]
  fns.forEach(fn => {
    r = r.replace(new RegExp(`(?<!\\\\)\\b${fn}\\b`, 'g'), `\\${fn}`)
  })
  r = r.replace(/(?<!\\)\binf\b(?!ty)/g, '\\inf')

  // Collapse runs of spaces
  r = r.replace(/ {2,}/g, ' ')

  return r
}

const DELIMITED_MATH_RE =
  /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<![\\$])\$(?!\$)[^$\n]+?(?<!\\)\$/g

export function fixLatexIssues(text: string): string {
  let fixed = text

  fixed = fixed
    // eslint-disable-next-line no-control-regex -- intentionally match backspace to convert to \b
    .replace(/\x08/g, '\\b')
    .replace(/\f/g, '\\f')
    .replace(/\t/g, '\\t')
    .replace(/\v/g, '\\v')
  fixed = fixed.replace(/\r(?!\n)/g, '\\r')

  fixed = fixed.replace(/^\\\[\s*$/gm, '')
  fixed = fixed.replace(/^\\\]\s*$/gm, '')
  fixed = fixed.replace(/^\$\$\s*$/gm, '')

  const commands = [
    'frac',
    'boxed',
    'sqrt',
    'sum',
    'prod',
    'int',
    'lim',
    'sin',
    'cos',
    'tan',
    'log',
    'ln',
    'exp',
  ]
  const operators = [
    'neq',
    'leq',
    'geq',
    'cdot',
    // Removed 'times' - the plain English word should not be converted to \times
    // Only the × Unicode symbol should be converted (handled elsewhere)
    'div',
    'pm',
    'mp',
    'approx',
    'equiv',
    'sim',
    'infty',
  ]
  // `div` inside `<div align="center">` is a tag name, not `\div`. The same
  // word-boundary pass must not rewrite any tag or attribute.
  fixed = mapOutsideHtmlTags(fixed, chunk => {
    let next = chunk
    commands.forEach(cmd => {
      next = next.replace(new RegExp(`(?<!\\\\)\\b${cmd}\\{`, 'g'), `\\${cmd}{`)
      next = next.replace(new RegExp(`(?<!\\\\)\\b${cmd}([_^])`, 'g'), `\\${cmd}$1`)
    })
    operators.forEach(op => {
      next = next.replace(new RegExp(`(?<!\\\\)\\b${op}\\b`, 'g'), `\\${op}`)
    })
    return next
  })

  fixed = fixed.replace(/\\left\(/g, '(').replace(/\\right\)/g, ')')
  fixed = fixed.replace(/\\left\[/g, '[').replace(/\\right\]/g, ']')
  fixed = fixed.replace(/\\left\\\{/g, '\\{').replace(/\\right\\\}/g, '\\}')

  fixed = fixed.replace(/\(\s*\\boxed\{([^}]+)\}\s*\)\.?/g, '\\boxed{$1}')
  fixed = fixed.replace(/\[\s*\\boxed\{([^}]+)\}\s*\]\.?/g, '\\boxed{$1}')
  fixed = fixed.replace(/\\boxed\{\s*\(\s*([^)]+)\s*\)\s*\}/g, '\\boxed{$1}')
  fixed = fixed.replace(/\\boxed\{\s*\[\s*([^\]]+)\s*\]\s*\}/g, '\\boxed{$1}')

  fixed = fixed.replace(/\(\(\s*([^()]+)\s*\)\)/g, '( $1 )')

  fixed = fixed.replace(/\(-\s*\(-\s*(\d+)\s*\)\s*\)/g, '(-(-$1))')
  fixed = fixed.replace(/--(\d+)/g, '-(-$1)')
  fixed = fixed.replace(/\(--(\d+)\)/g, '(-(-$1))')

  fixed = fixed.replace(/√(\d+)/g, '\\sqrt{$1}')
  // Two-digit "(25)" and a prose "±" are text. The same characters inside
  // a math span are juxtaposition and a plus-minus.
  fixed = fixed.replace(DELIMITED_MATH_RE, math =>
    math.replace(/\((\d)(\d)\)/g, '($1 \\cdot $2)').replace(/±+/g, '\\pm')
  )
  // `×` stays literal in prose (e.g. "a 2×2 matrix"); `\times` would show as raw text there
  fixed = fixed.replace(DELIMITED_MATH_RE, math =>
    math.replace(/×/g, '\\times').replace(/\((\d+)\\times(\d+)\)/g, '($1 \\times $2)')
  )

  // Math minus (U+2212) and figure dash may appear in leftover TeX.
  // Typographic en/em dashes in prose are CommonMark text, not hyphens.
  fixed = fixed.replace(/−/g, '-')
  fixed = fixed.replace(/‒/g, '-')

  fixed = fixed.replace(/fracdx\[([^\]]+)\]/g, '\\frac{d}{dx}[$1]')
  fixed = fixed.replace(/fracd([a-z])\[([^\]]+)\]/g, '\\frac{d}{d$1}[$2]')

  fixed = fixed.replace(/\\boxed\{[^}]*style="[^"]*"[^}]*\}/g, match => {
    const content = match
      .replace(/\\boxed\{/, '')
      .replace(/\}$/, '')
      .replace(/<[^>]*>/g, '')
      .replace(/style="[^"]*"/g, '')
      .trim()
    return `\\boxed{${content}}`
  })

  return fixed
}
