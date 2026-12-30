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

from ingest.companies import job, own_file, registry, sec, segments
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
RULE, EQUITY = NAMES.operating_sums
PLANS, RETIREES = ("us-gaap:RetirementPlanTypeAxis", "us-gaap:PensionPlansDefinedBenefitMember"), ("us-gaap:RetirementPlanTypeAxis", "us-gaap:OtherPostretirementBenefitPlansDefinedBenefitMember")
SURPLUS, CURRENT_PART = "us-gaap:DefinedBenefitPlanAssetsForPlanBenefitsNoncurrent", "us-gaap:PensionAndOtherPostretirementDefinedBenefitPlansCurrentLiabilities"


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
    assert REGISTRY.version[0] == 7 and NAMES.version == 14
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


# ── the review of 2026-12-30: one asset in one place ───────────────────────────────────────────────────────────────
EQUITY_METHOD, UNLISTED, EQUITY_INCOME = "equity_method_investments", "unlisted_equity_investments", "equity_method_income"
# (company, line) → the newest year end and the one before, in millions; a pair that is not here must be empty
BESIDE = {
    ("MSFT", EQUITY_METHOD): ("12000", "6000"), ("BA", EQUITY_METHOD): ("997", "948"), ("AMZN", EQUITY_METHOD): ("659", "1200"), ("META", EQUITY_METHOD): ("7448", "52"),
    ("MSFT", UNLISTED): ("12400", "2900"), ("GOOGL", UNLISTED): ("64094", "35218"), ("AMZN", UNLISTED): ("16200", "989"), ("META", UNLISTED): ("20076", "6018"),
    ("NVDA", UNLISTED): ("22251", "3387"), ("BA", EQUITY_INCOME): ("33", "104"), ("AMZN", EQUITY_INCOME): ("-554", "-101"),
}


def test_equity_method_investments_their_income_and_unlisted_shares_of_the_ten_as_printed() -> None:
    """Printed: Boeing 997 / 948 (note 13) and 33 / 104 (p. 125); Microsoft 12.0 and 6.0 billion; Meta 7,448 / 52; Amazon 659 million and
    1.2 billion, (554) / (101), 16.2 billion and 989 million."""
    found = {(ticker, line): tuple(got[0] for got in (newest(ticker, line), newest(ticker, line, 1)) if got) for ticker in TEN for line in (EQUITY_METHOD, UNLISTED, EQUITY_INCOME)}
    assert {pair: amounts for pair, amounts in found.items() if amounts} == BESIDE


def test_metas_line_of_the_balance_sheet_is_its_unlisted_shares_and_its_equity_method_investments_together() -> None:
    """Meta prints "Non-marketable equity investments" 27,524 and 6,070 under a name of its own; no standard name gives the line, and the
    two parts of it do: 20,076 + 7,448 and 6,018 + 52. The line of long-term investments stays empty, and nothing is added up for it."""
    for back, printed in ((0, 27524), (1, 6070)):
        assert sum(Decimal(newest("META", line, back)[0]) for line in (UNLISTED, EQUITY_METHOD)) == printed  # type: ignore[index]
    assert newest("META", INVESTMENTS) is None


