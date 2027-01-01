"""SPEC-0026, D-761 point 2 (the owner's order of 2026-12-31, "periods never mix"): the quarters of the invented company of
companies_quarters_made_up.py. Every expected value is worked by hand in the comment beside it, in millions."""

from __future__ import annotations

import datetime as dt
from dataclasses import replace
from decimal import Decimal
from typing import Any

import pytest

from ingest.companies import measures as M
from ingest.companies import quarters as Q
from ingest.companies import registry
from ingest.companies.figures import Figure, Figures
from ingest.companies.measures import Company, Result, calculate
from tests.companies_made_up import MILLION, REGISTRY, day, document
from tests.companies_quarters_made_up import ends, reports

LINES = REGISTRY.lines


def quarter(found: Figures, year: int, number: int, shift: int = 0) -> Q.Quarter:
    return next(one for one in Q.quarters(found) if one.end == ends(year, shift)[number - 1])


def amount(line: str, year: int, number: int, more: list[Figure] | None = None, **how: Any) -> Q.Amount:
    found = Figures([*reports(**how), *(more or [])])
    return Q.amount(found, LINES[line], quarter(found, year, number))


def of(measure: str, year: int, number: int, more: list[Figure] | None = None, **how: Any) -> Result:
    found = Figures([*reports(**how), *(more or [])])
    return calculate(REGISTRY, Company("ordinary", found), measure, quarter(found, year, number))


def millions(value: Decimal | None) -> Decimal | None:
    return None if value is None else value / MILLION


def near(value: Decimal | None, worked: Decimal) -> bool:
    return value is not None and abs(value - worked) < Decimal("0.0000000005")


def later(line: str, value: int, start: str, end: str) -> Figure:
    """The same period as a report of the next year gives it again."""
    return Figure(line, value * MILLION, day(end), document("quarter-2026-3", "2026-10-30", "quarterly"), f"Invented_{line}", day(start))


# ── which quarters there are ──
def test_every_quarter_of_three_years_is_found_with_its_own_three_months() -> None:
    found = Q.quarters(Figures(reports()))
    assert len(found) == 12
    assert [(one.start, one.end, one.number) for one in found[-2:]] == [
        (day("2025-07-01"), day("2025-09-30"), 3), (day("2025-10-01"), day("2025-12-31"), 4)]
    assert {one.year_start for one in found[-4:]} == {day("2025-01-01")}
    assert len(Q.last(Figures(reports()))) == 8 and Q.last(Figures(reports()))[0].end == day("2024-03-31")


def test_a_year_that_is_not_over_has_no_fourth_quarter() -> None:
    found = Q.quarters(Figures(reports(upto=(2025, 1))))
    assert found[-1].end == day("2025-06-30") and found[-1].number == 2


def test_a_fiscal_year_that_ends_in_january_has_its_quarters_by_its_own_dates() -> None:
    found = Figures(reports(shift=31))
    last = quarter(found, 2025, 4, shift=31)
    assert (last.start, last.end, last.number, last.year_start) == (day("2025-11-01"), day("2026-01-31"), 4, day("2025-02-01"))


# ── the amounts ──
def test_a_quarter_of_the_income_statement_is_the_three_months_as_reported_never_the_six() -> None:
    got = amount("revenue", 2025, 2)
    assert millions(got.value) == 230 and not got.calculated  # the half year is 430
    assert [(sign, one.last.start) for sign, one in got.parts] == [(1, day("2025-04-01"))]


def test_the_fourth_quarter_is_the_year_less_the_first_nine_months_and_says_so() -> None:
    got = amount("revenue", 2025, 4)
    assert millions(got.value) == 310 and got.calculated == Q.YEAR_LESS_NINE  # 1000 - (200 + 230 + 260)
    assert [(sign, millions(one.last.value)) for sign, one in got.parts] == [(1, 1000), (-1, 690)]


@pytest.mark.parametrize(("number", "worked", "calculated"), [(1, 30, ""), (2, 50, Q.FROM_YEAR_TO_DATE), (3, 60, Q.FROM_YEAR_TO_DATE), (4, 55, Q.YEAR_LESS_NINE)])
def test_the_cash_flow_of_a_quarter_is_the_difference_of_the_year_to_date_figures(number: int, worked: int, calculated: str) -> None:
    got = amount("operating_cash_flow", 2025, number)  # to date 30, 80, 140, 195: 80 - 30, 140 - 80, 195 - 140
    assert millions(got.value) == worked and got.calculated == calculated


