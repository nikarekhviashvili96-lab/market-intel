"""D-799: the valuation saved as a working Excel model. What can be tested without a spreadsheet program: the file's form.

The proof that the formulas give the engine's values needs a real spreadsheet program and the recorded SEC answers, neither of which
is in the repository; it is run by hand (`python -m ingest.valuation_excel.from_engine`, then a recalculation) and is not part of
this file. XlsxWriter is not a dependency of the site, so these tests are skipped where it is not installed."""
from __future__ import annotations

import datetime as dt
import re
import zipfile
from copy import deepcopy
from pathlib import Path

import pytest

pytest.importorskip("xlsxwriter")

from ingest.valuation_excel import methods, writer  # noqa: E402
from ingest.valuation_excel.from_engine import LABELS, PER_CASE, NoValue, data_of, no_value  # noqa: E402
from tests import valuation_lab_bars_sample as bars  # noqa: E402


def sample() -> dict:
    fixed = {"today": dt.date(2026, 12, 31), "price_day": dt.date(2026, 12, 30), "balance_day": dt.date(2026, 6, 30)}
    inputs = []
    for rid, (label, unit) in LABELS.items():
        one = {"id": rid, "label": label, "unit": unit, "why": "a reason", "source": "a source", "date": "2026-06-30"}
        if rid in PER_CASE:
            one["cases"] = {"bear": 4.0, "base": 5.0, "bull": 6.0}
        elif rid == "revenue_0":
            one["link"] = "Reported!G4"
        else:
            one["value"] = fixed.get(rid, 10.0)
        inputs.append(one)
    years = [{"fiscal_year": 2022 + at, "end": f"{2022 + at}-06-30", "revenue": 100.0 + at, "operating_income": 20.0, "net_operating_assets": 80.0,
              "long_term_investments": 5.0, "tax_rate_used": 20.0, "return_on_capital": 25.0} for at in range(5)]
    return {"company": "Example Corp", "ticker": "EXM", "inputs": inputs, "years": years, "newest": [("Net income", "$m", 12.0)], "reported_note": "note",
            "restated_note": ["note"], "engine": {"bear": 1.0, "base": 2.0, "bull": 3.0},
            "sensitivity": {"cost": [9.0], "growth": [3.0], "rows": [[2.0]], "second": "empty"}, "field": [
                {"id": "dcf_cases", "kind": "method", "reason": None, "forecast": True, "low": 1.0, "middle": 2.0, "high": 3.0, "figures": {}},
                {"id": "economic_profit", "kind": "method", "reason": None, "forecast": True, "low": 2.0, "middle": 2.0, "high": 2.0, "figures": {}},
                {"id": "peers_ev_to_ebitda", "kind": "method", "reason": "No confirmed peers.", "forecast": False, "low": None, "middle": None, "high": None, "figures": {}}],
            "beside": {"companies": [], "peers": [], "years": [], "closes": [], "used": {}, "shown": None},
            "contents": {}, "notes": ["Sources:", "a line"]}


@pytest.fixture()
def made(tmp_path: Path) -> tuple[zipfile.ZipFile, list[str]]:
    path = tmp_path / "model.xlsx"
    formulas = writer.build(str(path), sample())
    return zipfile.ZipFile(path), formulas


def test_the_sheets_stand_in_the_ordered_order_and_none_is_hidden(made: tuple[zipfile.ZipFile, list[str]]) -> None:
    book = made[0].read("xl/workbook.xml").decode("utf-8")
    assert tuple(re.findall(r'<sheet name="([^"]+)"', book)) == writer.SHEETS
    assert 'state="hidden"' not in book and "veryHidden" not in book


def test_no_macro_no_link_to_another_file_and_no_name_in_the_properties(made: tuple[zipfile.ZipFile, list[str]]) -> None:
    names = made[0].namelist()
    assert not [name for name in names if "vbaProject" in name or "externalLink" in name]
    core = made[0].read("docProps/core.xml").decode("utf-8")
    assert "<dc:creator></dc:creator>" in core and "<cp:lastModifiedBy></cp:lastModifiedBy>" in core


