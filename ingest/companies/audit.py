"""The audit checks (SPEC-0026 REQ-2604; PLAN-0017 T2): does the balance sheet balance, does the cash flow tie, do the
subtotals add up. They run on every document and period, on the figures of that one document, and change no figure.

A check passes when the difference is no more than one unit of the amounts as reported. One that lacks a figure is "not checked",
with the missing line named; it is never counted as passed. One difference has a cause a document can name itself: opening cash and
the change may miss the closing cash by exactly the cash of a business held for sale, where the document files that line (version 2).
"""

from __future__ import annotations

import datetime as dt
from collections.abc import Iterable
from dataclasses import dataclass
from decimal import Decimal

from ingest.companies.figures import SMALLER, Document, Figure, Figures, Gap
from ingest.companies.registry import Line

RULES_VERSION = 3  # raised when a check itself changes: every report is then checked again (companies.checks.rules_version)
HELD_FOR_SALE = "cash_held_for_sale"
PASSED, FAILED, NOT_CHECKED = "passed", "failed", "not checked"
BALANCE = "the balance sheet balances"
CASH_FLOWS = "the cash flows add up to the change in cash"
CASH_HELD = "the cash of the cash flow statement is the cash of the balance sheets"
# a subtotal → its parts with their signs. Only those whose parts are complete by their meaning: which single lines make
# up, say, the current assets differs from company to company, so a sum of the ones we know would fail without a fault.
SUBTOTALS: dict[str, tuple[tuple[int, str], ...]] = {
    "gross_profit": ((1, "revenue"), (-1, "cost_of_revenue")),
    "net_income_all": ((1, "net_income"), (1, "net_income_outside")),
    "total_assets": ((1, "current_assets"), (1, "non_current_assets")),
    "total_liabilities": ((1, "current_liabilities"), (1, "non_current_liabilities")),
    "equity_all": ((1, "equity"), (1, "non_controlling_interests")),
}
_UNITS = (Decimal(1_000_000), Decimal(100_000), Decimal(1_000))
_DAY = dt.timedelta(days=1)


@dataclass(frozen=True)
class Check:
    name: str
    document: Document
    start: dt.date | None
    end: dt.date
    status: str
    difference: Decimal | None = None
    because: str = ""


def rounding(values: Iterable[Decimal]) -> Decimal:
    """One unit of the amounts as reported: millions when every amount is in whole millions, and so on down to one."""
    amounts = [value for value in values if value]
    return next((unit for unit in _UNITS if amounts and all(value % unit == 0 for value in amounts)), Decimal(1))


class _Missing(Exception):
    pass