def test_what_stands_at_a_day_is_taken_at_the_quarters_end() -> None:
    assert millions(amount("borrowings", 2025, 3).value) == 380


@pytest.mark.parametrize(("start", "end"), [("2025-01-01", "2025-09-30"), ("2025-01-01", "2025-12-31")])
def test_a_restated_year_or_nine_months_leaves_the_fourth_quarter_empty_with_the_reason(start: str, end: str) -> None:
    got = amount("revenue", 2025, 4, [later("revenue", 705, start, end)])
    assert got.value is None and "restated" in got.reason
    assert millions(amount("revenue", 2025, 3, [later("revenue", 705, start, end)]).value) == 260  # the reported quarter stays


def test_two_amounts_read_in_different_ways_are_not_subtracted() -> None:
    found = [replace(one, place="Invented_wider_name") if (one.line, one.start, one.end) == ("revenue", day("2025-01-01"), day("2025-09-30")) else one
             for one in reports()]
    whole = Figures(found)
    got = Q.amount(whole, LINES["revenue"], quarter(whole, 2025, 4))
    assert got.value is None and got.reason == Q.OTHER_SCOPE


def test_four_quarters_that_do_not_add_up_to_the_year_leave_the_fourth_empty() -> None:
    got = amount("revenue", 2025, 4, changed={((2025, 0, 2), "revenue"): 695})  # the three quarters add to 690, five more than two units
    assert got.value is None and got.reason.startswith(Q.NOT_ADDING_UP)
    near = amount("revenue", 2025, 4, changed={((2025, 0, 2), "revenue"): 692})  # two units of rounding: three rounded amounts
    assert millions(near.value) == 308


def test_a_count_of_shares_is_never_made_by_subtraction() -> None:
    assert millions(amount("weighted_shares", 2025, 3).value) == 10
    got = amount("weighted_shares", 2025, 4)
    assert got.value is None and got.reason == Q.NEVER_SUBTRACTED


def test_a_missing_nine_months_leaves_the_fourth_quarter_without_a_figure_and_names_the_period() -> None:
    got = amount("revenue", 2025, 4, changed={((2025, 0, 2), "revenue"): None})
    assert got.value is None and got.missing == (day("2025-01-01"), day("2025-09-30"))


# ── the measures of a quarter ──
def test_growth_is_against_the_same_quarter_of_the_year_before() -> None:
    assert of("revenue_growth", 2025, 1).value == Decimal("0.25")  # 200 / 160 - 1; against the quarter before it would be 200 / 240 - 1
    fourth = of("revenue_growth", 2025, 4)
    assert near(fourth.value, Decimal(310) / Decimal(240) - 1) and fourth.basis == registry.QUARTER
    first = of("revenue_growth", 2023, 1)
    assert first.value is None and first.reason == M.NOT_ENOUGH


def test_growth_matches_the_quarter_by_its_dates_in_a_year_that_ends_in_january() -> None:
    found = Figures(reports(shift=31))
    assert near(calculate(REGISTRY, Company("ordinary", found), "revenue_growth", quarter(found, 2025, 2, 31)).value, Decimal(230) / Decimal(190) - 1)


def test_a_margin_is_of_the_quarter_and_says_what_was_calculated() -> None:
    got = of("operating_margin", 2025, 4)
    assert got.value == Decimal("0.2") and got.basis == registry.QUARTER  # (200 - 138) / (1000 - 690) = 62 / 310
    assert got.calculated and all(Q.YEAR_LESS_NINE in said for said in got.calculated)
    assert not of("operating_margin", 2025, 2).calculated


def test_debt_against_profit_uses_the_last_twelve_months_to_the_quarters_end_and_says_so() -> None:
    got = of("net_debt_to_ebitda", 2025, 3)
    # net debt 380 - 180 = 200. Operating income 160 + 138 - 108 = 190, depreciation 50 + 36 - 39 = 47: EBITDA 237. One quarter alone: 200 / 65
    assert near(got.value, Decimal(200) / Decimal(237)) and got.basis == registry.TWELVE_MONTHS
    assert got.over is not None and got.over.at == day("2025-09-30") and any("twelve months to 2025-09-30" in note for note in got.notes)
    assert of("net_debt_to_ebitda", 2025, 4).value == Decimal(200) / Decimal(250)  # the fourth quarter's twelve months are the year


