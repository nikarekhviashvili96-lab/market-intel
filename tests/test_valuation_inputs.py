"""PLAN-0018 T2, the first part: the new lines the valuation needs from the stored figures (SPEC-0027 §4h, §4f step 7, §4b).

- basic and diluted weighted shares as two lines, long-term investments, pension and retirement deficits: read by the mapping from the
  SEC's collected figures. `tests/fixtures/companies_valuation_inputs.json` holds the rows of the newest annual report of each of the ten
  named companies under the names of these lines (public data of the SEC, read 2026-12-30, no row changed);
- preferred shares and a gain on disposals inside operating income: read from an annual report's own data file by
  ingest/companies/own_file.py. The files here are MADE UP in the shape of the real ones and carry the real amounts of Boeing and of
  Procter & Gamble; what the real files give is written down in docs/domain/companies-valuation-inputs.md.

PRINTED holds what the printed reports say (docs/domain/companies-control-numbers.md for Microsoft, Walmart and Boeing; the comparison of
2026-12-30 for Apple and Procter & Gamble), in millions."""

from __future__ import annotations

import datetime as dt
import json
import socket
from decimal import Decimal
from functools import cache
from pathlib import Path
from typing import Any

import pytest

from ingest.companies import own_file, registry, sec, segments
from ingest.companies.figures import Figures, _Reading, _Taken, from_sec
from tests.companies_made_up import MILLION, REGISTRY, document
from tests.test_companies_job import World
from tests.test_companies_job_segments import BEFORE, EARLIER, LAST, NEWEST, OLDEST, Y2025, address, with_files
from tests.test_companies_segments import CIK, fact, file

NAMES = registry.mapping(REGISTRY.lines)
FIXTURE = Path(__file__).parent / "fixtures" / "companies_valuation_inputs.json"
TEN = ("MSFT", "WMT", "BA", "AAPL", "GOOGL", "AMZN", "META", "NVDA", "TSLA", "PG")
BASIC, DILUTED, INVESTMENTS, PENSION, PREFERRED, INSIDE = (
    "weighted_shares_basic", "weighted_shares_diluted", "long_term_investments", "pension_deficit", "preferred_shares", "disposal_gains_inside")
CLASS = "us-gaap:StatementClassOfStockAxis"
A, B = (CLASS, "us-gaap:SeriesAPreferredStockMember"), (CLASS, "us-gaap:SeriesBPreferredStockMember")
LIQUIDATION, CARRYING = "us-gaap:PreferredStockLiquidationPreferenceValue", "us-gaap:PreferredStockValue"
END = dt.date(2025, 12, 31)
RULE = NAMES.operating_sum


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(*_: object, **__: object) -> None:
        raise AssertionError("a test tried to reach the network")

    monkeypatch.setattr(socket, "getaddrinfo", refuse)
    monkeypatch.setattr(socket.socket, "connect", refuse)


@cache
def real(ticker: str) -> Figures:
    answer = json.loads(FIXTURE.read_text(encoding="utf-8"))[ticker]
    return from_sec(answer, answer["cik"], REGISTRY.lines, NAMES)


def newest(ticker: str, line: str, back: int = 0) -> tuple[str, str] | None:
    """(the amount in millions, the SEC's names it was read from) at the newest year's end of the fixture, or `back` years before it."""
    flow = REGISTRY.lines[line].period == "flow"
    ends = sorted({figure.end for figure in real(ticker).all if figure.line == DILUTED and (figure.end - figure.start).days > 300})  # type: ignore[operator]
    end = ends[-1 - back]
    start = next(figure.start for figure in real(ticker).all if figure.line == DILUTED and figure.end == end and (figure.end - figure.start).days > 300)  # type: ignore[operator]
    got = real(ticker).get(line, start if flow else None, end)
    return None if got is None else (f"{got.last.value / MILLION:f}", got.last.place)


