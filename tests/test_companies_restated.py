"""SPEC-0027 §4o, REQ-2732, AC-2734 (the owner, 2027-01-01): a figure that a later report gives differently. A quarter that no report
gives alone is made by subtraction only when both amounts are read under the same names of the source and are of one generation of
reports. The three invented cases are those of §4o, worked by hand in the comments; the recorded answers of the SEC are cuts of the
answers of 2026-12-31 (tests/fixtures/companies_sec_googl_quarters.json, companies_sec_tsla_quarters.json: no figure changed).

That no figure from before the rule changes is held against tests/fixtures/companies_quarters_before_4o.json, recorded once with the
code of commit cd9b8eb6: never new code against new code."""

from __future__ import annotations

import itertools
import json
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest

from ingest.companies import measures as M
from ingest.companies import quarters as Q
from ingest.companies import sec
from ingest.companies.figures import Document, Figure, Figures, from_sec
from tests.companies_made_up import MILLION, REGISTRY, day, document
from tests.companies_quarters_made_up import ends, reports, starts
from tests.test_companies_seven import NAMES

FIXTURES = Path(__file__).parent / "fixtures"
LINES = REGISTRY.lines
MARK = "assumes no second change within the year"
# the reports of the invented year 2025 and those of the year after, which repeat its periods
NINE, YEAR = document("quarter-2025-3", "2025-10-30", "quarterly"), document("annual-2025", "2026-02-09")
NINE_LATER, YEAR_LATER = document("quarter-2026-3", "2026-10-30", "quarterly"), document("annual-2026", "2027-02-09")
NINE_MONTHS, WHOLE_YEAR = ("2025-01-01", "2025-09-30"), ("2025-01-01", "2025-12-31")


def given(line: str, of: Document, period: tuple[str, str], **named: int) -> Figure:
    """One line in one report for one period, added up from the source's names given, in millions."""
    parts = tuple((1, name, amount * MILLION) for name, amount in named.items())
    return Figure(line, sum(amount for _, _, amount in parts), day(period[1]), of, " + ".join(named), day(period[0]), named=parts)


def fourth(line: str, *own: Figure, also: tuple[Figure, ...] = ()) -> Q.Amount:
    """The fourth quarter of 2025 of the invented company, with its figures of that line in 2025 replaced by `own`."""
    again = {(one.document.id, one.line, one.start, one.end) for one in also}  # what a report of 2025 says of 2024, in place of the invented company's
    kept = [one for one in reports() if not (one.line == line and one.end.year == 2025) and (one.document.id, one.line, one.start, one.end) not in again]
    found = Figures([*kept, *own, *also])
    return Q.amount(found, LINES[line], next(one for one in Q.quarters(found) if one.end == ends(2025)[3]))


def millions(value: Decimal | None) -> Decimal | None:
    return None if value is None else value / MILLION


# ── (a) name by name ──
def test_a_nothing_changed_under_the_same_name_subtract_and_no_mark() -> None:
    # depreciation of the year 400 and of nine months 290, both under "Depreciation": 400 - 290 = 110. Nothing refuses: the rule is not asked
    line = "depreciation_amortisation"
    got = fourth(line, given(line, YEAR, WHOLE_YEAR, Depreciation=400), given(line, NINE, NINE_MONTHS, Depreciation=290))
    assert millions(got.value) == 110 and MARK not in got.note and got.calculated == Q.YEAR_LESS_NINE


def test_a_a_later_report_that_names_one_more_line_has_changed_nothing() -> None:
    # next year's report names "Depreciation" 400 and, new, "AmortizationOfIntangibleAssets" 25 for that year. Under the name
    # "Depreciation" nothing changed, so 110 stands; total against total (425 less 290) would have given 135 or an empty place
    line = "depreciation_amortisation"
    own = (given(line, YEAR, WHOLE_YEAR, Depreciation=400), given(line, NINE, NINE_MONTHS, Depreciation=290))
    later = given(line, YEAR_LATER, WHOLE_YEAR, Depreciation=400, AmortizationOfIntangibleAssets=25)
    found = Figures([*(one for one in reports() if not (one.line == line and one.end.year == 2025)), *own, later])
    quarter = next(one for one in Q.quarters(found) if one.end == ends(2025)[3])
    before = Q.amount(found, LINES[line], quarter, rule=False)
    assert before.value is None and "restated" in before.reason  # total against total: 425 is not 400
    got = Q.amount(found, LINES[line], quarter)
    assert millions(got.value) == 110 and MARK not in got.note and got.calculated == Q.YEAR_LESS_NINE
    assert "400 million less 290 million, both read as Depreciation" in got.note and "under that name no later report changed either amount" in got.note
    assert got.parts[0][1].last.read_from == later and got.parts[0][1].last.place == "Depreciation" and not got.parts[0][1].restated


