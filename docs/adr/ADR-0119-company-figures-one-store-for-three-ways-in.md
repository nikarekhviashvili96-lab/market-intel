---
id: ADR-0119
type: adr
title: Company figures — one set of tables in a `companies` schema for all three ways in (the SEC, filings.xbrl.org, an uploaded PDF); every figure carries its document, its place in it and its date; measures are calculated by the Python job and stored
status: proposed
date: 2026-12-28
deciders: owner (`/approve`); proposed by Claude
related:
  - "[[intent]]"
  - "[[SPEC-0026-companies-stage-1]]"
  - "[[PLAN-0017-companies-stage-1]]"
  - "[[companies-sources]]"
  - "[[ADR-0101-data-and-access-model]]"
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[ADR-0116-research-reads-the-web-behind-code]]"
---

# ADR-0119: Company figures — one store for three ways in

## Context

The owner, 2026-12-28: "Three ways in, one analysis (stage 1 builds only the first, but the data tables must fit all
three): (a) US companies from SEC, automatic; (b) European and UK companies from filings.xbrl.org where the report is
there, otherwise a PDF I upload; (c) Georgian companies from the SARAS digital forms if I get access, otherwise a PDF I
upload. After the way in, the checks, measures, valuation and Compare are the same." And: "the figures, page numbers,
short quotes, the file's fingerprint and the source link stay"; "Every figure shows its source and date"; "Code
calculates every number; no agent does"; "This automatic deletion of uploaded files is my decision; no other data is
deleted."

Tables in the live database are permanent: a migration is not undone by `git revert`. The shape chosen in stage 1 is
therefore the hard-to-reverse part of [[SPEC-0026-companies-stage-1]], and it must be right for two ways in that are not
built yet and whose sources are not verified ([[companies-sources]] §4 and §5).

