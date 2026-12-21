import { describe, expect, it } from 'vitest'

import { extractCodeBlocks } from '../codeBlockPreservation'
import {
  LITERAL_DOLLAR,
  convertListPlaceholdersToHTML,
  extractInlineCode,
  markBlockquotes,
  processMarkdownLists,
  protectCurrencyDollars,
  protectEscapedDollars,
  protectParenthesizedDelimiterExamples,
  renderBlockquoteMarkers,
  restoreInlineCode,
  restoreLiteralDollars,
  safeRenderKatex,
  isOffsetInGfmTableCell,
  unescapeGfmPipesInTableMathLatex,
  unescapeGfmTableCellCodePipes,
  unescapeMarkdownEscapesOutsideKatex,
  literalizeUnpairedDoubleDollars,
} from '../latex'

const L = LITERAL_DOLLAR

describe('protectCurrencyDollars', () => {
  it.each([
    ['costs $5 and the shipping is $10', `costs ${L}5 and the shipping is ${L}10`],
    ['a $1,200 laptop, $300 monitor', `a ${L}1,200 laptop, ${L}300 monitor`],
    ['for a total of $15.', `for a total of ${L}15.`],
    ['$5-$10 range', `${L}5-${L}10 range`],
    ['between $5 and $x$ here', `between ${L}5 and $x$ here`],
  ])('treats %j as currency', (input, expected) => {
    expect(protectCurrencyDollars(input)).toBe(expected)
  })

  it.each(['$x$', '$5x+3$', '$100$ represents', '$a^2 + b^2 = c^2$', 'Let $x$ and $y = 2$'])(
    'leaves real inline math %j untouched',
    input => {
      expect(protectCurrencyDollars(input)).toBe(input)
    }
  )

  it('leaves padded inline math with spaces inside the dollars untouched (Qwen 04)', () => {
    const input = "1. The derivative $ f'(x) $\n2. The integral $ \\int f(x) \\, dx $"
    expect(protectCurrencyDollars(input)).toBe(input)
  })

  it('pairs dollars per table cell', () => {
    expect(protectCurrencyDollars('| $0.03 | Claude | 200k | $0.02 |')).toBe(
      `| ${L}0.03 | Claude | 200k | ${L}0.02 |`
    )
    expect(protectCurrencyDollars('| Sum | $\\sum_{i=1}^{n} i$ | $n!$ |')).toBe(
      '| Sum | $\\sum_{i=1}^{n} i$ | $n!$ |'
    )
    expect(protectCurrencyDollars('| $x | y$ |')).toBe(`| ${L}x | y${L} |`)
  })

  it('ignores $$ display delimiters', () => {
    expect(protectCurrencyDollars('$$x$$ costs $5')).toBe(`$$x$$ costs ${L}5`)
  })

  it('literalizes unpaired leftover $$ without swallowing a later $$...$$ pair', () => {
    const leftover = 'Interpreting $ for inline math and $$ for display math can help.'
    expect(protectCurrencyDollars(leftover)).toContain(`${L}${L} for display math`)

    const withLaterPair =
      'Interpreting $ for inline math and $$ for display math can help: $...$ or $$...$$.'
    const out = protectCurrencyDollars(withLaterPair)
    expect(out).toContain(`${L}${L} for display math`)
    expect(out).toContain('$$...$$')
  })

  it('does not pair a leftover mid-line $$ with the next $$E=mc^2$$ opener', () => {
    const input = 'For display math use $$ as delimiter.\n\n$$E=mc^2$$'
    const out = protectCurrencyDollars(input)
    expect(out).toContain(`use ${L}${L} as delimiter.`)
    expect(out).toContain('$$E=mc^2$$')
  })

  it('keeps The formula is $$ / E=mc^2 / $$ as a real display pair', () => {
    const input = 'The formula is $$\nE=mc^2\n$$'
    expect(literalizeUnpairedDoubleDollars(input)).toBe(input)
    expect(protectCurrencyDollars(input)).toBe(input)
  })

  it('splits $x$$y$$z$ so $$y$$ is not display math and no characters are invented', () => {
    expect(literalizeUnpairedDoubleDollars('$x$$y$$z$')).toBe(`x${L}y${L}$z$`)
    expect(protectCurrencyDollars('$x$$y$$z$')).toBe(`x${L}y${L}$z$`)
    expect(literalizeUnpairedDoubleDollars('$x$$y$$z$\n\n$$E=mc^2$$')).toBe(
      `x${L}y${L}$z$\n\n$$E=mc^2$$`
    )
  })

  it('leaves spaced dollars, currency beside display math, and real $$ pairs alone', () => {
    expect(literalizeUnpairedDoubleDollars('$x$ $y$ $z$')).toBe('$x$ $y$ $z$')
    expect(literalizeUnpairedDoubleDollars('$100 and $$x$$')).toBe('$100 and $$x$$')
    expect(literalizeUnpairedDoubleDollars('$$E=mc^2$$')).toBe('$$E=mc^2$$')
    expect(protectCurrencyDollars('costs $5 and the shipping is $10')).toBe(
      `costs ${L}5 and the shipping is ${L}10`
    )
  })

  it('does not pair $HOME with a later currency $', () => {
    expect(protectCurrencyDollars('The shell variable $HOME is set. Price: $99.99.')).toBe(
      `The shell variable ${L}HOME is set. Price: ${L}99.99.`
    )
  })
})