def test_a_the_same_name_given_with_another_amount_is_a_change() -> None:
    # the later report gives "Depreciation" itself as 410: the year was changed and the nine months were not repeated
    line = "depreciation_amortisation"
    got = fourth(line, given(line, YEAR, WHOLE_YEAR, Depreciation=400), given(line, NINE, NINE_MONTHS, Depreciation=290),
                 given(line, YEAR_LATER, WHOLE_YEAR, Depreciation=410, AmortizationOfIntangibleAssets=25))
    assert got.value is None and "400 million as first reported and 410 million as given later" in got.reason and "110 million or 120 million" in got.reason


def test_a_change_under_the_newest_names_is_not_dropped_by_reading_older_names() -> None:
    # the year first as Depreciation 400 and amortisation 25, nine months as 290 and 20; the report of the year after gives the year as
    # Depreciation 410 alone. Under "Depreciation" only one of the two was changed: 110 or 120, so the place is empty. Read under both old
    # names the later report would fall away, and 425 - 310 = 115 would stand with "no later report changed either amount"
    line = "depreciation_amortisation"
    own = (given(line, YEAR, WHOLE_YEAR, Depreciation=400, AmortizationOfIntangibleAssets=25),
           given(line, NINE, NINE_MONTHS, Depreciation=290, AmortizationOfIntangibleAssets=20))
    got = fourth(line, *own, given(line, YEAR_LATER, WHOLE_YEAR, Depreciation=410))
    assert got.value is None and "400 million as first reported and 410 million as given later" in got.reason and "110 million or 120 million" in got.reason
    # a second change under the newest names is no reason to go back to the older ones either
    last = document("annual-2027", "2028-02-09")
    again = fourth(line, *own, given(line, YEAR_LATER, WHOLE_YEAR, Depreciation=410), given(line, last, WHOLE_YEAR, Depreciation=415))
    assert again.value is None and again.reason.endswith("later reports changed it more than once")


def test_a_change_is_not_dropped_where_the_later_report_drops_one_name_and_adds_another() -> None:
    # as above, but the later report gives the year as Depreciation 410 and a name of its own, 5: no report names Depreciation alone
    line = "depreciation_amortisation"
    nine = given(line, NINE, NINE_MONTHS, Depreciation=290, AmortizationOfIntangibleAssets=20)
    own = (given(line, YEAR, WHOLE_YEAR, Depreciation=400, AmortizationOfIntangibleAssets=25), nine)
    got = fourth(line, *own, given(line, YEAR_LATER, WHOLE_YEAR, Depreciation=410, Other=5))
    assert got.value is None and "400 million as first reported and 410 million as given later" in got.reason and "110 million or 120 million" in got.reason
    last = document("annual-2027", "2028-02-09")
    again = fourth(line, *own, given(line, YEAR_LATER, WHOLE_YEAR, Depreciation=410, Other=5), given(line, last, WHOLE_YEAR, Depreciation=415, Other=5))
    assert again.value is None and again.reason.endswith("later reports changed it more than once")
    # the change may lie in the nine months, and the year may be repeated as it was
    other_way = fourth(line, *own, given(line, NINE_LATER, NINE_MONTHS, Depreciation=300, Other=5))
    assert other_way.value is None and "110 million or 100 million" in other_way.reason
    # a later report that repeats the shared name unchanged hides nothing: both names stand, 425 - 310 = 115
    same = fourth(line, *own, given(line, YEAR_LATER, WHOLE_YEAR, Depreciation=400, Other=5))
    assert millions(same.value) == 115 and MARK not in same.note


