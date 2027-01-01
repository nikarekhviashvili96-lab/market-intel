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
from ingest.valuation_excel.from_engine import LABELS, PER_CASE  # noqa: E402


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