describe('parenthesized empty delimiter examples', () => {
  it('literalizes ($$), ($), (\\[ \\]), and (\\( \\)) so they cannot open math spans', () => {
    const input =
      '**Display math ($$):**\n$$x^2$$\n**Display math (\\[ \\]):**\n\\[E=mc^2\\]\n**Inline math ($):**\n$a+b$\n**Inline math (\\( \\)):**\n\\(x=5\\)'
    const protectedText = protectParenthesizedDelimiterExamples(input)
    expect(protectedText).not.toContain('($$)')
    expect(protectedText).not.toContain('($)')
    expect(protectedText).not.toMatch(/\(\\\[\s*\\\]\)/)
    expect(protectedText).not.toMatch(/\(\\\(\s*\\\)\)/)
    expect(protectedText).toContain(`(${L}${L})`)
    expect(protectedText).toContain(`(${L})`)
    expect(restoreLiteralDollars(protectedText)).toBe(
      '**Display math ($$):**\n$$x^2$$\n**Display math ([ ]):**\n\\[E=mc^2\\]\n**Inline math ($):**\n$a+b$\n**Inline math (( )):**\n\\(x=5\\)'
    )
  })

  it('does not rewrite real parenthesized math or currency', () => {
    const input = '($100) and $(x^2)$ and $$E=mc^2$$ and \\[a+b\\]'
    expect(protectParenthesizedDelimiterExamples(input)).toBe(input)
  })
})

describe('escaped dollars', () => {
  it('turns \\$ into a literal token but leaves \\\\$ alone', () => {
    expect(protectEscapedDollars('costs \\$5 and \\$10')).toBe(`costs ${L}5 and ${L}10`)
    expect(protectEscapedDollars('a \\\\$x$')).toBe('a \\\\$x$')
    // `\\\$1,200` is one visible backslash and a dollar, matching markdown-it.
    expect(protectEscapedDollars('Computer: \\\\\\$1,200')).toBe(`Computer: \\${L}1,200`)
    expect(restoreLiteralDollars(`${L}5`)).toBe('$5')
  })

  it('renders literal tokens inside math as \\$', () => {
    const html = safeRenderKatex(`= ${L}150`, false)
    expect(html).toContain('katex')
    expect(html).not.toContain('katex-error')
    expect(html).toContain('\\&#36;150')
  })
})

describe('inline code protection', () => {
  it('round-trips spans as escaped <code>', () => {
    const { text, spans } = extractInlineCode('The variable `x^2` and `<b>` and `$price`.')
    expect(text).not.toContain('`')
    expect(text).not.toContain('x^2')
    expect(spans).toEqual(['x^2', '<b>', '$price'])
    expect(restoreInlineCode(text, spans)).toBe(
      'The variable <code class="inline-code">x^2</code> and <code class="inline-code">&lt;b&gt;</code> and <code class="inline-code">$price</code>.'
    )
  })

  it('keeps `` `$x$` `` as one code span so $x$ is not math (GLM 5 05)', () => {
    const { text, spans } = extractInlineCode(
      'In Markdown, writing `` `$x$` `` renders as inline code, whereas writing $y$ renders as math.'
    )
    expect(spans).toEqual(['`$x$`'])
    expect(text).not.toContain('$x$')
    expect(text).toContain('$y$')
    expect(restoreInlineCode(text, spans)).toContain('<code class="inline-code">`$x$`</code>')
  })

  it('pairs `$`100`, `$`0.99` as CommonMark code spans, leaving bare $ literal (Step 5 05)', () => {
    const line = '- Escaped currency: `$`100`, `$`0.99, or literal `$` signs'
    const { text, spans } = extractInlineCode(line)
    expect(spans).toEqual(['$', ', ', '0.99, or literal '])
    expect(text).toContain('100')
    expect(text).toMatch(/\$` signs$/)
    const protectedText = protectCurrencyDollars(text)
    expect(protectedText).not.toMatch(/(?<!\uE000)\$/)
    expect(restoreLiteralDollars(restoreInlineCode(protectedText, spans))).toBe(
      '- Escaped currency: <code class="inline-code">$</code>100<code class="inline-code">, </code>$<code class="inline-code">0.99, or literal </code>$` signs'
    )
  })
})

