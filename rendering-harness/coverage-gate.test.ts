import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import { expect, test } from '@playwright/test'
import {
  buildCoverage,
  buildCoverageFrom,
  COLLECTION_OPTIONAL_PROMPTS,
  PROMPTS,
  collectCommand,
  evaluateCoverage,
  formatGateFailure,
  stableManifest,
  type CoverageManifest,
  type Registry,
} from './coverage-lib.js'
import { hashPromptText, loadPromptCatalog } from './prompt-catalog.js'
import { contentExpectsKatex } from './render-ready.js'

const harnessRoot = path.dirname(fileURLToPath(import.meta.url))

function writeReply(dir: string, modelId: string, promptName: string): string {
  const fileName = `${modelId.replace(/\//g, '_')}_${promptName}.json`
  const replyPath = path.posix.join('runs', 'fixture', fileName)
  fs.mkdirSync(path.join(dir, 'runs', 'fixture'), { recursive: true })
  fs.writeFileSync(
    path.join(dir, replyPath),
    JSON.stringify({
      modelId,
      promptName,
      response: `Saved reply for ${promptName}`,
      finishReason: 'stop',
      truncated: false,
    })
  )
  return replyPath
}

test('lineup authority ignores retired same-id captures when a PR batch re-collected', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'coverage-lineup-'))
  const modelId = 'deepseek/deepseek-v4.1-flash'
  const promptName = '01-math-basics'
  fs.cpSync(path.join(harnessRoot, 'prompts'), path.join(root, 'prompts'), { recursive: true })
  fs.writeFileSync(
    path.join(root, 'coverage-allowlist.json'),
    JSON.stringify({
      entries: [
        {
          modelId,
          reason:
            'Older files already labeled deepseek/deepseek-v4.1-flash are the retired pre-1017 captures, not replies for the 20260910 model, so they are not treated as coverage for this id.',
        },
      ],
    })
  )
  const catalog = loadPromptCatalog(root)
  const currentText = catalog.get(promptName)!.text
  const registry: Registry = {
    models_by_provider: { Test: [{ id: modelId, category: 'Language' }] },
  }
  const fileName = `${modelId.replace(/\//g, '_')}_${promptName}.json`
  const retiredBatch = '2026-11-08-06'
  const freshBatch = '2026-12-07-pr429'
  fs.mkdirSync(path.join(root, 'runs', retiredBatch), { recursive: true })
  fs.mkdirSync(path.join(root, 'runs', freshBatch), { recursive: true })
  fs.writeFileSync(
    path.join(root, 'runs', retiredBatch, fileName),
    JSON.stringify({
      modelId,
      promptName,
      promptText: currentText,
      response: 'Retired registry-id capture',
      finishReason: 'stop',
      truncated: false,
    })
  )
  fs.writeFileSync(
    path.join(root, 'runs', freshBatch, fileName),
    JSON.stringify({
      modelId,
      promptName,
      promptText: currentText,
      promptHash: catalog.get(promptName)!.hash,
      response: '',
      finishReason: 'length',
      truncated: true,
      emptyVisible: true,
    })
  )
  fs.writeFileSync(
    path.join(root, 'runs', retiredBatch, 'unique-partial-fixture.json'),
    JSON.stringify({
      cells: [
        {
          batch: retiredBatch,
          modelId,
          promptName,
          validationStatus: 'pass',
          sourceFile: fileName,
        },
      ],
    })
  )
  fs.writeFileSync(
    path.join(root, 'runs', freshBatch, 'results.json'),
    JSON.stringify({ config: { modelIds: [modelId] }, results: [] })
  )
  const manifest = buildCoverageFrom(root, registry)
  const cell = manifest.models[modelId][promptName]
  expect(cell.replyPath).toBe(path.posix.join('runs', freshBatch, fileName))
  expect(cell.status).toBe('incomplete')
})

