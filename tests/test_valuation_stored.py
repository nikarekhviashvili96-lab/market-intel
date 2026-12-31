"""PLAN-0018 T2, the second part: what the rules are given out of stage 1's figures and measures, on the repository's cuts of the SEC's
real answers (tests/fixtures/companies_sec_*.json, public data, read 2026-12-29 and 2026-12-30). The cuts hold the collected figures only:
what an annual report's own data file adds (Boeing's preferred amount and its gain inside operating income) is not in them, and the rules
must then say so. The close is INVENTED (100 dollars for each); the risk-free rate is left out on purpose."""

from __future__ import annotations

import datetime as dt
import re
import socket
from decimal import Decimal as D
from functools import cache

import pytest

from ingest.companies import audit
from ingest.companies import measures as M
from ingest.valuation_inputs import rules, settings, stored
from tests import test_companies_real as three
from tests import test_companies_seven as seven

HELD = settings.load()
TODAY = dt.date(2026, 12, 30)


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(*_: object, **__: object) -> None:
        raise AssertionError("a test tried to reach the network")

    monkeypatch.setattr(socket, "getaddrinfo", refuse)
    monkeypatch.setattr(socket.socket, "connect", refuse)


@cache
def of(ticker: str) -> rules.Stored:
    figures = (three if ticker in ("MSFT", "WMT", "BA") else seven).real(ticker)
    company = M.Company("ordinary", figures, M.Close(dt.date(2026, 12, 29), D(100)), audit.failed(audit.run(figures, three.REGISTRY.lines)))
    return stored.from_company(three.REGISTRY, company, ticker, (), None, None, TODAY)


def test_year_0_is_the_last_fiscal_year_stored_in_millions_and_the_years_follow_each_other() -> None:
    for ticker, fiscal, revenue, income in (("MSFT", 2026, 331839, 155237), ("WMT", 2026, 713163, 29825), ("BA", 2025, 89463, 4281)):
        found = of(ticker)
        assert (found.years[-1].fiscal_year, found.years[-1].revenue, found.years[-1].operating_income) == (fiscal, D(revenue), D(income)), ticker
        assert [year.fiscal_year for year in found.years] == list(range(fiscal - len(found.years) + 1, fiscal + 1))
        assert re.fullmatch(r"10-K filed [A-Z][a-z]{2} \d{1,2}, 2026, [0-9-]+", found.filing) and found.price == D(100) and found.risk_free is None


def test_the_cover_s_count_is_that_of_the_annual_report_of_year_0_not_the_newest() -> None:
    boeing = of("BA")
    assert (round(boeing.cover_shares, 1), boeing.cover_day) == (D("785.3"), dt.date(2026, 1, 23))
    assert (boeing.diluted_average, boeing.basic_average) == (D("762.3"), D("759.8"))  # the printed 762.3
    assert boeing.newest_cover_day > boeing.cover_day and boeing.newest_cover != boeing.cover_shares
    microsoft = of("MSFT")
    assert (microsoft.diluted_average, microsoft.basic_average) == (D(7453), D(7429)) and microsoft.cover_day == dt.date(2026, 7, 23)


def test_the_tax_rate_of_year_1_is_stage_1_s_own_and_nothing_else() -> None:
    """SPEC-0027 §4b (3): no new rule. Alphabet and Amazon, in the year of their gains outside the business, keep the year's own rate,
    because no named one-off item moves it by more than five points; Boeing 2025 gets the statutory rate, with stage 1's reason."""
    for ticker in ("GOOGL", "AMZN", "BA", "MSFT"):
        found = of(ticker)
        year = found.years[-1]
        column = next(column for column in (three if ticker in ("MSFT", "BA") else seven).real(ticker).years if column.end == year.end)
        figures = (three if ticker in ("MSFT", "BA") else seven).real(ticker)
        stage_1 = M.calculate(three.REGISTRY, M.Company("ordinary", figures), "tax_rate_used", column)
        with rules.exact():
            in_percent = stage_1.value * 100
        assert year.tax_rate_used == in_percent, ticker
        made = rules.inputs(found, HELD, use_proposed_groups=True)
        assert made.of("tax_start").value == in_percent and made.of("tax_end").value == D(21)
    assert (rules.percent(of("GOOGL").years[-1].tax_rate_used, 2), of("GOOGL").tax_reason) == ("16.78%", "")
    assert (rules.percent(of("AMZN").years[-1].tax_rate_used, 2), of("AMZN").tax_reason) == ("19.61%", "")
    assert of("GOOGL").years[-1].fiscal_year == of("AMZN").years[-1].fiscal_year == 2025
    assert of("BA").years[-1].tax_rate_used == D(21)
    assert of("BA").tax_reason == ("US statutory tax rate of 21% used, because the year's own rate is moved by more than five points by a one-off item: "
                                   "gain or loss on disposals of assets")
    assert "the year's own rate: income tax divided by income before tax" in rules.inputs(of("GOOGL"), HELD, use_proposed_groups=True).of("tax_start").why


def test_boeing_without_its_report_s_own_data_file_names_what_is_missing_and_what_cannot_be_told() -> None:
    boeing = of("BA")
    assert boeing.preferred_missing and boeing.preferred_shares is None and boeing.years[-1].disposal_gain == D(9672) and boeing.years[-1].disposal_gains_inside is None
    made = rules.inputs(boeing, HELD)
    assert made.kind.name == "losses or a turn-round"
    assert "the amount of the preferred shares is missing" in made.missing and "the risk-free rate is missing" in made.missing
    assert made.of("beta_unlevered").value == D("0.87") and not made.preliminary  # the group the owner confirmed on 2026-12-30
    assert any("may hold a gain or loss of 9,672 million dollars on disposals" in line for line in made.warned("gain_untold"))
    assert made.figures["revenue"] == D(89463) and made.of("pension_deficit").value == D(6378) and made.of("debt").value == D(54098)


def test_the_real_three_get_a_suggestion_wherever_the_figures_are_stored_and_no_value_is_invented() -> None:
    microsoft = rules.inputs(of("MSFT"), HELD)
    assert microsoft.kind.name == "steady" and not microsoft.preliminary and microsoft.of("beta_unlevered").value == D("1.25")
    assert microsoft.of("cash").value == D(76843) and microsoft.of("debt").value == D(106888)
    assert microsoft.cost_of_capital.rating == "Aaa/AAA" and microsoft.cost_of_capital.wacc is None  # no risk-free rate was given
    walmart = rules.inputs(of("WMT"), HELD, use_proposed_groups=True)
    assert walmart.of("minority_interests").value == D(6563) and walmart.of("long_term_investments") is None
    assert walmart.figures["invested_capital"] == walmart.year0["net_operating_assets"]  # nothing added by the bridge, nothing taken out of capital
    for found in (microsoft, walmart):
        assert all(isinstance(suggestion.value, D) for suggestion in found.suggestions)
