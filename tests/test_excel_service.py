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
import types
import warnings
import zipfile
from collections.abc import Iterator
from copy import deepcopy
from http.server import HTTPServer
from pathlib import Path
from typing import Any

import pytest

from ingest.valuation_excel import methods
from ingest.valuation_excel.from_engine import NoValue, three
from ingest.valuation_excel.site import file_of, name_of, own_of, reason_of, same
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


@pytest.fixture
def quick(request_: dict[str, Any]) -> dict[str, Any]:
    """The same request without the calculation's searches: no figure of the file comes from them, and they take most of the time."""
    return {**request_, "settings": {**request_["settings"], "searches": False}}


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

    def call(plain: Any, base: str = BASE, method: str = "POST", label: bytes = service.LABEL) -> tuple[int, dict[str, str], bytes]:
        body, at = json.dumps(plain).encode(), str(int(time.time()))
        connection = http.client.HTTPConnection("127.0.0.1", server.server_address[1], timeout=60)
        connection.request(method, "/api/excel_service", body, {"X-Valuation-Time": at, "X-Valuation-Signature": service.door.signature(base, at, body, label)})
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


def test_a_request_signed_for_one_service_is_refused_by_the_other(ask: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    vector = json.loads((ROOT / "web/tests/fixtures/valuation-signature.json").read_text(encoding="utf-8"))
    base, body = vector["letter"] * vector["times"], vector["body"].encode()
    assert service.door.signature(base, vector["time"], body, service.LABEL) == vector["excel_signature"] != vector["signature"]
    monkeypatch.setattr(service, "file_of", lambda _body: "made")
    monkeypatch.setattr(service.door, "calculation", lambda: types.SimpleNamespace(answer=lambda plain: "calculated"))
    good = {"company": "A", "request": {}}
    assert ask(good)[::2] == (422, b"made") and ask(good, label=service.door.LABEL)[::2] == (403, b"refused")
    monkeypatch.setattr(service.handler, "do_POST", service.door.handler.do_POST)  # the calculation's own door on the same port
    assert ask(good, label=service.door.LABEL)[::2] == (200, b'"calculated"') and ask(good)[::2] == (403, b"refused")


def test_any_fault_while_the_file_is_made_gives_the_fixed_words_and_no_line_in_the_log(ask: Any, monkeypatch: pytest.MonkeyPatch, capfd: pytest.CaptureFixture[str]) -> None:
    def faulty(fault: Exception) -> Any:
        def file_of(_plain: Any, _engine: Any) -> Any:
            warnings.warn("a figure of 123.45")
            raise fault
        return lambda: types.SimpleNamespace(NoValue=NoValue, file_of=file_of)

    good = {"company": "A", "request": {}}
    capfd.readouterr()
    for fault in (RuntimeError("123.45"), OSError("123.45"), ImportError("123.45"), RecursionError(), MemoryError(), AssertionError("123.45"), NotImplementedError()):
        monkeypatch.setattr(service, "maker", faulty(fault))
        assert ask(good)[::2] == (422, service.NOT_MADE.encode()), fault
    monkeypatch.setattr(service, "maker", lambda: (_ for _ in ()).throw(SyntaxError("123.45")))
    assert ask(good)[::2] == (422, service.NOT_MADE.encode())
    assert capfd.readouterr() == ("", "")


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
    assert status == 422 and b"shape 7" not in said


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
    assert values["Cover"]["A10"] == "The site's values, as kept on 2 March 2026, $" and values["Cover"]["C10"] == 1234.5
    assert values["Cover"]["C14"] == pytest.approx(three(then)["base"], abs=0.005) and values["Cover"]["A14"].startswith("What this file's formulas give now")
    assert "changed since" in values["Cover"]["A15"] and "changed since" in json.dumps(values["Summary"])
    assert 1234.5 in values["Checks"].values() and str(values["Checks"]["C4"]).startswith("Look below")
    fields = deepcopy(then)
    fields["lab"]["views"]["football_field"][0]["low"]["text"] = "1.00"
    assert not same(then, fields) and methods.field_of(fields)[0]["low"] == 1


def kept_of(got: dict[str, Any], **more: Any) -> dict[str, Any]:
    return {"on": "2026-03-02", "result": sent(got), **more}


def moved(got: dict[str, Any], **texts: str) -> dict[str, Any]:
    """The same answer with other values of the cases, as another version of the calculation would have given it."""
    other = deepcopy(got)
    for case, text in texts.items():
        other["answer"]["cases"][case]["per_share_price_day"]["text"] = text
    return other


def rows_in(sheet: dict[str, Any]) -> dict[str, int]:
    return {name: int(ref[1:]) for ref, name in sheet.items() if re.fullmatch("A[0-9]+", ref)}


def test_summary_of_a_kept_valuation_shows_the_kept_values_typed_and_todays_in_one_line(writes: None, quick: dict[str, Any]) -> None:
    then = answer(quick)
    other = moved(then, base="1,234.50", bear="1,000.00", bull="1,500.25")
    next(one for one in other["lab"]["views"]["football_field"] if one["id"] == "peers_ev_to_ebit")["middle"]["text"] = "77.70"
    asked = {"company": "Forge", "request": quick, "kept": kept_of(other, versions={"engine": "a" * 16, "rules": 3})}
    values, formulas, _names = read(file_of(asked, "b" * 16)[0])
    summary = values["Summary"]
    peers = f"C{rows_in(summary)['EV/EBIT of peers']}"
    assert summary["A4"].endswith("as kept on 2 March 2026") and "as kept on 2 March 2026" in summary["A10"]
    assert (summary["A5"], summary["C5"]) == (1234.5, float(quick["market"]["close"])) and formulas["Summary"]["A5"] == "C11"
    assert [summary[f"{column}11"] for column in "BCD"] == [1000, 1234.5, 1500.25] and summary[peers] == 77.7
    for ref in ("B8", "D8", "B11", "C11", "D11", peers):
        assert ref not in formulas["Summary"], ref  # typed: no change of the file moves a kept value
    version = methods.packed("document")._held().version
    assert summary["A7"] == (f"Calculated again today: Base is ${three(then)['base']:,.2f}; other values too: Bear, Bull, EV/EBIT of peers. "
                             f"The reason: the calculation has changed since, its code and its held tables (version 3 then, {version} now).")
    # the two other sheets do not contradict it: the Cover leads with the kept ones, Valuation says which of the two it shows
    assert [values["Cover"][f"{column}10"] for column in "BCD"] == [1000, 1234.5, 1500.25] and values["Cover"]["A15"] == summary["A7"]
    assert "what the file's formulas give now" in values["Valuation"]["A4"] and "stand on Summary" in values["Valuation"]["A4"]
    assert values["Valuation"]["E6"] == pytest.approx(three(then)["base"], abs=0.005) and formulas["Valuation"]["E6"] == "DCF!$E$54"
    assert formulas["Cover"]["B6"] == "Summary!$B$8" and formulas["Cover"]["B7"] == "Summary!$D$8"

    asked["kept"] = kept_of(then, versions={"engine": "a" * 16, "rules": 3})
    values, formulas, _names = read(file_of(asked, "b" * 16)[0])
    assert values["Summary"]["A7"] == "Calculated again today: the same." and "C11" not in formulas["Summary"]


def test_the_reason_names_the_version_that_changed_and_never_guesses() -> None:
    now = {"engine": "b", "rules": 4}
    assert reason_of({"engine": "a", "rules": 4}, now) == "the calculation has changed since, its code"
    assert reason_of({"engine": "b", "rules": 3}, now) == "the calculation has changed since, its held tables (version 3 then, 4 now)"
    assert reason_of({"engine": "b", "rules": 4}, now) == "not known, for its code and its held tables are the same"
    assert reason_of(None, now) == reason_of({"engine": "b", "rules": 3}, {"engine": None, "rules": 4}) == "the calculation has changed since"


def test_a_row_that_only_the_kept_valuation_or_only_today_has(writes: None, quick: dict[str, Any]) -> None:
    then, name = answer(quick), "EV/EBITDA of peers"
    bare = {**quick, "peers": None}
    values, _formulas, _names = read(file_of({"company": "Forge", "request": bare, "kept": kept_of(then)})[0])  # today has no peers' multiples
    assert isinstance(values["Summary"][f"C{rows_in(values['Summary'])[name]}"], float) and values["Valuation"][f"E{rows_in(values['Valuation'])[name]}"] == methods.NO_VALUE
    assert name in values["Summary"]["A7"] and "Not checked" in values["Checks"].values()
    values, _formulas, _names = read(file_of({"company": "Forge", "request": quick, "kept": kept_of(answer(bare))})[0])
    assert values["Summary"][f"E{rows_in(values['Summary'])[name]}"] == "the peers were not handed over" and isinstance(values["Valuation"][f"E{rows_in(values['Valuation'])[name]}"], float)


def test_summary_says_when_one_changed_case_puts_base_above_bull(writes: None, quick: dict[str, Any]) -> None:
    def said(values: dict[str, Any], kept: dict[str, Any] | None = None) -> str:
        found, _formulas, _names = read(file_of({"company": "Forge", "request": {**quick, "values": values}, "kept": kept})[0])
        return str(found["Summary"].get("A9" if kept else "A7") or "").strip()

    assert said({}) == ""
    assert said({"base": {"growth": "40"}}) == "Base is above Bull: you changed one case only."
    assert said({"bear": {"growth": "40"}}) == "Bear is above Base: you changed one case only."
    assert said({"shared": {"risk_free": "4"}, "base": {"growth": "40"}}) == "Base is above Bull: you changed one case only."
    assert said({"shared": {"equity_weight": "90"}, "base": {"growth": "40"}}) == "Base is above Bull: you changed one case only."
    assert said({"base": {"growth": "40"}, "bear": {"margin": "5"}}) == "Base is above Bull."  # two cases: not "one case only"
    mine = {**quick, "values": {"base": {"growth": "40"}}}
    assert said(mine["values"], kept_of(answer(mine))) == "Base is above Bull: you changed one case only."
    assert said({}, kept_of(moved(answer(quick), base="9,999.00"))) == "Base is above Bull."


def test_a_row_the_file_has_no_cells_for_is_refused_and_named(writes: None, quick: dict[str, Any], monkeypatch: pytest.MonkeyPatch) -> None:
    multiples = methods.multiples_sheet
    monkeypatch.setattr(methods, "multiples_sheet", lambda *given: {rid: cells for rid, cells in multiples(*given).items() if rid != "peers_ev_to_ebit"})
    with pytest.raises(NoValue, match="EV/EBIT of peers.*for which the site has a value"):
        file_of({"company": "Forge", "request": quick, "kept": None})


def test_no_text_from_outside_becomes_a_formula_or_a_link(writes: None, request_: dict[str, Any]) -> None:
    for name in ('=HYPERLINK("http://x.test")', "@SUM(A1)", "http://x.test", "-1+1"):
        asked = deepcopy(request_)
        asked["peers"]["peers"][0]["name"] = name
        file = file_of({"company": name, "request": asked, "kept": None})[0]
        values, formulas, names = read(file)
        assert values["Cover"]["B4"] == name and name in values["Multiples"].values()
        assert not [one for sheet in formulas.values() for one in sheet.values() if "x.test" in one or one in ("-1+1", "SUM(A1)")]
        assert not [one for one in names if one.endswith(".rels") and b"x.test" in zipfile.ZipFile(io.BytesIO(file)).read(one)]