def test_what_only_stands_at_a_day_is_given_at_the_quarters_end() -> None:
    got = of("net_debt", 2025, 2)
    assert millions(got.value) == 200 and got.basis == registry.AT_END  # 370 - 170


def test_twelve_months_that_are_not_stored_leave_the_measure_empty() -> None:
    got = of("net_debt_to_ebitda", 2023, 2)
    assert got.value is None and got.reason == M.NOT_ENOUGH


def test_returns_and_debt_against_profit_are_never_of_one_quarter_by_their_definitions() -> None:
    over = {measure: REGISTRY.over_a_quarter(measure) for measure in REGISTRY.measures}
    for measure in ("return_on_operating_assets", "return_on_operating_assets_leases", "return_without_goodwill", "net_debt_to_ebitda",
                    "net_debt_to_ebitda_leases", "ev_to_ebitda", "price_to_earnings", "free_cash_flow_yield", "inventory_share", "lease_interest"):
        assert over[measure] == registry.TWELVE_MONTHS, measure
    assert over["cover"] == registry.TWELVE_MONTHS  # debt against profit, though both are amounts over a period: named in registry.DEBT_AGAINST_PROFIT
    for measure in ("operating_margin", "gross_margin", "net_margin", "revenue_growth", "free_cash_flow"):
        assert over[measure] == registry.QUARTER, measure
    assert over["net_debt"] == over["market_value"] == registry.AT_END
    assert set(over.values()) == {registry.QUARTER, registry.TWELVE_MONTHS, registry.AT_END}


def test_a_failed_check_of_the_year_to_date_marks_the_calculated_quarter() -> None:
    found = Figures(reports())
    nine = found.get("revenue", day("2025-01-01"), day("2025-09-30"))
    assert nine is not None
    check = M.Check("the parts of gross profit add up", nine.last.document, nine.last.start, nine.last.end, "failed", Decimal(5))
    got = calculate(REGISTRY, Company("ordinary", found, None, {(nine.last.document.id, nine.last.end): [check]}), "operating_margin", quarter(found, 2025, 4))
    assert got.failed_checks == (check,)


# ── side by side by the calendar ──
YEAR = [day("2025-03-31"), day("2025-06-30"), day("2025-09-30"), day("2025-12-31")]


def test_quarters_of_different_fiscal_years_are_matched_by_the_nearest_end() -> None:
    january = [day("2025-04-30"), day("2025-07-31"), day("2025-10-31"), day("2026-01-31")]
    assert Q.match(YEAR, january) == january  # 30 or 31 days later each
    assert Q.match(YEAR, [day("2025-09-27"), day("2025-06-28")]) == [None, day("2025-06-28"), day("2025-09-27"), None]  # a year of 52 weeks


def test_no_quarter_further_than_45_days_is_matched() -> None:
    assert Q.match(YEAR, [day("2025-05-15")]) == [day("2025-05-15"), None, None, None]  # 45 days after March, 46 before June
    assert Q.match(YEAR, [day("2025-05-16")]) == [None, day("2025-05-16"), None, None]  # 46 after March, 45 before June
    assert Q.match(YEAR[:1], [day("2025-05-16")]) == [None]  # 46 days: the place stays empty
    assert Q.match(YEAR[:1], [day("2025-02-13")]) == [None]  # 46 days before


def test_one_quarter_is_matched_to_one_quarter_only() -> None:
    # both lie within 45 days of the end of June (41 before, 41 after), and the second is 51 days from the end of September
    assert Q.match(YEAR, [day("2025-05-20"), day("2025-08-10")]) == [None, day("2025-05-20"), None, None]
    assert Q.match([day("2025-06-30")], [day("2025-07-10"), day("2025-06-25")]) == [day("2025-06-25")]
    # 45 days after the end of March and 44 before a quarter that ends on 28 June: it stands beside the nearer one alone
    assert Q.match([day("2025-03-31"), day("2025-06-28")], [day("2025-05-15")]) == [None, day("2025-05-15")]


def test_the_cases_the_site_reads_too() -> None:
    import json
    from pathlib import Path

    cases = json.loads((Path(__file__).parent / "fixtures" / "companies_quarters_match.json").read_text(encoding="utf-8"))["cases"]
    assert len(cases) > 10
    for case in cases:
        beside = Q.match([day(one) for one in case["first"]], [day(one) for one in case["other"]])
        assert [one and one.isoformat() for one in beside] == case["beside"], case["name"]


