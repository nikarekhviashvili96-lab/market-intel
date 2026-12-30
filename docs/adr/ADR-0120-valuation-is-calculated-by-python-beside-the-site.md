---
id: ADR-0120
type: adr
title: The valuation is calculated by the Python engine itself when the page asks — a small calculation service beside the site that reads no database and answers only requests signed by the site's server; the site prints the engine's text and calculates nothing; no result is stored
status: proposed
date: 2026-12-30
deciders: owner (`/approve`); proposed by Claude
related:
  - "[[intent]]"
  - "[[SPEC-0027-companies-stage-2-valuation]]"
  - "[[PLAN-0018-companies-stage-2-valuation]]"
  - "[[ADR-0119-company-figures-one-store-for-three-ways-in]]"
  - "[[ADR-0100-stack-and-hosting]]"
  - "[[vercel-hobby]]"
---

# ADR-0120: The valuation is calculated by Python, beside the site

## Context

The owner, 2026-12-28: "a full valuation made on the site for the company I open, not a stored result", "as an
interactive page (sliders, scenarios, sensitivity)", and "Code calculates every number; no agent does."
[[ADR-0119-company-figures-one-store-for-three-ways-in]] left the place open: "where its own calculation runs is stage
2's decision, in its own record." Intent §5, principle 4: calculations are deterministic Python with tests. Stage 1's
measures are calculated by a nightly Python job and stored; a slider cannot wait for a nightly job, and a stored result
is what the owner does not want.

The danger is a second truth: if the browser's own code calculated the value while Python calculated the control
numbers, two sets of formulas would have to stay equal for ever, and the page could show a number no test had seen.

## Decision

1. **One engine, in Python, standard library only**, in one folder of the repository. The tests, the control
   calculations and the page all use this one code.
2. **It answers the page directly.** The engine is deployed beside the site as a calculation service of the hosting
   platform. It is given numbers (the stored inputs and the owner's changed assumptions) and returns the whole
   valuation. It reads no database and no figure of a company, and makes no outside call. The site's server, which
   has already checked that the reader is the owner, reads the stored inputs through `ownerOnly()` ([[REVIEW]]) and
   passes them on; the answer is not kept between requests.
   **How a request that did not come through the site's server is refused.** The service has a public address like
   every part of the site, so it must be able to tell the site's server from anyone else, and that needs one value
   only the two of them know. The site's server signs each request — its body and the time — with a key (HMAC-SHA256);
   the service checks the signature with a constant-time comparison and refuses a request with none, with a wrong one,
   or with a time more than 60 seconds old. It gives no number and no reason beyond "refused". The key is derived, by
   a fixed label, from a server-only value the project **already holds** in the hosting account for both to read, so
   the owner types no new secret; T0 names which value, from the list of names only, never reading a value. That base
   value must be a random secret of at least 32 bytes: never a variable the platform sets by itself (a deployment's
   address or id, a commit), and never a value that is public or sent to the browser. If no such value exists, or the
   two cannot read one common value, the owner adds one: a random line of at least 32 bytes made in his own window and
   pasted into the hosting account's settings, told click by click, never shown to an agent and never in the
   repository. So the service reads one value, derives the key from it and uses it for nothing else; it holds no
   data, and it does not use that value to reach a database or to act for a person.
   What the refusal protects is the plan's monthly allowance, not data: the service knows nothing it was not sent.
3. **The site calculates and rounds nothing.** For every number the engine returns the exact value and the text to
   show, rounded by one rule in Python. The page prints that text. A test fails when a shown valuation figure is not
   the engine's text.
4. **Nothing of a result is stored.** The owner's changed assumptions live in the page's address, or in a case he
   saves by name: inputs only, never a result ([[SPEC-0027-companies-stage-2-valuation]] §4m, REQ-2729). The site's
   server reads a saved case as it reads the stored figures — only through `ownerOnly()` ([[REVIEW]]), never kept
   between requests — and sends its inputs with the request; the engine still reads no database. A saved case holds
   no number the engine calculated by a rule.
5. **Proved before it is built on.** The first task of [[PLAN-0018-companies-stage-2-valuation]] puts a ten-line
   Python calculation beside the site on a preview and measures it. If it cannot be done on the present plan, or a warm
   answer takes longer than a second, this record is not followed and the owner is asked to choose the alternative
   below; nothing is built on a guess.

The owner chose this way on 2026-12-30, as his answer 1 to the questions of
[[SPEC-0027-companies-stage-2-valuation]] §9 ("your recommendation on 1 …"). This record stays `proposed` until his
`/approve adr 0120`.

## Alternatives considered

- **The formulas written a second time in the browser's language, held equal by a test.** Python stays the reference;
  a file of several thousand recorded cases is made by Python, and a test fails when the browser's code differs in the
  last shown digit of any of them. Fastest for the hand on the slider, and needs no service. Not chosen first: it is
  two calculations, every later change is made twice, and the test proves only the cases it holds. It is the fallback
  if point 5 fails.
- **Python run inside the browser** (a Python interpreter compiled for the browser). One engine. Not chosen: a
  download of several megabytes on every first visit, slow on a phone.
- **Values calculated in advance by the nightly job for a grid of slider positions.** Not chosen: it is a stored
  result, and four drivers make too many positions.

## Consequences

- (+) One set of formulas; the number on the page is the number the tests and the control calculations saw.
- (+) No AI model and no tokens are used; the cost is the hosting plan's free allowance ([[vercel-hobby]]).
- (−) A slider's answer needs the network: about a tenth of a second to a second when warm, longer on the first call
  after a pause. The page must show honestly that it is waiting, and what happened when the call fails.
- (−) The site gains a second kind of code to deploy. Whether the platform accepts a Python calculation inside the
  present site's project was read only on its documentation page on 2026-12-30
  (`https://vercel.com/docs/functions/runtimes/python`: Python 3.12 by default, dependencies from a requirements
  file) and is **not verified** until point 5.
- (−) If the engine's folder must be copied into the site's folder for deployment, a gate must prove the copy equal
  to the source.

## Verification

- The proof of point 5, with its measured times, written into the plan.
- A test that the service's answer for recorded inputs equals the engine called directly.
- The web test that every shown valuation figure is the engine's text, and that the valuation's components import no
  number formatter.
- An access test: a viewer and a reader who is not signed in get no number from the page; a request sent straight
  to the service with no signature, with a wrong signature, with a right signature over another body, or with one
  older than 60 seconds gets no number.
- A test that the stored inputs and a saved case are read only through `ownerOnly()` and that neither they nor any
  answer of the service is kept between requests.
