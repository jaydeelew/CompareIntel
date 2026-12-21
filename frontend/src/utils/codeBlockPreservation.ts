/**
 * Code Block Preservation System
 *
 * Critical: Code blocks must be preserved exactly as received.
 * This system extracts code blocks before processing and restores them after.
 */

import { isInsideOuterDisplayMath } from './latex/mathRenderer'
import logger from './logger'

/**
 * Represents a code block that has been extracted
 */
export interface CodeBlock {
  /** Unique identifier for this code block */
  id: string
  /** Language identifier (if specified) */
  language: string
  /** Original code content */
  content: string
  /** Start position in original text */
  startIndex: number
  /** End position in original text */
  endIndex: number
  /** Placeholder that replaces the code block */
  placeholder: string
}

/**
 * Result of code block extraction
 */
export interface CodeBlockExtraction {
  /** Text with code blocks replaced by placeholders */
  text: string
  /** Array of extracted code blocks */
  blocks: CodeBlock[]
  /** Map of placeholder -> code block for quick lookup */
  placeholderMap: Map<string, CodeBlock>
}

function linePrefix(text: string, index: number): string {
  const lineStart = text.lastIndexOf('\n', index - 1) + 1
  return text.slice(lineStart, index)
}

/** Line-start fence (≤3 spaces) or mid-paragraph prose before ```. */
function isFenceOpenerPrefix(prefix: string): boolean {
  if (/^[ \t]{0,3}$/.test(prefix)) return true
  if (/^[ \t]{4,}$/.test(prefix)) return false
  if (/^[ \t]{0,3}(?:>[ \t]*)+$/.test(prefix)) return false
  return /\S/.test(prefix)
}

function isBlockquoteOnlyPrefix(prefix: string): boolean {
  return /^[ \t]{0,3}(?:>[ \t]*)+$/.test(prefix)
}

/**
 * A fence indented past 3 spaces is still a fence when it sits in a list item.
 * CommonMark measures that indent from the item's content column (`1.  ` is 4,
 * `- ` is 2), and allows 0–3 more spaces. A top-level 4-space ``` is indented
 * code, not a fence — treating it as one swallows the next real fence.
 */
function openListContentColumn(text: string, lineStart: number): number | null {
  let end = lineStart
  while (end > 0) {
    const start = text.lastIndexOf('\n', end - 2) + 1
    const line = text.slice(start, end - 1)
    end = start
    if (line.trim() === '') continue
    const item = /^([ \t]*)(?:([-*•])|(\d+[.)]))([ \t]+)\S/.exec(line)
    if (item) {
      return item[1].length + (item[2] || item[3]).length + item[4].length
    }
    if (/^[ \t]+\S/.test(line)) continue
    return null
  }
  return null
}

function stripFenceIndent(content: string, indent: number): string {
  if (indent <= 0) return content
  return content.replace(new RegExp(`^[ \\t]{0,${indent}}`, 'gm'), '')
}

function stripBlockquoteLinePrefix(line: string): string {
  return line.replace(/^[ \t]{0,3}(?:>[ \t]*)*/, '')
}

/** Length of a run of `char` starting at `index`. */
function fenceRunLength(text: string, index: number, char: string): number {
  let n = 0
  while (index + n < text.length && text[index + n] === char) n += 1
  return n
}

/**
 * CommonMark closer: same fence character, length >= opener, 0–maxIndent
 * leading spaces. Trailing text after the run is left in the document so
 * mid-paragraph closers such as "``` should remain unchanged." still close.
 */
function findClosingFence(
  text: string,
  from: number,
  char: string,
  minLen: number,
  maxIndent: number
): { lineStart: number; index: number; length: number } | null {
  let cursor = from
  while (cursor < text.length) {
    const newline = text.indexOf('\n', cursor)
    const lineEnd = newline === -1 ? text.length : newline
    const line = text.slice(cursor, lineEnd)
    const indent = /^[ \t]*/.exec(line)?.[0].length ?? 0
    if (indent <= maxIndent && line[indent] === char) {
      const run = fenceRunLength(line, indent, char)
      if (run >= minLen) return { lineStart: cursor, index: cursor + indent, length: run }
    }
    if (newline === -1) break
    cursor = newline + 1
  }
  return null
}

function backtickInfoHasBacktick(char: string, info: string): boolean {
  return char === '`' && info.includes('`')
}

