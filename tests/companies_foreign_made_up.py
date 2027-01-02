"""Small data files and pages of annual reports from other countries, for the tests. The cut-outs of the real ones (COVERS, SAID) hold only the cover's words
on its shares, the counts of shares and the one sentence on the depositary share, typed from the filed reports of 2026; everything else is invented."""

from __future__ import annotations

import html
from collections.abc import Iterable, Sequence
from typing import Any

from ingest.companies import sec

CIK = 11
NUMBER = "0000000011-26-000020"
MAIN = "inv-20251231.htm"
IFRS, GAAP, DEI = ("http://xbrl.ifrs.org/taxonomy/2024-03-27/ifrs-full", "http://fasb.org/us-gaap/2025", "http://xbrl.sec.gov/dei/2025")
COUNT = "dei:EntityCommonStockSharesOutstanding"

# what one fact is: (tag, value, unit or None, start or None, end, {axis: member}, decimals)
Fact = tuple[str, str, str | None, str | None, str, dict[str, str], str]


def words(tag: str, text: str, day: str = "2025-12-31", of: str = "") -> Fact:
    return (f"dei:{tag}", text, None, "2025-01-01", day, {"us-gaap:StatementClassOfStockAxis": of} if of else {}, "")


def shares(tag: str, count: str, day: str = "2025-12-31", axis: str = "", member: str = "") -> Fact:
    return (tag, count, "shares", None, day, {axis: member} if axis else {}, "0")


def money(tag: str, millions: str, currency: str, start: str | None, end: str) -> Fact:
    return (tag, f"{millions}000000", currency, start, end, {}, "-6")


def data_file(facts: Iterable[Fact], cik: int = CIK) -> bytes:
    """A report's own data file (the structured form of an annual report) with these facts."""
    contexts, units, rows = {}, {}, []
    for tag, value, unit, start, end, members, decimals in facts:
        mark = contexts.setdefault((start, end, tuple(sorted(members.items()))), f"c{len(contexts)}")
        more = ""
        if unit:
            more = f' unitRef="{units.setdefault(unit, f"u{len(units)}")}" decimals="{decimals}"'
        rows.append(f'<{tag} contextRef="{mark}"{more}>{html.escape(value)}</{tag}>')
    given = []
    for (start, end, members), mark in contexts.items():
        of = "".join(f'<xbrldi:explicitMember dimension="{axis}">{member}</xbrldi:explicitMember>' for axis, member in members)
        when = f"<startDate>{start}</startDate><endDate>{end}</endDate>" if start else f"<instant>{end}</instant>"
        given.append(f'<context id="{mark}"><entity><identifier scheme="http://www.sec.gov/CIK">{cik:010d}</identifier>'
                     f'{f"<segment>{of}</segment>" if of else ""}</entity><period>{when}</period></context>')
    for unit, mark in units.items():
        word = "shares" if unit == "shares" else "pure" if unit == "pure" else f"iso4217:{unit}"
        given.append(f'<unit id="{mark}"><measure>{word}</measure></unit>')
    return (f'<?xml version="1.0" encoding="utf-8"?><xbrl xmlns="http://www.xbrl.org/2003/instance" xmlns:xbrldi="http://xbrl.org/2006/xbrldi"'
            f' xmlns:iso4217="http://www.xbrl.org/2003/iso4217" xmlns:ifrs-full="{IFRS}" xmlns:us-gaap="{GAAP}" xmlns:dei="{DEI}"'
            f' xmlns:inv="http://invented.example/2025">{"".join(given)}{"".join(rows)}</xbrl>').encode()


def page(*sentences: str, cover: str = "Annual report") -> bytes:
    """A report's text: its cover, then pages of other words, then these sentences."""
    filling = "".join(f"<p>The {n}th paragraph says nothing of its securities.</p>" for n in range(400))
    return (f"<html><body><ix:header><ix:hidden>each ADS represents ninety shares</ix:hidden></ix:header><div>{cover}</div>{filling}"
            f"{''.join(f'<p>{one}</p>' for one in sentences)}</body></html>").encode()


