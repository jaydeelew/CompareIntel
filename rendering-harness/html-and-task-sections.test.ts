/**
 * Visual check of the two stepfun/step-5 sections. Waits on rendered page
 * state only (fonts, KaTeX visibility, data-render-complete). No sleep and
 * no networkidle.
 */
import { expect, test } from '@playwright/test'
import { waitForHarnessRender } from './test-helpers'
import { BUG_CASES } from '../frontend/src/utils/__tests__/renderingAudit/catalog'
import { loadBugSection } from '../frontend/src/utils/__tests__/renderingAudit/section'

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

test.describe('stepfun/step-5 full sections', () => {
  test('section 8 nested task list and section 12 HTML tag', async ({ page }) => {
    const task = BUG_CASES.find(entry => entry.id === '34-nested-task-list')
    const html = BUG_CASES.find(entry => entry.id === '35-html-tag-not-math')
    expect(task).toBeTruthy()
    expect(html).toBeTruthy()

    for (const bug of [task!, html!]) {
      const { section } = loadBugSection(bug)
      for (const width of [960, 390]) {
        await page.setViewportSize({ width, height: 1200 })
        await renderSection(page, bug.modelId, section)

        const audit = await page.evaluate(() => {
          const root = document.querySelector('.latex-content') as HTMLElement | null
          const text = root?.textContent || ''
          const checks = Array.from(root?.querySelectorAll('input[type="checkbox"]') || [])
          const nested = root?.querySelector('li ul input[type="checkbox"]')
          const div = root?.querySelector('div[align="center"]')
          return {
            katexErrors: root?.querySelectorAll('.katex-error').length ?? -1,
            placeholders: text.includes('__DISPLAY_MATH__') || text.includes('__INLINE_MATH__'),
            overflow: (() => {
              if (!root) return 'missing root'
              const box = root.getBoundingClientRect()
              const hits: string[] = []
              for (const el of Array.from(root.querySelectorAll('*'))) {
                if (el.closest('.katex-mathml')) continue
                const rect = el.getBoundingClientRect()
                if (rect.width < 1 || rect.height < 1) continue
                const right = rect.right - box.right
                const left = box.left - rect.left
                if (right > 1.5 || left > 1.5) {
                  const cls = (el as HTMLElement).className
                  hits.push(
                    `${el.tagName}.${typeof cls === 'string' ? cls : ''} right+${right.toFixed(1)} left+${left.toFixed(1)}`
                  )
                }
              }
              return hits.slice(0, 8).join(' | ')
            })(),
            checkCount: checks.length,
            nestedChecked: Boolean(nested && (nested as HTMLInputElement).hasAttribute('checked')),
            literalTask: /- \[x\]/.test(text),
            hasCenterDiv: Boolean(div),
            divisionInTag: text.includes('÷'),
            literalTags:
              text.includes('<b>') ||
              text.includes('</b>') ||
              text.includes('<div') ||
              text.includes('</div>'),
            boldText: root?.querySelector('b')?.textContent || '',
            display: Boolean(root?.querySelector('.katex-display')),
          }
        })

        expect(audit.katexErrors, `${bug.id} @ ${width}`).toBe(0)
        expect(audit.placeholders, `${bug.id} @ ${width}`).toBe(false)
        expect(audit.overflow, `${bug.id} @ ${width}`).toBe('')
        if (bug.id === '34-nested-task-list') {
          expect(audit.checkCount).toBe(4)
          expect(audit.nestedChecked).toBe(true)
          expect(audit.literalTask).toBe(false)
        } else {
          expect(audit.hasCenterDiv).toBe(true)
          expect(audit.divisionInTag).toBe(false)
          expect(audit.literalTags).toBe(false)
          expect(audit.boldText).toContain('Bold text')
          expect(audit.display).toBe(true)
        }
      }
    }
  })
})
