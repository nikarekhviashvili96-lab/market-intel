"""The Excel file of a valuation as the site asks for it (2027-01-02): the signed door, the file of the figures on the screen with the
owner's own, the file of a kept valuation, and what is refused. INVENTED company. What needs XlsxWriter (web/requirements.txt) is skipped
where that package is not installed."""

from __future__ import annotations

import http.client
import importlib.util
import io
import json
import re
import threading
import time
import zipfile
from collections.abc import Iterator
from copy import deepcopy
from http.server import HTTPServer
from pathlib import Path
from typing import Any

import pytest

from ingest.valuation_excel import methods
from ingest.valuation_excel.from_engine import NoValue, three
from ingest.valuation_excel.site import file_of, name_of, own_of, same
from ingest.valuation_inputs.document import answer
from tests import valuation_lab_bars_sample as bars

ROOT = Path(__file__).resolve().parent.parent
BASE = "x" * 43
spec = importlib.util.spec_from_file_location("excel_service", ROOT / "web/api/excel_service.py")
assert spec and spec.loader
service = importlib.util.module_from_spec(spec)
spec.loader.exec_module(service)


def read(file: bytes) -> tuple[dict[str, dict[str, Any]], dict[str, dict[str, str]], list[str]]:
    """Every sheet's stored values and formulas by cell, and the names in the package."""
    import xml.etree.ElementTree as ET

    space = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    package = zipfile.ZipFile(io.BytesIO(file))
    strings = ["".join(one.text or "" for one in each.iter(f"{{{space['m']}}}t")) for each in ET.fromstring(package.read("xl/sharedStrings.xml"))]
    values: dict[str, dict[str, Any]] = {}
    formulas: dict[str, dict[str, str]] = {}
    for at, sheet in enumerate(ET.fromstring(package.read("xl/workbook.xml")).iterfind("m:sheets/m:sheet", space), 1):
        name = sheet.get("name") or ""
        values[name], formulas[name] = {}, {}
        for cell in ET.fromstring(package.read(f"xl/worksheets/sheet{at}.xml")).iter(f"{{{space['m']}}}c"):
            worth, formula, kind, ref = cell.find("m:v", space), cell.find("m:f", space), cell.get("t"), cell.get("r") or ""
            if formula is not None:
                formulas[name][ref] = formula.text or ""
            if worth is not None and worth.text is not None:
                values[name][ref] = strings[int(worth.text)] if kind == "s" else worth.text if kind in ("str", "e", "b") else float(worth.text)
    return values, formulas, package.namelist()


@pytest.fixture(scope="module")
def request_() -> dict[str, Any]:
    return bars.whole()[1]  # type: ignore[no-any-return]


# ------------------------------------------------------------------------------------------------ without the package
def test_the_files_name_is_plain_whatever_the_company_is_called() -> None:
    assert name_of("Société \"A\"; rm -rf /../\r\nX", "ZZ", "2026-03-02") == "Societe-A-rm-rf-X-valuation-2026-03-02.xlsx"
    assert name_of("\u10e1\u10d0\u10e5", "ZZFORG", "2026-03-02") == "ZZFORG-valuation-2026-03-02.xlsx"
    assert name_of("\u10e1", "", "2026-03-02") == "company-valuation-2026-03-02.xlsx"
    assert re.fullmatch(r"[A-Za-z0-9-]{1,100}\.xlsx", name_of("x" * 500, "", "2026-03-02"))
    with pytest.raises(ValueError):
        name_of("A", "", "../x")


def test_an_own_figure_the_model_cannot_carry_is_refused_in_words() -> None:
    assert own_of({"shared": {"risk_free": "4", "equity_weight": "90", "timing": "middle"}, "base": {"growth": "12", "margin": None}}) == {
        **{("risk_free", case): 4.0 for case in ("bear", "base", "bull")}, **{("debt_weight", case): 10.0 for case in ("bear", "base", "bull")}, ("growth", "base"): 12.0}
    for values, words in (({"base": {"years": {"growth": {}}}}, "years typed one by one"), ({"shared": {"timing": "end"}}, "time of the cash flows"),
                          ({"shared": {"=cmd|x": "1"}}, "one of your own figures")):
        with pytest.raises(NoValue, match=words):
            own_of(values)