class _Statements:
    """The figures of one document."""

    def __init__(self, document: Document, figures: list[Figure], lines: dict[str, Line], gaps: Iterable[Gap] = ()) -> None:
        self.document, self.lines = document, lines
        # an amount the document files under the line's name and that is proven not to be the line: the check says why it cannot run
        self.refused = {(gap.line, gap.start, gap.end): "; ".join(gap.missing) for gap in gaps if gap.document == document and any(SMALLER in name for name in gap.missing)}
        self.said: dict[tuple[str, dt.date | None, dt.date], str] = {}  # what a check that passed has to say
        # a stand-in is worked out from other names of the document (a total less a part, a wider name): a check on it would prove nothing
        self.by = {(figure.line, figure.start, figure.end): figure for figure in figures if not figure.stand_in}
        flows = [figure for figure in figures if figure.start]
        self.end = max((figure.end for figure in flows or figures))
        self.start = min((figure.start for figure in flows if figure.start and figure.end == self.end), default=None)

    def periods(self, line: str) -> list[tuple[dt.date | None, dt.date]]:
        """Every period the document gives this line for, and the document's own: there a missing line is said."""
        own = {(self.start, self.end)} if self.lines[line].period == "flow" else {(None, self.end)}
        return sorted({(start, end) for name, start, end in self.by if name == line} | own, key=lambda period: (period[1], period[0] or dt.date.min))

    def figure(self, line: str, start: dt.date | None, end: dt.date, day: str = "") -> Decimal:
        found = self.by.get((line, start, end))
        if found is None:
            why = f": {self.refused[(line, start, end)]}" if (line, start, end) in self.refused else ""
            raise _Missing(f"{self.lines[line].name}{day} is not in this document{why}")
        return found.value

    def check(self, name: str, start: dt.date | None, end: dt.date) -> Check:
        try:
            differences, used = self._compare(name, start, end)
        except _Missing as missing:
            return Check(name, self.document, start, end, NOT_CHECKED, because=str(missing))
        worst = max(differences, key=abs)
        passed = abs(worst) <= rounding(used)
        return Check(name, self.document, start, end, PASSED if passed else FAILED, worst, self.said.get((name, start, end), "") if passed else "")

    def _compare(self, name: str, start: dt.date | None, end: dt.date) -> tuple[list[Decimal], list[Decimal]]:
        """The differences that must be nothing, and the amounts they come from."""
        if name == BALANCE:
            return self._balance(end)
        if name == CASH_FLOWS:
            parts = [self.figure(line, start, end) for line in ("operating_cash_flow", "investing_cash_flow", "financing_cash_flow", "exchange_rate_effect")]
            change = self.figure("change_in_cash", start, end)
            return [sum(parts, Decimal(0)) - change], [*parts, change]
        if name == CASH_HELD:
            return self._cash_held(start, end)
        subtotal = next(line for line in SUBTOTALS if name == subtotal_name(self.lines[line]))
        total = self.figure(subtotal, start, end)
        if self.by[(subtotal, start, end)].is_added_up:
            raise _Missing(f"{self.lines[subtotal].name} is not in this document")
        values = [sign * self.figure(line, start, end) for sign, line in SUBTOTALS[subtotal]]
        return [sum(values, Decimal(0)) - total], [*values, total]

    def _balance(self, end: dt.date) -> tuple[list[Decimal], list[Decimal]]:
        """Against the reported liabilities and equity; against the printed total of the two where the liabilities have no
        line of their own (a figure we worked out from that total would prove nothing)."""
        assets = self.figure("total_assets", None, end)
        liabilities = self.by.get(("total_liabilities", None, end))
        if liabilities is None or liabilities.is_added_up:
            both = self.figure("liabilities_and_equity", None, end)
            return [assets - both], [assets, both]
        whole = self.by.get(("equity_all", None, end))
        equity = [whole.value] if whole else [self.figure("equity", None, end), *self._if_there("non_controlling_interests", end)]
        # what stands between liabilities and equity is in neither: the outside owners' redeemable shares, and the company's own temporary equity
        parts = [liabilities.value, *equity, *self._if_there("redeemable_interests", end), *self._if_there("temporary_equity", end)]
        return [assets - sum(parts, Decimal(0))], [assets, *parts]

    def _if_there(self, line: str, end: dt.date) -> list[Decimal]:
        found = self.by.get((line, None, end))
        return [found.value] if found else []

    def _cash_held(self, start: dt.date | None, end: dt.date) -> tuple[list[Decimal], list[Decimal]]:
        if start is None:
            raise _Missing("the period of the cash flow statement is not in this document")
        differences, used = [], []
        for day, word in ((start - _DAY, " at the start of the period"), (end, " at its end")):
            stated, held = self.figure("cash_flow_cash", None, day, word), self.figure("cash", None, day, word)
            difference, place = stated - held, self.by[("cash_flow_cash", None, day)].place
            if abs(difference) > rounding((stated, held)) and "Restricted" in place:
                difference -= self.figure("restricted_cash", None, day, word)  # the statement counts it, so the balance sheet's is counted too
            if abs(difference) > rounding((stated, held)) and "DisposalGroup" in place:
                difference -= self.figure(HELD_FOR_SALE, None, day, word)  # and so is the cash of a business held for sale, under this name
            differences.append(difference)
            used += [stated, held]
        change = self.figure("change_in_cash", start, end)
        left = used[0] + change - used[2]
        if abs(left) > rounding((*used, change)):
            # A business being sold keeps its cash on a line of its own, and the statement's change in cash counts what moved there.
            # Only a difference that is that line, to the unit, at one of the two days is taken as explained.
            apart = [found.value for day in (start - _DAY, end) if (found := self.by.get((HELD_FOR_SALE, None, day)))]
            if abs(left) in apart:
                self.said[(CASH_HELD, start, end)] = (f"opening cash and the change miss the closing cash by {abs(left):f}, which is "
                                                      f"{self.lines[HELD_FOR_SALE].name.lower()} in this document")
                left = Decimal(0)
        return [*differences, left], [*used, change]


def subtotal_name(line: Line) -> str:
    return f"the parts of {line.name.lower()} add up"


def run(figures: Figures, lines: dict[str, Line]) -> list[Check]:
    """Every check of every document, in the order the documents were filed."""
    of: dict[Document, list[Figure]] = {}
    for figure in figures.all:
        if figure.segment is None and figure.line != "shares_outstanding":  # the cover's count stands at a later day
            of.setdefault(figure.document, []).append(figure)
    checks = []
    for document in sorted(of, key=_order):
        statements = _Statements(document, of[document], lines, figures.gaps)
        checks += [statements.check(BALANCE, *period) for period in statements.periods("total_assets")]
        for name in (CASH_FLOWS, CASH_HELD):
            checks += [statements.check(name, *period) for period in statements.periods("operating_cash_flow")]
        for subtotal in SUBTOTALS:
            checks += [statements.check(subtotal_name(lines[subtotal]), *period) for period in statements.periods(subtotal)]
    return checks


def _order(document: Document) -> tuple[dt.date, bool, str]:
    return document.filed, document.amends, document.id


def failed(checks: Iterable[Check]) -> dict[tuple[str, dt.date], list[Check]]:
    """(document, last day of the period) → its failed checks: what rests on a figure of that document and period is marked.
    A failure is over only when a later document ran the same check for the same period and passed it."""
    checks = list(checks)
    passed: dict[tuple[str, dt.date | None, dt.date], tuple[dt.date, bool, str]] = {}
    for check in checks:
        if check.status == PASSED:
            key = (check.name, check.start, check.end)
            passed[key] = max(passed.get(key, _order(check.document)), _order(check.document))
    found: dict[tuple[str, dt.date], list[Check]] = {}
    for check in checks:
        later = passed.get((check.name, check.start, check.end))
        if check.status == FAILED and not (later and later > _order(check.document)):
            found.setdefault((check.document.id, check.end), []).append(check)
    return found
