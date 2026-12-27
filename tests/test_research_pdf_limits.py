"""PLAN-0016, the owner's order of 2026-12-27 (D-696): a PDF gets 300 seconds within the session's own time; a table of
a PDF that cannot be vouched for is never quoted, and the report names its document; a document its site refuses is
named as found but not readable, and no refusal is gone around. No test touches the network, and no real PDF is read:
the PDFs are made here (tests/research_web.py), and the table rule is also tried on page texts written by hand, because
a grid as a real PDF lays it out cannot be made with pypdf alone."""

from __future__ import annotations

import re
from pathlib import Path

import httpx
import pytest

from ingest.research import check, extract, fetch, reader, store
from tests import research_answers as a
from tests.research_web import Web, page, pdf_page

LAW = "https://bank.gov.uz/law"
REPORT = "https://bank.gov.uz/report.pdf"
PROSE = "The resolution authority may transfer the shares of a failing bank to a bridge bank."
GRID = ["Argentina X X X", "Australia X X X X", "Brazil X X"]
WORKFLOW = Path(__file__).resolve().parents[1] / ".github" / "workflows" / "research.yml"


@pytest.fixture()
def folder(tmp_path: Path) -> Path:
    return tmp_path


def opened(folder: Path, answer: httpx.Response, address: str = REPORT) -> reader.Reader:
    web = Web(folder, {address.removeprefix("https://"): answer})
    reading = web.reader("law")
    reading.shown.add([address])
    assert reading.open(address)["document"] == 1
    return reading


# ── 300 seconds, within the session's own time ─────────────────────────────────────────────────────────────────────
def test_a_pdf_gets_300_seconds_and_every_limit_above_it_is_larger() -> None:
    assert (extract.PDF_SECONDS, extract.HTML_SECONDS) == (300, 30)
    assert extract.seconds_for("pdf") == 300
    # one `open`: the download and the reading together fit in one session's time, and that in a reading step's
    assert fetch.DOWNLOAD_SECONDS + extract.PDF_SECONDS <= fetch.SESSION_SECONDS == 720
    steps = re.findall(r"^        timeout-minutes: (\d+)$", WORKFLOW.read_text(encoding="utf-8"), re.MULTILINE)
    assert steps.count("30") == 3 and 30 * 60 >= fetch.SESSION_SECONDS


def test_a_pdf_never_gets_more_than_the_session_has_left(folder: Path) -> None:
    web = Web(folder, {"bank.gov.uz/report.pdf": pdf_page([PROSE]), "bank.gov.uz/2.pdf": pdf_page([PROSE])})
    assert "document" in web.open(REPORT)
    assert web.allowed_seconds == [300]
    reading = web.reader()
    reading.shown.add(["https://bank.gov.uz/2.pdf"])
    reading._used["seconds"] = fetch.SESSION_SECONDS - 50
    seen: list[float] = []

    def slow(data: bytes, kind: str, charset: str | None, seconds: float) -> dict:
        seen.append(seconds)
        web.now += seconds  # it would have read on; the process is stopped at the time it was given
        raise extract.TimeOver("time")

    reading._extract = slow
    assert reading.open("https://bank.gov.uz/2.pdf") == {"limit": reader.WHY["limit"]}
    assert seen == [50]
    record = reader.Record(folder)
    assert [d["address"] for d in record.documents] == [REPORT]  # not read, and not kept as if it were
    assert record.session("law")["seconds"] >= fetch.SESSION_SECONDS
    assert web.open(REPORT.replace("report", "3")) == {"limit": reader.WHY["limit"]}  # the session's time is over


def test_a_pdf_that_takes_its_whole_300_seconds_is_named_as_not_read(folder: Path) -> None:
    web = Web(folder, {"bank.gov.uz/report.pdf": pdf_page([PROSE])})
    reading = web.reader()
    reading.shown.add([REPORT])

    def slow(data: bytes, kind: str, charset: str | None, seconds: float) -> dict:
        assert seconds == 300
        web.now += seconds
        raise extract.TimeOver("time")

    reading._extract = slow
    assert reading.open(REPORT) == {"not_read": reader.WHY["unreadable"]}
    assert reader.checked(folder).unreadable == (REPORT,)