def test_the_days_apart_are_given_with_both_dates() -> None:
    assert Q.apart(day("2025-09-30"), day("2025-10-31")) == 31 and Q.MOST_APART == dt.timedelta(days=45)


# ── the table that is laid beside the printed reports ──
def test_the_table_for_the_comparison_marks_what_was_calculated_on_a_cut_of_a_real_answer() -> None:
    import json
    from pathlib import Path

    from ingest.companies import quarters_table
    from ingest.companies.figures import from_sec

    names = registry.mapping(LINES)
    facts = json.loads((Path(__file__).parent / "fixtures" / "companies_sec_wmt.json").read_text(encoding="utf-8"))
    found = from_sec(facts, 104169, LINES, names)
    fourth = next(one for one in Q.quarters(found) if one.number == 4)
    year, nine = found.get("revenue", fourth.year_start, fourth.end), found.get("revenue", fourth.year_start, fourth.start - dt.timedelta(days=1))
    assert year and nine and (fourth.start.month, fourth.end.month) == (11, 1)  # a fiscal year that ends in January
    text = quarters_table.table(facts, 104169, REGISTRY, names)
    assert f"{(year.last.value - nine.last.value) / MILLION:,.0f} (c)" in text and f"Q4 FY{fourth.fiscal_year}" in text
    assert "(last twelve months)" in text and quarters_table.main([]) == 2


# ── the repairs of the review of 2026-12-31 ──
K2025 = document("annual-2025", str(ends(2025)[3] + dt.timedelta(days=40)))  # the annual report of 2025, as reports() names it


def in_report(of: Any, line: str, value: int, start: str, end: str) -> Figure:
    return Figure(line, value * MILLION, day(end), of, f"Invented_{line}", day(start))


def test_a_year_from_a_report_that_recasts_the_year_before_is_not_set_against_the_old_nine_months() -> None:
    # the annual report of 2025 gives 2024 again as 760, not 800: an operation was set aside, so its 1000 for 2025 may be without it too,
    # and the nine months of 690 still hold it. 1000 - 690 = 310 would be of two versions
    got = amount("revenue", 2025, 4, [in_report(K2025, "revenue", 760, "2024-01-01", "2024-12-31")])
    assert got.value is None and got.reason == f"{Q.RECAST}: the fiscal year is 1,000 million; the earlier part of the year is 690 million; the quarter would be 310 million"
    same = amount("revenue", 2025, 4, [in_report(K2025, "revenue", 800, "2024-01-01", "2024-12-31")])  # the year before as it was: one version
    assert millions(same.value) == 310 and Q.VERSION_UNKNOWN not in same.note


def test_where_the_report_gives_no_year_before_the_figure_says_that_the_version_cannot_be_told() -> None:
    got = amount("revenue", 2025, 4)  # the invented annual report repeats no earlier year
    assert millions(got.value) == 310 and Q.VERSION_UNKNOWN in got.note
    assert any(Q.VERSION_UNKNOWN in note for note in of("operating_margin", 2025, 4).notes)


def test_a_cash_flow_to_date_from_a_report_that_recasts_the_year_before_is_not_subtracted() -> None:
    # the second quarterly report of 2025 gives the six months of 2024 again as 50, not 25 + 40 = 65: its own 80 may be recast too
    got = amount("operating_cash_flow", 2025, 2, again={((2024, 0, 1), "operating_cash_flow"): 50})
    assert got.value is None and got.reason == f"{Q.RECAST}: the year to date is 80 million; the earlier part of the year is 30 million; the quarter would be 50 million"
    assert millions(amount("operating_cash_flow", 2025, 2).value) == 50  # 80 - 30, the comparative unchanged


def test_a_restated_earlier_quarter_leaves_the_calculated_one_empty() -> None:
    # the first quarter of 2024 is given again as 150, not 160, by the first report of 2025: the year of 800 less the nine months of 560
    # would stand beside quarters of another version
    got = amount("revenue", 2024, 4, again={((2024, 0, 0), "revenue"): 150})
    assert got.value is None and "restated" in got.reason