# ── the lines and their versions ───────────────────────────────────────────────────────────────────────────────────
def test_the_new_lines_stand_in_the_registry_with_a_new_version_of_the_lines_and_of_the_mapping() -> None:
    lines = REGISTRY.lines
    assert REGISTRY.version[0] == 6 and NAMES.version == 12
    assert [(lines[name].unit, lines[name].period, lines[name].statement) for name in (BASIC, DILUTED, INVESTMENTS, PENSION, INSIDE)] == [
        ("shares", "flow", "income"), ("shares", "flow", "income"), ("money", "date", "balance sheet"), ("money", "date", "balance sheet"), ("money", "flow", "income")]
    assert not any(lines[name].one_off for name in (BASIC, DILUTED, INVESTMENTS, PENSION, INSIDE))  # none is weighed by the tax rule


def test_stage_ones_line_for_the_weighted_shares_is_what_it_was_and_no_measure_names_a_new_line() -> None:
    """The cover's count is still held against the same three names in the same order; stage 1's results do not move."""
    assert NAMES.ways["weighted_shares"] == (((1, "WeightedAverageNumberOfSharesOutstandingBasic"),), ((1, "WeightedAverageNumberOfShareOutstandingBasicAndDiluted"),),
                                             ((1, "WeightedAverageNumberOfDilutedSharesOutstanding"),))
    used = {name for measure in REGISTRY.measures.values() for name in registry.names_in(measure.tree)}
    assert not used & {BASIC, DILUTED, INVESTMENTS, PENSION, INSIDE}
    assert REGISTRY.version[1] == 8  # no measure changed, so the measures keep their version


def test_the_basic_line_never_takes_the_diluted_count_and_the_diluted_line_never_the_basic_one() -> None:
    def tags(line: str) -> list[str]:
        return [way[0][1] for way in NAMES.ways[line]]

    assert tags(BASIC) == ["WeightedAverageNumberOfSharesOutstandingBasic", "WeightedAverageNumberOfShareOutstandingBasicAndDiluted"]
    assert tags(DILUTED) == ["WeightedAverageNumberOfDilutedSharesOutstanding", "WeightedAverageNumberOfShareOutstandingBasicAndDiluted"]