# ── the rule for a table stretch ───────────────────────────────────────────────────────────────────────────────────
def stretches(*lines: str) -> list[str]:
    text = "\n".join(lines)
    return [text[start:end] for start, end in extract.table_stretches(text)]


@pytest.mark.parametrize("line", ["Argentina X X X", "12.5 13.1 14.0 9.9", "Tier 1 capital 12.5% 13.1% 14.0%", "25 April 2024",
                                  "Hong Kong 5 X - X", "1. Introduction ........ 5", "Yes No n/a", "2019 2020"])
def test_a_line_of_cells(line: str) -> None:
    assert extract.is_cell_line(line)


@pytest.mark.parametrize("line", [PROSE, "Article 5", "Repealed.", "23", "Argentina X", "Table 3", "X",
                                  "1. The Bank supervises commercial banks.", "France Statute All banks Annual ACPR and SRB Yes",
                                  "In 2024 the fund held 3 per cent of covered deposits."])
def test_a_line_that_is_none(line: str) -> None:
    assert not extract.is_cell_line(line)


def test_three_lines_of_cells_are_a_table_stretch_and_two_are_not() -> None:
    assert stretches(PROSE, *GRID, PROSE) == ["\n".join(GRID)]
    assert stretches(PROSE, *GRID[:2], PROSE) == []
    assert stretches(PROSE, PROSE) == []
    assert stretches(*GRID) == ["\n".join(GRID)]


def test_lines_of_a_broken_cell_stay_inside_and_a_longer_gap_ends_the_stretch() -> None:
    broken = [GRID[0], "Hong", "Kong SAR", GRID[1], GRID[2]]
    assert stretches(PROSE, *broken, PROSE) == ["\n".join(broken)]
    assert stretches(GRID[0], GRID[1], PROSE, PROSE, PROSE, GRID[2]) == []
    far = [*GRID, PROSE, PROSE, PROSE, *GRID]
    assert stretches(*far) == ["\n".join(GRID), "\n".join(GRID)]


def test_short_articles_and_rows_of_words_are_no_table() -> None:
    assert stretches("Article 5", "Repealed.", "Article 6", "Repealed.", "Article 7", "Repealed.") == []
    assert stretches(*["France Statute All banks Annual ACPR and SRB Yes"] * 4) == []  # legible, and not caught


def test_the_stretches_of_a_real_small_pdf_and_none_of_a_page() -> None:
    made = extract.take_apart(pdf_page([PROSE, *GRID, PROSE], [PROSE]).content, "pdf", None)
    [[start, end]] = made["tables"]
    assert made["text"][start:end] == "\n".join(GRID)
    html = "<p>" + PROSE + "</p><table>" + "".join(f"<tr><td>{n}</td><td>X</td><td>X</td></tr>" for n in range(5)) + "</table>"
    assert extract.take_apart(html.encode(), "html", "utf-8")["tables"] == []  # cells parted by " | " are legible
    assert extract.take_apart("\n".join(GRID).encode(), "text", "utf-8")["tables"] == []


# ── the reader says so ─────────────────────────────────────────────────────────────────────────────────────────────
def test_the_reader_names_the_places_of_a_table_in_a_fixed_sentence(folder: Path) -> None:
    reading = opened(folder, pdf_page([PROSE, *GRID, PROSE]))
    start = len(PROSE) + 1
    end = start + len("\n".join(GRID))
    whole = reading.read(1, 0, 1_000)
    assert whole["tables"] == reader.TABLE.format(places=f"{start} to {end}")
    assert "X" not in whole["tables"] and "Argentina" not in whole["tables"]
    assert "tables" not in reading.read(1, 0, len(PROSE))
    assert "tables" not in reading.read(1, end + 1, 50)
    assert reading.find(1, "Australia")["tables"] == reader.TABLE.format(places=f"{start} to {end}")
    (folder / "x").mkdir()
    assert "tables" not in opened(folder / "x", page("<p>" + "</p><p>".join([PROSE, *GRID]) + "</p>"), LAW).read(1, 0, 1_000)


