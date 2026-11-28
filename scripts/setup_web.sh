#!/usr/bin/env bash
# Installs the site's packages exactly as web/package-lock.json pins them (ADR-0100 "install" step, PLAN-0001 T2).
# One script for CI (.github/workflows/gates.yml), a fresh clone (scripts/fresh_clone_check.sh) and a first setup.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"
npm --prefix web ci --no-audit --no-fund
# --browsers: also Playwright's Chromium for the `e2e` gate (PLAN-0001 T8); --with-deps adds Linux's system libraries
if [ "${1:-}" = "--browsers" ]; then
  if [ "$(uname -s)" = "Linux" ]; then npm --prefix web exec -- playwright install --with-deps chromium
  else npm --prefix web exec -- playwright install chromium; fi
fi
echo "web ready: node $(node --version), npm $(npm --version)"
