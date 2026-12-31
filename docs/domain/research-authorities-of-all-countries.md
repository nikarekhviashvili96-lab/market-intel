---
id: research-authorities-of-all-countries
type: domain
title: Research — central banks, supervisors and deposit insurers of all countries, and the list of countries with flags
status: living
updated: 2026-12-30
related:
  - "[[research-official-hosts]]"
  - "[[country-photos-and-flags]]"
  - "[[SPEC-0025-research]]"
  - "[[ADR-0116-research-reads-the-web-behind-code]]"
---

# Authorities of all countries, and the list of countries

Which sites a report may call official, for every country alike, taken from the member lists of the BIS, IOSCO and IADI.
All pages were read on **2026-12-30**. The addresses were taken by code out of the pages' own links, none from memory and
none from a summary. The lines are in `ingest/research/hosts.txt`; each says where its address was seen.

**What the label is.** Only a name on the report. It does not say that a site allows reading: the reader asks for each
site's robots.txt at every request and obeys it. The terms of these sites were therefore **not** read one by one, and
this record does not say what they are. Sites already known to forbid reading have no line (below).

## The lists, and what their owners say

| List | Address | Entries | robots.txt | Terms |
|---|---|---|---|---|
| BIS members | <https://www.bis.org/about/organisation/members> | 63 | open for this page | <https://www.bis.org/about/terms-conditions>: "Users may download, display, print out, photocopy or redistribute any BIS Material for non-commercial purposes." |
| BIS, Basel Committee members | <https://www.bis.org/committees/bcbs/governance> | 52 links | open | the same |
| BIS, CPMI members | <https://www.bis.org/committees/cpmi/governance> | 30 links | open | the same |
| IOSCO ordinary members | <https://www.iosco.org/about/?subsection=membership&memid=1> (7 pages) | 134 | open for all robots in general; closed by name to a list of training crawlers, among them ClaudeBot and anthropic-ai; "Content-Signal: search=yes,ai-train=no,use=reference" | <https://www.iosco.org/about/?subsection=terms-and-conditions>: "Users may download, display, print out, photocopy or redistribute IOSCO Material for non-commercial purposes." |
| IOSCO associate members | the same with `memid=2` (2 pages) | 35 | the same | the same |
| IADI members | <https://www.iadi.org/about-iadi/participants/list-of-members/> | 110 | closes only the administration | <https://www.iadi.org/terms-conditions/>: "Users may download, display, print out, photocopy or redistribute any IADI Material for non-commercial purposes." |
| IADI associates | <https://www.iadi.org/about-iadi/participants/list-of-associates/> | 11 | the same | the same |

None of the three forbids taking names and addresses. All three allow **non-commercial** use; if the product is ever
sold, this must be looked at again.

**IOSCO's robots.txt closes its site to AI crawlers it names.** Its two lists were read once, by hand order of the owner, for
the names and addresses of its members only, with a plain client. Nothing else of the site was read, nothing was used for
training, and Research does not go there because of this list.

**The BIS page with the central banks of the whole world is gone.** `bis.org/cbanks.htm` and the "central bank hub" answer
404 since the BIS renewed its site, and no page in its site map replaces them. The BIS lists that remain cover members only.

**Second source for the central banks that are missing there:** the Bank of Japan's page of overseas central banks,
<https://www.boj.or.jp/en/about/link/cb.htm> (121 central banks; no robots.txt). Its terms,
<https://www.boj.or.jp/en/copyright.htm>: "The information included in the site may be copied or reproduced with the
exceptions below. When copying or reproducing, the source, the Bank of Japan, should be explicitly credited." (excepted:
commercial purposes, images). Some of its addresses are old, so it was used only where no BIS member list has the country.

**Third way:** a link on the front page of an authority that is itself on a list. Each such line names that page.

## Counts

| | Hosts |
|---|---|
| New lines | **261** (262 were found; `dib.go.tz` was left out) |
| - from a member list | 222 |
| - from the Bank of Japan's page only | 26 |
| - from the front page of a listed authority | 8 |
| - a new address the listed one leads to, whose certificate it shows, or under which it stands | 6 |
| No line needed: `.gov`, `.gov.xx` or `europa.eu` | 98 |
| Already in the list | 9 |
| Closed, no line | 7 |
| No DNS answer, no line | 8 (4 of them official by the `.gov.xx` rule anyway) |

IOSCO's third category, the affiliate members (exchanges, associations, funds), was not taken at all.

## Left out, and why

- **Closed by their own terms** (`ingest/newsletter_terms.py` and the class "forbidden"): `bankofengland.co.uk`,
  `fca.org.uk`, `fscs.org.uk`, `finma.ch`, `fdic.gov`, `worldbank.org`, `adb.org`. None was asked for anything.
- **No DNS answer:** `nbg.ge`, `finreg.kz`, `fsa.kg`, `qfma.org.qa`; and, official by the rule, `siv.bcp.gov.py`,
  `cbirc.gov.cn`, `ambd.gov.bn`, `banquecentrale.gov.sy`. The lists still show these addresses.