def test_a_line_taken_from_one_name_alone_says_what_it_may_leave_out() -> None:
    notes = {(ticker, line): {figure.note for figure in real(ticker).all if figure.line == line} for ticker in TEN for line in (INVESTMENTS, PENSION)}
    one_kind = {NAMES.parts["investments_of_one_kind"].note}
    assert notes["AAPL", INVESTMENTS] == notes["GOOGL", INVESTMENTS] == notes["NVDA", INVESTMENTS] == one_kind and "are not in it" in next(iter(one_kind))
    assert notes["MSFT", INVESTMENTS] == notes["BA", INVESTMENTS] == notes["BA", PENSION] == notes["PG", PENSION] == {""}  # the whole line: nothing to say
    alone = _Reading({"DefinedBenefitPensionPlanLiabilitiesNoncurrent": Decimal(4287)}, NAMES).line(PENSION)
    assert isinstance(alone, _Taken) and [tag for _, tag in alone.tags] == ["DefinedBenefitPensionPlanLiabilitiesNoncurrent"]
    assert "retirees' health care" in NAMES.parts["pension_line_alone"].note and "a pension deficit" in NAMES.parts["retirees_line_alone"].note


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
    (lambda found: found["from_file"]["operating_sum"]["lines"].update({INSIDE: ["shares_outstanding"]}), "lines over a period"),
    (lambda found: found["from_file"]["operating_sum"]["lines"].update(cash=["disposal_gain"]), "lines over a period"),
    (lambda found: found["from_file"]["operating_sum"]["lines"].update(revenue=["disposal_gain"]), "one too many"),
    (lambda found: found["from_file"]["operating_sum"].update(lines={}), "the sum of operating income is not whole"),
    (lambda found: found["from_file"]["operating_sum"]["perhaps"].append("CostOfRevenue"), "a cost twice"),
    (lambda found: found["from_file"]["at_a_day"].update(revenue={"axis": "StatementClassOfStockAxis"}), "no amount of money at a day"),
    (lambda found: found["from_file"]["at_a_day"].update({INSIDE: {"axis": "StatementClassOfStockAxis"}}), "no amount of money at a day"),
    (lambda found: found["from_file"]["at_a_day"][PREFERRED].pop("axis"), "read at a day from the report's own file is not whole"),
    (lambda found: found["from_file"]["at_a_day"][PREFERRED].update(axis="SomeOtherAxis"), "neither proven nor unproven"),
    (lambda found: found["from_file"]["operating_sum"]["costs"].append("CostOfRevenue + OperatingExpenses"), "neither proven nor unproven"),
    (lambda found: found.pop("from_file"), "the lines differ"),
])
def test_a_mapping_whose_part_for_the_reports_own_file_is_not_whole_does_not_load(tmp_path: Path, change: Any, says: str) -> None:
    with pytest.raises(registry.RegistryError, match=says):
        changed(tmp_path, change)


def test_no_way_to_the_operating_sum_adds_a_total_of_costs() -> None:
    """A total of costs or of operating expenses could hold the gain unseen, so a sum made with one proves nothing either way."""
    assert not {"CostsAndExpenses", "OperatingExpenses", "OperatingCostsAndExpenses"} & RULE.tags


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
        (PREFERRED, END, 5750, "PreferredStockLiquidationPreferenceValue", f"{own_file.BY_MEMBER}; {own_file.FROM_FILE}", False)]


def test_procter_and_gambles_preferred_shares_inside_equity_are_added_over_their_two_classes_as_printed() -> None:
    """756 at 30 June 2026 (Class A 756, Class B none); the file gives no liquidation preference, and the figure says so."""
    [(line, _, value, place, note, stand_in)] = from_file(day_fact(756_000_000, A, tag=CARRYING), day_fact(0, B, tag=CARRYING))
    assert (line, value, place, stand_in) == (PREFERRED, 756, "PreferredStockValue", True)
    assert note == f"{NAMES.notes['PreferredStockValue']}; {own_file.BY_MEMBER}; {own_file.FROM_FILE}"


def test_the_amount_of_the_whole_company_is_taken_before_any_sum_over_classes() -> None:
    assert from_file(day_fact(900, A), day_fact(100, B), day_fact(1000))[0][2:5] == (Decimal(1000) / MILLION, "PreferredStockLiquidationPreferenceValue", own_file.FROM_FILE)


def test_an_amount_cut_in_any_other_way_proves_nothing_of_the_whole_company() -> None:
    other = ("us-gaap:StatementEquityComponentsAxis", "us-gaap:PreferredStockMember")
    assert from_file(day_fact(5750, A, other)) == []  # by two axes at once
    assert from_file(day_fact(5750, A), day_fact(10, other)) == []  # by two different axes: which is the whole cannot be told
    assert from_file(day_fact(5750, A, at="2025-06-30")) == []  # at a day that is no balance-sheet day of this report
    assert from_file(fact(5750, A, tag=LIQUIDATION)) == []  # over a period: no amount at a day
    assert from_file(day_fact(5750, other)) == []  # by one axis that is not the classes of shares: a part of equity is no class
    assert from_file(day_fact(5750, PLANS)) == []


