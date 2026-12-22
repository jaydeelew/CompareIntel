/**
 * LatexRenderer - Comprehensive LaTeX/Markdown Renderer
 *
 * A unified parser that handles AI model responses from multiple providers.
 *
 * Key Features:
 * - Unified delimiter detection ($$, $, \[\], \(\))
 * - Automatic normalization to KaTeX format
 * - Permissive KaTeX configuration with trust mode
 * - Graceful error handling with visual fallbacks
 * - Multi-stage preprocessing pipeline
 * - Handles malformed content (MathML, SVG, KaTeX artifacts)
 * - Implicit math detection (parentheses/brackets with math content)
 * - Full markdown support (lists, code blocks, formatting)
 *
 * Processing Pipeline:
 * 1. Clean malformed content (MathML, SVG, HTML artifacts)
 * 2. Fix common LaTeX issues (missing backslashes, malformed commands)
 * 3. Convert implicit math notation to explicit delimiters
 * 4. Preserve code blocks (bypass LaTeX processing)
 * 5. Process markdown lists with math content
 * 6. Normalize and render all math delimiters
 * 6.5. Preserve line breaks between consecutive INLINE math expressions (skip display math)
 * 7. Process markdown formatting (bold, italic, links, etc.)
 * 8. Convert list placeholders to HTML
 * 9. Apply paragraph breaks
 * 10. Restore code blocks and final cleanup
 */

import React, { useEffect, useRef, useMemo, useState, useCallback } from 'react'

import { getModelConfig } from '../config/modelRendererRegistry'
import { useRenderedCopyHandler } from '../hooks/useRenderedCopyHandler'
import type { SearchSource } from '../types/webSearch'
import { linkNumericCitations } from '../utils/citationLinks'
import { extractCodeBlocks } from '../utils/codeBlockPreservation'
import { loadKatexCss } from '../utils/katexLoader'
import {
  cleanMalformedContent,
  fixLatexIssues,
  wrapBareLatexBlocks,
  convertImplicitMath,
  processMarkdownLists,
  renderCodeBlock,
  extractDisplayMath,
  restoreDisplayMath,
  extractInlineMath,
  restoreInlineMath,
  renderMathContent,
  preserveEquationLineBreaks,
  preserveMathLineBreaks,
  sortMathDelimiters,
  normalizeInlineMathDelimiters,
  normalizeDisplayMathDelimiters,
  isInsideRenderedMathHtml,
  collapseDoubleEscapedDelimiters,
  normalizeBackslashSpaceBeforeInlineDelim,
  releaseDisplayMathWrappedInInlineDelimiters,
  safeRenderKatex,
  convertListPlaceholdersToHTML,
  markBlockquotes,
  renderBlockquoteMarkers,
  protectEscapedDollars,
  protectCurrencyDollars,
  literalizeUnpairedDoubleDollars,
  protectParenthesizedDelimiterExamples,
  unescapeLeftoverBracketParenDelimiters,
  restoreLiteralDollars,
  extractInlineCode,
  gfmSplitRow,
  gfmColumnAlignments,
  gfmTableSpan,
  restoreInlineCode,
  renderInlineCodeSpan,
  unescapeGfmTableCellCodePipes,
  unescapeMarkdownEscapesOutsideKatex,
} from '../utils/latex'
import {
  replaceAngleBracketAutolinksOutsideCode,
  replaceBareUrlsOutsideCode,
} from '../utils/latex/autolinks'
import { applyBlockDirection } from '../utils/latex/direction'
import {
  replaceExactlyTwoStrong,
  replaceSingleStarEm,
  replaceSingleUnderscoreEm,
} from '../utils/latex/emphasis'
import { extractFootnoteDefinitions, renderFootnotes } from '../utils/latex/footnotes'
import { shieldAuthorHtmlTags } from '../utils/latex/htmlTags'
import { renderMermaidFallback } from '../utils/latex/mermaidBlocks'
import {
  mermaidThemeFromDocument,
  renderMermaidSvg,
  shouldUpgradeMermaidDiagrams,
  type MermaidThemeName,
} from '../utils/mermaidRenderer'
import { loadPrism, getPrism, isPrismLoaded } from '../utils/prismLoader'

import { StreamingLatex } from './StreamingLatex'

function padGfmRow(cells: string[], columns: number): string[] {
  if (cells.length === columns) return cells
  if (cells.length > columns) return cells.slice(0, columns)
  return cells.concat(Array(columns - cells.length).fill(''))
}

function gfmCellAlignAttr(align: 'left' | 'center' | 'right' | null | undefined): string {
  if (!align) return ''
  return ` style="text-align:${align}"`
}

