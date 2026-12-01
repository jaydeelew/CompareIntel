#!/usr/bin/env bash
# Install Playwright OS packages, then browser binaries.
#
# `timeout` on `npx playwright install --with-deps` returns as soon as Node
# exits. sudo (use_pty on GitHub ubuntu runners) puts apt-get in another
# session, so the dpkg frontend lock stays held. The next loop iteration then
# fails at once with "Could not get lock /var/lib/dpkg/lock-frontend" (exit
# 100). That is what aborted Mobile Safari in run 46680846613 and Pixel 5 in
# run 46690054444, before any test ran, while apt was still downloading.
#
# Each attempt runs in its own session. A retry starts only after that session
# and every apt/dpkg lock holder are gone. apt itself is told to wait for the
# lock (DPkg::Lock::Timeout). OS packages and browser downloads are separate
# commands, so a browser retry does not start another apt-get.
set -euo pipefail

APT_LOCK_TIMEOUT="${APT_LOCK_TIMEOUT:-300}"
# apt prints one line per finished package. A single large package on a slow
# mirror has been silent for about three minutes, so a shorter stall window
# kills a download that is still moving.
STALL_SECONDS="${PLAYWRIGHT_INSTALL_STALL_SECONDS:-360}"
MAX_ATTEMPTS="${PLAYWRIGHT_INSTALL_ATTEMPTS:-3}"
LOCK_WAIT_TICKS="${PLAYWRIGHT_LOCK_WAIT_TICKS:-36}"
LOCK_WAIT_SLEEP="${PLAYWRIGHT_LOCK_WAIT_SLEEP:-5}"
BACKOFF_BASE="${PLAYWRIGHT_RETRY_BACKOFF_BASE:-10}"

CURRENT_PGID=""
RELEASING=0

as_root() {
  if [[ "$(id -u)" -eq 0 ]]; then
    "$@"
  elif command -v sudo >/dev/null 2>&1; then
    sudo -n "$@"
  else
    echo "root or passwordless sudo is required: $*" >&2
    return 1
  fi
}

drop_broken_microsoft_apt() {
  local src
  if [[ -f /etc/apt/sources.list ]] && grep -q 'packages.microsoft.com' /etc/apt/sources.list; then
    echo "Commenting Microsoft apt lines in /etc/apt/sources.list"
    as_root sed -i '/packages.microsoft.com/s/^/# /' /etc/apt/sources.list
  fi
  [[ -d /etc/apt/sources.list.d ]] || return 0
  while IFS= read -r -d '' src; do
    if grep -q 'packages.microsoft.com' "$src"; then
      echo "Removing Microsoft apt source that fails apt-get update: $src"
      as_root rm -f "$src"
    fi
  done < <(find /etc/apt/sources.list.d -type f \( -name '*.list' -o -name '*.sources' \) -print0)
}

configure_apt_lock_timeout() {
  local conf=/etc/apt/apt.conf.d/99ci-dpkg-lock-timeout
  if [[ ! -d /etc/apt/apt.conf.d ]]; then
    echo "No /etc/apt/apt.conf.d; skipping DPkg::Lock::Timeout"
    return 0
  fi
  echo "Setting DPkg::Lock::Timeout ${APT_LOCK_TIMEOUT}"
  printf 'DPkg::Lock::Timeout "%s";\n' "$APT_LOCK_TIMEOUT" | as_root tee "$conf" >/dev/null
}

existing_lock_files() {
  local f
  local -a files
  if [[ -n "${PLAYWRIGHT_LOCK_FILES:-}" ]]; then
    # shellcheck disable=SC2206
    files=(${PLAYWRIGHT_LOCK_FILES})
  else
    files=(
      /var/lib/dpkg/lock-frontend
      /var/lib/dpkg/lock
      /var/lib/apt/lists/lock
      /var/cache/apt/archives/lock
    )
  fi
  for f in "${files[@]}"; do
    if [[ -e "$f" ]]; then
      printf '%s\n' "$f"
    fi
  done
}