test('coverage ranking prefers current-hash complete reply over stale rollup', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'coverage-rank-'))
  const modelId = 'test/rank-model'
  const promptName = '01-math-basics'
  fs.cpSync(path.join(harnessRoot, 'prompts'), path.join(root, 'prompts'), { recursive: true })
  fs.writeFileSync(path.join(root, 'coverage-allowlist.json'), JSON.stringify({ entries: [] }))
  const catalog = loadPromptCatalog(root)
  const currentText = catalog.get(promptName)!.text
  const staleText = `${currentText}\n<!-- stale revision -->`
  const registry: Registry = {
    models_by_provider: { Test: [{ id: modelId, category: 'Language' }] },
  }
  const fileName = `${modelId.replace(/\//g, '_')}_${promptName}.json`
  const staleBatch = '2026-11-08-rollup-win'
  const freshBatch = '2026-11-23-fresh'
  fs.mkdirSync(path.join(root, 'runs', staleBatch), { recursive: true })
  fs.mkdirSync(path.join(root, 'runs', freshBatch), { recursive: true })
  fs.writeFileSync(
    path.join(root, 'runs', staleBatch, fileName),
    JSON.stringify({
      modelId,
      promptName,
      promptText: staleText,
      promptHash: hashPromptText(staleText),
      response: 'Stale rollup-complete reply',
      finishReason: 'stop',
      truncated: false,
    })
  )
  fs.writeFileSync(
    path.join(root, 'runs', freshBatch, fileName),
    JSON.stringify({
      modelId,
      promptName,
      promptText: currentText,
      promptHash: catalog.get(promptName)!.hash,
      response: 'Fresh current-prompt reply',
      finishReason: 'stop',
      truncated: false,
    })
  )
  fs.writeFileSync(
    path.join(root, 'runs', staleBatch, 'unique-partial-fixture.json'),
    JSON.stringify({
      cells: [
        {
          batch: staleBatch,
          modelId,
          promptName,
          validationStatus: 'pass',
          sourceFile: fileName,
        },
      ],
    })
  )
  const manifest = buildCoverageFrom(root, registry)
  expect(manifest.models[modelId][promptName].replyPath).toBe(
    path.posix.join('runs', freshBatch, fileName)
  )
})

test('fake registry model with no fixtures fails and names the collect command', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'coverage-missing-'))
  fs.mkdirSync(path.join(root, 'runs'))
  fs.writeFileSync(path.join(root, 'coverage-allowlist.json'), JSON.stringify({ entries: [] }))
  const registry: Registry = {
    models_by_provider: {
      Test: [
        { id: 'test/no-fixtures', category: 'Language' },
        { id: 'test/painter', category: 'Image', supports_image_generation: true },
      ],
    },
  }
  const manifest = {
    version: 1 as const,
    imageOnlyRule: 'test',
    prompts: [],
    promptHashes: {},
    excludedImageModels: ['test/painter'],
    allowlist: [],
    models: {},
    totals: {
      registryModels: 2,
      textModels: 1,
      imageModels: 1,
      allowlisted: 0,
      cells: 0,
      pass: 0,
      notCovered: 0,
      fail: 0,
      incomplete: 0,
      sourceIssue: 0,
      missing: 0,
    },
  }
  const result = evaluateCoverage({ registry, manifest, harnessRoot: root })
  expect(result.ok).toBe(false)
  const text = formatGateFailure(result)
  expect(text).toContain('test/no-fixtures')
  expect(text).not.toContain('test/painter')
  expect(text).toContain(collectCommand(['test/no-fixtures']))
  expect(text).toContain('npm run harness -- --models=test/no-fixtures --max-usd=2')
})

test('a fail cell fails the gate', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'coverage-fail-'))
  const registry: Registry = {
    models_by_provider: {
      Test: [{ id: 'test/bad-render', category: 'Language' }],
    },
  }
  const prompts = [
    '01-math-basics',
    '02-markdown-formatting',
    '03-code-blocks',
    '04-mixed-markdown-latex',
    '05-complex-scenarios',
    '06-edge-cases-boundaries',
    '07-rare-formats',
    '08-casual-prose',
  ]
  const row: CoverageManifest['models'][string] = {}
  for (const promptName of prompts) {
    row[promptName] = {
      status: promptName === '01-math-basics' ? 'fail' : 'pass',
      replyPath: writeReply(root, 'test/bad-render', promptName),
    }
  }
  const manifest = {
    version: 1 as const,
    imageOnlyRule: 'test',
    prompts,
    promptHashes: {},
    excludedImageModels: [],
    allowlist: [],
    models: { 'test/bad-render': row },
    totals: {
      registryModels: 1,
      textModels: 1,
      imageModels: 0,
      allowlisted: 0,
      cells: 8,
      pass: 5,
      notCovered: 0,
      fail: 1,
      incomplete: 0,
      sourceIssue: 0,
      missing: 0,
    },
  }
  const result = evaluateCoverage({ registry, manifest, harnessRoot: root })
  expect(result.ok).toBe(false)
  expect(result.badCells.map(cell => `${cell.modelId} ${cell.promptName} ${cell.status}`)).toEqual([
    'test/bad-render 01-math-basics fail',
  ])
  expect(formatGateFailure(result)).toContain('npm run harness -- --models=test/bad-render --max-usd=2')
})

