---
id: evals-newsletter-topics
type: guide
title: Newsletter topics — the labelled titles that show whether the keyword rules sort the Radar correctly
---

# Newsletter topics

**What for.** The Regulatory Newsletter counts topics and builds its shortlist with keyword rules on titles, without a
model ([[SPEC-0019-regulatory-newsletter]] REQ-1905, REQ-1906). This set measures how often those rules are wrong
(measure M-003). Until December 2026 passes, the two requirements are **not proven**.

## What is in the set

| Set | Where | Labels |
|---|---|---|
| 75 feed titles of 2026-11-22 to 2026-12-21 | `tests/fixtures/newsletter/radar_titles_2026-11-22_2026-12-21.json` | none by the owner; the rules were tuned on these titles, so they show that the code counts as expected, not that the rules are good |
| December 2026, as stored in the database | this folder, added by [[PLAN-0006-regulatory-newsletter]] T21 after 3 January 2027 | the owner's |

The first set is the evidence's 191 titles minus the 116 rows of the sources whose terms do not allow it. It keeps BIS
27, ECB 15, Federal Reserve 13, EBA 10 and FSB 10, so its counts differ from section 5 of the evidence.

No title of a source marked "may not be given to the writer" goes into either set: this repository is public. On
2026-12-23 those were FINMA, the Bank of England, the SRB, the FDIC, the ADB, the EIB, the AIIB and the World Bank.

## How December is labelled

The agent prepares the list of titles, without showing what the rules said. For each title the owner writes one of the
twelve focus topics, or "none". The focus topic also fixes the standard topic.

## What passes

- **Wrong:** of the items the rules gave a topic, at most 10 % have another label (a topic or "none").
- **Missed:** of the items the rules gave no topic, at most 10 % have a topic as their label.

Both are counted as in the first trial (7 wrong of 77, 4 missed of 114 — section 5 of the
[evidence file](../../docs/specs/evidence/2026-12-22-newsletter-probe.md)). `tests/test_newsletter_topics.py` will
report them once the labels exist (T21). If the set fails, the rules are corrected and measured on January; the
thresholds are not lowered.

## The rules file, `ingest/newsletter_topics.json`

One file for the job and, later, the site. Each entry in `terms` is a regular-expression fragment, matched as a whole
word in any letter case: `\b(?:entries)\b`. Word borders are ASCII, as in JavaScript; do not use `\s`, which
the two languages read differently.

| Key | Meaning |
|---|---|
| `standard_topics` | the issue's four topics |
| `focus_topics` | tried from top to bottom on the title; the first match is the item's only focus topic |
| `left_out` | the kinds left out unless very important; the first match wins. `link_parts` are looked for in the link, `marks` anywhere in the title, `unless` cancels the rule, `only_sources` limits it to those institutions |
| `document_kinds` | tried from top to bottom; the first match gives the points |
| `points_by_category`, `points_for_another_category` | the points when the title names no kind of document |
| `points`, `shortlist` | the other points and the sizes of REQ-1906 |

The rules are the table tried in section 5 of the evidence, with three terms added because the table let through kinds
the owner leaves out: BIS working papers (`/working-paper-` in the link), "enforcement orders" and "bank secrecy act".
On the 75 titles this moves one count: AI is 4, where the tried table gives 5.