def test_a_sum_over_classes_that_may_miss_a_class_is_not_made() -> None:
    """What the holders are owed first is added only over the same classes as the carrying amount names: with a class more under that
    name, the sum would leave its preference out. The carrying amount is then what the file proves, and it says what it is."""
    assert [(value, place, stand_in) for _, _, value, place, _, stand_in in
            from_file(day_fact(5_750_000_000, A), day_fact(6_000_000, A, tag=CARRYING), day_fact(4_000_000, B, tag=CARRYING))] == [(10, "PreferredStockValue", True)]
    assert from_file(day_fact(5_750_000_000, A)) == []  # no carrying amount at all: nothing says that these are all the classes


def test_overfunded_plans_and_the_part_due_within_a_year_are_added_over_the_kinds_of_plan_as_printed() -> None:
    """Procter & Gamble at 30 June 2026: pension plans 1,992 and other retiree plans 4,213 overfunded; 85 + 45 due within a year.
    Boeing at the end of 2025: 145 + 76, and 136 + 306."""
    def both(tag: str, pension: int, retirees: int) -> list[str]:
        return [day_fact(pension * 10**6, PLANS, tag=tag), day_fact(retirees * 10**6, RETIREES, tag=tag)]

    assert [(line, value, place, note, stand_in) for line, _, value, place, note, stand_in in from_file(*both(SURPLUS, 1992, 4213), *both(CURRENT_PART, 85, 45))] == [
        ("pension_deficit_current", 130, CURRENT_PART[8:], f"{own_file.BY_MEMBER}; {own_file.FROM_FILE}", False),
        ("pension_surplus", 6205, SURPLUS[8:], f"{own_file.BY_MEMBER}; {own_file.FROM_FILE}", False)]
    assert [value for _, _, value, *_ in from_file(*both(SURPLUS, 145, 76), *both(CURRENT_PART, 136, 306))] == [442, 221]
    assert from_file(day_fact(1992, A, tag=SURPLUS)) == []  # by class of share: no kind of plan


def test_only_the_lines_the_mapping_names_are_read_at_a_day_and_only_by_their_plain_names() -> None:
    assert list(NAMES.at_a_day) == [PREFERRED, "pension_deficit_current", "pension_surplus"]
    assert from_file(day_fact(80_213_000_000, tag="us-gaap:MarketableSecuritiesNoncurrent"), day_fact(5, tag="inv:PreferredStockLiquidationPreferenceValue")) == []


# ── what stands inside operating income ────────────────────────────────────────────────────────────────────────────
Y24, Y25 = (dt.date(2024, 1, 1), dt.date(2024, 12, 31)), (dt.date(2025, 1, 1), END)


def years(*stands: dict[str, int], rule: registry.OperatingSum = RULE, held: tuple[int, ...] = ()) -> list[tuple[Decimal, str, str] | None]:
    """What the rule tells of each year of one file, the newest first."""
    periods = [(dt.date(2025 - back, 1, 1), dt.date(2025 - back, 12, 31)) for back in range(len(stands))]
    found = own_file.inside({period: {("own:" + tag[4:] if tag.startswith("own_") else "us-gaap:" + tag): Decimal(value) for tag, value in stand.items()}
                             for period, stand in zip(periods, stands, strict=True)}, rule, NAMES, [periods[back][1] for back in held])
    return [found.get(period) for period in periods]


def told(rule: registry.OperatingSum = RULE, **stand: int) -> tuple[Decimal, str, str] | None:
    return years(stand, rule=rule)[0]


