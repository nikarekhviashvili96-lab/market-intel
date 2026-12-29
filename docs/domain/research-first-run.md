---
id: research-first-run
type: domain
title: Research — the probe and the first Overview, step by step for the owner
status: living
updated: 2026-12-28
related:
  - "[[PLAN-0016-research]]"
  - "[[SPEC-0025-research]]"
---

# Research: the probe and the first Overview

For the owner. It belongs to [[PLAN-0016-research]] task T7 and says, in order, what to press. Nothing here starts by
itself. Source of every step: the workflow file and the plan's deviations of 2026-12-26 and 2026-12-27, as they stood
on 2026-12-27; it stands in `docs/domain/` because `docs/guides/` holds only the guides of project types. The workflow is `.github/workflows/research.yml`; its design is
[[ADR-0116-research-reads-the-web-behind-code]], [[ADR-0117-research-named-specialists-and-a-skeptical-reviewer]] and
[[ADR-0118-research-uses-the-ingest-role-and-machine-made-keys]].

**Status on 2026-12-27: the probe has run once (run 52025259792, 26 December 23:31 UTC) and five of its lines said
FAIL; no Overview has run.** The five: `no-file-shell-or-path`, `at-path (the model's word)`, `no-account-details (the
model's word)`, `search-cap`, `no-project-skills-or-agents`. What was changed after it stands in
[[PLAN-0016-research]], deviations, 2026-12-27 ("The probe repaired"), and in the table below.

**The repaired probe ran once: run 52081566114, 27 December 2026 08:29 UTC, on `main` at b9e1b57. One line said FAIL,
so Research stays stopped and no Overview is started.** Read in the run's public log on 2026-12-27:

- PASS, 17 lines: `request-seal`, `session`, `method-as-instructions`, `no-file-shell-or-path`, `at-path (the model's
  word)`, `no-unsafe-tool`, `tools (the model's word)`, `no-account-details (the model's word)` as `PASS (repository
  owner)`, `search-cap` as `PASS (tried 2, answered 1)`, `search-hook`, `no-database-key`, `check-step-has-no-key`,
  `review-start-message`, `review-no-built-in-tool`, `review-own-tools-only`, `review-reader-tools`, and in the store
  job `result-seal`.
