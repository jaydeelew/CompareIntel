/**
 * Truncated replies that end inside an unclosed fence must match the
 * CommonMark/GFM + KaTeX reference for the whole Scenario 3 section.
 * Waits on rendered page state only. No sleep and no networkidle.
 */
import { expect, test } from '@playwright/test'
import { JSDOM } from 'jsdom'
import { waitForHarnessRender } from './test-helpers'
import { BUG_CASES } from '../frontend/src/utils/__tests__/renderingAudit/catalog'
import { compareSignatures } from '../frontend/src/utils/__tests__/renderingAudit/compare'
import { renderReferenceHtml } from '../frontend/src/utils/__tests__/renderingAudit/reference'
import { loadBugSection } from '../frontend/src/utils/__tests__/renderingAudit/section'
import { signatureFromElement } from '../frontend/src/utils/__tests__/renderingAudit/signature'

async function renderSection(
  page: import('@playwright/test').Page,
  modelId: string,
  content: string
) {
  await page.goto('/')
  await page.waitForFunction(
    () => (document.body?.textContent || '').includes('Waiting for render request'),
    { timeout: 25000 }
  )
  await page.evaluate(
    ({ modelId, content }) => {
      window.postMessage({ type: 'render', modelId, content }, '*')
    },
    { modelId, content }
  )
  await waitForHarnessRender(page)
}

test.describe('unclosed fence at EOF matches CommonMark/GFM', () => {
  test('gemini-helium Scenario 3 unclosed python fence', async ({ page }) => {
    const bug = BUG_CASES.find(entry => entry.id === '37-unclosed-fence-eof')
    expect(bug, 'catalog has 37-unclosed-fence-eof').toBeTruthy()
    const { section } = loadBugSection(bug!)

    for (const width of [960, 390]) {
      await page.setViewportSize({ width, height: 1200 })
      await renderSection(page, bug!.modelId, section)

      const audit = await page.evaluate(() => {
        const root = document.querySelector('.latex-content') as HTMLElement | null
        const code = root?.querySelector('pre code')?.textContent || ''
        const headings = Array.from(root?.querySelectorAll('h1, h2, h3, h4, h5, h6') || []).map(
          node => ({ tag: node.tagName, text: node.textContent || '' })
        )
        return {
          html: root?.innerHTML || '',
          code,
          headings,
          hasPreCode: Boolean(root?.querySelector('pre code')),
          h1Formula: headings.some(item => item.tag === 'H1' && item.text.trim() === 'Formula'),
          strayPythonFence: (root?.textContent || '').includes('```python'),
          strayBackticks: (root?.textContent || '').includes('```'),
        }
      })

      expect(audit.hasPreCode, `pre code @ ${width}`).toBe(true)
      expect(audit.code, `code body @ ${width}`).toContain('# Formula')
      expect(audit.code, `code body @ ${width}`).toContain('import math')
      expect(audit.h1Formula, `h1 Formula @ ${width}`).toBe(false)
      expect(audit.strayPythonFence, `literal fence @ ${width}`).toBe(false)
      expect(audit.strayBackticks, `stray backticks @ ${width}`).toBe(false)
      expect(
        audit.headings.some(item => item.text.includes('Scenario 3: Code and Math Mixed')),
        `section heading @ ${width}`
      ).toBe(true)

      const actualDom = new JSDOM(`<div class="latex-content">${audit.html}</div>`)
      const refDom = new JSDOM(`<div class="latex-content">${renderReferenceHtml(section)}</div>`)
      const previous = {
        document: globalThis.document,
        Node: globalThis.Node,
        NodeFilter: globalThis.NodeFilter,
      }
      const useDom = (dom: JSDOM) => {
        globalThis.document = dom.window.document
        globalThis.Node = dom.window.Node
        globalThis.NodeFilter = dom.window.NodeFilter
      }
      try {
        useDom(actualDom)
        const actualSig = signatureFromElement(
          actualDom.window.document.querySelector('.latex-content') as HTMLElement
        )
        useDom(refDom)
        const refSig = signatureFromElement(
          refDom.window.document.querySelector('.latex-content') as HTMLElement
        )
        const result = compareSignatures(refSig, actualSig)
        expect(result.diffs, JSON.stringify(result.diffs, null, 2)).toEqual([])
      } finally {
        globalThis.document = previous.document
        globalThis.Node = previous.Node
        globalThis.NodeFilter = previous.NodeFilter
      }
    }
  })
})
