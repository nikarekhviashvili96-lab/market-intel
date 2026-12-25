#!/usr/bin/env bash
# The commit's fast lint + unit check (owner, 2026-11-29: a commit under 60 s; the full `lint` and `unit` gates run in
# CI on every PR and push to main). Only the files this commit stages are checked:
#   - Python in ingest/ or tests/: those files compile, then pytest (the whole suite takes about a second);
#   - site code in web/ (.ts .tsx .js .mjs): ESLint on those files, then `vitest related` (the tests that import them).
# tsc and the full ESLint/Vitest runs are CI's. It reads the working-tree copy of each staged file.
# Exit 0 = pass (also when nothing checkable is staged), 1 = a check failed, 2 = a tool is missing.
set -uo pipefail
root="$(git rev-parse --show-toplevel)" || exit 2
cd "$root" || exit 2

py_files=()
web_files=()
while IFS= read -r f; do
  [ -f "$f" ] || continue
  case "$f" in
    ingest/*.py|tests/*.py) py_files+=("$f") ;;
    web/node_modules/*) ;;
    web/*.ts|web/*.tsx|web/*.js|web/*.mjs) web_files+=("${f#web/}") ;;
  esac
done < <(git diff --cached --name-only --diff-filter=ACMR)

rc=0
if [ "${#py_files[@]}" -gt 0 ]; then
  py="$(bash scripts/venv_python.sh)" || exit 2
  "$py" -m py_compile "${py_files[@]}" || rc=1
  "$py" -m pytest -q -x --no-header -p no:cacheprovider >/dev/null 2>&1 || { "$py" -m pytest -q -x -p no:cacheprovider; rc=1; }
  [ "$rc" -eq 0 ] && echo "pre-commit: python ok (${#py_files[@]} file(s), pytest)"
fi
if [ "${#web_files[@]}" -gt 0 ]; then
  if [ ! -d web/node_modules ]; then
    echo "pre-commit: web/node_modules missing: run 'npm --prefix web ci'" >&2
    exit 2
  fi
  (cd web && ./node_modules/.bin/eslint --no-warn-ignored "${web_files[@]}") || rc=1
  # At most two test workers (owner, 2026-12-25, D-130): with little free memory more workers time out before
  # they start. The same tests run; only how many at a time changes.
  (cd web && ./node_modules/.bin/vitest related --run --passWithNoTests --maxWorkers=2 "${web_files[@]}" >/dev/null 2>&1) \
    || { (cd web && ./node_modules/.bin/vitest related --run --passWithNoTests --maxWorkers=2 "${web_files[@]}"); rc=1; }
  [ "$rc" -eq 0 ] && echo "pre-commit: web ok (${#web_files[@]} file(s), eslint, vitest related)"
fi
exit "$rc"
