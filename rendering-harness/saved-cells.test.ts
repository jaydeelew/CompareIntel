import { test, expect } from '@playwright/test'
import { loadUniqueSavedCells } from './saved-cells.js'

const RERUN_CELLS = [
  'openai/gpt-5-nano:01-math-basics',
  'openai/gpt-5-nano:02-markdown-formatting',
  'openai/gpt-5-nano:03-code-blocks',
  'openai/gpt-5-nano:04-mixed-markdown-latex',
  'openai/gpt-5-nano:05-complex-scenarios',
  'openai/gpt-5-nano:06-edge-cases-boundaries',
  'deepseek/deepseek-v4-flash:01-math-basics',
  'z-ai/glm-5.3-flash:04-mixed-markdown-latex',
  'z-ai/glm-5.3-flash:05-complex-scenarios',
  'tencent/hy4-preview:01-math-basics',
  'z-ai/glm-5.2:01-math-basics',
  'z-ai/glm-5.3:04-mixed-markdown-latex',
]

const RETIRED_IDS = ['deepseek/deepseek-v4.1-flash', 'tencent/hy4-preview']
const RENAMED_IDS = ['deepseek/deepseek-v4.1-flash-1017', 'tencent/hy4']

test('unique coverage uses the complete rerun, not the empty original', async () => {
  const cells = await loadUniqueSavedCells()
  // 538 saved text-model cells for current registry models (including 24 for
  // models removed on 2026-11-16), plus 12 pre-rename replies that #231 left in place.
  // runs/2026-11-18-pr274 re-collected the five #259 models on all eight prompts.
  // runs/2026-11-23-drift-w48-g0 adds W48 group-0 replies; runs/2026-11-23-pr320 adds PR 320 new-model cells (01-06).
  // runs/2026-11-27-pr365 adds xiaomi/mimo-v2.6-pro prompts 01-06.
  // runs/2026-12-05-pr413 adds stepfun/step-5 prompts 01-06 (preview-era replies remain archived).
  // runs/2026-12-05-drift-dec adds 11 net-new unique cells (partial drift batch).
  // runs/2026-12-07-pr429 adds PR 429 lineup cells (amazon/ergo-1.0, minimax/minimax-m4,
  // qwen/qwen4-35b-a3b, z-ai/glm-5.4, and fresh deepseek/deepseek-v4.1-flash attempts).
  // runs/2026-12-14-pr482 adds PR 482 cells for openai/gpt-6.3-astra, deepseek/deepseek-v4.1-flash-1214,
  // and meta/muse-ember-1.1:free (18 saved replies; Muse prompt 06 incomplete from a one-call re-run).
  // The :free id left the registry on 2026-12-18; those reply files stay archived and are not coverage
  // for the paid id meta/muse-ember-1.1.
  // runs/2026-12-18-pr515 adds the six PR 515 replies for meta/muse-ember-1.1.
  // runs/2026-12-21-pr525 adds the 24 PR 525 replies for the four new text models.
  // runs/2026-12-29-eight-models adds the 24 replies for the four Dec 29 text models.
  expect(cells).toHaveLength(713)
  // Two 2026-11-18 replies are reasoning-only (finish_reason=length, no visible text). A third
  // (hy4-flash 06) is empty too, but the complete 2026-11-17 reply for that cell stays in the unique set.
  expect(
    cells.filter(cell => cell.emptyVisible || cell.error).map(cell => `${cell.modelId}:${cell.promptName}`).sort()
  ).toEqual([
    'amazon/ergo-1.0:01-math-basics',
    'deepseek/deepseek-v4.1-flash-1214:05-complex-scenarios',
    'google/gemini-2.5-pro:08-casual-prose',
    'google/gemini-4-carbon:08-casual-prose',
    'meta/muse-ember-1.1:01-math-basics',
    'meta/muse-ember-1.1:03-code-blocks',
    'meta/muse-ember-1.1:05-complex-scenarios',
    'meta/muse-ember-1.1:06-edge-cases-boundaries',
    'meta/muse-ember-1.1:free:03-code-blocks',
    'mistralai/mistral-5-nano:05-complex-scenarios',
    'openai/gpt-5-nano:08-casual-prose',
    'stepfun/step-5:05-complex-scenarios',
    'tencent/hy4-flash:08-casual-prose',
    'z-ai/glm-5.4:06-edge-cases-boundaries',
  ])
  const retired = cells.filter(cell => RETIRED_IDS.includes(cell.modelId))
  expect(retired).toHaveLength(12)
  expect(retired.every(cell => cell.response.trim().length > 0)).toBe(true)
  for (const modelId of RENAMED_IDS) {
    const renamed = cells.filter(cell => cell.modelId === modelId)
    expect(renamed, modelId).toHaveLength(6)
    expect(renamed.every(cell => cell.response.trim().length > 0), modelId).toBe(true)
  }
  for (const spec of RERUN_CELLS) {
    const splitAt = spec.indexOf(':')
    const cell = cells.find(
      item => item.modelId === spec.slice(0, splitAt) && item.promptName === spec.slice(splitAt + 1)
    )
    expect(cell, spec).toBeTruthy()
    const fromCompleteRerun =
      cell?.filePath.includes('/reruns/') ||
      cell?.filePath.includes('/runs/2026-12-05-drift-dec/')
    expect(fromCompleteRerun, spec).toBe(true)
    expect(cell?.response.trim().length, spec).toBeGreaterThan(0)
    expect(cell?.truncated, spec).toBe(false)
  }
})
