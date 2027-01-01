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

The owner's answers of 1 January 2027 decide three things this record had left open or proposed. "Main country by the largest share of
assets, confirmed by me once." "A kept valuation may hold Bear, Base and Bull of its day." And: ""Deep analysis", the memo and Monte Carlo:
I decide later, separately. My approval of SPEC-0028 is NOT a yes to start them." His order of the same day on kept valuations (D-788) adds:
"OPENED, a kept valuation shows exactly what it showed on its day … It is not calculated again. So the whole result is kept, not only the
three values", "It makes a new dated row; the old one never changes", and "I can rename and delete a kept valuation, as in Research, with
one question before deleting."

## Decision

1. The site may also write, for the owner alone: a company's kind; its registered and its main country (the main country is
   never set without his confirmation; until then the program's proposal is shown and used, marked "not confirmed yet"); that one line of one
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

11. **A kept valuation is the owner's choice with the record of its day, whole** (the owner, 1 January 2027: his answer 7 and his order
    D-788). Each press on "Generate" and each "Save my case" adds a row, unless the same valuation is kept already: everything the
    valuation stood on, the date, the price, the three values and the whole result the engine gave then, with the version of the
    result's form. A "Generate" that fails adds nothing.
    - **The result's row is changed by nobody,** the owner included: the database refuses every change of it.
    - **Its name is kept apart,** in rows of their own that are only added; the newest is the name shown. A rename so changes nothing
      of the valuation.
    - **The owner alone may delete a kept valuation of his own,** by his press and after one question, as he deletes a report of
      Research: the row and its names are then gone. No job, rule or renewal deletes one, and **no limit stops the keeping or
      makes room by deleting**: every "Generate" that succeeds is kept; the library says how much space the kept valuations take
      and warns from a stated level of the database's limit; a result the database refuses is shown as a fault, never dropped in
      silence.
      **What this deletion replaces, for kept valuations alone** (the owner's order D-788, point 5, of 1 January 2027, which is
      later than both): the intent's "Never, in any stage of Companies … any deletion of data other than the automatic deletion
      of uploaded PDFs" (owner, 28 December 2026), and approved SPEC-0027 §4m, "A row is never changed and never deleted by the
      site", of which "never changed" stays whole. Everywhere else both stand: nothing the program read and no other choice of
      the owner is deleted (point 2). The intent's line is corrected when the intent is next reopened; accepting this record is
      the owner's word that his later order holds until then.
    - The card on the company's page and the library show a row's values with its date and calculate nothing. An opened kept
      valuation shows its kept result and is not calculated again. Today's valuation in the lab reads no kept row. Only "Renew"
      reads one: of it the values the owner typed, to make a new row with today's price, report, rates and rules; the old row stays.

    The earlier form of this point, for the case that the owner had answered "no", is gone with his answer.
12. **A result of "Deep analysis" is kept like a memo** (point 6): never rewritten, an update is a new row. Its assumptions are an agent's
    proposals (point 5). It keeps the values the engine gave for the analysts' case on its day, as the record its texts were written on.
13. **Whether "Deep analysis" may be started is not a switch a person sets:** code sets it, for one form, from a stored exam result that matches
    that form, the model of each session and the present version of every method file. The exam result is a row that is only added, with the
    points of the judging session and the owner's own points, which the owner types on the site. Nothing asks for the owner's own finished valuation.
14. **What this record replaces in an accepted one.** [[ADR-0120-valuation-is-calculated-by-python-beside-the-site]] is accepted, and its
    point 4 has five sentences. From the day this record is accepted, **only these words of it are replaced:**
    - its heading, "Nothing of a result is stored.", reads: "Nothing of a result is stored, except in three records of a day: a kept valuation
      (its whole result, with its date and price; ADR-0121 point 11), a memo (the values it was written on; point 7) and a kept
      'Deep analysis' (the values of the analysts' case; point 12)."
    - "inputs only, never a result" reads: "inputs, and for a kept valuation the whole result of its day".
    - its last sentence, "A saved case holds no number the engine calculated by a rule.", reads: "A saved case holds no number the engine
      calculated by a rule, except the result of its day, which is shown only with its date and price."

    **Kept expressly, word for word:** the site's server reads a saved case "only through `ownerOnly()`", "never kept between requests", "and
    sends its inputs with the request; the engine still reads no database." The engine reads none of the three records; today's valuation on
    the page and in the lab reads no kept row, and "Renew" sends only the owner's typed values of one with the request. Every other point of ADR-0120 stays as it is. ADR-0120 is
    not superseded as a whole; its index line gets a note that points here.

15. **Accepting this record starts neither the memo, nor "Deep analysis", nor Monte Carlo** (the owner, 1 January 2027). Points 5 to 8, 12
    and 13, and the words on the memo and on a kept "Deep analysis" in point 14, say only how such rows are kept **if** the owner later
    decides to have them built. Until he has decided, no table, row or switch of theirs is made, and of point 14 only the words on a
    kept valuation are in use. Point 10's sentence on the peer analyst waits in the same way (SPEC-0028 §3a).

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
- One more deletion exists in Companies beside the uploaded PDFs': a kept valuation, by the owner's own press (point 11). A deleted
  one cannot be brought back.
- A company deleted from the list keeps its choices, as it keeps its figures.

## Verification

Tests of the tables: a viewer reads and writes none; a run of the program after a choice leaves it standing; a corrected figure
shows both values; an analyst's proposal leaves the rule's values as they were; a memo cannot be changed (AC-2804, AC-2806, AC-2812,
AC-2820, AC-2823 of the specification). For points 11 to 13: a kept row cannot be changed by anybody and the card calls no service (AC-2843);
an opened kept valuation calls no service (AC-2853); a rename leaves the result's row equal and only the owner's own press deletes (AC-2856); a result of
"Deep analysis" cannot be changed (AC-2840); the switch is off without a passed exam and after a changed method file (AC-2839).
