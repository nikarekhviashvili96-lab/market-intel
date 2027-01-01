"""A share count that is not stored, on the SEC's real cuts of the ten (SPEC-0027 §4f; the owner, 2027-01-01: "The diluted average of
the same year for a missing share count is allowed, because it is the company's own figure"; ingest/valuation_inputs/beside.py).

The cuts of Alphabet and Meta hold no count of the whole company's shares at any day, and the diluted average of every fiscal year.
What is real here: every figure of the reports (the averages, EBITDA, operating income, revenue, net debt). What is INVENTED: the
closes at the year ends, because a cut holds no price. And one thing is made in this file: stage 1 stores no market value and no
enterprise value for the two (its measure `market_value` wants a count too), so their yearly rows are made here by stage 1's own
expression with the year's average as the count. On the site those two rows are empty today: the report of D-791 says so."""

from __future__ import annotations

import datetime as dt
from decimal import Decimal as D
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
MEASURES = ("enterprise_value", "market_value", "ebitda", "operating_income_shown", "revenue_shown")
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
        average = figures.get(beside.AVERAGE, column.start, column.end)
        if ticker in WITHOUT_A_COUNT:  # stage 1's expression, with the year's average where it has no count (see the top of the file)
            assert values["market_value"] is None and values["enterprise_value"] is None
            debt = M.calculate(REGISTRY, company, "net_debt", column).value
            others = [figures.get(line, None, column.end) for line in ("non_controlling_interests", "redeemable_interests", "preferred_shares")]
            if debt is not None and average is not None:
                values["market_value"] = average.last.value * STORED_CLOSE.value
                values["enterprise_value"] = values["market_value"] + debt + sum((one.last.value for one in others if one is not None), D(0))
        values |= {beside.AVERAGE: average.last.value if average is not None and averages else None}
        rows += [{"measure": name, "fiscal_year": column.fiscal_year, "period_end": column.end.isoformat(), "value": None if value is None else str(value),
                  **({"filed": None if average is None else average.last.document.filed.isoformat()} if name == beside.AVERAGE else {})}
                 for name, value in values.items() if name != beside.AVERAGE or averages]
    ends = sorted({row["period_end"] for row in rows})
    own = beside.read_own({"years": rows, "closes": [[end, str(YEAR_END_CLOSE.get(ticker, D(100))), "1"] for end in ends], "splits": [], "quarters": []})
    assert own is not None
    return own, stored.from_company(REGISTRY, company, ticker, (), None, None, dt.date(2026, 12, 30)).counts


def years_of(ticker: str, multiple: str, averages: bool = True) -> dict[int, dict[str, Any]]:
    own, counts = handed(ticker, averages)
    got = beside.own_multiple(own, counts, multiple, None, D(0), D(1), ticker)
    return {one["fiscal_year"]: one for one in got["years"]}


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
    # 2024 has its net debt too (12,447 million shares); 2023 has no borrowings in the cut, so no enterprise value, and is named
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


@pytest.mark.parametrize("ticker", WITHOUT_A_COUNT)
def test_without_the_average_the_two_have_no_year_at_all_and_the_reason_is_the_count(ticker: str) -> None:
    own, counts = handed(ticker, averages=False)
    got = beside.own_multiple(own, counts, "ev_to_ebitda", None, D(0), D(1), ticker)
    assert counts == () and got["years"] == [] and all("a stored share count within 120 days" in one["reason"] for one in got["left_out"] if one["fiscal_year"] == 2025)


@pytest.mark.parametrize("ticker", WITH_COUNTS)
def test_a_year_of_the_other_eight_that_has_a_stored_count_does_not_change_by_one_digit(ticker: str) -> None:
    assert years_of(ticker, "ev_to_revenue", averages=False), ticker  # every one of the eight has a year with a stored count
    for multiple in beside.OWN:
        before, after = years_of(ticker, multiple, averages=False), years_of(ticker, multiple)
        for year, one in before.items():
            assert after[year] == one and one["count_note"] is None, (ticker, multiple, year)
        for year in set(after) - set(before):  # a year whose count the cut does not hold: the average, and it says so
            assert after[year]["count_note"] is not None and after[year]["count_day"] == after[year]["year_end"], (ticker, multiple, year)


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
