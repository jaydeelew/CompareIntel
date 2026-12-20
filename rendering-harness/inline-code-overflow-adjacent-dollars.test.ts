import { test, expect } from '@playwright/test'
import { chromium } from 'playwright'
import { EVIDENCE_VIEW, PHONE_VIEW, openThemedPage, renderOnPage } from './captures.js'
import { collectLayoutIssues } from './layout-checks.js'
import { launchVite } from './launch-vite.js'

const UNBROKEN = `UNBROKEN${'x'.repeat(180)}`

const INLINE_CODE_SECTION = `### Unbroken inline code

\`${UNBROKEN}\`

After.
`

const ADJACENT_SECTION = `### Adjacent expressions

$x$ $y$ $z$

$x$$y$$z$

\\(a\\)\\(b\\)\\(c\\)
`

const FENCE_AND_TABLE = `### Fence and table

\`\`\`python
${'F'.repeat(220)}
\`\`\`

| left | right |
| --- | --- |
| ${'T'.repeat(80)} | ${'U'.repeat(80)} |
`

test.describe('inline code wrap and adjacent dollars', () => {
  test('long inline code stays in the column at 960 and 390; fences and tables still scroll', async () => {
    const vite = await launchVite()
    const browser = await chromium.launch()
    try {
      for (const view of [EVIDENCE_VIEW, PHONE_VIEW]) {
        const page = await openThemedPage(browser, vite.port, 'light', view)
        await renderOnPage(page, 'openai/gpt-6.3-astra', INLINE_CODE_SECTION, `inline-${view.width}`)
        const issues = await page.evaluate(collectLayoutIssues, view.width === 390 ? 'phone' : 'wide')
        expect(issues, JSON.stringify(issues)).toEqual([])
        const code = await page.evaluate(() => {
          const el = document.querySelector('code.inline-code')
          if (!(el instanceof HTMLElement)) return null
          const style = getComputedStyle(el)
          const rect = el.getBoundingClientRect()
          return {
            text: el.textContent,
            overflowWrap: style.overflowWrap,
            whiteSpace: style.whiteSpace,
            right: rect.right,
            pageRight: document.documentElement.clientWidth,
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
            pageScroll: document.documentElement.scrollWidth,
            pageClient: document.documentElement.clientWidth,
          }
        })
        expect(code).not.toBeNull()
        expect(code?.text).toBe(UNBROKEN)
        expect(code?.overflowWrap).toBe('anywhere')
        expect(code?.whiteSpace).toContain('pre-wrap')
        expect(code!.right).toBeLessThanOrEqual(code!.pageRight + 1.5)
        expect(code!.scrollWidth).toBeLessThanOrEqual(code!.clientWidth + 2)
        expect(code!.pageScroll).toBeLessThanOrEqual(code!.pageClient + 1)

        await renderOnPage(page, 'openai/gpt-6.3-astra', FENCE_AND_TABLE, `fence-${view.width}`)
        const fenceIssues = await page.evaluate(collectLayoutIssues, 'fence')
        expect(fenceIssues, JSON.stringify(fenceIssues)).toEqual([])
        const preserved = await page.evaluate(() => {
          const pageRight = document.documentElement.clientWidth
          const fence = document.querySelector('.code-block, .code-block-direct')
          const fenceCode = fence?.querySelector('code')
          const table = document.querySelector('.markdown-table-scroll')
          if (!(fence instanceof HTMLElement) || !(fenceCode instanceof HTMLElement)) return null
          if (!(table instanceof HTMLElement)) return null
          const fenceStyle = getComputedStyle(fence)
          const codeStyle = getComputedStyle(fenceCode)
          const tableStyle = getComputedStyle(table)
          const fenceRect = fence.getBoundingClientRect()
          const tableRect = table.getBoundingClientRect()
          return {
            fenceWhiteSpace: codeStyle.whiteSpace,
            fenceOverflowWrap: codeStyle.overflowWrap,
            fenceOverflow: fenceStyle.overflowX,
            fenceScrolls: fence.scrollWidth > fence.clientWidth + 4,
            fenceRight: fenceRect.right,
            tableOverflow: tableStyle.overflowX,
            tableRight: tableRect.right,
            pageRight,
          }
        })
        expect(preserved).not.toBeNull()
        expect(preserved?.fenceWhiteSpace).toBe('pre')
        expect(preserved?.fenceOverflowWrap).toBe('normal')
        expect(['auto', 'scroll']).toContain(preserved?.fenceOverflow)
        expect(preserved!.fenceRight).toBeLessThanOrEqual(preserved!.pageRight + 1.5)
        if (view.width <= 900) expect(preserved?.fenceScrolls).toBe(true)
        expect(['auto', 'scroll']).toContain(preserved?.tableOverflow)
        expect(preserved!.tableRight).toBeLessThanOrEqual(preserved!.pageRight + 1.5)
      }
    } finally {
      await browser.close()
      vite.stop()
    }
  })

  test('adjacent dollars render as reference tex, with no invented characters', async () => {
    const vite = await launchVite()
    const browser = await chromium.launch()
    try {
      const page = await openThemedPage(browser, vite.port, 'light', EVIDENCE_VIEW)
      await renderOnPage(page, 'openai/gpt-6.3-astra', ADJACENT_SECTION, 'adjacent-960')
      const ready = await page.evaluate(() => {
        const container = document.querySelector('[data-render-container]')
        return {
          complete: container?.getAttribute('data-render-complete'),
          generation: container?.getAttribute('data-render-generation'),
          tex: Array.from(document.querySelectorAll('annotation[encoding="application/x-tex"]')).map(
            node => (node.textContent || '').replace(/\s+/g, ' ').trim()
          ),
          text: (container?.textContent || '').replace(/\s+/g, ' ').trim(),
          errors: document.querySelectorAll('.katex-error').length,
        }
      })
      expect(ready.complete).toBe('true')
      expect(ready.generation).toBe('adjacent-960')
      expect(ready.tex).toEqual(['x', 'y', 'z', 'z', 'a', 'b', 'c'])
      expect(ready.text).not.toContain('xyyyz')
      expect(ready.text).toContain('x$y$z')
      expect(ready.errors).toBe(0)
    } finally {
      await browser.close()
      vite.stop()
    }
  })
})
