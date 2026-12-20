---
id: fmp
type: domain
title: Financial Modeling Prep — a non-adjusted historical price endpoint (not read, 2026-12-20)
status: living
updated: 2026-12-20
related:
  - "[[PLAN-0003-sell-lots-and-entered-price]]"
  - "[[ADR-0105-sales-table-and-raw-close-storage]]"
  - "[[georgia-sources]]"
---

# Financial Modeling Prep (FMP): is there a free non-adjusted price endpoint?

**Not read: FMP's own documentation could not be opened by the agent on 2026-12-20.** Nothing below is a fact about
what FMP offers; it is the record of what was tried and what is already known from elsewhere (PLAN-0003 T6, L-012).

## What was tried, 2026-12-20

Each address was asked once with the agent's page reader (no key, no login); each answered **HTTP 403 Forbidden** and
no page text was received:

- <https://site.financialmodelingprep.com/developer/docs> (the documentation's front page;
  `https://financialmodelingprep.com/developer/docs` answers 301 and points here)
- <https://site.financialmodelingprep.com/developer/docs/pricing> (the plans)
- <https://site.financialmodelingprep.com/developer/docs/stable/historical-price-eod-non-split-adjusted> (an address
  guessed from the name of the endpoint the job uses; whether such a page exists is **not known** — a 403 says
  nothing about it)

This is the same refusal [[georgia-sources]] recorded for FMP's pricing and terms pages on 2026-11-27: the site does
not answer a script.

## So, not known

- whether FMP has an endpoint that returns the close as quoted on the day (not adjusted for splits or dividends);
- whether the free plan serves it, for which tickers and how far back;
- which fields it returns.

No answer from model memory is written here in their place.

## What is known (recorded elsewhere, linked, not repeated)

- The one FMP endpoint the job uses, `…/stable/historical-price-eod/dividend-adjusted`, returns `adjOpen`, `adjHigh`,
  `adjLow`, `adjClose` and `volume` — no raw close, no split and no dividend field (seen through the owner's
  connection for SPY; `ingest/fmp.py`, [[georgia-sources]] "ETF prices").
- The owner's plan covers SPY only, and FMP's terms restrict accumulating its data ([[georgia-sources]]).

## What depends on it

Nothing. By the owner's answer of 2026-12-20 ([[PLAN-0003-sell-lots-and-entered-price]], `## გადახრები`, answer 2) the
raw close, split ratio and dividend of a ticker whose registry source is FMP come from Yahoo Finance, so this
question no longer decides anything.

## To settle it by hand

Open the documentation in a browser, signed in to the owner's FMP account, look under "Historical price" / "End of
day" for an unadjusted or non-split-adjusted endpoint, and note the address, the fields and the plan that serves it
here, with the date.