# ── the ten, from the SEC's collected figures ──────────────────────────────────────────────────────────────────────
# The newest fiscal year of each company; None: the report names no such line, and the cell is empty, never nothing.
OURS: dict[str, dict[str, tuple[str, str] | None]] = {
    "MSFT": {BASIC: ("7429", "WeightedAverageNumberOfSharesOutstandingBasic"), DILUTED: ("7453", "WeightedAverageNumberOfDilutedSharesOutstanding"),
             INVESTMENTS: ("36348", "LongTermInvestments"), PENSION: None},
    "WMT": {BASIC: ("7983", "WeightedAverageNumberOfSharesOutstandingBasic"), DILUTED: ("8022", "WeightedAverageNumberOfDilutedSharesOutstanding"),
            INVESTMENTS: None, PENSION: None},
    "BA": {BASIC: ("759.8", "WeightedAverageNumberOfSharesOutstandingBasic"), DILUTED: ("762.3", "WeightedAverageNumberOfDilutedSharesOutstanding"),
           INVESTMENTS: ("1048", "LongTermInvestments"),
           PENSION: ("6378", "DefinedBenefitPensionPlanLiabilitiesNoncurrent + OtherPostretirementDefinedBenefitPlanLiabilitiesNoncurrent")},
    "AAPL": {BASIC: ("14661.935", "WeightedAverageNumberOfSharesOutstandingBasic"), DILUTED: ("14720.306", "WeightedAverageNumberOfDilutedSharesOutstanding"),
             INVESTMENTS: ("80213", "MarketableSecuritiesNoncurrent"), PENSION: None},
    "GOOGL": {BASIC: ("12116", "WeightedAverageNumberOfSharesOutstandingBasic"), DILUTED: ("12230", "WeightedAverageNumberOfDilutedSharesOutstanding"),
              INVESTMENTS: ("68687", "OtherLongTermInvestments"), PENSION: None},
    "AMZN": {BASIC: ("10656", "WeightedAverageNumberOfSharesOutstandingBasic"), DILUTED: ("10827", "WeightedAverageNumberOfDilutedSharesOutstanding"),
             INVESTMENTS: None, PENSION: None},
    "META": {BASIC: ("2521", "WeightedAverageNumberOfSharesOutstandingBasic"), DILUTED: ("2574", "WeightedAverageNumberOfDilutedSharesOutstanding"),
             INVESTMENTS: None, PENSION: None},
    "NVDA": {BASIC: ("24359", "WeightedAverageNumberOfSharesOutstandingBasic"), DILUTED: ("24514", "WeightedAverageNumberOfDilutedSharesOutstanding"),
             INVESTMENTS: ("22251", "EquitySecuritiesFVNINoncurrent"), PENSION: None},
    "TSLA": {BASIC: ("3225", "WeightedAverageNumberOfSharesOutstandingBasic"), DILUTED: ("3528", "WeightedAverageNumberOfDilutedSharesOutstanding"),
             INVESTMENTS: None, PENSION: None},
    "PG": {BASIC: ("2333.7", "WeightedAverageNumberOfSharesOutstandingBasic"), DILUTED: ("2422.5", "WeightedAverageNumberOfDilutedSharesOutstanding"),
           INVESTMENTS: None,
           PENSION: ("2940", "DefinedBenefitPensionPlanLiabilitiesNoncurrent + OtherPostretirementDefinedBenefitPlanLiabilitiesNoncurrent")},
}
# (company, line, years back) → the printed amount in millions, and where it is printed
PRINTED = {
    ("MSFT", DILUTED, 0): ("7453", "Income Statements: Weighted average shares outstanding, Diluted"), ("MSFT", DILUTED, 1): ("7465", "the same line, the year before"),
    ("WMT", DILUTED, 0): ("8022", "annual report p. 54: Weighted-average common shares outstanding, Diluted"), ("WMT", DILUTED, 1): ("8081", "p. 52 of the report before"),
    ("BA", DILUTED, 0): ("762.3", "release p. 13: Diluted weighted average common shares outstanding"), ("BA", DILUTED, 1): ("646.9", "annual report p. 77"),
    ("BA", PENSION, 0): ("6378", "release p. 8: Accrued pension plan liability, net 4,287 + Accrued retiree health care 2,091"),
    ("BA", PENSION, 1): ("8173", "annual report p. 58: 5,997 + 2,176"),
    ("AAPL", INVESTMENTS, 0): ("80213", "annual report p. 37: Marketable securities, non-current"), ("AAPL", INVESTMENTS, 1): ("77723", "the same line, the year before"),
}


@pytest.mark.parametrize("ticker", TEN)
def test_the_new_lines_of_the_ten_as_the_secs_figures_give_them(ticker: str) -> None:
    assert {line: newest(ticker, line) for line in OURS[ticker]} == OURS[ticker]


@pytest.mark.parametrize(("ticker", "line", "back"), list(PRINTED))
def test_a_new_line_equals_the_printed_report_where_a_printed_figure_is_at_hand(ticker: str, line: str, back: int) -> None:
    got = newest(ticker, line, back)
    assert got is not None and got[0] == PRINTED[ticker, line, back][0]


def test_a_company_that_names_no_such_line_gets_no_figure_and_never_a_nought() -> None:
    empty = {(ticker, line) for ticker in TEN for line in (INVESTMENTS, PENSION) if not any(figure.line == line for figure in real(ticker).all)}
    assert empty == {(ticker, line) for ticker in TEN for line in (INVESTMENTS, PENSION) if OURS[ticker][line] is None}
    assert not [figure for ticker in TEN for figure in real(ticker).all if figure.line in (INVESTMENTS, PENSION) and "counted as none" in figure.note]
    assert len(empty) == 13


def test_dilution_is_never_below_nothing_at_the_ten() -> None:
    for ticker in TEN:
        basic, diluted = newest(ticker, BASIC), newest(ticker, DILUTED)
        assert basic and diluted and Decimal(diluted[0]) >= Decimal(basic[0]), ticker


