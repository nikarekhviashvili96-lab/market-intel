---
id: ADR-0121
type: adr
title: What the owner may confirm or correct on a company — its kind, its countries, a line under a company's own name, a figure taken from a PDF — is stored as his own choice beside what the program found, and wins
status: proposed
date: 2026-12-31
deciders: owner (`/approve`); proposed by Claude
related:
  - "[[SPEC-0028-companies-stage-3-other-banks-pdf]]"
  - "[[PLAN-0019-companies-stage-3-other-banks-pdf]]"
  - "[[ADR-0119-company-figures-one-store-for-three-ways-in]]"
---

# ADR-0121: What the owner may confirm or correct on a company

## Context

[[ADR-0119-company-figures-one-store-for-three-ways-in]] says two things that stage 3 needs more of. Point 3: the site may write
"only the owner's choices (which company is added, the playbook, the peer set)". Point 1: how a source's names map to our lines is
"not in the database: it is a versioned file". The owner's order of 30 December 2026 for stage 3: "When it is not clear, the system
proposes and I confirm; I can correct it any time." And many European reports give important lines under a name of the
company's own (Lion Finance: customer loans, cost of risk), which no general file can know.

## Decision

1. The site may also write, for the owner alone: a company's kind; its registered and its main country; that one line of one
   company, under the company's own name, is one of our lines; for a figure taken from a PDF, his confirmation or his correction.
2. **Each is a new row of its own, with the time and what the program had found.** Nothing the program read is changed or deleted.
   The newest choice wins, and a later run of the program never overwrites it.
3. The mapping of names that hold for every company stays a versioned file in the repository. Only what is true of **one** company
   stands in the database.
4. A corrected figure is shown as "corrected by you", with the read value beside it, and passes the same audit checks.

## Alternatives considered

- *Everything in files:* each confirmation would be a change of the program, made by a developer. The owner could not do it on the page.
- *A model decides:* the owner forbade it: "not from a model's guess".
- *Write over what was read:* the way back to the printed figure would be lost, against "every figure shows its source" (G16).

## Consequences

- A few more tables that only the owner reads and writes, each with its access test. A migration that only adds.
- A wrong confirmation is the owner's own and can be taken back with a new one.
- A company deleted from the list keeps its choices, as it keeps its figures.

## Verification

Tests of the tables: a viewer reads and writes none; a run of the program after a choice leaves it standing; a corrected figure
shows both values (AC-2804, AC-2806, AC-2812 of the specification).