BOEING_2025 = {"Revenues": 89463, "CostOfRevenue": 85174, "GeneralAndAdministrativeExpense": 6090, "ResearchAndDevelopmentExpense": 3615,
               "GainLossOnDispositionOfAssets": 9672, "OperatingIncomeLoss": 4281, "own_IncomeLossfromInvestments": 25, "own_Other": 1602,
               "IncomeLossFromEquityMethodInvestments": 33}
BOEING_2024 = {"Revenues": 66517, "CostOfRevenue": 68508, "GeneralAndAdministrativeExpense": 5021, "ResearchAndDevelopmentExpense": 3812,
               "GainLossOnDispositionOfAssets": 46, "OperatingIncomeLoss": -10707, "own_IncomeLossfromInvestments": 71, "own_Other": 1222,
               "IncomeLossFromEquityMethodInvestments": 104}
PG_2026 = {"Revenues": 87032, "CostOfGoodsAndServicesSold": 43362, "SellingGeneralAndAdministrativeExpense": 23922, "ResearchAndDevelopmentExpense": 2100,
           "GainLossOnDispositionOfAssets1": 351, "OperatingIncomeLoss": 19748, "own_Other": 534}
OUTSIDE_PG = "OperatingIncomeLoss - Revenues + CostOfGoodsAndServicesSold + SellingGeneralAndAdministrativeExpense"
IMPAIRED = "ImpairmentOfIntangibleAssetsIndefinitelivedExcludingGoodwill"


def test_boeings_gains_stand_inside_its_operating_income_by_one_line_of_its_own_in_every_year() -> None:
    """2025: 89,463 - 85,174 - 6,090 - 3,615 + 9,672 + 25 = 4,281; 2024: 66,517 - 68,508 - 5,021 - 3,812 + 46 + 71 = -10,707, as printed. The
    line that closes both is "Income from operating investments, net", under Boeing's own name."""
    assert years(BOEING_2025, BOEING_2024) == [(9672, "GainLossOnDispositionOfAssets", RULE.with_own_line), (46, "GainLossOnDispositionOfAssets", RULE.with_own_line)]


def test_a_line_of_its_own_that_closes_one_year_proves_nothing() -> None:
    """The review of 2026-12-30: among some twenty amounts under a company's own names one closes a sum of small numbers by chance."""
    assert told(**BOEING_2025) is None  # one year alone
    assert years(BOEING_2025, BOEING_2024 | {"own_IncomeLossfromInvestments": 70}) == [None, None]  # it closes 2025 and not 2024
    renamed = {("own_Another" if tag == "own_IncomeLossfromInvestments" else tag): value for tag, value in BOEING_2024.items()}
    assert years(BOEING_2025, renamed) == [None, None]  # each year closes, under two different names
    # a second name that closes one of the years by chance does not unsettle the one that closes both
    assert [got and got[0] for got in years(BOEING_2025 | {"own_Chance": 25}, BOEING_2024)] == [9672, 46]
    assert years(BOEING_2025 | {"own_Second": 25}, BOEING_2024 | {"own_Second": 71}) == [None, None]  # two names close both: which one cannot be told


def test_a_line_of_its_own_that_closes_every_year_without_the_gain_tells_nothing_of_the_gain() -> None:
    whole = [{("own_Whole" if tag == "own_IncomeLossfromInvestments" else tag): value + gain * (tag == "own_IncomeLossfromInvestments") for tag, value in year.items()}
             for year, gain in ((BOEING_2025, 9672), (BOEING_2024, 46))]
    assert years(*whole) == [None, None]


def test_a_line_of_its_own_closes_the_sum_with_its_sign_only() -> None:
    assert years(BOEING_2025 | {"own_IncomeLossfromInvestments": -25}, BOEING_2024 | {"own_IncomeLossfromInvestments": -71}) == [None, None]


