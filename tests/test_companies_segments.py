"""PLAN-0017, the owner's order of 2026-12-29, point 4: figures by segment out of a report's own data file. Every company, name and
number here is INVENTED; the shape of the file is the XBRL standard's, and what the axes mean is the accounting board's guide."""

from __future__ import annotations

import datetime as dt
from decimal import Decimal

import pytest

from ingest.companies import sec, segments

CIK = 11
REVENUE, INCOME = "us-gaap:Revenues", "us-gaap:OperatingIncomeLoss"
SEG, ITEM, PRODUCT = "us-gaap:StatementBusinessSegmentsAxis", "srt:ConsolidationItemsAxis", "srt:ProductOrServiceAxis"
OPERATING, ELIMINATION, CORPORATE = "us-gaap:OperatingSegmentsMember", "us-gaap:IntersegmentEliminationMember", "us-gaap:CorporateNonSegmentMember"
HEAD = ('<?xml version="1.0" encoding="utf-8"?>\n<xbrl xmlns="http://www.xbrl.org/2003/instance" xmlns:xbrldi="http://xbrl.org/2006/xbrldi"'
        ' xmlns:iso4217="http://www.xbrl.org/2003/iso4217" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"'
        ' xmlns:us-gaap="http://fasb.org/us-gaap/2026" xmlns:srt="http://fasb.org/srt/2026" xmlns:inv="http://invented.example/20251231"'
        ' xmlns:link="http://www.xbrl.org/2003/linkbase" xmlns:xlink="http://www.w3.org/1999/xlink">'
        '<link:schemaRef xlink:href="https://invented.example/never-opened.xsd" xlink:type="simple"/>')
UNITS = ('<unit id="usd"><measure>iso4217:USD</measure></unit><unit id="each"><divide><unitNumerator><measure>iso4217:USD</measure></unitNumerator>'
         "<unitDenominator><measure>shares</measure></unitDenominator></divide></unit>")
YEAR = ("2025-01-01", "2025-12-31")


def fact(value: object, *members: tuple[str, str], tag: str = REVENUE, period: tuple[str, ...] = YEAR, cik: int = CIK, unit: str = "usd",
         more: str = 'decimals="-6"') -> str:
    """A figure with its own context, which stands after it: the order in a file is free."""
    fact.count += 1  # type: ignore[attr-defined]
    name = f"c{fact.count}"  # type: ignore[attr-defined]
    parts = "".join(f'<xbrldi:explicitMember dimension="{axis}"> {member}\n</xbrldi:explicitMember>' for axis, member in members)
    time = f"<startDate>{period[0]}</startDate><endDate>{period[1]}</endDate>" if len(period) == 2 else f"<instant>{period[0]}</instant>"
    return (f'<{tag} contextRef="{name}" unitRef="{unit}" {more}>{value}</{tag}><context id="{name}"><entity>'
            f'<identifier scheme="http://www.sec.gov/CIK">{cik:010d}</identifier>{f"<segment>{parts}</segment>" if parts else ""}</entity>'
            f"<period>{time}</period></context>")


fact.count = 0  # type: ignore[attr-defined]


def file(*facts: str, head: str = HEAD) -> bytes:
    return (head + "".join(facts) + UNITS + "</xbrl>").encode()


def table(*facts: str, tag: str = REVENUE) -> segments.Table:
    [found] = segments.tables(segments.read(file(*facts), CIK, (REVENUE, INCOME)), tag)
    return found


ONE, TWO = (SEG, "inv:OneMember"), (SEG, "inv:TwoMember")


# ── the model of the guide ─────────────────────────────────────────────────────────────────────────────────────────
def test_segments_alone_make_the_total() -> None:
    found = table(fact(100), fact(60, ONE), fact(40, TWO))
    assert (found.start, found.end, found.currency, found.total) == (dt.date(2025, 1, 1), dt.date(2025, 12, 31), "USD", 100)
    assert found.segments == {"own:OneMember": 60, "own:TwoMember": 40} and not found.items and found.difference == 0


