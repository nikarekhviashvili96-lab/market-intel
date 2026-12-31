---
id: github
type: domain
title: GitHub — main-protection ruleset and workflow failure notifications
status: living
updated: 2026-11-29
related:
  - "[[SPEC-0001-foundation-walking-skeleton]]"
---

# GitHub

## Ruleset `main-protection` (this repository)

Read 2026-11-15 from GitHub's public REST API without a login
(`GET /repos/nikarekhviashvili96-lab/market-intel/rulesets/27259134` and `.../rules/branches/main`).

- Ruleset `main-protection` (id 27259134), enforcement **active**, target: the default branch (`~DEFAULT_BRANCH`),
  created 2026-11-14.
- Rules: `deletion` (main cannot be deleted), `non_fast_forward` (no force-push), `pull_request` (changes only through
  a PR; 0 required approvals), `required_status_checks` with the check `gates`.
- **Bypass list — not verified by the agent.** GitHub's docs: "the bypass_actors property is only returned if the user
  making the API request has write access to the ruleset" (<https://docs.github.com/en/rest/repos/rules>), and the
  agent's request had no login. The owner states (2026-11-15) that the bypass list is empty, so the rules also apply
  to administrators. Confirmed in practice by AC-010 of [[SPEC-0001-foundation-walking-skeleton]] (a direct push to
  `main` is refused) or by `gh api repos/nikarekhviashvili96-lab/market-intel/rulesets/27259134` once `gh` is logged in.

## Scheduled workflows

Read 2026-11-15.

- Source: <https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows> —
  "The `schedule` event can be delayed during periods of high loads of GitHub Actions workflow runs."; "The shortest
  interval you can run scheduled workflows is once every 5 minutes."; "Scheduled workflows will only run on the
  default branch."; "By default, scheduled workflows run in UTC."
- Source: <https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows> —
  "In a public repository, scheduled workflows are automatically disabled when no repository activity has occurred
  in 60 days."

## IPv6 on GitHub-hosted runners — secondary sources only

Checked 2026-11-15. No official GitHub documentation was found. Community evidence says GitHub-hosted runners have
no reliable IPv6 connectivity:

- actions/runner-images issue #668, <https://github.com/actions/runner-images/issues/668>: IPv6 from Ubuntu runners
  failed while IPv4 worked. Maintainers replied (2020) that they could not support it "due to infrastructure
  constraints".
- actions/runner-images issue #9401, <https://github.com/actions/runner-images/issues/9401>: Windows Server runners
  cannot reach IPv6 hosts.

Consequence: a database reachable only over IPv6 (a Supabase Free direct connection — [[supabase]]) is not reachable
from GitHub-hosted runners. The owner states the same (2026-11-15).

## Notifications for failed workflow runs

Source: <https://docs.github.com/en/actions/concepts/workflows-and-actions/notifications-for-workflow-runs>, read
2026-11-15.

- With email or web notifications for Actions enabled, a user is notified when workflow runs they triggered complete;
  they can choose to be notified only when a run has failed. The page does not say which setting is the default.
- "Notifications for scheduled workflows are sent to the user who initially created the workflow." If another user
  changes the cron syntax, later notifications go to that user; if a disabled scheduled workflow is re-enabled, they
  go to the user who re-enabled it.

## Starting a workflow from the site (workflow_dispatch)

Sources: <https://docs.github.com/en/rest/actions/workflows> and
<https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/control-the-concurrency-of-workflows-and-jobs>,
read 2026-11-29 (used by [[SPEC-0005-portfolio-and-watchlist]]).

- `POST /repos/{owner}/{repo}/actions/workflows/{workflow_id}/dispatches` with `ref` (a branch or tag) and `inputs`;
  "The maximum number of properties is 25"; the answer includes the run's id and URLs. The workflow must declare
  `workflow_dispatch`.
- The REST page names only the classic scope ("personal access tokens (classic) need the repo scope"); the
  fine-grained permission used here — Actions: read and write, this repository only — is the owner's instruction
  (2026-11-29), **not verified** against GitHub's permission table.
- Concurrency: "any existing `pending` job or workflow in the same concurrency group will be canceled and the new
  queued job or workflow will take its place" (the default `queue: single`). So a backfill run must not depend on its
  own input alone: it also backfills every tracked ticker that still has no prices.
- Concurrency, `queue: max` (same page, read 2026-12-31): "`max`: Up to 100 jobs or workflow runs can be `pending` in the
  concurrency group." The Companies workflow uses it, so that the daily check does not take the place of a waiting reading.
