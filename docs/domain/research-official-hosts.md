---
id: research-official-hosts
type: domain
title: Research — the official sites of nine countries, where each address was seen and what each site's terms say
status: living
updated: 2026-12-26
related:
  - "[[SPEC-0025-research]]"
  - "[[ADR-0116-research-reads-the-web-behind-code]]"
  - "[[PLAN-0016-research]]"
  - "[[research-standards]]"
---

# Official sites for Research

The owner's order of 2026-12-26: a central bank, supervisor, resolution authority, deposit insurer, parliament or legal
database whose address does not end in `.gov` or `.gov.xx` is labelled "Press, blog or other" on a report. This file
records, for Georgia, Kazakhstan, Uzbekistan, Kyrgyzstan, Armenia, Azerbaijan, the United Kingdom, Japan and the United
States, which addresses were added to `ingest/research/hosts.txt`, where each was seen and what the site says about
automated reading and re-use; which sites are never opened; and which wait for the owner.

How it was done, all on **2026-12-26**:

- **The address** was taken from a link on a page opened in this run: IADI's list of members, the BIS list of member
  central banks, a government site that already counts as official by the `.gov.xx` rule, or the own site of an
  institution verified that way. No address was written from memory. What a source page called the institution is what
  stands here; which body is the supervisor or the resolution authority of a country was **not** established in this run
  unless the line says so.
- **robots.txt** was asked for with the reader's own name (`market-intel/1.0 (personal dashboard; document reader)`,
  `ingest/research/fetch.py`). "No file" means the site answered 404 or sent its front page instead; by the reader's rule
  a missing file forbids nothing.
- **Terms** were read through a tool that summarises a page, so each line is a short account, not the full text. Where a
  page showed no text to the tool the line says "not read".
- The label "official" changes how a source is named on a report and lets the reader open the site's front page without a
  search (`is_listed_site`). It does not override robots.txt or the "no" list: the reader obeys both on every request.
- **Not on the list does not mean not read.** A site without a line is only labelled "Press, blog or other"; when a
  search shows it, the reader opens it, and its robots.txt decides. **Never opened** are only the sites on a "no" list:
  the newsletter's (`ingest/newsletter_terms.py`) and Research's own two entries below.

## Weaker sources, for the owner to know

- **Addresses confirmed only at second step**, on the site of a body that was itself verified from IADI's or the BIS
  list, not on that list or a government site: `cbu.uz` (from `fgd.uz`), `lex.uz` (from `cbu.uz`), `nbkr.kg` (from
  `deposit.kg`), `cba.am` (from `adgf.am`), `kenesh.kg` (from `deposit.kg` and `nbkr.kg`).
- `cbar.az` was seen only on an embassy's page of links (Azerbaijan's embassy in Australia, on the foreign ministry's
  site).
- `fsa.go.jp`: that it is Japan's supervisor of banks rests on a search result of the Bank of Japan's site that was
  **not opened**. Its address was seen on the Bank's list of government bodies.

## Added to hosts.txt (14)