def test_every_case_has_its_own_block_and_the_block_in_use_follows_the_switch(made: tuple[zipfile.ZipFile, list[str]]) -> None:
    formulas = set(made[1])
    for column in "CDEF":  # in use, bear, base, bull: the value of one share on the day of the price
        assert f"DCF!{column}54" in formulas
    inputs = sheet_of(made[0], "Inputs")
    assert "CHOOSE($D$4," in inputs and "MATCH(C4," in inputs


def test_a_typed_figure_is_never_written_as_a_formula_and_text_never_as_one(made: tuple[zipfile.ZipFile, list[str]]) -> None:
    for at in range(1, len(writer.SHEETS) + 1):
        sheet = made[0].read(f"xl/worksheets/sheet{at}.xml").decode("utf-8")
        for formula in re.findall(r"<f>([^<]*)</f>", sheet):
            assert not re.fullmatch(r'-?[\d.]+|"[^"]*"', formula), formula  # a bare number or a bare text inside a formula cell
            assert "[" not in formula, formula  # a link to another file


def build(tmp_path: Path, data: dict) -> tuple[zipfile.ZipFile, set[str]]:
    path = tmp_path / "other.xlsx"
    formulas = writer.build(str(path), data)
    return zipfile.ZipFile(path), set(formulas)


def sheet_of(book: zipfile.ZipFile, name: str) -> str:
    return book.read(f"xl/worksheets/sheet{writer.SHEETS.index(name) + 1}.xml").decode("utf-8")


def test_a_year_without_its_capital_gets_a_word_and_no_formula_is_built_on_it(tmp_path: Path) -> None:
    data = sample()
    data["years"][1]["net_operating_assets"] = None  # fiscal 2023: column D
    data["years"][2]["long_term_investments"] = None  # fiscal 2024: column E, the line the company does not report
    book, formulas = build(tmp_path, data)
    assert "Restated!C10" in formulas and "Restated!G11" in formulas  # years that have their figures keep their formulas
    for cell in ("Restated!D10", "Restated!D11", "Restated!E11", "Restated!E12", "Restated!E14", "Restated!E10", "Restated!F11"):
        assert cell not in formulas, cell  # the year itself, and the year that would open with it
    words = book.read("xl/sharedStrings.xml").decode("utf-8")
    assert writer.NOT_READ in words and "not reported" not in words and "not stored" not in words


def test_a_statement_line_the_reading_does_not_give_says_not_read_and_a_missing_year_keeps_its_column(tmp_path: Path) -> None:
    data = sample()
    columns = [{"fiscal_year": year, "end": f"{year}-06-30", "filed": "year not read" if year == 2024 else f"{year}-08-01"} for year in range(2022, 2027)]
    data["statements"] = {"columns": columns, "lines": {"revenue": [100.0, None, None, 103.0, 104.0], "total_assets": [9.0, 9.0, None, 9.0, 9.0],
                                                        "total_liabilities": [4.0, 4.0, None, 4.0, 4.0], "equity": [5.0, 6.0, None, 5.0, 5.0]},
                          "filed": {"equity": [None, "2025-08-01", None, None, None]}}
    book, formulas = build(tmp_path, data)
    words = book.read("xl/sharedStrings.xml").decode("utf-8")
    assert "not reported" not in words and writer.NOT_READ in words and "year not read" in words and "FY2024" in words
    assert "equity: 2025-08-01" in words  # the line a later report gave again, which is why that year's balance does not tie
    reported = sheet_of(book, "Reported")
    assert "N(C" in reported  # a line that may be missing (non-controlling interests) counts nought in the balance check, never an error


def test_the_weight_of_debt_follows_the_price_of_its_own_case(tmp_path: Path) -> None:
    data = sample()
    for one in data["inputs"]:
        if one["id"] == "debt_weight":
            del one["value"]
            one["link"] = "Reported!$C$16/(Reported!$C$16+{use}8*Reported!$C$24)*100"
    book, _formulas = build(tmp_path, data)
    inputs = sheet_of(book, "Inputs")
    for column in "IJK":
        assert f"Reported!$C$16/(Reported!$C$16+{column}8*Reported!$C$24)*100" in inputs


