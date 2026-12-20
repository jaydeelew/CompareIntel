#!/usr/bin/env bash
# Exercises the CI Success gate script. GitHub's needs.*.result values cannot
# be unit-tested inside Actions expressions, so the classification lives here.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
GATE="$ROOT/.github/scripts/ci-success-gate.sh"
WORKFLOW="$ROOT/.github/workflows/ci.yml"

failures=0

fail() {
  echo "FAIL: $*" >&2
  failures=$((failures + 1))
}

# Run the gate. Prints "<exit>\n<stdout>\n---SUMMARY---\n<summary>".
run_gate() {
  local results="$1"
  local summary stdout code
  summary="$(mktemp)"
  set +e
  stdout="$(RESULTS="$results" GITHUB_STEP_SUMMARY="$summary" bash "$GATE" 2>&1)"
  code=$?
  set -e
  printf '%s\n' "$code"
  printf '%s\n' "$stdout"
  printf '%s\n' "---SUMMARY---"
  cat "$summary"
  rm -f "$summary"
}

assert_exit() {
  local label="$1"
  local expected="$2"
  local actual="$3"
  if [[ "$actual" != "$expected" ]]; then
    fail "$label: exit $actual, expected $expected"
  else
    echo "ok: $label (exit $expected)"
  fi
}

assert_contains() {
  local label="$1"
  local haystack="$2"
  local needle="$3"
  if [[ "$haystack" != *"$needle"* ]]; then
    fail "$label: missing [$needle]"
  fi
}

assert_not_contains() {
  local label="$1"
  local haystack="$2"
  local needle="$3"
  if [[ "$haystack" == *"$needle"* ]]; then
    fail "$label: unexpectedly found [$needle]"
  fi
}

# --- success and skipped stay green ---
out="$(run_gate $'Detect Changed Paths=success\nFrontend Lint=skipped\n')"
assert_exit "success and skipped" 0 "$(printf '%s\n' "$out" | head -n 1)"
assert_contains "green summary" "$out" "All CI checks passed!"
assert_not_contains "no error annotation" "$out" "::error"

# Docs-only pull request: detect-changes ran, every heavy job was skipped
# by the path filters. Skipped is a pass. A failure or cancel still fails.
out="$(run_gate "$(cat <<'EOF'
Detect Changed Paths=success
Frontend Lint=skipped
Frontend Tests=skipped
Frontend Build=skipped
Lighthouse Performance=skipped
Backend Lint=skipped
Backend Tests=skipped
E2E Smoke Tests=skipped
E2E Tests (Critical)=skipped
E2E Tests (Critical report)=skipped
E2E Tests (Cross-browser)=skipped
E2E Tests (Cross-browser report)=skipped
E2E Tests (Accessibility)=skipped
E2E Tests (Prerendered)=skipped
Security Scan=skipped
Rendering Harness Tests=skipped
Extension Tests=skipped
EOF
)")"
assert_exit "docs-only skipped jobs" 0 "$(printf '%s\n' "$out" | head -n 1)"
assert_contains "docs-only summary" "$out" "All CI checks passed!"
assert_not_contains "docs-only has no error" "$out" "::error"

# --- failure ---
out="$(run_gate $'Frontend Lint=failure\n')"
assert_exit "failure" 1 "$(printf '%s\n' "$out" | head -n 1)"
assert_contains "failure annotation" "$out" "::error title=CI job failed::Frontend Lint (failure)"
assert_contains "failure summary" "$out" "- Frontend Lint (failure)"

# --- cancelled (job timeout) ---
out="$(run_gate $'E2E Tests (Cross-browser)=cancelled\n')"
assert_exit "cancelled" 1 "$(printf '%s\n' "$out" | head -n 1)"
assert_contains "cancelled annotation" "$out" "::error title=CI job failed::E2E Tests (Cross-browser) (cancelled (timed out?))"
assert_contains "cancelled summary" "$out" "- E2E Tests (Cross-browser) (cancelled (timed out?))"

# Run 48465522662 attempt 1: Mobile Safari shard 2 hit the 45m job timeout,
# the matrix result was cancelled, and e2e-browser-report skipped. The skip
# must not hide the cancellation.
out="$(run_gate "$(cat <<'EOF'
Detect Changed Paths=success
Frontend Lint=success
Frontend Tests=success
Frontend Build=success
Lighthouse Performance=success
Backend Lint=skipped
Backend Tests=skipped
E2E Smoke Tests=success
E2E Tests (Critical)=success
E2E Tests (Critical report)=success
E2E Tests (Cross-browser)=cancelled
E2E Tests (Cross-browser report)=skipped
E2E Tests (Accessibility)=success
E2E Tests (Prerendered)=success
Security Scan=success
Rendering Harness Tests=success
Extension Tests=skipped
EOF
)")"
code="$(printf '%s\n' "$out" | head -n 1)"
assert_exit "timed-out matrix with skipped report" 1 "$code"
assert_contains "matrix is the failure" "$out" "E2E Tests (Cross-browser) (cancelled (timed out?))"
assert_not_contains "skipped report is not a failure" "$out" "Cross-browser report"

# Same pattern for the critical-flow report job.
out="$(run_gate $'E2E Tests (Critical)=cancelled\nE2E Tests (Critical report)=skipped\n')"
assert_exit "timed-out critical matrix" 1 "$(printf '%s\n' "$out" | head -n 1)"
assert_contains "critical matrix" "$out" "E2E Tests (Critical) (cancelled (timed out?))"
assert_not_contains "skipped critical report" "$out" "Critical report"