def test_no_mix_of_names_hides_a_change_of_one_of_the_two_periods() -> None:
    """Every choice of names for one later report of the year: where it gives a name of the first reports with another amount, or only a new name with another total, the place is empty."""
    line, first = "depreciation_amortisation", {"Depreciation": 400, "AmortizationOfIntangibleAssets": 25}
    own = (given(line, YEAR, WHOLE_YEAR, **first), given(line, NINE, NINE_MONTHS, Depreciation=290, AmortizationOfIntangibleAssets=20))
    seen = 0
    for choice in itertools.product((None, 0, 10), (None, 0, 3), (None, 5)):
        told = {name: first[name] + by for name, by in zip(first, choice[:2], strict=True) if by is not None} | ({"Other": 5} if choice[2] else {})
        if not told:
            continue
        got = fourth(line, *own, given(line, YEAR_LATER, WHOLE_YEAR, **told))
        changed = any(by for by in choice[:2]) or set(told) == {"Other"}  # 5 under a wholly new name, where the total was 425
        assert (got.value is None) == changed, (choice, got.reason or got.note)
        seen += 1
    assert seen == 17


def test_a_later_total_under_a_wholly_new_name_is_not_passed_over() -> None:
    # the year first as 400 + 25, then as 430 under one other name: no name can be held against another, and the total is not what it was
    line = "depreciation_amortisation"
    own = (given(line, YEAR, WHOLE_YEAR, Depreciation=400, AmortizationOfIntangibleAssets=25),
           given(line, NINE, NINE_MONTHS, Depreciation=290, AmortizationOfIntangibleAssets=20))
    got = fourth(line, *own, given(line, YEAR_LATER, WHOLE_YEAR, Together=430))
    assert got.value is None and got.reason
    same = fourth(line, *own, given(line, YEAR_LATER, WHOLE_YEAR, Together=425))  # another name, the same total: nothing was changed
    assert millions(same.value) == 115


def test_a_quarter_is_not_made_of_fewer_names_than_the_first_reports_of_both_periods_give() -> None:
    # later reports give both periods as amortisation 27 and 22 and another name: 27 - 22 = 5 would be a quarter without its depreciation
    line = "depreciation_amortisation"
    own = (given(line, YEAR, WHOLE_YEAR, Depreciation=400, AmortizationOfIntangibleAssets=25),
           given(line, NINE, NINE_MONTHS, Depreciation=290, AmortizationOfIntangibleAssets=20))
    got = fourth(line, *own, given(line, YEAR_LATER, WHOLE_YEAR, AmortizationOfIntangibleAssets=27, Other=5),
                 given(line, NINE_LATER, NINE_MONTHS, AmortizationOfIntangibleAssets=22, Other=5))
    assert got.value is None and got.reason
    # later reports that name depreciation alone, unchanged: the first reports' names stand, 425 - 310 = 115 and not 110
    alone = fourth(line, *own, given(line, YEAR_LATER, WHOLE_YEAR, Depreciation=400), given(line, NINE_LATER, NINE_MONTHS, Depreciation=290))
    assert millions(alone.value) == 115 and MARK not in alone.note


# ── (b) both amounts changed by later reports ──
def test_b_both_changed_the_two_later_amounts_with_the_mark_and_what_the_first_pair_gives() -> None:
    # capital expenditure of the year first 1,000 and of nine months 700; next year's reports give 1,040 and 730: 1,040 - 730 = 310
    line = "capital_expenditure"
    got = fourth(line, given(line, YEAR, WHOLE_YEAR, Capex=1000), given(line, NINE, NINE_MONTHS, Capex=700),
                 given(line, YEAR_LATER, WHOLE_YEAR, Capex=1040), given(line, NINE_LATER, NINE_MONTHS, Capex=730))
    assert millions(got.value) == 310 and got.note.startswith(MARK) and "the first reports give 300" in got.note
    # the mark opens the two amounts, their names and their generation
    assert "1,040 million less 730 million, both read as Capex, both as later reports give them (filed 2027-02-09 and 2026-10-30)" in got.note
    assert [reported.restated for _, reported in got.parts] == [True, True] and [millions(reported.first.value) for _, reported in got.parts] == [1000, 700]