def test_the_spread_is_looked_up_in_the_rating_table_on_the_sheet(tmp_path: Path) -> None:
    data = sample()
    data["spreads"] = {"rows": [(8.5, "AAA", 0.4), (3.0, "BBB", 1.1), (None, "D", 19.0)], "floor": "BBB", "table": "a table"}
    book, formulas = build(tmp_path, data)
    wacc = sheet_of(book, "WACC")
    assert "WACC!E28" in formulas and "LOOKUP(E23,$C$32:$C$34,$E$32:$E$34)" in wacc and "MATCH(E26,$D$32:$D$34,0)" in wacc


def test_all_checks_never_counts_a_check_that_was_not_made_as_passed(made: tuple[zipfile.ZipFile, list[str]]) -> None:
    checks = sheet_of(made[0], "Checks")
    found = re.search(r'<c r="C4"[^>]*><f>([^<]*)</f>', checks)
    assert found and "not checked" in found.group(1) and "ROWS(" in found.group(1) and " OK, " in found.group(1)
    assert re.search(r'IF\(COUNTIF\([^)]*"Not checked"\)=0,"OK: all ', found.group(1))  # the bare OK only when none is unchecked
    assert "Cover!A1:AZ12" in checks and "Cover!A14:AZ300" in checks  # the Cover is searched for errors, without the cell that shows this result


def test_a_figure_typed_by_the_owner_is_named_as_their_change_and_not_as_a_fault(made: tuple[zipfile.ZipFile, list[str]]) -> None:
    checks, cover = sheet_of(made[0], "Checks"), sheet_of(made[0], "Cover")
    changed = re.search(r'<c r="C3"[^>]*><f>([^<]*)</f>', checks)
    said = re.search(r'<c r="C4"[^>]*><f>([^<]*)</f>', checks)
    assert changed and changed.group(1).startswith("COUNTA(Inputs!F7:H") and "+(Inputs!C" in changed.group(1)  # the own columns, and a suggestion typed over
    assert said and said.group(1).startswith("IF(AND(C3&gt;0,") and "Changed by you; the file no longer equals the site's " in said.group(1).replace("&apos;", "'")
    assert said.group(1).index("Changed by you") < said.group(1).index("Look below")
    assert re.search(r'<c r="B13"[^>]*><f>Checks!C4</f>', cover)


def test_where_the_engine_gives_no_value_no_model_is_written_and_the_reason_is_said() -> None:
    worth = {"per_share_price_day": {"text": "57.80"}}
    whole = {"missing": [], "answer": {"cases": {"bear": worth, "base": worth, "bull": worth}}}
    assert no_value(whole) is None
    lacking = {"missing": ["The amount of the preferred shares is not stored."], "answer": {"cases": {"bear": {}, "base": {}, "bull": {}}}}
    with pytest.raises(NoValue, match="preferred shares is not stored"):  # never nought in place of an amount that is there and was not read
        data_of(lacking, {}, "Invented")


def test_the_small_valuations_carry_losses_as_the_forecast_does(made: tuple[zipfile.ZipFile, list[str]]) -> None:
    sensitivity = sheet_of(made[0], "Sensitivity")
    assert "MAX(0,C52-C43)" in sensitivity and "MAX(0,C43-C52)" in sensitivity  # losses carried, and the profit they leave to be taxed


# ------------------------------------------------------------------------ Summary, Valuation and Multiples (2027-01-02)
def invented() -> tuple[dict, dict]:
    """ZZFORG with closes, six peers and its own five years: the calculation's answer, and its request."""
    return bars.whole()


