---
id: ADR-0118
type: adr
title: Research — no separate database role (the prepare and store jobs use the ingest role with three narrow rights), and the two sealing keys are made by one reviewed script, not by the owner's hand
status: proposed
date: 2026-12-26
deciders: owner (`/approve`); proposed by Claude
related:
  - "[[ADR-0116-research-reads-the-web-behind-code]]"
  - "[[ADR-0117-research-named-specialists-and-a-skeptical-reviewer]]"
  - "[[ADR-0102-portfolio-records-and-dispatch-token]]"
  - "[[SPEC-0025-research]]"
  - "[[PLAN-0016-research]]"
---

# ADR-0118: Research uses the ingest role, and its two keys are machine-made

## Context

[[ADR-0116-research-reads-the-web-behind-code]] (accepted 2026-12-25) decided, in its sections 2 and 6, three things
that each need the owner's own hand before the first Research run:

1. a new database role `research_writer`, created by the owner with a password in Supabase's SQL editor;
2. a new secret `RESEARCH_DATABASE_URL`, put in from the owner's own terminal;
3. two sealing keys, `RESEARCH_REQUEST_KEY` and `RESEARCH_RESULT_KEY`, "made by one command he runs".

The owner, 2026-12-26: "Research, the role's password and the two keys: I will not do these by hand. This changes my
earlier decision. No separate database role. The prepare and store jobs use the existing ingest_writer and
INGEST_DATABASE_URL. Its rights on the two new tables: read both, insert a report, nothing else. The research job, which
reads the web, still holds no database key. […] The sealing stays as designed. You make the two keys with one script:
machine-made, passed straight into "gh secret set" through a pipe, never printed, never on a command line, never in a
log, a chat or a file that stays; only the public certificate is committed. This is my yes for exactly these two
secrets, RESEARCH_REQUEST_KEY and RESEARCH_RESULT_KEY, and for no other. Have the script reviewed by critic-security
before it runs. If the permission rules refuse it, do not work around them: give me one single command to paste."

An accepted ADR is not edited, so this record replaces the named sentences of ADR-0116 and leaves the rest of it in
force. It carries no `supersedes` line on purpose: that line would mark the whole of ADR-0116 as replaced, and its
reader, its check, its workflow, its limits and its sealing all stay
([[ADR-0117-research-named-specialists-and-a-skeptical-reviewer]] added to it the same way).

## Options considered

- **A. Keep ADR-0116: a separate role and three secrets by the owner's hand.** The narrowest access. Refused by the
  owner on 2026-12-26: three manual steps in two places before anything can run.
- **B. The ingest role with narrow rights on the two tables; the two keys by a reviewed script.** The owner's choice.
  No manual step; what it costs is written under "What gets weaker".
- **C. No sealing keys at all** (pass the request and the result between jobs in the clear). Not chosen and not asked
  for: this repository is public and a run's files can be downloaded by anyone, so the owner's request and the report
  would be public for a day.
- **D. One job instead of three, so that nothing needs sealing.** Not chosen: the machine that reads the web would then
  hold the database key, which the owner's rule forbids ("The researching step holds no database access").

## Decision

### 1. The database: the ingest role, three rights, nothing else

This replaces, in ADR-0116 section 6, the point "The job's database role", the list "New secrets", and in the point
"One migration" the words about `research_writer`; and in section 2's table the secret names of `prepare` and `store`.

- **No role `research_writer` and no secret `RESEARCH_DATABASE_URL`.** Nothing of that name is created anywhere.
- The jobs `prepare` and `store` of `research.yml` hold `INGEST_DATABASE_URL` and connect as `ingest_writer`, the role
  the daily job, the feeds run, the Digest and the newsletter already use.
- **The migration gives `ingest_writer` exactly three rights on the two new tables:** `select` on
  `markets.research_requests`, `select` on `markets.research_reports`, `insert` on `markets.research_reports`. No
  `insert` on requests, no `update`, no `delete`, no `truncate` on either, and no right on any sequence or function
  beyond what the insert itself needs. Row rules stay on for both tables, with a rule for each of the three rights and
  none for anything else. `core.refuse_change()` still refuses update and truncate for everyone.