def test_b_a_second_change_empties_the_place() -> None:
    line = "capital_expenditure"
    third = document("quarter-2027-3", "2027-10-30", "quarterly")
    got = fourth(line, given(line, YEAR, WHOLE_YEAR, Capex=1000), given(line, NINE, NINE_MONTHS, Capex=700), given(line, YEAR_LATER, WHOLE_YEAR, Capex=1040),
                 given(line, NINE_LATER, NINE_MONTHS, Capex=730), given(line, third, NINE_MONTHS, Capex=735))
    assert got.value is None and got.reason.endswith("later reports changed it more than once")


# ── (c) only one of the two was changed ──
def test_c_only_one_changed_the_place_is_empty_and_names_both_amounts_and_both_answers() -> None:
    # net income of the year 2,000; nine months first 1,500 and later 1,560; the year's amount not repeated: 500 or 440
    line = "net_income"
    got = fourth(line, given(line, YEAR, WHOLE_YEAR, NetIncomeLoss=2000), given(line, NINE, NINE_MONTHS, NetIncomeLoss=1500),
                 given(line, NINE_LATER, NINE_MONTHS, NetIncomeLoss=1560))
    assert got.value is None and got.parts == ()
    assert got.reason == ("not calculated: the earlier part of the year was restated after it was first reported, so the two amounts may not be of one "
                          "version: the fiscal year is 2,000 million as first reported; the earlier part of the year is 1,500 million as first reported "
                          "and 1,560 million as given later; the quarter would be 500 million or 440 million")


def test_c_the_year_repeated_unchanged_beside_changed_nine_months_is_still_only_one() -> None:
    line = "net_income"
    got = fourth(line, given(line, YEAR, WHOLE_YEAR, NetIncomeLoss=2000), given(line, NINE, NINE_MONTHS, NetIncomeLoss=1500),
                 given(line, NINE_LATER, NINE_MONTHS, NetIncomeLoss=1560), given(line, YEAR_LATER, WHOLE_YEAR, NetIncomeLoss=2000))
    assert got.value is None and "2,000 million as first reported and repeated unchanged" in got.reason and "500 million or 440 million" in got.reason


# ── the change of last year, shown by both reports or by one ──
def last_year(of: Document, period: tuple[str, str], amount: int) -> Figure:
    return given("capital_expenditure", of, (period[0].replace("2025", "2024"), period[1].replace("2025", "2024")), Capex=amount)


def test_both_reports_already_show_last_years_change_subtract_and_say_so_with_the_mark() -> None:
    # 2024 as first reported: nine months 43, the year 60 (12 + 15 + 16 + 17). The nine-month report of 2025 gives 2024's nine months as 45
    # and the annual report gives 2024 as 63: both stand on the new basis, so 1,000 - 700 = 300 is of one version
    line = "capital_expenditure"
    got = fourth(line, given(line, YEAR, WHOLE_YEAR, Capex=1000), given(line, NINE, NINE_MONTHS, Capex=700),
                 also=(last_year(YEAR, WHOLE_YEAR, 63), last_year(NINE, NINE_MONTHS, 45)))
    assert millions(got.value) == 300 and got.note.startswith(MARK) and "both already show last year's change" in got.note
    assert "1,000 million less 700 million, both read as Capex" in got.note and "filed 2026-02-09" in got.note and "filed 2025-10-30" in got.note


def test_the_change_lies_between_the_two_reports_the_place_stays_empty() -> None:
    line = "capital_expenditure"
    got = fourth(line, given(line, YEAR, WHOLE_YEAR, Capex=1000), given(line, NINE, NINE_MONTHS, Capex=700), also=(last_year(YEAR, WHOLE_YEAR, 63),))
    # §4o point 3: the reason names both amounts and what they would give
    assert got.value is None and got.reason == f"{Q.RECAST}: the fiscal year is 1,000 million; the earlier part of the year is 700 million; the quarter would be 300 million"


