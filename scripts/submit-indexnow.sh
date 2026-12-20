#!/bin/bash
# Submit URLs to IndexNow API for instant search engine indexing.
# Run from the repo root after deploying SEO changes:
#   bash scripts/submit-indexnow.sh
# See https://www.indexnow.org/documentation for API documentation.
#
# Exit 0 when the submission is accepted (HTTP 200 or 202), when the live key
# file is not this key yet (merge runs before deploy), on HTTP 429, or when
# the network is unreachable (status 000).
# Exit 1 when the live key file matches and IndexNow returns any other 4xx.

set -euo pipefail

# IndexNow configuration. The same key is the body of
# frontend/public/${INDEXNOW_KEY}.txt, which deploy serves at the site root.
INDEXNOW_KEY="11bad5c9c4537a7bfc3ccccbe649d94b"
INDEXNOW_API="https://api.indexnow.org/indexnow"
HOST="compareintel.com"
KEY_LOCATION="https://compareintel.com/${INDEXNOW_KEY}.txt"
SITEMAP_URL="https://compareintel.com/sitemap.xml"

KEY_BODY_FILE=""
RESPONSE_FILE=""
cleanup() {
  if [ -n "${KEY_BODY_FILE}" ] && [ -f "${KEY_BODY_FILE}" ]; then
    rm -f "${KEY_BODY_FILE}"
  fi
  if [ -n "${RESPONSE_FILE}" ] && [ -f "${RESPONSE_FILE}" ]; then
    rm -f "${RESPONSE_FILE}"
  fi
}
trap cleanup EXIT

normalize_code() {
  printf '%s' "$1" | tr -d '[:space:]'
}

echo "Submitting URLs to IndexNow..."
echo "  Host: ${HOST}"
echo "  Key location: ${KEY_LOCATION}"
echo ""

# The CI job runs on merge to master, before the production deploy publishes
# frontend/public/<key>.txt. Submitting with a key the site does not serve yet
# is rejected. Warn and skip until the live file matches.
echo "Checking live key file at ${KEY_LOCATION}..."
KEY_BODY_FILE=$(mktemp)
KEY_HTTP=$(curl -sS -o "${KEY_BODY_FILE}" -w "%{http_code}" \
  --max-time 30 \
  -H "Cache-Control: no-cache" \
  "${KEY_LOCATION}" || true)
KEY_HTTP=$(normalize_code "${KEY_HTTP}")
if [ -z "${KEY_HTTP}" ]; then
  KEY_HTTP="000"
fi
KEY_BODY=$(tr -d '[:space:]' < "${KEY_BODY_FILE}")

if [ "${KEY_HTTP}" != "200" ] || [ "${KEY_BODY}" != "${INDEXNOW_KEY}" ]; then
  echo "⚠️  Warning: live key file does not match this key yet (HTTP ${KEY_HTTP})."
  echo "    Expected ${KEY_LOCATION} to return HTTP 200 and the key exactly."
  if [ "${KEY_HTTP}" = "200" ] && [ -n "${KEY_BODY}" ]; then
    echo "    Response body did not match the key in this script."
  fi
  echo "    Skipping IndexNow submission."
  echo "    This is expected right after merge, before the key file is deployed."
  echo "    After deploy, run: bash scripts/submit-indexnow.sh"
  exit 0
fi

echo "✓ Live key file matches"
echo ""

# Fetch and parse sitemap XML to extract URLs
echo "Fetching sitemap from ${SITEMAP_URL}..."
SITEMAP_CONTENT=$(curl -sS --max-time 30 "${SITEMAP_URL}" || true)

if [ -z "$SITEMAP_CONTENT" ]; then
  echo "⚠️  Warning: Could not fetch sitemap. Skipping IndexNow submission."
  exit 0
fi

# Extract URLs from sitemap using grep and sed
# This extracts text between <loc> and </loc> tags
URLS=$(echo "$SITEMAP_CONTENT" | grep -oP '(?<=<loc>)[^<]+' || true)

if [ -z "$URLS" ]; then
  echo "⚠️  Warning: No URLs found in sitemap. Skipping IndexNow submission."
  exit 0
fi

# Convert URLs to JSON array format
URL_ARRAY=$(echo "$URLS" | sed 's/^/"/;s/$/"/' | paste -sd, -)
URL_COUNT=$(printf '%s\n' "$URLS" | wc -l | tr -d '[:space:]')

echo "Found ${URL_COUNT} URLs in sitemap"
echo ""

# Build JSON payload
JSON_PAYLOAD=$(cat <<EOF
{
  "host": "${HOST}",
  "key": "${INDEXNOW_KEY}",
  "keyLocation": "${KEY_LOCATION}",
  "urlList": [${URL_ARRAY}]
}
EOF
)

# Submit to IndexNow API
echo "Submitting to IndexNow API..."
RESPONSE_FILE=$(mktemp)
HTTP_CODE=$(curl -sS -o "${RESPONSE_FILE}" -w "%{http_code}" \
  --max-time 30 \
  -X POST \
  -H "Content-Type: application/json" \
  -d "$JSON_PAYLOAD" \
  "${INDEXNOW_API}" || true)
HTTP_CODE=$(normalize_code "${HTTP_CODE}")
if [ -z "${HTTP_CODE}" ]; then
  HTTP_CODE="000"
fi

echo "  Response: HTTP ${HTTP_CODE}"
if [ -s "${RESPONSE_FILE}" ]; then
  echo "  Body:"
  sed 's/^/    /' "${RESPONSE_FILE}"
else
  echo "  Body: (empty)"
fi

# IndexNow response codes:
# 200 OK: URLs received successfully
# 202 Accepted: URLs received but may take time to process
# 400 Bad Request: Invalid request format
# 403 Forbidden: Invalid key or key location
# 422 Unprocessable Entity: Invalid URL format
# 429 Too Many Requests: Rate limited (warning; do not fail CI)
# 000: network error (warning; do not fail CI)

if [ "$HTTP_CODE" = "200" ] || [ "$HTTP_CODE" = "202" ]; then
  echo "✓ URLs submitted successfully"
elif [ "$HTTP_CODE" = "000" ]; then
  echo "⚠️  Warning: Could not reach IndexNow API (network error)"
elif [ "$HTTP_CODE" = "429" ]; then
  echo "⚠️  Warning: IndexNow API rate limited (HTTP 429). Try again later."
elif [[ "$HTTP_CODE" =~ ^4[0-9][0-9]$ ]]; then
  echo "✗ IndexNow rejected the submission (HTTP ${HTTP_CODE})."
  echo "  The live key file matches, so this is a real rejection."
  if [ "$HTTP_CODE" = "403" ]; then
    echo "  Bing can take a few minutes to fetch a new key. If this still 403s, check:"
    echo "  ${KEY_LOCATION}"
  elif [ "$HTTP_CODE" = "422" ]; then
    echo "  The URL list or host was rejected. See the response body above."
  fi
  exit 1
else
  echo "⚠️  Warning: IndexNow API returned HTTP ${HTTP_CODE}"
fi

echo ""
echo "Done. Search engines will reindex URLs when ready."