- The owner's own rights are as in ADR-0116: reads both, inserts requests, may delete his own report and request. No
  viewer rule.
- The migration still stops if `ingest_writer` is a superuser or bypasses row rules. It no longer stops for a missing
  role, because the role exists; if it does not, the grant fails and the migration with it.
- The migration takes the next free number at the time it is merged (whichever of it and PLAN-0015's three merges
  later takes the newer number).

| Job | Secrets it holds (replaces the table's two rows in ADR-0116 section 2) |
|---|---|
| `prepare` | `INGEST_DATABASE_URL`, `RESEARCH_REQUEST_KEY` (seals) |
| `research` | unchanged: `CLAUDE_CODE_OAUTH_TOKEN`; `RESEARCH_REQUEST_KEY` in its first step only. **No database key.** |
| `store` | `INGEST_DATABASE_URL`, `RESEARCH_RESULT_KEY` (the private half) |

### 2. The two sealing keys: one script, reviewed before it runs

This replaces, in ADR-0116 section 2, the words "made by one command he runs". The sealing itself (what is sealed,
with which `openssl` commands, the 3072-bit minimum, files kept one day) is unchanged.

- One script in the repository, `scripts/make_research_keys.sh`, makes both keys on the owner's computer, started by
  the agent in the owner's session:
  - `RESEARCH_REQUEST_KEY`: random bytes from `openssl rand`, written by `openssl` into a pipe whose other end is
    `gh secret set RESEARCH_REQUEST_KEY`.
  - `RESEARCH_RESULT_KEY`: one `openssl` call makes an RSA key of at least 3072 bits and its public certificate
    together; the private key is written into a pipe whose other end is `gh secret set RESEARCH_RESULT_KEY`, and only
    the certificate is written to a file, `ingest/research/result-certificate.crt`, which is committed. (The code of
    ADR-0116 expected the name `result-certificate.pem`; the project's guard treats every `.pem` file as a secret file
    and refuses to read or stage one, so the public certificate takes the ending `.crt` and the code follows.)
- **Where a key may be:** inside `openssl`, inside the pipe, inside `gh`, and from there encrypted in GitHub's secret
  store. **Where it may never be:** a shell variable, a command line or argument, the environment, a file (also a
  temporary one), the screen, a log, the chat, the agent's context, a commit. The script prints only fixed sentences
  and the two secret names, and `gh`'s own error text if `gh` fails (never a key); it runs with tracing off and stops
  at the first failed step.
- The script names the repository itself (with its host), sets exactly these two secrets and can set no other name.
  Running it again replaces both keys and the certificate together. If a run of the script fails midway, a secret may
  already hold a new or unusable value that no longer fits the committed certificate: no Research run starts until the
  script has ended well and the new certificate is merged. In between, a Research run fails closed — its result
  cannot be opened and is refused.
- **critic-security reviews the script before its first run**; a finding of high or critical severity stops the run
  until it is fixed and reviewed again. The review is recorded in PLAN-0016's deviations. (First round, 2026-12-26:
  no critical or high finding, 3 medium and 4 low, all taken — a failure message that could wrongly say the old key
  still stood, two gaps in the script's tests, the host named, `gh`'s debug output switched off.)
- If the project's permission rules or its guard refuse the script, nothing goes around them: the owner gets one
  single command to paste into their own terminal, which starts the same script.
- **The owner's yes covers exactly these two secrets and no other** (owner, 2026-12-26). Any other secret still needs
  the owner's own hand (L-028) or a new yes.

### 3. What does not change

Everything else of ADR-0116 and all of ADR-0117: the machine that reads the web holds no database key and no secret
beyond the model's token and, in its first step only, the request key; the sealing; the reader and its address rules;
the check by code before anything is stored; `permissions`, `cache-mode: none`, no re-runs; the limits; the reused
`CLAUDE_CODE_OAUTH_TOKEN` and `GITHUB_DISPATCH_TOKEN`; reports kept until the owner deletes them.

## What gets weaker

Said plainly, because the owner asked for it:

