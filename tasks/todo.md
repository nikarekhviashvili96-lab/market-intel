---
id: todo
type: memory
title: დავალებები — რას ვაკეთებ ახლა, რა მოდის შემდეგ, რა გელოდება შენ
status: living
related:
  - "[[plan]]"
  - "[[progress]]"
  - "[[PROPOSALS]]"
---

# დავალებები (tasks/todo.md)

ეს არის აგენტის კონკრეტული სამუშაო სია — ის, რასაც ახლა ვაკეთებ და რასაც შემდეგ გავაკეთებ, ნაბიჯ-ნაბიჯ. [[plan]] დიდი რუკაა (ეტაპები), [[progress]] — სად ვართ, `docs/plans/PLAN-NNNN` — ერთი ფუნქციის დამტკიცებული გეგმა, [[PROPOSALS]] — იდეები, რომლებიც შენს „კის" ელოდება. აქ კი წერია ყოველი დავალება, რომელიც უკვე გადაწყვეტილია და შესასრულებელია. `<!-- auto -->` ბლოკი ყოველ სესიის დაწყებაზე და ყოველი compact-ის შემდეგ ავტომატურად ეწოდება აგენტს, რომ მეხსიერების შეკუმშვის შემდეგაც იცოდეს, რას აკეთებდა.

წესები (`tasks` gate — მანქანური შემოწმება — ამოწმებს 1-ს და 3-ს):

1. ყოველ დავალებას აქვს ნომერი `D-NNN`, რომელიც არასდროს მეორდება; ახალი ნომერი = ამ ფაილში ყველაზე დიდი + 1 (L-011).
2. ფორმა: `- [ ] D-NNN — რა (წყარო) — verify: როგორ გავიგებთ, რომ შესრულდა`. წყარო: შენი მოთხოვნა თარიღით, `PLAN-NNNN T3` ან `P-NNN`. ფუნქციის ამოცანის ტექსტი თავის PLAN-შია — აქ მხოლოდ ბმული და მდგომარეობა.
3. მონიშვნა `[x]` მხოლოდ ქვითრით: ხაზი მთავრდება `✓ YYYY-MM-DD · <commit | მფლობელი | ფაილი>`; commit-ის ნომერი ნამდვილად უნდა არსებობდეს.
4. სამზე მეტი ნაბიჯის სამუშაო ჯერ აქ იწერება; თუ დიდია ან ორაზროვანი — ჯერ შენ გაჩვენებ.
5. რასაც მხოლოდ შენ აკეთებ ან წყვეტ, დგას „შენ გელოდება"-ში, ზუსტი ბრძანებით ან კითხვით.
6. `/session-close` ამ ფაილს ასწორებს: დასრულებულს ქვემოთ გადაიტანს, 14 დღეზე ძველს წაშლის (ისტორია git-სა და ეპიზოდებშია).

<!-- auto: todo-now:start -->
## ახლა

- Stage 4/6 — PLAN-0001: T1–T5 done; T7 and T9's proof done; T8's checks written and green locally — its `e2e` gate waits for the owner's engine PR; T6 waits for D-020.

## შემდეგი

- [ ] D-012 — B3 = PLAN-0001 T6 + T7 + T8: T6 and T7's code merged (PR #17); left: tick T6 after D-020, then T8 (after T9, owner's order) (PLAN-0001 deviations) — verify: their verify lines; PR merged
- [ ] D-016 — in T8: y-axis ticks in round steps (0.25 / 0.5 / 1.0), 1D and 1Y change in bp next to the latest value, hover / tap tooltip with date and value (owner, 2026-11-20; PLAN-0001 deviations) — code and tests done in the T8 PR; left: the owner's look on the phone after it deploys — verify: a failing test first for each, then green; the owner sees all three on the phone
- [ ] D-013 — B4 = PLAN-0001 T9: deployed (`https://market-intel-gold.vercel.app`), direct push refused; left: the owner's phone check and demonstration PR (D-021), then the verifier (PLAN-0001 deviations) — verify: T9's verify line; verifier `VERDICT: pass`
- [ ] D-017 — later chore: eslint 9.39.5 is deprecated (npm warning, 2026-11-20) — move `web/` to a supported ESLint with a matching `eslint-config-next`, after the owner's yes to the install (owner, 2026-11-20) — verify: `npm --prefix web ci` prints no ESLint deprecation; `lint` gate green
<!-- auto: todo-now:end -->