function extractFencedCodeBlocks(
  text: string,
  blocks: CodeBlock[],
  placeholderMap: Map<string, CodeBlock>,
  nextPlaceholder: () => string
): string {
  let cursor = 0
  let out = ''
  while (cursor < text.length) {
    const tickBack = text.indexOf('```', cursor)
    const tickTilde = text.indexOf('~~~', cursor)
    if (tickBack === -1 && tickTilde === -1) {
      out += text.slice(cursor)
      break
    }
    const tick =
      tickBack === -1 ? tickTilde : tickTilde === -1 ? tickBack : Math.min(tickBack, tickTilde)
    const fenceChar = tick === tickTilde ? '~' : '`'
    const fenceLen = fenceRunLength(text, tick, fenceChar)
    const marker = fenceChar.repeat(Math.max(fenceLen, 3))
    const prefix = linePrefix(text, tick)
    const indent = /^[ \t]*$/.test(prefix) ? prefix.length : -1
    const lineStartForList = text.lastIndexOf('\n', tick - 1) + 1
    const listCol = indent > 3 ? openListContentColumn(text, lineStartForList) : null
    const listFence = listCol !== null && indent >= listCol && indent <= listCol + 3
    const blockquoteFence = isBlockquoteOnlyPrefix(prefix)
    if (!isFenceOpenerPrefix(prefix) && !blockquoteFence && !listFence) {
      out += text.slice(cursor, tick + fenceLen)
      cursor = tick + fenceLen
      continue
    }
    if (blockquoteFence) {
      const lineStart = text.lastIndexOf('\n', tick - 1) + 1
      const lineEndIdx = text.indexOf('\n', tick)
      const lineEnd = lineEndIdx === -1 ? text.length : lineEndIdx
      const rawLine = text.slice(lineStart, lineEnd)
      const workLine = stripBlockquoteLinePrefix(rawLine)
      const relTick = workLine.indexOf(marker)
      const openerLine = relTick === -1 ? '' : workLine.slice(relTick)
      const lineOpener = new RegExp(`^${marker}([a-zA-Z0-9+#-]*)[ \\t]*$`).exec(openerLine)
      if (!lineOpener || backtickInfoHasBacktick(fenceChar, openerLine.slice(marker.length))) {
        out += text.slice(cursor, tick + fenceLen)
        cursor = tick + fenceLen
        continue
      }
      const lang = (lineOpener[1] || '').trim()
      const contentLines: string[] = []
      let scan = lineEnd < text.length ? lineEnd + 1 : text.length
      let closeEnd = -1
      const quoteCloser = new RegExp(`^[ \\t]{0,3}${fenceChar}{${fenceLen},}[ \\t]*$`)
      let reachedEof = false
      while (scan < text.length) {
        const ls = scan
        const leIdx = text.indexOf('\n', scan)
        const le = leIdx === -1 ? text.length : leIdx
        const raw = text.slice(ls, le)
        const stripped = stripBlockquoteLinePrefix(raw)
        if (quoteCloser.test(stripped)) {
          closeEnd = leIdx === -1 ? text.length : le + 1
          break
        }
        if (raw.trim() === '' && !/^[ \t]{0,3}>/.test(raw)) {
          break
        }
        if (raw.trim() !== '' && !/^[ \t]{0,3}>/.test(raw)) {
          break
        }
        contentLines.push(stripped)
        if (leIdx === -1) {
          reachedEof = true
          scan = text.length
          break
        }
        scan = le + 1
      }
      if (closeEnd === -1 && (reachedEof || scan >= text.length)) {
        // CommonMark: an unclosed fence runs to the end of the container / document.
        closeEnd = text.length
      }
      if (closeEnd === -1) {
        out += text.slice(cursor, tick + fenceLen)
        cursor = tick + fenceLen
        continue
      }
      const placeholder = nextPlaceholder()
      const block: CodeBlock = {
        id: `block-${blocks.length}`,
        language: lang,
        content: contentLines.join('\n').replace(/^\n+|\n+$/g, ''),
        startIndex: lineStart,
        endIndex: closeEnd,
        placeholder,
      }
      blocks.push(block)
      placeholderMap.set(placeholder, block)
      // Keep the blockquote marker prefix so markBlockquotes stays one contiguous run.
      out += text.slice(cursor, lineStart) + prefix + placeholder
      cursor = closeEnd
      continue
    }
    // Line-start fences keep PR 216's "rest of the line is the info string"
    // so ````markdown` is one opener. Mid-paragraph openers (Llama 3.3) may
    // only have a language token before the newline — prose after ``` is not a fence.
    // `~~~` is the other CommonMark fence. A run of two tildes stays strikethrough.
    const lineStartFence = indent >= 0 && indent <= 3
    const openingFence = lineStartFence || listFence
    const openerRe = openingFence
      ? new RegExp(`^${marker}([a-zA-Z0-9+#-]*)([^\\n]*)(?:\\n|$)`)
      : new RegExp(`^${marker}([a-zA-Z0-9+#-]*)[ \\t]*(?:\\n|$)`)
    const opener = openerRe.exec(text.slice(tick))
    const infoRest = opener ? (openingFence ? opener[2] || '' : '') : ''
    if (!opener || backtickInfoHasBacktick(fenceChar, `${opener[1] || ''}${infoRest}`)) {
      out += text.slice(cursor, tick + fenceLen)
      cursor = tick + fenceLen
      continue
    }
    const maxCloserIndent = listFence ? (listCol ?? 0) + 3 : 3
    const contentStart = tick + opener[0].length
    const closer = findClosingFence(text, contentStart, fenceChar, fenceLen, maxCloserIndent)
    // CommonMark/GFM: a fence with no closer runs to the end of the document.
    const contentEnd = closer ? closer.lineStart : text.length
    const blockEnd = closer ? closer.index + closer.length : text.length
    let content = text.slice(contentStart, contentEnd)
    if (listFence) content = stripFenceIndent(content, indent)
    const lang = (opener[1] || '').trim()
    const placeholder = nextPlaceholder()
    const block: CodeBlock = {
      id: `block-${blocks.length}`,
      language: lang,
      content: content.replace(/^\n+|\n+$/g, ''),
      startIndex: tick,
      endIndex: blockEnd,
      placeholder,
    }
    blocks.push(block)
    placeholderMap.set(placeholder, block)
    out += text.slice(cursor, tick) + placeholder
    cursor = blockEnd
  }
  return out
}