describe('inline-code placeholders are not math spans', () => {
  it('literalizes leftover $ wrapping only an inline-code placeholder', () => {
    const placeholder = '\uE0010\uE002'
    expect(protectCurrencyDollars(`$${placeholder}$`)).toBe(`${L}${placeholder}${L}`)
  })
})

describe('blockquotes', () => {
  it('strips nested > markers so leftover quotes are not visible (GLM 5 05)', () => {
    const marked = markBlockquotes(
      '> **Euler**\n> $$ e^{i\\pi} + 1 = 0 $$\n>\n> > Nested quote containing inline code:\n> > You can verify this.'
    )
    expect(marked).not.toMatch(/^>/m)
    expect(marked).not.toContain('> Nested')
    expect(marked).toContain('Nested quote containing inline code:')
  })

  it('strips > markers and wraps the run', () => {
    const marked = markBlockquotes('Intro\n> This is a blockquote\n> with multiple lines\nAfter')
    expect(marked).not.toContain('>')
    const html = renderBlockquoteMarkers(marked)
    expect(html).toMatch(
      /<blockquote class="markdown-blockquote"[^>]*>This is a blockquote\nwith multiple lines<\/blockquote>/
    )
    expect(html).toContain('Intro')
    expect(html).toContain('After')
  })

  it('exposes quoted list items to list processing', () => {
    const marked = markBlockquotes('> Note:\n> - one\n> - two')
    expect(processMarkdownLists(marked)).toContain('__UL_0__one__/UL__\n__UL_0__two__/UL__')
  })

  it('keeps nested blank `> >` lines so a fence stays in the inner quote', () => {
    const extracted = extractCodeBlocks(
      ['> > - one', '> >', '> > ```js', '> > const nested = true', '> > ```'].join('\n')
    )
    const marked = markBlockquotes(extracted.text)
    expect(marked).toMatch(/\uE010[\s\S]*\uE010[\s\S]*__CODE_BLOCK_0__[\s\S]*\uE011/)
  })
})

describe('lists', () => {
  it('does not count the preceding blank line as indentation', () => {
    expect(processMarkdownLists('Intro\n\n1. First\n2. Second')).toContain(
      '\n\n__OL_0_1__First__/OL__\n__OL_0_2__Second__/OL__'
    )
  })

  it('keeps the blank line after an ordered list', () => {
    expect(processMarkdownLists('1. Third item\n\n## Tables')).toBe(
      '__OL_0_1__Third item__/OL__\n\n## Tables'
    )
  })

  it('builds nested ordered and mixed lists', () => {
    const placeholders = processMarkdownLists(
      '1. First item\n   1. Nested first\n   2. Nested second\n2. Second item\n   - bullet'
    )
    expect(convertListPlaceholdersToHTML(placeholders)).toBe(
      '<ol><li value="1">First item<ol><li value="1">Nested first</li><li value="2">Nested second</li></ol></li>' +
        '<li value="2">Second item<ul><li>bullet</li></ul></li></ol>'
    )
  })

  it('merges indented continuation lines into the bullet above', () => {
    expect(processMarkdownLists('- Calculate:  \n     $c = 5$\n- Next')).toBe(
      '__UL_0__Calculate:<br>$c = 5$__/UL__\n__UL_0__Next__/UL__'
    )
  })

  it('applies bold to ordered-list continuation lines (Gemini 04 leftover **)', () => {
    const out = processMarkdownLists(
      '2. **Find critical points**:\n   Thus the points are at **$x = 0$** and **$x = 2$**.\n'
    )
    expect(out).toContain('<strong>$x = 0$</strong>')
    expect(out).toContain('<strong>$x = 2$</strong>')
    expect(out).not.toContain('**$x = 0$**')
  })
})

