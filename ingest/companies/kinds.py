"""What a company is, found by rule (SPEC-0028 REQ-2806, section 4a; PLAN-0019 T1): group, registered country, main country, sector, currency,
accounting rules and kind, each with where it comes from in words for the owner. No AI model takes part, and nothing is guessed: what was not read says so.

The kind needs two witnesses, the industry code and the accounts. They agree: it is set. They disagree, or one is missing: it is proposed, and the
owner confirms. A bank's accounts have net interest income as a line and no current assets; an ordinary company's are the reverse (seen on
2027-01-02 in the reports of JPMorgan Chase, M&T Bank, HSBC and Santander, and of Toyota, TSMC, SAP, Novo Nordisk, Alibaba and the first ten).

THE MAIN COUNTRY IS ALWAYS A PROPOSAL until the owner confirms it; the table refuses anything else (supabase/migrations/20270102000100).
"""

from __future__ import annotations

import datetime as dt
import re
from collections import Counter
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from ingest.companies.figures import accounting_rules
from ingest.companies.industries import FINANCIAL, NO_BANKS_CODE, NOT_FINANCIAL, financial_kind
from ingest.companies.sec import NAME_OF, Record
from ingest.companies.sentences import percent

ORDINARY, NETWORK, BANK, INSURER, OTHER = KINDS = ("ordinary", "payment_network", "bank", "insurer", "other_financial")
TRAITS = ("group", "registered_country", "main_country", "sector", "currency", "accounting_rules", "kind")
SET, PROPOSED, STANDS_IN, NOT_READ = "set", "proposed", "stands in", "not read"
# The short named list (section 4a): the SEC's number → a word its name must hold, so that a wrong number here names nobody. Visa's number stands in
# docs/domain/companies-stage-3-sources.md section 5; Mastercard's is FROM MEMORY. Each is checked against its accounts as well.
NETWORKS = {"1403161": "VISA", "1141391": "MASTERCARD"}
OF_CODE = {"bank": BANK, "insurer": INSURER, "other": OTHER}
A_YEAR = dt.timedelta(days=380)
# What the company's money says of a country, only to ask the owner to look: a currency with one country, as far as it has one
MONEY_OF = {"USD": "US", "JPY": "JP", "TWD": "TW", "DKK": "DK", "CAD": "CA", "CNY": "CN", "GBP": "GB", "CHF": "CH", "SEK": "SE", "NOK": "NO", "KRW": "KR",
            "INR": "IN", "BRL": "BR", "MXN": "MX", "AUD": "AU", "HKD": "HK", "ILS": "IL", "SGD": "SG", "ZAR": "ZA", "GEL": "GE"}
WORDS = {"us_gaap": "US accounting rules", "ifrs": "IFRS"}


@dataclass(frozen=True)
class Trait:
    name: str
    value: str | None
    standing: str
    source: str


@dataclass(frozen=True)
class Accounts:
    """What the newest balance sheet in the SEC's figures says of the kind of company, its rules and its money."""

    end: dt.date  # the balance sheet's day
    rules: str  # "us_gaap" or "ifrs"
    currency: str
    beside: tuple[str, ...]  # other currencies the same balance sheet stands in
    lends: bool  # net interest income stands as a line
    current: bool  # current assets stand as a line
    deposits: bool  # customers' deposits stand as a line


@dataclass(frozen=True)
class Share:
    """The largest share of assets in a report's note on segments."""

    country: str
    share: Decimal  # 0 to 1
    note: str  # the note's name
    quote: str


_NAMES = {  # the word → its names under US rules and under IFRS
    "lends": ("InterestIncomeExpenseNet", "InterestRevenueExpense"),
    "current": ("AssetsCurrent", "CurrentAssets"),
    "deposits": ("Deposits", "DepositsFromCustomers"),
}