## შენ გელოდება

- [ ] D-018 — revoke two Supabase access tokens (Account → Access Tokens): the old `market-intel-ci` and this session's CLI login token; the `SUPABASE_ACCESS_TOKEN` Actions secret is already deleted (2026-11-28, `gh secret list` shows three names) (owner, 2026-11-28) — verify: the Access Tokens page lists neither
- [ ] D-020 — PLAN-0001 T6 check: GitHub → Actions → ingest → Run workflow, tick "simulate_failure" → GitHub's failure email arrives; after 02:17 UTC the first scheduled run is on the Actions tab (owner, 2026-11-28) — verify: the email arrived; the scheduled run is green

- [ ] D-006 — Claude Code-ის გადატვირთვა: ქვედა ზოლზე „auto mode on" აღარ უნდა ჩანდეს; თუ ჩანს — `Shift+Tab` ან `claude --permission-mode default` — verify: ზოლზე default რეჟიმი
- [ ] D-023 — review and merge the engine PR "switch on the e2e gate" (`tools/gates/gates.toml`) — engine files wait for the owner; T8 is ticked after its CI is green (owner, 2026-11-28) — verify: PR merged by the owner; `e2e` PASS in CI

## დასრულებული

- [x] D-021 — PLAN-0001 T9 owner checks: phone login at the live address (owner: "phone ok"); the demonstration PR #22 made by the agent through the contents API (owner's instruction): `gates` red on four systems, merge blocked, closed ✓ 2026-11-28 · owner
- [x] D-019 — PLAN-0001 T7 owner steps — done by the agent through the Supabase CLI (owner's instruction); the owner set a password through the recovery email and saw `DGS10` 4.85 % on 2026-11-25 ✓ 2026-11-28 · owner
- [x] D-011 — B2b = PLAN-0001 T4 + T5 — PR #15 merged; CI ran 66 database tests; live run 46139471202 stored 2,499 dates, newest 2026-11-25 ✓ 2026-11-28 · cb536e0
- [x] D-010 — B2a = PLAN-0001 T3 — PR #14 merged; migrations over the pooler (PR #16); live probe run 46137876798: "insert ok, update refused, delete refused" ✓ 2026-11-28 · eb3786c
- [x] D-015 — the B2 checklist: project `idcribhmpkbjtjibqasm` (Frankfurt), `ingest_writer`, four Actions secrets (the FRED key kept, no rotation — owner) ✓ 2026-11-28 · owner
- [x] D-008 — B1 = PLAN-0001 T2 — PR #12 merged after green `gates`; the owner checked the page locally ✓ 2026-11-20 · 2756a3e
- [x] D-009 — push `chore/session-close-2026-11-15` and merge its PR (owner, 2026-11-15) — PR #6 merged ✓ 2026-11-15 · 0817545
- [x] D-014 — `gh auth login` in the browser (P-010, the owner's step) ✓ 2026-11-15 · owner

- [x] D-007 — PLAN-0001 T1 on `feat/t1-python-foundation` (PLAN-0001 T1) — PR #8 merged ✓ 2026-11-15 · 86d0e36

- [x] D-003 — intent §5 items for SPEC-0001 decided or verified in the spec and `docs/domain/`; the rest moved to SPEC-0002 ✓ 2026-11-15 · 705f148
- [x] D-004 — `/spec` → SPEC-0001, spec-reviewer two rounds, `/approve spec 0001` ✓ 2026-11-15 · 7700717
- [x] D-005 — PR `feat/intent` merged after green `gates` (PR #3) ✓ 2026-11-15 · c83e57f
- [x] D-001 — `/intent`: იდეა [[intent]]-ის §1-ში, ინტერვიუ, მშენებლის შემოწმება ✓ 2026-11-14 · 4856f3a
- [x] D-002 — მფლობელის იდეა და `/approve intent` ✓ 2026-11-14 · მფლობელი