def test_procter_and_gambles_gain_of_2026_does_not_and_the_figure_carries_the_warning() -> None:
    """87,032 - 43,362 - 23,922 = 19,748: the printed operating income adds up without the gain of 351."""
    assert told(**PG_2026) == (0, OUTSIDE_PG, RULE.outside)
    assert "netted inside one of those costs would not be seen" in RULE.outside


def test_no_way_takes_research_off_beside_selling_and_general_costs_which_hold_it() -> None:
    """Procter & Gamble's research and development (2,100) is a part of its selling, general and administrative costs. With that way the
    year to June 2024 closed by chance on restructuring charges of 659 taken as a line of its own."""
    assert not [way for way in RULE.costs if "SellingGeneralAndAdministrativeExpense" in way and "ResearchAndDevelopmentExpense" in way]
    assert told(**PG_2026 | {"OperatingIncomeLoss": 19748 - 2100 + 351}) is None


def test_procter_and_gambles_year_to_june_2024_adds_up_with_the_intangible_asset_it_wrote_down() -> None:
    """84,039 - 40,848 - 23,305 - 1,341 = 18,545, as printed ("Indefinite-lived intangible asset impairment charge"). The gain's amount here is made up."""
    year = {"Revenues": 84039, "CostOfGoodsAndServicesSold": 40848, "SellingGeneralAndAdministrativeExpense": 23305, IMPAIRED: 1341, "OperatingIncomeLoss": 18545,
            "GainLossOnDispositionOfAssets1": 22}
    assert told(**year) == (0, f"{OUTSIDE_PG} + {IMPAIRED}", RULE.outside)
    assert told(**year | {"OperatingIncomeLoss": 18567}) == (22, "GainLossOnDispositionOfAssets1", "")
    assert told(**year | {IMPAIRED: 0}) is None and told(**year | {"OperatingIncomeLoss": 18545 + 1341}) == (0, OUTSIDE_PG, RULE.outside)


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
    {"OperatingIncomeLoss": 4280},  # the sum does not close: a line we do not know stands in it
    {"GainLossOnDispositionOfAssets": 0},  # no gain is named
    {"Revenues": None},
    {"OperatingIncomeLoss": None},
    {"GeneralAndAdministrativeExpense": None},  # no way of single costs stands whole
])
def test_where_the_reports_own_sum_does_not_tell_no_figure_is_made(change: dict[str, int | None]) -> None:
    stand = {tag: value for tag, value in (BOEING_2025 | change).items() if value is not None}
    assert years(stand, BOEING_2024)[0] is None


def test_the_income_from_equity_method_investments_is_told_by_the_same_sum() -> None:
    """Inside where the sum closes with it, nothing inside (with the warning) where it closes without. Boeing's 33 of 2025 stands inside a
    line of its own of 25 together with other income, so the sum cannot tell it: no figure, and the valuation takes the whole line with a warning."""
    stand = {"Revenues": 1000, "CostOfRevenue": 700, "SellingGeneralAndAdministrativeExpense": 150, "IncomeLossFromEquityMethodInvestments": 30}
    assert EQUITY.line == "equity_method_income_inside" and EQUITY.gains == ("equity_method_income",)
    assert told(EQUITY, **stand, OperatingIncomeLoss=180) == (30, "IncomeLossFromEquityMethodInvestments", "")
    assert told(EQUITY, **stand, OperatingIncomeLoss=150) == (0, "OperatingIncomeLoss - Revenues + CostOfRevenue + SellingGeneralAndAdministrativeExpense", EQUITY.outside)
    assert years(BOEING_2025, BOEING_2024, rule=EQUITY) == [None, None]
    assert told(**stand, OperatingIncomeLoss=180) is None  # and the rule of the gains says nothing of it


FOUR_COSTS = {"Revenues": 1000, "CostOfRevenue": 400, "ResearchAndDevelopmentExpense": 150, "SellingAndMarketingExpense": 100, "GeneralAndAdministrativeExpense": 50}
CLOSED_FOUR = "OperatingIncomeLoss - Revenues + CostOfRevenue + ResearchAndDevelopmentExpense + SellingAndMarketingExpense + GeneralAndAdministrativeExpense"