def test_an_item_named_only_for_the_year_is_the_quarters_only_where_a_report_covers_the_part_before_without_it() -> None:
    whole = Figures([*reports(), in_report(K2025, "goodwill_impairment", 300, "2025-01-01", "2025-12-31")])
    got = Q.amount(whole, LINES["goodwill_impairment"], quarter(whole, 2025, 4), where_named=True)
    assert millions(got.value) == 300 and got.note == Q.NOT_NAMED_BEFORE  # the report of the nine months is stored and names none
    # the second quarterly report is not stored, and the third names 300 for the nine months: it may have fallen in the second quarter
    third = document("quarter-2025-3", str(ends(2025)[2] + dt.timedelta(days=30)), "quarterly")
    found = [one for one in reports(years=(2025,), upto=(2025, 2)) if one.document.id != "quarter-2025-2"]
    short = Figures([*found, in_report(third, "goodwill_impairment", 300, "2025-01-01", "2025-09-30")])
    got = Q.amount(short, LINES["goodwill_impairment"], quarter(short, 2025, 3), where_named=True)
    assert got.value is None and got.reason == Q.NAMED_ONLY_TO_DATE
    result = calculate(REGISTRY, Company("ordinary", short), "one_off_goodwill", quarter(short, 2025, 3))
    assert result.value is None and Q.NAMED_ONLY_TO_DATE in result.detail


def test_a_reported_fourth_quarter_is_held_against_the_year_too() -> None:
    # 200 + 230 + 260 + 312 = 1002 against the year of 1000: two units, within the rounding of four amounts: a note
    near_ = amount("revenue", 2025, 4, [in_report(K2025, "revenue", 312, "2025-10-01", "2025-12-31")])
    assert millions(near_.value) == 312 and not near_.calculated and not near_.checks and "2000000" in near_.note
    # 316: six apart. The figure stays as reported, and the check failed is said at it
    far = [in_report(K2025, "revenue", 316, "2025-10-01", "2025-12-31"), in_report(K2025, "net_income", 40, "2025-10-01", "2025-12-31")]
    fourth = quarter(Figures([*reports(), *far]), 2025, 4)  # three months in an annual report begin no fiscal year
    assert (fourth.number, fourth.year_start, fourth.transition) == (4, day("2025-01-01"), False)
    got = amount("revenue", 2025, 4, far)
    assert millions(got.value) == 316 and [check.name for check in got.checks] == [Q.QUARTERS_ADD_UP] and got.checks[0].status == "failed"
    assert [check.name for check in of("operating_margin", 2025, 4, far).failed_checks] == [Q.QUARTERS_ADD_UP]
    assert not amount("revenue", 2025, 3).note and not amount("revenue", 2025, 3).checks  # 200 + 230 + 260 = 690


def weeks_company() -> Figures:
    """Two fiscal years of 52 weeks from Sunday 2023-12-31, quarters of 16, 12, 12 and 12 weeks; revenue 160, 120, 120, 120 and then
    200, 150, 150, 150; operating cash flow a tenth of it, given to date only."""
    found: list[Figure] = []
    begin = dt.date(2023, 12, 31)
    for year, amounts in ((1, (160, 120, 120, 120)), (2, (200, 150, 150, 150))):
        closes = [begin + dt.timedelta(weeks=weeks) - dt.timedelta(days=1) for weeks in (16, 28, 40, 52)]
        for number, close in enumerate(closes):
            annual = number == 3
            of_ = document(f"weeks-{year}-{number + 1}", str(close + dt.timedelta(days=30)), "annual" if annual else "quarterly")
            first = begin if number == 0 else closes[number - 1] + dt.timedelta(days=1)
            for start, value in {(first, amounts[number]), (begin, sum(amounts[:number + 1]))} if not annual else {(begin, sum(amounts))}:
                for line, share in (("revenue", 1), ("net_income", 10), ("operating_cash_flow", 10)):
                    if line != "operating_cash_flow" or start == begin:
                        found.append(Figure(line, Decimal(value) * MILLION / share, close, of_, f"Invented_{line}", start))
        begin = closes[3] + dt.timedelta(days=1)
    return Figures(found)


def test_a_quarter_of_sixteen_weeks_is_a_quarter_and_says_its_weeks() -> None:
    found = weeks_company()
    every = Q.quarters(found)
    assert [(one.number, one.weeks) for one in every] == [(1, 16), (2, 12), (3, 12), (4, 12)] * 2
    first = every[4]
    assert millions(Q.amount(found, LINES["revenue"], first).value) == 200
    growth = calculate(REGISTRY, Company("ordinary", found), "revenue_growth", first)
    assert growth.value == Decimal("0.25") and any("16 weeks" in note for note in growth.notes)  # 200 / 160 - 1: sixteen weeks against sixteen
    assert millions(Q.amount(found, LINES["operating_cash_flow"], every[5]).value) == 15  # to date 35 less 20
    twelve = Q.twelve_months(found, every[5])  # the year before of 52 weeks, plus 28 weeks, less the 28 weeks a year before
    assert twelve is not None and (twelve.at, twelve.before) == (every[5].end, every[1].end)