# ── the rules of the mapping, on invented filings ──────────────────────────────────────────────────────────────────
def read(line: str, **stand: int) -> tuple[Decimal, str] | None:
    got = _Reading({tag: Decimal(value) for tag, value in stand.items()}, NAMES).line(line)
    return (got.value, " + ".join(tag for _, tag in got.tags)) if isinstance(got, _Taken) else None


def test_a_report_of_a_loss_gives_one_count_for_both_lines() -> None:
    """In a year of loss a company counts no dilution and may file one name for both (Boeing did until 2021)."""
    one = {"WeightedAverageNumberOfShareOutstandingBasicAndDiluted": 588}
    assert read(BASIC, **one) == read(DILUTED, **one) == (588, "WeightedAverageNumberOfShareOutstandingBasicAndDiluted")
    assert read(DILUTED, WeightedAverageNumberOfSharesOutstandingBasic=588) is None  # the basic count alone is no diluted count
    assert read(BASIC, WeightedAverageNumberOfDilutedSharesOutstanding=600) is None


def test_the_pension_deficit_is_the_pension_line_and_the_retirees_line_together() -> None:
    pension, health = "DefinedBenefitPensionPlanLiabilitiesNoncurrent", "OtherPostretirementDefinedBenefitPlanLiabilitiesNoncurrent"
    together = "PensionAndOtherPostretirementDefinedBenefitPlansLiabilitiesNoncurrent"
    assert read(PENSION, **{pension: 4287, health: 2091}) == (6378, f"{pension} + {health}")
    assert read(PENSION, **{pension: 4287}) == (4287, pension) and read(PENSION, **{health: 2091}) == (2091, health)
    assert read(PENSION, **{together: 7000, pension: 4287, health: 2091}) == (7000, together)  # one line for both is never added to its parts
    assert read(PENSION, LiabilitiesNoncurrent=9000) is None


def test_long_term_investments_are_one_line_named_as_held_for_longer_than_a_year() -> None:
    assert read(INVESTMENTS, LongTermInvestments=36348, MarketableSecuritiesNoncurrent=5) == (36348, "LongTermInvestments")
    assert read(INVESTMENTS, OtherLongTermInvestments=68687) == (68687, "OtherLongTermInvestments")
    # Alphabet at the end of 2024: its line of the balance sheet, 37,982, and not the 266 of marketable securities a note names beside it
    assert read(INVESTMENTS, MarketableSecuritiesNoncurrent=266, OtherLongTermInvestments=37982) == (37982, "OtherLongTermInvestments")
    assert newest("GOOGL", INVESTMENTS, back=1) == ("37982", "OtherLongTermInvestments")
    # a name that does not say "held for longer than a year" is never read: short-term investments, or an amount of a note
    assert read(INVESTMENTS, ShortTermInvestments=9, MarketableSecuritiesCurrent=9, EquitySecuritiesWithoutReadilyDeterminableFairValueAmount=9, OtherAssetsNoncurrent=9) is None


# ── what the file of the mapping must say ──────────────────────────────────────────────────────────────────────────
def changed(tmp_path: Path, change: Any) -> registry.Mapping:
    found = json.loads((registry.FOLDER / "us_gaap.json").read_text(encoding="utf-8"))
    change(found)
    (tmp_path / "us_gaap.json").write_text(json.dumps(found), encoding="utf-8")
    return registry.mapping(REGISTRY.lines, tmp_path / "us_gaap.json")


@pytest.mark.parametrize(("change", "says"), [
    (lambda found: found["from_file"]["operating_sum"].pop("outside"), "the sum of operating income is not whole"),
    (lambda found: found["from_file"]["operating_sum"].update(more=1), "the sum of operating income is not whole"),
    (lambda found: found["from_file"]["operating_sum"]["costs"].append("CostOfRevenue + CostOfRevenue"), "a cost twice"),
    (lambda found: found["from_file"]["operating_sum"].update(gains=["restructuring"]), "gains that are lines of ours"),
    (lambda found: found["from_file"]["operating_sum"].update(line="revenue"), "one too many"),
    (lambda found: found["from_file"].update(at_a_day=["revenue"]), "no amount of money at a day"),
    (lambda found: found["from_file"].update(at_a_day=[INSIDE]), "no amount of money at a day"),
    (lambda found: found["from_file"]["operating_sum"]["costs"].append("CostOfRevenue + OperatingExpenses"), "neither proven nor unproven"),
    (lambda found: found.pop("from_file"), "the lines differ"),
])
def test_a_mapping_whose_part_for_the_reports_own_file_is_not_whole_does_not_load(tmp_path: Path, change: Any, says: str) -> None:
    with pytest.raises(registry.RegistryError, match=says):
        changed(tmp_path, change)