def accounts_of(facts: Any) -> Accounts | None:
    """From the SEC's figures of one company; None when they hold no balance sheet. The form is not asked: Canadian National's annual figures
    stand under 6-K. A line counts when it stands within a year of the newest balance sheet."""
    found: list[tuple[dt.date, str]] = []
    try:
        spaces = {space: tags for space, tags in facts["facts"].items() if space in ("us-gaap", "ifrs-full")}
        for space, tags in spaces.items():
            found += [(end, space) for end, _ in _ends(tags, "Assets")]
        if not found:
            return None
        end, space = max(found)
        at = 0 if space == "us-gaap" else 1
        tags = spaces[space]
        money = Counter(unit for _, unit in _ends(tags, "Assets"))  # a sum in another currency for the reader's ease has fewer days than the report's own
        units = sorted({unit for day, unit in _ends(tags, "Assets") if day == end}, key=lambda unit: (-money[unit], unit))
        stands = {word: any(day > end - A_YEAR for day, _ in _ends(tags, names[at])) for word, names in _NAMES.items()}
    except (KeyError, TypeError, AttributeError, ValueError):
        return None
    return Accounts(end, "us_gaap" if at == 0 else "ifrs", units[0], tuple(units[1:]), **stands)


def _ends(tags: dict[str, Any], name: str) -> list[tuple[dt.date, str]]:
    """The last day and the unit of every figure under the name."""
    return [(dt.date.fromisoformat(row["end"]), unit) for unit, rows in tags.get(name, {"units": {}})["units"].items() if re.fullmatch(r"[A-Z]{3}", unit)
            for row in rows]


def of_the_us(facts: Any) -> bool:
    """THE ONE RULE OF THE GROUP "US companies": its newest report is a 10-K or a 10-Q, and it stands under US accounting rules. Every other company is
    "Other", also one that reports under US rules on a 20-F (Alibaba) or a 40-F (Canadian National). The site takes the group stored by this rule."""
    return accounting_rules(facts) == "us_gaap"


def financial_of(kind: str | None, code: str, chosen: str | None) -> str | None:
    """Whether the company is handled as a financial one, whose figures are not read, and as which. ONLY the owner's word or the industry code does that: a
    kind proposed from the accounts alone stays a proposal and stops no figure."""
    word = chosen or (kind if financial_kind(code) else None)
    return {of: name for name, of in OF_CODE.items()}.get(word or "")


def kind_of(cik: str, name: str, code: str, accounts: Accounts | None) -> Trait:
    """The kind by the industry code and the accounts together."""
    def said(value: str, standing: str, why: str) -> Trait:
        return Trait("kind", value, standing, f"{why}.")

    code = code.zfill(4) if code else ""
    named = f"The SEC’s industry code {code}" if code else "No industry code in the SEC’s record"
    by_code = None if not code or code in NOT_FINANCIAL or code.startswith(NO_BANKS_CODE) else OF_CODE.get(FINANCIAL.get(code[:2], ""))
    bank = accounts is not None and accounts.lends and not accounts.current
    ordinary = accounts is not None and accounts.current and not accounts.lends
    read = ("its accounts were not read" if accounts is None
            else f"its balance sheet of {accounts.end.isoformat()} has {'' if accounts.current else 'no '}current assets, and its accounts have "
                 f"{'a' if accounts.lends else 'no'} net interest line")
    if (word := NETWORKS.get(cik)) and word in name.upper():
        checked = f"On the short list of payment networks; {read}"
        if accounts is not None and ordinary and not accounts.deposits:
            return said(NETWORK, SET, f"{checked} and no customers’ deposits")
        return said(NETWORK, PROPOSED, checked)
    if by_code == BANK:
        if bank:
            return said(BANK, SET, f"{named} is a bank’s, and {read}")
        if ordinary:
            return said(ORDINARY, PROPOSED, f"{named} is a bank’s, but {read}, as an ordinary company’s do")
        return said(BANK, PROPOSED, f"{named} is a bank’s, but {read}")
    if by_code == INSURER:
        return said(INSURER, PROPOSED, f"{named} is an insurer’s; no rule for an insurer’s accounts is tested yet")
    if by_code == OTHER:
        return said(OTHER, SET if bank else PROPOSED, f"{named} is that of another financial company, and {read}")
    if code.startswith(NO_BANKS_CODE):
        if ordinary:
            return said(ORDINARY, SET, f"{named} stands for services around deposits and settles nothing; {read}")
        return said(BANK if bank and accounts and accounts.deposits else OTHER, PROPOSED, f"{named} stands for services around deposits and settles nothing; {read}")
    if accounts is not None and bank and accounts.deposits:
        return said(BANK, PROPOSED, f"{named} is not a bank’s, but {read}, and customers’ deposits")
    # with current assets a net interest line beside them changes nothing: an ordinary company may print one (a maker of cars with a finance arm)
    # some ordinary companies print no current assets (a maker of machines with a bank of its own), so this alone makes no bank
    return said(ORDINARY, SET if code and accounts is not None and accounts.current else PROPOSED, f"{named} is no financial company’s, and {read}" if code else f"{named}; {read}")


