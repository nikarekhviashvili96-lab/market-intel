"""SPEC-0027 REQ-2729, section 4m (c): no input of the rules is forgotten by a saved case. The real rules run on the invented companies with a
watch on what they read; nothing of the engine is repeated here. An amount the bridge, the share count or the cost of capital reads is in the row by its own name
(`figures`), or stands below with the reason why not; every other stored amount is held by the print of the figures, and the day's price
and rate by their columns. What comes from the held settings is told by their version."""

from __future__ import annotations

import dataclasses
import re
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest

from ingest.valuation_inputs import document, rules
from tests.valuation_page_sample import companies, held

ROOT = Path(__file__).resolve().parent.parent
SITE = (ROOT / "web/lib/companies/valuation-inputs.ts").read_text(encoding="utf-8")
TABLE = (ROOT / "supabase/migrations/20270101000100_spec0027_saved_valuations.sql").read_text(encoding="utf-8")
KEYS = dict(re.findall(r"(\w+): (?:document|last\?)\.(\w+)[,\n]", SITE.split("const from: Record<keyof Figures, unknown> = {")[1].split("};")[0]))  # key of the row: field of the document

# Every other field of a company and of a fiscal year, with the reason why the row does not name it. First the amounts: the print of the figures
# holds the value of each with its period, so a change of one is told, in one sentence for all.
BY_THE_PRINT = {
    "revenue": "a rule makes growth and margin of the years", "operating_income": "a rule makes the margin of it; it chooses the row of the spread table, which is held",
    "disposal_gain": "a warning only", "disposal_gains_inside": "a part of operating income", "net_operating_assets": "a rule makes the capital of it",
    "tax_rate_used": "a rule makes the tax rate of it", "pension_surplus": "named on the page and never added", "operating_lease_liabilities": "shown and never taken off",
    "net_income": "a warning only", "counts": "the counts of shares by their days: the market value is made of them and the close",
}
NO_AMOUNT = {
    "ticker": "the row's own company", "filing": "the row's own `report`", "end": "the row's own `report_end`; the period of an amount in the print", "fiscal_year": "the period's name",
    "years": "the years themselves, each field for itself", "financial": "a bank has no method and no case to save", "playbooks": "words only", "tax_reason": "words only",
    "long_term_investments_note": "words only", "pension_deficit_note": "words only", "preferred_source": "words only", "cover_day": "words only", "failed_checks": "a warning only",
    # these three can change a suggestion, and nothing tells it when no amount changes with them
    "preferred_missing": "whether an amount is missing", "cover_refused": "whether the cover's count is taken", "counts_refused": "the days of counts not taken",
}
# What the day brings (document.MARKET): the columns of the row that hold it
MARKET = {"price": "price", "price_day": "price_day", "risk_free": "risk_free", "risk_free_day": "risk_free_day", "today": "created_at",
          "market_value": "price", "newest_cover": "figures_print", "newest_cover_day": "figures_print"}  # made of the close and of the stored counts


def watched(kind: type, seen: set[str]) -> type:
    fields = {one.name for one in dataclasses.fields(kind)}

    class Watched(kind):  # type: ignore[misc, valid-type]
        def __getattribute__(self, name: str) -> Any:
            if name in fields:
                seen.add(name)
            return super().__getattribute__(name)

    return Watched


def read(monkeypatch: pytest.MonkeyPatch) -> set[str]:
    """Every field the bridge, the share count and the cost of capital read, over companies that take each of their ways."""
    seen: set[str] = set()
    found: set[str] = set()
    for name in ("bridge", "cost_of_capital", "shares"):
        def part(work: Any, *rest: Any, _real: Any = getattr(rules._Work, name)) -> Any:
            seen.clear()
            made = _real(work, *rest)
            found.update(seen)
            return made
        monkeypatch.setattr(rules._Work, name, part)
    year, whole = watched(rules.Year, seen), watched(rules.Stored, seen)
    plain = companies()["ZZFORG"][0]
    last: list[dict[str, Any]] = [{"long_term_investments": None}, {"long_term_investments": None, "unlisted_equity_investments": None, "equity_method_investments": None},
                                  {"long_term_investments": Decimal(9), "equity_method_investments": Decimal(4)}]
    more = [dataclasses.replace(plain, years=(*plain.years[:-1], dataclasses.replace(plain.years[-1], **one)), equity_method_income_inside=inside)
            for one in last for inside in (None, Decimal(0))]
    more.append(dataclasses.replace(plain, pension_deficit_current=Decimal(5), preferred_shares=Decimal(7)))
    for stored in [*(one for one, _ in companies().values()), *more]:
        days = document.with_market(stored, stored.price, stored.price_day, Decimal("4.31"), stored.price_day)
        kept = {one.name: getattr(days, one.name) for one in dataclasses.fields(days)}
        kept["years"] = tuple(year(**dataclasses.asdict(one)) for one in days.years)
        rules.inputs(whole(**kept), held())
    return found


def test_what_the_bridge_the_share_count_and_the_cost_of_capital_read_is_in_the_row(monkeypatch: pytest.MonkeyPatch) -> None:
    found = read(monkeypatch)
    assert {"cash_and_investments", "unlisted_equity_investments", "pension_deficit_current", "interest_expense", "borrowings_opening", "minority_interests", "risk_free"} <= found  # the watch sees
    forgotten = found - set(KEYS.values()) - set(BY_THE_PRINT) - set(NO_AMOUNT) - set(MARKET)
    assert not forgotten, f"read by the rules and named by no saved case: {sorted(forgotten)}"


def test_every_field_of_a_company_and_of_a_year_is_in_the_row_or_listed_with_its_reason() -> None:
    """Whether or not a sample company takes the branch that reads it."""
    kinds = {one.name: str(one.type) for kind in (rules.Stored, rules.Year) for one in dataclasses.fields(kind)}
    places = [set(KEYS.values()), set(BY_THE_PRINT), set(NO_AMOUNT), set(MARKET)]
    assert set().union(*places) == set(kinds), "a field without a place, or a place without a field"
    assert sum(map(len, places)) == len(kinds), "a field with two places"
    assert {name for name in kinds if "Decimal" in kinds[name]} - set(MARKET) == places[0] | places[1]  # an amount is never called none
    assert all(reason.strip() for reason in (*BY_THE_PRINT.values(), *NO_AMOUNT.values()))


def test_what_the_day_brings_has_a_column() -> None:
    assert set(MARKET) == set(document.MARKET)
    columns = set(re.findall(r"^  (\w+) (?:uuid|text|timestamptz|integer|numeric|date|jsonb)", TABLE, re.M))
    assert set(MARKET.values()) <= columns


def test_the_table_takes_exactly_the_amounts_the_site_writes() -> None:
    listed = re.search(r"figures - array\[([^\]]+)\]", TABLE)
    assert listed and set(re.findall(r"'(\w+)'", listed[1])) == set(KEYS) and len(KEYS) == 15
