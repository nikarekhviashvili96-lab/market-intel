"""The engine against the control calculations of PLAN-0018 T3 (SPEC-0027 §4k, AC-2715). The data file holds the inputs and results
of docs/domain/companies-valuation-control.md, worked from the specification alone by a builder who had not seen the engine. A
difference is settled by finding which of the two is wrong, never by a wider tolerance here."""

from __future__ import annotations

import json
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest

from ingest.valuation import Figures, History, InputValue, Request, Shares, value

CONTROL = json.loads((Path(__file__).parent / "fixtures" / "valuation_control.json").read_text(encoding="utf-8"))
COMPANIES = CONTROL["companies"]
APART = Decimal("1e-20")  # far below a cent: both calculate with full precision
MONEY = ("cash", "long_term_investments", "debt", "pension_deficit", "preferred_shares", "minority_interests")
SHARED = ("risk_free", "beta_unlevered", "equity_premium", "debt_spread", "tax_capital", "debt_weight", "tax_start", "tax_end", *MONEY)
# What the engine makes itself from the others; it is compared, never sent
MADE = ("cost_of_debt", "equity_weight", "growth_forever", "relever_debt_weight", "return_new_capital", "share_count")
NO_PERCENT = ("beta_unlevered", "sales_to_capital", "share_count", *MONEY)


def scaled(name: str, said: Any) -> Decimal:
    """The engine's units: rates in percent, everything else as it stands."""
    return Decimal(str(said)) * (1 if name in NO_PERCENT else 100)


def asked(company: dict[str, Any]) -> Request:
    given, shared = company["figures"], company["inputs_shared"]
    values = [InputValue(name, scaled(name, shared[name])) for name in SHARED]
    values += [InputValue(name, scaled(name, said), case=case) for case, one in company["cases"].items() for name, said in one["inputs"].items()]
    return Request(Figures(revenue=Decimal(str(given["revenue_0"])), operating_margin=scaled("margin", given["margin_0"]),
                           invested_capital=Decimal(str(given["invested_capital_0"])), balance_day=company["balance_sheet_day"],
                           price=Decimal(str(company["close"])), price_day=company["close_day"],
                           shares=Shares(cover=Decimal(str(given["cover_shares"])), cover_day=given["cover_day"],
                                         diluted_average=Decimal(str(given["weighted_shares_diluted"])), basic_average=Decimal(str(given["weighted_shares_basic"])),
                                         newest_cover=Decimal(str(given["newest_cover_shares"])), newest_cover_day=given["newest_cover_day"])),
                   values, history=History(return_on_capital_values=[scaled("return", one) for one in company["history"]["after_tax_return"]],
                                           growth_values=[scaled("growth", one) for one in company["history"]["growth"]]))


@pytest.mark.parametrize("ticker", COMPANIES)
def test_the_engine_gives_the_control_calculations_value_per_share(ticker: str) -> None:
    company, answer = COMPANIES[ticker], value(asked(COMPANIES[ticker]))
    for case, control in company["cases"].items():
        got, want = answer.cases[case], control["results"]
        assert abs(got.per_share_balance_day.exact - Decimal(want["value_per_share_balance_day"])) < APART, case
        assert abs(got.per_share_price_day.exact - Decimal(want["value_per_share_price_day"])) < APART, case
        assert got.per_share_price_day.text == want["value_per_share_price_day_shown"], case  # to the cent, as the page shows it


@pytest.mark.parametrize("ticker", COMPANIES)
def test_what_the_engine_makes_itself_is_the_controls_too(ticker: str) -> None:
    company, base = COMPANIES[ticker], value(asked(COMPANIES[ticker])).cases["base"]
    for name in MADE:
        assert abs(base.inputs[name].used.exact - scaled(name, company["inputs_shared"][name])) < APART, name
    for name, said in (("wacc", base.cost_of_capital.wacc), ("cost_of_equity", base.cost_of_capital.cost_of_equity)):
        assert abs(said.exact - scaled(name, company["calculated"][name])) < APART, name


def test_every_case_starts_the_return_on_new_capital_where_the_control_does_and_boeing_has_no_part_in_rule_a() -> None:
    for ticker, company in COMPANIES.items():
        answer = value(asked(company))
        for case, control in company["cases"].items():
            assert abs(answer.cases[case].inputs["return_new_capital"].used.exact - scaled("return", control["results"]["return_new_capital"])) < APART
        used, cost = (Decimal(company["cases"]["base"]["results"]["return_new_capital"]), Decimal(company["calculated"]["wacc"]))
        assert (used > cost) is (ticker != "BA"), ticker


def test_the_line_for_a_steady_company_is_the_controls_and_stands_at_walmart_alone() -> None:
    for ticker, company in COMPANIES.items():
        said, control = value(asked(company)).steady_line, company["growth_keeps_nine_tenths"]
        assert (said is None) is (control is None) is (ticker != "WMT"), ticker
        if control is not None:
            base = company["cases"]["base"]["results"]["value_per_share_price_day_shown"]
            assert f"Base would be ${Decimal(control).quantize(Decimal('0.01'))} in place of ${base};" in said


def test_boeing_has_base_alone_and_the_other_two_name_what_is_missing() -> None:
    answer = value(asked(COMPANIES["BA"]))
    assert set(COMPANIES["BA"]["cases"]) == {"base"}
    for case in ("bear", "bull"):
        assert answer.cases[case].per_share_price_day is None
        assert any("missing" in refusal.sentence for refusal in answer.cases[case].refusals)
