"""PLAN-0017 T1 (SPEC-0026 REQ-2616, AC-2618, §4a): the lines, the measures and the names of the SEC's data. One definition each,
and a file that is not whole does not load."""

from __future__ import annotations

import json
import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from ingest.companies import registry
from ingest.companies.registry import FOLDER, RegistryError

REGISTRY = registry.load()
SEEN = Path(__file__).parent / "fixtures" / "companies_definitions.json"  # "measure@version" → the fingerprint of its definition
Change = Callable[[dict[str, Any]], None]


def files(tmp_path: Path, name: str = "", change: Change | None = None) -> Path:
    """A copy of the three files, one of them changed."""
    for file in ("lines.json", "measures.json", "us_gaap.json"):
        found = json.loads((FOLDER / file).read_text(encoding="utf-8"))
        if file == name and change:
            change(found)
        (tmp_path / file).write_text(json.dumps(found), encoding="utf-8")
    return tmp_path


def row(found: dict[str, Any], wanted: str) -> dict[str, Any]:
    [one] = [row for row in found["measures"] if row["id"] == wanted]
    return one


# ── the places of §4a ──────────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("place, labels", [
    ("business", ["Revenue", "Revenue growth over one year", "Operating margin"]),
    ("peers", ["Revenue", "Revenue growth over one year", "Operating margin", "Free cash flow margin", "Return on operating assets, plain", "Net debt to EBITDA"]),
    ("growth", ["Revenue growth over one year", "Revenue growth a year on average over five years", "Growth of operating income", "Growth of free cash flow"]),
    ("profitability", ["Operating margin", "Gross margin", "EBITDA margin", "EBITDA margin, adjusted for leases", "Net margin"]),
    ("quality and returns", ["Operating cash flow against net income", "Free cash flow margin", "Share-based pay as a share of revenue",
                             "Return on operating assets, plain"]),
    ("debt", ["Net debt", "Net debt to EBITDA", "Net debt to EBITDA, adjusted for leases", "Operating income to interest expense"]),
    ("market multiples", ["Enterprise value to EBITDA", "Enterprise value to revenue", "Price to earnings", "Free cash flow yield"]),
    ("where the cash went", ["Operating cash flow", "Investment", "Debt raised", "Debt repaid", "Short-term borrowing, net", "Dividends", "Buybacks",
                             "Everything else, net", "Change in cash"]),
])
def test_each_place_holds_the_measures_of_the_specification(place: str, labels: list[str]) -> None:
    assert [measure.label for measure in REGISTRY.at(place)] == labels


def test_every_measure_has_an_everyday_name_of_its_own_and_one_sentence() -> None:
    """The owner's order of 2026-12-31: no "plain" and no long name on the page; the one with leases can be told from the one without."""
    every = list(REGISTRY.measures.values())
    assert len({one.short for one in every}) == len(every)
    for one in every:
        assert len(one.short) <= 40 and "plain" not in one.short.lower(), one.id
        assert one.tells.endswith(".") and len(one.tells) <= 200 and "\n" not in one.tells, one.id
        assert one.short not in {other.label for other in every if other is not one}, f"{one.id}: the exact name of another measure"
        if one.id.endswith("_leases"):
            assert "lease" in one.short or "rent" in one.short, one.id
    assert REGISTRY.measures["return_on_operating_assets"].short == "Return on capital"


def test_two_measures_with_one_everyday_name_do_not_load_and_the_words_are_no_part_of_the_definition(tmp_path: Path) -> None:
    def same(found: dict[str, Any]) -> None:
        row(found, "net_debt")["short"] = row(found, "ebitda")["short"]

    with pytest.raises(RegistryError, match="everyday name of another one"):
        registry.load(files(tmp_path, "measures.json", same))

    def other(found: dict[str, Any]) -> None:
        row(found, "net_debt").update(short="Debt after cash", tells="Something else.")

    changed = registry.load(files(tmp_path, "measures.json", other))
    assert changed.measures["net_debt"].short == "Debt after cash"
    assert changed.fingerprint("net_debt") == REGISTRY.fingerprint("net_debt")


def test_quality_and_debt_shows_leases_beside_the_plain_figures() -> None:
    shown = {measure.id for measure in REGISTRY.at("quality and debt")}
    for plain in ("ebitda_margin", "net_debt", "net_debt_to_ebitda", "return_on_operating_assets"):
        assert {plain, f"{plain}_leases"} <= shown and "adjusted for leases" in REGISTRY.measures[f"{plain}_leases"].label
    assert {"cash_against_profit", "cover"} <= shown and sum(name.startswith("one_off_") for name in shown) == 6


def test_revenue_and_net_debt_have_no_better_direction() -> None:
    assert {m.id for place in ("peers", "growth", "profitability", "quality and returns", "debt", "market multiples") for m in REGISTRY.at(place)
            if m.better == "none"} == {"revenue_shown", "net_debt"}