def test_no_way_to_the_operating_sum_adds_a_total_of_costs() -> None:
    """A total of costs or of operating expenses could hold the gain unseen, so a sum made with one proves nothing either way."""
    assert RULE is not None and not {"CostsAndExpenses", "OperatingExpenses", "OperatingCostsAndExpenses"} & RULE.tags


# ── the reader: amounts at a day ───────────────────────────────────────────────────────────────────────────────────
def day_fact(value: object, *members: tuple[str, str], tag: str = LIQUIDATION, at: str = "2025-12-31", **more: Any) -> str:
    return fact(value, *members, tag=tag, period=(at,), **more)


def test_the_reader_keeps_amounts_at_a_day_apart_from_the_amounts_over_a_period() -> None:
    report = segments.read(file(fact(1000), day_fact(5750, A)), CIK, None)
    assert {(place.tag, place.start, place.end, value) for place, value in report.at_a_day.items()} == {(LIQUIDATION, END, END, 5750)}
    assert [place.tag for place in report.figures] == ["us-gaap:Revenues"] and not report.unsure


def test_an_amount_at_a_day_that_is_no_number_or_told_twice_with_two_values_is_left_out_and_costs_the_segments_nothing() -> None:
    report = segments.read(file(fact(1000), day_fact("many", A), day_fact(5750, B), day_fact(5751, B), day_fact(7, tag=CARRYING, unit="each")), CIK, None)
    assert not report.at_a_day and len(report.figures) == 1
    assert not segments.read(file(fact(1000), day_fact(5750, A, cik=999)), CIK, None).at_a_day  # another company's


# ── preferred shares from the report's own file ────────────────────────────────────────────────────────────────────
def from_file(*facts: str, days: tuple[dt.date, ...] = (END,)) -> list[tuple[str, dt.date, Decimal, str, str, bool]]:
    report = segments.read(file(fact(1000), *facts), CIK, None)
    return [(figure.line, figure.end, figure.value / MILLION, figure.place, figure.note, figure.stand_in)
            for figure in own_file.at_a_day(report, document("annual", "2026-02-01"), NAMES, days)]


def test_boeings_preferred_shares_are_what_their_holders_are_owed_first_as_printed() -> None:
    """Boeing's balance sheet of 2025 prints "aggregate liquidation preference $5,750" beside a carrying amount of 6 (the par value); its
    data file gives both by class of share, and the SEC's collected figures give neither."""
    assert from_file(day_fact(5_750_000_000, A), day_fact(6_000_000, A, tag=CARRYING)) == [
        (PREFERRED, END, 5750, "PreferredStockLiquidationPreferenceValue", f"{own_file.BY_CLASS}; {own_file.FROM_FILE}", False)]


def test_procter_and_gambles_preferred_shares_inside_equity_are_added_over_their_two_classes_as_printed() -> None:
    """756 at 30 June 2026 (Class A 756, Class B none); the file gives no liquidation preference, and the figure says so."""
    [(line, _, value, place, note, stand_in)] = from_file(day_fact(756_000_000, A, tag=CARRYING), day_fact(0, B, tag=CARRYING))
    assert (line, value, place, stand_in) == (PREFERRED, 756, "PreferredStockValue", True)
    assert note == f"{NAMES.notes['PreferredStockValue']}; {own_file.BY_CLASS}; {own_file.FROM_FILE}"