def traits_of(record: Record, cik: str, accounts: Accounts | None, us: bool, *, cover: str | None = None, assets: Share | None = None) -> tuple[Trait, ...]:
    """All seven, in the order of TRAITS. `us`: its newest report is one a US company files, under US rules. `cover`: the country of incorporation on
    its newest annual report's own cover, and `assets`: the largest share of its note on segments; None where they were not read."""
    registered = _registered(record, us, cover)
    return (
        Trait("group", "us" if us else "other", SET, "Its newest report is a 10-K or 10-Q under US accounting rules." if us
              else f"It reports to the SEC on form {record.annual_form}." if record.annual_form in ("20-F", "40-F") else "No 10-K or 10-Q under US accounting rules is its newest report."),
        registered,
        _main(record, registered, accounts, assets),
        Trait("sector", record.industry, SET, f"The SEC’s words for its industry code {record.industry_code}.") if record.industry
        else Trait("sector", None, NOT_READ, "The SEC’s record has no words for its industry."),
        _currency(accounts),
        Trait("accounting_rules", accounts.rules, SET, f"Its balance sheet of {accounts.end.isoformat()} stands under the names of {WORDS[accounts.rules]}.") if accounts
        else Trait("accounting_rules", None, NOT_READ, "The SEC’s figures of it hold no balance sheet."),
        kind_of(cik, record.name, record.industry_code, accounts),
    )


def _currency(accounts: Accounts | None) -> Trait:
    if accounts is None:
        return Trait("currency", None, NOT_READ, "The SEC’s figures of it hold no balance sheet.")
    beside = f", which also stands in {' and '.join(accounts.beside)} for the reader’s ease" if accounts.beside else ""
    return Trait("currency", accounts.currency, SET, f"The currency of its balance sheet of {accounts.end.isoformat()}{beside}.")


def _registered(record: Record, us: bool, cover: str | None) -> Trait:
    """The cover is what the company itself filed, so it goes before the SEC's record: Alibaba's record says Hong Kong, its cover the Cayman Islands."""
    def said(value: str | None, standing: str, why: str) -> Trait:
        return Trait("registered_country", value, standing, why)

    held = record.registered_country
    if cover:
        if held in (None, cover):
            return said(cover, SET, f"The cover of its newest annual report{'' if held is None else ', and the SEC’s record says the same'}.")
        return said(cover, PROPOSED, f"The cover of its newest annual report; the SEC’s record says {NAME_OF[held]}.")
    if held is None:
        return said(None, NOT_READ, "The SEC’s record names no country of registration that we know for certain.")
    if us and held == "US":
        return said(held, SET, "The state of incorporation in the SEC’s record.")
    return said(held, PROPOSED, "The SEC’s record alone; the cover of its annual report was not read.")


def _main(record: Record, registered: Trait, accounts: Accounts | None, assets: Share | None) -> Trait:
    home = MONEY_OF.get(accounts.currency) if accounts else None
    look = f" Look at it: the report is in {accounts.currency}, not in the money of that country." if accounts and home and registered.value and home != registered.value else ""
    seat = f" Its business address is in {NAME_OF[record.business_country]}." if record.business_country and registered.value and record.business_country != registered.value else ""
    if assets:
        return Trait("main_country", assets.country, PROPOSED, f"The largest share of assets, {percent(assets.share)}, in “{assets.note}”: “{assets.quote}”"[:1000])
    if registered.value:
        return Trait("main_country", registered.value, STANDS_IN, f"The registered country: no assets by country were read.{seat}{look}")
    if record.business_country:
        return Trait("main_country", record.business_country, STANDS_IN, "The country of its business address in the SEC’s record: no assets by country and no registered country were read.")
    return Trait("main_country", None, NOT_READ, "Neither assets by country nor a registered country nor a business address was read.")
