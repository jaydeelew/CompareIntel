# Visual regression baselines

`visual-regression.spec.ts` screenshots a few screens with `expect(page).toHaveScreenshot` so a Safari paint bug can fail CI. Geometry checks in the other specs do not look at pixels.

## What runs

Projects, inside the existing cross-browser job (other projects skip these tests):

- `webkit` (desktop Safari)
- `Mobile Safari - iPhone 12`
- `Mobile Chrome - Pixel 5` (Chromium contrast)

Screens:

- Hero, capability tiles unflipped
- Hero, first capability card flipped
- Mobile tutorial step 1 (“Expand Anthropic”, the first starter-selection provider) on the two phone projects
- A finished comparison. `/api/models` and `/api/compare-stream` are mocked. Requests to `openrouter.ai` are aborted.

Shots use `animations: 'disabled'`, `caret: 'hide'`, `scale: 'css'`, and `maxDiffPixelRatio: 0.01` (also the config default). Before the shot the test freezes the randomized hero mesh, waits for Plus Jakarta Sans and Sora, pauses tile videos on the poster frame, and masks credits, message times, the swipe hint, and the install prompt. Desktop shots force the navbar collapsed so its 5s fold timer cannot shift the page. Phones keep the bar. Locale is `en-US` and the timezone is `UTC`.

Dependabot `pull_request` runs get no Actions secrets, so `configure-e2e-env` turns on backend mock mode and the Vite app mounts the green "Anonymous Mock Mode Active" banner. That banner is `position: fixed` and the hero is padded through `.app:has(.mock-mode-banner)`, which moved 8–46% of screenshot pixels versus the secret-backed baselines. Visual guards remove `.mock-mode-banner` as soon as it mounts, which also drops those `:has()` offsets. The rest of the page stays unmasked, so a real layout shift still fails. Do not regenerate baselines for this: secret-backed runs never show the banner.

The comparison shot pins `.results-section` to the top of the viewport after that freeze, then cancels a leftover under one pixel with `translateY`. Mobile scrollports stop on a half pixel, and that one pixel of slack moved every glyph enough to miss the 1% threshold between the baseline job and CI. The threshold stays `0.01`.

A separate helper, `e2e/helpers/flipFace.ts`, checks that a flip card shows the intended face: `elementFromPoint` at the tile center (both faces forced to `pointer-events: auto`) lands in that face, and the face’s ancestor-chain transform faces the camera and is upright. The hero tiles use it on every visual project, unflipped (front) and flipped (back).

#499 hides the unflipped back face on WebKit (`opacity: 0` until `.flipped`). Hit-testing already reported the front, so `flipFace.ts` stayed green through the bug. The unflipped WebKit and iPhone 12 hero shots show upright icon fronts.

Every PNG in `visual-regression.spec.ts-snapshots/` was written by the GitHub runner. Hero and tutorial shots come from Update visual baselines run 49871459256, which deletes the snapshots before `--update-snapshots`. Desktop WebKit hero shots were byte-identical to the post-#499 CI actuals. The three `comparison-result` shots were rewritten on run 49879878661 after the subpixel `translateY` snap. After #501, the iPhone 12 and Pixel 5 hero shots (unflipped and flipped) were rewritten on run 49885207069. The threshold stays `0.01`.

## Updating baselines

Generate images on **Linux** with the same Playwright version CI installs (`@playwright/test` in `frontend/package.json`, currently 1.60.0) and the same OS packages as `npx playwright install-deps`. GitHub Actions uses `ubuntu-24.04`. A WSL or macOS checkout will not match those pixels. Do not commit baselines produced there.

From a matching Linux machine, in `frontend/`:

```bash
npm run test:e2e:visual:update
```

That writes `frontend/e2e/visual-regression.spec.ts-snapshots/` and passes `--retries=0`. Commit the PNGs with the spec change.

On a branch, after this workflow is on `master`, run **Update visual baselines** (`.github/workflows/visual-baselines.yml`) against that branch. It uses the CI runner, Node, Python, and Playwright install, deletes the existing snapshot PNGs, passes `--update-snapshots`, and uploads `visual-baselines`. Download the artifact, replace `frontend/e2e/visual-regression.spec.ts-snapshots/`, and commit. The workflow does not push. Deleting first matters: `--update-snapshots` would otherwise leave a matching local PNG in place.

If a pull request fails on a missing or different snapshot, the cross-browser job uploads `frontend/test-results/` as `playwright-screenshots-<shard>-<project>`. Copy each `*-actual.png` onto the path Playwright prints (the `*-snapshots` file for that project and `linux`).

A local Ubuntu checkout rasterized comparison text about 5% differently from the runner. Use the runner artifact or the CI `*-actual.png` files, not a local `--update-snapshots`.

## Not in this slice

Desktop Chromium, Firefox, and the other device projects have no baselines. Light theme only. No safe-area, `100dvh`, or touch-gesture shots, and no real-device BrowserStack run. The entry bundle is unchanged.
