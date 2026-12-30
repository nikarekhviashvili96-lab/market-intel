"""Spreadsheets for the readers (the owner's order of 2026-12-30, point 3): registers and statistics often stand in one. An
.xlsx and a CSV file become lines a session can search and quote; what is hidden is left out and said; what could do harm is
refused before anything is unpacked. The files are made here, with the standard library, about a country that does not exist."""

from __future__ import annotations

import io
import json
import subprocess
import zipfile
from pathlib import Path
from typing import Any

import httpx
import pytest

from ingest.research import extract, fetch, reader, roles, rounds, sheets
from tests.research_web import Web, page
from tests.test_research_rounds import folder, said, statement, write  # noqa: F401 — `folder` is a fixture

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
MAIN = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
RELS = 'xmlns="http://schemas.openxmlformats.org/package/2006/relationships"'
KIND = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet"
STYLES = f'<styleSheet {MAIN}><numFmts><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="10"/><xf numFmtId="22"/></cellXfs></styleSheet>'


def cell(at: str, value: Any, style: int = 0, formula: str | None = None) -> str:
    counted = f"<f>{formula}</f>" if formula else ""
    if isinstance(value, str):
        return f'<c r="{at}" t="inlineStr"><is><t>{value}</t></is></c>' if not formula else f'<c r="{at}" t="str">{counted}<v>{value}</v></c>'
    return f'<c r="{at}" s="{style}">{counted}<v>{value}</v></c>'


def rows(*given: list[Any], hidden: tuple[int, ...] = (), first: int = 1) -> str:
    """Rows of cells: a value, or (value, style)."""
    made = []
    for n, values in enumerate(given, first):
        cells = "".join(cell(f"{chr(65 + i)}{n}", *(v if isinstance(v, tuple) else (v,))) for i, v in enumerate(values) if v is not None)
        made.append(f'<row r="{n}"{" hidden=" + chr(34) + "1" + chr(34) if n in hidden else ""}>{cells}</row>')
    return "".join(made)


def book(*sheets_: tuple[str, str] | tuple[str, str, str], columns: str = "", after: str = "", more: dict[str, bytes] | None = None, drop: tuple[str, ...] = ()) -> bytes:
    """A workbook of sheets (name, rows[, state])."""
    listed = "".join(f'<sheet name="{s[0]}" sheetId="{n}" r:id="r{n}"{f" state={chr(34)}{s[2]}{chr(34)}" if len(s) > 2 else ""}/>' for n, s in enumerate(sheets_, 1))
    parts = {
        "[Content_Types].xml": b"<Types/>", "xl/workbook.xml": f"<workbook {MAIN}><workbookPr/><sheets>{listed}</sheets></workbook>".encode(),
        "xl/_rels/workbook.xml.rels": f'<Relationships {RELS}>{"".join(f"<Relationship Id={chr(34)}r{n}{chr(34)} Type={chr(34)}{KIND}{chr(34)} Target={chr(34)}worksheets/sheet{n}.xml{chr(34)}/>" for n in range(1, len(sheets_) + 1))}</Relationships>'.encode(),
        "xl/styles.xml": STYLES.encode(),
        **{f"xl/worksheets/sheet{n}.xml": f"<worksheet {MAIN}>{columns}<sheetData>{s[1]}</sheetData>{after}</worksheet>".encode() for n, s in enumerate(sheets_, 1)}, **(more or {})}
    kept = io.BytesIO()
    with zipfile.ZipFile(kept, "w", zipfile.ZIP_DEFLATED) as made:
        for name, content in parts.items():
            if name not in drop:
                made.writestr(name, content)
    return kept.getvalue()


REGISTER = book(("Register", rows(["No", "Company", "Licence", "Granted", "Share"], *([n, f"Firm {n}", f"L-{100 + n}", (45658 + n, 1), (0.125, 2)] for n in range(1, 39)))))


def lines(data: bytes, kind: str = "xlsx", charset: str | None = None) -> list[str]:
    found = extract.take_apart(data, kind, charset)
    assert "reason" not in found, found
    return found["text"].split("\n")


