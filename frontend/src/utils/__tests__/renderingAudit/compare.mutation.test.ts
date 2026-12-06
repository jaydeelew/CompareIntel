/**
 * Comparator must fail on real DOM corruptions, not only leftover placeholders.
 */
import { describe, expect, it } from 'vitest'

import { compareSignatures } from './compare'
import { signatureFromHtml } from './signature'

describe('compareSignatures mutation detection', () => {
  it('fails when an ordinary paragraph is deleted', () => {
    const ref = signatureFromHtml(
      '<h2>Section</h2><p>This entire ordinary paragraph should remain visible.</p>'
    )
    const actual = signatureFromHtml('<h2>Section</h2>')
    const result = compareSignatures(ref, actual)
    expect(result.pass).toBe(false)
    expect(result.diffs.some(d => d.field === 'visibleText')).toBe(true)
  })

  it('fails when fenced-code contents change', () => {
    const ref = signatureFromHtml("<pre><code>console.log('correct');</code></pre>")
    const actual = signatureFromHtml('<pre><code>THIS IS WRONG</code></pre>')
    const result = compareSignatures(ref, actual)
    expect(result.pass).toBe(false)
    expect(result.diffs.some(d => d.field === 'fencedCode')).toBe(true)
  })

  it('fails when equation x=1 is changed to x=999', () => {
    const ref = signatureFromHtml(
      '<span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML"><semantics><mrow><mi>x</mi><mo>=</mo><mn>1</mn></mrow><annotation encoding="application/x-tex">x=1</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">x=1</span></span>'
    )
    const actual = signatureFromHtml(
      '<span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML"><semantics><mrow><mi>x</mi><mo>=</mo><mn>999</mn></mrow><annotation encoding="application/x-tex">x=999</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">x=999</span></span>'
    )
    const result = compareSignatures(ref, actual)
    expect(result.pass).toBe(false)
    expect(result.diffs.some(d => d.field === 'texSources')).toBe(true)
  })

  it('fails when a list is replaced by a paragraph', () => {
    const ref = signatureFromHtml('<ul><li>alpha</li><li>beta</li></ul>')
    const actual = signatureFromHtml('<p>alpha beta</p>')
    const result = compareSignatures(ref, actual)
    expect(result.pass).toBe(false)
    expect(result.diffs.some(d => d.field === 'listItemCount')).toBe(true)
  })

  it('fails when all math is removed', () => {
    const ref = signatureFromHtml(
      '<span class="katex-display"><span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML" display="block"><semantics><mrow><mi>E</mi></mrow><annotation encoding="application/x-tex">E=mc^2</annotation></semantics></math></span></span></span><span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML"><semantics><mrow><mi>x</mi></mrow><annotation encoding="application/x-tex">x=1</annotation></semantics></math></span></span>'
    )
    const actual = signatureFromHtml('')
    const result = compareSignatures(ref, actual)
    expect(result.pass).toBe(false)
    expect(result.diffs.some(d => d.field === 'texSources' || d.field === 'displayMathCount')).toBe(
      true
    )
  })

  it('fails when inline table-cell code is turned into a block', () => {
    const ref = signatureFromHtml('<table><tr><td>`` <code> </code> blocks</td></tr></table>')
    const actual = signatureFromHtml(
      '<table><tr><td>`` <div class="code-block"><code> </code></div> blocks</td></tr></table>'
    )
    const result = compareSignatures(ref, actual)
    expect(result.pass).toBe(false)
    expect(result.diffs.some(d => d.field === 'blockCodeCount' || d.field === 'codeSpans')).toBe(
      true
    )
  })

  it('fails when table cell alignment is dropped', () => {
    const ref = signatureFromHtml(
      '<table><tr><th style="text-align:center">c</th></tr><tr><td style="text-align:right">1</td></tr></table>'
    )
    const actual = signatureFromHtml('<table><tr><th>c</th></tr><tr><td>1</td></tr></table>')
    const result = compareSignatures(ref, actual)
    expect(result.pass).toBe(false)
    expect(result.diffs.some(d => d.field === 'tableCellAlignments')).toBe(true)
  })

  it('fails when bold is removed', () => {
    const ref = signatureFromHtml('<p><strong>hello</strong> world</p>')
    const actual = signatureFromHtml('<p>hello world</p>')
    const result = compareSignatures(ref, actual)
    expect(result.pass).toBe(false)
    expect(result.diffs.some(d => d.field === 'strongTexts')).toBe(true)
  })

  it('fails when italic is changed to bold', () => {
    const ref = signatureFromHtml('<p><em>hello</em> world</p>')
    const actual = signatureFromHtml('<p><strong>hello</strong> world</p>')
    const result = compareSignatures(ref, actual)
    expect(result.pass).toBe(false)
    expect(result.diffs.some(d => d.field === 'emTexts' || d.field === 'strongTexts')).toBe(true)
  })

  it('fails when a blockquote is removed', () => {
    const ref = signatureFromHtml('<blockquote>quoted text</blockquote>')
    const actual = signatureFromHtml('<p>quoted text</p>')
    const result = compareSignatures(ref, actual)
    expect(result.pass).toBe(false)
    expect(result.diffs.some(d => d.field === 'blockquoteCount')).toBe(true)
  })

  it('fails when a nested task checkbox is flattened to literal text', () => {
    const ref = signatureFromHtml(
      '<ul><li><input type="checkbox" checked disabled> Parent<ul><li><input type="checkbox" checked disabled> Child</li></ul></li></ul>'
    )
    const actual = signatureFromHtml(
      '<ul><li><input type="checkbox" checked disabled> Parent - [x] Child</li></ul>'
    )
    const result = compareSignatures(ref, actual)
    expect(result.pass).toBe(false)
    expect(result.diffs.some(d => d.field === 'taskChecks')).toBe(true)
  })

  it('does not treat a math less-than as an HTML tag', () => {
    const html =
      '<p>x <span class="katex"><span class="katex-html">&lt;0</span></span></p><p>later &gt; 1</p>'
    expect(signatureFromHtml(html).literalHtmlTags).toEqual([])
  })

  it('sees a tag name that KaTeX split out of the tag', () => {
    const html =
      '<p>&lt;<span class="katex"><span class="katex-html">÷</span></span> align="center"&gt;</p>'
    expect(signatureFromHtml(html).literalHtmlTags).toEqual(['<÷ align="center">'])
  })

  it('fails when an inline HTML tag is escaped instead of rendered', () => {
    const ref = signatureFromHtml('<p>Inline HTML: <b>Bold text</b> and <i>slant</i></p>')
    const actual = signatureFromHtml(
      '<p>Inline HTML: &lt;b&gt;Bold text&lt;/b&gt; and &lt;i&gt;slant&lt;/i&gt;</p>'
    )
    const result = compareSignatures(ref, actual)
    expect(result.pass).toBe(false)
    expect(result.diffs.some(d => d.field === 'literalHtmlTags')).toBe(true)
  })

  it('fails when an HTML tag name is rewritten as a division sign', () => {
    const ref = signatureFromHtml('<div align="center"></div><p>Centered</p>')
    const actual = signatureFromHtml('<p>&lt;÷ align="center"&gt;</p><p>Centered</p>')
    const result = compareSignatures(ref, actual)
    expect(result.pass).toBe(false)
    expect(result.diffs.some(d => d.field === 'literalHtmlTags')).toBe(true)
  })

  it('fails when an ordered list is changed to bullets', () => {
    const ref = signatureFromHtml('<ol><li>alpha</li><li>beta</li></ol>')
    const actual = signatureFromHtml('<ul><li>alpha</li><li>beta</li></ul>')
    const result = compareSignatures(ref, actual)
    expect(result.pass).toBe(false)
    expect(result.diffs.some(d => d.field === 'listTags')).toBe(true)
  })
})
