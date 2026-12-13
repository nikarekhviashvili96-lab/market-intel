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
# the limit only stops a run that hangs (a full run takes a few minutes); gate.py's own limit is 1800 s
timeout 1500 npm run --silent e2e