function renderGfmCell(cell: string): string {
  const cellTickMap = new Map<string, string>()
  let tickIdx = 0
  let processed = cell.replace(/`([^`\n]+?)`/g, full => {
    const ph = `⟨⟨ICPH${tickIdx++}⟩⟩`
    cellTickMap.set(ph, full)
    return ph
  })
  const cellArphMap = new Map<string, string>()
  let arIdx = 0
  processed = processed.replace(/\[(file|image):\s*[^\]]+\]/gi, full => {
    const ph = `⟨⟨ARPH${arIdx++}⟩⟩`
    cellArphMap.set(ph, full)
    return ph
  })
  processed = processed.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  processed = replaceSingleStarEm(processed)
  processed = replaceSingleUnderscoreEm(processed)
  for (const [ph, original] of [...cellArphMap.entries()].sort(
    (a, b) =>
      parseInt(b[0].match(/ARPH(\d+)/)?.[1] ?? '0', 10) -
      parseInt(a[0].match(/ARPH(\d+)/)?.[1] ?? '0', 10)
  )) {
    processed = processed.split(ph).join(original)
  }
  for (const [ph, original] of [...cellTickMap.entries()].sort(
    (a, b) =>
      parseInt(b[0].match(/ICPH(\d+)/)?.[1] ?? '0', 10) -
      parseInt(a[0].match(/ICPH(\d+)/)?.[1] ?? '0', 10)
  )) {
    processed = processed.split(ph).join(original)
  }
  processed = processed.replace(/`([^`\n]+?)`/g, '<code class="inline-code">$1</code>')
  // A leftover backtick sits on the cell edge when a pipe split a code span.
  // Leaving it raw lets a later pass pair across `</td><td>`.
  return processed.replace(/`/g, '&#96;')
}

/**
 * GFM tables the way markdown-it parses them: a header, a `|---|` separator,
 * then every following non-blank line until a heading, list, fence, or rule.
 * A short row is padded with empty cells, so a caption line under the table
 * stays in the table. A pipe inside a code span splits the cell, because the
 * split happens before inline parsing.
 */
function convertGfmTables(text: string): string {
  const lines = text.split('\n')
  const out: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const end = gfmTableSpan(lines, i)
    if (end === null) {
      out.push(lines[i])
      continue
    }
    const columns = gfmSplitRow(lines[i]).length
    const columnAlignments = gfmColumnAlignments(lines[i + 1]) ?? []
    const rows = [padGfmRow(gfmSplitRow(lines[i]), columns)]
    for (let j = i + 2; j < end; j++) rows.push(padGfmRow(gfmSplitRow(lines[j]), columns))
    let html = '<div class="markdown-table-scroll"><table class="markdown-table">'
    rows.forEach((row, index) => {
      const tag = index === 0 ? 'th' : 'td'
      html +=
        '<tr>' +
        row
          .map(
            (cell, col) =>
              `<${tag}${gfmCellAlignAttr(columnAlignments[col] ?? null)}>${renderGfmCell(cell)}</${tag}>`
          )
          .join('') +
        '</tr>'
    })
    html += '</table></div>'
    out.push(html)
    i = end - 1
  }
  return out.join('\n')
}

interface LatexRendererProps {
  children: string
  className?: string
  modelId?: string
  /**
   * True while this reply is still receiving tokens. Closed blocks stay
   * mounted and unclosed math, fences, and tables stay hidden. A finished
   * reply leaves this unset and renders the original string.
   */
  streaming?: boolean
  /**
   * Optional HTML pass applied after markdown/math rendering and before
   * innerHTML. Public share pages use this to drop unsafe URLs and markup.
   * The main comparison view leaves it unset.
   */
  sanitizeHtml?: (html: string) => string
  citationSources?: SearchSource[]
}

const LatexRenderer: React.FC<LatexRendererProps> = ({
  children,
  className = '',
  modelId,
  streaming = false,
  sanitizeHtml,
  citationSources,
}) => {
  const citedChildren = useMemo(
    () =>
      typeof children === 'string' ? linkNumericCitations(children, citationSources) : children,
    [children, citationSources]
  )
  // All hooks must be called before any early returns (Rules of Hooks)

  // Get model-specific configuration (falls back to default if modelId not provided or not found)
  const config = useMemo(() => {
    // getModelConfig returns default config if modelId is not found
    // If modelId is not provided, we'll use a placeholder that will return default config
    return getModelConfig(modelId || '__default__')
  }, [modelId])

  // Safety check - store as variable to use in hooks
  const isValidChildren = typeof children === 'string'

  // Initialize hooks that don't depend on renderLatex - MUST be called before any early returns
  const contentRef = useRef<HTMLDivElement>(null)
  const [prismLoaded, setPrismLoaded] = useState(false)
  const [mermaidTheme, setMermaidTheme] = useState<MermaidThemeName>(() =>
    mermaidThemeFromDocument()
  )

  useRenderedCopyHandler(contentRef, isValidChildren ? children : undefined)

  const mathRendererConfig = useMemo(
    () => ({
      displayMathDelimiters: normalizeDisplayMathDelimiters(config.displayMathDelimiters),
      inlineMathDelimiters: normalizeInlineMathDelimiters(config.inlineMathDelimiters),
      katexOptions: config.katexOptions,
    }),
    [config]
  )

  /**
   * Stage 7: Process markdown formatting
   * Uses model-specific markdown processing rules
   */
  const processMarkdown = (text: string, footnoteDefs: Map<string, string>): string => {
    const markdownRules = config.markdownProcessing || {}
    let processed = text

    // Some models generate headers without proper line breaks - add line breaks before them
    // Match: (non-whitespace) followed by (space) followed by (### or #### etc.)
    // Replace with: (text) + (newline) + (newline) + (header)
    processed = processed.replace(/([^\s#|])\s+(#{1,6}\s+)/g, '$1\n\n$2')

    // Additional fix: Ensure headers start at the beginning of a line
    // This handles cases where headers might have leading whitespace or other issues
    processed = processed.replace(/^(\s*)(#{1,6}\s+)/gm, '$2')

    // Remove model-generated MDPH placeholders before we introduce our own to avoid HTML wrapping
    while (processed.includes('((MDPH')) {
      processed = processed.replace(/\(\(MDPH\d+\)\)/g, '')
    }
    while (processed.includes('{{MDPH')) {
      processed = processed.replace(/\{\{MDPH\d+\}\}/g, '')
    }
    processed = processed.replace(/\(MDPH\d+\)/g, '')
    processed = processed.replace(/\{MDPH\d+\}/g, '')
    processed = processed.replace(/(?<!⟨⟨)MDPH\d+(?!⟩⟩)/g, '')

    // Protect placeholders from markdown processing by temporarily replacing them
    // Use a unique string format that won't be interpreted as HTML or markdown
    // Format: ⟨⟨MDPHN⟩⟩ using Unicode angle brackets to avoid conflicts
    const placeholderMap = new Map<string, string>()
    let placeholderCounter = 0

    // Protect full list placeholder patterns first so inline math inside lists is preserved
    // Pattern: __UL_X__content__/UL__ or __OL_X_Y__content__/OL__ or __TASK_X__content__/TASK__
    processed = processed.replace(
      /(__UL_\d+__[\s\S]*?__\/UL__|__OL_\d+_\d+__[\s\S]*?__\/OL__|__TASK_(checked|unchecked)__[\s\S]*?__\/TASK__)/g,
      match => {
        const placeholder = `⟨⟨MDPH${placeholderCounter}⟩⟩`
        placeholderMap.set(placeholder, match)
        placeholderCounter++
        return placeholder
      }
    )

    // Protect inline math placeholders (outside of lists)
    // These use __INLINE_MATH_X__ format which would be matched by bold regex
    processed = processed.replace(/(__INLINE_MATH_\d+__)/g, match => {
      const placeholder = `⟨⟨MDPH${placeholderCounter}⟩⟩`
      placeholderMap.set(placeholder, match)
      placeholderCounter++
      return placeholder
    })

    // Protect display math placeholders
    processed = processed.replace(/(__DISPLAY_MATH_\d+__)/g, match => {
      const placeholder = `⟨⟨MDPH${placeholderCounter}⟩⟩`
      placeholderMap.set(placeholder, match)
      placeholderCounter++
      return placeholder
    })

    // Protect code block placeholders (__CODE_BLOCK_X__)
    processed = processed.replace(/(__CODE_BLOCK_\d+__)/g, match => {
      const placeholder = `⟨⟨MDPH${placeholderCounter}⟩⟩`
      placeholderMap.set(placeholder, match)
      placeholderCounter++
      return placeholder
    })

    // Tables before emphasis, so a pipe row is not eaten by a surrounding span.
    if (markdownRules.processTables !== false) {
      processed = convertGfmTables(processed)
    }

    // Protect inline `...` spans before bold/italic. Otherwise underscores inside code (e.g.
    // **`Jack_D_Lewis_Resume.docx`**) are parsed as _italic_ after ** wraps the segment.
    const inlineBacktickPlaceholders = new Map<string, string>()
    let inlineBacktickIdx = 0
    processed = processed.replace(/`([^`\n]+?)`/g, full => {
      const ph = `⟨⟨ICPH${inlineBacktickIdx++}⟩⟩`
      inlineBacktickPlaceholders.set(ph, full)
      return ph
    })

    // Protect [file: …] / [image: …] attachment placeholders (see FileUpload). Underscores in
    // snake_case names (e.g. Jack_D_Lewis_Resume.docx) must not be parsed as _italic_.
    const attachmentRefPlaceholders = new Map<string, string>()
    let attachmentRefIdx = 0
    processed = processed.replace(/\[(file|image):\s*[^\]]+\]/gi, full => {
      const ph = `⟨⟨ARPH${attachmentRefIdx++}⟩⟩`
      attachmentRefPlaceholders.set(ph, full)
      return ph
    })

    // Bold and italic (if enabled, preserve all spaces)
    // Process BEFORE headings and inline code so formatting works correctly
    // Process bold/italic before inline code to handle cases like **bold `code` text**
    if (markdownRules.processBoldItalic !== false) {
      // CommonMark flanking first, so ` **$` does not close the bold.
      // The regex remains for `***text***` and other runs longer than two.
      processed = replaceExactlyTwoStrong(processed)
      processed = processed.replace(/\*\*((?:(?!\*\*)[\s\S])+?)\*\*/g, '<strong>$1</strong>')
      // Bold: match __ but allow single _ inside (underscore-based bold)
      // Note: Placeholders are already protected above, so we can safely process bold here
      processed = processed.replace(/__((?:(?!__)[\s\S])+?)__/g, '<strong>$1</strong>')
      // Italic: match single * but not when part of **
      // Improved regex to handle LaTeX content inside italic (e.g., *text with $math$*)
      // Use a more robust pattern that doesn't break on newlines or special characters
      processed = replaceSingleStarEm(processed)
      processed = replaceSingleUnderscoreEm(processed)
    }

    // Restore protected inline code spans so the dedicated pass below can render them (incl. math)
    if (inlineBacktickPlaceholders.size > 0) {
      const entries = [...inlineBacktickPlaceholders.entries()].sort((a, b) => {
        const na = parseInt(a[0].match(/ICPH(\d+)/)?.[1] ?? '0', 10)
        const nb = parseInt(b[0].match(/ICPH(\d+)/)?.[1] ?? '0', 10)
        return nb - na
      })
      for (const [ph, original] of entries) {
        processed = processed.split(ph).join(original)
      }
    }

    if (attachmentRefPlaceholders.size > 0) {
      const entries = [...attachmentRefPlaceholders.entries()].sort((a, b) => {
        const na = parseInt(a[0].match(/ARPH(\d+)/)?.[1] ?? '0', 10)
        const nb = parseInt(b[0].match(/ARPH(\d+)/)?.[1] ?? '0', 10)
        return nb - na
      })
      for (const [ph, original] of entries) {
        processed = processed.split(ph).join(original)
      }
    }

    // Inline code spans are normally protected as placeholders before this stage; this
    // handles any backtick spans created later in the pipeline. Inline code is never math.
    processed = processed.replace(/`([^`\n]+?)`/g, (_match, content) =>
      renderInlineCodeSpan(content)
    )

    // Horizontal rules (if enabled)
    // Horizontal rules are processed in Stage 2.5 before other markdown processing
    // This code block is kept for backward compatibility but horizontal rules should already be converted
    if (markdownRules.processHorizontalRules !== false) {
      // Double-check: process any remaining horizontal rules that weren't caught earlier
      // This is a safety net in case horizontal rules appear after Stage 2.5
      processed = processed.replace(
        /^[ \t]{0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/gm,
        '\n<hr class="markdown-hr">\n'
      )
      processed = processed.replace(/^\*\*\*+(\s*)$/gm, '\n<hr class="markdown-hr">\n')
      processed = processed.replace(/^___+(\s*)$/gm, '\n<hr class="markdown-hr">\n')
    }

    // Headings (if enabled, longest first to avoid partial matches)
    // Process AFTER bold/italic so formatting inside headings is preserved
    if (markdownRules.processHeaders !== false) {
      // Ensure headers are at the start of lines before processing (preserveMathLineBreaks may have inserted HTML)
      // or other preprocessing steps. Normalize them by ensuring they start on new lines.
      // First, ensure headers after horizontal rules (--- converted to <hr>) are properly separated
      // Match: <hr> tag (with optional newline) followed by header marker
      processed = processed.replace(/(<hr[^>]*>\s*\n?\s*)(#{1,6}\s+)/gi, '$1\n\n$2')
      // Ensure headers after closing list tags are properly separated
      // Match: </ul> or </ol> tag (with optional newline) followed by header marker
      processed = processed.replace(/(<\/(ul|ol)[^>]*>\s*\n?\s*)(#{1,6}\s+)/gi, '$1\n\n$3')
      // Tables are emitted as <div class="markdown-table-scroll"><table>…</table></div>
      // with no trailing newline (MiMo 05/06: `## Scenario 3` / `## Raw Dollar Signs`
      // stuck to `</div>` and showed a leftover #).
      processed = processed.replace(
        /(<\/(?:table|div|blockquote|pre|section)[^>]*>)(\s*)(#{1,6}\s+)/gi,
        '$1\n\n$3'
      )
      // Replace any header markers that are preceded by non-whitespace (except at start of string)
      // or HTML tags with a newline before them
      processed = processed.replace(/([^\s#|])(\s+)(#{1,6}\s+)/g, '$1\n\n$3')
      // Also handle headers that might be preceded by HTML closing tags or <br> tags
      processed = processed.replace(/(<\/span>|<br\s*\/?>)(\s*)(#{1,6}\s+)/g, '$1\n\n$3')
      // Remove any leading whitespace from headers to ensure they start cleanly
      processed = processed.replace(/^(\s*)(#{1,6}\s+)/gm, '$2')

      // More robust header matching: allow trailing whitespace and handle HTML content inside headers
      // Match headers even if they contain HTML tags from previous processing (e.g., <strong> tags)
      // Use . with /s flag equivalent ([^] or [\s\S]) but ensure single-line matching with $
      // The $ anchor ensures we only match headers that end at the line boundary
      // Process from longest to shortest to avoid partial matches (e.g., ### matching before ##)
      // Use a more permissive pattern that handles various edge cases
      processed = processed.replace(/^######\s+([^\n]+?)\s*$/gm, '<h6>$1</h6>')
      processed = processed.replace(/^#####\s+([^\n]+?)\s*$/gm, '<h5>$1</h5>')
      processed = processed.replace(/^####\s+([^\n]+?)\s*$/gm, '<h4>$1</h4>')
      processed = processed.replace(/^###\s+([^\n]+?)\s*$/gm, '<h3>$1</h3>')
      processed = processed.replace(/^##\s+([^\n]+?)\s*$/gm, '<h2>$1</h2>')
      processed = processed.replace(/^#\s+([^\n]+?)\s*$/gm, '<h1>$1</h1>')

      // Fallback: Remove any remaining header markers that weren't matched by the above patterns
      // This catches edge cases where headers might not have matched due to formatting issues
      // Only remove if they're at the start of a line and followed by a space (to avoid false positives)
      // This ensures that even if header conversion failed, at least the raw markdown won't show
      processed = processed.replace(/^######\s+/gm, '')
      processed = processed.replace(/^#####\s+/gm, '')
      processed = processed.replace(/^####\s+/gm, '')
      processed = processed.replace(/^###\s+/gm, '')
      processed = processed.replace(/^##\s+/gm, '')
      processed = processed.replace(/^#\s+/gm, '')
    }

    // Strikethrough
    // A single `~` inside the span is fine (KaTeX uses one). Only `~~` closes.
    processed = processed.replace(
      /~~((?:(?!~~)[\s\S])+?)~~/g,
      '<del class="markdown-strikethrough">$1</del>'
    )

    // Reference-style link definitions (not GFM footnotes `[^id]:`)
    const referenceMap: { [key: string]: string } = {}
    processed = processed.replace(/^\[(?!\^)([^\]]+)\]:\s*(.+)$/gm, (_, ref, url) => {
      referenceMap[ref.toLowerCase()] = url.trim()
      return ''
    })

    const renderMarkdownLink = (_match: string, text: string, url: string, title?: string) => {
      const titleAttr = title ? ` title="${title}"` : ''
      return `<a href="${url}"${titleAttr} target="_blank" rel="noopener noreferrer">${text}</a>`
    }

    // Links (both inline and reference-style, if enabled)
    if (markdownRules.processLinks !== false) {
      processed = processed.replace(
        /(?<!!)\[([^\]]+)\]\(([^)]+)(?:\s+"([^"]*)")?\)/g,
        renderMarkdownLink
      )

      // Reference-style links
      processed = processed.replace(/\[([^\]]+)\]\[([^\]]*)\]/g, (match, text, ref) => {
        const reference = ref || text.toLowerCase()
        const url = referenceMap[reference]
        if (url) {
          return `<a href="${url}" target="_blank" rel="noopener noreferrer">${text}</a>`
        }
        return match
      })

      // Fix broken links (if enabled)
      if (markdownRules.fixBrokenLinks) {
        // Try to fix common broken link patterns
        processed = processed.replace(/(?<!!)\[([^\]]+)\]\(([^)]*)\)/g, (match, text, url) => {
          if (!url || url.trim() === '') {
            // If URL is empty, try to create a link from the text
            if (text.match(/^https?:\/\//)) {
              return `<a href="${text}" target="_blank" rel="noopener noreferrer">${text}</a>`
            }
          }
          return match
        })
      }

      processed = replaceAngleBracketAutolinksOutsideCode(processed)
    }

    // Images - with lazy loading and optimization
    processed = processed.replace(
      /!\[([^\]]*)\]\(([^)]+)(?:\s+"([^"]*)")?\)/g,
      (_, alt, url, title) => {
        const titleAttr = title ? ` title="${title.replace(/"/g, '&quot;')}"` : ''
        // Add lazy loading and optimization attributes
        // For external images, use basic lazy loading
        // For internal images, vite-imagetools will handle optimization
        const isExternal =
          url.startsWith('http://') || url.startsWith('https://') || url.startsWith('//')
        const loadingAttr = isExternal ? 'loading="lazy"' : 'loading="lazy"'
        const decodingAttr = 'decoding="async"'

        // For internal images, add optimization query params if not already present
        let optimizedUrl = url
        if (!isExternal && !url.includes('?')) {
          // Add width hint for optimization (vite-imagetools will process this)
          optimizedUrl = `${url}?w=1024&q=80`
        }

        // Add aspect-ratio placeholder to prevent layout shift (Lighthouse best practice)
        // Using 16:9 as default for unknown dimensions
        const styleAttr =
          'style="max-width: 100%; height: auto; aspect-ratio: 16/9; transition: opacity 0.3s ease-in-out;"'
        const altText = alt && alt.trim() ? alt.replace(/"/g, '&quot;') : 'Image'
        return `<img src="${optimizedUrl}" alt="${altText}"${titleAttr} ${loadingAttr} ${decodingAttr} ${styleAttr} />`
      }
    )

    // Restore protected placeholders after all markdown processing
    // Use simple string replacement for reliability (placeholders are unique)
    // Sort placeholders by index (descending) to avoid conflicts when restoring
    const sortedPlaceholders = Array.from(placeholderMap.entries()).sort((a, b) => {
      // Extract numeric index from placeholder (e.g., "⟨⟨MDPH5⟩⟩" -> 5)
      const getIndex = (ph: string) => {
        const match = ph.match(/MDPH(\d+)/)
        return match ? parseInt(match[1], 10) : 0
      }
      return getIndex(b[0]) - getIndex(a[0]) // Descending order
    })

    sortedPlaceholders.forEach(([placeholder, original]) => {
      // Escape the placeholder for regex replacement
      const escapedPlaceholder = placeholder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      processed = processed.replace(new RegExp(escapedPlaceholder, 'g'), original)
    })

    // List items were MDPH-protected during the first link pass (Phi-4 prompt 01:
    // `[Wikipedia](https://…/Quadratic_formula)` stayed raw inside `__OL__`).
    if (markdownRules.processLinks !== false) {
      processed = processed.replace(
        /(?<!!)\[([^\]]+)\]\(([^)]+)(?:\s+"([^"]*)")?\)/g,
        renderMarkdownLink
      )
      processed = replaceAngleBracketAutolinksOutsideCode(processed)
    }
    const footnotePass = renderFootnotes(processed, footnoteDefs)
    processed = footnotePass.text
    // Same restore window: `**$x = 0$**` in OL continuations (Gemini 04) stayed
    // as leftover asterisks around restored KaTeX.
    if (markdownRules.processBoldItalic !== false) {
      processed = replaceExactlyTwoStrong(processed)
      processed = processed.replace(/\*\*((?:(?!\*\*)[\s\S])+?)\*\*/g, '<strong>$1</strong>')
    }

    // Final safety check: remove any remaining placeholders that weren't restored
    // This handles edge cases where placeholders might have been missed
    const remainingPlaceholders = processed.match(/⟨⟨MDPH\d+⟩⟩/g)
    if (remainingPlaceholders && remainingPlaceholders.length > 0) {
      // Remove unrecovered placeholders to prevent them from appearing in output
      processed = processed.replace(/⟨⟨MDPH\d+⟩⟩/g, '')
    }

    // Remove model-generated MDPH placeholders even if inside HTML tags (e.g. **((MDPH3))**)
    // Remove all variations aggressively, even inside HTML tags
    // Also handle corrupted formats like <<MDPH (from Unicode angle brackets ⟨⟨)
    while (processed.includes('((MDPH')) {
      processed = processed.replace(/\(\(MDPH\d+\)\)/g, '')
    }
    while (processed.includes('{{MDPH')) {
      processed = processed.replace(/\{\{MDPH\d+\}\}/g, '')
    }
    // Handle corrupted Unicode angle bracket format: <<MDPH (should be ⟨⟨MDPH)
    while (processed.includes('<<MDPH')) {
      processed = processed.replace(/<<MDPH\d+[^>]*>>?/g, '')
      processed = processed.replace(/<<MDPH\d+\)\)/g, '')
    }
    processed = processed.replace(/\(MDPH\d+\)/g, '')
    processed = processed.replace(/\{MDPH\d+\}/g, '')
    processed = processed.replace(/(?<!⟨⟨)MDPH\d+(?!⟩⟩)/g, '')

    if (footnotePass.footnotesHtml) {
      processed = `${processed}\n\n${footnotePass.footnotesHtml}`
    }

    return processed
  }

  /**
   * Stage 8: Convert markdown list placeholders to HTML
   */
  const convertListsToHTML = (text: string): string => {
    if (text.includes('⟨⟨MDPH')) {
      // Remove any remaining placeholders to prevent them from appearing in output
      // This is a safety fallback - ideally these should never reach this stage
      text = text.replace(/⟨⟨MDPH\d+⟩⟩/g, '')
    }
    let converted = text

    // Task lists
    converted = converted.replace(
      /(__TASK_(checked|unchecked)__[\s\S]*?__\/TASK__\n?)+/g,
      match => {
        const items = match.replace(
          /__TASK_(checked|unchecked)__([\s\S]*?)__\/TASK__/g,
          (_, checked, text) => {
            const checkedAttr = checked === 'checked' ? 'checked' : ''
            return `<li class="task-list-item"><input type="checkbox" ${checkedAttr} disabled> ${text}</li>`
          }
        )
        return `<ul class="task-list">${items}</ul>`
      }
    )

    // Unordered and ordered lists (nested by indentation, including mixed nesting)
    converted = convertListPlaceholdersToHTML(converted)

    // Handle model-generated placeholders in format ((MDPH...)) or {{MDPH...}}
    // These placeholders appear when models output placeholders for list items
    // Be very aggressive - catch all variations and concatenated placeholders
    // Handle double parentheses format: ((MDPH3)) - remove all occurrences, even concatenated
    while (converted.includes('((MDPH')) {
      converted = converted.replace(/\(\(MDPH\d+\)\)/g, '')
    }
    // Handle curly braces format: {{MDPH3}} - remove all occurrences, even concatenated
    while (converted.includes('{{MDPH')) {
      converted = converted.replace(/\{\{MDPH\d+\}\}/g, '')
    }
    // Handle single parentheses/braces as fallback
    converted = converted.replace(/\(MDPH\d+\)/g, '')
    converted = converted.replace(/\{MDPH\d+\}/g, '')
    // A `---` glued to a leftover placeholder is not a thematic break.
    // Prose such as `the "---" separator` must stay text; line-start rules
    // already turn a real break into `<hr>`.
    converted = converted.replace(/(MDPH\d+)\s*---+\s*(?=\S)/g, '$1 ')

    return converted
  }

  /**
   * Stage 9: Apply paragraph breaks
   */
  const applyParagraphBreaks = (text: string): string => {
    let processed = text

    // Ensure proper separation after block-level elements (e.g. content after <hr> or closing list tags)
    // gets proper line breaks and appears on its own line
    // First, ensure content after <hr> tags is properly separated (add double line breaks)
    // Match: <hr> tag followed by optional whitespace/newlines, then any content that starts
    // We use a negative lookahead to skip if a block element follows, otherwise match the start of content
    processed = processed.replace(
      /(<hr[^>]*>)\s*\n?\s*(?!\s*<\/?(h[1-6]|hr|ul|ol|li|blockquote|pre|table|div|p)\b[^>]*>)(?=\S)/gi,
      '$1\n\n'
    )
    // Ensure content after closing list tags is properly separated
    // Match: </ul> or </ol> followed by optional whitespace/newlines, then any content that starts
    processed = processed.replace(
      /(<\/(ul|ol)[^>]*>)\s*\n?\s*(?!\s*<\/?(h[1-6]|hr|ul|ol|li|blockquote|pre|table|div|p)\b[^>]*>)(?=\S)/gi,
      '$1\n\n'
    )

    // Ensure headers are on their own line with proper separation
    // This prevents headers from being incorrectly wrapped in paragraph tags
    // First, ensure headers after block-level elements (like <hr>) are properly separated
    // Match: closing tag of block element (hr, div, etc.) or self-closing block element, followed by header
    processed = processed.replace(
      /(<\/(hr|h[1-6]|ul|ol|blockquote|pre|table|div|p)[^>]*>|<(hr|h[1-6]|ul|ol|blockquote|pre|table|div)[^>]*(\/)?>)\s*\n?\s*(<(h[1-6])[^>]*>)/gi,
      '$1\n\n$5'
    )
    // Add line breaks before opening header tags if they're not already preceded by a newline
    processed = processed.replace(/([^\n])(<(h[1-6])[^>]*>)/gi, '$1\n\n$2')
    // Add line breaks after closing header tags if they're not already followed by a newline
    processed = processed.replace(/(<\/(h[1-6])[^>]*>)([^\n<])/gi, '$1\n\n$3')

    // Line breaks
    processed = processed.replace(/ {2}\n/g, '<br>')

    // Paragraph breaks
    processed = processed.replace(/\n\n/g, '</p><p>')

    // Remove paragraph tags that wrap block-level elements (hr, headings, lists)
    // Apply patterns multiple times to catch nested cases and ensure all block-level elements are free

    // Repeat the cleanup until no more changes occur (handles nested/overlapping cases)
    let previousLength = 0
    let iterations = 0
    const maxIterations = 10 // Safety limit to prevent infinite loops
    while (previousLength !== processed.length && iterations < maxIterations) {
      previousLength = processed.length
      iterations++

      // Pattern 1: Remove <p> that opens before a block-level element (with any whitespace)
      // Matches: <p>...<hr> or <p>...<h3> etc.
      processed = processed.replace(
        /<p>(\s*<(hr|h[1-6]|ul|ol|blockquote|pre|table|div)[^>]*(\/)?>)/gi,
        '$1'
      )

      // Pattern 2: Remove </p><p> that wraps block-level elements (with optional whitespace)
      // Matches: </p><p><h3> or </p><p><hr> etc., including cases with whitespace/newlines
      processed = processed.replace(
        /(<\/p>\s*<p>)(\s*<(hr|h[1-6]|ul|ol|blockquote|pre|table|div)[^>]*(\/)?>)/gi,
        '</p>$2'
      )

      // Pattern 2b: Also handle </p> followed by whitespace/newlines then <p> then block element
      // Matches: </p>\n<p><h3> or </p> <p><h3> etc.
      processed = processed.replace(
        /<\/p>\s+<p>(\s*<(hr|h[1-6]|ul|ol|blockquote|pre|table|div)[^>]*(\/)?>)/gi,
        '</p>$1'
      )

      // Pattern 3: Remove </p> that closes after a block-level element
      // Matches: <hr></p> or <h3>...</h3></p> etc. (with optional whitespace)
      processed = processed.replace(
        /(<(hr|h[1-6]|ul|ol|blockquote|pre|table|div)[^>]*(\/)?>|<\/(h[1-6]|ul|ol|blockquote|pre|table|div)[^>]*>)\s*<\/p>/gi,
        '$1'
      )

      // Pattern 4: Remove paragraph tags between block-level elements
      // Matches: <hr></p><p><h3> or <h3>...</h3></p><p><h4> etc. (with optional whitespace)
      processed = processed.replace(
        /(<(hr|h[1-6]|ul|ol|blockquote|pre|table|div)[^>]*(\/)?>|<\/(h[1-6]|ul|ol|blockquote|pre|table|div)[^>]*>)\s*<\/p>\s*<p>\s*(<(h[1-6]|ul|ol|blockquote|pre|table|div|hr)[^>]*(\/)?>)/gi,
        '$1$3'
      )

      // Pattern 5: Remove orphaned </p> or <p> tags that are adjacent to block-level elements
      // Matches: </p><hr> or <hr><p> etc. (with optional whitespace)
      // Don't remove <p> after closing header tags if it's starting content
      processed = processed.replace(
        /<\/p>\s*(<(hr|h[1-6]|ul|ol|blockquote|pre|table|div)[^>]*(\/)?>)/gi,
        '$1'
      )
      // Only remove <p> before block elements, not after closing tags (content after headers should be in paragraphs)
      processed = processed.replace(
        /(<(hr|h[1-6]|ul|ol|blockquote|pre|table|div)[^>]*(\/)?>)\s*<p>/gi,
        '$1'
      )

      // Pattern 6: Remove any remaining <p> tags that directly contain only block-level elements
      // Matches: <p><h3>content</h3></p> -> <h3>content</h3>
      processed = processed.replace(
        /<p>(\s*<(h[1-6]|ul|ol|blockquote|pre|table|div|hr)[^>]*>[\s\S]*?<\/(h[1-6]|ul|ol|blockquote|pre|table|div)[^>]*>)\s*<\/p>/gi,
        '$1'
      )
      processed = processed.replace(
        /<p>(\s*<(hr|h[1-6]|ul|ol|blockquote|pre|table|div)[^>]*(\/)?>)\s*<\/p>/gi,
        '$1'
      )
    }

    // Wrap in paragraphs if needed (only if content doesn't start with a block-level element)
    if (
      processed.includes('</p><p>') &&
      !processed.match(/^<(h[1-6]|ul|ol|blockquote|pre|table|div|hr)/)
    ) {
      processed = `<p>${processed}</p>`
    }

    // Remove MDPH placeholders exposed during paragraph processing
    processed = processed.replace(/⟨⟨MDPH\d+⟩⟩/g, '')
    processed = processed.replace(/\(\(MDPH\d+\)\)/g, '')
    processed = processed.replace(/\{\{MDPH\d+\}\}/g, '')
    processed = processed.replace(/\(MDPH\d+\)/g, '')
    processed = processed.replace(/\{MDPH\d+\}/g, '')
    processed = processed.replace(/(?<!⟨⟨)MDPH\d+(?!⟩⟩)/g, '')

    return processed
  }

  /**
   * Main rendering pipeline
   * Uses model-specific configurations and code block preservation utilities
   */
  const renderLatex = useCallback(
    (text: string): string => {
      try {
        let processed = text

        // Stage 0: Extract code blocks FIRST (before math extraction)
        // This ensures code blocks are preserved and prevents math extraction from matching $$ inside code
        const codeBlockExtraction = extractCodeBlocks(processed)
        processed = codeBlockExtraction.text

        // Stage 0.1: Protect inline code spans; their content is never markdown or math
        const inlineCodeExtraction = extractInlineCode(processed)
        processed = inlineCodeExtraction.text

        const footnoteExtraction = extractFootnoteDefinitions(processed)
        processed = footnoteExtraction.text

        // Stage 0.2: An escaped \$ is always a literal dollar sign, even inside $$...$$
        processed = protectEscapedDollars(processed)

        // Normalize double-escaped LaTeX in non-code content (e.g., \\( ... \\), \\frac)
        // Some models/providers emit extra escaping; collapse one slash so delimiters/commands parse.
        // Keep `\\[6pt]` (array row-skip) — collapsing it to `\[` leaks leftover `\[6pt]`.
        processed = collapseDoubleEscapedDelimiters(processed)
        processed = normalizeBackslashSpaceBeforeInlineDelim(processed)
        processed = processed.replace(
          /\\\\(?=(?:frac|sqrt|left|right|boxed|pm|mp|neq|leq|geq|cdot|times|div|Rightarrow|Leftarrow|rightarrow|leftarrow|alpha|beta|gamma|delta|theta|pi|infty|displaystyle)\b)/g,
          '\\'
        )

        // Stage 0.35: `($$)` / `($)` / `(\[ \])` / `(\( \))` labels are not math
        processed = protectParenthesizedDelimiterExamples(processed)

        // Stage 0.36: leftover mid-line `$$` must not pair with the next opener
        processed = literalizeUnpairedDoubleDollars(processed)

        // Stage 0.4: Wrap bare LaTeX blocks (commands without delimiters) in $$
        // Some models output \frac{}{}, \sqrt{}, etc. without any math delimiters.
        // Must run before display/inline math extraction so wrapped blocks get picked up.
        processed = wrapBareLatexBlocks(processed)

        // Stage 0.5: Extract display math blocks BEFORE any processing
        // This protects math content from being modified by preprocessing stages
        const displayMathExtraction = extractDisplayMath(processed, config.displayMathDelimiters)
        processed = displayMathExtraction.text

        // Stage 0.55: Currency ($5, $1,200) and unpaired $ become literal dollars; table rows
        // are paired per cell so inline math never spans a | boundary
        processed = protectCurrencyDollars(processed)

        // Stage 0.6: Extract inline math blocks BEFORE any processing
        // This protects inline math content from being modified by preprocessing stages
        const inlineMathExtraction = extractInlineMath(
          processed,
          mathRendererConfig.inlineMathDelimiters
        )
        processed = inlineMathExtraction.text
        processed = releaseDisplayMathWrappedInInlineDelimiters(processed)
        processed = unescapeLeftoverBracketParenDelimiters(processed)

        // Malformed MathML / <frac> cleanup needs the original tags. Author
        // HTML is then lifted out so later passes, including the setext
        // heading and <hr> we insert below, cannot rewrite tag names.
        processed = cleanMalformedContent(processed, config.preprocessing || {})
        const authorHtml = shieldAuthorHtmlTags(processed)
        processed = authorHtml.text

        // Stage 0.7: Process horizontal rules VERY EARLY (before any preprocessing)
        // This ensures horizontal rules are converted before any text modification
        // Extract and protect horizontal rules by converting them to placeholders first
        const hrPlaceholders: string[] = []
        const markdownRules = config.markdownProcessing || {}
        if (markdownRules.processHorizontalRules !== false) {
          // Convert horizontal rules to protected placeholders
          // `- ---` is a thematic break (dashes with a space), so it splits a list
          // instead of becoming an item whose text is `---`.
          const thematic = /^[ \t]{0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/
          // `Text\n---` is a setext heading. A `---` after a blank line is a rule.
          const setext = /^[ \t]{0,3}(?:={3,}|-{3,})[ \t]*$/
          const lines = processed.split('\n')
          const rebuilt: string[] = []
          for (const line of lines) {
            const prev = rebuilt.length ? rebuilt[rebuilt.length - 1] : ''
            if (setext.test(line) && prev.trim() && !/^\s*(?:\||```|#|<|__)/.test(prev)) {
              const level = line.trim().startsWith('=') ? 1 : 2
              rebuilt[rebuilt.length - 1] = `<h${level}>${prev.trim()}</h${level}>`
              continue
            }
            if (thematic.test(line)) {
              const indent = line.match(/^[ \t]*/)?.[0] ?? ''
              const placeholder = `__HR_PLACEHOLDER_${hrPlaceholders.length}__`
              hrPlaceholders.push(`${indent}<hr class="markdown-hr">`)
              rebuilt.push(placeholder)
              continue
            }
            rebuilt.push(line)
          }
          processed = rebuilt.join('\n')
        }

        // Stage 2.5: Restore horizontal rules after preprocessing
        if (markdownRules.processHorizontalRules !== false && hrPlaceholders.length > 0) {
          hrPlaceholders.forEach((hrTag, index) => {
            processed = processed.replace(`__HR_PLACEHOLDER_${index}__`, `\n${hrTag}\n`)
          })
        }

        // Stage 0.8: Preserve line breaks for consecutive equation lines
        // This must happen early, before any processing that might collapse lines
        processed = preserveEquationLineBreaks(processed)

        // Stage 3: Fix LaTeX issues
        processed = fixLatexIssues(processed)

        // Stage 4: Convert implicit math notation
        processed = convertImplicitMath(processed)

        // Stage 4.5: Blockquotes - strip `> ` so quoted lists/markdown are processed normally
        if (markdownRules.processBlockquotes !== false) {
          processed = markBlockquotes(processed)
        }

        // Stage 5: Process markdown lists
        // Note: Inline math placeholders are kept intact inside list placeholders
        processed = processMarkdownLists(processed)

        // Stage 5.5: Restore display math blocks before rendering
        // This ensures the original math content is available for rendering
        processed = restoreDisplayMath(processed, displayMathExtraction.mathBlocks)

        // Stage 5.6: Restore inline math blocks before rendering
        // This ensures the original inline math content is available for rendering
        // Skip restoring inline math inside list placeholders to preserve structure
        processed = restoreInlineMath(processed, inlineMathExtraction.mathBlocks, true)

        // Stage 6: Render math content (using model-specific delimiters and KaTeX options)
        processed = renderMathContent(processed, mathRendererConfig)
        processed = authorHtml.restore(processed)

        // Stage 6.5: Preserve line breaks between consecutive math expressions
        processed = preserveMathLineBreaks(processed)

        // Stage 7: Process markdown formatting (using model-specific rules)
        processed = processMarkdown(processed, footnoteExtraction.defs)

        // Stage 7.5: Remove any MDPH placeholders that survived markdown processing
        // This is critical because placeholders might be inside HTML tags from markdown formatting
        while (processed.includes('((MDPH')) {
          processed = processed.replace(/\(\(MDPH\d+\)\)/g, '')
        }
        while (processed.includes('{{MDPH')) {
          processed = processed.replace(/\{\{MDPH\d+\}\}/g, '')
        }
        processed = processed.replace(/\(MDPH\d+\)/g, '')
        processed = processed.replace(/\{MDPH\d+\}/g, '')
        processed = processed.replace(/(?<!⟨⟨)MDPH\d+(?!⟩⟩)/g, '')

        // Stage 8: Convert lists to HTML
        processed = convertListsToHTML(processed)

        if ((config.markdownProcessing || {}).processLinks !== false) {
          processed = replaceBareUrlsOutsideCode(processed)
        }

        // Stage 8.3: Restore display math placeholders that might be inside converted list HTML
        // This handles cases where display math placeholders were inside list items
        // and weren't restored in Stage 5.5 because they were hidden inside list placeholders
        processed = restoreDisplayMath(processed, displayMathExtraction.mathBlocks)

        // Stage 8.4: Render display math that was restored in Stage 8.3
        // Display math blocks restored here need to be rendered since they weren't rendered in Stage 6
        const displayDelimiters = sortMathDelimiters(
          normalizeDisplayMathDelimiters(config.displayMathDelimiters)
        )
        displayDelimiters.forEach(({ pattern }) => {
          processed = processed.replace(pattern, (fullMatch, math, ...rest) => {
            const offset = rest[rest.length - 2]
            if (typeof offset === 'number' && isInsideRenderedMathHtml(processed, offset)) {
              return fullMatch
            }
            if (fullMatch.includes('<span class="katex">')) {
              return fullMatch
            }
            const body = typeof math === 'string' ? math : fullMatch
            return safeRenderKatex(body, true, config.katexOptions)
          })
        })

        // Stage 8.5: Restore and render any inline math placeholders that were nested inside list placeholders
        // This handles cases where inline math placeholders were inside list items
        // and weren't restored in Stage 5.6 because they were hidden inside list placeholders
        processed = restoreInlineMath(processed, inlineMathExtraction.mathBlocks)

        // Render the restored inline math (using model-specific delimiters)
        const inlineDelimiters = [...mathRendererConfig.inlineMathDelimiters].sort((a, b) => {
          const priorityA = a.priority ?? 999
          const priorityB = b.priority ?? 999
          return priorityA - priorityB
        })
        inlineDelimiters.forEach(({ pattern }) => {
          processed = processed.replace(pattern, (_match, math) => {
            // Check if already rendered
            if (_match.includes('<span class="katex">')) {
              return _match
            }
            return safeRenderKatex(math, false, config.katexOptions)
          })
        })

        processed = renderBlockquoteMarkers(processed)

        // Stage 9: Apply paragraph breaks
        processed = applyParagraphBreaks(processed)

        // Apply post-processing if configured
        if (config.postProcessing) {
          for (const postProcessor of config.postProcessing) {
            processed = postProcessor(processed)
          }
        }

        // Final cleanup - handle any remaining inline math placeholders
        // This catches placeholders that might have been missed or had underscores removed by markdown processing
        // First, try to restore standard format placeholders: __INLINE_MATH_X__
        processed = restoreInlineMath(processed, inlineMathExtraction.mathBlocks)

        // Render any restored inline math that might have been restored above
        // Reuse inlineDelimiters from Stage 8.5
        inlineDelimiters.forEach(({ pattern }) => {
          processed = processed.replace(pattern, (_match, math) => {
            // Check if already rendered
            if (_match.includes('<span class="katex">')) {
              return _match
            }
            return safeRenderKatex(math, false, config.katexOptions)
          })
        })

        // Then check for any remaining placeholders in various formats
        // Check for both formats: __INLINE_MATH_X__ and INLINEMATHX (without underscores, possibly from bold processing)
        const remainingInlineMathRegex = /(?:__)?INLINE[_\s]*MATH[_\s]*(\d+)(?:__)?/gi
        processed = processed.replace(remainingInlineMathRegex, (_match, index) => {
          const blockIndex = parseInt(index, 10)
          if (blockIndex >= 0 && blockIndex < inlineMathExtraction.mathBlocks.length) {
            // Restore the original math block and render it
            const mathBlock = inlineMathExtraction.mathBlocks[blockIndex]
            // The mathBlock contains the full match with delimiters (e.g., "$x^2$" or "\\(x^2\\)")
            // Try to extract math content by matching against known delimiter patterns
            for (const { pattern } of inlineDelimiters) {
              const match = mathBlock.match(pattern)
              if (match && match[1]) {
                // Extract the math content (group 1 contains the math without delimiters)
                return safeRenderKatex(match[1], false, config.katexOptions)
              }
            }

            // Fallback: try to extract math content by removing common delimiters
            // Remove dollar signs, backslashes with parens/brackets
            let cleaned = mathBlock.trim()
            // Remove dollar sign delimiters
            cleaned = cleaned.replace(/^\$\$?|\$\$?$/g, '')
            // Remove \( and \) delimiters
            cleaned = cleaned.replace(/^\\\(|\\\)$/g, '')
            // Remove \[ and \] delimiters
            cleaned = cleaned.replace(/^\\\[|\\\]$/g, '')
            cleaned = cleaned.trim()

            if (cleaned) {
              return safeRenderKatex(cleaned, false, config.katexOptions)
            }
          }
          // If index is invalid, remove the placeholder
          return ''
        })

        // Final cleanup - only unescape markdown characters, not LaTeX commands
        // Don't remove backslashes that are part of LaTeX commands
        processed = unescapeMarkdownEscapesOutsideKatex(processed)

        // Render any remaining \\( \\) delimited math (double-escaped variant)
        processed = processed.replace(/\\\\\(\s*([\s\S]*?)\s*\\\\\)/g, (_match, math) => {
          if (_match.includes('<span class="katex">')) return math.trim()
          const trimmed = math.trim()
          if (!trimmed) return ''
          return safeRenderKatex(trimmed, false, config.katexOptions)
        })

        // Render any remaining \( \) delimited math that wasn't processed earlier
        processed = processed.replace(/\\\(\s*([\s\S]*?)\s*\\\)/g, (_match, math) => {
          if (_match.includes('<span class="katex">')) return math.trim()
          const trimmed = math.trim()
          if (!trimmed) return ''
          return safeRenderKatex(trimmed, false, config.katexOptions)
        })

        // Remove orphan opening delimiters before already-rendered KaTeX spans
        // (can occur when upstream patterns consume a closing \) unexpectedly).
        processed = processed.replace(/\\\\?\(\s*(?=<span class="katex">)/g, '')

        // Final aggressive cleanup: Remove ANY remaining MDPH or internal placeholders
        // This catches placeholders that might have escaped earlier stages
        // Apply multiple passes to ensure all variations are caught

        // First pass: Remove Unicode angle bracket format (most common internal format)
        processed = processed.replace(/⟨⟨MDPH\d+⟩⟩/g, '')

        // Second pass: Remove double parentheses format
        while (processed.includes('((MDPH')) {
          processed = processed.replace(/\(\(MDPH\d+\)\)/g, '')
        }

        // Third pass: Remove curly braces format
        while (processed.includes('{{MDPH')) {
          processed = processed.replace(/\{\{MDPH\d+\}\}/g, '')
        }

        // Fourth pass: Handle corrupted Unicode angle bracket format: <<MDPH (should be ⟨⟨MDPH)
        while (processed.includes('<<MDPH')) {
          processed = processed.replace(/<<MDPH\d+[^>]*>>?/g, '')
          processed = processed.replace(/<<MDPH\d+\)\)/g, '')
          processed = processed.replace(/<<MDPH\d+\(\(/g, '')
        }

        // Fifth pass: Remove single parentheses/braces and plain MDPH patterns
        processed = processed.replace(/\(MDPH\d+\)/g, '')
        processed = processed.replace(/\{MDPH\d+\}/g, '')

        // Sixth pass: Remove plain MDPH followed by digits (catches any remaining variations)
        // This is the most aggressive pattern and should catch everything
        processed = processed.replace(/(?<!⟨⟨)MDPH\d+(?!⟩⟩)/g, '')

        // Final pass: Remove any remaining Unicode angle bracket format (safety check)
        processed = processed.replace(/⟨⟨MDPH\d+⟩⟩/g, '')

        // Final attempt to restore any remaining placeholders before removing them
        // This handles cases where placeholders might have been missed in earlier stages
        processed = restoreDisplayMath(processed, displayMathExtraction.mathBlocks)
        processed = restoreInlineMath(processed, inlineMathExtraction.mathBlocks)

        // Render any restored math placeholders
        displayDelimiters.forEach(({ pattern }) => {
          processed = processed.replace(pattern, (fullMatch, math, ...rest) => {
            const offset = rest[rest.length - 2]
            if (typeof offset === 'number' && isInsideRenderedMathHtml(processed, offset)) {
              return fullMatch
            }
            if (fullMatch.includes('<span class="katex">')) {
              return fullMatch
            }
            const body = typeof math === 'string' ? math : fullMatch
            return safeRenderKatex(body, true, config.katexOptions)
          })
        })
        inlineDelimiters.forEach(({ pattern }) => {
          processed = processed.replace(pattern, (_match, math) => {
            if (_match.includes('<span class="katex">')) {
              return _match
            }
            return safeRenderKatex(math, false, config.katexOptions)
          })
        })

        // Only remove placeholders that couldn't be restored (orphaned placeholders)
        // Check if placeholder indices are valid before removing
        processed = processed.replace(/__INLINE_MATH_(\d+)__/g, (_match, index) => {
          const blockIndex = parseInt(index, 10)
          if (blockIndex >= 0 && blockIndex < inlineMathExtraction.mathBlocks.length) {
            // This placeholder should have been restored - try one more time
            const mathBlock = inlineMathExtraction.mathBlocks[blockIndex]
            for (const { pattern } of inlineDelimiters) {
              const match = mathBlock.match(pattern)
              if (match && match[1]) {
                return safeRenderKatex(match[1], false, config.katexOptions)
              }
            }
            // Fallback: extract math content manually
            let cleaned = mathBlock.trim()
            cleaned = cleaned.replace(/^\$\$?|\$\$?$/g, '')
            cleaned = cleaned.replace(/^\\\(|\\\)$/g, '')
            cleaned = cleaned.replace(/^\\\[|\\\]$/g, '')
            if (cleaned) {
              return safeRenderKatex(cleaned.trim(), false, config.katexOptions)
            }
          }
          // Invalid index - remove the placeholder
          return ''
        })

        processed = processed.replace(/__DISPLAY_MATH_(\d+)__/g, (_match, index) => {
          const blockIndex = parseInt(index, 10)
          if (blockIndex >= 0 && blockIndex < displayMathExtraction.mathBlocks.length) {
            // This placeholder should have been restored - try one more time
            const mathBlock = displayMathExtraction.mathBlocks[blockIndex]
            for (const { pattern } of displayDelimiters) {
              const match = mathBlock.match(pattern)
              if (match && match[1]) {
                return safeRenderKatex(match[1], true, config.katexOptions)
              }
            }
            // Fallback: extract math content manually
            let cleaned = mathBlock.trim()
            cleaned = cleaned.replace(/^\$\$|\$\$$/g, '')
            cleaned = cleaned.replace(/^\\\[|\\\]$/g, '')
            if (cleaned) {
              return safeRenderKatex(cleaned.trim(), true, config.katexOptions)
            }
          }
          // Invalid index - remove the placeholder
          return ''
        })

        // Remove any malformed placeholder variations (case insensitive)
        processed = processed.replace(/\b(?:INLINE|DISPLAY)[_\s]*MATH[_\s]*\d+\b/gi, '')

        // Final cleanup: Remove any remaining markdown header markers that weren't converted
        // This is a safety net to ensure headers don't show up as raw markdown in the output
        // Only match at the start of a line to avoid false positives
        processed = processed.replace(/^######\s+/gm, '')
        processed = processed.replace(/^#####\s+/gm, '')
        processed = processed.replace(/^####\s+/gm, '')
        processed = processed.replace(/^###\s+/gm, '')
        processed = processed.replace(/^##\s+/gm, '')
        processed = processed.replace(/^#\s+/gm, '')

        // ABSOLUTE FINAL cleanup: Remove ANY remaining MDPH placeholders in ALL formats
        // This is the last chance to catch placeholders before output
        // Apply in multiple passes to catch all variations
        let cleanupIterations = 0
        let previousCleanupLength = 0
        while (previousCleanupLength !== processed.length && cleanupIterations < 5) {
          previousCleanupLength = processed.length
          cleanupIterations++

          // Remove all known MDPH placeholder formats
          processed = processed.replace(/⟨⟨MDPH\d+⟩⟩/g, '')
          processed = processed.replace(/\(\(MDPH\d+\)\)/g, '')
          processed = processed.replace(/\{\{MDPH\d+\}\}/g, '')
          processed = processed.replace(/\(MDPH\d+\)/g, '')
          processed = processed.replace(/\{MDPH\d+\}/g, '')
          processed = processed.replace(/(?<!⟨⟨)MDPH\d+(?!⟩⟩)/g, '')
          processed = processed.replace(/<<MDPH\d+[^>]*>>?/g, '')
        }

        // Remove any empty placeholder shells that might remain
        processed = processed.replace(/⟨⟨\s*⟩⟩/g, '')

        // Stage 10: Restore protected content last so no markdown, math or cleanup pass
        // above can modify it
        processed = restoreLiteralDollars(processed)
        processed = restoreInlineCode(processed, inlineCodeExtraction.spans)
        processed = unescapeGfmTableCellCodePipes(processed)
        processed = processed.replace(/__CODE_BLOCK_(\d+)__/g, (_match, index) => {
          const block = codeBlockExtraction.blocks[parseInt(index, 10)]
          return block ? renderCodeBlock(block.language, block.content) : ''
        })
        processed = applyBlockDirection(processed)

        return processed
      } catch (error) {
        return `<div style="color: red; padding: 10px; border: 1px solid red;">
                <strong>Rendering Error:</strong> ${error instanceof Error ? error.message : String(error)}
                <pre style="margin-top: 10px; padding: 10px; background: #f5f5f5;">${text.substring(0, 500)}</pre>
            </div>`
      }
      // Helper functions (cleanMalformedContent, extractDisplayMath, etc.) are pure functions
      // that only depend on `config`. They are included in deps for correctness, and config
      // is the primary dependency that triggers recalculation.
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config]
  )

  // RENDER

  // These hooks depend on renderLatex function which is defined below (around line 2409)
  // renderLatex will be available when hooks execute during render
  // Note: renderLatex is a const function, so it's not hoisted, but it will be available
  // when these hooks execute because hooks run during render after all code is parsed

  const processedContent = useMemo(() => {
    if (!isValidChildren || streaming) return ''
    return renderLatex(citedChildren)
  }, [citedChildren, isValidChildren, renderLatex, streaming])

  const displayHtml = useMemo(() => {
    if (!sanitizeHtml) return processedContent
    try {
      const next = sanitizeHtml(processedContent)
      return typeof next === 'string' ? next : ''
    } catch {
      return ''
    }
  }, [processedContent, sanitizeHtml])

  // Extract languages from code blocks in the content
  const detectedLanguages = useMemo(() => {
    if (!isValidChildren) return []
    const languages = new Set<string>()
    const codeBlockRegex = /```(\w+)?/g
    let match
    while ((match = codeBlockRegex.exec(children)) !== null) {
      if (match[1]) {
        const lang = match[1].toLowerCase()
        // Map aliases to Prism language names
        const languageMap: Record<string, string> = {
          js: 'javascript',
          ts: 'typescript',
          py: 'python',
          rb: 'ruby',
          sh: 'bash',
          yml: 'yaml',
          html: 'markup',
          xml: 'markup',
          'c++': 'cpp',
          cs: 'csharp',
        }
        if (lang === 'mermaid') continue
        languages.add(languageMap[lang] || lang)
      }
    }
    return Array.from(languages)
  }, [children, isValidChildren])

  // Load KaTeX CSS dynamically on component mount (only once)
  useEffect(() => {
    loadKatexCss().catch(() => {
      // Silently handle KaTeX CSS loading errors
    })
  }, [])

  useEffect(() => {
    const root = document.documentElement
    const read = () => {
      const next = root.getAttribute('data-theme') === 'dark' ? 'dark' : 'default'
      setMermaidTheme(current => (current === next ? current : next))
    }
    read()
    const observer = new MutationObserver(read)
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const root = contentRef.current
    if (!root || !shouldUpgradeMermaidDiagrams()) return
    const nodes = Array.from(root.querySelectorAll<HTMLElement>('.mermaid-diagram'))
    const jobs = nodes
      .map(node => ({
        node,
        source: node.querySelector('code')?.textContent ?? '',
      }))
      .filter(
        job =>
          job.node.hasAttribute('data-mermaid-pending') ||
          job.node.getAttribute('data-mermaid-theme') !== mermaidTheme
      )
    if (jobs.length === 0) return

    let cancelled = false
    void (async () => {
      for (const job of jobs) {
        if (cancelled || !job.node.isConnected) return
        try {
          const svg = await renderMermaidSvg(job.source, mermaidTheme)
          if (cancelled || !job.node.isConnected) return
          let host = job.node.querySelector<HTMLElement>('.mermaid-svg')
          if (!host) {
            host = document.createElement('div')
            host.className = 'mermaid-svg'
            job.node.appendChild(host)
          }
          host.innerHTML = svg
          job.node.setAttribute('data-mermaid-theme', mermaidTheme)
          job.node.setAttribute('data-mermaid-rendered', 'true')
          job.node.removeAttribute('data-mermaid-pending')
        } catch {
          if (cancelled || !job.node.isConnected) return
          job.node.outerHTML = renderMermaidFallback(job.source)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [displayHtml, mermaidTheme])

  // Load Prism.js dynamically when code blocks are detected

  useEffect(() => {
    if (detectedLanguages.length === 0) {
      return // No code blocks, no need to load Prism
    }

    if (isPrismLoaded()) {
      setPrismLoaded(true)
      return
    }

    // Load Prism with required languages
    loadPrism({
      languages: detectedLanguages,
      onLoad: () => {
        setPrismLoaded(true)
      },
      onError: () => {
        // Silently handle Prism.js loading errors
      },
    })
  }, [detectedLanguages])

  // Apply Prism highlighting after content is rendered and Prism is loaded

  useEffect(() => {
    if (streaming || !prismLoaded || !contentRef.current) return

    const highlightCode = () => {
      if (!contentRef.current) return

      const Prism = getPrism()
      if (!Prism || !Prism.highlightAllUnder || !Prism.languages) {
        return
      }

      try {
        // Only highlight if we have code elements
        const codeElements = contentRef.current.querySelectorAll('code[class*="language-"]')
        if (codeElements.length > 0) {
          Prism.highlightAllUnder(contentRef.current)
        }
      } catch {
        // Silently handle Prism highlighting errors
      }
    }

    // Small delay to ensure DOM is ready
    const timer = setTimeout(highlightCode, 100)
    return () => clearTimeout(timer)
  }, [children, prismLoaded, streaming])

  // Early return check - must be after all hooks
  if (!isValidChildren) {
    return <div>Invalid content</div>
  }

  if (streaming) {
    return (
      <StreamingLatex
        source={citedChildren}
        className={className}
        contentRef={contentRef}
        renderLatex={renderLatex}
        prismLoaded={prismLoaded}
      />
    )
  }

  return (
    <div
      ref={contentRef}
      className={`latex-content ${className}`}
      dangerouslySetInnerHTML={{ __html: displayHtml }}
      style={{
        whiteSpace: 'normal',
        fontFamily: 'inherit',
        lineHeight: 'inherit',
        wordWrap: 'break-word',
        overflowWrap: 'break-word',
        maxWidth: '100%',
      }}
    />
  )
}

export default LatexRenderer