def test_eliminations_and_the_corporate_part_are_added_with_their_sign() -> None:
    found = table(fact(97), fact(60, ONE, (ITEM, OPERATING)), fact(45, TWO, (ITEM, OPERATING)), fact(105, (ITEM, OPERATING)),
                  fact(-9, (ITEM, ELIMINATION)), fact(1, (ITEM, CORPORATE)))
    assert found.segments == {"own:OneMember": 60, "own:TwoMember": 45} and found.items == {ELIMINATION: -9, CORPORATE: 1}
    assert found.subtotals == {OPERATING: 105} and found.added == 97 and found.difference == 0  # the subtotal is not added again


def test_a_difference_is_said_and_not_hidden() -> None:
    found = table(fact(100), fact(60, ONE), fact(30, TWO))
    assert found.added == 90 and found.difference == 10


def test_without_a_total_there_is_no_verdict() -> None:
    found = table(fact(60, ONE))
    assert found.total is None and found.difference is None


def test_the_value_before_the_items_is_taken_when_a_segment_has_both() -> None:
    found = table(fact(97), fact(55, ONE), fact(60, ONE, (ITEM, OPERATING)), fact(40, TWO), fact(-3, (ITEM, ELIMINATION)))
    assert found.segments == {"own:OneMember": 60, "own:TwoMember": 40} and found.difference == 0


def test_an_item_given_only_segment_by_segment_is_no_item_of_the_company_and_the_verdict_says_when_it_closes_the_sum() -> None:
    """Until 2026-12-30 this test asked for the fault: such an item was added as if the company gave it (Boeing's 562 once too often)."""
    by_segment = (fact(-2, ONE, (ITEM, ELIMINATION)), fact(-1, TWO, (ITEM, ELIMINATION)))
    parts = (fact(97), fact(60, ONE, (ITEM, OPERATING)), fact(40, TWO, (ITEM, OPERATING)), *by_segment)
    alone = table(*parts)
    assert not alone.items and alone.inside == {ELIMINATION: -3} and alone.difference == -3
    assert alone.verdict == "exact with the items the file gives segment by segment"
    assert table(fact(96), *parts[1:]).verdict == "not shown: the segments and the other items are not the company's total"
    given = table(*parts, fact(-3, (ITEM, ELIMINATION)))
    assert given.items == {ELIMINATION: -3} and given.verdict == "exact"


def test_the_sum_of_segments_among_the_segments_is_not_added() -> None:
    found = table(fact(100), fact(60, ONE), fact(40, (SEG, "us-gaap:AllOtherSegmentsMember")), fact(60, (SEG, segments.SUBTOTAL)))
    assert found.subtotals == {segments.SUBTOTAL: 60} and found.difference == 0


def test_a_part_of_a_segment_is_no_segment() -> None:
    report = segments.read(file(fact(100), fact(60, ONE), fact(40, TWO), fact(25, ONE, (PRODUCT, "inv:ThingMember"))), CIK, (REVENUE,))
    assert segments.tables(report, REVENUE)[0].difference == 0
    assert segments.axes(report) == {(): 1, (SEG,): 2, (PRODUCT, SEG): 1}


def test_years_come_newest_first_and_a_quarter_is_no_year() -> None:
    old, quarter = ("2024-01-01", "2024-12-31"), ("2025-10-01", "2025-12-31")
    report = segments.read(file(fact(9, ONE, period=old), fact(9, period=old), fact(5, ONE), fact(2, ONE, period=quarter)), CIK, (REVENUE,))
    assert [found.end.year for found in segments.tables(report, REVENUE)] == [2025, 2024]


def test_each_name_has_its_own_table() -> None:
    parts = (fact(100), fact(100, ONE), fact(-7, tag=INCOME), fact(5, ONE, tag=INCOME), fact(-12, (ITEM, CORPORATE), tag=INCOME))
    assert table(*parts).total == 100 and table(*parts, tag=INCOME).difference == 0


def test_a_file_without_segments_has_no_table() -> None:
    assert segments.tables(segments.read(file(fact(100), fact(3, (PRODUCT, "inv:ThingMember"))), CIK, (REVENUE,)), REVENUE) == []


# ── what a figure is ───────────────────────────────────────────────────────────────────────────────────────────────
def test_a_figure_told_twice_counts_once_and_the_exact_one_is_taken() -> None:
    rounded = fact(61_000_000_000, ONE, more='decimals="-9"')
    found = table(fact(60_600_000_000, ONE), rounded, fact(60_600_000_000, ONE))
    assert found.segments == {"own:OneMember": 60_600_000_000} and found.unsure == 0


