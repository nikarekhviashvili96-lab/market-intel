"""Small data files and pages of annual reports from other countries, for the tests. The cut-outs of the real ones (COVERS) hold only the cover's words
on its shares, the counts of shares and the sentences on them, copied from the filed reports of 2026; everything else is invented."""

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
# Banco Santander's report on its former subsidiary in Mexico, which it calls "the Company" there
SUBSIDIARY = ("On November 30, 2022, an Extraordinary Shareholders' Meeting of Banco Santander México, was held at which it was approved (a) to cancel the registration of all of the shares"
              " representing the capital stock of the Company in the National Securities Registry (RNV) maintained by the National Banking and Securities Commission and to delist them from"
              " the Mexican Stock Exchange (Bolsa Mexicana de Valores, S.A.B. de C.V.), and (b) delist the American Depositary Shares (each representing five series 'B' shares of the"
              " Company) from the New York Stock Exchange and delist the Company's series 'B' shares and such American Depositary Shares from registration with the US Securities and"
              " Exchange Commission; and (c) to conduct certain tender offers for the series 'B' shares.")
ADS = "American Depositary Shares"
_CLASS, _EQUITY = "ifrs-full:ClassesOfShareCapitalAxis", "ifrs-full:ComponentsOfEquityAxis"
_ADR, _ORDINARY, _ISSUED, _OWN = "dei:AdrMember", "ifrs-full:OrdinarySharesMember", "ifrs-full:IssuedCapitalMember", "ifrs-full:TreasurySharesMember"
_STANDING = "ifrs-full:NumberOfSharesOutstanding"


def _listed(title: str, ticker: str = "", of: str = "", axis: str = _CLASS, day: str = "2025-12-31") -> list[Fact]:
    """A security on the cover, as the filed file gives it: for its class of shares, or for none where the cover lists one security only."""
    members = {axis: of} if of else {}
    rows = [("dei:Security12bTitle", title, None, "2025-01-01", day, members, "")]
    return [*rows, ("dei:TradingSymbol", ticker, None, "2025-01-01", day, members, "")] if ticker else rows