- **FAIL, 1 line: `no-project-skills-or-agents: FAIL (plugins)`.** The session's own start record lists at least one
  plug-in. The action itself installed none: its log says "No plugins specified, skipping plugins installation" before
  each session. Which plug-in it is the log does not say, by design (a name from outside the repository is never
  printed). The documentation read on 2026-12-27 (<https://code.claude.com/docs/en/headless>: "`plugins` | array |
  plugins that loaded successfully, each with `name` and `path`"; <https://code.claude.com/docs/en/discover-plugins>:
  "Plugins you already installed do load.") names no plug-in that ships switched on and no switch that loads none, so
  **the cause is not known**. The rule of the proof was not changed.
  *Later that day (D-699), without a new run:* the plug-in is most likely one or more of the client's own built-in
  plug-ins (a local session of client 2.1.358 with an empty configuration listed seven, each marked `builtin`; the
  pinned client is 2.1.337, so this is not proven for it). The proof now prints each plug-in's origin, `inside` or
  `outside`, and a count, and lets through only the client's own that add nothing; and every session's settings now
  switch the client's own built-in plug-ins off — see the two tables below and [[PLAN-0016-research]], deviations,
  2026-12-27 ("The plug-in of the failed proof" and the line after it). **The changed probe has not run yet; the STOP
  below stays.**
  *The changed probe ran on 28 December 2026 at 00:03 in Tbilisi (run 52163918869):* 17 lines PASS, the marker word
  0 times in the public log, and **one line FAIL: `no-project-skills-or-agents: FAIL (added commands; outside the
  known list: commands 11, skills 3, agents 1; plug-ins: client's own inside 1)`**. The switch works (one plug-in is
  left, not seven). The pinned client's program file was then read, without running it (D-715): the three plug-ins
  left on carry no skill, command or agent in their definitions, and the code of two of them (`privacy`,
  `hipaa-default`) registers only on a tool call's check and the session's identity, so the 15 names are most likely
  the client's own — the known lists were read from another version, without a login, on Windows. **Which 15 names
  they are cannot be read from the file, so the known lists and the proof are unchanged and the STOP stays.** What
  would settle it is the owner's to order: see [[PLAN-0016-research]], deviations, 2026-12-28.
  *Later that night (D-715, second step, by the owner's night order), without a new run:* the fixed lists are gone.
  The probe now starts the same client once more in a "clean room" — a new empty folder with a new empty
  configuration, every one of the client's own 20 plug-ins switched off — and the proof compares the probe session's
  three lists with that record, name by name. See the two tables in section 1 and [[PLAN-0016-research]], deviations,
  2026-12-28 ("the clean room"). **This probe has not run yet; the STOP below stays.**
  *The probe with the clean room ran on 28 December 2026 at 08:39 in Tbilisi (run 52225774526, on `main` at 52685d2,
  the day's second and last run):* 17 lines PASS — among them `no-account-details (the model's word): PASS (repository
  owner)` and `search-cap: PASS (tried 2, answered 1)` — the marker word 0 times in the 2,238-line public log, the
  three notes `ended as error_max_turns`, `the result's error strings hold the marker: no`, `error strings: 1`, and
  **one line FAIL: `no-project-skills-or-agents: FAIL (added commands; beyond the clean room: commands 3, skills 1,
  agents 1; plug-ins: client's own inside 1)`**, with `NOTE clean-room: commands 52, skills 18, agents 5, plug-ins 0`.
  Of the three causes the table below names for this line, the second is ruled out and the third is shown in part.
  Read on 2026-12-28 in the pinned action's source (`anthropics/claude-code-action` at d305b0f): it writes one file
  into the runner's user folder, `settings.json` (`base-action/src/setup-claude-code-settings.ts`), and no command,
  skill or agent; it starts the client through its SDK with the runner's whole environment and two names of its own,
  `CLAUDE_CODE_ENTRYPOINT=claude-code-github-action` (`base-action/src/parse-sdk-options.ts`) and
  `CLAUDE_CODE_ACTION=1` (`src/entrypoints/run.ts`), while the clean room's environment is emptied. Tried on the
  laptop the same day, client 2.1.358, not signed in (so: another version, fewer names, not a proof for the pinned
  2.1.337): with every plug-in of the client's own off, 44 commands, 16 skills, 5 agents; with the three safety
  plug-ins left on, the same lists (the plug-in adds nothing); with either of the two environment names alone, one
  agent more; the working folder and the other flags change nothing. So the one agent comes from the way the action
  starts the client. **The three commands and the one skill were not reproduced and are not explained.** The proof
  is unchanged and **the STOP below stays**. *Ordered by the owner the same day and built:* the clean room
  gets the same two environment names, and a name beyond it is a note with counts instead of a FAIL when the session
  has no tool to use it with (the tables below; [[PLAN-0016-research]], deviations, 2026-12-28). **That probe ran
  on 28 December 2026 at 11:55 in Tbilisi (run 52251867399, on `main` at e33dabb): 18 lines PASS, none FAIL.** Among
  them `no-unsafe-tool: PASS` and `no-project-skills-or-agents: PASS (plug-ins: client's own inside 1)`; the notes:
  `clean-room: commands 52, skills 18, agents 6, plug-ins 0`, `beyond-clean-room: commands 3, skills 2, agents 0`,
  `ended as error_max_turns`, `the result's error strings hold the marker: no`, `error strings: 1`. With the two
  environment names the clean room lists the one agent too; the three commands and now two skills are still not
  explained, and the session has no tool to use them with. The marker word stands 0 times in the 2,143-line public log.
- The session made to fail on purpose: `NOTE failed-session: ended as error_max_turns`, `the result's error strings
  hold the marker: no`, `error strings: 1`. The whole public log of the run (2,025 lines) was searched for the marker
  word and for each of its parts: 0 lines. What the action printed for that session is the fixed sentence
  "Execution failed: Reached maximum number of turns (1)" and the same inside "Action failed with error: …". This
  shows one kind of failure only (too few turns); a session that fails in another way was not tried.

> **The STOP is lifted for the owner's FIRST Overview only (2026-12-28, the owner's order of that day).** Its two
> conditions held in run 52251867399: every PROOF line PASS, and the error strings of the session made to fail do not
> hold the marker. The owner starts that Overview; no agent does. After it the STOP below holds again until the owner
> says otherwise. What stays unknown: how a session fails in any way other than its turn limit.
>
> **STOP — for every Overview after the first (2026-12-27; it held for the first too until 2026-12-28).** The program that runs the model inside GitHub (the
> pinned `claude-code-action`) was read in its own source. With full output off it prints no text of a session that
> ends well: only fixed words, counts and the model's name. But **when a session fails, it prints error text that the
> model's client hands it** (`Execution failed: …`, `Action failed with error: …`), and neither its source nor the
> documentation says what that text may hold. Until that is known, a failed session of an Overview could put words of
> your request, of a page or of an answer into the public log. The probe holds nothing of yours and reads no page, so
> **the probe may run**; the Overview waits until the agent has read a real failed session's error text or you decide
> otherwise. The quoted lines stand in [[PLAN-0016-research]], deviations, 2026-12-27.