@pytest.mark.parametrize("second", ['decimals="-6"', 'decimals="-9"'])
def test_two_values_that_do_not_agree_are_counted_and_not_used(second: str) -> None:
    found = table(fact(62_000_000_000), fact(60_600_000_000, ONE), fact(62_000_000_000, ONE, more=second), fact(1, TWO))
    assert found.unsure == 1 and found.segments == {"own:TwoMember": 1} and found.difference


def test_only_this_companys_money_over_a_period_is_read() -> None:
    found = table(fact(100), fact(100, ONE), fact(7, TWO, cik=22), fact(7, TWO, unit="each"), fact(7, TWO, period=("2025-12-31",)),
                  fact("", TWO, more='xsi:nil="true"'))
    assert found.segments == {"own:OneMember": 100}


def test_a_name_is_known_by_its_address_and_not_by_its_prefix() -> None:
    swapped = HEAD.replace("xmlns:us-gaap=", "xmlns:g=").replace("xmlns:inv=", "xmlns:us-gaap=")
    one = fact(60, ("g:StatementBusinessSegmentsAxis", "us-gaap:OneMember"), tag="g:Revenues")
    report = segments.read(file(one, fact(9, tag="us-gaap:Revenues"), head=swapped), CIK, (REVENUE,))
    assert segments.tables(report, REVENUE)[0].segments == {"own:OneMember": 60} and len(report.figures) == 1
    assert segments.named("http://fasb.org/us-gaap/2021-01-31", "X") == "us-gaap:X"
    assert segments.named("http://fasb.org.invented.example/us-gaap/2026", "X") == "own:X"


def test_a_number_stays_as_it_was_sent() -> None:
    assert table(fact("0.10", ONE)).segments["own:OneMember"] == Decimal("0.10")


# ── a file that is not what was expected ───────────────────────────────────────────────────────────────────────────
ENTITY = HEAD.replace("?>\n", '?>\n<!DOCTYPE xbrl [<!ENTITY a "9"><!ENTITY b "&a;&a;">]>', 1)
OUTSIDE = HEAD.replace("?>\n", '?>\n<!DOCTYPE xbrl [<!ENTITY a SYSTEM "file:///etc/hostname">]>', 1)
ELSEWHERE = HEAD.replace("?>\n", '?>\n<!DOCTYPE xbrl SYSTEM "https://invented.example/a.dtd">', 1)


@pytest.mark.parametrize("body, why", [
    (file(fact("&b;"), head=ENTITY), "the file declares a document type"),
    (file(fact("&a;"), head=OUTSIDE), "the file declares a document type"),
    (file(fact(1), head=ELSEWHERE), "the file declares a document type"),
    (file(fact("&a;")), "the file is not well-formed XML"),
    (file(fact(1))[:-9], "the file is not well-formed XML"),
    (b"", "the file is not well-formed XML"),
    (b"<html/>", "the file is no XBRL document"),
    (file(fact(1, cik=22)), "the file is not about this company"),
    (file(fact("planted")), "a figure is no number"),
    (file(fact("NaN")), "a figure is no number"),
    (file(fact("1" * 400)), "the file has a number, a date or a name that is too long"),
    (file(fact(1), f'<x:y xmlns:x="{"a" * 400}"/>'), "the file has a number, a date or a name that is too long"),
    (file(fact(1, ("nobody:Axis", "inv:X"))), "the file uses a name it does not declare"),
    (file(fact(1, (SEG, "OneMember"))), "the file uses a name it does not declare"),
    (file(fact(1, ONE, TWO)), "a context names one axis twice"),
    (file(fact(1), '<us-gaap:Revenues contextRef="none" unitRef="usd">1</us-gaap:Revenues>'), "a figure points to a context or a unit that is not there"),
    (file(fact(1), fact(1, unit="none")), "a figure points to a context or a unit that is not there"),
    (file(fact(1), '<context id="twice"/><context id="twice"/>'), "the file has too many contexts, or one twice"),
])
def test_another_file_is_refused_with_a_fixed_sentence(body: bytes, why: str) -> None:
    with pytest.raises(sec.NotRead) as refused:
        segments.read(body, CIK, (REVENUE,))
    assert str(refused.value) == why


