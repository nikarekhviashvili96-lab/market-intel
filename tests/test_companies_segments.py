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


def test_an_item_given_segment_by_segment_is_added_once() -> None:
    by_segment = (fact(-2, ONE, (ITEM, ELIMINATION)), fact(-1, TWO, (ITEM, ELIMINATION)))
    parts = (fact(97), fact(60, ONE, (ITEM, OPERATING)), fact(40, TWO, (ITEM, OPERATING)), *by_segment)
    assert table(*parts).items == {ELIMINATION: -3} == table(*parts, fact(-3, (ITEM, ELIMINATION))).items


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
