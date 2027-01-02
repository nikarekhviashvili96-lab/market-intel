"""A share count that is not stored, on the SEC's real cuts of the ten (SPEC-0027 §4f; the owner, 2027-01-01: "The diluted average of
the same year for a missing share count is allowed, because it is the company's own figure"; ingest/valuation_inputs/beside.py).

The cuts of Alphabet and Meta hold no count of the whole company's shares at any day, and the diluted average of every fiscal year.
What is real here: every figure of the reports (the averages with their filing days, EBITDA, operating income, revenue, net debt, the
lines stage 1 adds to net debt). What is INVENTED: the closes at the year ends, because a cut holds no price. Nothing is made in
this file: the rows are those the site hands over (web/lib/companies/valuation-inputs.ts), stage 1's measures as its job stores them
(ingest/companies/job.py stores every measure of the registry, with its value or without one) and the reports' own lines as the
newest filing gives them. Stage 1 stores no market value and no enterprise value for the two (its `market_value` wants a count), and
it does store their net debt: the first test proves both on the cuts.

What the page says of the two today: fewer than three fiscal years have the multiple, with the years that lack net debt named, and
no range. The cuts hold no borrowings of the older years; reading them is a reading run of its own."""

from __future__ import annotations

import datetime as dt
import json
from decimal import Decimal as D
from pathlib import Path
from typing import Any

import pytest

from ingest.companies import audit
from ingest.companies import measures as M
from ingest.valuation.numbers import exact
from ingest.valuation_inputs import beside, stored
from tests import test_companies_real as three
from tests import test_companies_seven as seven

REGISTRY = three.REGISTRY
STORED_CLOSE = M.Close(dt.date(2026, 12, 29), D(100))  # invented: stage 1's market value of every year is made with it, and it cancels
YEAR_END_CLOSE = {"GOOGL": D("190.50"), "META": D("600.00")}  # invented
WITHOUT_A_COUNT, WITH_COUNTS = ("GOOGL", "META"), ("MSFT", "AMZN", "AAPL", "NVDA", "TSLA", "WMT", "PG", "BA")
MEASURES = ("enterprise_value", "market_value", "net_debt", "ebitda", "operating_income_shown", "revenue_shown")
MILLION = 1_000_000


@pytest.fixture(autouse=True)
def _the_engines_own_arithmetic() -> Any:
    with exact():
        yield


def handed(ticker: str, averages: bool) -> tuple[beside.Own, tuple[tuple[dt.date, D], ...]]:
    """What the site would hand over of one company: stage 1's yearly measures, a close at each year end, and its stored counts."""
    figures = (three if ticker in ("MSFT", "WMT", "BA") else seven).real(ticker)
    company = M.Company("ordinary", figures, STORED_CLOSE, audit.failed(audit.run(figures, REGISTRY.lines)))
    rows: list[dict[str, Any]] = []
    for column in figures.years[-beside.YEARS:]:
        values = {name: M.calculate(REGISTRY, company, name, column).value for name in MEASURES}
        if ticker in WITHOUT_A_COUNT:
            assert values["market_value"] is None and values["enterprise_value"] is None
        rows += [{"measure": name, "fiscal_year": column.fiscal_year, "period_end": column.end.isoformat(), "value": None if value is None else str(value)}
                 for name, value in values.items()]
        average = figures.get(beside.AVERAGE, column.start, column.end)
        if averages and average is not None:
            rows.append({"measure": beside.AVERAGE, "fiscal_year": column.fiscal_year, "period_end": column.end.isoformat(), "value": str(average.last.value),
                         "filed": average.last.document.filed.isoformat()})
        for line in beside.BRIDGE_LINES:
            if (found := figures.get(line, None, column.end)) is not None:
                rows.append({"measure": line, "fiscal_year": column.fiscal_year, "period_end": column.end.isoformat(), "value": str(found.last.value)})
    ends = sorted({row["period_end"] for row in rows})
    own = beside.read_own({"years": rows, "closes": [[end, str(YEAR_END_CLOSE.get(ticker, D(100))), "1"] for end in ends], "splits": [], "quarters": []})
    assert own is not None
    return own, stored.from_company(REGISTRY, company, ticker, (), None, None, dt.date(2026, 12, 30)).counts


