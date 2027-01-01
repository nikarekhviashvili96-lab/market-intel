"""D-799: the valuation saved as a working Excel model. What can be tested without a spreadsheet program: the file's form.

The proof that the formulas give the engine's values needs a real spreadsheet program and the recorded SEC answers, neither of which
is in the repository; it is run by hand (`python -m ingest.valuation_excel.from_engine`, then a recalculation) and is not part of
this file. XlsxWriter is not a dependency of the site, so these tests are skipped where it is not installed."""
from __future__ import annotations

import datetime as dt
import re
import zipfile
from pathlib import Path

import pytest

pytest.importorskip("xlsxwriter")

from ingest.valuation_excel import writer  # noqa: E402
from ingest.valuation_excel.from_engine import LABELS, PER_CASE, NoValue, data_of, no_value  # noqa: E402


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
            "sensitivity": {"cost": [9.0], "growth": [3.0], "rows": [[2.0]], "second": "empty"}, "multiples": [("Peers", "Empty: none stored.")],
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
    inputs = made[0].read("xl/worksheets/sheet2.xml").decode("utf-8")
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
        data_of(lacking, {}, "Invented", [], "1")


def test_the_small_valuations_carry_losses_as_the_forecast_does(made: tuple[zipfile.ZipFile, list[str]]) -> None:
    sensitivity = sheet_of(made[0], "Sensitivity")
    assert "MAX(0,C52-C43)" in sensitivity and "MAX(0,C43-C52)" in sensitivity  # losses carried, and the profit they leave to be taxed