# ── cut-outs of the filed reports ──────────────────────────────────────────────────────────────────────────────────
_CLASS, _ADR, _ORDINARY = "us-gaap:StatementClassOfStockAxis", "dei:AdrMember", "us-gaap:CommonStockMember"
OWN = ("ifrs-full:ComponentsOfEquityAxis", "ifrs-full:TreasurySharesMember")
ISSUED = ("ifrs-full:ComponentsOfEquityAxis", "ifrs-full:IssuedCapitalMember")
ADS = "American Depositary Shares"


def _listed(title: str, ticker: str, of: str = _ADR) -> list[Fact]:
    return [words("Security12bTitle", title, of=of), words("TradingSymbol", ticker, of=of)]


# ticker → (the company's name, the facts of its cover and notes, its text)
COVERS: dict[str, tuple[str, list[Fact], bytes]] = {
    "TM": ("TOYOTA MOTOR CORP/", [*_listed(ADS, "TM"), *_listed("Common Stock", "TM", _ORDINARY)[:1], shares(COUNT, "13033931974", "2026-03-31"),
                                  shares("ifrs-full:NumberOfSharesIssued", "15794987460", "2026-03-31"), shares("ifrs-full:NumberOfSharesOutstanding", "13033384000", "2026-03-31")],
           page("Toyota’s ADSs, each representing ten shares, have been listed on the New York Stock Exchange.",
                cover="<td>American Depositary Shares*</td><p>* Each American Depositary Share representing ten shares of the registrant’s Common Stock.</p>")),
    "TSM": ("TAIWAN SEMICONDUCTOR MANUFACTURING CO LTD", [*_listed("Common Shares, par value NT$10.00 each", "TSM", _ORDINARY), shares(COUNT, "25932524521"),
                                                          shares("ifrs-full:NumberOfSharesOutstanding", "25932500000", "2025-12-31", *ISSUED),
                                                          shares("ifrs-full:NumberOfSharesOutstanding", "5313600000", "2025-12-31", "ifrs-full:ClassesOfOrdinarySharesAxis",
                                                                 "ifrs-full:OrdinarySharesMember")],
            page("The number was calculated by including both common shares and shares held in the form of ADSs (each ADS represents five (5) common shares).",
                 "There were 5,313,450,863 common shares, represented by 1,062,690,167 ADSs.")),
    "BABA": ("Alibaba Group Holding Ltd", [*_listed(f"{ADS}, each representing eight Ordinary Shares", "BABA"), shares(COUNT, "1858037427", "2026-03-31"),
                                           shares("us-gaap:CommonStockSharesOutstanding", "18580374278", "2026-03-31")], page("Each ADS represents eight Shares.")),
    "NVO": ("NOVO NORDISK A S", [*_listed("American Depositary Receipts, each representing one B Share", "NVO"),
                                 shares(COUNT, "1074872000", "2025-12-31", _CLASS, "inv:AShares"), shares(COUNT, "3390128000", "2025-12-31", _CLASS, "inv:BShares"),
                                 shares("ifrs-full:NumberOfSharesOutstanding", "4444000000"), shares("ifrs-full:NumberOfSharesOutstanding", "4465000000", "2025-12-31", *ISSUED),
                                 shares("ifrs-full:NumberOfSharesOutstanding", "21000000", "2025-12-31", *OWN)],
            page("Each ADR represents one deposited Novo Nordisk B share.")),
    "SAP": ("SAP SE", [*_listed(f"{ADS}, each Representing one Ordinary Share, without nominal value", "SAP"), *_listed("Ordinary Shares, without nominal value", "SAP", _ORDINARY),
                       shares(COUNT, "1228504232"), shares("ifrs-full:NumberOfSharesIssued", "1229000000"), shares("ifrs-full:NumberOfTreasurySharesHeld", "61000000")],
            page("One SAP ADR currently represents one SAP SE ordinary share.",
                 cover="Ordinary Shares, without nominal value: 1,228,504,232 (as of December 31, 2025). Including 60,945,184 treasury shares.")),
    "HSBC": ("HSBC HOLDINGS PLC", [*_listed(f"{ADS}, each representing 5 Ordinary Shares of nominal value US$0.50 each", "HSBC"),
                                   *_listed("Ordinary Shares, nominal value US$0.50 each", "HSBC", _ORDINARY), shares(COUNT, "17175239862"),
                                   shares("ifrs-full:NumberOfSharesIssued", "17175239862"), shares("ifrs-full:NumberOfSharesOutstanding", "35354337", "2025-12-31", *OWN)],
             page("The capital is divided into 17,175,239,862 ordinary shares.", "Each ADS represents five HSBC Holdings ordinary shares.")),
    "SAN": ("Banco Santander, S.A.", [*_listed(f"{ADS}, each representing the right to receive one Share of Capital Stock of Banco Santander, S.A., par value euro 0.50 each", "SAN"),
                                      shares(COUNT, "14689319502"), shares("ifrs-full:NumberOfSharesIssued", "14689319502"),
                                      shares("ifrs-full:NumberOfSharesOutstanding", "11077291", "2025-12-31", *OWN)],
            page("Our share capital is represented by 14,689,319,502 shares.", "Each ADS represents the right to receive one of our shares.",
                 "To delist the American Depositary Shares (each representing five series 'B' shares of the Company) of the subsidiary in Mexico.")),
    "CNI": ("CANADIAN NATIONAL RAILWAY CO", [*_listed("Common     shares", "CNI", _ORDINARY), shares(COUNT, "614433951")], page("The common shares are listed in Toronto and New York.")),
}