def made(ticker: str, multiple: str, averages: bool = True) -> dict[str, Any]:
    own, counts = handed(ticker, averages)
    return beside.own_multiple(own, counts, multiple, None, D(0), D(1), ticker)


def years_of(ticker: str, multiple: str, averages: bool = True) -> dict[int, dict[str, Any]]:
    return {one["fiscal_year"]: one for one in made(ticker, multiple, averages)["years"]}


@pytest.mark.parametrize(("ticker", "with_net_debt"), [("GOOGL", {2024, 2025}), ("META", {2025})])
def test_stage_1_stores_net_debt_for_a_company_without_a_count_and_no_market_value(ticker: str, with_net_debt: set[int]) -> None:
    own, counts = handed(ticker, averages=True)
    value = {(measure, year): worth for measure, year, _, worth, _ in own.years}
    years = {year for _, year, *_ in own.years}
    assert counts == () and {year for year in years if value[("net_debt", year)] is not None} == with_net_debt
    assert all(value[(measure, year)] is None for measure in ("market_value", "enterprise_value") for year in years)


def test_alphabet_2025_by_hand() -> None:
    # fiscal 2025: a diluted average of 12,230 million shares; an invented close of 190.50; net debt of -75,800 million (more cash than
    # debt) and preferred shares filed as 0; EBITDA 150,175, operating income 129,039, revenue 402,836 million
    market = D("190.50") * 12_230
    assert market == D(2_329_815)
    enterprise = market - 75_800
    assert enterprise == D(2_254_015)
    for multiple, figure in (("ev_to_ebitda", 150_175), ("ev_to_ebit", 129_039), ("ev_to_revenue", 402_836)):
        year = years_of("GOOGL", multiple)[2025]
        assert (year["count"], year["count_day"], year["close"], year["market_value"], year["bridge"], year["figure"]) == (
            12_230, dt.date(2025, 12, 31), D("190.50"), market, -75_800, figure), multiple
        assert year["multiple"] == enterprise / figure, multiple
        assert year["count_note"] == "No share count is stored for fiscal year 2025; this is the diluted average of that year, the company's own figure."
    assert round(enterprise / 150_175, 2) == D("15.01") and round(enterprise / 129_039, 2) == D("17.47") and round(enterprise / 402_836, 2) == D("5.60")
    # 2024 has its net debt too (12,447 million shares); 2023 has no borrowings in the cut, so no net debt, and is named
    assert set(years_of("GOOGL", "ev_to_ebitda")) == {2024, 2025} and years_of("GOOGL", "ev_to_ebitda")[2024]["count"] == 12_447


def test_meta_2025_by_hand() -> None:
    # fiscal 2025: a diluted average of 2,574 million shares; an invented close of 600.00; net debt of -21,664 million; EBITDA 101,892,
    # operating income 83,276, revenue 200,966 million
    market = D(600) * 2_574
    assert market == D(1_544_400)
    enterprise = market - 21_664
    assert enterprise == D(1_522_736)
    for multiple, figure in (("ev_to_ebitda", 101_892), ("ev_to_ebit", 83_276), ("ev_to_revenue", 200_966)):
        year = years_of("META", multiple)[2025]
        assert (year["count"], year["count_day"], year["market_value"], year["bridge"], year["figure"]) == (2_574, dt.date(2025, 12, 31), market, -21_664, figure)
        assert year["multiple"] == enterprise / figure and "diluted average of that year" in year["count_note"]
    assert round(enterprise / 101_892, 2) == D("14.94") and round(enterprise / 83_276, 2) == D("18.29") and round(enterprise / 200_966, 2) == D("7.58")
    assert set(years_of("META", "ev_to_ebitda")) == {2025}  # the cut has no net debt for 2023 and 2024: those years are named, not made