- **Parked, now advertising pages:** `cmsa-tz.org` (IOSCO's list; `cmsa.go.tz` stands in its place) and `vidic.vg`
  (IADI's list; no other address found).
- **Not an authority:** `bdb.de`, a private association of banks; `uasa.ae`, a union of authorities.
- **Whose site it is could not be seen:** `sbif.cl`, `bnm.org`, `bot-tz.org`, `bangladesh-bank.org` (old addresses that did
  not answer or refused), `ldif.odoo.com` (a page on a software company's shared site, 404).
- **For the owner:** `cb.govsomaliland.org`, an IADI associate from a territory without an ISO 3166-1 code.
- **Members without an address on the list:** IOSCO: Vietnam. IADI: Algeria, Botswana, Cabo Verde, Malawi, Mauritania,
  Namibia, Sudan.
- **Two portals many bodies share:** `ipab.org.mx` leads to `gob.mx`, `smv.gob.pe` to `gob.pe`. Only the bodies' own names
  have lines, so the pages they lead to are not called official.

## How the hosts were checked

Each host was looked at once: DNS, robots.txt, then the front page where robots.txt allows it; one request at a time per
site, two seconds apart, with a generic client name. The page titles were read for parked sites. For **71** of the 262
only DNS answered (robots.txt refused or closed the page, no connection, or a certificate the computer could not check):
for these "not parked" is **not confirmed**. `dib.go.tz` (IADI's list) answered with a web server's default page, so
it has **no line**.

## Weaker points

- Some deposit insurers are run by the banks themselves or are companies (for example in Argentina, Brazil, Germany, Italy,
  Norway, Switzerland; in the United States the insurer of one state's credit unions). They have the label because they are
  members of IADI, the source chosen; no judgement was made about each.
- IOSCO lists two ministries of Japan (`maff.go.jp`, `meti.go.jp`) as members; the label covers all of their sites.
- `adgm.com` is the site of a whole financial centre, of which the listed supervisor is a part.
- Banking supervisors that are neither the central bank nor a member of one of the lists are missing.
- **No address of a central bank was found for 66 of the countries and territories in the list.** Some have none of their
  own or share one: Andorra, Afghanistan, Antigua & Barbuda, Albania, Burundi, Bhutan, Belize, Congo - Kinshasa, Central
  African Republic, Congo - Brazzaville, Cameroon, Cuba, Dominica, Eritrea, Ethiopia, Fiji, Micronesia, Gabon, Grenada,
  Guernsey, Gibraltar, Gambia, Guinea, Equatorial Guinea, Haiti, Isle of Man, Jersey, Kiribati, Comoros, St. Kitts & Nevis,
  North Korea, St. Lucia, Liechtenstein, Liberia, Libya, Monaco, Moldova, Montenegro, Madagascar, Marshall Islands, Myanmar,
  Mauritania, Maldives, Nigeria, Nauru, Panama, Palau, Solomon Islands, Seychelles, Somalia, South Sudan, São Tomé &
  Príncipe, Turks & Caicos Islands, Chad, Tajikistan, Timor-Leste, Turkmenistan, Tonga, Tuvalu, Taiwan, Tanzania, Vatican
  City, St. Vincent & Grenadines, British Virgin Islands, Vanuatu, Kosovo. An address that ends in `.gov.xx` is official
  without a line.

## The list of countries

`countries.json`, 211 entries: 193 members of the United Nations; the two observers (Vatican City, Palestine); Kosovo,
Taiwan, Hong Kong and Macao; ten territories whose own supervisor is on one of the lists: Bermuda and the British Virgin
Islands (IOSCO, IADI), Curaçao and Sint Maarten (IOSCO, IADI: one central bank for both), the Cayman Islands, Gibraltar,
Guernsey, Jersey, the Isle of Man, the Turks & Caicos Islands (IOSCO); the Euro area (`ea`) and the European Union (`eu`).
The list of UN members was written by hand and counted (193), not fetched.

- **Names in English and Georgian:** Unicode CLDR 48 through Node's `Intl.DisplayNames`; the short form for Hong Kong,
  Macao, Myanmar and Palestine; "Euro area" where CLDR says "Eurozone".
- **Other names:** 25 from CLDR's own variants (<https://github.com/unicode-org/cldr-json>, `territories.json`, en and ka),
  the rest (161) a hand-written list of well-known names. The Georgian ones in it were not checked by a Georgian reader.
- **No name belongs to two countries** (checked by code, letters without accents, case or signs). So a name that differs
  only by accents stands once ("Türkiye" also stands for "Turkiye"): the search must compare the same way.
- **Shared short names** stand apart under "shared": Congo and Korea lead to two countries each; Guinea to three, though it
  is also the full name of one (the first).

## Flags

201 drawings of flag-icons 7.10.0 (MIT) and the ten the site had; source, licence and checks: `LICENCE-NOTE.md`. All 211
were looked at on one sheet: each drew, none empty or broken, each beside its right name. Afghanistan has the three-colour
flag of the former republic, Syria the green, white and black one with three stars.