# PIDs that have an apt/dpkg lock open. fuser prints those PIDs on stdout;
# reading them requires root because apt-get is root. Falls back to /proc when
# fuser is not installed.
lock_holder_pids() {
  local files=() f line
  while IFS= read -r f; do
    files+=("$f")
  done < <(existing_lock_files)
  ((${#files[@]})) || return 0

  if command -v fuser >/dev/null 2>&1; then
    # fuser prints PIDs on stdout and does not always end with a newline.
    while IFS= read -r line || [[ -n "$line" ]]; do
      # Sometimes an access letter is appended (2813m). Ignore path tokens.
      for token in $line; do
        if [[ "$token" =~ ^[0-9]+[a-z]*$ ]]; then
          printf '%s\n' "${token//[^0-9]/}"
        fi
      done
    done < <(as_root fuser "${files[@]}" 2>/dev/null || true)
    return 0
  fi

  as_root bash -c '
    shopt -s nullglob
    for file in "$@"; do
      for d in /proc/[0-9]*; do
        pid=${d#/proc/}
        for fd in "$d"/fd/*; do
          target=$(readlink "$fd" 2>/dev/null || true)
          if [[ "$target" == "$file" ]]; then
            printf "%s\n" "$pid"
            break
          fi
        done
      done
    done
  ' bash "${files[@]}"
}

apt_locks_busy() {
  local pids
  pids=$(lock_holder_pids | sort -u)
  [[ -n "${pids}" ]]
}

wait_for_apt_locks() {
  local i
  for ((i = 1; i <= LOCK_WAIT_TICKS; i++)); do
    if ! apt_locks_busy; then
      return 0
    fi
    echo "Waiting for apt/dpkg locks to be released (${i}/${LOCK_WAIT_TICKS})"
    lock_holder_pids | sort -u | tr '\n' ' ' || true
    echo
    sleep "$LOCK_WAIT_SLEEP"
  done
  echo "apt/dpkg locks still held" >&2
  lock_holder_pids | sort -u >&2 || true
  return 1
}

stop_process_group() {
  local pgid=$1
  local i pids
  [[ "$pgid" =~ ^[1-9][0-9]*$ ]] || return 0
  pids=$(ps -o pid= -g "$pgid" 2>/dev/null | tr -s '[:space:]' ' ' | sed 's/^ //;s/ $//' || true)
  if [[ -z "$pids" ]]; then
    return 0
  fi
  echo "Stopping leftover install processes in group ${pgid}:${pids}"
  # sudo kill accepts a negative pid after -- and signals the whole group,
  # including root children that the runner user cannot signal.
  as_root kill -TERM -- "-${pgid}" 2>/dev/null || true
  for ((i = 1; i <= 15; i++)); do
    pids=$(ps -o pid= -g "$pgid" 2>/dev/null | tr -s '[:space:]' ' ' || true)
    if [[ -z "${pids// /}" ]]; then
      return 0
    fi
    sleep 1
  done
  echo "Process group ${pgid} ignored SIGTERM; sending SIGKILL"
  as_root kill -KILL -- "-${pgid}" 2>/dev/null || true
  for ((i = 1; i <= 5; i++)); do
    pids=$(ps -o pid= -g "$pgid" 2>/dev/null | tr -s '[:space:]' ' ' || true)
    if [[ -z "${pids// /}" ]]; then
      return 0
    fi
    sleep 1
  done
}

# apt-get started by sudo is often outside the install session. Signal the
# processes that still have the lock open, then escalate to SIGKILL.
stop_lock_holders() {
  local pids pid
  if ! apt_locks_busy; then
    return 0
  fi
  mapfile -t pids < <(lock_holder_pids | sort -u)
  if [[ ${#pids[@]} -eq 0 ]]; then
    return 0
  fi
  echo "Stopping processes holding apt/dpkg locks: ${pids[*]}"
  as_root kill -TERM -- "${pids[@]}" 2>/dev/null || true
  sleep 2
  if ! apt_locks_busy; then
    return 0
  fi
  mapfile -t pids < <(lock_holder_pids | sort -u)
  if [[ ${#pids[@]} -eq 0 ]]; then
    return 0
  fi
  echo "Lock holders ignored SIGTERM; sending SIGKILL: ${pids[*]}"
  as_root kill -KILL -- "${pids[@]}" 2>/dev/null || true
  sleep 1
  for pid in "${pids[@]}"; do
    if ps -p "$pid" >/dev/null 2>&1; then
      echo "Lock holder ${pid} is still running" >&2
    fi
  done
}

recover_dpkg() {
  # Tests point PLAYWRIGHT_LOCK_FILES at a temp file. Do not reconfigure the
  # machine's real package database in that case.
  [[ -z "${PLAYWRIGHT_LOCK_FILES:-}" ]] || return 0
  echo "Finishing any interrupted package configuration"
  as_root env DEBIAN_FRONTEND=noninteractive dpkg --configure -a || true
}

release_after_failure() {
  local pgid=${1:-}
  if [[ "$RELEASING" == 1 ]]; then
    return 0
  fi
  RELEASING=1
  CURRENT_PGID=""
  stop_process_group "$pgid" || true
  stop_lock_holders || true
  wait_for_apt_locks || true
  recover_dpkg || true
  RELEASING=0
}

on_signal() {
  echo "Received ${1}; stopping the install before exit" >&2
  release_after_failure "$CURRENT_PGID" || true
  exit 143
}
trap 'on_signal TERM' TERM
trap 'on_signal INT' INT

# Run one command in a new session and stream its output.
# Return 124 if it goes silent for STALL_SECONDS (hung apt or download).
# On any failure, reap the session and lock holders before returning.
run_attempt() {
  local log pid state size last now silent_since status
  local -a tee_cmd
  log=$(mktemp)
  if command -v stdbuf >/dev/null 2>&1; then
    tee_cmd=(stdbuf -oL -eL tee -a "$log")
  else
    tee_cmd=(tee -a "$log")
  fi
  setsid "$@" > >("${tee_cmd[@]}") 2>&1 &
  pid=$!
  CURRENT_PGID=$pid
  last=0
  silent_since=$(date +%s)
  while true; do
    state=$(ps -o stat= -p "$pid" 2>/dev/null || true)
    state=${state//[[:space:]]/}
    if [[ -z "$state" || "$state" == Z* ]]; then
      break
    fi
    size=$(stat -c%s "$log" 2>/dev/null || echo 0)
    now=$(date +%s)
    if [[ "$size" != "$last" ]]; then
      last=$size
      silent_since=$now
    elif ((now - silent_since >= STALL_SECONDS)); then
      echo "No install output for ${STALL_SECONDS}s; killing session ${pid}: $*" >&2
      release_after_failure "$pid"
      wait "$pid" 2>/dev/null || true
      rm -f "$log"
      return 124
    fi
    sleep 2
  done

  status=0
  wait "$pid" || status=$?
  CURRENT_PGID=""
  rm -f "$log"
  if [[ "$status" -ne 0 ]]; then
    release_after_failure "$pid"
  fi
  return "$status"
}

retry() {
  local label=$1
  shift
  local attempt backoff status
  for ((attempt = 1; attempt <= MAX_ATTEMPTS; attempt++)); do
    echo "=== ${label} attempt ${attempt}/${MAX_ATTEMPTS} ==="
    if ! wait_for_apt_locks; then
      echo "${label} cannot start; apt/dpkg locks stayed busy" >&2
      return 1
    fi
    status=0
    run_attempt "$@" || status=$?
    if [[ "$status" -eq 0 ]]; then
      if wait_for_apt_locks; then
        echo "${label} succeeded on attempt ${attempt}"
        return 0
      fi
      echo "${label} exited 0 but apt/dpkg locks stayed busy" >&2
      release_after_failure ""
    else
      echo "${label} attempt ${attempt} failed (exit ${status})"
    fi
    if ((attempt < MAX_ATTEMPTS)); then
      backoff=$((attempt * BACKOFF_BASE))
      echo "Waiting ${backoff}s before retrying ${label}"
      sleep "$backoff"
    fi
  done
  echo "${label} failed after ${MAX_ATTEMPTS} attempts" >&2
  return 1
}

main() {
  if [[ $# -lt 1 ]]; then
    echo "usage: install-playwright-browsers.sh <browser>..." >&2
    exit 2
  fi

  if [[ -z "${PLAYWRIGHT_LOCK_FILES:-}" ]]; then
    drop_broken_microsoft_apt
    configure_apt_lock_timeout
  fi

  retry "Playwright OS dependencies" npx playwright install-deps "$@"
  retry "Playwright browsers" npx playwright install "$@"
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main "$@"
fi