# ── without the amounts under each name: whole against whole, as before ──
def test_a_figure_added_up_from_names_whose_amounts_are_not_kept_is_held_whole_against_whole() -> None:
    # a stored row keeps the sum and its place, not the amount under each name: then no name is shared, and the reason from before stands
    line = "depreciation_amortisation"
    stored = Figure(line, 425 * MILLION, day("2025-12-31"), YEAR_LATER, "Depreciation + AmortizationOfIntangibleAssets", day("2025-01-01"))
    got = fourth(line, given(line, YEAR, WHOLE_YEAR, Depreciation=400), given(line, NINE, NINE_MONTHS, Depreciation=290), stored)
    assert stored.amounts == {} and got.value is None and "restated" in got.reason


# ── a figure built on a marked one carries the mark ──
def test_a_measure_of_the_quarter_made_of_a_marked_figure_carries_the_mark() -> None:
    line = "capital_expenditure"
    kept = [one for one in reports() if not (one.line == line and one.end.year == 2025)]
    found = Figures([*kept, given(line, YEAR, WHOLE_YEAR, Capex=1000), given(line, NINE, NINE_MONTHS, Capex=700),
                     given(line, YEAR_LATER, WHOLE_YEAR, Capex=1040), given(line, NINE_LATER, NINE_MONTHS, Capex=730)])
    quarter = next(one for one in Q.quarters(found) if one.end == ends(2025)[3])
    company = M.Company("ordinary", found)
    of_line = M.line_of_quarter(REGISTRY, company, line, quarter)
    cash = M.calculate(REGISTRY, company, "free_cash_flow", quarter)  # operating cash flow 55 less capital expenditure 310
    assert millions(of_line.value) == 310 and millions(cash.value) == 55 - 310 and of_line.restated and cash.restated
    for result in (of_line, cash):
        assert any(note.startswith(f"capital expenditure: {MARK}") and "the first reports give 300" in note for note in result.notes), result.measure
    margin = M.calculate(REGISTRY, company, "operating_margin", quarter)  # not made of it: no mark
    assert margin.value is not None and not any(MARK in note for note in margin.notes)


# ── the recorded answers of the SEC ──
def real(name: str) -> Figures:
    facts = sec.parsed((FIXTURES / name).read_bytes())
    return from_sec(facts, facts["cik"], REGISTRY.lines, NAMES)


def at(found: Figures, line: str, end: str, **how: Any) -> Q.Amount:
    return Q.amount(found, LINES[line], next(one for one in Q.quarters(found) if str(one.end) == end), **how)


def test_alphabets_depreciation_of_the_fourth_quarter_of_2025_and_its_twelve_months() -> None:
    found = real("companies_sec_googl_quarters.json")
    before, got = at(found, "depreciation_amortisation", "2025-12-31", rule=False), at(found, "depreciation_amortisation", "2025-12-31")
    assert before.value is None and before.reason == Q.OTHER_SCOPE
    # the annual report names depreciation alone, 21,136; the nine months are 15,096 under that name in both reports that give them
    assert millions(got.value) == 21_136 - 15_096 == 6_040 and MARK not in got.note
    assert "21,136 million less 15,096 million, both read as Depreciation" in got.note
    # the figure says that the amortisation of intangible assets is not in it: the annual report does not name it
    said = M.line_of_quarter(REGISTRY, M.Company("ordinary", found), "depreciation_amortisation", next(one for one in Q.quarters(found) if str(one.end) == "2025-12-31"))
    assert millions(said.value) == 6_040 and any("only depreciation is named in this filing" in note for note in said.notes)
    four = Q.last(found, 4)
    assert [str(one.end) for one in four] == ["2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"]
    sums = {line: sum((Q.amount(found, LINES[line], one).value for one in four), Decimal(0)) / MILLION for line in ("operating_income", "depreciation_amortisation")}
    assert sums == {"operating_income": 156_976, "depreciation_amortisation": 28_915} and sum(sums.values()) == 185_891  # EBITDA of the twelve months


