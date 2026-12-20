/**
 * Before/after evidence for the nested task list and the HTML-tag math bug.
 * Full section, Before above After, with the raw source excerpt.
 * 960 CSS px at DPR 2 and 390 CSS px at DPR 3.
 */
import { execFileSync } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import { chromium } from 'playwright'
import {
  EVIDENCE_VIEW,
  PHONE_VIEW,
  openThemedPage,
  renderOnPage,
  shootContainer,
} from '../captures.js'
import { launchVite, type ViteProcess } from '../launch-vite.js'
import { BUG_CASES } from '../../frontend/src/utils/__tests__/renderingAudit/catalog'
import { loadBugSection } from '../../frontend/src/utils/__tests__/renderingAudit/section'
import { stackPhoneBeforeAfter } from '../phone-stack-shot.js'
import { stackBeforeAfter } from '../stack-shot.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO = path.resolve(__dirname, '../..')

const SECTIONS = [
  {
    id: '34-nested-task-list',
    slug: 'section8-nested-task',
    excerpt: [
      '## 8. Task Lists with Mathematical Content',
      '',
      '- [x] Prove $e^{i\\pi} + 1 = 0$',
      '- [ ] Compute $\\nabla^2 \\phi = \\frac{\\partial^2 \\phi}{\\partial x^2} + \\frac{\\partial^2 \\phi}{\\partial y^2}$',
      '- [x] Verify matrix identity $\\mathbf{I}\\mathbf{A} = \\mathbf{A}\\mathbf{I} = \\mathbf{A}$',
      '  - [x] Test with $\\mathbf{A} = \\begin{pmatrix} 1 & 0 \\\\ 0 & 1 \\end{pmatrix}$',
    ].join('\n'),
  },
  {
    id: '35-html-tag-not-math',
    slug: 'section12-html-tag',
    excerpt: [
      '## 12. HTML and Math Mix',
      '',
      '<div align="center">',
      '',
      '$$ \\text{Centered Math: } \\oint_C \\mathbf{F} \\cdot d\\mathbf{r} = 0 $$',
      '',
      '</div>',
      '',
      'Inline HTML: <b>Bold text</b> with math $y = mx + b$ and currency $100.',
    ].join('\n'),
  },
] as const

function argValue(name: string): string | undefined {
  const hit = process.argv.find(arg => arg.startsWith(`--${name}=`))
  return hit ? hit.split('=').slice(1).join('=') : undefined
}

function git(args: string[]) {
  return execFileSync('git', args, { cwd: REPO, encoding: 'utf-8' }).trim()
}

function materialize(ref: string) {
  const sha = git(['rev-parse', '--verify', ref])
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'html-task-ref-'))
  git(['worktree', 'add', '--detach', dir, sha])
  const nodeModules = path.join(REPO, 'node_modules')
  if (!fs.existsSync(path.join(dir, 'node_modules'))) {
    fs.symlinkSync(nodeModules, path.join(dir, 'node_modules'))
  }
  const frontendModules = path.join(dir, 'frontend', 'node_modules')
  if (!fs.existsSync(frontendModules)) {
    fs.symlinkSync(nodeModules, frontendModules)
  }
  return { dir, sha, frontendSrc: path.join(dir, 'frontend', 'src') }
}

function cleanup(dir: string) {
  try {
    git(['worktree', 'remove', '--force', dir])
  } catch {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

async function shoot(
  vite: ViteProcess,
  view: typeof PHONE_VIEW,
  outputPath: string,
  modelId: string,
  markdown: string
) {
  const browser = await chromium.launch()
  try {
    const page = await openThemedPage(browser, vite.port, 'light', view)
    await renderOnPage(page, modelId, markdown, 'html-task')
    await shootContainer(page, outputPath)
  } finally {
    await browser.close()
  }
}

async function main() {
  const baseRef = argValue('base') ?? 'master'
  const outDir = argValue('out') ?? '/opt/cursor/artifacts'
  fs.mkdirSync(outDir, { recursive: true })
  const base = materialize(baseRef)
  const headSha = git(['rev-parse', 'HEAD'])
  let port = 5190
  try {
    for (const spec of SECTIONS) {
      const bug = BUG_CASES.find(entry => entry.id === spec.id)
      if (!bug) throw new Error(`missing catalog entry ${spec.id}`)
      const { section } = loadBugSection(bug)
      const work = fs.mkdtempSync(path.join(os.tmpdir(), `html-task-${spec.slug}-`))
      const baseVite = await launchVite({ port, frontendSrc: base.frontendSrc })
      try {
        await shoot(baseVite, PHONE_VIEW, path.join(work, 'before-phone.png'), bug.modelId, section)
        await shoot(baseVite, EVIDENCE_VIEW, path.join(work, 'before-960.png'), bug.modelId, section)
      } finally {
        baseVite.stop()
      }
      const headVite = await launchVite({
        port: port + 1,
        frontendSrc: path.join(REPO, 'frontend', 'src'),
      })
      try {
        await shoot(headVite, PHONE_VIEW, path.join(work, 'after-phone.png'), bug.modelId, section)
        await shoot(headVite, EVIDENCE_VIEW, path.join(work, 'after-960.png'), bug.modelId, section)
      } finally {
        headVite.stop()
      }
      port += 2
      const browser = await chromium.launch()
      try {
        const phoneContext = await browser.newContext({
          viewport: { width: PHONE_VIEW.width, height: PHONE_VIEW.height },
          deviceScaleFactor: PHONE_VIEW.deviceScaleFactor,
        })
        const phoneOut = path.join(outDir, `${spec.slug}-390-dpr3-before-after.png`)
        await stackPhoneBeforeAfter(await phoneContext.newPage(), {
          beforePng: path.join(work, 'before-phone.png'),
          afterPng: path.join(work, 'after-phone.png'),
          beforeLabel: `Before ${base.sha.slice(0, 7)} · full section`,
          afterLabel: `After ${headSha.slice(0, 7)} · full section`,
          sourceExcerpt: spec.excerpt,
          outputPath: phoneOut,
        })
        const wideContext = await browser.newContext({
          viewport: { width: EVIDENCE_VIEW.width, height: EVIDENCE_VIEW.height },
          deviceScaleFactor: EVIDENCE_VIEW.deviceScaleFactor,
        })
        const wideOut = path.join(outDir, `${spec.slug}-960-dpr2-before-after.png`)
        await stackBeforeAfter(await wideContext.newPage(), {
          beforePng: path.join(work, 'before-960.png'),
          afterPng: path.join(work, 'after-960.png'),
          beforeLabel: `Before ${base.sha.slice(0, 7)} · full section · 960 CSS px · DPR 2`,
          afterLabel: `After ${headSha.slice(0, 7)} · full section · 960 CSS px · DPR 2`,
          sourceExcerpt: spec.excerpt,
          outputPath: wideOut,
        })
        console.log(wideOut)
        console.log(phoneOut)
      } finally {
        await browser.close()
      }
      fs.rmSync(work, { recursive: true, force: true })
    }
  } finally {
    cleanup(base.dir)
  }
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
