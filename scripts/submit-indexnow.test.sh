#!/bin/bash
# Exercise scripts/submit-indexnow.sh without calling the network.
# A fake curl on PATH returns the status codes the script has to handle.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="${ROOT}/scripts/submit-indexnow.sh"

INDEXNOW_KEY="$(sed -n 's/^INDEXNOW_KEY="\([0-9a-f]\{32\}\)"$/\1/p' "$SCRIPT")"
if [ -z "${INDEXNOW_KEY}" ]; then
  echo "Could not read INDEXNOW_KEY from ${SCRIPT}" >&2
  exit 1
fi

KEY_FILE="${ROOT}/frontend/public/${INDEXNOW_KEY}.txt"
if [ ! -f "${KEY_FILE}" ]; then
  echo "Missing key file ${KEY_FILE}" >&2
  exit 1
fi
KEY_FILE_BODY="$(tr -d '[:space:]' < "${KEY_FILE}")"
if [ "${KEY_FILE_BODY}" != "${INDEXNOW_KEY}" ]; then
  echo "Key file body does not match INDEXNOW_KEY" >&2
  exit 1
fi

FAILURES=0

run_case() {
  local mode="$1"
  local expect_exit="$2"
  local expect_text="$3"
  local expect_post="$4"

  local tmp log output status posted
  tmp="$(mktemp -d)"
  log="${tmp}/curl.log"
  : > "${log}"

  cat > "${tmp}/curl" << 'EOF'
#!/bin/bash
outfile=""
payload=""
url=""
prev=""
for arg in "$@"; do
  case "$prev" in
    -o) outfile="$arg" ;;
    -d) payload="$arg" ;;
  esac
  case "$arg" in
    http://*|https://*) url="$arg" ;;
  esac
  prev="$arg"
done

printf '%s\n' "$url" >> "${INDEXNOW_TEST_LOG}"
if [ -n "$payload" ]; then
  printf 'PAYLOAD %s\n' "$payload" >> "${INDEXNOW_TEST_LOG}"
fi

write_out() {
  local body="$1"
  local code="$2"
  if [ -n "$outfile" ]; then
    printf '%s' "$body" > "$outfile"
    printf '%s' "$code"
  else
    printf '%s' "$body"
  fi
}

case "$url" in
  *.txt)
    case "${INDEXNOW_TEST_MODE}" in
      mismatch) write_out "deadbeefdeadbeefdeadbeefdeadbeef" "200" ;;
      missing) write_out "missing" "404" ;;
      key-offline) exit 6 ;;
      *) write_out "${INDEXNOW_TEST_KEY}" "200" ;;
    esac
    ;;
  *sitemap.xml*)
    write_out '<urlset><url><loc>https://compareintel.com/</loc></url><url><loc>https://compareintel.com/pricing</loc></url></urlset>' "200"
    ;;
  *indexnow*)
    case "${INDEXNOW_TEST_MODE}" in
      ok-200) write_out "" "200" ;;
      ok-202) write_out "" "202" ;;
      fail-403) write_out '{"errorCode":"UserForbiddedToAccessSite","message":"User is forbidden"}' "403" ;;
      fail-422) write_out '{"errorCode":"UnprocessableEntity"}' "422" ;;
      fail-400) write_out '{"errorCode":"BadRequest"}' "400" ;;
      warn-429) write_out '{"errorCode":"TooManyRequests"}' "429" ;;
      warn-500) write_out '{"error":"unavailable"}' "500" ;;
      api-offline) exit 6 ;;
      *)
        echo "unexpected api call in mode ${INDEXNOW_TEST_MODE}" >> "${INDEXNOW_TEST_LOG}"
        exit 9
        ;;
    esac
    ;;
  *)
    echo "unexpected url ${url}" >> "${INDEXNOW_TEST_LOG}"
    exit 9
    ;;
esac
EOF
  chmod +x "${tmp}/curl"

  set +e
  output="$(
    PATH="${tmp}:${PATH}" \
      INDEXNOW_TEST_MODE="${mode}" \
      INDEXNOW_TEST_KEY="${INDEXNOW_KEY}" \
      INDEXNOW_TEST_LOG="${log}" \
      bash "${SCRIPT}" 2>&1
  )"
  status=$?
  set -e

  if [ "${status}" -ne "${expect_exit}" ]; then
    echo "FAIL ${mode}: exit ${status}, expected ${expect_exit}"
    echo "${output}"
    FAILURES=$((FAILURES + 1))
  elif ! printf '%s\n' "${output}" | grep -F -q -- "${expect_text}"; then
    echo "FAIL ${mode}: output missing [${expect_text}]"
    echo "${output}"
    FAILURES=$((FAILURES + 1))
  else
    posted=0
    if grep -q 'api.indexnow.org' "${log}"; then
      posted=1
    fi
    if [ "${expect_post}" = "yes" ] && [ "${posted}" -ne 1 ]; then
      echo "FAIL ${mode}: expected a POST to IndexNow"
      echo "${output}"
      FAILURES=$((FAILURES + 1))
    elif [ "${expect_post}" = "no" ] && [ "${posted}" -ne 0 ]; then
      echo "FAIL ${mode}: submitted despite a bad live key file"
      echo "${output}"
      FAILURES=$((FAILURES + 1))
    elif [ "${expect_post}" = "yes" ] && ! grep -q "\"key\": \"${INDEXNOW_KEY}\"" "${log}"; then
      echo "FAIL ${mode}: payload is missing the key"
      echo "${output}"
      FAILURES=$((FAILURES + 1))
    else
      echo "ok ${mode}"
    fi
  fi

  rm -rf "${tmp}"
}

run_case mismatch 0 "Skipping IndexNow submission" no
run_case missing 0 "Skipping IndexNow submission" no
run_case key-offline 0 "Skipping IndexNow submission" no
run_case ok-200 0 "URLs submitted successfully" yes
run_case ok-202 0 "URLs submitted successfully" yes
run_case fail-403 1 "UserForbiddedToAccessSite" yes
run_case fail-422 1 "IndexNow rejected the submission (HTTP 422)" yes
run_case fail-400 1 "IndexNow rejected the submission (HTTP 400)" yes
run_case warn-429 0 "rate limited" yes
run_case warn-500 0 "IndexNow API returned HTTP 500" yes
run_case api-offline 0 "network error" yes

if [ "${FAILURES}" -ne 0 ]; then
  echo "${FAILURES} case(s) failed"
  exit 1
fi

echo "All IndexNow submit cases passed"