def test_the_counts_are_limited(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(segments, "MAX_FACTS", 2)
    with pytest.raises(sec.NotRead, match="more figures"):
        segments.read(file(fact(1), fact(2), fact(3)), CIK, (REVENUE,))
    monkeypatch.setattr(segments, "MAX_CONTEXTS", 1)
    with pytest.raises(sec.NotRead, match="too many contexts"):
        segments.read(file(fact(1), fact(2)), CIK, (REVENUE,))


def test_a_file_nested_deep_is_read_without_harm() -> None:
    deep = "<inv:x>" * 50_000 + "</inv:x>" * 50_000
    assert segments.read(file(deep, fact(1, ONE)), CIK, (REVENUE,)).figures


# ── the ten companies (the owner's word of 2026-12-30): general rules, each from the file ──────────────────────────
OLD, OLDER = ("2024-01-01", "2024-12-31"), ("2023-01-01", "2023-12-31")
PROFIT = "inv:SegmentProfit"


def test_sales_between_segments_given_segment_by_segment_stand_inside_the_segments_and_are_not_added_again() -> None:
    """The fault of the first proof: a company's removal of them (-9) is its own line; the 4 and the 5 are parts of the 60 and the 49."""
    found = table(fact(100), fact(60, ONE, (ITEM, OPERATING)), fact(49, TWO, (ITEM, OPERATING)), fact(4, ONE, (ITEM, ELIMINATION)),
                  fact(5, TWO, (ITEM, ELIMINATION)), fact(-9, (ITEM, "inv:UnallocatedAndEliminationsMember")))
    assert found.items == {"own:UnallocatedAndEliminationsMember": -9} and found.inside == {ELIMINATION: 9}
    assert found.difference == 0 and found.verdict == "exact"


def wide(*facts: str) -> dict[str, list[segments.Table]]:
    """Every name a file gives by segment."""
    return segments.by_name(segments.read(file(*facts), CIK, None))


@pytest.mark.parametrize("corporate", [(SEG, CORPORATE), (SEG, "us-gaap:CorporateAndOtherMember"), (SEG, "inv:UnallocatedCorporateCostsMember"),
                                       (SEG, "inv:CorporateMember"), (ITEM, "inv:AnythingMember")])
def test_a_corporate_line_is_an_item_on_whichever_axis_it_stands(corporate: tuple[str, str]) -> None:
    found = table(fact(8, tag=INCOME), fact(7, ONE, tag=INCOME), fact(4, TWO, tag=INCOME), fact(-3, corporate, tag=INCOME), tag=INCOME)
    assert set(found.segments) == {"own:OneMember", "own:TwoMember"} and list(found.items.values()) == [-3] and found.verdict == "exact"


def test_a_segment_whose_name_only_begins_like_a_corporate_line_stays_a_segment() -> None:
    found = table(fact(100), fact(60, ONE), fact(40, (SEG, "inv:CorporateAndInvestmentBankMember")))
    assert len(found.segments) == 2 and not found.items


@pytest.mark.parametrize("total", [(SEG, "us-gaap:ReportableSegmentsMember"), (SEG, OPERATING), (ITEM, OPERATING), (SEG, segments.SUBTOTAL)])
def test_a_companys_own_sum_of_its_segments_is_never_added(total: tuple[str, str]) -> None:
    found = table(fact(100), fact(60, ONE), fact(40, TWO), fact(100, total))
    assert found.verdict == "exact" and list(found.subtotals.values()) == [100]


def test_a_company_with_one_segment_has_one_segment_that_is_the_company() -> None:
    found = table(fact(100), fact(100, ONE))
    assert len(found.segments) == 1 and found.verdict == "exact"


def test_a_year_that_does_not_add_up_to_the_dollar_says_why_and_is_not_exact() -> None:
    assert table(fact(100), fact(60, ONE), fact(39, TWO)).verdict == "not shown: the segments and the other items are not the company's total"
    assert table(fact(60, ONE), fact(40, TWO)).verdict == "not shown: the file gives no total of the company beside the segments"
    own_sum = table(fact(90), fact(60, ONE, (ITEM, OPERATING)), fact(40, TWO, (ITEM, OPERATING)), fact(100, (ITEM, OPERATING)))
    assert own_sum.verdict.startswith("not shown: the segments are the company's own sum of them")
    twice = table(fact(100), fact(60, ONE), fact(40, TWO), fact(41, TWO))
    assert twice.verdict == "not shown: an amount is given with two values"


def test_the_difference_found_under_another_name_is_a_hint_and_no_verdict() -> None:
    other = "inv:OtherCorporateIncome"
    found = wide(fact(103), fact(60, ONE), fact(40, TWO), fact(3, (ITEM, CORPORATE), tag=other), fact(1, ONE, tag=other))
    [year] = found[REVENUE]
    assert segments.elsewhere(found, year) == ["own:OtherCorporateIncome"] and year.verdict.startswith("not shown")
    exact = wide(fact(100), fact(60, ONE), fact(40, TWO), fact(0, (ITEM, CORPORATE), tag=other), fact(1, ONE, tag=other))
    assert segments.elsewhere(exact, exact[REVENUE][0]) == []  # no difference, so nothing to look for: a zero elsewhere explains nothing


def test_without_names_every_figure_with_a_unit_is_read_and_a_text_is_passed_over() -> None:
    text = f'<inv:PolicyTextBlock contextRef="c1">{"long " * 500}</inv:PolicyTextBlock>'
    found = wide(text, fact(100), fact(100, ONE), fact(7, ONE, tag=PROFIT), fact(3, ONE, tag="inv:Headcount", unit="each"))
    assert set(found) == {REVENUE, "own:SegmentProfit"}


# ── operating income under another measure's name ──────────────────────────────────────────────────────────────────
BEFORE_TAX = "us-gaap:IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest"


def profit(*tags: str) -> tuple[str, str] | None:
    return segments.chosen(wide(fact(100), fact(100, ONE), *(fact(5, ONE, tag=tag) for tag in tags))).get("operating income")


def test_operating_income_is_taken_under_its_own_name_first_and_otherwise_under_the_nearest_measure_which_is_said() -> None:
    assert profit(PROFIT, BEFORE_TAX, INCOME) == (INCOME, "its own name")
    assert profit("us-gaap:GrossProfit", BEFORE_TAX, PROFIT) == ("own:SegmentProfit", "another measure's name")
    assert profit("us-gaap:GrossProfit", BEFORE_TAX) == (BEFORE_TAX, "another measure's name")
    assert profit("us-gaap:GrossProfit", "us-gaap:NetIncomeLoss") == ("us-gaap:GrossProfit", "another measure's name")


@pytest.mark.parametrize("tag", ["us-gaap:NetIncomeLoss", "inv:SegmentNetIncomeLoss", "us-gaap:IncomeTaxExpenseBenefit", "us-gaap:InterestIncomeOperating", "inv:SegmentRevenueAndIncome",
                                 "us-gaap:OperatingExpenses", "us-gaap:Assets", "inv:OperatingCosts", "us-gaap:OtherNonoperatingIncomeExpense"])
def test_a_name_that_is_no_profit_of_a_segment_is_never_taken_for_operating_income(tag: str) -> None:
    assert profit(tag) is None


def test_revenue_takes_the_first_of_its_names_the_file_gives_by_segment() -> None:
    contract = "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax"
    assert segments.chosen(wide(fact(9, ONE, tag=contract)))["revenue"] == (contract, "its own name")
    assert segments.chosen(wide(fact(9, ONE, tag=contract), fact(9, ONE)))["revenue"] == (REVENUE, "its own name")
    assert segments.chosen(wide(fact(9, tag=contract), fact(9, (PRODUCT, "inv:ThingMember"), tag=contract))) == {}


# ── several annual reports of one company ──────────────────────────────────────────────────────────────────────────
A, B, C = (SEG, "inv:AMember"), (SEG, "inv:BMember"), (SEG, "inv:CMember")


def year(period: tuple[str, str], *parts: tuple[tuple[str, str], int, int]) -> tuple[str, ...]:
    """One year of a report: each segment with its revenue and its operating income, and the company's totals."""
    rows = [fact(sum(revenue for _, revenue, _ in parts), period=period), fact(sum(income for _, _, income in parts), period=period, tag=INCOME)]
    for member, revenue, income in parts:
        rows += [fact(revenue, member, period=period), fact(income, member, period=period, tag=INCOME)]
    return tuple(rows)


def joined(*reports: tuple[str, ...]) -> segments.Series:
    return segments.series([wide(*report) for report in reports])


def ends(found: segments.Series, line: str = "revenue") -> list[int]:
    return [table.end.year for table in found.years[line]]


NEWEST = (*year(YEAR, (ONE, 60, 6), (TWO, 40, 4)), *year(OLD, (ONE, 50, 5), (TWO, 30, 3)))


def test_an_older_report_adds_its_earlier_years_when_the_year_both_hold_is_the_same() -> None:
    found = joined(NEWEST, (*year(OLD, (ONE, 50, 5), (TWO, 30, 3)), *year(OLDER, (ONE, 45, 4), (TWO, 25, 2))))
    assert ends(found) == ends(found, "operating income") == [2025, 2024, 2023] and found.joined == 2 and not found.left_out and not found.renamed
    assert all(table.verdict == "exact" for tables in found.years.values() for table in tables)


def test_a_renamed_segment_is_known_by_its_amounts_in_the_year_both_hold_and_carries_its_new_name_back() -> None:
    found = joined(NEWEST, (*year(OLD, (A, 50, 5), (TWO, 30, 3)), *year(OLDER, (A, 45, 4), (TWO, 25, 2))))
    assert found.renamed == {"own:AMember": "own:OneMember"} and ends(found) == [2025, 2024, 2023]
    assert found.years["revenue"][2].segments == {"own:OneMember": 45, "own:TwoMember": 25}
    assert found.years["operating income"][2].segments == {"own:OneMember": 4, "own:TwoMember": 2}


def test_segments_cut_anew_leave_the_older_years_out_with_the_reason() -> None:
    found = joined(NEWEST, (*year(OLD, (A, 20, 2), (B, 25, 3), (C, 35, 3)), *year(OLDER, (A, 20, 2), (B, 20, 2), (C, 30, 2))), NEWEST)
    assert ends(found) == [2025, 2024] and found.joined == 1
    assert found.left_out == ["report 2: a year both hold has other segments (cut anew)", "report 3: the report after it was left out"]


def test_a_restated_year_stands_as_the_newer_report_gives_it_and_the_years_before_it_are_left_out() -> None:
    found = joined(NEWEST, (*year(OLD, (ONE, 48, 5), (TWO, 32, 3)), *year(OLDER, (ONE, 45, 4), (TWO, 25, 2))))
    assert ends(found) == [2025, 2024] and found.years["revenue"][1].segments == {"own:OneMember": 50, "own:TwoMember": 30}
    assert found.left_out == ["report 2: a year both hold has other amounts for the same segments (restated)"]


def test_a_year_restated_in_the_profit_line_only_is_seen_too() -> None:
    found = joined(NEWEST, (*year(OLD, (ONE, 50, 4), (TWO, 30, 4)), *year(OLDER, (ONE, 45, 4), (TWO, 25, 2))))
    assert ends(found) == [2025, 2024] and found.left_out == ["report 2: a year both hold has other amounts for the same segments (restated)"]


def test_two_segments_with_one_amount_are_not_told_apart_by_it_so_nothing_is_renamed() -> None:
    newest = (*year(YEAR, (ONE, 60, 6), (TWO, 40, 4)), *year(OLD, (ONE, 30, 5), (TWO, 30, 3)))
    found = joined(newest, (*year(OLD, (A, 30, 5), (B, 30, 3)), *year(OLDER, (A, 45, 4), (B, 25, 2))))
    assert not found.renamed and found.left_out == ["report 2: a year both hold has other segments (cut anew)"]


def test_a_report_without_a_year_in_common_or_without_the_same_lines_is_left_out() -> None:
    assert joined(NEWEST, year(OLDER, (ONE, 45, 4), (TWO, 25, 2))).left_out == ["report 2: it has no year in common with the newer report"]
    only_revenue = (fact(80, period=OLD), fact(50, ONE, period=OLD), fact(30, TWO, period=OLD))
    assert joined(NEWEST, only_revenue).left_out == ["report 2: it does not give the same lines by segment"]
    assert joined((fact(1),)).years == {} and joined().joined == 0