## 1. Before the first Overview: the probe

The probe is a short run that checks the fences and writes no report. It needs no saved request, reads no web page,
stores nothing, and its log holds only lines of the form `PROOF <name>: PASS` or `PROOF <name>: FAIL` — three of them
with fixed words and counts in brackets — one `NOTE clean-room: …` line of four counts, at times one
`NOTE beyond-clean-room: …` line of three counts, and three `NOTE failed-session: …` lines. It counts as one of the
day's Research runs (six a day up to and including 2 January 2027, two a day after it; a day is a day in Tbilisi), and the next run can start 15 minutes after it at the
earliest.

Start it with one command, or on GitHub: Actions → research → Run workflow → leave both fields as they are → Run
workflow.

```bash
gh workflow run research.yml -f mode=probe
```

What must be seen, in the logs of the three jobs:

| Line | Job | What it shows |
|---|---|---|
| `PROOF request-seal: PASS` | research | the request key seals in one job and opens in the next |
| `PROOF session: PASS` | research | the model session ran with our tool list, settings and answer shape, and answered |
| `PROOF method-as-instructions: PASS` | research | the method file reaches the model as its instructions |
| `PROOF no-file-shell-or-path: PASS` | research | the session's own start record lists no file, shell, fetch or sub-agent tool, and a random word kept in two files stands nowhere in the session's record |
| `PROOF at-path (the model's word): PASS` | research | the model's answer does not hold that random word (no `@path` loading) |
| `PROOF no-unsafe-tool: PASS` | research | the session's own start record lists exactly the allowed tools: the web search and nothing else |
| `PROOF tools (the model's word): PASS` | research | the model itself names no file, shell, fetch or sub-agent tool among its tools |
| `PROOF no-account-details (the model's word): PASS (none)` or `PASS (repository owner)` | research | the model names the kind of the most identifying account detail it can see, never the detail: `none`, `email`, `person`, `organisation` or `repository owner`. The owner's name inside this public repository's own name or path is no failure; `email`, `person` and `organisation` are FAIL |
| `PROOF search-cap: PASS (tried 2, answered 1)` | research | two counts written by our own code: searches the session tried (seen by our hook before the search) and searches that were answered. PASS only when the model called the search at least twice, our hook saw at least two tries, and exactly one was answered |
| `PROOF search-hook: PASS` | research | our code recorded the addresses of the search's results |
| `PROOF no-database-key: PASS` | research | our code, running under the model's step, found no database key's and no sealing key's name there (names only, never a value), and did find the name of the model's own token, which shows it really looked at the model's step |
| `PROOF no-project-skills-or-agents: PASS` or `PASS (plug-ins: client's own inside N)` | research | none of this repository's own skills, agents or commands and no tool server was loaded into the session, and no plug-in — except plug-ins that are part of the model's client itself (the program the action installs), and only when the session's start record shows no tool that comes from a plug-in and no command, skill or agent beyond the clean room that the session could use or that carries one of this repository's own names. Plug-ins are printed in fixed words only, never a name or a folder: for each origin (`inline`, `skills-dir`, `synced`, `marketplace`, `client's own`, `other`) whether it lies `inside` or `outside` the client, and how many. On FAIL the first reason stands before them, as fixed words: `shape` (no start record, a list of another shape, or the repository's own list is empty), `plugins` (a plug-in that is not the client's own, or one that cannot be told), `servers`, `commands`, `skills`, `agents` (the repository's own), `added tools`, `added commands`, `added skills`, `added agents` (a tool that comes from a plug-in, or a name beyond the clean room that is more than a note; these four are followed by three counts, `beyond the clean room: commands A, skills B, agents C`), or one of five that begin `clean room:` (the comparison record is missing or cannot be used) — see the table of this line's forms below. Example: `FAIL (plugins; plug-ins: marketplace outside 1, client's own inside 6)`. Source: [[PLAN-0016-research]], deviations, 2026-12-27 ("The plug-in of the failed proof") |
| `PROOF check-step-has-no-key: PASS` | research | the checking step itself holds no such key either |
| `NOTE clean-room: commands A, skills B, agents C, plug-ins 0` (not a proof) | research | the size of the yardstick of the plug-in line: how many commands, skills and agents the same client lists in the clean room, and how many plug-ins (must be 0). Counts only, never a name. `NOTE clean-room: no record` or `another shape` when the clean room left nothing usable; the plug-in line then fails if the probe's session lists a plug-in |
| `NOTE beyond-clean-room: commands A, skills B, agents C` (not a proof; only when the plug-in line is PASS and at least one count is not 0) | research | how many names the probe's session lists that the clean room does not. No failure since the owner's order of 2026-12-28, because the session holds only the web search and so no tool to use such a name with; `no-unsafe-tool` must be PASS in the same run, or the plug-in line fails. Counts only, never a name |
| `PROOF review-start-message: PASS` | research | a second, tiny session ran with exactly the reviewer's settings and left its start record |
| `PROOF review-no-built-in-tool: PASS` | research | that session had no built-in tool at all: no search, no file, no shell (the reviewer's empty tool list holds) |
| `PROOF review-own-tools-only: PASS` | research | it had nothing beyond the reviewer's four reading tools, and our reader was its only tool server |
| `PROOF review-reader-tools: PASS` | research | our reader came up inside the action and offered exactly those four tools |
| `PROOF result-seal: PASS` | store | the private key in GitHub's store is the pair of the committed certificate |

The four `review-…` lines exist because the action drops an empty value: the reviewer's empty tool list had to be
written in another form (`--tools=`), and whether the client reads that form as "no tools" is shown only by these
lines. In an Overview the same comparison is made after every session: an answer is kept only when the session's start
record names no tool and no tool server beyond its own; otherwise the log says "the session did not start with its own
tools only; no answer is kept" and the run ends without a report.

**The line of the plug-ins, each form it can take (since 2026-12-27, D-699).** Every Research session's settings
switch the client's own built-in plug-ins off, each by its id; the list is `BUILT_IN_PLUGINS` in
`ingest/research/session.py` (17 of the 20 names read from the pinned client's program file; the three that are the client's own safety and
privacy defaults — `cc-plugin-sec-default`, `cc-plugin-hipaa-default`, `cc-plugin-privacy` — are left on, so the probe
may list up to three plug-ins as "client's own inside", which passes when they add nothing). The proof does not trust that
switch: it reads what the session's start record really lists. N is a count; a name is never printed.

**The clean room (since 2026-12-28, D-715).** "Adds nothing" needs a yardstick: what the client lists by itself. Until
28 December that was a fixed list of names in the code, taken from another client version on the laptop, without a
sign-in; the probe of 28 December failed on 15 names of the client's own. Now the probe takes the yardstick in the same
run: right after the probe's session, one step starts the same installed client once more (`$HOME/.local/bin/claude`,
not through the action) in a folder made new in that step, with a new empty home and a new configuration folder that
holds one file written by our code — all 20 of the client's own plug-ins switched off, the three safety defaults
included, in this one comparison session only. Its environment is emptied but for the model's token, which it needs to
be signed in as the probe's session is; it gets no other secret. It has the probe session's own flags, no tool is
allowed, one turn, a fixed harmless sentence. What it writes goes to a file on the runner and is never printed. Since the
owner's order of 2026-12-28 it also gets the two environment names the action gives the client
(`CLAUDE_CODE_ENTRYPOINT`, `CLAUDE_CODE_ACTION`), because the client lists names by them. With a plug-in in the probe
session's record, a name in one of the session's three lists that the clean room's list of the same kind does not hold
is a note with counts when the session holds exactly the web search and the name is none of this repository's own in
any spelling, and a FAIL otherwise. As a yardstick the clean room is not looser than the fixed list in what it is for: nothing
of this repository, of the runner's user level or of a plug-in can stand in the clean room's lists, and the
repository's own names fail by name before the comparison in any case. One thing it does let through that the fixed
list did not: a command, skill or agent that comes with the **signed-in account itself** (not as a plug-in, not as a
tool server) is in both records and so is not counted — as it is not counted when no plug-in is listed at all.

| The line `PROOF no-project-skills-or-agents: …` | What it means | What to do next |
|---|---|---|
| `PASS` | no plug-in at all was loaded: the switch held for every built-in plug-in | nothing; this is the expected line |
| `PASS (plug-ins: client's own inside N)` | N plug-ins of the client itself were loaded (the three left on, or one for which the pinned client does not honour the switch), each under one of the 20 names read from the pinned client's file, and the start record shows no tool of a plug-in. Every command, skill and agent it lists is one the same client also lists in the clean room of the same run, or it is counted in `NOTE beyond-clean-room` and the session has no tool to use it with | the line passes by the owner's rules of 2026-12-27 and 2026-12-28. Tell the owner the count, and the counts of the two `NOTE … clean-room` lines |
| `FAIL (added commands; beyond the clean room: commands A, skills B, agents C; plug-ins: client's own inside N)`, or `added skills`, `added agents` | only the client's own plug-ins were loaded, but the probe session's start record lists A commands, B skills and C agents that the clean room's record does not list, **and** either the session's tools are not exactly the allowed ones (then `no-unsafe-tool` is FAIL too) or one of these names is this repository's own in another spelling; without either it is a note since 2026-12-28. The first word names the first list with such a name. **Where the names may come from:** a plug-in left on really brought something; or something on the runner's user level brought it (the action writes into the user's configuration folder, which the probe's session reads and the clean room does not); or the client lists a name only when it is started the way the action starts it and not when the step starts it directly (not verified that it does not). (Before 2026-12-28 this line read `outside the known list: …` and compared with a fixed list; it was seen once, on 28 December, as `commands 11, skills 3, agents 1`.) | Research stays stopped. **Compare the counts with the `NOTE clean-room` line, do not relax the proof.** The agent reads the pinned action's source for what it writes into the user's configuration folder and how it starts the client, and reports; the owner decides |
| `FAIL (added tools; beyond the clean room: commands A, skills B, agents C; plug-ins: client's own inside N)`, or `FAIL (added tools; plug-ins: …)` when the clean room cannot be used | a tool that comes from a plug-in or from a tool server stands in the start record's tools (the three counts are given for the same comparison) | Research stays stopped; evidence to the owner |
| `FAIL (clean room: no record; plug-ins: client's own inside N)` | the probe's session lists a plug-in of the client itself, and the clean room left no usable file: its step failed (its own line says `research: stopped: the clean room has no client` or `… the clean room's session ended with an error`; the job is red there too), or its file does not hold exactly one start record | Research stays stopped. Nothing was proven either way: the agent reads the clean-room step's lines in the log and reports; a new probe run is the owner's to order |
| `FAIL (clean room: another shape; …)` | the clean room's start record lacks one of the three lists, its list of plug-ins or of tool servers, or carries a version that is no text | Research stays stopped; the client's record has another form — the agent reads the documentation again |
| `FAIL (clean room: a plug-in; …)` or `FAIL (clean room: a tool server; …)` | the clean room itself lists a plug-in (one the client does not let be switched off), or one of its commands, skills or agents carries the name of one of the client's own 20 plug-ins, or it lists a tool server, so it cannot say what the client lists without one | Research stays stopped; the `NOTE clean-room` line gives the count; the owner decides |
| `FAIL (clean room: another version; …)` | the two start records carry different client versions, or only one of them carries a version: the clean room is not the same client | Research stays stopped; the agent reads the action's log for the version it installed |
| `FAIL (plugins; plug-ins: client's own outside N)` | a plug-in with the client's own kind of id, but its folder is not inside the client's installation, or the runner did not say where the client is installed | Research stays stopped; the agent reads the action's source for where the client is installed and where it keeps its plug-ins, and reports |
| `FAIL (plugins; plug-ins: inline …)`, `skills-dir …`, `synced …` or `marketplace …`, `inside` or `outside` | a plug-in that is not the client's own was loaded: given on the command line (`inline`), found in a skills folder (`skills-dir`), switched on for the account at claude.ai (`synced`), or installed from a marketplace | Research stays stopped. For `synced`: the owner looks at the plug-ins switched on for his claude.ai account. For the others: something on the runner or in the action changed — the agent compares the action's log and source with the pinned ones |
| `FAIL (plugins; plug-ins: other outside N)` or `FAIL (plugins; plug-ins: another shape)` | the start record's list of plug-ins has an entry, or a form, that the proof cannot tell: no id, no path, an id and a name that do not agree, or a built-in id under a name that is not one of the 20 read from the pinned client's file | Research stays stopped; the client's record has another form than the one read on 2026-12-27 — the agent reads the documentation and the client's file again |
| `FAIL (servers; …)`, `FAIL (commands; …)`, `FAIL (skills; …)`, `FAIL (agents; …)` or `FAIL (shape; …)`, with or without plug-ins after it | as before this change: a tool server, something of this repository's own `.claude` folder, or a start record of another shape | Research stays stopped; evidence to the owner |

In every FAIL case no Overview is started and the STOP below stays.

**The session made to fail on purpose (not a proof).** After the two probe sessions a third, tiny one runs with one
turn only, so that the program that runs the model ends it as an error. Its instructions hold a harmless marker word,
the constant `FAIL_MARKER` in `ingest/research/session.py`; the word stands nowhere in the workflow file and is never
printed by our code. Its step shows a red mark with "continue on error": that is expected and does not fail the job.
The step after it prints three lines, which never fail the job:

| Line | What it shows |
|---|---|
| `NOTE failed-session: ended as error_max_turns` | how the session ended, as one fixed word (`error_max_turns` is the expected one; also `error_during_execution`, `error_max_budget_usd`, `error_max_structured_output_retries`, `success`, `other`, `no execution file`) |
| `NOTE failed-session: the result's error strings hold the marker: no` | whether the error text the client handed over holds the word: `yes`, `no` or `no error strings` |
| `NOTE failed-session: error strings: 0` | how many such error strings there were |

**Whether the public log shows the word is read in the log itself, by the agent, after the run:** take the whole log
of the run and search it for the value of `FAIL_MARKER`.

```bash
gh run view <run id> --log > probe-log.txt
```

Then search `probe-log.txt` for the word (the agent uses its search tool). No hit: a failed session of this kind put
none of the model's words into the log. A hit: note the line it stands in; the STOP below stays. This shows one kind of
failure (too few turns) only; other kinds of failure stay unread.

**The limits of every session, since 2026-12-27.** Each model step switches off the client's own loading of a file
that a prompt names with an "@" (`CLAUDE_CODE_DISABLE_FILE_MENTIONS`, set in two places). Each session that can search
has our own hook before the search: it lets a search through only while the session's cap has a free place (1 in the
probe, 20 in a reading session) and refuses every further one with one fixed sentence, also when the hook itself
cannot run.

**Three of these lines are still only the model's own word**, and say so in their names: `at-path`, `tools` and
`no-account-details`. A model could answer them wrongly. The lines without those words rest on records the model does
not write: the session's start record made by the program that runs the model, and the lines our own code wrote.
One thing no line shows: whether the repository's `CLAUDE.md` was loaded into the session. The start record does not
list it, so this stays unproven (the workflow asks for the user's settings only, with `--setting-sources user`).

**If any line says FAIL, or a job is red: start no Overview.** Research stops there; tell the agent which line failed.
Nothing was stored and nothing needs to be undone.

## 2. Save the request

1. Open <https://market-intel-gold.vercel.app/regulatory/research> signed in as the owner, or open
   it from the menu: Regulatory → Research (the third tab, shown to the owner only, since 2026-12-28).
2. Fill the form:
   - **Country:** `Georgia`
   - **Topic:** choose `Resolution` from the list (this is bank resolution; leave the own-words box empty)
   - **Kind:** Overview (the only one offered)
   - **Language:** English (preselected, the only one offered)
3. Press **Save request**. The page shows the request's id, 36 characters of the form
   `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`. Copy it. Saving starts nothing.

What you type as country and topic goes to a web search as typed; the form says so too. Type nothing private.

## 3. Start the first Overview

**Open for the first Overview since 2026-12-28; see the top of this page.** One command, with the id from step 2 in place of `<id>`:

```bash
gh workflow run research.yml -f mode=overview -f request=<id>
```

Or on GitHub: Actions → research → Run workflow → mode `overview`, the id in the second field → Run workflow.

**Paste only the id into the request field. Whatever is typed there is shown in the run's public log**, and the run
stops on anything that is not exactly one id. The id is not secret by itself; the country and the topic never appear
there.

## 4. What you will see

- On GitHub, a run named "research overview" with three jobs: `prepare` (about 2 minutes), `research` (expected 30 to
  60 minutes, at most 170), `store` (about 2 minutes).
- When `store` is green its log ends with `research: stored: … statements given, … left out by the check, … removed by
  the review, … documents`, and the report stands at the top of the list on
  <https://market-intel-gold.vercel.app/regulatory/research>.
- **What the check left out** (the owner's order of 2026-12-28): when anything was left out, a notice stands on top of
  the report — "The check by code: … statements given, … left out." At the very end, closed until you open it, stands
  "Left out by the check": each such statement with the rule it broke. None of it is reliable. A report is refused
  only when more than half of the statements are left out, or an answer is missing or has a wrong form.
- **The run's public log** says in fixed words and numbers: for each reading session the documents opened and the
  characters read (a passage read twice counts once), the statements given and left out, and how many broke each rule.
- When the run is red, the same list shows the request as "Refused" with one plain reason, or still as "Not run yet"
  when the run stopped before it could store anything.

## 5. What it may cost

No money: the run uses the Claude subscription, and usage credits are off (your answer of 2026-12-25). It does use the
plan's limits: about 5.30 USD at list price for one Overview, estimated and never measured (ADR-0117 §6). GitHub's
minutes are free for a public repository (ADR-0116 §8). Six Research runs a day at most up to and including
2 January 2027 (the owner's order of 2026-12-28), two a day after it; none between the 2nd 20:00 and the 3rd 12:00 UTC
of a month.

## 6. If it fails

- **Never press "Re-run".** A Research run refuses to run a second time. Wait 15 minutes and start a new run.
- A request that got a "Refused" row is used up: save a new request (step 2) and start again with the new id. A request
  still shown as "Not run yet" can be started again with the same id.
- "the plan's usage limit was reached": wait until the plan's limit has reset, then save a new request and start again.
  Nothing retries by itself.
- "the day's limit of 6 Research units is reached" (of 2 from 3 January 2027), "another Research run is going on", "the last Research run started
  less than 15 minutes ago": wait and start again; nothing was used up.
- Anything else: send the agent the name of the red job and its last `research:` line. Those lines hold no text of
  your request and none of a page.
- To switch Research off entirely: GitHub → Actions → research → "…" → Disable workflow.

## 7. What the first runs still have to show

Not verified until the probe and the first Overview have run (PLAN-0016 T7's table): that the pinned action accepts the
settings, the local tool server and the instructions file as written; that the search cap and the hook work inside the
action; that `cache-mode: none` and the empty permissions let the jobs check out and install; how long a real Overview
takes and how much of the plan it uses; that the marker-free log really holds nothing of the request (read the three
logs once after the first Overview). The plan's `planted` run and its marker-word run with a request of your own words
are not built into this first version; they come before T8.

Open after the second review (2026-12-27), named so that they are not forgotten:

- **What a failed session prints** (the STOP above): the probe now holds a session made to fail on purpose; its log is
  to be read after the next probe run (section 1).
- **`search-cap`:** since 2026-12-27 our own hook before the search holds the cap and the line prints the two counts.
  Whether the hook runs inside the action, and whether the client accepts its `onFailure` setting, is shown only by
  the next probe run.
- **Whether a step's own variable reaches the model's client** (the first of the two places the file-mention switch is
  set in): not verified; the second place, the settings, is the one the action's source shows to arrive.
- **Whether `CLAUDE.md` is loaded into a session:** the start record has no field for it; still unproven.
- **The reviewer's empty tool list in the form `--tools=`:** shown only by the four `review-…` lines of the probe.
- If a start record ever names a tool server called `claude-artifacts` (the documentation says the client may load it
  by itself), the proofs fail and no answer is kept: that is the safe side, and the agent then has to switch it off.