What already binds it: [[ADR-0101-data-and-access-model]] gives each later domain its own schema ("Later domains get
their own schema (`companies`, `valuation`, `portfolio`, `journal`) with the same rules"), append-only rows with
`as_of` and a source, a registry for what is shown, writing only by the ingest role, reading by signed-in users under
row-level security. Intent §5: pages read only the database (principle 1), calculations are deterministic Python with
tests (principle 4).

## Decision

### 1. One schema, `companies`, and the same tables whatever the way in

In plain words, what is kept (the columns' exact names are the plan's work):

- **A company.** Our own id; its name; its country; the identifiers a source knows it by (the SEC's number, a European
  legal-entity number, a Georgian registry number — any may be empty); its ticker where it has one; the month its
  fiscal year ends; whether it is financial (bank, insurer, other) or not; who added it and when.
- **A document.** One filing or one uploaded file: the company; the way in (`sec`, `xbrl_org`, `saras`, `pdf`); the
  source link; the kind of report (annual, quarterly, amendment) and what it amends; the period it covers; the date it
  was filed or published; the accounting rules (US rules, IFRS, other) and the currency; **the file's fingerprint**
  (a hash of the bytes read); when we read it. For an uploaded file also: when it was uploaded, whether the owner has
  confirmed its figures and when, whether the file is still held, and when and why it was deleted. A document row is
  never deleted — only the uploaded file is.
- **A figure.** One number as reported: the company and the document it came from; **our name for the line** (from the
  registry below); the period it covers or the date it stands at; the value, its unit and currency; the segment, when
  it is a segment's figure; the source's own name for it (the tag in structured data, or the label printed on the
  page); **its place in the document** — the fact's reference for structured data, **the page number** for a PDF; a
  **short quote** where there is one; the kind — *from structured data* or *stated by the company in the text*; for a
  PDF's figure, whether the owner has confirmed it; and `as_of`. Append-only: a restated or amended value is a new row
  from the newer document; the older row stays.
- **A registry of lines** (revenue, operating income, operating cash flow, total assets, operating lease liabilities
  …): our name, its meaning in one sentence, its unit, the statement it belongs to.
- **A registry of measures** with **one definition each**: the formula in words and as an expression over lines, its
  unit, which kinds of company it fits (so that a bank is not given a measure that does not fit), its version.
- **Calculated measures.** The Python job calculates every measure for every period and stores the result with the
  version of its definition, the periods and documents it rests on, and — when it cannot be calculated — the reason
  from a fixed list (this is what an empty cell shows). Append-only.
- **Audit checks.** For each document and period: which check ran (the balance sheet balances; the cash flow ties to
  the change in cash; each subtotal equals its parts), whether it passed, and the difference when it did not.
- **The owner's choices.** The playbook or two of a company (the system's proposal with its reason, and the owner's
  choice, which wins); the peer set (the proposal and the owner's choice).

How a source's own names map to our lines (the SEC's tags, the European tags, a PDF's printed labels) is **not** in the
database: it is a versioned file in the repository for each family of accounting rules, read by the job. A second or
third way in adds a mapping file and a reader; it adds no table and changes no page.

### 2. Measures are calculated once, by the Python job, and stored

The page shows stored results and calculates nothing. Why: one definition must give one number everywhere (the
company's page, Compare, later the valuation); a second calculation in the site's own code would be a second
definition. The control numbers — figures printed in annual reports, checked by the owner (intent §7, question 27) —
are compared with these stored results.

Stage 2's valuation is "made on the site for the company I open, not a stored result": its inputs are these stored
figures and measures, and where its own calculation runs is stage 2's decision, in its own record. Nothing here blocks
either answer.

### 3. Who reads and writes

The ingest role writes; the owner reads; a viewer and a request that is not signed in read no row
([[SPEC-0026-companies-stage-1]] REQ-2601); the AI's database role reads and writes nothing here. Widening who reads is
a change of access rules, not of tables. The site's role may write only the owner's choices (which company is added,
the playbook, the peer set).

### 4. The one deletion

Only an uploaded file is ever deleted (after the owner's confirmation, or after 30 days without one), and it never
lives in the database or the repository: it is held in private storage. Its document row stays, with the fingerprint
and the reason. No table of this schema grants `delete` on figures, documents, measures or checks. Stage 1 builds no
upload; the columns are there.

### 5. Named here, decided later: where an agent reads filing text

The measures "stated by the company in the filing's text" and the agents' sentences need a model session that reads a
filing's text. Research runs such sessions on GitHub's machines behind code
([[ADR-0116-research-reads-the-web-behind-code]]). Whether Companies uses the same arrangement, with which caps, is a
record to write **before the second half of stage 1** ([[PLAN-0017-companies-stage-1]] names the task); it waits for
the owner's reading of the first Research report, as the methods do. The tables above already carry the quote, the
link and the kind "stated by the company", so that decision changes no table.

## Alternatives considered

- **A set of tables per way in** (SEC tables, European tables, PDF tables). Simpler readers. Not chosen: the owner's
  rule is "after the way in, the checks, measures, valuation and Compare are the same" — three shapes would mean three
  sets of checks and a Compare that joins them.
- **Keep each source's raw answer and calculate when a page opens.** No mapping step in the job. Not chosen: a page
  would calculate (against principle 4 and "one definition"), a PDF has no raw answer of that kind, and a restated
  figure could not be told from the first report.
- **Use the existing `markets` series and observations.** No new schema. Not chosen: a series there is one line over
  time from one source; a company figure also needs its document, its place in it, its segment and its restatements,
  and five companies would add thousands of registry rows.
- **Store only the figures and calculate measures in the site's code.** Fewer rows. Not chosen: two places would hold
  a definition.

## Consequences

- (+) Ways (b) and (c) add readers and mapping files, no table and no page.
- (+) Every figure can show its source, its date and its place; restated and amended figures are both kept.
- (+) An empty cell always has a stored reason.
- (−) The mapping from a source's names to our lines is work for every new family of accounting rules, and a wrong
  mapping gives a wrong figure with a right-looking source: the audit checks and the control numbers are the defence.
- (−) Stored measures must be recalculated when a definition changes; the old results stay, marked with the old
  version, so the tables grow.
- (−) The shape is fixed before ways (b) and (c) are verified ([[companies-sources]]); if one of them carries
  something that fits no column, a later additive migration is needed.
- (−) Migrations to the live database are permanent; each is the owner's yes in the plan.

## Verification

- A test loads, into the same tables, one recorded SEC company, one made-up document shaped like a European
  structured report and one made-up document shaped like a PDF's extracted figures (page numbers, quotes, a
  fingerprint, "not yet confirmed"), and runs the same audit checks and the same measures on all three.
- The database tests: a viewer and no-role read 0 rows; no role can delete a figure, a document, a measure or a check;
  the AI role reads and writes nothing.
- A test that a measure's result changes only with a new definition version.
