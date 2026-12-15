/**
 * CI runs Vitest, not node:test. This executes the prerender no-backend checks
 * (immediate /api stub, DOM-ready predicate, no networkidle wait).
 */

import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const frontendRoot = join(dirname(fileURLToPath(import.meta.url)), '../..')

describe('prerender with no backend', () => {
  it('completes the stub and wait checks without a long backend timeout', () => {
    const result = spawnSync(
      'node',
      ['--test', '--test-reporter=tap', 'scripts/prerender-no-backend.test.mjs'],
      {
        cwd: frontendRoot,
        encoding: 'utf8',
        timeout: 20000,
      }
    )
    if (result.status !== 0) {
      throw new Error(
        `prerender no-backend checks failed\n${result.stdout ?? ''}\n${result.stderr ?? ''}`
      )
    }
    // TAP is pinned above. GitHub Actions otherwise uses the spec reporter,
    // which prints "ℹ pass 3" and does not include "# pass".
    expect(result.stdout).toContain('api stub answers immediately')
    expect(result.stdout).toContain('# pass 3')
    expect(result.stdout).toContain('# fail 0')
  })
})
