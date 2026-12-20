#!/usr/bin/env node
/**
 * Offline phone-width and dark-mode audit of the saved harness cells.
 * Does not call OpenRouter. Writes a report and, for failures, 960 CSS px
 * DPR 2 stacked evidence images. Those images are artifacts, not source.
 *
 *   npm run layout-audit
 *   npm run layout-audit -- --limit=8
 */

import fs from 'fs'
import fsPromises from 'fs/promises'
import path from 'path'
import { fileURLToPath } from 'url'
import { chromium, type Page, type Route } from 'playwright'
import {
  DARK_VIEW,
  EVIDENCE_VIEW,
  PHONE_VIEW,
  openThemedPage,
  renderOnPage,
  shootContainer,
} from './captures.js'
import { collectLayoutIssues, type LayoutIssue } from './layout-checks.js'
import { launchVite } from './launch-vite.js'
import { loadUniqueSavedCells, type SavedCell } from './saved-cells.js'
import { sectionByHeading } from './section-slice.js'
import { stackBeforeAfter } from './stack-shot.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUT_DIR = path.join(__dirname, 'layout-audit')

interface LayoutAuditAllowEntry {
  modelId: string
  promptName: string
  mode: 'phone' | 'dark'
  issueKind: LayoutIssue['kind']
  reason: string
}

function loadLayoutAuditAllowlist(): LayoutAuditAllowEntry[] {
  const allowPath = path.join(__dirname, 'layout-audit-allowlist.json')
  if (!fs.existsSync(allowPath)) return []
  const parsed = JSON.parse(fs.readFileSync(allowPath, 'utf8')) as {
    entries?: LayoutAuditAllowEntry[]
  }
  const entries = parsed.entries ?? []
  for (const entry of entries) {
    if (!entry.modelId || !entry.promptName || !entry.mode || !entry.issueKind) {
      throw new Error('layout-audit-allowlist.json entry needs modelId, promptName, mode, issueKind')
    }
    if (!entry.reason?.trim()) {
      throw new Error(`layout-audit-allowlist.json entry for ${entry.modelId} needs a reason`)
    }
  }
  return entries
}

function filterAllowedLayoutIssues(
  cell: SavedCell,
  mode: 'phone' | 'dark',
  issues: LayoutIssue[],
  allowlist: LayoutAuditAllowEntry[]
): LayoutIssue[] {
  return issues.filter(issue => {
    const allowed = allowlist.some(
      entry =>
        entry.modelId === cell.modelId &&
        entry.promptName === cell.promptName &&
        entry.mode === mode &&
        entry.issueKind === issue.kind
    )
    return !allowed
  })
}

interface CellFailure {
  modelId: string
  promptName: string
  filePath: string
  issues: LayoutIssue[]
  evidence?: string
}

function argValue(name: string): string | undefined {
  const hit = process.argv.find(arg => arg.startsWith(`--${name}=`))
  return hit ? hit.split('=').slice(1).join('=') : undefined
}

function safeName(cell: SavedCell, kind: string): string {
  return `${kind}__${cell.modelId.replace(/[^a-z0-9.-]+/gi, '_')}__${cell.promptName}.png`
}

/** 02 replies may include https://example.com/... images that never settle in CI. */
async function stubExampleImages(page: Page): Promise<void> {
  await page.route(
    url => url.hostname === 'example.com' && url.pathname.endsWith('.png'),
    (route: Route) => route.abort('connectionrefused')
  )
}

async function evidenceFor(
  cell: SavedCell,
  issues: LayoutIssue[],
  kind: 'phone' | 'dark',
  pages: { wide: Page; phone: Page; dark: Page; stack: Page }
): Promise<string> {
  const heading = issues.find(issue => issue.heading)?.heading || ''
  const section = sectionByHeading(cell.response, heading)
  const generation = `evidence-${kind}-${Date.now()}`
  const beforePath = path.join(OUT_DIR, 'tmp', `${safeName(cell, kind)}.before.png`)
  const afterPath = path.join(OUT_DIR, 'tmp', `${safeName(cell, kind)}.after.png`)
  const outputPath = path.join(OUT_DIR, 'evidence', safeName(cell, kind))
  await renderOnPage(pages.wide, cell.modelId, section, `${generation}:wide`)
  await shootContainer(pages.wide, beforePath)
  const afterPage = kind === 'phone' ? pages.phone : pages.dark
  await renderOnPage(afterPage, cell.modelId, section, `${generation}:after`)
  await shootContainer(afterPage, afterPath)
  await stackBeforeAfter(pages.stack, {
    beforePng: beforePath,
    afterPng: afterPath,
    beforeLabel: 'Before · 960 CSS px',
    afterLabel: kind === 'phone' ? 'After · 390 CSS px phone' : 'After · dark theme',
    outputPath,
  })
  return path.relative(__dirname, outputPath)
}