def test_a_row_says_what_it_is_and_the_rows_are_counted_by_code() -> None:
    said_ = lines(REGISTER)
    assert said_[0] == "Sheet: Register" and said_[1] == "Sheet: Register. Columns: No | Company | Licence | Granted | Share"
    assert said_[2] == 'Sheet: Register, rows counted by code: 38 filled rows under the heading "No"'
    assert said_[3] == "No: 1 | Company: Firm 1 | Licence: L-101 | Granted: 2025-01-02 | Share: 12.5%"
    assert said_.count(said_[1]) == 2, "the headings stand again every 25 rows"


def test_the_reader_opens_finds_and_reads_it(folder: Path) -> None:  # noqa: F811
    web = Web(folder, {"bank.example/register.xlsx": httpx.Response(200, content=REGISTER, headers={"Content-Type": XLSX})})
    opened = web.open("https://bank.example/register.xlsx", session="reading-1")
    assert opened["kind"] == "xlsx" and "not_read" not in opened
    tools = web.reader("reading-1")
    found = json.dumps(tools.find(opened["document"], "Firm 37"))
    assert "Licence: L-137" in found and "Granted" in found
    assert "Sheet: Register" in json.dumps(tools.outline(opened["document"]))


def test_a_statement_may_rest_on_a_row_of_it_and_hold_its_figure(folder: Path) -> None:  # noqa: F811
    """From the file to the checked statement: the count of a register, with its unit in the heading beside it."""
    web = Web(folder, {"bank.example/register.xlsx": httpx.Response(200, content=REGISTER, headers={"Content-Type": XLSX})})
    number = web.open("https://bank.example/register.xlsx", session="reading-1")["document"]
    tools = web.reader("reading-1")
    tools.read(number, 0)
    row = "Sheet: Register, rows counted by code: 38 filled rows under the heading"
    counted = statement("q1", "The register lists 38 rows of companies.", number, row, figure={"value": "38 filled rows", "date": None, "applies": "now"})
    write(folder, "reading-1", said(counted, statement("q1", "The register lists 39 rows of companies.", number, row)))
    got = rounds.found_so_far(folder)
    [kept] = [s for s in got.statements if s["quotes"][0]["document"] == number]
    assert kept["text"] == counted["text"] and kept["figure"]["value"] == "38 filled rows" and got.rules["numbers"] == 1


def test_a_formula_counts_by_its_stored_value_and_dates_are_dates() -> None:
    data = book(("Sums", '<row r="1">' + cell("A1", "What") + cell("B1", "Sum") + cell("C1", "Day") + '</row><row r="2">' + cell("A2", "Total") + cell("B2", 0.30000000000000004, formula="A9+7")
                 + cell("C2", 45658.5, 3) + '</row><row r="3">' + cell("A3", "None yet") + '<c r="B3"><f>B2*2</f></c>' + cell("C3", 60, 1) + "</row>"))
    said_ = lines(data)
    assert "What: Total | Sum: 0.3 | Day: 2025-01-01 12:00" in said_ and "What: None yet | Day: 1900-02-28" in said_ and not any("A9" in x or "B2" in x for x in said_)


def test_what_the_file_hides_is_left_out_and_said() -> None:
    data = book(("Open", rows(["Bank", "Assets", "Note"], ["One", 5, "SECRET"], ["SECRET", 6, "x"], ["Two", 7, "y"], hidden=(3,))), ("Kept back", rows(["SECRET"]), "hidden"), ("Deeper", rows(["SECRET"]), "veryHidden"),
                columns='<cols><col min="3" max="3" hidden="1"/></cols>')
    text = "\n".join(lines(data))
    assert "SECRET" not in text and "Left out because the file hides them: 2 sheets." in text
    assert "Sheet: Open (left out because the file hides them: 1 row and 1 column)" in text and "2 filled rows" in text and "Bank: Two | Assets: 7" in text


def test_a_heading_over_two_rows_and_a_second_table() -> None:
    data = book(("Capital", rows(["Bank", "2025", None], [None, "Assets, million", "Ratio"], ["One", 500, (0.18, 2)]) + rows(["City", "Offices"], ["North", 4], first=6)), after='<mergeCells count="1"><mergeCell ref="B1:C1"/></mergeCells>')
    said_ = lines(data)
    assert "Bank: One | 2025, Assets, million: 500 | 2025, Ratio: 18%" in said_ and "City: North | Offices: 4" in said_


