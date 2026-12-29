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

from ingest.research import check, extract, fetch, reader, roles, store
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
    steps = dict(re.findall(r"^        id: (\w+)\n(?:        (?:if|continue-on-error): .*\n)*        timeout-minutes: (\d+)$",
                            WORKFLOW.read_text(encoding="utf-8"), re.MULTILINE))
    opening = [name for name, tools in roles.TOOLS.items() if "open" in tools]
    assert len(opening) == 10  # six that read, three of the later rounds, the one that corrects
    for name in opening:  # and five minutes are left to a session that used all of its reading time
        assert fetch.DOWNLOAD_SECONDS + extract.PDF_SECONDS <= roles.LIMITS[name].seconds <= int(steps[name.replace("-", "_")]) * 60 - 300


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


@pytest.mark.parametrize("line", ["Argentina X", "United Kingdom x", "Hong Kong SAR -", "Republic of Korea \u2713", "Deposit insurance fund Yes",
                                  "Resolution authority n/a", "Capital adequacy ratio 12.5%", "Number of banks 14", "Article 5"])
def test_a_line_that_ends_in_a_bare_mark_is_a_line_of_cells(line: str) -> None:
    assert extract.is_cell_line(line)  # nobody can tell which column the one mark stands in


def test_a_grid_of_names_with_one_mark_each_is_marked() -> None:
    grid = ["Argentina X", "United Kingdom X", "Hong Kong SAR X", "Brazil X"]
    assert stretches(PROSE, *grid, PROSE) == ["\n".join(grid)]
    assert stretches(PROSE, "Argentina X", "United", "Kingdom X", "Brazil -", PROSE) == ["Argentina X\nUnited\nKingdom X\nBrazil -"]
    assert stretches(PROSE, *grid[:2], PROSE) == []
    # the safe side: short lines that end in a number are marked too
    assert stretches("Article 5", "Repealed.", "Article 6", "Repealed.", "Article 7", "Repealed.") == ["Article 5\nRepealed.\nArticle 6\nRepealed.\nArticle 7"]


@pytest.mark.parametrize("line", ["Argentina X2", "Brazil [X]", "Brazil (x)", "Chile \u27131", "Chile X\u00b9", "Peru X(1)", "Peru [Yes]", "Peru (n/a)3",
                                  "United Kingdom X*", "Hong Kong SAR X\u2020", "Republic of Korea {x}", "Mexico Yes2"])
def test_a_mark_with_a_footnote_figure_or_brackets_is_still_a_bare_mark(line: str) -> None:
    """D-707, L1: the mark's letters are judged without what stands around them that is no letter."""
    assert extract.is_cell_line(line)


def test_a_grid_of_marks_with_footnotes_or_brackets_is_marked() -> None:
    grid = ["Argentina X2", "Brazil [X]", "United Kingdom (x)", "Chile \u27131"]
    assert stretches(PROSE, *grid, PROSE) == ["\n".join(grid)]
    # such a row at a stretch's edge belongs to it
    assert stretches(PROSE, "Argentina X2", *GRID, "Brazil [X]", PROSE) == ["\n".join(["Argentina X2", *GRID, "Brazil [X]"])]


@pytest.mark.parametrize("line", ["Brazil P", "The Bank may act under Plan B", "See Annex A", "The fund is described in box X2a",
                                  "The Bank acts [see the note]", "France Statute All banks Annual ACPR and SRB"])
def test_a_last_word_that_is_no_mark_makes_no_line_of_cells(line: str) -> None:
    assert not extract.is_cell_line(line)  # one capital letter is no mark: "Annex A" is ordinary prose


def test_past_the_cap_the_last_stretch_runs_to_the_end_of_the_text() -> None:
    lines = [*GRID, PROSE, PROSE, PROSE, *GRID, PROSE, PROSE, PROSE, *GRID, PROSE]
    text = "\n".join(lines)
    assert len(extract.table_stretches(text)) == 3
    first, last = extract.table_stretches(text, most=2)
    assert text[first[0]:first[1]] == "\n".join(GRID)
    assert text[last[0]:last[1]] == "\n".join(lines[6:])  # nothing behind the cap is left unmarked
    assert extract.table_stretches(text, most=3) == extract.table_stretches(text)