def test_the_amount_of_the_whole_company_is_taken_before_any_sum_over_classes() -> None:
    assert from_file(day_fact(900, A), day_fact(100, B), day_fact(1000))[0][2:5] == (Decimal(1000) / MILLION, "PreferredStockLiquidationPreferenceValue", own_file.FROM_FILE)


def test_an_amount_cut_in_any_other_way_proves_nothing_of_the_whole_company() -> None:
    other = ("us-gaap:StatementEquityComponentsAxis", "us-gaap:PreferredStockMember")
    assert from_file(day_fact(5750, A, other)) == []  # by two axes at once
    assert from_file(day_fact(5750, A), day_fact(10, other)) == []  # by two different axes: which is the whole cannot be told
    assert from_file(day_fact(5750, A, at="2025-06-30")) == []  # at a day that is no balance-sheet day of this report
    assert from_file(fact(5750, A, tag=LIQUIDATION)) == []  # over a period: no amount at a day


def test_only_the_lines_the_mapping_names_are_read_at_a_day_and_only_by_their_plain_names() -> None:
    assert NAMES.at_a_day == (PREFERRED,)
    assert from_file(day_fact(80_213_000_000, tag="us-gaap:MarketableSecuritiesNoncurrent"), day_fact(5, tag="inv:PreferredStockLiquidationPreferenceValue")) == []


# ── a gain on disposals inside operating income ────────────────────────────────────────────────────────────────────
def told(**stand: int) -> tuple[Decimal, str, str] | None:
    assert RULE is not None
    return own_file.inside({("own:" + tag[4:] if tag.startswith("own_") else "us-gaap:" + tag): Decimal(value) for tag, value in stand.items()}, RULE, NAMES)


BOEING_2025 = {"Revenues": 89463, "CostOfRevenue": 85174, "GeneralAndAdministrativeExpense": 6090, "ResearchAndDevelopmentExpense": 3615,
               "GainLossOnDispositionOfAssets": 9672, "OperatingIncomeLoss": 4281, "own_IncomeLossfromInvestments": 25, "own_Other": 1602,
               "IncomeLossFromEquityMethodInvestments": 33}
PG_2026 = {"Revenues": 87032, "CostOfGoodsAndServicesSold": 43362, "SellingGeneralAndAdministrativeExpense": 23922, "ResearchAndDevelopmentExpense": 2100,
           "GainLossOnDispositionOfAssets1": 351, "OperatingIncomeLoss": 19748, "own_Other": 534}


def test_boeings_gain_of_2025_stands_inside_its_operating_income() -> None:
    """89,463 - 85,174 - 6,090 - 3,615 + 9,672 + 25 (income from operating investments, under Boeing's own name) = 4,281, as printed."""
    assert told(**BOEING_2025) == (9672, "GainLossOnDispositionOfAssets", RULE.with_own_line)  # type: ignore[union-attr]


def test_procter_and_gambles_gain_of_2026_does_not() -> None:
    """87,032 - 43,362 - 23,922 = 19,748: the printed operating income adds up without the gain of 351. Research and development (2,100)
    is a part of the selling and general costs there, so the way that takes it off as well does not fit, and says nothing."""
    assert told(**PG_2026) == (0, "OperatingIncomeLoss - Revenues + CostOfGoodsAndServicesSold + SellingGeneralAndAdministrativeExpense", RULE.outside)  # type: ignore[union-attr]


def test_example_f_of_the_specification_the_gain_alone_closes_the_sum() -> None:
    """SPEC-0027 §4m (f): operating income of 200 on revenue of 1,000, of which 50 is a gain on a disposal."""
    assert told(Revenues=1000, CostOfRevenue=700, SellingGeneralAndAdministrativeExpense=150, GainLossOnDispositionOfAssets=50, OperatingIncomeLoss=200) == (
        50, "GainLossOnDispositionOfAssets", "")


def test_a_loss_on_a_disposal_inside_operating_income_is_told_with_its_minus() -> None:
    assert told(Revenues=1000, CostOfRevenue=700, GeneralAndAdministrativeExpense=150, GainLossOnSaleOfBusiness=-30, OperatingIncomeLoss=120) == (
        -30, "GainLossOnSaleOfBusiness", "")