/**
 * Extract all code blocks from text and replace with placeholders
 *
 * Handles:
 * - Fenced code blocks (```language or ~~~language), length >= 3
 * - Unclosed fences that run to the end of the document (CommonMark/GFM)
 * - Fences with no language, or language text / plaintext
 * - Fences indented under a list item
 * - CRLF and CR line endings (normalized to LF before scanning)
 * - Indented code blocks (4+ spaces)
 * - Nested code blocks (a closer must be at least as long as the opener)
 * - Code blocks containing math-like content
 * - Code blocks containing dollar signs
 *
 * @param text - Original text containing code blocks
 * @returns Extraction result with placeholders and code blocks
 */
export function extractCodeBlocks(text: string): CodeBlockExtraction {
  const blocks: CodeBlock[] = []
  const placeholderMap = new Map<string, CodeBlock>()
  let processed = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  let blockCounter = 0

  // A fenced block needs a newline after the info string and a closer at the
  // start of a line (0–3 spaces). The opener may sit mid-paragraph when the
  // rest of that line is only the info string (`The code block ```python`),
  // which is how Llama 3.3 70B wrote prompt 06. Not a fence:
  // - same-line `` ``` ``` `` (table cell bug 27)
  // - prose after the opener (`Use ``` for fences`)
  // - a 4-space indent (that closer cannot be a 0–3 space fence, so treating
  //   it as an opener swallows the next real fence and the math after it)
  // Blockquote-prefixed fences (`> ```python`, `> > ```js`) strip `> ` per line.
  processed = extractFencedCodeBlocks(processed, blocks, placeholderMap, () => {
    const placeholder = `__CODE_BLOCK_${blockCounter}__`
    blockCounter++
    return placeholder
  })

  // Then, extract indented code blocks (4+ spaces at start of line)
  // We need to be careful not to match regular indented text
  // Indented code blocks are consecutive lines starting with 4+ spaces
  // Only extract if it looks like code (has code-like patterns, not prose)
  const indentedBlockRegex = /(?:^|\n)((?: {4,}|\t+).*(?:\n(?: {4,}|\t+).*)*)/gm

  processed = processed.replace(indentedBlockRegex, (match, content, offset) => {
    // Skip if this is already a placeholder
    if (match.includes('__CODE_BLOCK_')) {
      return match
    }

    // Indented `&=` lines inside $$...$$ / \[...\] are align continuations,
    // not markdown code (GLM 5.3 06 leaked __CODE_BLOCK_ into KaTeX).
    const start = typeof offset === 'number' ? offset : 0
    if (isInsideOuterDisplayMath(processed, start + (match.startsWith('\n') ? 1 : 0))) {
      return match
    }

    // Skip if too short (probably not a code block)
    if (match.trim().length < 10) {
      return match
    }

    // Skip if this contains markdown formatting (bold, italic, links, headers, lists)
    // This includes:
    // - Bold: ** or __
    // - Links: [text](url)
    // - Headers: #
    // - List markers: * , - , + , or numbered lists like 1.
    if (match.match(/\*\*|__|\[.*\]\(|#+\s/)) {
      return match // Probably markdown, not code
    }

    // Skip if this looks like markdown list items (indented lists are common in markdown)
    // Check for lines that start with list markers after the indentation
    const listMarkerPattern = /^\s*[*\-+]\s+|^\s*\d+\.\s+/m
    if (listMarkerPattern.test(match)) {
      return match // This is a markdown list, not code
    }

    // Skip if this contains LaTeX delimiters - it should be processed as math, not code
    // Check for display math delimiters: $$, \[, \]
    // This prevents LaTeX formulas from being extracted as code blocks
    const latexDelimiters = [
      /\$[^$]*\$/, // Inline math: $...$
      /\$\$[\s\S]*?\$\$/, // Display math: $$...$$
      /\\\([\s\S]*?\\\)/, // Inline math: \(...\)
      /\\\[[\s\S]*?\\\]/, // Display math: \[...\]
      /\\frac\{/, // LaTeX fractions
      /\\sqrt\{/, // LaTeX square roots
      /\\pm|\pm/, // Plus-minus symbol
      /\\cdot|\\times/, // LaTeX operators
    ]

    const containsLatex = latexDelimiters.some(pattern => pattern.test(match))
    if (containsLatex) {
      return match // This is LaTeX/math, not code - let it be processed as math
    }

    // Skip if this contains mathematical notation without explicit LaTeX delimiters
    // Check for mathematical patterns:
    // 1. Mathematical operators and symbols (including Unicode superscripts and subscripts)
    // 2. Variables with exponents (like b², x³) or subscripts (like x₁, x₂)
    // 3. Mathematical expressions with equals signs and operators
    const mathPatterns = [
      /[×·÷±≠≤≥≈∞∑∏∫√²³⁴⁵⁶⁷⁸⁹⁰¹₀₁₂₃₄₅₆₇₈₉]/, // Mathematical operators, superscripts, and subscripts
      /[a-z][²³⁴⁵⁶⁷⁸⁹⁰¹₀₁₂₃₄₅₆₇₈₉]/, // Variables with Unicode superscripts or subscripts (b², x³, x₁, x₂)
      /[a-z]\^[0-9{]/, // Variables with caret notation (x^2)
      /[a-z]_[0-9{]/, // Variables with underscore subscript notation (x_1)
      /\([^)]*\)[²³⁴⁵⁶⁷⁸⁹⁰¹]/, // Parentheses with superscripts ((-4)²)
      /\d+\s*[×·÷]\s*\d+/, // Number multiplication/division (4 × 2)
      /\d+\s*[+-]\s*\([^)]+\)/, // Number plus/minus parentheses (16 - (-48))
      /\b[a-z]+\s*=\s*[^=\n]+=\s*\d+/, // Multiple equals in sequence (b² = (-4)² = 16)
    ]

    const containsMath = mathPatterns.some(pattern => pattern.test(match))
    if (containsMath) {
      return match // This is mathematical notation, not code - let it be processed as math
    }

    // Skip if it looks like prose (contains common prose words/phrases)
    const prosePatterns = [
      /\b(the|a|an|is|are|was|were|be|been|being|have|has|had|do|does|did|will|would|should|could|may|might|can|must)\b/i,
      /\b(this|that|these|those|it|they|we|you|he|she|him|her|his|hers|their|them)\b/i,
      /\b(and|or|but|if|then|else|when|where|why|how|what|which|who|whom)\b/i,
    ]

    const looksLikeProse = prosePatterns.some(pattern => pattern.test(match))
    if (looksLikeProse && match.split(/\s+/).length > 5) {
      return match // Probably prose, not code
    }

    // Check if it has code-like patterns (operators, brackets, etc.)
    const codePatterns = [
      /[{}();=<>[\]]/, // Brackets and operators
      /\b(function|def|class|import|export|const|let|var|return|if|else|for|while)\b/, // Code keywords
      /^\s*[a-zA-Z_$][a-zA-Z0-9_$]*\s*[:=]/, // Variable assignment
    ]

    const looksLikeCode = codePatterns.some(pattern => pattern.test(match))
    if (!looksLikeCode) {
      return match // Doesn't look like code
    }

    // This looks like an indented code block
    const cleanContent = content.replace(/^ {4,}|\t+/gm, '') // Remove indentation
    const placeholder = `__CODE_BLOCK_${blockCounter}__`

    const block: CodeBlock = {
      id: `block-${blockCounter}`,
      language: '', // No language specified for indented code blocks
      content: cleanContent,
      startIndex: offset,
      endIndex: offset + match.length,
      placeholder,
    }

    blocks.push(block)
    placeholderMap.set(placeholder, block)
    blockCounter++

    return `\n${placeholder}`
  })

  return {
    text: processed,
    blocks,
    placeholderMap,
  }
}

/**
 * Restore code blocks from placeholders
 *
 * @param text - Text with placeholders
 * @param extraction - Original extraction result
 * @returns Text with code blocks restored
 */
export function restoreCodeBlocks(text: string, extraction: CodeBlockExtraction): string {
  let restored = text

  // Restore blocks in reverse order to preserve indices
  const sortedBlocks = [...extraction.blocks].sort((a, b) => b.startIndex - a.startIndex)

  for (const block of sortedBlocks) {
    // Restore the original code block content
    // For now, we'll use a simple placeholder replacement
    // The actual HTML rendering will be handled by the renderer
    restored = restored.replace(block.placeholder, () => {
      // Return a marker that will be processed by the renderer
      // The renderer will convert this to the actual code block HTML
      return `\`\`\`${block.language}\n${block.content}\n\`\`\``
    })
  }

  return restored
}

/**
 * Verify that code blocks were preserved correctly
 *
 * @param original - Original text
 * @param restored - Restored text
 * @param extraction - Extraction result
 * @returns True if verification passes
 */
export function verifyCodeBlockPreservation(
  original: string,
  restored: string,
  _extraction: CodeBlockExtraction
): boolean {
  // Extract code blocks from both original and restored
  const originalExtraction = extractCodeBlocks(original)
  const restoredExtraction = extractCodeBlocks(restored)

  // Compare block counts
  if (originalExtraction.blocks.length !== restoredExtraction.blocks.length) {
    logger.warn(
      `Code block count mismatch: original has ${originalExtraction.blocks.length}, ` +
        `restored has ${restoredExtraction.blocks.length}`
    )
    return false
  }

  // Compare each block's content
  for (let i = 0; i < originalExtraction.blocks.length; i++) {
    const originalBlock = originalExtraction.blocks[i]
    const restoredBlock = restoredExtraction.blocks[i]

    if (originalBlock.content !== restoredBlock.content) {
      logger.warn(
        `Code block content mismatch at index ${i}:\n` +
          `Original: ${originalBlock.content.substring(0, 50)}...\n` +
          `Restored: ${restoredBlock.content.substring(0, 50)}...`
      )
      return false
    }

    if (originalBlock.language !== restoredBlock.language) {
      logger.warn(
        `Code block language mismatch at index ${i}: ` +
          `original="${originalBlock.language}", restored="${restoredBlock.language}"`
      )
      return false
    }
  }

  return true
}

/**
 * Check if text contains code blocks
 *
 * @param text - Text to check
 * @returns True if text contains code blocks
 */
export function hasCodeBlocks(text: string): boolean {
  return (
    /(?:^|\n)[ \t]{0,3}`{3,}/.test(text) ||
    /(?:^|\n)[ \t]{0,3}~{3,}/.test(text) ||
    /```[\s\S]*?```/.test(text) ||
    /~~~[\s\S]*?~~~/.test(text) ||
    /(?:^|\n)(?: {4,}|\t+).*(?:\n(?: {4,}|\t+).*)*/m.test(text)
  )
}