def test_twelve_months_ended_in_a_quarterly_report_make_no_second_first_quarter() -> None:
    second = document("quarter-2025-2", str(ends(2025)[1] + dt.timedelta(days=30)), "quarterly")
    more = [in_report(second, line, 900, "2024-07-01", "2025-06-30") for line in ("revenue", "net_income", "operating_cash_flow")]
    found = Figures([*reports(), *more])
    third = quarter(found, 2024, 3)
    assert (third.number, third.year_start) == (3, day("2024-01-01"))
    assert millions(Q.amount(found, LINES["operating_cash_flow"], third).value) == 50  # to date 115 less 65


def after_a_transition() -> Figures:
    """Two calendar years, then a year cut short: January to September 2025 in an annual report of its own, and a new fiscal year from
    October 2025."""
    found = reports(years=(2023, 2024))
    first, second = document("t-1", "2025-04-30", "quarterly"), document("t-2", "2025-07-30", "quarterly")
    short, new = document("t-k", "2025-11-15"), document("n-1", "2026-01-30", "quarterly")
    for of_, start, end, revenue in ((first, "2025-01-01", "2025-03-31", 200), (second, "2025-04-01", "2025-06-30", 230), (second, "2025-01-01", "2025-06-30", 430),
                                     (short, "2025-01-01", "2025-09-30", 690), (new, "2025-10-01", "2025-12-31", 310)):
        found += [in_report(of_, "revenue", revenue, start, end), in_report(of_, "net_income", revenue // 10, start, end)]
        if start.endswith("01-01") or of_ is new:
            found.append(in_report(of_, "operating_cash_flow", revenue // 5, start, end))
    return Figures(found)


def test_after_a_transition_period_the_quarters_keep_their_own_year() -> None:
    found = after_a_transition()
    third, new = Q.quarters(found)[-2:]
    assert (third.start, third.end, third.number, third.transition, third.fiscal_year) == (day("2025-07-01"), day("2025-09-30"), 3, True, 2025)
    assert millions(Q.amount(found, LINES["revenue"], third).value) == 260  # 690 - 430
    assert (new.number, new.year_start, new.fiscal_year, new.transition) == (1, day("2025-10-01"), 2026, False)
    company_ = Company("ordinary", found)
    assert any("transition period" in note for note in M.line_of_quarter(REGISTRY, company_, "revenue", third).notes)
    debt = calculate(REGISTRY, company_, "net_debt_to_ebitda", new)
    assert debt.value is None and debt.reason == M.NOT_ENOUGH  # no fiscal year ends where the new one begins
    assert near(calculate(REGISTRY, company_, "revenue_growth", new).value, Decimal(310) / Decimal(240) - 1)  # by its dates


def test_interest_cover_is_of_the_twelve_months() -> None:
    got = of("cover", 2025, 3)  # operating income 160 + 138 - 108 = 190; interest 20 + 15 - 15 = 20
    assert got.value == Decimal("9.5") and got.basis == registry.TWELVE_MONTHS


def test_a_gap_before_a_quarter_is_named_with_its_dates() -> None:
    found = [one for one in reports(years=(2025,)) if one.document.id != "quarter-2025-2"]
    every = Q.quarters(Figures(found))
    assert [one.number for one in every] == [1, 3, 4]
    assert Q.gap_before(every, 1) == (day("2025-04-01"), day("2025-06-30")) and Q.gap_before(every, 2) is None and Q.gap_before(every, 0) is None


@pytest.mark.parametrize(("amounts", "unit"), [
    ((6_700, 7_300, 6_600, 20_500), 100), ((6_700, 7_300, 6_640, 20_600), 10), ((6_701, 7_300, 6_600, 20_600), 1), ((6_000, 7_000, 13_000), 100), ((6_700, 7_300), 1)])
def test_the_unit_of_rounding_is_seen_in_the_amounts(amounts: tuple[int, ...], unit: int) -> None:
    """Microsoft's note gives its depreciation in tenths of a billion: the nine months may miss the three quarters by one of them."""
    assert Q._unit([Decimal(one) * MILLION for one in amounts]) == unit * MILLION