@pytest.mark.parametrize("line", [PROSE, "Repealed.", "23", "Table of powers", "X",
                                  "1. The Bank supervises commercial banks.", "France Statute All banks Annual ACPR and SRB",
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


def test_rows_of_words_are_no_table() -> None:
    assert stretches("Article 5.", "Repealed", "Article 6. Fees", "Repealed", "Chapter Two", "Repealed") == []
    assert stretches(*["France Statute All banks Annual ACPR and SRB"] * 4) == []  # legible, and not caught
    assert len(stretches(*["France Statute All banks Annual ACPR and SRB Yes"] * 4)) == 1  # ends in a mark: the safe side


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


# ── a heading inside a table stretch names no article ──────────────────────────────────────────────────────────────
Q_AFTER = "The Bank may withdraw the licence of a bank that breaches this law."


def article_stands(law: str, article: str, start: int = 0) -> bool:
    """The article field of a row whose clear quote stands after the grid of `law`, read from `start` on."""
    tables = tuple((x, y) for x, y in extract.table_stretches(law))
    assert tables
    rec = a.record()
    documents = {**rec.documents, 5: check.Document(5, "https://law.example/5", "Law", "official", len(law), "en", None, tables)}
    record = check.Record(documents, [*rec.parts, check.Part("law", 5, start, law[start:], start == 0, True)], ())
    s = a.statement("p3", "The Bank may withdraw a licence.", 5, Q_AFTER, row=a.row(article=article))
    found = check.check_reading(a.answers(s), record, a.OVERVIEW)
    assert check.TABLE_QUOTE not in " ".join(found.problems)  # the quote itself is clear
    return found.statements[0]["id"] == "s1" and found.statements[0]["row"]["article"] == article


@pytest.mark.parametrize("row", ["Article 5 X", "Article 5 X X", "Article 5. Fees 3", "Article 5 Withdrawal Yes", "Article 5 Withdrawal of a licence"])
def test_a_grid_row_that_begins_as_a_heading_names_no_article(row: str) -> None:
    """D-707, L2: "Article 5 X" in a grid is a row of cells, not the heading of the clear text after the grid."""
    law = "\n".join(["Article 9. Tasks", "The Bank supervises banks.", "Argentina X X", row, "Brazil X X", "Chile X X", Q_AFTER, ""])
    assert not article_stands(law, "Article 5")
    assert article_stands(law, "Article 9")  # the nearest heading outside the grid
    # the same when the part begins inside a word, so that its first token is dropped
    assert not article_stands(law, "Article 5", start=3) and not article_stands(law, "5", start=3)


def test_a_heading_alone_on_its_line_inside_a_stretch_still_names_its_article() -> None:
    law = "\n".join(["Article 4. Tasks", "The Bank supervises banks.", "Article 5", "Repealed.", "Article 6", "Repealed.", "Article 7", Q_AFTER, ""])
    [[start, end]] = extract.table_stretches(law)
    assert law[start:end].startswith("Article 5") and law[start:end].endswith("Article 7")  # the three plain lines are a stretch
    assert article_stands(law, "Article 7") and not article_stands(law, "Article 6") and not article_stands(law, "Article 4")
    assert article_stands(law, "Article 7", start=3)
    dotted = law.replace("Article 7\n", "Article 7.\n")
    assert article_stands(dotted, "Article 7")


def test_a_heading_outside_every_stretch_is_untouched_in_a_document_with_tables() -> None:
    law = "\n".join(["Argentina X X", "Brazil X X", "Chile X X", PROSE, PROSE, PROSE, "Article 5. Fees 3", Q_AFTER, ""])
    assert article_stands(law, "Article 5")


def test_an_article_of_two_digits_that_stands_only_in_a_grid_was_stopped_already() -> None:
    law = "\n".join(["Article 9. Tasks", "The Bank supervises banks.", "Argentina X X", "Article 23 X", "Brazil X X", Q_AFTER, ""])
    assert not article_stands(law, "Article 23")  # 23 is no number read outside the table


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
    assert judged({**good, "refused": [f"https://bank.gov.uz/{n}" for n in range(check.MAX_REFUSED + 1)]}).reason == "check_fault"
    many = judged({**good, "refused": [f"https://bank.gov.uz/{n}" for n in range(check.MAX_REFUSED)], "refused_more": 7})
    assert many.status == "ok" and any(s == "7 more addresses refused and are not listed here." for p in many.body["parts"] if p["id"] == "p14" for s in p["sentences"])
    for bad in (-1, True, "7", None, 1.0, store.MAX_REFUSED_MORE + 1):
        assert judged({**good, "refused_more": bad}).reason == "check_fault"
    assert judged({k: v for k, v in good.items() if k != "refused_more"}).reason == "check_fault"
    assert judged({k: v for k, v in good.items() if k != "refused"}).reason == "check_fault"

    def with_tables(tables: object) -> dict:
        return {**good, "documents": [{**d, "tables": tables} if d["number"] == 1 else d for d in good["documents"]]}

    assert judged(with_tables([[0, 10]])).status == "ok"
    for bad in ([[10, 0]], [[-1, 5]], [[0, 10**9]], [["0", "5"]], [[0, 5, 9]], "x", [[0, 5]] * (store.MAX_TABLES + 1), [[0, True]]):
        assert judged(with_tables(bad)).reason == "check_fault"
    assert judged({**good, "documents": [{k: v for k, v in d.items() if k != "tables"} for d in good["documents"]]}).reason == "check_fault"


def test_store_cleans_a_title_before_it_stands_in_a_sentence() -> None:
    from tests.test_research_jobs import judged, result_of

    good = result_of()
    hostile = "Law\u202e on\x07 Banks\u200b\x1b[31m"
    row = judged({**good, "documents": [{**d, "title": hostile, "tables": [[0, 10]]} if d["number"] == 1 else d for d in good["documents"]]})
    assert row.status == "ok"
    [said] = [s for p in row.body["parts"] if p["id"] == "p14" for s in p["sentences"] if "table" in s]
    assert "Law on Banks[31m — https://bank.gov.uz/1" in said
    stored = str(row.body) + str(row.documents)
    assert not any(c in stored for c in "\u202e\x07\u200b\x1b")


def test_many_refusals_are_cut_and_counted_and_hide_no_other_sentence(folder: Path) -> None:
    web = Web(folder, {"bank.gov.uz/law": pdf_page([PROSE, *GRID, PROSE])})
    web.open(LAW)
    record = reader.Record(folder)
    record.refusals += [{"number": n, "asked": f"https://fca.org.uk/{n}", "address": f"https://fca.org.uk/{n}", "why": "terms", "status": None}
                        for n in range(1, check.MAX_REFUSED + 31)]
    record.save()
    checked = reader.checked(folder)
    assert len(checked.refused) == check.MAX_REFUSED and checked.refused_more == 30
    assert checked.refused[0] == "https://fca.org.uk/1"

    rec = a.record()
    documents = {**rec.documents, 3: check.Document(3, "https://fund.example/3", "Document 3", "international", len(a.ASSESSMENT), "en", None, ((10, 60),))}
    refused = tuple(f"https://fca.org.uk/{n}" for n in range(check.MAX_REFUSED))
    said = sentences(check.Record(documents, rec.parts, ("https://bank.example/scan.pdf",), refused, 30))
    kinds = ["read" if "read at" in s else "scan" if s.startswith("Could not") else "table" if s.startswith("A table") else
             "more" if "more addresses" in s else "refused" for s in said]
    # what the page may cut (it shows 100 sentences of a part) is the list of refused addresses, never another sentence
    assert kinds == ["table", "more", "scan", *["refused"] * check.MAX_REFUSED]  # D-707, L3: the table and the count first
    assert said[1] == "30 more addresses refused and are not listed here."
    assert "30" in sentences(check.Record(documents, rec.parts, (), refused, 30), "ka")[1]
    read_instead = sentences(check.Record({**documents, 1: check.Document(1, "https://law.example/1", "Document 1", "official", len(a.LAW), "en", "https://bank.example/1")},
                                          rec.parts, (), refused))
    assert read_instead[0].startswith("A table") and "read at" in read_instead[1] and len(read_instead) == 2 + check.MAX_REFUSED


def test_a_part_of_more_than_100_sentences_keeps_the_tables_and_the_count_before_the_cut() -> None:
    """D-707, L3: the page shows 100 sentences of a part (web/lib/research.ts). With 60 "not found" sentences before
    them, the table sentences and the count of further refusals fell behind the cut."""
    rec = a.record()
    documents = {**rec.documents,
                 1: check.Document(1, "https://law.example/1", "Document 1", "official", len(a.LAW), "en", "https://bank.example/1"),
                 2: check.Document(2, "https://lex.example/2", "Document 2", "official", len(a.RUSSIAN), "ru", None, ((0, 5),)),
                 3: check.Document(3, "https://fund.example/3", "Document 3", "international", len(a.ASSESSMENT), "en", None, ((10, 60),))}
    refused = tuple(f"https://fca.org.uk/{n}" for n in range(check.MAX_REFUSED))
    record = check.Record(documents, rec.parts, ("https://bank.example/scan.pdf",), refused, 30)
    given = a.answers(a.power())
    for session, answer in given.items():
        answer["not_found"] = [f"Topic {n} of the {session} session" for n in range(20)]
    said = next(p["sentences"] for p in check.body(check.check_reading(given, record, check.Request("overview", "en")), record)["parts"] if p["id"] == "p14")
    kinds = ["read" if "read at" in s else "scan" if s.startswith("Could not") else "table" if s.startswith("A table") else
             "more" if "more addresses" in s else "refused" if s.startswith("Found, but") else "not found" for s in said]
    assert len(said) == 2 + 1 + 1 + 1 + 60 + check.MAX_REFUSED > 100
    assert kinds == ["table", "table", "more", "scan", "read", *["not found"] * 60, *["refused"] * check.MAX_REFUSED]
    shown = kinds[:100]  # what the page shows
    assert shown.count("table") == 2 and "more" in shown and shown.count("not found") == 60
    assert set(kinds[100:]) == {"refused"}  # only listed addresses are cut, and their count stands above


def test_a_date_that_stands_only_in_a_table_stretch_is_no_date_read() -> None:
    rec = a.record()
    year = a.ASSESSMENT.index("September 2012")
    line = a.ASSESSMENT.rindex("\n", 0, year) + 1
    end = a.ASSESSMENT.index("\n", year)
    clear = check._Read(rec, "assessments")
    assert clear.holds(3, "September 2012") and clear.holds(3, "June 2018")
    marked = check.Record({**rec.documents, 3: check.Document(3, "https://fund.example/3", "Document 3", "international", len(a.ASSESSMENT), "en", None, ((line, end),))},
                          rec.parts, ())
    read = check._Read(marked, "assessments")
    assert not read.holds(3, "September 2012") and read.holds(3, "June 2018")
    found = check.check_reading(a.answers(assessments=(a.grade(),)), marked, a.OVERVIEW)
    assert "s22: grade" in found.problems and check.check_reading(a.answers(assessments=(a.grade(),)), rec, a.OVERVIEW).problems == []


def test_which_documents_tables_were_handed_over_whatever_their_order() -> None:
    document = check.Document(1, "https://law.example/1", "Document 1", "official", 1_000, "en", None, ((500, 600), (100, 200), (150, 900), (950, 960)))
    def handed(start: int, length: int, number: int = 1) -> bool:
        return check._tables_handed_over({1: document}, [check.Part("law", number, start, "x" * length)]) == {1}

    assert handed(0, 101) and handed(899, 5) and handed(955, 1) and handed(0, 1_000) and handed(700, 10)
    assert not handed(0, 100) and not handed(900, 50) and not handed(960, 40) and not handed(120, 20, number=2)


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