@pytest.mark.parametrize(("ticker", "usable", "lacking"), [("GOOGL", [2025, 2024], [2023]), ("META", [2025], [2024, 2023])])
def test_what_the_page_says_of_the_two_fewer_than_three_years_so_the_reason_and_no_range(ticker: str, usable: list[int], lacking: list[int]) -> None:
    # a single year with a multiple is no entry: the rule wants three (the review of 7bc5cb50, C2). The multiples above are the years' own
    # and are shown under the reason; none of them becomes a range or a value of a share
    for multiple, (label, *_) in beside.OWN.items():
        got = made(ticker, multiple)
        assert [one["fiscal_year"] for one in got["years"]] == usable and len(usable) < beside.FEWEST_YEARS, (ticker, multiple)
        assert all(key not in got for key in ("low", "middle", "high", "points")), (ticker, multiple)
        assert got["left_out"] == [{"fiscal_year": year, "reason": f"Missing: net debt of fiscal year {year}."} for year in lacking]
        assert got["reason"] == f"{label}: fewer than three fiscal years have it. " + " ".join(f"Missing: net debt of fiscal year {year}." for year in lacking)


@pytest.mark.parametrize("ticker", WITHOUT_A_COUNT)
def test_without_the_average_the_two_have_no_year_at_all_and_the_reason_is_the_count(ticker: str) -> None:
    own, counts = handed(ticker, averages=False)
    got = beside.own_multiple(own, counts, "ev_to_ebitda", None, D(0), D(1), ticker)
    assert counts == () and got["years"] == [] and all("a stored share count within 120 days" in one["reason"] for one in got["left_out"] if one["fiscal_year"] == 2025)


RECORDED = json.loads((Path(__file__).parent / "fixtures" / "valuation_counts_f5c3e0a5.json").read_text(encoding="utf-8"))["years"]


def as_recorded(value: Any) -> Any:
    return str(value) if isinstance(value, D) else value.isoformat() if isinstance(value, dt.date) else value


@pytest.mark.parametrize("ticker", WITH_COUNTS)
def test_a_year_of_the_other_eight_that_has_a_stored_count_does_not_change_by_one_digit(ticker: str) -> None:
    # held against what the code of commit f5c3e0a5 made, recorded in the fixture (the review of cd9b8eb6: new code against new code
    # proves nothing). 36 years in all; every one of the eight has a year with a stored count
    assert RECORDED[f"{ticker} ev_to_revenue"], ticker
    for multiple in beside.OWN:
        recorded = {one["fiscal_year"]: one for one in RECORDED[f"{ticker} {multiple}"]}
        for averages in (False, True):
            after = years_of(ticker, multiple, averages)
            for year, one in recorded.items():
                assert {key: as_recorded(after[year][key]) for key in one} == one and one["count_note"] is None, (ticker, multiple, year, averages)
            for year in set(after) - set(recorded):  # a year whose count the cut does not hold: the average, and it says so
                assert averages and after[year]["count_note"] is not None and after[year]["count_day"] == after[year]["year_end"], (ticker, multiple, year)


def test_the_recorded_years_are_those_of_the_eight_and_each_has_one() -> None:
    assert set(RECORDED) == {f"{ticker} {multiple}" for ticker in WITH_COUNTS for multiple in beside.OWN}
    assert sum(len(years) for years in RECORDED.values()) == 36 and all(RECORDED[f"{ticker} ev_to_revenue"] for ticker in WITH_COUNTS)


def test_walmarts_average_of_fiscal_2024_is_in_shares_of_after_its_split_and_is_put_back_before_it() -> None:
    # real, of the cut: the year ended on Jan 31, 2024; its report was filed on Mar 15, 2024 and gives a diluted average of 8,108 million,
    # which the report of Mar 13, 2026 repeats. Typed by hand, not of the cut: the three-for-one split of Feb 26, 2024, between the two.
    figures = three.real("WMT")
    column = next(column for column in figures.years if column.fiscal_year == 2024)
    average = figures.get(beside.AVERAGE, column.start, column.end)
    assert average is not None and (column.end, average.last.value, average.first.document.filed, average.last.document.filed) == (
        dt.date(2024, 1, 31), 8_108 * MILLION, dt.date(2024, 3, 15), dt.date(2026, 3, 13))
    split = ((dt.date(2024, 2, 26), D(3)),)
    for filed in (average.first.document.filed, average.last.document.filed):  # the first report and the newest say the same, and both are of after the split
        assert beside.average_at(average.last.value / MILLION, filed, split, column.end) == D(8_108) / 3  # about 2,703 million shares at the year's end
    assert beside.average_at(average.last.value / MILLION, average.last.document.filed, split, dt.date(2024, 2, 26)) == 8_108  # from the split on, as filed