def test_a_review_is_told_too(folder: Path) -> None:
    opened(folder, pdf_page([PROSE, *GRID, PROSE]))
    assert "tables" in Web(folder, {}).reader("review").read(1, 0, 1_000)


# ── the check refuses a quotation from it ──────────────────────────────────────────────────────────────────────────
def read_whole(folder: Path) -> check._Read:
    opened(folder, pdf_page([PROSE, "The fund holds 1,250,000 lari.", *GRID, "Total 4,750,000 9 9", PROSE.replace("shares", "assets")])).read(1, 0, 2_000)
    return check._Read(reader.checked(folder), "law")


def broken(read: check._Read, text: str) -> list[str]:
    return check._quote_rules({"id": "s1", "quotes": [a.quote(1, text)]}, read)


def test_a_quotation_in_or_over_a_table_stretch_fails_its_statement(folder: Path) -> None:
    read = read_whole(folder)
    assert broken(read, PROSE) == []
    assert broken(read, PROSE.replace("shares", "assets")) == []
    assert check.TABLE_QUOTE == "quote from a table that could not be read"
    assert broken(read, "Argentina X X X Australia X X X X Brazil X X") == [check.TABLE_QUOTE]  # lies in it
    assert broken(read, "The fund holds 1,250,000 lari. Argentina X X X") == [check.TABLE_QUOTE]  # runs into it
    assert broken(read, "Total 4,750,000 9 9 The resolution authority may transfer the assets") == [check.TABLE_QUOTE]  # runs out of it


def test_a_figure_that_stands_only_in_a_table_stretch_is_no_figure_read(folder: Path) -> None:
    read = read_whole(folder)
    assert "1250000" in read.numbers([1]) or "1,250,000" in read.numbers([1])
    assert not {"4750000", "4,750,000"} & read.numbers([1])


def test_a_statement_that_quotes_a_table_is_left_out_and_counted() -> None:
    table = "Argentina X X X\nAustralia X X X X\nBrazil X X"
    text = a.LAW + table + "\n"
    rec = a.record()
    documents = {**rec.documents, 1: check.Document(1, "https://law.example/1", "Document 1", "official", len(text), "en", None,
                                                   ((len(a.LAW), len(a.LAW) + len(table)),))}
    parts = [check.Part(p.session, 1, 0, text) if p.document == 1 else p for p in rec.parts]
    record = check.Record(documents, parts, rec.unreadable)
    given = a.answers(a.statement("p2", "The table lists the powers by country.", quoted="Argentina X X X Australia X X X X Brazil X X"), a.power())
    found = check.check_reading(given, record, a.OVERVIEW)
    assert found.problems == [f"s1: {check.TABLE_QUOTE}"] and found.failed == 1
    assert all(s["id"] != "s1" for s in found.statements) and found.statements[0]["id"] == "s2"


# ── the report names both ──────────────────────────────────────────────────────────────────────────────────────────
def sentences(record: check.Record, language: str = "en") -> list[str]:
    request = check.Request("overview", language)
    stored = check.body(check.check_reading(a.answers(a.power()), record, request), record)
    return next(p["sentences"] for p in stored["parts"] if p["id"] == "p14")


def test_the_report_names_the_document_of_a_table_that_was_handed_over() -> None:
    rec = a.record()
    with_table = {**rec.documents, 3: check.Document(3, "https://fund.example/3", "Document 3", "international", len(a.ASSESSMENT), "en", None, ((10, 60),)),
                  4: check.Document(4, "https://daily.example/4", "Document 4", "press", 5_000, "en", None, ((4_000, 4_500),))}
    said = sentences(check.Record(with_table, rec.parts, ()))
    assert said == ["A table in this document could not be read and is not quoted: Document 3 — https://fund.example/3"]
    assert sentences(check.Record(rec.documents, rec.parts, ())) == []  # document 4's table was never handed to a session
    assert "Document 3 — https://fund.example/3" in sentences(check.Record(with_table, rec.parts, ()), "ka")[0]