# ── the last twelve months (§4o, point 7) ──
def twelve(found: Figures, line: str) -> Any:
    """A line over the last twelve months, as every measure takes it: its amount, or the reason why there is none; and what is said of it."""
    working = M._Working(REGISTRY, M.Company("ordinary", found), None)
    try:
        return millions(working.line(LINES[line], found.last_twelve_months())), working
    except M._Empty as empty:
        return empty.detail, working


def test_alphabets_twelve_months_are_the_sum_of_four_quarters_where_the_reports_name_different_lines() -> None:
    # the year 21,136 is depreciation alone; the nine months of 2026 (22,875) and of 2025 (15,471) hold amortisation too. 21,136 + 22,875 -
    # 15,471 = 28,540 takes off 375 of amortisation that the year does not hold; the four quarters are 6,040 + 22,875 = 28,915
    found = real("companies_sec_googl_quarters.json")
    value, working = twelve(found, "depreciation_amortisation")
    assert value == 28_915
    assert any("the sum of its four newest quarters" in note for note in working.notes) and any("only depreciation is named in this filing" in note for note in working.notes)
    ebitda = M.calculate(REGISTRY, M.Company("ordinary", found), "ebitda", found.last_twelve_months())
    assert millions(ebitda.value) == 185_891 and any("the sum of its four newest quarters" in note for note in ebitda.notes)


def mixed(year: dict[str, int], now: dict[str, int], before: dict[str, int]) -> Figures:
    """The invented company with depreciation of its own, its newest report that of nine months of 2025: the year 2024, and nine months
    of 2025 and of 2024, each under the names given. The three quarters of 2025 are 30 each, as depreciation alone."""
    line = "depreciation_amortisation"
    kept = [one for one in reports(upto=(2025, 2)) if one.line != line]
    of = {one.document.id: one.document for one in kept}
    three = [given(line, of[f"quarter-2025-{n + 1}"], (str(starts(2025)[n]), str(ends(2025)[n])), Depreciation=30) for n in range(3)]
    return Figures([*kept, *three, given(line, of["annual-2024"], ("2024-01-01", "2024-12-31"), **year),
                    given(line, of["quarter-2025-3"], NINE_MONTHS, **now), given(line, of["quarter-2024-3"], ("2024-01-01", "2024-09-30"), **before)])


def test_the_same_names_change_nothing_and_an_empty_quarter_empties_the_twelve_months_with_its_reason() -> None:
    same = mixed(year={"Depreciation": 100}, now={"Depreciation": 90}, before={"Depreciation": 70})
    assert twelve(same, "depreciation_amortisation")[0] == 120  # 100 + 90 - 70, as before
    assert not any("four newest quarters" in note for note in twelve(same, "depreciation_amortisation")[1].notes)
    other = mixed(year={"Depreciation": 100}, now={"Depreciation": 90}, before={"Depreciation": 70, "AmortizationOfIntangibleAssets": 5})
    assert twelve(other, "depreciation_amortisation")[0] == (100 - 70) + 90  # not 100 + 90 - 75
    # the two periods of 2024 share no name: the fourth quarter cannot be made, and the twelve months say why
    none = mixed(year={"Depreciation": 100}, now={"Depreciation": 90}, before={"Whole": 75})
    said = twelve(none, "depreciation_amortisation")[0]
    assert isinstance(said, str) and "2024-10-01 to 2024-12-31: not calculated" in said


def mixed_line(line: str, year: dict[str, int], now: dict[str, int], before: dict[str, int], quarters_named: tuple[int, ...] = (1, 2, 3)) -> Figures:
    """As `mixed`, for any line; the quarters of 2025 whose own report gives the line are those in `quarters_named`, 30 each."""
    kept = [one for one in reports(upto=(2025, 2)) if one.line != line]
    of = {one.document.id: one.document for one in kept}
    name = next(iter(now))
    three = [given(line, of[f"quarter-2025-{n}"], (str(starts(2025)[n - 1]), str(ends(2025)[n - 1])), **{name: 30}) for n in quarters_named]
    return Figures([*kept, *three, given(line, of["annual-2024"], ("2024-01-01", "2024-12-31"), **year),
                    given(line, of["quarter-2025-3"], NINE_MONTHS, **now), given(line, of["quarter-2024-3"], ("2024-01-01", "2024-09-30"), **before)])