# ── one definition ─────────────────────────────────────────────────────────────────────────────────────────────────
def twice(found: dict[str, Any]) -> None:
    found["measures"].append({**row(found, "net_debt"), "label": "Another label", "expression": "borrowings"})


def same_label(found: dict[str, Any]) -> None:
    found["measures"].append({**row(found, "net_debt"), "id": "net_debt_two", "expression": "borrowings"})


def set_in(wanted: str, field: str, value: Any) -> Change:
    return lambda found: row(found, wanted).__setitem__(field, value)


@pytest.mark.parametrize("change, said", [
    (twice, "the measure 'net_debt' is defined twice"),
    (same_label, "the measure 'net_debt_two' is defined twice"),
    (set_in("net_debt", "id", "revenue"), "'revenue' is a line and a measure"),
    *((set_in("net_debt", field, empty), f"the row 'net_debt' lacks {field}")
      for field in ("version", "label", "words", "expression", "unit", "fits", "places", "better", "source") for empty in (None, "")),
    (set_in("net_debt", "source", "  "), "lacks source"),
    (set_in("net_debt", "formula", "a second one"), "unknown fields: formula"),
    (set_in("net_debt", "unit", "dollars"), "unit 'dollars' is not one of"),
    (set_in("net_debt", "fits", ["bank"]), "fits 'bank' is not one of"),
    (set_in("net_debt", "places", ["somewhere"]), "places 'somewhere' is not one of"),
    (set_in("net_debt", "better", "up"), "better 'up' is not one of"),
    (set_in("net_debt", "version", 0), "no proper version"),
    (set_in("net_debt", "expression", "borrowings - money"), "names 'money', which is neither a line nor a measure"),
    (set_in("net_debt", "expression", "1 + 1"), "rests on no line"),
    (set_in("ebitda", "expression", "ebitda_margin * revenue"), "is defined by itself"),
    (set_in("net_debt", "expression", "average(revenue)"), "takes only what stands at a day"),
    (set_in("net_debt", "expression", "average(cover)"), "takes only what stands at a day"),
    (set_in("net_debt", "expression", "if_filed(ebitda)"), "takes a line"),
    (set_in("net_debt", "expression", "latest(revenue + 1)"), "takes a line"),
    (set_in("net_debt", "expression", "average_growth(revenue, 0)"), "a number of years"),
    (lambda found: found["constants"]["us_statutory_tax_rate"].pop("source"), "the constant 'us_statutory_tax_rate' lacks"),
    (lambda found: found["constants"]["us_statutory_tax_rate"].update(value=0.21), "the constant 'us_statutory_tax_rate' lacks"),
    (lambda found: found.pop("version"), "measures.json has no version"),
])
def test_a_file_that_is_not_whole_does_not_load(tmp_path: Path, change: Change, said: str) -> None:
    with pytest.raises(RegistryError, match=re.escape(said)):
        registry.load(files(tmp_path, "measures.json", change))


@pytest.mark.parametrize("text", ["revenue * 0.5", "revenue ** 2", "revenue if revenue else 1", "abs(revenue)", "__import__('os')", "revenue.real", "revenue[0]",
                                  "'text'", "True", "revenue < 1", "average(revenue, 2)", "average(x=revenue)", "tax_rate(revenue)", "revenue -", "lambda: revenue"])
def test_an_expression_holds_only_names_whole_numbers_and_the_known_words(text: str) -> None:
    with pytest.raises(RegistryError):
        registry.expression(text, "x")


def test_a_name_that_stands_twice_in_one_row_is_refused(tmp_path: Path) -> None:
    """json itself would keep the second without a word: two formulas of one measure."""
    path = files(tmp_path) / "measures.json"
    text = path.read_text(encoding="utf-8")
    path.write_text(text.replace('"expression": "revenue",', '"expression": "revenue", "expression": "net_income",', 1), encoding="utf-8")
    with pytest.raises(RegistryError, match="'expression' stands twice"):
        registry.load(tmp_path)


def test_lines_are_defined_once_and_whole(tmp_path: Path) -> None:
    def again(found: dict[str, Any]) -> None:
        found["lines"].append({**found["lines"][0], "name": "Sales"})

    def no_meaning(found: dict[str, Any]) -> None:
        found["lines"][0]["meaning"] = ""

    for change, said in ((again, "the line 'revenue' is defined twice"), (no_meaning, "the row 'revenue' lacks meaning")):
        with pytest.raises(RegistryError, match=said):
            registry.load(files(tmp_path, "lines.json", change))


def test_the_total_of_a_line_is_a_line(tmp_path: Path) -> None:
    def lost(found: dict[str, Any]) -> None:
        next(row for row in found["lines"] if row["id"] == "asset_impairment")["total"] = "no_such_line"

    with pytest.raises(RegistryError, match="its total 'no_such_line' is no line"):
        registry.load(files(tmp_path, "lines.json", lost))