def test_the_report_names_a_refused_document_as_found_but_not_readable() -> None:
    rec = a.record()
    said = sentences(check.Record(rec.documents, rec.parts, (), ("https://www.imf.org/report.pdf",)))
    assert said == ["Found, but not readable (its site refused): https://www.imf.org/report.pdf"]
    assert "https://www.imf.org/report.pdf" in sentences(check.Record(rec.documents, rec.parts, (), ("https://www.imf.org/report.pdf",)), "ka")[0]


def test_a_refusal_reaches_the_record_the_check_reads(folder: Path) -> None:
    web = Web(folder, {"bank.gov.uz/report.pdf": page(status=403), "bank.gov.uz/law": pdf_page([PROSE, *GRID, PROSE])})
    assert web.open(REPORT) == {"refused": 1, "why": reader.WHY["site"]}
    web.open(LAW)
    record = reader.checked(folder)
    assert record.refused == (REPORT,)
    assert record.documents[1].tables == ((len(PROSE) + 1, len(PROSE) + 1 + len("\n".join(GRID))),)


def test_store_takes_tables_and_refusals_only_in_their_plain_form() -> None:
    from tests.test_research_jobs import judged, result_of

    good = result_of()
    assert judged(good).status == "ok"
    refused = judged({**good, "refused": ["https://www.imf.org/report.pdf"]})
    assert refused.status == "ok" and any("https://www.imf.org/report.pdf" in s for p in refused.body["parts"] if p["id"] == "p14" for s in p["sentences"])
    assert judged({**good, "refused": ["javascript:alert(1)"]}).reason == "check_fault"
    assert judged({**good, "refused": [f"https://bank.gov.uz/{n}" for n in range(store.MAX_REFUSED + 1)]}).reason == "check_fault"
    assert judged({k: v for k, v in good.items() if k != "refused"}).reason == "check_fault"

    def with_tables(tables: object) -> dict:
        return {**good, "documents": [{**d, "tables": tables} if d["number"] == 1 else d for d in good["documents"]]}

    assert judged(with_tables([[0, 10]])).status == "ok"
    for bad in ([[10, 0]], [[-1, 5]], [[0, 10**9]], [["0", "5"]], [[0, 5, 9]], "x", [[0, 5]] * (store.MAX_TABLES + 1), [[0, True]]):
        assert judged(with_tables(bad)).reason == "check_fault"
    assert judged({**good, "documents": [{k: v for k, v in d.items() if k != "tables"} for d in good["documents"]]}).reason == "check_fault"


# ── no refusal is gone around ──────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("status", [401, 403, 429, 451, 503])
def test_a_refusal_is_asked_once_under_our_own_name_and_nowhere_else(folder: Path, status: int) -> None:
    web = Web(folder, {"www.imf.org/report.pdf": page(status=status)})
    address = "https://www.imf.org/report.pdf"
    for session in ("law", "sector", "assessments"):
        assert web.open(address, session=session) == {"refused": 1, "why": reader.WHY["site"]}
    assert web.all_asked == ["www.imf.org/robots.txt", "www.imf.org/report.pdf"]  # no second try, no other host, no archive
    assert {r.headers["User-Agent"] for r in web.requests} == {fetch.USER_AGENT}
    assert "market-intel" in fetch.USER_AGENT and "Mozilla" not in fetch.USER_AGENT
    for request in web.requests:
        assert set(request.headers) <= {"host", "user-agent", "accept-encoding", "connection", "accept"}
    assert web.looked_up == ["www.imf.org", "www.imf.org"]


def test_the_reader_names_no_cache_archive_or_mirror() -> None:
    for name in ("reader.py", "fetch.py", "robots.py", "hosts.py", "kept.py", "server.py"):
        code = (Path(reader.__file__).parent / name).read_text(encoding="utf-8").lower()
        for word in ("web.archive", "archive.org", "archive.ph", "webcache", "cachedview", "mozilla/", "x-forwarded-for", "referer"):
            assert word not in code, (name, word)