def test_a_quarter_that_names_no_such_line_empties_the_twelve_months_and_is_never_counted_as_nothing() -> None:
    found = mixed_line("dividends", {"PaymentsOfDividends": 100}, {"PaymentsOfDividendsCommonStock": 90}, {"PaymentsOfDividends": 70}, ())
    working = M._Working(REGISTRY, M.Company("ordinary", found), None)
    try:
        working.line(LINES["dividends"], found.last_twelve_months())
        raise AssertionError("the twelve months were made with a quarter missing")
    except M._Empty as empty:
        assert empty.part_missing and "Dividends" in empty.detail
    cash = [one for one in found.all if one.line == "operating_cash_flow"]  # the other lines of the measure, so that it gets as far as dividends
    more = [Figure(line, one.value, one.end, one.document, line, one.start, named=((1, line, one.value),)) for one in cash for line in ("change_in_cash", "investing_cash_flow")]
    whole = Figures([*found.all, *more])
    rest = M.calculate(REGISTRY, M.Company("ordinary", whole), "cash_everything_else", whole.last_twelve_months())
    assert rest.value is None and "Dividends" in rest.detail


def test_a_one_off_item_that_cannot_be_made_is_named_beside_the_tax_rate() -> None:
    other = mixed_line("disposal_gain", {"GainLossOnDispositionOfAssets": 100}, {"GainLossOnSaleOfPropertyPlantEquipment": 30}, {"GainLossOnSaleOfPropertyPlantEquipment": 20})
    working = M._Working(REGISTRY, M.Company("ordinary", other), None)
    assert not working.moves_the_rate(LINES["disposal_gain"], other.last_twelve_months(), Decimal(100) * MILLION, Decimal(1000) * MILLION)
    assert any("could not be weighed in the tax rate" in note for note in working.notes)


def test_a_one_off_line_read_under_different_names_follows_the_same_rule() -> None:
    other = mixed_line("disposal_gain", {"GainLossOnDispositionOfAssets": 100}, {"GainLossOnSaleOfPropertyPlantEquipment": 30}, {"GainLossOnSaleOfPropertyPlantEquipment": 20})
    assert isinstance(twelve(other, "disposal_gain")[0], str)  # the fourth quarter of 2024 shares no name: not 100 + 30 - 20
    same = mixed_line("disposal_gain", {"GainLossOnDispositionOfAssets": 100}, {"GainLossOnDispositionOfAssets": 30}, {"GainLossOnDispositionOfAssets": 20})
    assert twelve(same, "disposal_gain")[0] == 110


def test_twelve_months_of_mixed_names_without_four_stored_quarters_are_empty() -> None:
    found = mixed(year={"Depreciation": 100}, now={"Depreciation": 90}, before={"Depreciation": 70, "AmortizationOfIntangibleAssets": 5})
    halves = Figures([one for one in found.all if (one.start, one.end) != (starts(2025)[1], ends(2025)[1]) and one.end != ends(2025)[1]])
    said = twelve(halves, "depreciation_amortisation")[0]
    assert isinstance(said, str) and "are not all stored" in said


def test_teslas_net_income_of_the_fourth_quarter_of_2024_stays_empty_and_names_both_answers() -> None:
    found = real("companies_sec_tsla_quarters.json")
    got = at(found, "net_income", "2024-12-31")
    # the year is 7,091 in both annual reports; the nine months were 4,774 and are 4,963 in the report of the year after
    assert got.value is None and "7,091 million as first reported and repeated unchanged" in got.reason
    assert "4,774 million as first reported and 4,963 million as given later" in got.reason and got.reason.endswith("the quarter would be 2,317 million or 2,128 million")
    capex = at(found, "capital_expenditure", "2024-12-31")  # both changed by the reports of the year after: 11,342 - 8,562; first 11,339 - 8,556
    assert millions(capex.value) == 2_780 and capex.note.startswith(MARK) and "the first reports give 2,783 million" in capex.note


