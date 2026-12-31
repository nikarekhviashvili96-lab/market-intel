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
  - "[[ADR-0120-valuation-is-calculated-by-python-beside-the-site]]"
---

# ADR-0121: What the owner may confirm or correct on a company

## Context

[[ADR-0119-company-figures-one-store-for-three-ways-in]] says two things that stage 3 needs more of. Point 3: the site may write
"only the owner's choices (which company is added, the playbook, the peer set)". Point 1: how a source's names map to our lines is
"not in the database: it is a versioned file". The owner's order of 30 December 2026 for stage 3: "When it is not clear, the system
proposes and I confirm; I can correct it any time." And many European reports give important lines under a name of the
company's own (Lion Finance: customer loans, cost of risk), which no general file can know.

The owner's orders of 31 December 2026 add the investment memo, and with it two new kinds of row: "the analyst may propose others …
Both stand side by side, mine beside them; … never replaces the rule's silently", and "A stored memo is never rewritten".

The orders of the evening of 31 December 2026 add the valuation lab's kept valuations and "Deep analysis": "Each valuation is kept with its
date, price and inputs (my "Save my case"), and can be opened again"; on the company's page "price beside Bear, Base and Bull of my last
valuation with its date … Nothing is calculated by itself when I open a company"; and "Below 8 of 10 it is not switched on."

## Decision

1. The site may also write, for the owner alone: a company's kind; its registered and its main country; that one line of one
   company, under the company's own name, is one of our lines; for a figure taken from a PDF, his confirmation or his correction.
2. **Each is a new row of its own, with the time and what the program had found.** Nothing the program read is changed or deleted.
   The newest choice wins, and a later run of the program never overwrites it.
3. The mapping of names that hold for every company stays a versioned file in the repository. Only what is true of **one** company
   stands in the database.
4. A corrected figure is shown as "corrected by you", with the read value beside it, and passes the same audit checks.
5. **An agent's proposal is a third thing, never the owner's choice and never the program's.** The assumptions the analysts of
   "Deep analysis" propose are rows of their own kind, each with its reason, quote and page. They are shown beside the rule's and the
   owner's, marked as the analysts'. They replace neither; only the owner can take one over, and then it is his choice (point 2).
6. **A stored memo is never rewritten or deleted by the site or a job.** An update is a new row that names the one before it. "Out of
   date" is worked out when the page is opened and is not stored.
7. **A memo keeps the values it was written on.** [[ADR-0120-valuation-is-calculated-by-python-beside-the-site]], point 4, "Nothing of a result is stored", stays in
   force for the valuation: the page never reads a value out of a memo. The memo is a record of one day, so its values are part of its text.
8. **A view on the price is allowed in two places only,** the memo and the valuation (the owner, 31 December 2026). Everywhere else
   the check in code against such words stays.

9. **A source of figures is a module behind one door.** It answers four questions (does it know the company, which years, the figures of a year with their
   origin, when it was last read), writes into the one store of [[ADR-0119-company-figures-one-store-for-three-ways-in]], and the pages never name it in their code.
   Which source a company uses is chosen by a fixed order and stored with the figures.
10. **A peer the owner confirmed is the owner's choice** (point 2): no rule, job or agent changes it. The peer analyst's names are proposals (point 5).

11. **A kept valuation is the owner's choice with the record of its day.** Each press on "Generate" and each "Save my case" adds a row: the
    inputs, the date, the price, and the three values the engine gave then. Rows are only added; a row can be put away, never changed. The card
    on the company's page shows the newest row's values with its date and calculates nothing. The lab reads only the inputs of a row and
    calculates anew.
    **If the owner answers "no" to question A of the specification (§9a), this point reads instead:** a row holds the inputs, the date and
    the price alone; the card shows the date, the price of that day and "Open valuation", and no value; point 14 then names two records, the memo and the
    kept "Deep analysis".
12. **A result of "Deep analysis" is kept like a memo** (point 6): never rewritten, an update is a new row. Its assumptions are an agent's
    proposals (point 5). It keeps the values the engine gave for the analysts' case on its day, as the record its texts were written on.
13. **Whether "Deep analysis" may be started is not a switch a person sets:** code sets it, for one form, from a stored exam result that matches
    that form, the model of each session and the present version of every method file. The exam result is a row that is only added, with the
    points of the judging session and the owner's own points, which the owner types on the site. Nothing asks for the owner's own finished valuation.
14. **What this record replaces in an accepted one.** [[ADR-0120-valuation-is-calculated-by-python-beside-the-site]] is accepted, and its
    point 4 has five sentences. From the day this record is accepted, **only these words of it are replaced:**
    - its heading, "Nothing of a result is stored.", reads: "Nothing of a result is stored, except in three records of a day: a kept valuation
      (its Bear, Base and Bull, with their date and price; ADR-0121 point 11), a memo (the values it was written on; point 7) and a kept
      'Deep analysis' (the values of the analysts' case; point 12)."
    - "inputs only, never a result" reads: "inputs, and for a kept valuation the three values of its day".
    - its last sentence, "A saved case holds no number the engine calculated by a rule.", reads: "A saved case holds no number the engine
      calculated by a rule, except those three values, which are shown only with their date and price."

    **Kept expressly, word for word:** the site's server reads a saved case "only through `ownerOnly()`", "never kept between requests", "and
    sends its inputs with the request; the engine still reads no database." The engine reads none of the three records; the valuation on the
    page and in the lab reads only the inputs of a kept row and calculates anew. Every other point of ADR-0120 stays as it is. ADR-0120 is
    not superseded as a whole; its index line gets a note that points here.

How the memo's and the team's sessions run, what they may see and how they are closed is not decided here: it gets a record of its own before
anything is built (PLAN-0019, T8a).

## Alternatives considered

- *Everything in files:* each confirmation would be a change of the program, made by a developer. The owner could not do it on the page.
- *Each source with its own pages and tables:* every new country would change the list, Peers and Compare, against the owner's word "a new source needs no change in them".
- *A model decides:* the owner forbade it: "not from a model's guess".
- *The card calculates when the company is opened,* so that no value is stored: against the owner's word "Nothing is calculated by itself when I open a company".
- *A switch for "Deep analysis" that a person sets:* it could stay on after a method file changed; the order wants the exam again then.
- *Write over what was read:* the way back to the printed figure would be lost, against "every figure shows its source" (G16).

## Consequences

- A few more tables that only the owner reads and writes, each with its access test. A migration that only adds.
- An accepted rule changes in one point (point 14). A stored value can grow old: so each one is shown only with its date and its price, and
  never where today's valuation stands.
- A wrong confirmation is the owner's own and can be taken back with a new one.
- A company deleted from the list keeps its choices, as it keeps its figures.

## Verification

Tests of the tables: a viewer reads and writes none; a run of the program after a choice leaves it standing; a corrected figure
shows both values; an analyst's proposal leaves the rule's values as they were; a memo cannot be changed (AC-2804, AC-2806, AC-2812,
AC-2820, AC-2823 of the specification). For points 11 to 13: a kept row cannot be changed and the card calls no service (AC-2843); a result of
"Deep analysis" cannot be changed (AC-2840); the switch is off without a passed exam and after a changed method file (AC-2839).