# ── an invented company's report ───────────────────────────────────────────────────────────────────────────────────
def year_facts(currency: str = "EUR", revenue: str = "1000", end: str = "2025-12-31") -> list[Fact]:
    """The year of an invented company under IFRS, in millions."""
    start = f"{end[:4]}-01-01"
    return [*(money(f"ifrs-full:{tag}", value, currency, start, end) for tag, value in (
        ("Revenue", revenue), ("ProfitLossFromOperatingActivities", "200"), ("DepreciationAndAmortisationExpense", "50"), ("ProfitLoss", "135"),
        ("ProfitLossAttributableToOwnersOfParent", "130"), ("CashFlowsFromUsedInOperatingActivities", "195"))),
        *(money(f"ifrs-full:{tag}", value, currency, None, end) for tag, value in (
            ("Assets", "1500"), ("Equity", "600"), ("EquityAttributableToOwnersOfParent", "570"), ("NoncontrollingInterests", "30"), ("CashAndCashEquivalents", "120"),
            ("CurrentAssets", "600"), ("Borrowings", "400"), ("EquityAndLiabilities", "1500")))]


def cover(title: str = f"{ADS}, each representing five ordinary shares", ticker: str = "INV", count: str = "100000000", country: str = "2M") -> list[Fact]:
    return [words("DocumentPeriodEndDate", "2025-12-31"), words("EntityIncorporationStateCountryCode", country), words("Security12bTitle", title),
            words("TradingSymbol", ticker), shares(COUNT, count), shares("ifrs-full:NumberOfSharesOutstanding", count)]


def collected(facts: Sequence[Fact], number: str = NUMBER, form: str = "20-F", filed: str = "2026-03-01", into: dict[str, Any] | None = None) -> dict[str, Any]:
    """The same amounts as the SEC's collected figures give them: of the whole company only."""
    found: dict[str, Any] = into if into is not None else {"facts": {}}
    for tag, value, unit, start, end, members, _ in facts:
        if unit and not members:
            space, _, name = tag.partition(":")
            row = {"end": end, "val": int(value), "accn": number, "form": form, "filed": filed} | ({"start": start} if start else {})
            found["facts"].setdefault(space, {}).setdefault(name, {"units": {}})["units"].setdefault(unit, []).append(row)
    return found


def report(number: str = NUMBER, form: str = "20-F", filed: str = "2026-03-01", end: str = "2025-12-31", document: str = MAIN) -> dict[str, Any]:
    """The company's record with this one annual report."""
    return {"filings": {"recent": {"form": [form], "filingDate": [filed], "accessionNumber": [number], "reportDate": [end], "primaryDocument": [document], "isXBRL": [1]}}}


def put(web: Any, *, data: Any, text: Any, facts: Any, number: str = NUMBER, form: str = "20-F", filed: str = "2026-03-01", end: str = "2025-12-31", ticker: str = "INV",
        **record: Any) -> None:
    """The invented company at the stand-in of the SEC: its record, its collected figures and its report's two files."""
    web.company(CIK, ticker, facts=facts, **report(number, form, filed, end), **record)
    web.answers[sec.report_file(CIK, number, MAIN)] = text
    web.answers[sec.report_file(CIK, number, MAIN.replace(".htm", "_htm.xml"))] = data