# ── a figure that exists before this rule does not change by it ──
BEFORE = json.loads((FIXTURES / "companies_quarters_before_4o.json").read_text(encoding="utf-8"))["figures"]
# how many figures each recorded answer had before the rule, and how many empty places the rule fills in it
COUNTS = {"companies_sec_aapl.json": (110, 0), "companies_sec_amzn.json": (95, 0), "companies_sec_ba.json": (94, 0), "companies_sec_googl.json": (77, 1),
          "companies_sec_googl_quarters.json": (511, 6), "companies_sec_meta.json": (72, 0), "companies_sec_meta_2024.json": (0, 0),
          "companies_sec_msft.json": (63, 0), "companies_sec_nvda.json": (84, 0), "companies_sec_pg.json": (68, 0), "companies_sec_tsla.json": (92, 0),
          "companies_sec_tsla_quarters.json": (553, 6), "companies_sec_wmt.json": (96, 0)}


def test_every_recorded_answer_is_counted() -> None:
    assert set(COUNTS) == set(BEFORE) == {path.name for path in FIXTURES.glob("companies_sec_*.json")}
    assert (sum(unchanged for unchanged, _ in COUNTS.values()), sum(filled for _, filled in COUNTS.values())) == (1915, 13)


@pytest.mark.parametrize("name", sorted(COUNTS))
def test_no_figure_from_before_the_rule_changes_and_the_rule_fills_only_empty_places(name: str) -> None:
    found = real(name)
    unchanged, filled = 0, []
    for quarter in Q.quarters(found):
        for line in LINES.values():
            got, recorded = Q.amount(found, line, quarter), BEFORE[name].get(line.id, {}).get(str(quarter.end))
            if recorded is not None:
                assert got.value is not None and str(got.value) == recorded, (line.id, quarter.end)
                assert got == Q.amount(found, line, quarter, rule=False), (line.id, quarter.end)  # and nothing beside the figure either
                unchanged += 1
            elif got.value is not None:
                filled.append((line.id, str(quarter.end)))
    assert (unchanged, len(filled)) == COUNTS[name], filled
    assert unchanged == sum(len(of) for of in BEFORE[name].values())  # none of the recorded figures is of a quarter that is gone


# ── the job: the amounts under each name are those of the answer just read; what it stores is as before ──
def test_the_job_stores_the_quarter_with_its_note_and_the_stored_figures_it_is_read_from() -> None:
    import datetime as dt

    from ingest.companies import job
    from tests import companies_stand_ins as stand

    there, db = stand.Sec(), stand.Memory()
    there.company(1652044, facts=json.loads((FIXTURES / "companies_sec_googl_quarters.json").read_text(encoding="utf-8")))
    db.ask("INV")
    assert job.Job(db, there.reader(), REGISTRY, NAMES, lambda: dt.datetime(2026, 12, 31, 12, tzinfo=dt.UTC)).run(False) == 0
    assert not any("named" in row or "read_from" in row for row in db.tables["figures"])  # nothing new is stored
    rows = {(row["item_id"], str(row["quarter_end"])): row for row in db.tables["quarters"] if row["kind"] == "line"}
    fourth_quarter = rows[("depreciation_amortisation", "2025-12-31")]
    assert fourth_quarter["value"] == 6_040 * MILLION and fourth_quarter["calculated"].endswith(Q.YEAR_LESS_NINE) and not fourth_quarter["restated"]
    assert any("21,136 million less 15,096 million, both read as Depreciation" in note for note in fourth_quarter["notes"])
    assert not any(MARK in note for note in fourth_quarter["notes"])
    # the two stored rows it is made of: the year of the annual report, and the nine months of the report they are read from (15,471 with
    # the amortisation it also names; 15,096 is its amount under "Depreciation")
    used = sorted((row["value"] / MILLION, row["place"]) for row in db.tables["figures"] if row["id"] in fourth_quarter["figure_ids"])
    assert used == [(15_471, "Depreciation + AmortizationOfIntangibleAssets"), (21_136, "Depreciation")]
    marked = rows[("buybacks", "2025-09-30")]  # both amounts changed by the reports of the year after
    assert marked["restated"] and marked["value"] == 11_504 * MILLION and any(f": {MARK}: 39,810 million less 28,306 million" in note for note in marked["notes"])
