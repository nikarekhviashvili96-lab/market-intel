#!/usr/bin/env bash
# The `e2e` gate (PLAN-0001 T8; switched on 2026-12-13, D-084): the site's browser checks — web/e2e with Playwright's
# Chromium against the production build and the fake Supabase (no project, no key, no network), the page JavaScript
# budget among them (web/e2e/js-budget.spec.ts, SPEC-0016 M-1602). CI and a full `gate.py` run it; a commit does not.
# Exit 0 = every check passed; anything else is a failure — packages or the browser not installed included: a check
# that could not run is never a pass.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root/web"
if [ ! -d node_modules ]; then
  echo "e2e: web/node_modules missing: run 'bash scripts/setup_web.sh --browsers'" >&2
  exit 2
fi
if ! node -e 'const fs = require("node:fs"); const { chromium } = require("@playwright/test"); process.exit(fs.existsSync(chromium.executablePath()) ? 0 : 1)'; then
  echo "e2e: Playwright's Chromium is not installed, so no browser check ran: run 'bash scripts/setup_web.sh --browsers'" >&2
  exit 2
fi
# P-014: a browser run on a computer short of memory takes three times as long, or is killed half-way and leaves
# timings nobody can use (2026-12-15, 2026-12-21). So say how much memory is free, and do not start under a floor:
# a run that could not start is a failure with a plain reason, never a pass. Not in CI (a fresh runner each time);
# E2E_MIN_FREE_MB sets another floor, 0 switches the check off. Where the system does not say, the check is skipped.
if [ -z "${CI:-}" ] && [ -r /proc/meminfo ]; then
  free_kb="$(awk '/^MemAvailable:/ { a = $2 } /^MemFree:/ { f = $2 } END { print (a != "" ? a : f) }' /proc/meminfo)"
  floor_mb="${E2E_MIN_FREE_MB:-1500}"
  case "$free_kb$floor_mb" in
    *[!0-9]* | "") echo "e2e: free memory not read; starting anyway" >&2 ;;
    *)
      free_mb=$((free_kb / 1024))
      echo "e2e: free memory ${free_mb} MB (floor ${floor_mb} MB)" >&2
      if [ "$free_mb" -lt "$floor_mb" ]; then
        echo "e2e: not started: only ${free_mb} MB of memory is free and a full run needs about ${floor_mb} MB. Close other programs or wait for another run to end, or run single files (cd web && npm run --silent e2e -- e2e/<file>.spec.ts); CI runs the full suite on the pull request." >&2
        exit 3
      fi
      ;;
  esac
fi
# the limit only stops a run that hangs (a full run takes a few minutes); gate.py's own limit is 1800 s
# One stream, in the order written: gate.py shows the last 15 lines of the standard output followed by the error
# output, and the test server's error lines (15 and more) pushed the failed checks' own lines (D-086,
# web/e2e/failure-lines.ts) out of sight — the red runs of 2026-12-23 named no check.
#
# Two halves (the owner, 2026-12-29): the whole suite had come to 24 of its 25 minutes, so GitHub's check runs it on two
# machines, E2E_HALF=1/2 on the one and 2/2 on the other (.github/workflows/gates.yml; its last job needs both, and
# tests/test_browser_halves.py holds the pair together). Playwright itself deals the files out, so every check is in
# exactly one half. Without E2E_HALF the whole suite runs, as before; any other value is a failure, never a smaller run.
half=()
case "${E2E_HALF:-}" in
  "") ;;
  1/2 | 2/2) half=(-- "--shard=$E2E_HALF") ;;
  *) echo "e2e: E2E_HALF is '$E2E_HALF'; only 1/2 and 2/2 are known, so no browser check ran" >&2; exit 2 ;;
esac
timeout 1500 npm run --silent e2e ${half[@]+"${half[@]}"} 2>&1