def test_two_gains_are_told_each_alone_or_both_together() -> None:
    both = {"Revenues": 1000, "CostOfRevenue": 700, "SellingGeneralAndAdministrativeExpense": 150, "GainLossOnDispositionOfAssets": 50, "GainLossOnSaleOfBusiness": 20}
    assert told(**both, OperatingIncomeLoss=220) == (70, "GainLossOnDispositionOfAssets + GainLossOnSaleOfBusiness", "")
    assert told(**both, OperatingIncomeLoss=170) == (20, "GainLossOnSaleOfBusiness", "")
    assert told(**both, OperatingIncomeLoss=150)[0] == 0  # type: ignore[index]


@pytest.mark.parametrize("change", [
    {"OperatingIncomeLoss": 4280},  # the sum does not close: an impairment, or a line we do not know, stands in it
    {"own_Second": 25},  # two lines of its own would close it: which one cannot be told
    {"own_Second": -25},
    {"own_Whole": 9697},  # one line of its own closes it without any gain
    {"GainLossOnDispositionOfAssets": 0},  # no gain is named
    {"Revenues": None},
    {"OperatingIncomeLoss": None},
    {"GeneralAndAdministrativeExpense": None},  # no way of single costs stands whole
])
def test_where_the_reports_own_sum_does_not_tell_no_figure_is_made(change: dict[str, int | None]) -> None:
    stand = {tag: value for tag, value in (BOEING_2025 | change).items() if value is not None}
    assert told(**stand) is None  # type: ignore[arg-type]


def test_a_sum_that_closes_without_the_gain_and_also_with_it_through_a_line_of_its_own_proves_nothing() -> None:
    assert told(**PG_2026 | {"own_Offset": 351}) is None


def test_the_gain_of_each_year_of_a_file_is_told_from_the_whole_companys_amounts_of_that_year_only() -> None:
    def year(period: tuple[str, str], income: int, gain: int, *members: tuple[str, str]) -> list[str]:
        amounts = {"Revenues": 1000, "CostOfRevenue": 700, "SellingGeneralAndAdministrativeExpense": 150, "GainLossOnDispositionOfAssets": gain, "OperatingIncomeLoss": income}
        return [fact(value * 10**6, *members, tag=f"us-gaap:{tag}", period=period) for tag, value in amounts.items()]

    quarter, segment = ("2025-10-01", "2025-12-31"), ("us-gaap:StatementBusinessSegmentsAxis", "inv:OneMember")
    report = segments.read(file(*year(Y2025, 200, 50), *year(("2024-01-01", "2024-12-31"), 150, 40), *year(quarter, 200, 50), *year(("2023-01-01", "2023-12-31"), 200, 50, segment)), CIK, None)
    found = own_file.gains_inside(report, document("annual", "2026-02-01"), NAMES)
    assert [(figure.line, f"{figure.start}", f"{figure.end}", figure.value / MILLION, figure.place, figure.note, figure.stand_in) for figure in found] == [
        (INSIDE, "2024-01-01", "2024-12-31", 0, "OperatingIncomeLoss - Revenues + CostOfRevenue + SellingGeneralAndAdministrativeExpense", f"{RULE.outside}; {own_file.FROM_FILE}", False),  # type: ignore[union-attr]
        (INSIDE, "2025-01-01", "2025-12-31", 50, "GainLossOnDispositionOfAssets", own_file.FROM_FILE, False)]


# ── the job stores them under the report they were read from ───────────────────────────────────────────────────────
COSTS = [fact(value * 10**6, tag=f"us-gaap:{tag}", period=Y2025) for tag, value in
         {"CostOfRevenue": 700, "SellingGeneralAndAdministrativeExpense": 150, "GainLossOnDispositionOfAssets": 50}.items()]
OWED = day_fact(5_750_000_000, A, cik=11)


@pytest.fixture()
def world() -> World:
    found = World()
    found.sec.company(11)
    found.db.ask("INV")
    return found