describe('GFM table-cell pipe escapes (math)', () => {
  it('detects offsets inside GFM table cells', () => {
    const row = '| Absolute | $f(x) = \\|x\\|$ | $5$ | Escaped pipes `\\|` inside table math |'
    const header = '| Concept | Formula | Value | Notes |\n|---------|---------|-------|-------|\n'
    const text = `${header}${row}`
    const formulaStart = text.indexOf('$f(x)')
    expect(isOffsetInGfmTableCell(text, formulaStart)).toBe(true)
    expect(isOffsetInGfmTableCell('Norm $\\|x\\|_2$ prose', 6)).toBe(false)
  })

  it('unescapes \\| in table math TeX only', () => {
    expect(unescapeGfmPipesInTableMathLatex('f(x)=\\|x\\|')).toBe('f(x)=|x|')
    expect(unescapeGfmPipesInTableMathLatex('\\|x\\|_2')).toBe('|x|_2')
  })
})

describe('inline code in GFM table cells', () => {
  const table = (row: string) => `| A | B |\n| --- | --- |\n${row}`

  it('extracts a span whose only pipes are escaped \\|', () => {
    const { text, spans } = extractInlineCode(
      table('| Norm / Abs | `\\|x\\| \\le 1 \\implies \\lvert x \\rvert \\le 1` |')
    )
    expect(spans).toEqual(['\\|x\\| \\le 1 \\implies \\lvert x \\rvert \\le 1'])
    expect(text).not.toContain('\\le')
  })

  it('leaves a span with an unescaped pipe so the row can still split', () => {
    const { text, spans } = extractInlineCode(table('| a | `foo | bar` |'))
    expect(spans).toEqual([])
    expect(text).toContain('`foo | bar`')
  })
})

describe('GFM table-cell code pipes', () => {
  it('unescapes \\| inside <code> in table cells only', () => {
    const html =
      '<table><tr><td><code>\\|</code> conflicts</td></tr></table><p>keep <code>\\|</code></p>'
    const out = unescapeGfmTableCellCodePipes(html)
    expect(out).toContain('<td><code>|</code> conflicts</td>')
    expect(out).toContain('<p>keep <code>\\|</code></p>')
  })
})

describe('unescapeMarkdownEscapesOutsideKatex', () => {
  it('unescapes prose markdown but keeps \\\\- inside a KaTeX annotation', () => {
    const html =
      'A \\*bold\\* note <span class="katex"><span class="katex-mathml"><annotation encoding="application/x-tex">d&amp;-b\\\\-c</annotation></span></span> and \\( leftover'
    const out = unescapeMarkdownEscapesOutsideKatex(html)
    expect(out).toContain('A *bold* note')
    expect(out).toContain('d&amp;-b\\\\-c')
    expect(out).toContain('and ( leftover')
  })
})

describe('unclosed fence protection', () => {
  it('keeps $ and \\ inside an unclosed backtick fence out of the remaining markdown', () => {
    const text = [
      'See the sample:',
      '```python',
      'price = $50',
      'path = "\\frac"',
      '# Formula',
    ].join('\n')
    const extracted = extractCodeBlocks(text)
    expect(extracted.blocks).toHaveLength(1)
    expect(extracted.blocks[0].content).toContain('price = $50')
    expect(extracted.blocks[0].content).toContain('\\frac')
    expect(extracted.text).toContain('See the sample:')
    expect(extracted.text).not.toContain('$50')
    expect(extracted.text).not.toContain('\\frac')
    expect(extracted.text).not.toContain('# Formula')
    const dollars = protectCurrencyDollars(extracted.text)
    expect(dollars).not.toContain('$50')
  })

  it('keeps $ and \\ inside an unclosed tilde fence out of the remaining markdown', () => {
    const text = ['~~~', 'cost = $9', 'slash = \\alpha', '# Formula'].join('\n')
    const extracted = extractCodeBlocks(text)
    expect(extracted.blocks).toHaveLength(1)
    expect(extracted.blocks[0].content).toContain('cost = $9')
    expect(extracted.blocks[0].content).toContain('\\alpha')
    expect(extracted.text).toBe('__CODE_BLOCK_0__')
  })

  it('still shields $ inside a closed fence the same way', () => {
    const extracted = extractCodeBlocks('```\nprice = $50\n```\nAfter $x$.')
    expect(extracted.blocks[0].content).toBe('price = $50')
    expect(extracted.text).toContain('After $x$.')
    expect(extracted.text).not.toContain('$50')
  })
})