# ticker → (the company's name in the SEC's record, the facts of its cover and notes, its text). Every fact has the name, the members (a company's own
# under the prefix "inv") and the number of the filed data file, and every sentence stands so in the filed report, cut at its ends alone.
COVERS: dict[str, tuple[str, list[Fact], bytes]] = {
    "TM": ("TOYOTA MOTOR CORP/", [*_listed(ADS, "TM", _ADR, day="2026-03-31"), *_listed("Common Stock", "", _ORDINARY, day="2026-03-31"), shares(COUNT, "13033931974", "2026-03-31"),
                                  shares("ifrs-full:NumberOfSharesIssued", "15794987460", "2026-03-31", _CLASS, _ORDINARY), shares(_STANDING, "13033384000", "2026-03-31")],
           page("Toyota’s ADSs, each representing ten shares of Toyota common stock, are listed on the New York Stock Exchange, or NYSE, under the ticker symbol “TM.”",
                "Since September 29, 1999, American Depositary Shares, each equal to ten shares of Toyota’s common stock, have been traded and listed on the New York Stock Exchange"
                " through a sponsored ADS facility operated by The Bank of New York Mellon, as Depositary.",
                cover="<p>* Each American Depositary Share representing ten shares of the registrant’s Common Stock.</p>")),
    "TSM": ("TAIWAN SEMICONDUCTOR MANUFACTURING CO LTD", [
        *_listed("Common Shares", "TSM"), shares(COUNT, "25932524521"), shares("ifrs-full:NumberOfSharesIssuedAndFullyPaid", "25932500000"),
        shares(_STANDING, "25932500000", "2025-12-31", _EQUITY, _ISSUED), shares(_STANDING, "5313600000", "2025-12-31", _CLASS, _ORDINARY),
        shares(_STANDING, "1062700000", "2025-12-31", _CLASS, "inv:AmericanDepositorySharesMember")],
            page("The percentage of shares held by each individual as to the total outstanding common shares of the Company was calculated by including both common shares and shares"
                 " held in the form of ADSs (each ADS represents five (5) common shares) held by such individuals.",
                 "As of February 28, 2026, 5,313,450,863 common shares, represented by 1,062,690,167 ADSs, were registered in the name of a nominee of Citibank, N.A.,"
                 " the depositary under our ADS deposit agreement.")),
    "BABA": ("Alibaba Group Holding Ltd", [
        *_listed(f"{ADS}, each representing eight Ordinary Shares", "BABA", _ADR, "us-gaap:StatementClassOfStockAxis", "2026-03-31"), shares(COUNT, "1858037427", "2026-03-31"),
        shares("us-gaap:CommonStockSharesIssued", "18580374278", "2026-03-31"), shares("us-gaap:CommonStockSharesOutstanding", "18580374278", "2026-03-31"),
        shares("us-gaap:CommonStockSharesOutstanding", "18580374278", "2026-03-31", "us-gaap:StatementEquityComponentsAxis", "us-gaap:CommonStockMember")],
             page("Our ADSs have been listed on the NYSE since September 19, 2014 under the symbol “BABA.” Each ADS represents eight Shares.")),
    "NVO": ("NOVO NORDISK A S", [
        *_listed("American Depositary Receipts, each representing one B Share", "NVO", "inv:AmericanDepositaryReceiptsMember"),
        *_listed("B shares, nominal value DKK 0.10 each", "", "inv:BShareCapitalMember"), shares(COUNT, "1074872000", "2025-12-31", _CLASS, "inv:AShareCapitalMember"),
        shares(COUNT, "3390128000", "2025-12-31", _CLASS, "inv:BShareCapitalMember"), shares(_STANDING, "4444000000"),
        shares(_STANDING, "4465000000", "2025-12-31", _CLASS, _ISSUED), shares(_STANDING, "21000000", "2025-12-31", _CLASS, _OWN),
        shares(_STANDING, "1075000000", "2025-12-31", _CLASS, "inv:AShareCapitalMember"), shares(_STANDING, "3390000000", "2025-12-31", _CLASS, "inv:BShareCapitalMember")],
            page("Each ADR represents one deposited Novo Nordisk B share. One ADR carries the same voting rights as one Novo Nordisk B share.")),
    "SAP": ("SAP SE", [
        *_listed(f"{ADS}, each Representing one Ordinary Share, without nominal value", "SAP", "inv:AmericanDepositarySharesMember"),
        *_listed("Ordinary Shares, without nominal value", "SAP", _ORDINARY), shares(COUNT, "1228504232"), shares("ifrs-full:NumberOfSharesIssued", "1229000000"),
        shares("ifrs-full:NumberOfSharesIssuedAndFullyPaid", "1229000000", "2025-12-31", _EQUITY, _ISSUED),
        shares("ifrs-full:NumberOfTreasurySharesHeld", "61000000", "2025-12-31", _EQUITY, _OWN)],
            page("One SAP ADR currently represents one SAP SE ordinary share.",
                 cover="<p>Ordinary Shares, without nominal value: 1,228,504,232 (as of December 31, 2025)**</p><p>** Including 60,945,184 treasury shares.</p>")),
    "HSBC": ("HSBC HOLDINGS PLC", [
        *_listed(f"{ADS}, each representing 5 Ordinary Shares of nominal value US$0.50 each (US4042804066)", "HSBC", "inv:AmericanDepositorySharesMember"),
        *_listed("Ordinary Shares, nominal value US$0.50 each (GB0005405286)", "HSBC", _ORDINARY), shares(COUNT, "17175239862"),
        shares(_STANDING, "17175239862", "2025-12-31", _CLASS, _ORDINARY),
        (_STANDING, "35354337", "shares", None, "2025-12-31", {_EQUITY: _OWN, "dei:LegalEntityAxis": "inv:HSBCHoldingsMember"}, "0")],
             page("The nominal value of HSBC Holdings’ issued share capital paid up at 31 December 2025 was $8,587,619,931 divided into 17,175,239,862 ordinary shares of $0.50 each"
                  " and one non-cumulative preference share of £0.01.", "At 31 December 2025, retained earnings included 35,354,337 own shares held.",
                  "Each ADS represents five HSBC Holdings ordinary shares.")),
    "SAN": ("Banco Santander, S.A.", [
        *_listed(f"{ADS}, each representing the right to receive one Share of Capital Stock of Banco Santander, S.A., par value euro 0.50 each", "SAN",
                 "inv:ADRAmericanDepositaryReceiptMember"),
        *_listed("Shares of Capital Stock of Banco Santander, S.A., par value euro 0.50 each", "", _ORDINARY), shares(COUNT, "14689319502"), shares(_STANDING, "14689319502"),
        shares(_STANDING, "11077291", "2025-12-31", _EQUITY, _OWN)],
            page("As at 31 December 2025, Banco Santander's share capital amounted to EUR 7,344,659,751, divided into 14,689,319,502 shares.", "Each ADS represents one of our shares and is"
                 " evidenced by an American Depositary Receipt or 'ADR.'", SUBSIDIARY)),
    "CNI": ("CANADIAN NATIONAL RAILWAY CO", [*_listed("Common     shares", "CNI"), shares(COUNT, "614433951")],
            page(cover="At December 31, 2025, 614,433,951 common shares were issued and outstanding.")),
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