@pytest.mark.parametrize(("text", "line"), [
    ("Company;Licence\nFirm A;L-1\nFirm B;L-2\n", "Company: Firm A | Licence: L-1"), ('Company,Capital\n"Firm, A","1,500"\n', "Company: Firm, A | Capital: 1,500"), ("Company\tLicence\nFirm A\tL-1\n", "Company: Firm A | Licence: L-1")])
def test_a_csv_file(text: str, line: str) -> None:
    assert line in lines(text.encode(), "csv") and line in lines(text.encode("utf-16"), "csv")


def test_hidden_characters_go_and_a_line_end_in_a_cell_makes_no_line() -> None:
    said_ = lines(book(("A", rows(["Bank", "Size"], ["One\u200b\nTwo", 5]))))
    assert "Bank: One Two | Size: 5" in said_


REAL = Path(__file__).parent / "fixtures" / "georgia" / "geostat_labour_force.xlsx"  # a statistics office's own file, as published


def test_a_real_table_of_a_statistics_office() -> None:
    said_ = lines(REAL.read_bytes())
    assert "Thousand persons" in said_ and any(x.startswith("Labour force | 1998: 1972.77406103 | 1999: 1939.29240082") for x in said_)


def test_a_damaged_file_says_that_it_is_damaged() -> None:
    whole, reasons = REAL.read_bytes(), set()
    for at in range(200, len(whole), len(whole) // 60):
        broken = bytearray(whole)
        broken[at:at + 8] = b"\xff\x00\xff\x00\xff\x00\xff\x00"
        reasons.add(extract.take_apart(bytes(broken), "xlsx", None).get("reason", "read"))
    assert "sheet_broken" in reasons and "error" not in reasons, reasons


# ── what is refused, before it is unpacked ─────────────────────────────────────────────────────────────────────────
def named_big(size: int) -> bytes:
    """A workbook whose directory says that one part is so large: nothing may be unpacked to find out."""
    data = bytearray(book(("A", rows(["a", "b"], [1, 2]))))
    at = data.rfind(b"PK\x01\x02")
    data[at + 24:at + 28] = size.to_bytes(4, "little")
    return bytes(data)


def locked(data: bytes) -> bytes:
    made = bytearray(data)
    at = made.find(b"PK\x01\x02")
    made[at + 8] |= 1
    return bytes(made)


ENTITY = f'<!DOCTYPE x [<!ENTITY a "SECRET">]><worksheet {MAIN}><sheetData><row r="1"><c r="A1" t="str"><v>&a;</v></c></row></sheetData></worksheet>'.encode()
PLAIN = ("A", rows(["a", "b"], [1, 2]))
OLE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"\x00" * 600


@pytest.mark.parametrize(("data", "why"), [
    (OLE, "sheet_old"), (OLE + "EncryptedPackage".encode("utf-16-le"), "sheet_locked"), (locked(book(PLAIN)), "sheet_locked"), (book(PLAIN, more={"xl/vbaProject.bin": b"x"}), "sheet_macros"),
    (book(PLAIN, more={"xl/worksheets/sheet1.xml": ENTITY}), "sheet_broken"), (book(PLAIN, more={"xl/worksheets/sheet1.xml": b"<worksheet><sheetData>"}), "sheet_broken"),
    (named_big(400_000_000), "sheet_large"), (b"PK\x03\x04 no zip", "sheet_broken"), (book(PLAIN, drop=("xl/worksheets/sheet1.xml",)), "sheet_broken"), (book(PLAIN, drop=("xl/workbook.xml",)), "type"),
    (book(PLAIN, more={"xl/_rels/workbook.xml.rels": f'<Relationships {RELS}><Relationship Id="r1" Type="{KIND}" Target="../docProps/a.xml"/></Relationships>'.encode(), "docProps/a.xml": b"<a/>"}), "sheet_broken")])
def test_what_is_refused_and_why_the_session_is_told(folder: Path, data: bytes, why: str) -> None:  # noqa: F811
    assert extract.take_apart(data, "xlsx", None) == {"reason": why}
    web = Web(folder, {"bank.example/a.xlsx": httpx.Response(200, content=data, headers={"Content-Type": XLSX})})
    for _ in range(2):  # the second time from the record
        assert web.open("https://bank.example/a.xlsx", session="reading-1") == {"not_read": reader.WHY[why]}


def test_a_bomb_is_stopped_while_it_unpacks_too(monkeypatch: pytest.MonkeyPatch) -> None:
    """A directory may lie about a part's size: what comes out is counted against the same limit."""
    monkeypatch.setattr(sheets, "MAX_UNPACKED", 5_000)
    with pytest.raises(sheets.NotRead, match="sheet_large"):
        sheets.workbook(book(("A", rows(*(["word" * 20] for _ in range(200))))))
    monkeypatch.setattr(sheets, "MAX_UNPACKED", 300_000_000)
    monkeypatch.setattr(sheets, "MAX_PARTS", 3)
    with pytest.raises(sheets.NotRead, match="sheet_large"):
        sheets.workbook(book(PLAIN))
    monkeypatch.setattr(sheets, "MAX_PARTS", 5_000)
    monkeypatch.setattr(sheets, "MAX_CELLS", 3)
    with pytest.raises(sheets.NotRead, match="sheet_large"):
        sheets.workbook(book(PLAIN))


@pytest.mark.parametrize(("content_type", "content", "address", "kind"), [
    (XLSX, REGISTER, "a", "xlsx"), ("application/octet-stream", REGISTER, "a", "xlsx"), ("", REGISTER, "a", "xlsx"), ("application/vnd.ms-excel", REGISTER, "a", "xlsx"),
    ("text/csv", b"a;b\n1;2\n", "a", "csv"), ("text/plain", b"a;b\n1;2\n", "list.csv", "csv"), ("text/plain", b"a;b\n1;2\n", "a", "text"), ("application/vnd.ms-excel", b"a;b\n1;2\n", "list.csv", "csv"),
    ("application/pdf", REGISTER, "a", None), ("text/html", REGISTER, "a", None), ("application/zip", REGISTER, "a", None), (XLSX, b"<html>", "a", None), ("text/csv", b"a\x00b", "a", None)])
def test_which_answers_are_spreadsheets(folder: Path, content_type: str, content: bytes, address: str, kind: str | None) -> None:  # noqa: F811
    web = Web(folder, {f"bank.example/{address}": httpx.Response(200, content=content, headers={"Content-Type": content_type})})
    assert web.open(f"https://bank.example/{address}", session="reading-1").get("kind") == kind


def test_a_spreadsheet_is_read_in_a_process_of_its_own_within_its_time(monkeypatch: pytest.MonkeyPatch) -> None:
    given: dict[str, Any] = {}
    start = subprocess.Popen
    monkeypatch.setattr(extract.subprocess, "Popen", lambda *a, **k: given.update(k) or start(*a, **k))
    assert "Licence: L-101" in extract.extract(REGISTER, "xlsx", None, 60)["text"] and set(given["env"]) <= {"SYSTEMROOT", "PATH", "LD_LIBRARY_PATH"}
    with pytest.raises(extract.NoText, match="sheet_old"):
        extract.extract(OLE, "xlsx", None, 60)
    assert extract.seconds_for("xlsx") == extract.seconds_for("csv") == 120
    opening = [limits.seconds for name, limits in roles.LIMITS.items() if "open" in roles.TOOLS[name]]
    assert fetch.DOWNLOAD_SECONDS + extract.SHEET_SECONDS <= min(opening)


def test_the_sites_rules_hold_for_a_spreadsheet_as_for_a_page(folder: Path) -> None:  # noqa: F811
    web = Web(folder, {"bank.example/robots.txt": page("User-agent: *\nDisallow: /"), "bank.example/a.xlsx": httpx.Response(200, content=REGISTER, headers={"Content-Type": XLSX})})
    assert "kind" not in web.open("https://bank.example/a.xlsx", session="reading-1")
