#!/usr/bin/env bash
# Aggregate needed-job results for the CI Success gate.
#
# RESULTS is one "Job name=result" line per needed job. GitHub reports each
# needs.<job>.result as success, failure, cancelled, or skipped
# (https://docs.github.com/en/actions/learn-github-actions/contexts#needs-context).
#
# success and skipped keep the gate green. Skipped is how path-filtered jobs
# and report jobs stay quiet: e2e-browser-report and e2e-critical-report run
# only after success or failure, so a cancelled matrix skips the report.
# That skip must not hide the cancellation. failure fails the gate, and so
# does cancelled (a timeout-minutes kill, including one matrix leg).
#
# This script does not run when the workflow itself was cancelled. The
# ci-success job uses `if: always() && !cancelled()`, and cancelled() is
# true only when the workflow was canceled (concurrency cancel-in-progress
# or a manual cancel), not when a single job times out.
set -euo pipefail

if [[ -z "${RESULTS:-}" ]]; then
  echo "::error title=CI gate::RESULTS is empty; the gate cannot tell whether jobs passed"
  exit 1
fi

declare -a FAILED_JOBS=()

check_job() {
  local name="$1"
  local result="$2"

  case "$result" in
    success|skipped)
      return 0
      ;;
    cancelled)
      # timeout-minutes cancels the job. The parenthetical is a hint, not a
      # second status: a manual cancel of one job looks the same to needs.*.result.
      result="cancelled (timed out?)"
      ;;
    "")
      result="empty"
      ;;
  esac

  FAILED_JOBS+=("${name} (${result})")
  echo "::error title=CI job failed::${name} (${result})"
}

while IFS= read -r line || [[ -n "$line" ]]; do
  # Trim a trailing CR and skip blank lines from the workflow env block.
  line="${line%$'\r'}"
  [[ -z "${line//[[:space:]]/}" ]] && continue

  if [[ "$line" != *=* ]]; then
    check_job "$line" "malformed"
    continue
  fi

  check_job "${line%%=*}" "${line#*=}"
done <<< "$RESULTS"

summary="${GITHUB_STEP_SUMMARY:-/dev/stdout}"

if [[ ${#FAILED_JOBS[@]} -gt 0 ]]; then
  {
    echo "❌ One or more required jobs failed:"
    printf '%s\n' "${FAILED_JOBS[@]}" | sed 's/^/- /'
    echo ""
    echo "Open the failed job logs above for details (this step only aggregates results)."
    echo "A cancelled result is usually a job timeout. Skipped is allowed for path-filtered jobs and for report jobs whose matrix did not finish success or failure."
  } >> "$summary"
  exit 1
fi

echo "✅ All CI checks passed!" >> "$summary"
