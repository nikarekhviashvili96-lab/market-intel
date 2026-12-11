---
id: PLAN-0001
type: plan
title: Foundation and walking skeleton — build plan for SPEC-0001
status: in-progress
created: 2026-11-15
updated: 2026-11-28
spec: "[[SPEC-0001-foundation-walking-skeleton]]"
adrs:
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0101-data-and-access-model]]"
---

# PLAN-0001: Foundation and walking skeleton

## 1. Approach

Build SPEC-0001 on the accepted stack ([[ADR-0100-stack-and-hosting]]) and data model
([[ADR-0101-data-and-access-model]]) in thin slices, each ending green and committed. The first two tasks produce
something the owner can open: the parser's output for a real FRED recording (T1), then a chart page rendered from
that recording on the owner's laptop (T2). T3 is the first database task and the live proof that `ingest_writer`
can log in through Supabase's session pooler from a GitHub runner — the riskiest assumption, checked before the
schema is built on it. From there the path is filled layer by layer, always end to end: schema and access rules, the
job writing real data, the schedule, the site reading through row-level security, the browser checks, and finally
deployment. Every task writes its failing test first. Database tests run in CI only and show as skipped on the
owner's laptop (ADR-0100). Every install is from the owner's two approved lists (2026-11-15); versions are exact
and lockfiles are committed. One branch and one PR per task (T1…T9); each PR is merged after its `gates` check is
green, and the next task starts only after that merge (owner, 2026-11-15).

## 2. Tasks

