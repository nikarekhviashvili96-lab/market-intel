"""A `rules.Stored` read out of stage 1's figures and measures (SPEC-0027 §4h: "calculated … from stored figures and
measures; they are not new stored measures"). No database and no network: it is given the company as stage 1 holds
it in memory. Dollars become millions, counts of shares millions, rates percent. A figure that is not stored stays
None: nothing is filled here.
"""
from __future__ import annotations

import datetime as dt
from decimal import Decimal

from ingest.companies import measures
from ingest.companies.figures import Column, Figures
from ingest.companies.registry import Registry

from .rules import Stored, Year, exact, in_words

MILLION = Decimal(1_000_000)
MOST_YEARS = 7  # five growth rates need six years; one more is the opening balance sheet of the oldest
STATUTORY_NOTE = "US statutory tax rate"


def _at(figures: Figures, line: str, column: Column, flow: bool) -> Decimal | None:
    found = figures.get(line, column.start if flow else None, column.end)
    return None if found is None else found.last.value / MILLION


def _note(figures: Figures, line: str, column: Column) -> str:
    found = figures.get(line, None, column.end)
    return found.last.note if found is not None and found.last.stand_in else ""


def _both(*parts: Decimal | None) -> Decimal | None:
    """The sum of the parts that are stored; None when none is."""
    there = [part for part in parts if part is not None]
    return sum(there, Decimal(0)) if there else None


def _year(registry: Registry, company: measures.Company, column: Column) -> Year:
    figures = company.figures
    capital = measures.calculate(registry, company, "net_operating_assets", column).value
    rate = measures.calculate(registry, company, "tax_rate_used", column).value
    return Year(
        column.fiscal_year, column.end, _at(figures, "revenue", column, True), _at(figures, "operating_income", column, True),
        _both(_at(figures, "disposal_gain", column, True), _at(figures, "business_gain", column, True)), _at(figures, "disposal_gains_inside", column, True),
        None if capital is None else capital / MILLION, _at(figures, "long_term_investments", column, False),
        _at(figures, "equity_method_investments", column, False), _at(figures, "unlisted_equity_investments", column, False),
        None if rate is None else rate * 100)


def from_company(registry: Registry, company: measures.Company, ticker: str, playbooks: tuple[str, ...] = (), risk_free: Decimal | None = None,
                 risk_free_day: dt.date | None = None, today: dt.date | None = None) -> Stored:
    """`company` as stage 1 holds it: its figures (the amounts of its own data files among them), its stored close and its failed checks."""
    figures, financial = company.figures, company.kind == "financial"
    if financial or not figures.years:
        return Stored(ticker, (), financial=financial, playbooks=playbooks, today=today)
    with exact():
        columns = figures.years[-MOST_YEARS:]
        first = next((at for at in range(len(columns) - 1, 0, -1) if columns[at].start - dt.timedelta(days=1) != columns[at - 1].end), 0)
        columns = columns[first:]  # consecutive years only: a growth rate over a gap would be no yearly rate
        years = tuple(_year(registry, company, column) for column in columns)
        last = columns[-1]
        tax = measures.calculate(registry, company, "tax_rate_used", last)
        market = measures.calculate(registry, company, "market_value", last).value
        revenue = figures.get("revenue", last.start, last.end)
        report = revenue.first.document if revenue is not None else None
        covers = [figure for figure in figures.all if figure.line == "shares_outstanding" and report is not None and figure.document.id == report.id]
        cover = max(covers, key=lambda figure: figure.end, default=None)
        refused = any(gap.line == "shares_outstanding" for gap in figures.gaps)  # stage 1 gave a count and did not take it: it may be one class
        close = company.close
        newest = figures.latest("shares_outstanding", close.day if close else today or dt.date.max)
        preferred = figures.get("preferred_shares", None, last.end)
        opening = figures.get("borrowings", None, last.start - dt.timedelta(days=1))
        # every count at a day, and every day of a count not taken: what `document.with_market` redoes the market value from
        days = sorted({figure.end for figure in figures.all if figure.line == "shares_outstanding" and figure.segment is None and figure.start is None})
        counts = tuple((day, figures.get("shares_outstanding", None, day).last.value / MILLION) for day in days)
        not_taken = tuple(sorted({gap.end for gap in figures.gaps if gap.line == "shares_outstanding" and gap.start is None}))
        return Stored(
            ticker=ticker, years=years, financial=False, playbooks=playbooks,
            filing=f"{report.form or 'annual report'} filed {in_words(report.filed)}, {report.id}" if report else "",
            tax_reason=next((note for note in tax.notes if note.startswith(STATUTORY_NOTE)), ""),
            interest_expense=_at(figures, "interest_expense", last, True), borrowings=_at(figures, "borrowings", last, False),
            borrowings_opening=None if opening is None else opening.last.value / MILLION,
            cash_and_investments=_at(figures, "cash_and_investments", last, False), market_value=None if market is None else market / MILLION,
            long_term_investments_note=_note(figures, "long_term_investments", last),
            equity_method_income_inside=_at(figures, "equity_method_income_inside", last, True),
            pension_deficit=_at(figures, "pension_deficit", last, False), pension_deficit_note=_note(figures, "pension_deficit", last),
            pension_surplus=_at(figures, "pension_surplus", last, False), pension_deficit_current=_at(figures, "pension_deficit_current", last, False),
            preferred_shares=None if preferred is None else preferred.last.value / MILLION,
            preferred_missing=preferred is None and bool(figures.missing("preferred_shares", None, last.end)),
            preferred_source="" if preferred is None else "; ".join(filter(None, (
                f"{preferred.last.document.form} filed {in_words(preferred.last.document.filed)}", preferred.last.note))),
            minority_interests=_both(_at(figures, "non_controlling_interests", last, False), _at(figures, "redeemable_interests", last, False)),
            operating_lease_liabilities=_at(figures, "operating_lease_liabilities", last, False), net_income=_at(figures, "net_income", last, True),
            cover_shares=None if cover is None else cover.value / MILLION, cover_day=None if cover is None else cover.end, cover_refused=refused and cover is None,
            diluted_average=_at(figures, "weighted_shares_diluted", last, True), basic_average=_at(figures, "weighted_shares_basic", last, True),
            newest_cover=None if newest is None else newest.last.value / MILLION, newest_cover_day=None if newest is None else newest.last.end,
            price=close.value if close else None, price_day=close.day if close else None, risk_free=risk_free, risk_free_day=risk_free_day,
            failed_checks=tuple(sorted({(check.name, end) for (_, end), checks in company.failed.items() for check in checks})), today=today,
            counts=counts, counts_refused=not_taken)