test('the current repo coverage gate passes', () => {
  const manifest = buildCoverage(harnessRoot)
  const onDisk = fs.readFileSync(path.join(harnessRoot, 'coverage.json'), 'utf8')
  expect(onDisk).toBe(stableManifest(manifest))
  expect(manifest.allowlist.map(entry => entry.modelId)).toEqual([
    'amazon/ergo-1.0',
    'anthropic/claude-fable-5.2',
    'anthropic/claude-haiku-4.5',
    'deepseek/deepseek-v4.1-flash',
    'deepseek/deepseek-v4.1-flash-1214',
    'google/gemini-3-flash-preview',
    'google/gemini-3.1-flash-lite-preview',
    'google/gemini-4-carbon',
    'google/gemini-4-hydrogen',
    'google/gemini-4-neon',
    'google/gemini-helium',
    'google/gemma-4-31b-it',
    'meta-llama/llama-4-scout',
    'meta/muse-ember-1.1',
    'mistralai/mistral-5-flash',
    'mistralai/mistral-5-nano',
    'mistralai/mistral-large-4-0',
    'nvidia/nemotron-3.5-super-vl',
    'openai/gpt-5-nano',
    'openai/gpt-6.3-astra',
    'openai/gpt-oss-120b',
    'qwen/qwen4-35b-a3b',
    'qwen/qwen4-max',
    'stepfun/step-5',
    'tencent/hy4-flash',
    'z-ai/glm-5.4',
  ])
  expect(manifest.allowlist.every(entry => entry.reason.trim().length > 0)).toBe(true)
  expect(manifest.promptHashes['08-casual-prose']).toBeTruthy()
  expect(manifest.excludedImageModels.length).toBeGreaterThan(0)
  expect(manifest.excludedImageModels.every(id => !manifest.models[id])).toBe(true)
  const registry = JSON.parse(
    fs.readFileSync(path.join(harnessRoot, '../backend/data/models_registry.json'), 'utf8')
  ) as Registry
  const result = evaluateCoverage({
    registry,
    manifest,
    harnessRoot,
    allowlist: manifest.allowlist,
  })
  expect(result.missingModels).toEqual([])
  expect(result.badCells).toEqual([])
  expect(result.ok).toBe(true)
  // 19 renderer-fail cells remain on allowlisted models. The PR320 prompt-06
  // mermaid/RTL fails, and the sol/sol-pro cells that never got a DOM result,
  // are pass after the render-only remeasure. The PR365 mimo-v2.6-pro
  // 04-mixed-markdown-latex cell was a reference-checker table-pipe false
  // positive; that cell is pass, so the model is no longer allowlisted.
  // Gemini 2.5 Pro's prompt-06 fail left with the model on 2026-12-01.
  // google/gemini-helium 05-complex-scenarios (PR 525) adds one renderer-fail cell.
  expect(manifest.totals.fail).toBe(21)
  const allow = new Set(manifest.allowlist.map(entry => entry.modelId))
  for (const [modelId, row] of Object.entries(manifest.models)) {
    if (allow.has(modelId)) continue
    for (const [promptName, cell] of Object.entries(row)) {
      expect(['pass', 'not-covered', 'source-issue', 'incomplete'], modelId).toContain(cell.status)
      if (COLLECTION_OPTIONAL_PROMPTS.has(promptName as (typeof PROMPTS)[number])) continue
      if (cell.status === 'not-covered' && cell.replyPath) continue
      expect(cell.replyPath, `${modelId} ${promptName}`).toBeTruthy()
    }
  }
  expect(manifest.totals.textModels).toBe(Object.keys(manifest.models).length)
})

test('katex readiness ignores currency, fences, and delimiter mentions', () => {
  expect(contentExpectsKatex('$$x^2 + y^2 = 1$$')).toBe(true)
  expect(contentExpectsKatex('The formula $x = 5$ is inline')).toBe(true)
  expect(contentExpectsKatex('Price is $5 today')).toBe(false)
  expect(contentExpectsKatex('```python\nprice = $50\n```')).toBe(false)
  expect(
    contentExpectsKatex(
      'Display math looks like ($$...$$ or \\[...\\]) and inline looks like ($...$).'
    )
  ).toBe(false)
})