def stored(world: World, *lines: str) -> list[tuple[Any, ...]]:
    documents = {row["id"]: row["source_id"] for row in world.db.tables["documents"]}
    return sorted((row["line_id"], documents[row["document_id"]], f"{row['period_end']}", row["value"] / MILLION, row["place"], row["mapping_version"])
                  for row in world.db.tables["figures"] if row["line_id"] in lines and row["segment"] is None and own_file.FROM_FILE in (row["note"] or ""))


def files(world: World, collected: bool = False) -> World:
    """The invented company with its two files; the newest holds the costs, a gain and what the preferred shares are owed. `collected`:
    the SEC's collected figures give an amount of the preferred shares too (20, as tests/companies_made_up.py has it)."""
    with_files(world, file(*LAST, *EARLIER, *COSTS, OWED), file(*EARLIER, *OLDEST))
    if not collected:
        del world.sec.answers[sec.company_facts(11)]["facts"]["us-gaap"]["PreferredStockLiquidationPreferenceValue"]
    return world


def test_the_job_stores_what_the_newest_reports_own_file_gives_beside_the_segments(world: World) -> None:
    assert files(world).run() == 0 and world.db.ends() == [("stored", None)]  # and no word of "other figures for reports already stored"
    assert stored(world, PREFERRED, INSIDE) == [
        (INSIDE, NEWEST, "2025-12-31", 50, "GainLossOnDispositionOfAssets", NAMES.version),
        (PREFERRED, NEWEST, "2025-12-31", 5750, "PreferredStockLiquidationPreferenceValue", NAMES.version)]
    rows = [row for row in world.db.tables["figures"] if own_file.FROM_FILE in (row["note"] or "")]
    assert {(row["way"], row["kind"], row["unit"], row["currency"], row["line_version"]) for row in rows} == {("sec", "structured", "money", "USD", REGISTRY.version[0])}
    assert len([row for row in world.db.tables["figures"] if row["segment"] is not None]) == 10  # the segments are stored as they were


def test_a_second_reading_stores_nothing_again_and_reports_no_changed_figure(world: World) -> None:
    assert files(world).run() == 0
    before = len(world.db.tables["figures"])
    assert world.run(refresh=True) == 0 and len(world.db.tables["figures"]) == before
    assert world.db.ends()[-1] == ("stored", None) and not [asked for asked in world.sec.asked if asked.endswith(".xml")]


def test_an_amount_the_collected_figures_of_the_report_already_give_is_not_stored_from_its_file(world: World) -> None:
    assert files(world, collected=True).run() == 0 and world.db.ends() == [("stored", None)]
    assert stored(world, PREFERRED) == [] and [line for line, *_ in stored(world, INSIDE)] == [INSIDE]
    assert {row["value"] / MILLION for row in world.db.tables["figures"] if row["line_id"] == PREFERRED and f"{row['period_end']}" == "2025-12-31"} == {20}


def test_a_report_stored_under_an_older_mapping_is_read_anew_from_its_file(world: World) -> None:
    """After a new version of the mapping the same run reads the files again: the newer mapping may read more from them."""
    older = registry.Mapping(NAMES.version - 1, NAMES.proof, NAMES.ways, NAMES.parts, NAMES.notes, NAMES.sums, NAMES.shown_by)  # as before this part
    world.names = older
    assert files(world).run() == 0 and stored(world, PREFERRED, INSIDE) == []
    world.names = NAMES
    assert world.run(refresh=True) == 0 and world.db.ends()[-1] == ("stored", None)
    assert [asked for asked in world.sec.asked if asked.endswith(".xml")] == [address(NEWEST, "inv-2025_htm.xml"), address(BEFORE, "inv-2024_htm.xml")]
    assert [(line, value, version) for line, _, _, value, _, version in stored(world, PREFERRED, INSIDE)] == [(INSIDE, 50, NAMES.version), (PREFERRED, 5750, NAMES.version)]


def test_a_file_that_cannot_be_read_costs_the_company_nothing_else(world: World) -> None:
    with_files(world, b"<no-xbrl/>")
    assert world.run() == 0 and world.db.ends() == [("stored", None)] and stored(world, PREFERRED, INSIDE) == []