def test_a_company_that_holds_equity_method_investments_and_names_no_income_from_them_is_told_by_a_sum_that_closes() -> None:
    """Their income then stands in a line below operating income, under whatever name: nothing inside, with the warning that an amount
    netted inside a cost would not be seen. Only where the report names the investments at that year's end, and never for the gains."""
    assert EQUITY.held == "equity_method_investments" and RULE.held == ""
    closed, open_ = FOUR_COSTS | {"OperatingIncomeLoss": 300}, FOUR_COSTS | {"OperatingIncomeLoss": 310}
    assert years(closed, closed, rule=EQUITY, held=(0,)) == [(0, CLOSED_FOUR, EQUITY.outside), None]  # the older year: no investments named at its end
    assert years(open_, rule=EQUITY, held=(0,)) == [None]  # a line we do not know stands in the sum: not proven
    assert years(closed, rule=EQUITY) == [None]  # no investments held: nothing to tell
    assert years(closed, held=(0,)) == [None]  # the rule of the gains has no such line
    assert years({tag: value for tag, value in closed.items() if tag != "SellingAndMarketingExpense"}, rule=EQUITY, held=(0,)) == [None]
    assert years(BOEING_2025, BOEING_2024, rule=EQUITY, held=(0, 1)) == [None, None]  # it names the income, and its sum closes only with a line of its own


def test_selling_and_marketing_beside_general_and_administrative_is_one_more_way_of_single_costs() -> None:
    stand = FOUR_COSTS | {"GainLossOnDispositionOfAssets": 40}
    assert told(**stand, OperatingIncomeLoss=340) == (40, "GainLossOnDispositionOfAssets", "")
    assert told(**stand, OperatingIncomeLoss=300) == (0, CLOSED_FOUR, RULE.outside)
    goods = {("CostOfGoodsAndServicesSold" if tag == "CostOfRevenue" else tag): value for tag, value in stand.items()}
    assert told(**goods, OperatingIncomeLoss=300) == (0, CLOSED_FOUR.replace("CostOfRevenue", "CostOfGoodsAndServicesSold"), RULE.outside)


def test_the_investments_held_are_read_from_the_same_file_at_the_years_end_without_members() -> None:
    def year(period: tuple[str, str], held: str, *members: tuple[str, str]) -> list[str]:
        return [*(fact(value * 10**6, tag=f"us-gaap:{tag}", period=period) for tag, value in (FOUR_COSTS | {"OperatingIncomeLoss": 300}).items()),
                fact(12_000 * 10**6, *members, tag=f"us-gaap:{held}", period=(period[1],))]

    segment = ("us-gaap:StatementBusinessSegmentsAxis", "inv:OneMember")
    report = segments.read(file(*year(Y2025, "EquityMethodInvestments"), *year(("2024-01-01", "2024-12-31"), "EquityMethodInvestments", segment),
                                *year(("2023-01-01", "2023-12-31"), "LongTermInvestments")), CIK, None)
    found = own_file.inside_operating_income(report, document("annual", "2026-02-01"), NAMES)
    assert [(figure.line, f"{figure.end}", figure.value, figure.place, figure.note) for figure in found] == [
        ("equity_method_income_inside", "2025-12-31", 0, CLOSED_FOUR, f"{EQUITY.outside}; {own_file.FROM_FILE}")]