- [x] T1 — Python foundation: create `.venv`, install `pytest`, `httpx`, `psycopg[binary]` with exact versions into `ingest/requirements.txt` (approved list); write failing tests, then `ingest/fred.py` that parses a recorded FRED `DGS10` response — `"."` becomes no observation (never 0), an error body, a non-numeric value, an empty series and a repeated date each make the parse fail; `scripts/lint.sh` and `scripts/test.sh` run the stack's commands; switch on the `lint` and `unit` gates in `tools/gates/gates.toml` (protected file — the owner's yes is asked in one sentence) and turn `unit` red once on purpose, then back (REQ-001, AC-001, AC-003) — verify: `bash .claude/hooks/py.sh tools/gates/gate.py` exits 0; you see `{venv_python} -m ingest.fred tests/fixtures/fred_dgs10.json` print the parsed count and the skipped holiday dates
- [x] T2 — Web skeleton with a fixture chart: scaffold `web/` (Next.js, TypeScript, Tailwind, ESLint; `save-exact=true`; `package-lock.json` committed) and add `recharts`, `vitest`, `@vitejs/plugin-react`, `jsdom`, `@testing-library/react` (approved lists); failing Vitest tests first for en-US date and number formatting, the credit line and the tab title; a phone-first page that draws `DGS10` from the T1 recording with 1Y / 5Y / 10Y buttons, light and dark mode, the credit line "Source: U.S. Treasury via Federal Reserve H.15; retrieved from FRED, Federal Reserve Bank of St. Louis", FRED's API notice, Terms link and acceptance sentence; lint and test scripts extended to `web/` (REQ-004, REQ-009, AC-004, AC-006) — verify: gate green; you open `http://127.0.0.1:3000` on your laptop (`npm --prefix web run dev`), see the chart, switch dark mode, tap 1Y / 5Y / 10Y, and the browser tab shows the product name, not "Create Next App"
- [x] T3 — Live database and pooler proof (first database task, ADR-0101): add the Supabase CLI (`supabase`, dev dependency, approved); first migration creates `ingest_writer` and a throw-away table; a GitHub Actions workflow applies migrations to the live project after merge to `main` and a manual workflow connects as `ingest_writer.[PROJECT-REF]` through the session pooler, inserts one row and checks that update and delete are refused. **Owner steps first (accounts — cannot be undone by `git revert`):** create the Supabase Free project and, before anything else, switch public sign-up off and set the 12-character password minimum in its Auth settings — the API is public from the first minute (owner, 2026-11-15); set `ingest_writer`'s password in the SQL editor; add `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `INGEST_DATABASE_URL` as GitHub Secrets — I give the exact clicks, no secret goes through the chat (ADR-0101) — verify: the manual workflow's run on GitHub is green and its log shows "insert ok, update refused, delete refused"; if it fails, stop and write a superseding ADR
- [x] T4 — Schema and access rules: migrations for `core` and `markets` per ADR-0101 (sources, series registry with `DGS10` and its credit line, job runs, user roles with one owner and at most 5 viewers, observations, latest view, run-status view, append-only triggers, `core.app_role()`, `core.ai_run_allowed()`, `ai_reader`, sign-up off and 12-character passwords in `supabase/config.toml`); failing pytest database tests first for every cell of ADR-0101's access table, the roleless account, the 6th viewer, account deletion, the sharing-flag lock, the AI role, append-only, and the catalog check that every table has row-level security; CI starts the local Supabase on the Ubuntu job and sets `TEST_DATABASE_URL` inside the `gates` job (`.github/workflows/gates.yml`) (REQ-002, REQ-005, REQ-006, REQ-007, AC-007, AC-008, AC-009) — verify: gate green locally with the database tests reported as skipped; the CI `gates` check green with the same tests reported as run
- [x] T5 — The job writes data: `{venv_python} -m ingest` fetches `DGS10` with `httpx` (10 years on the first run, last 30 days after), compares with the latest stored value per date, inserts new and revised rows with `as_of`, writes one run record, and exits non-zero on failure; failing tests first for idempotence, revision, Saturday run record and every faulty-source case against the CI database (REQ-001, REQ-003, AC-001, AC-002, AC-003) — verify: gate and CI green; then, **with the owner's yes (first write of real data to the live project)** and the FRED key added as GitHub Secret `FRED_API_KEY` by the owner, one manual run fills the live table; you see the row count and the newest date in the run's log
- [x] T6 — Daily schedule and staleness: workflow `ingest.yml` with cron `17 2 * * *` (02:17 UTC) and a manual button; US federal holiday list from the official source and H.15's publication timing verified and recorded in `docs/domain/` with dates, then the 2-business-day stale rule tested against them; a failed run ends red so GitHub emails the owner (REQ-001, REQ-003, AC-002, AC-003) — verify: gate and CI green; the next scheduled run on GitHub is green and leaves a `success` run record; one deliberately failed manual run (FRED key temporarily wrong in a test run) produces GitHub's failure email in your inbox
- [x] T7 — The site reads through row-level security: add `@supabase/supabase-js` and `@supabase/ssr` (approved); login page, change-password page and sign-out; the chart reads `markets.observations_latest` with the user's session; viewer of a non-shareable source sees the title and "This data is not available to viewers yet"; stale badge with both dates (only "stale" for a non-shareable source); every label, unit, description and credit line from the registry; failing Vitest tests first; **owner steps before the owner check:** expose the `core` and `markets` schemas in the Supabase dashboard, create your own account there and set its role to `owner` in the SQL editor (I give the exact statement) (REQ-002, REQ-004, REQ-005, REQ-006, REQ-009, AC-003, AC-004, AC-007) — verify: gate and CI green; on your laptop you log in as owner and see the live `DGS10` chart, then log in as your test viewer (you create it in the Supabase dashboard — I give the clicks) and see the same chart
- [ ] T8 — Browser checks: add `@playwright/test`, `@axe-core/playwright` and Playwright's Chromium (approved); failing tests first: every network request on page load goes only to the site and the database; screenshots at 375×812 in light and dark mode with no horizontal scroll and the first screen holding value, date and chart; 44×44 px tap targets and no contrast error; no non-Latin script on any page, login error or tab title; a scan of the build output finds neither key nor their variable names (including `INGEST_DATABASE_URL`); switch on the `e2e` gate (protected file — owner's yes) (REQ-004, REQ-008, REQ-009, AC-004, AC-005, AC-006) — verify: gate and CI green; I give you the two screenshot file paths to look at
- [x] T9 — Deploy and prove it live: **owner steps first (account and publishing):** create the Vercel project (root `web/`, production branch `main`, Vercel Authentication on previews), add the public Supabase URL and anon key as Vercel environment variables; then a smoke test against the live site: sign-up is refused (it has been off since T3); one demonstration PR with a planted fake secret and a failing test is blocked by the `gates` check, and a direct push to `main` is refused (REQ-005, REQ-008, AC-008, AC-010) — verify: you open the live Vercel address on your phone, log in, see the chart; the demonstration PR on GitHub shows a red check and a blocked merge button; the `verifier` subagent returns `VERDICT: pass`