# --- both failure and cancelled are listed ---
out="$(run_gate $'Backend Tests=failure\nE2E Tests (Critical)=cancelled\n')"
assert_exit "failure and cancelled" 1 "$(printf '%s\n' "$out" | head -n 1)"
assert_contains "lists failure" "$out" "Backend Tests (failure)"
assert_contains "lists cancelled" "$out" "E2E Tests (Critical) (cancelled (timed out?))"

# --- unexpected results fail closed ---
out="$(run_gate $'Security Scan=canceled\n')"
assert_exit "unknown result" 1 "$(printf '%s\n' "$out" | head -n 1)"
assert_contains "unknown annotation" "$out" "Security Scan (canceled)"

out="$(run_gate $'Broken line without equals\n')"
assert_exit "malformed line" 1 "$(printf '%s\n' "$out" | head -n 1)"
assert_contains "malformed annotation" "$out" "(malformed)"

out="$(run_gate '')"
assert_exit "empty RESULTS" 1 "$(printf '%s\n' "$out" | head -n 1)"

# The script treats every cancelled result as a gate failure. A superseded
# run must not invoke it. cancelled() is true only when the workflow was
# canceled, which is what concurrency cancel-in-progress does to the whole
# run. A job timeout leaves cancelled() false, so the gate still runs.
if ! awk '
  /^  ci-success:/ { in_job = 1 }
  in_job && /always\(\) && !cancelled\(\)/ { found = 1 }
  in_job && /^  [a-z0-9-]+:$/ && !/^  ci-success:/ { exit }
  END { exit !found }
' "$WORKFLOW"; then
  fail "ci-success must be if: always() && !cancelled() so a superseded run does not fail the gate"
else
  echo "ok: ci-success skips when the workflow itself is cancelled"
fi

# Cross-browser hung shard: step timeout under the job timeout, and a
# Playwright global timeout under the step, so the runner is not what
# cancels the job (that skips blob upload).
if ! awk '
  /^  e2e-test-browsers:/ { in_job = 1 }
  in_job && /^  [a-z0-9-]+:$/ && !/^  e2e-test-browsers:/ { exit }
  in_job && /timeout-minutes: 45/ { job = 1 }
  in_job && /Run E2E tests on/ { in_step = 1 }
  in_step && /timeout-minutes: 40/ { step = 1 }
  in_step && /--global-timeout=2100000/ { global = 1 }
  in_step && /^      - name:/ && !/Run E2E tests on/ { in_step = 0 }
  END { exit !(job && step && global) }
' "$WORKFLOW"; then
  fail "e2e-test-browsers must keep job timeout 45m, test step timeout 40m, and --global-timeout=2100000"
else
  echo "ok: cross-browser step timeout is below the job timeout"
fi

# The workflow must start on docs-only diffs. paths-ignore on the trigger
# never creates a run, so the required "CI Success" check stays pending.
if grep -q 'paths-ignore:' "$WORKFLOW"; then
  fail "ci.yml must not use paths-ignore; path filters skip heavy jobs instead"
else
  echo "ok: ci.yml has no paths-ignore"
fi

if ! grep -q 'predicate-quantifier: some-with-excludes' "$WORKFLOW"; then
  fail "paths-filter must use some-with-excludes so negated globs exclude files"
else
  echo "ok: paths-filter uses some-with-excludes"
fi

# Each named filter drops the old paths-ignore set. Directory globs such as
# frontend/** would otherwise treat a markdown file under that tree as code.
filter_check="$(python3 - "$WORKFLOW" <<'PY'
import sys

text = open(sys.argv[1], encoding="utf-8").read()
start = text.find("          filters: |")
if start < 0:
    print("missing filters block")
    sys.exit(0)
rest = text[start:].splitlines()[1:]
lines = []
for line in rest:
    if line.startswith("            ") or line.strip() == "":
        lines.append(line)
        continue
    break
body = "\n".join(lines)
filters = {}
current = None
for line in lines:
    stripped = line.strip()
    if stripped.endswith(":") and not stripped.startswith("-"):
        current = stripped[:-1]
        filters[current] = []
        continue
    if current and stripped.startswith("- "):
        filters[current].append(stripped[2:].strip().strip("'\""))
required = ["!**/*.md", "!docs/**", "!.gitignore"]
expected = ["frontend", "backend", "rendering-harness", "seo", "extension"]
problems = []
if list(filters) != expected:
    problems.append(f"filter names {list(filters)} != {expected}")
for name in expected:
    for pattern in required:
        if pattern not in filters.get(name, []):
            problems.append(f"{name} missing {pattern}")
# A code path that used to select a job must still be present.
anchors = {
    "frontend": "frontend/**",
    "backend": "backend/**",
    "rendering-harness": "rendering-harness/**",
    "seo": "frontend/public/sitemap.xml",
    "extension": "extension/**",
}
for name, pattern in anchors.items():
    if pattern not in filters.get(name, []):
        problems.append(f"{name} lost {pattern}")
for name in ("frontend", "backend", "rendering-harness", "extension"):
    if ".github/workflows/ci.yml" not in filters.get(name, []):
        problems.append(f"{name} must still run when ci.yml changes")
print("\n".join(problems))
PY
)"
if [[ -n "$filter_check" ]]; then
  fail "path filters: $filter_check"
else
  echo "ok: every path filter excludes markdown, docs, and .gitignore"
fi

if [[ "$failures" -gt 0 ]]; then
  echo "$failures assertion(s) failed" >&2
  exit 1
fi

echo "ci-success gate tests passed"