def test_the_host_gets_the_one_package_pinned_and_a_function_of_its_own() -> None:
    lines = [one for one in (ROOT / "web/requirements.txt").read_text(encoding="utf-8").splitlines() if one and not one.startswith("#")]
    assert lines == ["XlsxWriter==3.3.5"]
    functions = json.loads((ROOT / "web/vercel.json").read_text(encoding="utf-8"))["functions"]
    assert functions["api/excel_service.py"] == {**functions["api/valuation_service.py"], "maxDuration": 30}


@pytest.fixture
def ask(monkeypatch: pytest.MonkeyPatch) -> Iterator[Any]:
    monkeypatch.setenv(service.door.BASE_NAME, BASE)
    server = HTTPServer(("127.0.0.1", 0), service.handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()

    def call(plain: Any, base: str = BASE, method: str = "POST") -> tuple[int, dict[str, str], bytes]:
        body, at = json.dumps(plain).encode(), str(int(time.time()))
        connection = http.client.HTTPConnection("127.0.0.1", server.server_address[1], timeout=60)
        connection.request(method, "/api/excel_service", body, {"X-Valuation-Time": at, "X-Valuation-Signature": service.door.signature(base, at, body)})
        got = connection.getresponse()
        answered = got.status, dict(got.getheaders()), got.read()
        connection.close()
        return answered

    yield call
    server.shutdown()
    server.server_close()


def test_the_door_refuses_what_is_not_signed_and_what_is_no_request(ask: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    good = {"company": "A", "request": {}}
    assert ask(good, base="y" * 43)[::2] == (403, b"refused")
    for wrong in ([], {"request": {}}, {"company": "A"}, {"company": 1, "request": {}}):
        assert ask(wrong)[::2] == (403, b"refused")
    monkeypatch.setattr(service, "maker", lambda: (_ for _ in ()).throw(ModuleNotFoundError("xlsxwriter")))
    assert ask(good)[::2] == (503, b"no engine")
    monkeypatch.delenv(service.door.BASE_NAME)
    assert ask(good)[::2] == (403, b"refused")


# ------------------------------------------------------------------------------------------------ with it
@pytest.fixture
def writes() -> None:
    pytest.importorskip("xlsxwriter")


def test_a_signed_request_gets_the_file(ask: Any, writes: None, request_: dict[str, Any]) -> None:
    status, heads, file = ask({"company": "Forge Works (invented)", "request": request_, "kept": None})
    assert status == 200 and heads["X-Valuation-File"] == f"Forge-Works-invented-valuation-{request_['market']['today']}.xlsx"
    assert heads["Cache-Control"] == "no-store" and heads["Content-Type"] == service.KIND and int(heads["Content-Length"]) == len(file)
    values, _formulas, names = read(file)
    now = answer(request_)
    assert [values["DCF"][f"{column}54"] for column in "DEF"] == [pytest.approx(three(now)[case], abs=0.005) for case in ("bear", "base", "bull")]
    assert not [one for one in names if "vba" in one.lower() or "externalLink" in one]
    # shown before anything calculates: the stored result of every formula is there, no nought in its place and no error
    assert values["Summary"]["C11"] == pytest.approx(three(now)["base"], abs=0.005)
    assert str(values["Checks"]["C4"]).startswith(("OK", "30 of 33 OK")) and values["Checks"]["C3"] == 0
    assert not [ref for sheet in values.values() for ref, one in sheet.items() if isinstance(one, str) and one.startswith("#")]
    # no reason and no figure of a fault goes out
    status, _heads, said = ask({"company": "A", "request": {"document": {"shape": 7}}})
    assert status == 422 and said.decode() in ("the Excel file of this valuation could not be made",) or b"shape 7" in said


def sent(got: dict[str, Any]) -> dict[str, Any]:
    """What the site sends of a kept answer (`figuresOf`, web/lib/companies/valuation-service.ts): the three values and the football field."""
    return {"answer": {"cases": {case: {"per_share_price_day": one["per_share_price_day"]} for case, one in got["answer"]["cases"].items()}},
            "lab": {"views": {"football_field": got["lab"]["views"]["football_field"]}}}


OWN = {"shared": {"risk_free": "4"}, "base": {"growth": "12"}, "bull": {"margin": "30"}}


def test_the_owners_own_figures_stand_in_their_own_cells_beside_the_suggested(writes: None, request_: dict[str, Any]) -> None:
    for own in (OWN, {"shared": {"wacc_direct": "9"}}, {"shared": {"equity_weight": "80"}}, {"bear": {"wacc_direct": "11"}}):
        asked = {**request_, "values": own}
        values, formulas, _names = read(file_of({"company": "Forge", "request": asked, "kept": None})[0])
        now, without = three(answer(asked)), three(answer(request_))
        assert now != without
        assert [round(values["DCF"][f"{column}54"], 2) for column in "DEF"] == [now[case] for case in ("bear", "base", "bull")], own
        assert values["Checks"]["C3"] == 0, "what he set on the site is no change of the file"
        rows = {name: int(ref[1:]) for ref, name in values["Inputs"].items() if ref[0] == "A"}
        if own is OWN:
            growth, free = rows["Revenue growth, years 1 to 5"], rows["Risk-free rate"]
            assert values["Inputs"][f"G{growth}"] == 12 and f"F{growth}" not in values["Inputs"] and values["Inputs"][f"J{growth}"] == 12
            assert values["Inputs"][f"D{growth}"] == pytest.approx(float(answer(request_)["answer"]["cases"]["base"]["inputs"]["growth"]["used"]["exact"]))
            assert values["Inputs"][f"F{free}"] == 4 and [values["Inputs"][f"{column}{free}"] for column in "IJK"] == [4, 4, 4]
        assert f"G{rows['Cost of capital, where you set it yourself']}" not in formulas["Inputs"]


def test_a_kept_valuation_shows_its_own_day_and_says_when_the_calculation_has_changed(writes: None, request_: dict[str, Any]) -> None:
    then = answer(request_)
    values, _formulas, _names = read(file_of({"company": "Forge", "request": request_, "kept": {"on": "2026-03-02", "result": sent(then)}})[0])
    assert "kept on 2 March 2026" in values["Cover"]["A3"] and "changed since" not in json.dumps(values["Cover"])
    assert values["Cover"]["B6"] == float(request_["market"]["close"])

    other = deepcopy(then)
    other["answer"]["cases"]["base"]["per_share_price_day"]["text"] = "1,234.50"
    assert same(then, then) and not same(then, other)
    file, name = file_of({"company": "Forge", "request": request_, "kept": {"on": "2026-03-02", "result": sent(other)}})
    values, _formulas, _names = read(file)
    assert name == "Forge-valuation-2026-03-02.xlsx"
    assert values["Cover"]["A14"] == "The site's values, as kept on 2 March 2026, $" and values["Cover"]["C14"] == 1234.5
    assert "changed since" in values["Cover"]["A15"] and "changed since" in json.dumps(values["Summary"])
    assert 1234.5 in values["Checks"].values() and str(values["Checks"]["C4"]).startswith("Look below")
    fields = deepcopy(then)
    fields["lab"]["views"]["football_field"][0]["low"]["text"] = "1.00"
    assert not same(then, fields) and methods.field_of(fields)[0]["low"] == 1


def test_no_text_from_outside_becomes_a_formula_or_a_link(writes: None, request_: dict[str, Any]) -> None:
    for name in ('=HYPERLINK("http://x.test")', "@SUM(A1)", "http://x.test", "-1+1"):
        asked = deepcopy(request_)
        asked["peers"]["peers"][0]["name"] = name
        file = file_of({"company": name, "request": asked, "kept": None})[0]
        values, formulas, names = read(file)
        assert values["Cover"]["B4"] == name and name in values["Multiples"].values()
        assert not [one for sheet in formulas.values() for one in sheet.values() if "x.test" in one or one in ("-1+1", "SUM(A1)")]
        assert not [one for one in names if one.endswith(".rels") and b"x.test" in zipfile.ZipFile(io.BytesIO(file)).read(one)]