async function main() {
  const limitArg = argValue('limit')
  const limit = limitArg ? Number(limitArg) : Infinity
  const layoutAllowlist = loadLayoutAuditAllowlist()
  const cells = await loadUniqueSavedCells()
  const selected = cells.slice(0, Number.isFinite(limit) ? limit : cells.length)
  console.log(`Unique saved cells: ${cells.length}. Auditing ${selected.length}.`)

  await fsPromises.rm(OUT_DIR, { recursive: true, force: true })
  await fsPromises.mkdir(path.join(OUT_DIR, 'evidence'), { recursive: true })

  const vite = await launchVite()
  const browser = await chromium.launch()
  const phoneFailures: CellFailure[] = []
  const darkFailures: CellFailure[] = []
  const errors: Array<{ modelId: string; promptName: string; error: string }> = []
  let rendered = 0
  let skipped = 0

  try {
    let phonePage = await openThemedPage(browser, vite.port, 'light', PHONE_VIEW)
    await stubExampleImages(phonePage)
    let darkPage = await openThemedPage(browser, vite.port, 'dark', DARK_VIEW)
    await stubExampleImages(darkPage)
    const wide = await openThemedPage(browser, vite.port, 'light', EVIDENCE_VIEW)
    await stubExampleImages(wide)
    const stackContext = await browser.newContext({
      viewport: { width: EVIDENCE_VIEW.width, height: EVIDENCE_VIEW.height },
      deviceScaleFactor: EVIDENCE_VIEW.deviceScaleFactor,
    })
    const stack = await stackContext.newPage()
    let pages = { wide, phone: phonePage, dark: darkPage, stack }

    for (const cell of selected) {
      if (cell.emptyVisible || cell.error) {
        skipped += 1
        continue
      }
      try {
        // 02-markdown cells miss pageStateReady on a warm page after hundreds of renders; cold context.
        if (cell.promptName === '02-markdown-formatting') {
          await phonePage.context().close()
          await darkPage.context().close()
          phonePage = await openThemedPage(browser, vite.port, 'light', PHONE_VIEW)
          await stubExampleImages(phonePage)
          darkPage = await openThemedPage(browser, vite.port, 'dark', DARK_VIEW)
          await stubExampleImages(darkPage)
          pages = { wide, phone: phonePage, dark: darkPage, stack }
        }
        const generation = `${cell.modelId}:${cell.promptName}:${rendered}`
        const readyTimeoutMs = cell.promptName === '02-markdown-formatting' ? 120_000 : 30_000
        await renderOnPage(phonePage, cell.modelId, cell.response, `${generation}:phone`, readyTimeoutMs)
        const phoneRaw = await phonePage.evaluate(collectLayoutIssues, 'phone' as const)
        const phoneFound = filterAllowedLayoutIssues(cell, 'phone', phoneRaw, layoutAllowlist)
        await renderOnPage(darkPage, cell.modelId, cell.response, `${generation}:dark`, readyTimeoutMs)
        const darkRaw = await darkPage.evaluate(collectLayoutIssues, 'dark' as const)
        const darkFound = filterAllowedLayoutIssues(cell, 'dark', darkRaw, layoutAllowlist)
        rendered += 1
        if (phoneFound.length > 0) {
          const evidence = await evidenceFor(cell, phoneFound, 'phone', pages)
          phoneFailures.push({
            modelId: cell.modelId,
            promptName: cell.promptName,
            filePath: cell.filePath,
            issues: phoneFound,
            evidence,
          })
        }
        if (darkFound.length > 0) {
          const evidence = await evidenceFor(cell, darkFound, 'dark', pages)
          darkFailures.push({
            modelId: cell.modelId,
            promptName: cell.promptName,
            filePath: cell.filePath,
            issues: darkFound,
            evidence,
          })
        }
        if (rendered % 25 === 0) {
          console.log(
            `  ${rendered} rendered, phone failures ${phoneFailures.length}, dark failures ${darkFailures.length}`
          )
        }
      } catch (error) {
        errors.push({ modelId: cell.modelId, promptName: cell.promptName, error: String(error) })
        console.error(`  error ${cell.modelId} ${cell.promptName}: ${error}`)
      }
    }
  } finally {
    await browser.close()
    vite.stop()
  }

  const report = {
    uniqueCells: cells.length,
    audited: selected.length,
    rendered,
    skipped,
    phoneFailureCount: phoneFailures.length,
    darkFailureCount: darkFailures.length,
    errorCount: errors.length,
    phoneFailures,
    darkFailures,
    errors,
  }
  await fsPromises.writeFile(path.join(OUT_DIR, 'report.json'), JSON.stringify(report, null, 2))
  console.log(
    JSON.stringify(
      {
        uniqueCells: report.uniqueCells,
        audited: report.audited,
        rendered,
        skipped,
        phoneFailureCount: phoneFailures.length,
        darkFailureCount: darkFailures.length,
        errorCount: errors.length,
      },
      null,
      2
    )
  )
  if (phoneFailures.length > 0 || darkFailures.length > 0 || errors.length > 0) {
    if (phoneFailures.length > 0) {
      console.error('Phone failures (first 12):')
      for (const row of phoneFailures.slice(0, 12)) {
        for (const issue of row.issues) {
          console.error(`  ${row.modelId} ${row.promptName} [${issue.kind}] ${issue.detail}`)
        }
      }
    }
    if (darkFailures.length > 0) {
      console.error('Dark failures (first 12):')
      for (const row of darkFailures.slice(0, 12)) {
        for (const issue of row.issues) {
          console.error(`  ${row.modelId} ${row.promptName} [${issue.kind}] ${issue.detail}`)
        }
      }
    }
    process.exit(1)
  }
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