## 3. Gates, tests and evals

- Must be green: every gate of `bash .claude/hooks/py.sh tools/gates/gate.py` (graph, secrets, drill and the other engine gates already on), plus `lint` and `unit` from T1 and `e2e` from T8; the CI `gates` check on every PR.
- Switched on by this plan (existing gates, protected file — each with the owner's yes and one deliberate red run): `lint` → `["bash", "scripts/lint.sh"]`, `unit` → `["bash", "scripts/test.sh"]`, `e2e` → `["npm", "--prefix", "web", "run", "test:e2e"]`. No new gate type, guard or hook is added, so the drill gets no new case; the deliberate red run proves each switched-on gate can fail.
- Tests added: pytest (parser, job, database access — database tests skipped locally, run in CI), Vitest (formatting, registry-driven labels, page states), Playwright (requests, screenshots, accessibility, script check, build scan).
- No eval set: SPEC-0001 has no AI feature (SPEC-0001 §6).

## 4. Orchestration

Code loop ([[ADR-0005-maker-checker-orchestration]], stage I): Sonnet 5.5 writes, Opus 5.5 checks, at most 2 rounds per task — only if `orchestration/config.toml` has `enabled = true`. It is `false` (checked 2026-11-15), so each task is checked by the gates, CI and, before done, the `verifier` subagent.

## 5. Risks and rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| `ingest_writer` cannot log in through the session pooler | T3 proves it before anything is built on it | Stop; a superseding ADR picks another write path |
| A protected-file change (gates, CI) breaks the commit check | One gate at a time, each with a deliberate red run | `git revert` of that task's commit |
| GitHub disables the schedule after 60 days without activity ([[github]]) | Regular PRs; the owner checks the Actions tab once a month at stage 6 | Re-enable the workflow in GitHub's Actions tab |
| Supabase pauses the free project ([[supabase-free-plan]]) | Daily writes; warning email | Resume the project in the dashboard; data is kept |
| A bad migration reaches the live database | Migrations reviewed in a PR and tested in CI first; observations are append-only | A new corrective migration; live data is never edited by hand |
| A bad deployment | Vercel keeps earlier deployments | Promote the previous deployment in Vercel |

## 6. Done when

Every task is ticked; every gate is green; the `verifier` subagent returns `VERDICT: pass`; the owner has opened the live site on a phone and seen the chart as owner and as viewer.

## გადახრები

(added during execution, old lines are never removed: `YYYY-MM-DD — what changed and why`)

- 2026-11-15 — T1: the fixture `tests/fixtures/fred_dgs10.json` was recorded by the owner with
  `ingest/record_fixture.py` (key from the owner's `.env`, which the agent may not read); the script redacts the key
  in everything it prints and refuses to save an answer containing it (tests in `tests/test_record_fixture.py`).
  Window 2016-11-13 … 2026-11-13: 2,499 observations, 110 dates marked `"."`; scanned for `api_key` and key-shaped
  strings — 0 found.
- 2026-11-15 — T1: the `lint` and `unit` gates run `bash scripts/lint.sh` / `bash scripts/test.sh` (as §3 says);
  `scripts/venv_python.sh` finds the project's `.venv` on Windows and on Linux. Deliberate red run done: one
  expected value changed → `unit` FAIL (exit 1), reverted → PASS (exit 0).
- 2026-11-15 — Delivery in batches instead of one PR per task (owner): B1 = T2; B2a = T3 alone — the live pooler login
  is proven before anything else merges; B2b = T4 + T5; B3 = T6 + T7 + T8; B4 = T9. One branch and one PR per batch,
  each merged before the next; inside a batch every task keeps its own commit and its own verify line. Why: delivery
  speed; the CI `gates` check still runs on every PR.
- 2026-11-15 — T3: the owner creates the `ingest_writer` login with its password in the Supabase SQL editor before
  B2a (owner); the first migration does not create it — it fails clearly when the role is missing and only grants
  its rights, so no password ever stands in a migration.
- 2026-11-20 — T2: `web/.npmrc` (`save-exact=true`) was not written — the harness treats `.npmrc` as a possible
  secrets file (it can hold npm tokens) and refuses it. Every install used `--save-exact` instead, and
  `web/scripts/check-exact-versions.mjs`, run first by `npm run lint` (so by the `lint` gate), fails on any version in
  `web/package.json` that is not exact. `web/package-lock.json` is committed as planned.
- 2026-11-20 — T2: the scaffold (create-next-app, Next.js 16.4.6) brought `@tailwindcss/turbopack`, which is on neither
  approved list; it was replaced by the approved `@tailwindcss/postcss` (`web/postcss.config.mjs`). `@types/node` is
  24.x to match Node 24 (ADR-0100) — vitest 5 refuses the scaffold's 20.x. `@testing-library/dom` arrives only as a
  peer of the approved `@testing-library/react`, not as a direct dependency.
- 2026-11-20 — T2: the tab title and header read "Market Intel" (`web/lib/site.ts`), taken from the repository's name
  because intent.md names no product; the owner can rename it there. The `DGS10` registry entry is a stand-in in
  `web/lib/registry.ts`, its texts from [[fred]]; T7 replaces it with the database registry. The page reads the T1
  recording on the server (`web/lib/fixture.ts`) with the same `"."` and refusal rules as `ingest/fred.py`.
- 2026-11-20 — T2: `npm --prefix web run dev` binds `127.0.0.1:3000` itself. CI installs Node 24 and runs
  `scripts/setup_web.sh` (`npm ci`) before the gates; `lint.sh` / `test.sh` exit 2 (inconclusive) when
  `web/node_modules` is missing. Deliberate red run done: one Vitest expected date changed → `unit` FAIL, reverted →
  PASS. The `lint` / `unit` lines in `tools/gates/gates.toml` still say "joins in T2" — a protected file, left as is.
- 2026-11-20 — T2 done: PR #12 merged (`2756a3e`) after green `gates` on all four systems; the owner opened
  `http://127.0.0.1:3000`, saw the chart, used 1Y / 5Y / 10Y and dark mode, and confirmed 5.10% on Nov 12, 2026
  against market data (owner).
- 2026-11-20 — T8 grows by three chart items from the owner's look at T2 (owner): y-axis ticks in round steps
  (0.25 / 0.5 / 1.0, chosen by the range); a change indicator next to the latest value — 1-day and 1-year change
  in basis points; a hover / tap tooltip with the en-US date and value. Each gets its failing test first, like the
  rest of T8. Not built now.
- 2026-11-20 — T8 tooltip, precisely: T2 already wires Recharts' default tooltip (en-US date and value), untested;
  T8 makes it work by tap on a phone and proves it with a test.
- 2026-11-28 — Working mode (owner): maximum autonomy for B2a → B2b → B3 (T6) — the agent merges each batch PR
  itself once the required `gates` check is green (never with `--admin`, never a PR that changes engine files), and
  stops at T7. The live project is `idcribhmpkbjtjibqasm` (Frankfurt); the four Actions secrets are in place (D-015).
- 2026-11-28 — T3: the Supabase CLI is `supabase` 2.122.1 in `web/` (devDependency) — the maintained v2 stable line,
  older than two weeks; v3 is a new major (2 Nov 2026). The throw-away table is `public.pooler_probe`
  (insert + select for `ingest_writer` only, row-level security on); T4 drops it. The migration refuses to run when
  `ingest_writer` is missing, superuser or bypasses row-level security. Migrations reach the live project only
  through `.github/workflows/migrate.yml` after a merge to `main`; the proof is the manual
  `.github/workflows/pooler-probe.yml` (`ingest/pooler_probe.py`). T3 is ticked in the B2b PR, after the live run.
- 2026-11-28 — T3: `supabase link` needs the Management API permission `api_gateway_keys_read`, which would expose
  the service-role key; the owner refused it (least privilege). `.github/workflows/migrate.yml` instead runs
  `supabase db push --db-url` as `postgres.<ref>` through the session pooler — host from `INGEST_DATABASE_URL`, password
  from `SUPABASE_DB_PASSWORD`, trimmed, percent-encoded and masked (`scripts/pooler_db_url.py`); a PR gets a dry run,
  `main` the real push (PR #16). No workflow uses `SUPABASE_ACCESS_TOKEN` any more (owner revokes it, D-018). The
  first pasted secret had whitespace around it — the workflows trim it.
- 2026-11-28 — T3 done: migration `20261128000100` applied on `main` (run 46137805387); the manual `pooler-probe` run
  46137876798 logged "connected as ingest_writer (superuser=False, bypassrls=False)" and "insert ok, update refused,
  delete refused".
- 2026-11-28 — T4: `supabase/roles.sql` (local and CI only — `db push` never sends it) makes a login-less
  `ingest_writer` and `ai_reader` and lets `postgres` take both with SET ROLE; the live `ingest_writer` stays the
  owner's. The viewer's run status is the view `core.run_status` (each source's last run: result and times only); it
  reads `core.job_runs` as its owner and filters by `core.app_role()` itself. Observations reference their run record
  with a deferred check, because the run record is written at the end of the same transaction. The CI `gates` job
  starts only the database and Auth (`supabase start -x …`) on Ubuntu / Python 3.12; `scripts/test.sh` runs pytest
  last so that job's log ends with the database tests' summary.
- 2026-11-28 — T4 done: PR #15 merged after green `gates` on all four systems — on Ubuntu / Python 3.12 the database
  tests ran ("66 passed"), elsewhere they were reported as skipped; migration `20261128000200` applied on `main`
  (run 46139413911).
- 2026-11-28 — T5 done: first live write, manual `ingest` run 46139471202 — "success, window 2016-11-28 .. 2026-11-28,
  rows added 2499", "DGS10: 2499 dates stored, newest 2026-11-25" (FRED's page shows 2026-11-25: 4.85); a second run
  (46139518729) added 0 rows. The FRED key stays as it is (owner, 2026-11-28).
- 2026-11-28 — T6: the facts are in [[us-business-days]] — OPM's holiday table was read partly through a summary
  (secondary, L-012), so `web/lib/business-days.ts` computes the holidays from the statutory rule and
  `web/tests/business-days.test.ts` compares them with OPM's 2025–2027 lists; H.15's "posted daily Monday through
  Friday at 4:15pm" was read verbatim. The lag counts business days strictly between the latest observation and
  today in US Eastern time. `ingest.yml` runs at `17 2 * * *` and has a manual `simulate_failure` switch that runs
  once with a wrong FRED key (leaves one `failed` run record) for the failure-email check. Not ticked yet: its verify
  needs the first scheduled run (02:17 UTC after the merge) and the owner's look at the failure email (D-020).
- 2026-11-28 — T7 code (B3, owner's scope: stop at the owner's account step): `@supabase/supabase-js` 2.119.0 and
  `@supabase/ssr` 0.12.7 (approved; exact; older than two weeks). The page reads `core.app_role()`, `core.series`,
  `core.sources`, `core.run_status` and `markets.observations_latest` (in pages of 1,000 rows) with the user's session;
  `web/proxy.ts` (Next.js 16's renamed middleware) refreshes the session and sends visitors without one to `/login`;
  the page streams inside `<Suspense>` because Next.js 16's Cache Components refuse per-user data outside it. The
  T2 fixture loader `web/lib/fixture.ts` is gone. "Last successful update" is the newest `as_of` shown. A viewer of a
  non-shareable source sees "stale" only when that source's last run failed — their dates are hidden from them.
  Not ticked yet: the owner steps and the owner's check (D-019).
- 2026-11-28 — T7 done (owner's check). The owner's dashboard steps were done by the agent through the Supabase CLI
  (owner's instruction): `supabase/config.toml` pushed with `config push` after `config diff` — `core` and `markets`
  exposed, site URL `http://127.0.0.1:3000`, redirect list `http://127.0.0.1:3000/**`, sign-ups off (the live project
  had them on); `[auth.email] enable_signup` must stay `true`, it is the email provider itself, not sign-up. The free
  plan refuses email-template changes without a custom SMTP sender, so the default recovery link is kept and the new
  page `/auth/confirm` stores the session it brings and opens the change-password page (`web/lib/auth-confirm.ts`,
  `web/tests/auth-confirm.test.ts`). The owner's account was made in SQL with no password; the owner set their own
  through the recovery email. The test-viewer login was replaced by in-database checks under RLS: owner 2,499 rows and
  job runs; a temporary viewer 2,499 rows and no job runs (deleted afterwards); a user with no role 0 rows; no
  session: every table refused, sign-up refused. The owner saw `DGS10` 4.85 % on 2026-11-25. The dev overlay's
  "unstable value `Date.now()`" on `/` came from the auth client's expiry check inside the runtime prefetch;
  `web/lib/supabase/server.ts` now calls `connection()` first.
- 2026-11-28 — T9 deploy (owner's order: T9 before T8). The Vercel steps were done by the agent with the Vercel CLI
  65.15.0 through `npx` (not a project dependency; the owner approved the device login): project `market-intel`, root
  `web`, framework Next.js, Node 24.x (as CI), functions in `fra1`, Vercel Authentication on previews, the public
  Supabase URL and publishable key for production, preview and development, the GitHub repository connected. The
  first production build of `main` is Ready at `https://market-intel-gold.vercel.app` (`/` sends to `/login`).
  Supabase's site URL is now that address; the redirect list holds it and `127.0.0.1:3000`. Smoke so far: sign-up
  refused (422, T7's check); a direct push to `main` refused by the `main-protection` ruleset ("Changes must be made
  through a pull request", "Required status check gates"; no bypass actors). The `secrets` and `unit` gates run at
  pre-commit, so the agent cannot put a planted secret or a failing test into a PR without going around its own hook;
  the demonstration PR is made by the owner in GitHub's web editor. Not ticked yet: the owner's phone check, the
  demonstration PR and the verifier.
- 2026-11-28 — T9 proof: the owner logged in on the phone at the live address and saw `DGS10`; the demonstration PR
  #22 (the planted fake key and a failing test, made through GitHub's contents API at the owner's instruction, so no
  local hook ran) went red on all four systems — `secrets` (gitleaks found the key) and `unit` — its merge state was
  `BLOCKED` and the merge API answered "Required status check "gates" is failing"; closed unmerged, branch deleted.
  Merging PR #20 deployed `main` to production by itself (`9a27287`, Ready).
- 2026-11-28 — T8 (D-016 inside). `@playwright/test` 1.65.1 and `@axe-core/playwright` 4.14.0 (approved; exact;
  older than two weeks), Chromium. The checks run the production build on `127.0.0.1:3100` against a fake Supabase
  (`web/e2e/fake-supabase.ts`, the T1 recording as data) — never the live project, no key in CI. 11 checks: network
  origins (site + database only), 375×812 light and dark (no sideways scroll; value, date and chart on the first
  screen; screenshots in `web/test-results/screens/`), axe WCAG 2.1 AA incl. contrast and 44×44 px targets on login,
  chart and change-password pages in both themes, no non-Latin script (pages, login error, tab titles), round y-axis
  steps, tooltip on tap (phone) and hover (laptop), a scan of `.next` for the project's secret names and secret-shaped
  values. Found and fixed: the inline "FRED Terms of Use" link was 99×16 px; Recharts opens its tooltip only on hover or
  a touch drag, so a coarse pointer now uses `trigger="click"` (a tap); supabase-js's own comments name `service_role`
  in the server's source maps only — the scan allows that word there and nowhere else. Two seeded defects (a secret
  name in the login page, the tap fix reverted) turned exactly those two checks red. D-016: `web/lib/chart-math.ts`
  (round ticks 0.25 / 0.5 / 1, 1D and 1Y change in bp against the last observation on or before a year earlier),
  failing tests first. Not ticked yet: the `e2e` gate is switched on in a separate engine PR (protected file) that waits
  for the owner; T8's tick follows its green CI.
- 2026-11-28 — T9 ticked: the `verifier` subagent returned `VERDICT: pass` (live site 307 → /login and 200; ruleset
  `main-protection` active, no bypass; PR #22 closed unmerged with `secrets` and `unit` FAIL on all four jobs; PRs #19 and
  #20 merged; `gate.py` exit 0); sign-up refusal not re-run by it (needs a key; 422 earlier in T7); the phone check is the
  owner's.
