---
id: proposals
type: memory
title: წინადადებები — რას სჭირდება მფლობელის გადაწყვეტილება
status: living
---

# წინადადებები (prospective memory)

აგენტი აქ წერს იდეებს, რომლებსაც მფლობელის გადაწყვეტილება სჭირდება: ახალი skill, gate, ADR, ინსტრუმენტის დაყენება, პროცესის ცვლილება. **არაფერი სრულდება თანხმობამდე.** პასუხი ჩვეულებრივად: „P-001 — კი" ან „არა".

ქვემოთ მოცემული წინადადებები ძრავასთან ერთად მოვიდა: ეს ის შესაძლებლობებია, რომლებიც ძრავში ჩადებულია, მაგრამ ჩართვამდე შენს გადაწყვეტილებას ელოდება.

## ღია

- [ ] **P-001** ორკესტრაციის ჩართვა პირველი სპეციფიკაციის დამტკიცებისას (`orchestration/config.toml` → `enabled = true`). წინაპირობა: I ეტაპის კოდი (მხოლოდ Claude-ის მოდელები) ჯერ დასაწერია — დღეს `config.toml`-ში წინა ვერსიაა (Fable ↔ ChatGPT Astra, Opus ↔ ChatGPT Sol), რომელსაც Codex CLI და ChatGPT-ის ანგარიში სჭირდება — [[ADR-0005-maker-checker-orchestration]]
- [ ] **P-002** დონე 1 კარიბჭეები (`ruff` + `pytest`) სტეკის ADR-თან ერთად — საჭიროა `ruff`-ის დაყენება — [[ADR-0006-deterministic-gates-and-evals]]
- [ ] **P-003** GitHub remote + CI: კარიბჭეები ღრუბელშიც, ყოველ push-სა და PR-ზე (GitHub Actions) — [[ADR-0006-deterministic-gates-and-evals]]
- [ ] **P-004** დისპეჩერის ჩართვა (`[decision] enabled = true`): წინაპირობა — `orchestration/decide.py` ჯერ დასაწერია, მერე კალიბრაცია (~30 ნიმუში დავალება) და `OPENROUTER_API_KEY` `.env`-ში — [[ADR-0009-decision-model-dispatcher]]
- [ ] **P-005** Haiku 5.5-ის ქართულის და კითხვა-შეჯამების ხარისხის გაზომვა, სანამ ის ასეთ საქმეს აიღებს: 10–20 დავალება ცნობილი პასუხით, Haiku vs Sonnet, სიზუსტე და ფასი — [[evals/README]], [[LESSONS]] L-006
- [ ] **P-006** შეტყობინება, როცა ნებართვის მოთხოვნა გელოდება: Claude Code-ის `Notification` hook-ი (ეშვება, როცა აგენტს შენი ნებართვა სჭირდება) გამოგიგზავნის Windows-ის შეტყობინებას ან Telegram-ს — საათზე გრძელი მოლოდინი ქეშს აცივებს — [[ADR-0010-prompt-cache-and-cost]]
- [ ] **P-007** gate.py-მ drill-ის დაწყებისას ერთი პროგრესის ხაზი დაბეჭდოს, რადგან ~5 წუთი ჩუმად მუშაობა გაჭედვას ჰგავს _(ავტო, [[EP-2026-11-14-d9d82856]] — მფლობელის გადასაწყვეტი)_
- [x] **P-008** main-ის დაცვა GitHub ruleset-ით (restrict deletions, block force pushes, require PR, require status check `gates`) _(ავტო, [[EP-2026-11-14-d9d82856]] — მფლობელის გადასაწყვეტი)_ — გაკეთდა 2026-11-14: მფლობელმა შექმნა ruleset `main-protection` ([[EP-2026-11-14-97f500f5]])
- [ ] **P-009** guard-ის 20 წამიანი timeout დატვირთულ მანქანაზე (ფონზე მიმდინარე drill) ყოველ Edit/Bash-ს ბლოკავს (`onFailure: block`) — 2026-11-14-ს ზედიზედ 4-ჯერ; ვარიანტი: commit-ის gate ფონზე არ გავუშვათ სხვა სამუშაოსთან ერთად, ან guard-ის timeout გაიზარდოს (harness — მხოლოდ მფლობელის „კი"-თ) — [[ADR-0004-harness-permissions-hooks-guard]], [[EP-2026-11-14-97f500f5]]
- [x] **P-010** Log in the GitHub CLI once (`! gh auth login`, the owner's own step) so the agent can open PRs instead of handing over compare links — four PRs on 2026-11-15 needed the manual step ([[EP-2026-11-15-519db0a3]]) — owner, 2026-11-15: later; then yes the same day — the owner logs in, the agent opens PRs and reads CI, `gh pr merge` asks (`.claude/settings.json`), only the owner merges
- [x] **P-011** The engine's skills (`/spec`, `/approve`, `/session-close`, builder check) still tell the agent to speak and write Georgian; align them with the owner's language rule in `CLAUDE.md` (2026-11-15) — harness change, only with the owner's yes ([[EP-2026-11-15-519db0a3]]) — done 2026-11-15 on the owner's yes: skills, `spec-reviewer` and two rules now point at `CLAUDE.md` → Language; hooks (`episodic.py`, `sentinel.py`, `firstrun.py`) still write Georgian — not in scope (session EP-2026-11-15-876bc843)
- [ ] **P-012** Guard B4 refuses any shell command whose text merely names an env file (e.g. a bookkeeping script that writes an owner step mentioning the site's local env file) — twice on 2026-11-28; let B4's message name the safe route (the Edit tool) so the agent does not retry in the shell; harness change, only with the owner's yes ([[EP-2026-11-28-9c5d3cd4]], L-014)
- [x] **P-013** A wall-clock limit for background subagents: on 2026-12-14 the Phase 6 subagent ran about six hours against a two-hour brief while the orchestrator waited for its notification, and an overnight batch lost its last two phases. Idea: the orchestrator schedules a wake-up at the budget and stops the subagent, or the brief template carries a hard deadline the subagent checks against the clock ([[EP-2026-12-13-d76ac9fd]]). — accepted by the owner 2026-12-15: a hard limit of 90 minutes per background subagent; at the limit the orchestrator stops it, checks what is committed, and finishes the work itself or records it in `tasks/todo.md` and moves on. Done 2026-12-15: the rule is in `CLAUDE.md` → Subagents (loaded into every session). No machine check guards it (L-013: none until the eval suite is on).
- [ ] **P-014** A memory check before a browser run: on the night of 2026-12-15 the computer (15 GB) ran short of
  memory while subagents ran the browser suite; runs took 27 minutes instead of 9, a run was killed, the guard hook
  timed out and timings were unusable. Proposal: `web/scripts/e2e.sh` prints the free memory and refuses to start
  under a floor (say 3 GB) with a plain message, and the night rules tell subagents to run single spec files and
  leave the full suite to CI. Needs the owner's yes (a script change).
- [ ] **P-015** A receipt on a ticked box of an approved plan: on 2026-12-20 the guard (G5) allowed ticking PLAN-0003's T1 but refused adding `✓ date · commit` to the same line, so the receipt went under the deviations heading. Either G5 accepts a receipt appended to a ticked line, or the rule says receipts of plan tasks live under deviations. (a change to `.claude/hooks/guard.py` — the owner's yes)
- [ ] **P-016** An intent change that can be committed before it is approved: on 2026-12-21 reopening `intent.md` as a draft made the `graph` gate fail for all 16 approved specs (CHAIN-SPEC), so the draft could not be committed and lived only in the working folder until `/approve intent`. Proposal: the chain gates accept a draft intent whose previous version was accepted (the approved specs stay valid against that version), or the engine gets an "intent amendment" document type. (a change to `tools/context_graph.py` — the owner's yes)
- [ ] **P-017** A read-only reviewer needs a folder that stays still: on 2026-12-21 the orchestrator switched the checkout's branch while a security reviewer was reading it, and the review came back inconclusive on four files. Proposal: the orchestrator's rule says a reviewer is given a commit and reads from its own worktree (reading needs no `.venv`), or no branch switch while a reviewer runs. (a line in CLAUDE.md's Subagents section — the owner's yes)
- [ ] **P-018** The first-run check knows one spelling of the commit-hook folder: on 2026-12-22 `core.hooksPath` held the folder's full Windows path (`C:\…\market-intel\.githooks`), the commit checks were running, and `.claude/hooks/firstrun.py` still reported at every session start that they do not work, because it compares the text with `.githooks` instead of the folder it resolves to (L-025). Proposal: resolve the configured path against the project folder and compare folders; report only when it points elsewhere. (a change to `.claude/hooks/firstrun.py` and its drill case — the owner's yes; worked around the same day by writing the short spelling, D-104)
<!-- auto: proposals:end -->

## გადაწყვეტილი