def cells_of(book: zipfile.ZipFile, name: str) -> dict[str, tuple[str, str]]:
    """Every filled cell of a sheet: what it is ("formula", "text", "number") and its formula, words or figure."""
    words = [re.sub(r"<[^>]+>", "", one) for one in re.findall(r"<si>(.*?)</si>", book.read("xl/sharedStrings.xml").decode("utf-8"), re.S)]
    out = {}
    for cell, more, inside in re.findall(r'<c r="([A-Z]+[0-9]+)"((?:[^>/]|/(?!>))*)>(.*?)</c>', sheet_of(book, name), re.S):
        formula, worth = re.search(r"<f>(.*?)</f>", inside, re.S), re.search(r"<v>(.*?)</v>", inside, re.S)
        out[cell] = ("formula", formula.group(1)) if formula else ("text", words[int(worth.group(1))]) if 't="s"' in more else ("number", worth.group(1))
    return out


def test_summary_and_valuation_stand_right_after_the_cover() -> None:
    assert writer.SHEETS[:3] == ("Cover", "Summary", "Valuation")


def test_the_rows_of_the_football_field_are_the_sites_own_in_its_order(tmp_path: Path) -> None:
    got, request = invented()
    book, _ = build(tmp_path, data_of(got, request, "Invented Forge"))
    sheet, field = cells_of(book, "Valuation"), got["lab"]["views"]["football_field"]
    back = {name: rid for rid, name in methods.NAMES.items()}
    listed = [back.get(sheet.get(f"A{6 + n}", ("", ""))[1]) for n in range(len(field) + 1)]
    assert listed == [*(one["id"] for one in field), None]  # every row, in the site's order, and none more
    for n, one in enumerate(field):
        there = [sheet.get(f"{column}{6 + n}", ("", ""))[0] for column in "DEF"]
        assert there == (["text"] * 3 if one["low"] is None else ["formula"] * 3), one["id"]
        if one["low"] is None:
            assert sheet[f"I{6 + n}"] == ("text", one["reason"])
    chart = book.read("xl/charts/chart2.xml").decode("utf-8")
    assert chart.count("<c:errBars>") == sum(1 for one in field if one["low"] is not None and one["low"] != one["high"])


def test_no_figure_is_typed_on_summary_and_valuation(tmp_path: Path) -> None:
    got, request = invented()
    book, _ = build(tmp_path, data_of(got, request, "Invented Forge"))
    for name in ("Summary", "Valuation"):
        cells = cells_of(book, name)
        assert not [cell for cell, (kind, _) in cells.items() if kind == "number"], name
        assert sum(1 for kind, _ in cells.values() if kind == "formula") > 20
    summary = cells_of(book, "Summary")
    assert (summary["A5"], summary["C5"]) == (("formula", "C11"), ("formula", "B8"))  # the two numbers themselves, side by side
    assert summary["E11"] == ("formula", "C11-$B$8") and "below" in summary["A6"][1] and "equal to the price" in summary["A6"][1]
    cover = cells_of(book, "Cover")
    assert cover["B6"] == summary["B8"] == cells_of(book, "Valuation")["D3"] and cover["B7"] == summary["D8"]  # one place: Base's on Inputs
    assert summary["C11"] == ("formula", "DCF!$E$54") and summary["B8"][1].startswith("Inputs!$J$")
    words = " ".join(one for kind, one in (*summary.values(), *cells_of(book, "Valuation").values()) if kind == "text")
    assert "average of the methods" in words and "From history" not in words


def test_the_multiples_are_formulas_on_the_stored_figures(tmp_path: Path) -> None:
    got, request = invented()
    data = data_of(got, request, "Invented Forge")
    book, _ = build(tmp_path, data)
    cells = cells_of(book, "Multiples")
    assert "QUARTILE(" in cells["C6"][1] and cells["D6"][1].startswith("MEDIAN(") and cells["I6"] == ("formula", "(C6*F6+G6)/H6")
    assert cells["I8"] == ("formula", "C8*F8/H8")  # price to earnings: no debt and no cash on the way
    assert [one["name"] for one in data["beside"]["peers"]][-1] == "Invented Couplings" and not data["beside"]["peers"][-1]["used"]
    assert any(kind == "text" and "Invented Couplings: the close of Feb 27, 2026" in one for kind, one in cells.values())
    assert any(kind == "text" and one.startswith("FY2023 left out: ") for kind, one in cells.values())