def test_the_amounts_of_each_year_of_a_file_are_told_from_the_whole_companys_amounts_of_that_year_only() -> None:
    def year(period: tuple[str, str], income: int, gain: int, *members: tuple[str, str]) -> list[str]:
        amounts = {"Revenues": 1000, "CostOfRevenue": 700, "SellingGeneralAndAdministrativeExpense": 150, "GainLossOnDispositionOfAssets": gain, "OperatingIncomeLoss": income}
        return [fact(value * 10**6, *members, tag=f"us-gaap:{tag}", period=period) for tag, value in amounts.items()]

    quarter, segment = ("2025-10-01", "2025-12-31"), ("us-gaap:StatementBusinessSegmentsAxis", "inv:OneMember")
    report = segments.read(file(*year(Y2025, 200, 50), *year(("2024-01-01", "2024-12-31"), 150, 40), *year(quarter, 200, 50), *year(("2023-01-01", "2023-12-31"), 200, 50, segment)), CIK, None)
    found = own_file.inside_operating_income(report, document("annual", "2026-02-01"), NAMES)
    assert [(figure.line, f"{figure.start}", f"{figure.end}", figure.value / MILLION, figure.place, figure.note, figure.stand_in) for figure in found] == [
        (INSIDE, "2024-01-01", "2024-12-31", 0, "OperatingIncomeLoss - Revenues + CostOfRevenue + SellingGeneralAndAdministrativeExpense", f"{RULE.outside}; {own_file.FROM_FILE}", False),
        (INSIDE, "2025-01-01", "2025-12-31", 50, "GainLossOnDispositionOfAssets", own_file.FROM_FILE, False)]


# ── the job stores them under the report they were read from ───────────────────────────────────────────────────────
COSTS = [fact(value * 10**6, tag=f"us-gaap:{tag}", period=Y2025) for tag, value in
         {"CostOfRevenue": 700, "SellingGeneralAndAdministrativeExpense": 150, "GainLossOnDispositionOfAssets": 50}.items()]
OWED, PAR = day_fact(5_750_000_000, A, cik=11), day_fact(6_000_000, A, tag=CARRYING, cik=11)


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
    with_files(world, file(*LAST, *EARLIER, *COSTS, OWED, PAR), file(*EARLIER, *OLDEST))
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


def test_a_fault_in_what_is_read_beside_the_segments_costs_the_segments_nothing(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    def broken(*_: object) -> list[Any]:
        raise ZeroDivisionError("a fault of ours")

    monkeypatch.setattr(own_file, "figures", broken)
    assert files(world).run() == 1  # the fault is counted and the run says so
    assert len([row for row in world.db.tables["figures"] if row["segment"] is not None]) == 10 and stored(world, PREFERRED, INSIDE) == []


def test_what_one_reading_found_in_the_files_is_gone_before_the_next_company_or_run(world: World) -> None:
    """`Job.segments` empties `own` first: a company whose files are not read anew must never be given the last company's amounts."""
    one = job.Job(files(world).db, world.sec.reader(), world.registry, world.names, lambda: world.now)
    assert one.run(False, ()) == 0 and {figure.line for figure in one.own} == {PREFERRED, INSIDE}
    assert one.run(True, ()) == 0 and one.own == []



def test_over_the_kinds_of_plan_only_pension_and_other_retirement_plans_are_added_never_another_member() -> None:
    """The second review of 2026-12-30: a file may give one more member under the axis of plans (a subtotal, the plans of one country).
    Added too, it would be counted twice. Only the two members named in the mapping are added; with neither of them there is no figure."""
    other = ("us-gaap:RetirementPlanTypeAxis", "us-gaap:ForeignPlanMember")
    both = [day_fact(1992 * 10**6, PLANS, tag=SURPLUS), day_fact(4213 * 10**6, RETIREES, tag=SURPLUS)]
    assert [value for _, _, value, *_ in from_file(*both, day_fact(999 * 10**6, other, tag=SURPLUS))] == [6205]
    assert from_file(day_fact(999 * 10**6, other, tag=SURPLUS)) == []
    assert [value for _, _, value, *_ in from_file(both[0], day_fact(999 * 10**6, other, tag=SURPLUS))] == [1992]
    assert NAMES.at_a_day["pension_surplus"].members == NAMES.at_a_day["pension_deficit_current"].members == (
        "PensionPlansDefinedBenefitMember", "OtherPostretirementBenefitPlansDefinedBenefitMember")
    assert NAMES.at_a_day[PREFERRED].members == ()  # the classes of shares are the company's own names: every one of them is added