1. **A broken Research job can now reach everything the daily job writes.** Under ADR-0116 the two Research jobs that
   touch the database held a key good for two tables only. Now `prepare` and `store` hold the key of `ingest_writer`,
   which writes prices, news, the Digest, newsletter issues and every other table the daily jobs fill. The same key
   also reads what the daily job reads — including the list of symbols the owner holds or watches (the names, not the
   amounts) — and may change or delete stored Digests and delete stored news sentiment. `store` is the
   job that opens the file produced on the machine that read the web. That file is sealed and then checked by code,
   and `store` runs no model and reads no web page; but if a flaw in that opening or checking code let the file make
   `store` do something else, the damage would no longer stop at Research's two tables.
2. **Every other job that holds the ingest key can now read Research and add a report.** Every workflow that holds
   `INGEST_DATABASE_URL` — the daily job, the feeds run, the Digest, the newsletter, the country analysis, the
   connection probe — could read what the owner typed into the Research form and every stored report, and could
   insert a report that the Research run never wrote. **Such a report would not have passed the check by code** (the
   check runs in the `store` job, not in the database), so its links and quotes would not be guaranteed, and it would
   take the place of the real report for that request. They cannot change or delete a report or a request, and cannot
   insert a request. None of them does any of this in its code; the point is what a broken one could do.
3. **Research cannot be cut off by its own password.** With one shared role there is no separate password to change
   or remove for Research alone. Changing the ingest password touches every workflow at once. Taking Research's access
   away alone needs a migration that removes the three rights.
4. **The two keys no longer pass only through the owner's hands.** ADR-0116 kept every secret away from the agent
   (L-028). Now a script that the agent starts makes the two keys. If the script is right, the agent never sees them;
   that now rests on the script and its review, not on the owner typing the command. The two keys protect the secrecy
   of the request's fields and of the report while they travel between jobs. GitHub deletes those files after a day,
   but anyone may keep a copy, and a leaked key opens every copy made until the keys are replaced (the script makes
   new ones; nothing replaces them on a schedule). They open no database and no account.

Not weaker: the machine that reads the web still holds no database key; the rights on the two tables are as narrow as
before (read both, insert a report); the owner's rights and the lack of any viewer rule are unchanged; no new secret
beyond the two named; one secret fewer in total (`RESEARCH_DATABASE_URL` is never made).

## Consequences

- No manual step stands between the code and the first run except the owner's reading (the five methods, the Georgian
  headings, the host list) and the owner's own press of the first run.
- `ingest/research/prepare.py` and `store.py` read `INGEST_DATABASE_URL`; the name `RESEARCH_DATABASE_URL` leaves the
  code, the tests and the workflow test.
- PLAN-0016's T3 changes: its database tests show `ingest_writer` with the three rights and no fourth, on both tables,
  and show that no role `research_writer` is named.
- To undo: a new ADR and a migration that makes the separate role, moves the three rights to it and takes them from
  `ingest_writer`; reports already stored stay. To replace the keys: run the script again.

## How we will confirm it

- `tests/db/test_research_access.py`: as `ingest_writer` — read a request, read a report, insert a report: allowed;
  insert a request, update or delete either, truncate either: refused. A viewer and a session without a role read
  nothing and write nothing. The migration's text names no `research_writer`.
- `tests/test_research_workflow.py` (with T7): only `prepare` and `store` hold `INGEST_DATABASE_URL`; the `research`
  job holds no database secret; no step names `RESEARCH_DATABASE_URL`.
- `tests/test_research_keys_script.py`: the script's text sets exactly the two names, for this repository; no key
  reaches a variable, an argument, a file or the screen (the private key's only destination is the pipe to
  `gh secret set`); tracing is never switched on; it stops on a failed step.
- After the script's run: `gh secret list` names the two keys (names and dates only); the committed certificate is
  one of an RSA key of at least 3072 bits (`ingest/research/sealed.py` already refuses a weaker one).
- Not provable by a test: that the key in GitHub's store is the pair of the committed certificate. The first run
  shows it — a result that cannot be opened is refused with a plain reason.
