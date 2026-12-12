#!/usr/bin/env bash
# The `unit` gate (ADR-0100, PLAN-0001): Vitest for the site (web/, since T2), then pytest for the job (database
# tests skip without TEST_DATABASE_URL).
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"
py="$(bash scripts/venv_python.sh)" || exit 2
if [ ! -d web/node_modules ]; then
  echo "unit: web/node_modules missing: run 'npm --prefix web ci'" >&2
  exit 2
fi
npm --prefix web run --silent test
# pytest last, so its summary (database tests run or skipped) is the gate's last line in CI
"$py" -m pytest -q -rfs
