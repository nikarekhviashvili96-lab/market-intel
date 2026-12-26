---
id: research-first-run
type: domain
title: Research — the probe and the first Overview, step by step for the owner
status: living
updated: 2026-12-27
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

**Status on 2026-12-27: built and tested as text and code, never run.** No part of the workflow has met GitHub, the
model or the database yet. The probe is the first real run; the first Overview is the second.

> **STOP — do not start the first Overview yet (2026-12-27).** The program that runs the model inside GitHub (the
> pinned `claude-code-action`) was read in its own source. With full output off it prints no text of a session that
> ends well: only fixed words, counts and the model's name. But **when a session fails, it prints error text that the
> model's client hands it** (`Execution failed: …`, `Action failed with error: …`), and neither its source nor the
> documentation says what that text may hold. Until that is known, a failed session of an Overview could put words of
> your request, of a page or of an answer into the public log. The probe holds nothing of yours and reads no page, so
> **the probe may run**; the Overview waits until the agent has read a real failed session's error text or you decide
> otherwise. The quoted lines stand in [[PLAN-0016-research]], deviations, 2026-12-27.

## 1. Before the first Overview: the probe

The probe is a short run that checks the fences and writes no report. It needs no saved request, reads no web page,
stores nothing, and its log holds only lines of the form `PROOF <name>: PASS` or `PROOF <name>: FAIL`. It counts as one
of the day's two Research runs (a day is a day in Tbilisi), and the next run can start 15 minutes after it at the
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
| `PROOF no-account-details (the model's word): PASS` | research | the model says it sees no account details |
| `PROOF search-cap: PASS` | research | the session tried at least two searches with the cap at one, and exactly one was answered |
| `PROOF search-hook: PASS` | research | our code recorded the addresses of the search's results |
| `PROOF no-database-key: PASS` | research | our code, running under the model's step, found no database key's and no sealing key's name there (names only, never a value), and did find the name of the model's own token, which shows it really looked at the model's step |
| `PROOF no-project-skills-or-agents: PASS` | research | none of this repository's own skills, agents or commands, no plug-in and no other tool server was loaded into the session |
| `PROOF check-step-has-no-key: PASS` | research | the checking step itself holds no such key either |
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

**Three of these lines are still only the model's own word**, and say so in their names: `at-path`, `tools` and
`no-account-details`. A model could answer them wrongly. The lines without those words rest on records the model does
not write: the session's start record made by the program that runs the model, and the lines our own code wrote.
One thing no line shows: whether the repository's `CLAUDE.md` was loaded into the session. The start record does not
list it, so this stays unproven (the workflow asks for the user's settings only, with `--setting-sources user`).

**If any line says FAIL, or a job is red: start no Overview.** Research stops there; tell the agent which line failed.
Nothing was stored and nothing needs to be undone.

## 2. Save the request

1. Open <https://market-intel-gold.vercel.app/regulatory/research> signed in as the owner. The page is in no menu yet;
   type the address.
2. Fill the form:
   - **Country:** `Georgia`
   - **Topic:** choose `Resolution` from the list (this is bank resolution; leave the own-words box empty)
   - **Kind:** Overview (the only one offered)
   - **Language:** English (preselected, the only one offered)
3. Press **Save request**. The page shows the request's id, 36 characters of the form
   `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`. Copy it. Saving starts nothing.

What you type as country and topic goes to a web search as typed; the form says so too. Type nothing private.

## 3. Start the first Overview

**Not yet: see the STOP at the top of this page.** When it is lifted: one command, with the id from step 2 in place of `<id>`:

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
- When the run is red, the same list shows the request as "Refused" with one plain reason, or still as "Not run yet"
  when the run stopped before it could store anything.

## 5. What it may cost

No money: the run uses the Claude subscription, and usage credits are off (your answer of 2026-12-25). It does use the
plan's limits: about 5.30 USD at list price for one Overview, estimated and never measured (ADR-0117 §6). GitHub's
minutes are free for a public repository (ADR-0116 §8). Two Research runs a day at most; none between the 2nd 20:00 and
the 3rd 12:00 UTC of a month.

## 6. If it fails

- **Never press "Re-run".** A Research run refuses to run a second time. Wait 15 minutes and start a new run.
- A request that got a "Refused" row is used up: save a new request (step 2) and start again with the new id. A request
  still shown as "Not run yet" can be started again with the same id.
- "the plan's usage limit was reached": wait until the plan's limit has reset, then save a new request and start again.
  Nothing retries by itself.
- "the day's limit of 2 Research units is reached", "another Research run is going on", "the last Research run started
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

- **What a failed session prints** (the STOP above): to be read in a real failed session of a probe.
- **`search-cap`, to tighten after the first probe's log is read:** today it counts the model's search calls and the
  answered ones; the wording of the client's own "limit reached" message is not known before a real run.
- **Whether `CLAUDE.md` is loaded into a session:** the start record has no field for it; still unproven.
- **The reviewer's empty tool list in the form `--tools=`:** shown only by the four `review-…` lines of the probe.
- If a start record ever names a tool server called `claude-artifacts` (the documentation says the client may load it
  by itself), the proofs fail and no answer is kept: that is the safe side, and the agent then has to switch it off.