| Host | Institution, as the source page names it | What it is | Address seen on | robots.txt | Terms and copyright |
|---|---|---|---|---|---|
| `diagency.ge` | Deposit Insurance Agency (Georgia) | deposit insurer | IADI, list of members, <https://www.iadi.org/about-iadi/participants/list-of-members/> | allows everything | footer "2017 DIA. All Rights Reserved."; no terms page found; nothing on automated reading |
| `kdif.kz` | Kazakhstan Deposit Insurance Fund | deposit insurer | IADI, list of members | allows all but admin and login paths | footer copyright only; no terms page found |
| `cbu.uz` | Central Bank of the Republic of Uzbekistan | central bank | the deposit insurer's site <https://fgd.uz/> (its footer links it); the bank's own page names itself | closes only technical paths | footer "© 2005–2026 The Central Bank of the Republic of Uzbekistan"; no terms page found |
| `fgd.uz` | Deposit Guarantee Agency (Uzbekistan) | deposit insurer | IADI, list of members | allows everything | footer copyright only; no terms page found |
| `nbkr.kg` | National Bank of the Kyrgyz Republic | central bank | the deposit insurer's site <https://deposit.kg/en/home/> | no file | no copyright or terms statement found on the front page |
| `deposit.kg` | Deposit Protection Agency of the Kyrgyz Republic | deposit insurer | IADI, list of members | closes only admin and search; names several AI crawlers and allows them | footer copyright; a privacy page only |
| `cba.am` | Central Bank of Armenia | central bank | the deposit insurer's site <https://adgf.am/> | no file (the front page is sent instead) | terms of use, <https://www.cba.am/en/terms-of-use/>: the content is protected by copyright and belongs to the bank or its licensors; nothing on re-use or automated reading |
| `adgf.am` | Armenian Deposit Guarantee Fund | deposit insurer | IADI, list of members; the central bank's front page links it too | no file | footer copyright only; no terms page found |
| `parliament.am` | National Assembly of Armenia | parliament | the National Security Service's "Useful links", <https://nss.gov.am/en/information-center/useful-links> | allows all but `/api/` | "© 1996-2026"; no terms page found |
| `cbar.az` | Central Bank of the Republic of Azerbaijan | central bank | "Useful links" of Azerbaijan's embassy in Australia, on the foreign ministry's site, <https://canberra.mfa.gov.az/en/category/useful-links> | no file | footer "© 2026 All rights reserved."; a privacy page only |
| `boj.or.jp` | Bank of Japan | central bank | BIS, member central banks, <https://www.bis.org/about/member_cb.htm> | no file | <https://www.boj.or.jp/en/copyright.htm>: may be copied or reproduced with the Bank credited as the source; permission needed for commercial use and for images; no alteration |
| `fsa.go.jp` | Financial Services Agency (Japan) | named by the Bank of Japan as the body that regulates and supervises banks (search result of the Bank's site, not opened) | the Bank of Japan's list of government bodies, <https://www.boj.or.jp/en/about/link/gov.htm> | no file | <https://www.fsa.go.jp/en/rules/index.html>: Public Data License 1.0, the source must be cited and an edit marked as such |
| `shugiin.go.jp` | House of Representatives (Japan) | parliament, one of two chambers | the Bank of Japan's list of government bodies | no file | copyright page: may be quoted, reprinted and copied with the House named as the source; no alteration |
| `sangiin.go.jp` | House of Councillors (Japan) | parliament, one of two chambers | the Bank of Japan's list of government bodies | no file | footer copyright only; no terms page found |

## Never opened: the site's own terms forbid it (2)

Research's own "no" entries, the two lines of class `forbidden` in `ingest/research/hosts.txt` (fix round of
2026-12-26, after the review of pull request #248). `hosts.is_forbidden` reads them, so the reader refuses every
address of the host and of every name under it before any request is sent, robots.txt included, with the reason "the
terms of this site's owner do not allow reading it". SPEC-0025: a site whose recorded terms forbid such use is not read.

| Host | Institution | Address seen on | What its terms say |
|---|---|---|---|
| `fca.org.uk` | Financial Conduct Authority (United Kingdom) | <https://www.gov.uk/government/organisations/financial-conduct-authority> | its legal page (<https://www.fca.org.uk/legal>, clause 4.8) forbids using a scraper, robot, bot, spider or data-mining tool without the FCA's written consent; re-use needs written permission, except the Handbook (Open Government Licence) |
| `fscs.org.uk` | Financial Services Compensation Scheme (United Kingdom) | IADI, list of members | its terms (<https://www.fscs.org.uk/about-us/tcs-tech-info/terms-and-conditions/>, clause 3.3) forbid storing any part of the site in an electronic retrieval system without written permission; personal use only. robots.txt itself closes only search and archive |

Never opened either, by the "no" list that was there before (`ingest/newsletter_terms.py`, unchanged by this work):

- `bankofengland.co.uk`, Bank of England (address seen on the BIS list of member central banks;
  <https://www.gov.uk/government/organisations/bank-of-england>): on that list already (re-use on request). The page
  read did not say which body is the United Kingdom's prudential supervisor or resolution authority.
- `fdic.gov`, Federal Deposit Insurance Corporation (United States; IADI, list of members): official by the `.gov` rule,
  and on that list already (its terms refuse scripts).
- The other bodies of that list: the World Bank, the ADB, the AIIB, the EIB, FINMA and the Single Resolution Board
  (read from the file on 2026-12-26).

So for the United Kingdom, Research can today read only the law itself (`legislation.gov.uk`) and `gov.uk`.

## Waits for the owner: terms not read (4)

Nobody could read these four sites' terms in the run of 2026-12-26: the tool was shown no terms text. Two of them
(`lex.uz`, `e-qanun.az`) have no robots file at all; the robots files of the other two do not forbid our reader. Until the
owner decides they have **no line** in `hosts.txt`: a report calls them "Press, blog or other", their front page is not
opened without a search, and they are on **no** "no" list, because nothing is known to forbid them. If a search shows
one of them, the reader opens it like any other site and obeys its robots.txt. What is known:

| Host | Institution, as the source page names it | What it is | Address seen on | robots.txt | Terms and copyright |
|---|---|---|---|---|---|
| `lex.uz` | National database of legislation of the Republic of Uzbekistan, run by the "Adolat" centre under the Ministry of Justice | legal database | the central bank's front page <https://cbu.uz/en/> | no file | footer copyright; a page "Terms of Information" (`/en/axborot`) showed no text to the tool: not read |
| `adilet.zan.kz` | "Adilet" legal information system of Kazakhstan | legal database | the financial-market agency's page on the government site, <https://www.gov.kz/memleket/entities/ardfm?lang=en>, which links the Constitution and laws there | act pages open to robots in general; search, login and parts of `/api/` closed; crawlers that collect text for model training are refused by name (ours is not among the names) | the front page showed no text to the tool: not read. The pages are built by script, so the reader may get no text |
| `kenesh.kg` | Jogorku Kenesh of the Kyrgyz Republic | parliament | the deposit insurer's and the National Bank's sites (<https://www.nbkr.kg/index.jsp?lang=ENG>) | closes user, search and service paths; its comment says search engines and AI bots are admitted | the front page showed no text to the tool: not read |
| `e-qanun.az` | Unified Electronic Database of Legal Acts (Azerbaijan) | legal database | the Ministry of Justice, <https://justice.gov.az/en/activities/12> | no file | the front page showed no text to the tool: not read |

The owner's choice for each: label it official (put its line back), leave it as press, or put it on the "no" list.

## Not labelled official, and why (5) — not closed

These five have no line in `hosts.txt` and stand on no "no" list: they are **not** forbidden, only not called official.
If a search showed one, the reader would ask for it like any press site. What kept them off the list is what each site
did itself on 2026-12-26, and the reader meets the same on every request: a site that refuses its robots file is not
read, and a path its robots.txt closes is not asked for.

| Host | Institution | Address seen on | Why it is not labelled official |
|---|---|---|---|
| `parliament.uk` | UK Parliament | <https://www.gov.uk/government/how-government-works> | answered the reader's name with 403 and a bot check, for robots.txt too; by the reader's rule a site that refuses its robots file is not read |
| `nationalbank.kz` | National Bank of Kazakhstan | the deposit insurer's site <https://www.kdif.kz/en/> | its robots.txt closes what Research would read: the legal acts (`/en/npa`), publications and research, financial stability, statistics (63 closed paths) |
| `dic.go.jp` | Deposit Insurance Corporation of Japan | IADI, list of members; the FSA's links page | answered 403 "Request blocked", for robots.txt too |
| `japaneselawtranslation.go.jp` | Japanese Law Translation, run by the Ministry of Justice of Japan; its translations are "not official texts" | the FSA's links page, <https://www.fsa.go.jp/en/links/index.html> | every address but the front page, robots.txt and the terms included, is sent to a notice "please start from the Home page"; the terms could not be read |
| `adif.az` | Azerbaijan Deposit Insurance Fund | IADI, list of members | did not answer in this run (no connection); nothing could be checked |

## Not verified: no official page with the address was found in this run

- **Georgia, the parliament.** The government's and the National Bank's pages showed no link to it.
- **Kazakhstan, the parliament.** Not found. Government pages read in this run say a new constitution took effect on
  1 July 2026 and a single chamber, the Kurultai, replaces the Mazhilis and the Senate; its address must be looked up anew.
- **Armenia, the legal database.** A search result of the Ministry of Justice names `arlis.am` as the place of official
  publication since 1 July 2020, but the page itself answered "not found" when opened; secondary until a page is read.
- **Japan, the legal database** (the e-Gov law search): no link found on the pages read.
- **Japan, the resolution authority; the United Kingdom, the supervisor and the resolution authority; every country's
  split of roles between its bodies:** not established.

## Official already by the `.gov` or `.gov.xx` rule (no line needed)

Checked with `hosts.label` on 2026-12-26. Seen on a page of this run: `nbg.gov.ge` (National Bank of Georgia),
`matsne.gov.ge` (Legislative Herald of Georgia), `gov.kz` (the Agency for Regulation and Development of the Financial
Market: "regulating and supervising the financial market and financial institutions", its own page), `parliament.gov.uz`
and `senat.gov.uz` (the two chambers of the Oliy Majlis, linked by the central bank), `gov.kg`, `meclis.gov.az`
(opened, the page showed no text), `justice.gov.az`, `moj.gov.am`, `gov.uk`, `federalreserve.gov` (BIS list).
Counted by the rule but **not opened** in this run: `legislation.gov.uk`, the Kyrgyz Ministry of Justice's database, and
every United States site besides the two above (all end in `.gov`, so none needs a line).