def test_a_text_from_outside_never_becomes_a_formula(tmp_path: Path) -> None:
    got, request = invented()
    signs = ("=1+1", "+1", "-1", "@SUM(A1)", "=HYPERLINK(\"http://x\")")
    data = data_of(got, request, "=2+2")
    for peer, company, name in zip(data["beside"]["peers"], data["beside"]["companies"][1:], signs):
        peer["name"] = company["name"] = name
    for one in data["field"]:
        if one["reason"]:
            one["reason"] = "=3+3"
    book, _ = build(tmp_path, data)
    found = {one for sheet in writer.SHEETS for kind, one in cells_of(book, sheet).values() if kind == "text"}
    assert {name.replace("\"", "&quot;") for name in signs} <= {one.replace("\"", "&quot;") for one in found} and "=3+3" in found
    formulas = [one for sheet in writer.SHEETS for kind, one in cells_of(book, sheet).values() if kind == "formula"]
    assert not [one for one in formulas if one.startswith(("1+1", "2+2", "3+3", "HYPERLINK", "@"))]
    assert not [name for name in book.namelist() if name.endswith(".rels") and "http://x" in book.read(name).decode("utf-8")]


def test_the_difference_is_said_in_words(tmp_path: Path) -> None:
    got, request = invented()
    for price, words in ((462.17, "below"), (1.0, "above")):
        data, found = data_of(got, request, "Invented Forge"), {}  # type: ignore[var-annotated]
        next(one for one in data["inputs"] if one["id"] == "price")["value"] = price
        writer.build(str(tmp_path / f"{words}.xlsx"), data, results=found)
        base = found["Summary!A5"]
        assert found["Summary!C5"] == price and found["Summary!A6"] == f"Base is {abs(base / price - 1) * 100:,.1f}% {words} the price"


def test_summarys_large_figures_find_the_dcf_by_its_id(tmp_path: Path) -> None:
    got, request = invented()
    data = data_of(got, request, "Invented Forge")
    data["field"] = sorted(data["field"], key=lambda one: one["id"] == "dcf_cases")  # the DCF comes last
    summary = cells_of(build(tmp_path, data)[0], "Summary")
    row = int(next(cell for cell, (_kind, one) in summary.items() if one.startswith("DCF, Bear to Bull"))[1:])
    assert row != 11 and summary["A5"] == ("formula", f"C{row}") and f"D{row}" in summary["A7"][1]


def chart_of(path: Path) -> str:
    return zipfile.ZipFile(path).read("xl/charts/chart2.xml").decode("utf-8")


def test_the_field_shows_what_exists_and_names_the_rest_in_one_line(tmp_path: Path) -> None:
    got, request = invented()
    for one in got["lab"]["views"]["football_field"]:
        if one["id"] in ("peers_ev_to_ebitda", "own_multiples"):
            one.update(low=None, middle=None, high=None, reason="No confirmed peers.")
    data, found, path = data_of(got, request, "Invented Forge"), {}, tmp_path / "field.xlsx"  # type: ignore[var-annotated]
    writer.build(str(path), data, results=found)
    sheet = cells_of(zipfile.ZipFile(path), "Valuation")
    start = next(int(cell[1:]) for cell, (_kind, one) in sheet.items() if one == "What the football field is drawn from") + 2
    drawn = [one for one in data["field"] if one["low"] is not None]
    assert [str(found[f"Valuation!A{start + n}"]).strip(methods.AIR) for n in range(len(drawn))] == [methods.NAMES[one["id"]] for one in drawn]  # the site's order
    last = start + len(drawn) + 1
    assert found[f"Valuation!A{last + 2}"] == "No value: EV/EBITDA of peers, Own multiples, five years, Analysts' targets"
    assert f"Valuation!$A${last + 2}" in chart_of(path) and ": no value" not in chart_of(path)
    assert found[f"Valuation!B{last + 1}"] == 0  # the names end at zero, and no start of the axis is typed: it follows the figures
    axes = re.findall(r"<c:valAx>.*?</c:valAx>", chart_of(path), re.S)
    assert len(axes) == 2 and ["<c:min " in one for one in axes] == [False, True]  # only the axis of the rows has a start of its own