# ── versions ───────────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_changed_definition_has_a_new_version() -> None:
    """ADR-0119: a result changes only with a new version of its definition. When this fails, raise the measure's version (and
    of every measure made of it) and add its new line to the fixture; the old lines stay."""
    seen = json.loads(SEEN.read_text(encoding="utf-8"))
    now = {f"{measure.id}@{measure.version}": REGISTRY.fingerprint(measure.id) for measure in REGISTRY.measures.values()}
    assert {name: seen.get(name) for name in now} == now
    for name in seen:
        measure, _, version = name.partition("@")
        assert measure not in REGISTRY.measures or int(version) <= REGISTRY.measures[measure].version


def test_the_fingerprint_sees_a_change_further_down(tmp_path: Path) -> None:
    changed = registry.load(files(tmp_path, "measures.json", set_in("ebitda", "expression", "operating_income")))
    moved = {name for name in REGISTRY.measures if changed.fingerprint(name) != REGISTRY.fingerprint(name)}
    assert {"ebitda", "ebitda_margin", "ebitda_leases", "net_debt_to_ebitda_leases", "ev_to_ebitda"} <= moved and "net_debt" not in moved


# ── the names of the SEC's data ────────────────────────────────────────────────────────────────────────────────────
def test_a_part_is_whole_and_known(tmp_path: Path) -> None:
    def named(found: dict[str, Any]) -> None:
        found["lines"]["goodwill"] = ["something_else"]

    def nameless(found: dict[str, Any]) -> None:
        del found["parts"]["short_term_debt"]["name"]

    def unsaid(found: dict[str, Any]) -> None:
        found["parts"]["short_term_debt"]["adds_up"] = ["LiabilitiesNow"]

    def unmarked(found: dict[str, Any]) -> None:
        found["lines"]["goodwill"].append("GoodwillGross")

    def both(found: dict[str, Any]) -> None:
        found["unproven"].append("Goodwill")

    def unused(found: dict[str, Any]) -> None:
        found["unproven"].append("SalesRevenueNet")

    def lost_note(found: dict[str, Any]) -> None:
        found["notes"]["PreferredStok"] = "a note nobody would ever see"

    def silent(found: dict[str, Any]) -> None:
        del found["parts"]["cash_by_wider_name"]["note"]

    def half(found: dict[str, Any]) -> None:
        found["parts"]["cash_by_wider_name"]["stand_in"] = "yes"

    for change, said in ((named, "names an unknown part: something_else"), (nameless, "'short_term_debt' is not whole"),
                         (silent, "'cash_by_wider_name' is a stand-in only with `true` and with a note"), (half, "'cash_by_wider_name' is a stand-in only with"),
                         (unsaid, "'short_term_debt' names an unknown subtotal: LiabilitiesNow"),
                         (unmarked, "neither proven nor unproven, or both, or not used: GoodwillGross"), (both, "or both, or not used: Goodwill"),
                         (unused, "or not used: SalesRevenueNet"), (lost_note, "a note for a tag no line uses: PreferredStok")):
        with pytest.raises(RegistryError, match=said):
            registry.mapping(REGISTRY.lines, files(tmp_path, "us_gaap.json", change) / "us_gaap.json")


def test_every_line_has_a_way_and_the_names_say_where_they_were_seen() -> None:
    names = registry.mapping(REGISTRY.lines)
    assert set(names.ways) == set(REGISTRY.lines) and "run 52543776715" in names.proof
    assert names.sums["AssetsCurrent"].lines[1] == ("AccountsReceivableNetCurrent", "ReceivablesNetCurrent")
    assert names.ways["total_liabilities"][0] == ((1, "Liabilities"),) and names.ways["total_liabilities"][-1][1] == (-1, "StockholdersEquity")


@pytest.mark.parametrize("change, said", [
    (lambda found: found["lines"].pop("revenue"), "the lines differ: revenue"),
    (lambda found: found["lines"].update(sales=["Revenues"]), "the lines differ: sales"),
    (lambda found: found["lines"].update(revenue=[]), "has no way"),
    (lambda found: found["lines"].update(revenue=["Revenues", "Revenues"]), "one twice"),
    (lambda found: found["lines"].update(revenue=["Revenues * 2"]), "cannot be read"),
    (lambda found: found["lines"].update(revenue=["Revenues +"]), "cannot be read"),
    (lambda found: found["lines"].update(revenue=["Revenues + Revenues"]), "cannot be read"),
    (lambda found: found.pop("proof"), "does not say whether its names are proven"),
])
def test_a_broken_mapping_does_not_load(tmp_path: Path, change: Change, said: str) -> None:
    with pytest.raises(RegistryError, match=re.escape(said)):
        registry.mapping(REGISTRY.lines, files(tmp_path, "us_gaap.json", change) / "us_gaap.json")
