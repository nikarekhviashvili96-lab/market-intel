#!/usr/bin/env bash
# The `e2e` gate (PLAN-0001 T8): Playwright's Chromium checks of the production build against the fake Supabase in
# web/e2e/fake-supabase.ts — never the live project. The browser itself comes from scripts/setup_web.sh --browsers.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root/web"
if [ ! -d node_modules/@playwright/test ]; then
  echo "e2e: web/node_modules missing: run 'npm --prefix web ci'" >&2
  exit 2
fi
npm run --silent e2e