def test_a_negative_value_is_drawn_and_the_names_stand_left_of_it(tmp_path: Path) -> None:
    got, request = invented()
    data, found, path = data_of(got, request, "Invented Forge"), {}, tmp_path / "low.xlsx"  # type: ignore[var-annotated]
    debt = next(one for one in data["inputs"] if one["id"] == "debt")
    for key in ("link", "cases"):
        debt.pop(key, None)
    debt["value"] = 24_000.0
    writer.build(str(path), data, results=found)
    sheet = cells_of(zipfile.ZipFile(path), "Valuation")
    edge = next(f"Valuation!B{cell[1:]}" for cell, (_kind, one) in sheet.items() if one.startswith("Where the names end"))
    assert found[edge] < found["Valuation!D6"] < 0


def test_the_counts_are_said_rightly_and_what_is_weak_is_of_its_own_row() -> None:
    def own(years: int) -> dict:
        return {"id": "own_multiples", "figures": {"shown": "ev_to_ebit", "multiples": {"ev_to_ebit": {"label": "EV/EBIT", "years": [{}] * years}}, "assumes": "A mark."}}

    assert "at its last five fiscal year ends, on the last twelve months" in methods.about_of(own(5))
    assert "at 4 fiscal year ends," in methods.about_of(own(4)) and "at 1 fiscal year end," in methods.about_of(own(1))
    assert methods.weak_of(own(1), {}).endswith("EV/EBIT, 1 year end used. A mark.") and "3 year ends used" in methods.weak_of(own(3), {})
    peers = {"id": "peers_ev_to_ebit", "figures": {"peers": [{}], "left_out": [], "assumes": "x" * 301}}
    assert " 1 of 1 peer used." in methods.weak_of(peers, {}) and "Multiples names them" in methods.weak_of(peers, {})
    assert "buyers" in methods.weak_of({"id": "price_range_52_weeks", "figures": {}}, {})
    assert "buyers" not in methods.weak_of({"id": "analyst_targets", "figures": {}}, {})
    assert "today" not in " ".join(methods.ABOUT.values())


def test_the_mark_of_an_assumed_quarter_stands_on_multiples_and_in_the_weak_point(tmp_path: Path) -> None:
    from ingest.valuation_inputs.document import answer

    request = deepcopy(invented()[1])
    for row in request["peers"]["own"]:
        if row["item"] == "depreciation_amortisation" and row["quarter_end"] == "2025-12-31":
            row["narrow"] = True
    book, _ = build(tmp_path, data_of(answer(request), request, "Invented Forge"))
    mark = "hold depreciation alone where the report does not name"
    multiples, valuation = cells_of(book, "Multiples"), cells_of(book, "Valuation")
    assert mark in multiples["M6"][1] and mark not in multiples["M7"][1]  # EV/EBITDA is built on it, EV/EBIT is not
    assert mark in valuation["I9"][1] and mark not in valuation["I10"][1]


def test_a_second_view_is_one_more_row(tmp_path: Path) -> None:
    data = sample()
    data["views"] = [{"name": "Calculation"}, {"name": "Another view", "cells": ("DCF!$D$54", "DCF!$E$54", "DCF!$F$54")}]
    book, _ = build(tmp_path, data)
    sheet, summary = cells_of(book, "Valuation"), cells_of(book, "Summary")
    assert [sheet[f"B{r}"][1] for r in (6, 7)] == ["Calculation", "Another view"] and sheet["A6"] == sheet["A7"]
    assert summary["A12"][1].endswith("(another view)")
