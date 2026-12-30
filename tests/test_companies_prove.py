"""PLAN-0017 T0: the proof of the SEC's data. Every company, number and page here is INVENTED, in the shape we expect of the
SEC's services; the shape itself is what the real run proves. A real connection is an error (`no_network`)."""

from __future__ import annotations

import json
import re
import socket
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
import pytest

from ingest.companies import job, prove, sec, segments
from tests.test_companies_segments import CORPORATE, ITEM, ONE, TWO, fact, file

CONTACT = "Invented Reader robot@invented.example"  # nobody's
EMAIL = "robot@invented.example"
NUMBERS = {ticker: 11 * n for n, ticker in enumerate(prove.COMPANIES, 1)}  # invented: MSFT 11, WMT 22, BA 33


def figure(**more: Any) -> dict[str, Any]:
    return {"start": "2025-01-01", "end": "2025-12-31", "val": 5, "accn": "0000000011-26-000001", "fy": 2025, "fp": "FY", "form": "10-K",
            "filed": "2026-02-01", **more}


def facts(**tags: list[dict[str, Any]]) -> dict[str, Any]:
    return {"cik": 11, "entityName": "Invented", "facts": {"us-gaap": {tag: {"label": tag, "units": {"USD": rows}} for tag, rows in tags.items()}}}


WHOLE = facts(Assets=[figure(), figure(end="2024-12-31", filed="2025-02-01")], OperatingLeaseLiabilityNoncurrent=[figure()],
              OperatingLeaseCost=[figure()], OperatingLeasesRentExpenseNet=[figure(end="2017-12-31", filed="2018-02-01")],
              OperatingLeaseWeightedAverageDiscountRatePercent=[figure()], InterestExpenseNonoperating=[figure()],
              ShareBasedCompensation=[figure()], MinorityInterest=[figure()])
PAGE = {page: "<html><script>var no = 1</script>" + "".join(f"<p>{quote}</p>" for quote in quotes) for page, quotes in prove.QUOTED.items()}
PAGE["privacy"] += ("<p>Invented beginning: this <b>is considered public information</b> and may be copied or further distributed, invented end.</p>"
                    "<p>Once the rate of requests has dropped below the threshold for 10&nbsp;minutes, invented end.</p>")


def record(cik: int, *, forms: tuple[str, ...] = ("10-Q", "10-K", "10-K/A", "10-K"), **more: Any) -> dict[str, Any]:
    """The newest annual report is the second row: the first is a quarter, the third a correction, the fourth older."""
    recent = {"form": list(forms), "filingDate": ["2026-05-01", "2026-02-01", "2026-03-01", "2025-02-01"],
              "accessionNumber": [f"{cik:010d}-26-00000{n}" for n in range(4)], "primaryDocument": [f"inv-{n}.htm" for n in range(4)]}
    return {"cik": cik, "sic": "1234", "sicDescription": "Invented trade", "tickers": [], "filings": {"recent": recent | more}}


def own(cik: int, name: str = "inv-1_htm.xml", row: int = 1) -> str:
    return f"https://www.sec.gov/Archives/edgar/data/{cik}/{cik:010d}2600000{row}/{name}"


def before(cik: int, name: str = "inv-3_htm.xml") -> str:
    """The annual report before the newest: the fourth row of the record."""
    return own(cik, name, 3)


LAST, BEFORE, EARLIER = ("2025-01-01", "2025-12-31"), ("2024-01-01", "2024-12-31"), ("2023-01-01", "2023-12-31")


def a_year(cik: int, period: tuple[str, str], revenue: tuple[int, int, int], income: tuple[int, int, int, int]) -> list[str]:
    """The company, its two segments and, for the operating income, its corporate part."""
    def money(value: int, *members: tuple[str, str], tag: str = "us-gaap:Revenues") -> str:
        return fact(value, *members, tag=tag, cik=cik, period=period)

    name = "us-gaap:OperatingIncomeLoss"
    return [money(revenue[0]), money(revenue[1], ONE), money(revenue[2], TWO), money(income[0], tag=name), money(income[1], ONE, tag=name),
            money(income[2], TWO, tag=name), money(income[3], (ITEM, CORPORATE), tag=name)]


def report(cik: int, *, older: bool = False) -> bytes:
    """The newest report holds 2025 and 2024, the one before it 2024 and 2023. The operating income of 2025 does not add up: 8 + 4 - 2 is not 9."""
    if older:
        return file(*a_year(cik, BEFORE, (80, 50, 30), (7, 5, 3, -1)), *a_year(cik, EARLIER, (70, 45, 25), (5, 4, 2, -1)))
    return file(*a_year(cik, LAST, (100, 60, 40), (9, 8, 4, -2)), *a_year(cik, BEFORE, (80, 50, 30), (7, 5, 3, -1)))


@pytest.fixture(autouse=True)
def alone(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(*_: object, **__: object) -> None:
        raise AssertionError("a test tried to reach the network")

    monkeypatch.setattr(socket, "getaddrinfo", refuse)
    monkeypatch.setattr(socket.socket, "connect", refuse)
    monkeypatch.setattr(sec, "PAUSE", 0.0)  # the pace has its own tests
    monkeypatch.setenv("SEC_CONTACT", CONTACT)


def answers(**more: Any) -> dict[str, Any]:
    """Address → the answer: bytes, text, JSON or a status."""
    found: dict[str, Any] = {sec.TICKERS: {str(n): {"cik_str": cik, "ticker": ticker, "title": "Invented"} for n, (ticker, cik) in enumerate(NUMBERS.items())}}
    for cik in NUMBERS.values():
        found[sec.submissions(cik)] = record(cik)
        found[sec.company_facts(cik)] = WHOLE
    found |= {address: PAGE[page] for page, address in sec.PAGES.items()}
    found |= {own(cik): report(cik) for cik in NUMBERS.values()} | {before(cik): report(cik, older=True) for cik in NUMBERS.values()}
    return found | more


Run = Callable[[dict[str, Any]], tuple[int, str, list[str]]]


@pytest.fixture
def run(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> Run:
    def go(given: dict[str, Any]) -> tuple[int, str, list[str]]:
        asked: list[str] = []

        def handle(request: httpx.Request) -> httpx.Response:
            asked.append(str(request.url))
            answer = given[asked[-1]]
            if isinstance(answer, int):
                return httpx.Response(answer, content=iter([b"no"]))
            body = answer if isinstance(answer, bytes) else answer.encode() if isinstance(answer, str) else json.dumps(answer).encode()
            return httpx.Response(200, content=iter([body]))

        code = prove.main([str(tmp_path / "proof")], httpx.MockTransport(handle))
        out, err = capsys.readouterr()
        return code, out + err, asked

    return go


def line(out: str, question: str) -> str:
    [found] = [text for text in out.splitlines() if text.startswith((f"PROOF {question}: ", f"NOTE {question}: "))]
    return found.partition(": ")[2]


# ── the whole run ──────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_whole_proof(run: Run, tmp_path: Path) -> None:
    given = answers()
    code, out, asked = run(given)
    assert code == 0 and sorted(asked) == sorted(given)  # each address once and nothing else
    assert "NOT ANSWERED" not in out and "NOTE questions without an answer: 0" in out
    assert all(text.startswith(("PROOF ", "NOTE ")) for text in out.splitlines())
    assert line(out, "MSFT industry code") == "carried (fields sic, sicDescription)"
    assert line(out, "MSFT segments") == "not carried (0 of 9 figures)"
    assert line(out, "BA a figure's filing date") == "carried by every figure (9 of 9, field filed)"
    assert line(out, "WMT operating lease cost") == "found (in use: us-gaap:OperatingLeaseCost; no longer in use: 1)"
    assert line(out, "WMT preferred shares") == "not found"
    for name in prove.LINES:
        assert (line(out, f"MSFT {name}") == "not found") == (name == "preferred shares")
    assert line(out, "page privacy") == "3 of 3 quoted sentences found word for word"
    folder = tmp_path / "proof"
    assert len(list(folder.iterdir())) == len(asked) + 2 and f"NOTE files saved: {len(asked) - 19}\n" in out
    # last, and every company's newest report before any older one: a limit of time or size costs the oldest files
    assert asked[-20:] == [*map(own, NUMBERS.values()), *map(before, NUMBERS.values())] and "NOTE files saved for the segments: 21\n" in out
    assert json.loads((folder / "figures-MSFT.json").read_bytes()) == WHOLE  # as it came
    kept = json.loads((folder / "answers.json").read_bytes())
    assert kept["pages"]["what is public information"] == ("Invented beginning: this is considered public information and may be copied "
                                                           "or further distributed, invented end.")
    assert kept["pages"]["how access resumes after a block"].endswith("for 10 minutes, invented end.")
    assert kept["MSFT"]["operating lease cost"]["us-gaap:OperatingLeasesRentExpenseNet"] == {
        "figures": 1, "last period": "2017-12-31", "last filed": "2018-02-01", "in use": False}


def test_the_companies_are_the_ten_the_owner_named() -> None:
    assert prove.COMPANIES[:3] == ("MSFT", "WMT", "BA") and prove.COMPANIES == job.NAMED
    assert set(prove.QUOTED) == set(sec.PAGES)
    assert len(prove.LINES) == 7


# ── the segments in the newest annual report's own file ────────────────────────────────────────────────────────────
def test_the_segments_are_counted_in_the_log_and_named_in_the_file(run: Run, tmp_path: Path) -> None:
    code, out, _ = run(answers())
    assert code == 0 and re.fullmatch(r"read \(0\.0 MB; its name follows from the record\)", line(out, "MSFT annual report's data file"))
    assert line(out, "PG annual report 2's data file") == line(out, "MSFT annual report's data file")
    assert line(out, "PG annual report 3's data file") == "none (the record and the figures name 2 annual reports)"
    assert line(out, "MSFT revenue by segment") == ("found under its own name (3 years from 2 reports; to the dollar the company's total in 3, not shown in 0; "
                                                    "newest year: 2 segments, 0 other items; segments renamed: 0; reports left out: 0)")
    assert line(out, "PG operating income by segment").startswith("found under its own name (3 years from 2 reports; to the dollar the company's total in 2, "
                                                                  "not shown in 1; newest year: 2 segments, 1 other items;")
    assert "Member" not in out and "NOTE questions without an answer about the segments: 0" in out
    kept = json.loads((tmp_path / "proof" / "segments.json").read_bytes())
    assert set(kept) == set(prove.COMPANIES) and [row["report"] for row in kept["MSFT"]["reports"]] == [1, 2]
    newest = kept["MSFT"]["reports"][0]
    assert newest["number"] == "0000000011-26-000001" and newest["lines"]["revenue"] == {"name": "us-gaap:Revenues", "found under": "its own name"}
    revenue, _, income, _ = newest["years by segment"]
    assert revenue["segments"] == {"own:OneMember": "60", "own:TwoMember": "40"} and revenue["difference"] == "0" and revenue["verdict"] == "exact"
    assert income["other items"] == {CORPORATE: "-2"} and income["difference"] == "-1" and income["total"] == "9" and income["verdict"].startswith("not shown: ")
    joined = kept["MSFT"]["joined"]
    assert joined["comparable since"] == "2023-01-01" and joined["what each line is"] == {"revenue": "revenue", "operating income": "operating income"}
    assert revenue["lines under other names"] == {} and revenue["total under"] == "us-gaap:Revenues" and revenue["rounding the file states"] == "0"
    assert joined["reports joined"] == 2 and joined["reports left out"] == [] and joined["lines"]["revenue"]["names"] == ["us-gaap:Revenues"] * 2
    assert [year["to"] for year in joined["lines"]["operating income"]["years"]] == ["2025-12-31", "2024-12-31", "2023-12-31"]
    saved = {path.name for path in (tmp_path / "proof").iterdir() if path.name.startswith("segments-MSFT")}
    assert saved == {"segments-MSFT.xml", "segments-MSFT-2.xml"} and b"2023-12-31" in (tmp_path / "proof" / "segments-MSFT-2.xml").read_bytes()


def test_another_measure_of_profit_is_said_in_the_log_by_fixed_words_and_named_only_in_the_file(run: Run, tmp_path: Path) -> None:
    def profit(period: tuple[str, str], whole: int, one: int, two: int, tag: str = "inv:SegmentProfit") -> list[str]:
        rows = [fact(whole, tag="us-gaap:Revenues", period=period, cik=11), fact(whole, ONE, tag="us-gaap:Revenues", period=period, cik=11)]
        return rows + [fact(one + two, tag=tag, period=period, cik=11), fact(one, ONE, tag=tag, period=period, cik=11), fact(two, TWO, tag=tag, period=period, cik=11)]

    code, out, _ = run(answers(**{own(11): file(*profit(LAST, 9, 2, 1), *profit(BEFORE, 8, 1, 1)), before(11): file(*profit(BEFORE, 8, 1, 1), *profit(EARLIER, 7, 1, 0))}))
    assert code == 0 and line(out, "MSFT operating income by segment").startswith("found under another measure's name (3 years from 2 reports; ")
    assert "1 segments" in line(out, "MSFT revenue by segment") and "SegmentProfit" not in out  # a company with one segment; no name of its own in the log
    kept = json.loads((tmp_path / "proof" / "segments.json").read_bytes())["MSFT"]
    assert kept["reports"][0]["lines"]["operating income"] == {"name": "own:SegmentProfit", "found under": "another measure's name"}


def test_segments_cut_anew_between_two_reports_are_counted_and_the_older_years_left_out(run: Run, tmp_path: Path) -> None:
    other = file(*a_year(11, BEFORE, (80, 40, 40), (7, 5, 3, -1)), *a_year(11, EARLIER, (70, 45, 25), (5, 4, 2, -1)))
    code, out, _ = run(answers(**{before(11): other}))
    assert code == 0 and "(2 years from 1 reports; " in line(out, "MSFT revenue by segment") and line(out, "MSFT revenue by segment").endswith("reports left out: 1)")
    kept = json.loads((tmp_path / "proof" / "segments.json").read_bytes())["MSFT"]
    assert kept["joined"]["reports left out"] == ["report 2: a year both hold has other amounts for the same segments (restated)"]
    assert len(kept["reports"][1]["years by segment"]) == 4  # what the older file holds is kept all the same, to be judged


# ── which annual reports, and the limits ───────────────────────────────────────────────────────────────────────────
def test_an_annual_report_the_record_no_longer_names_is_found_through_the_figures_and_the_folders_list(run: Run) -> None:
    """A record holds the last thousand filings only. The figures name each report they came from; the name of its file is then asked for."""
    earlier = figure(accn="0000000011-25-000009", filed="2025-02-01", end="2024-12-31")
    planted = [figure(accn="../../planted", filed="2024-02-01"), figure(accn="0000000011-24-000009", filed="2024-02-01", form="10-K/A"),
               figure(accn="0000000011-26-000007", filed="2026-02-01")]  # no number; a correction; and not filed before the one the record names
    folder = "https://www.sec.gov/Archives/edgar/data/11/000000001125000009/"
    rows = listing({"name": "old_htm.xml", "size": "900"})
    given = answers(**{sec.submissions(11): record(11, forms=("10-Q", "10-K", "10-K/A", "8-K")), sec.company_facts(11): facts(Assets=[figure(), earlier, *planted]),
                       folder + "index.json": rows, folder + "old_htm.xml": report(11, older=True)})
    code, out, asked = run(given)
    assert code == 0 and asked[-11:-9] == [folder + "index.json", folder + "old_htm.xml"] and before(11) not in asked and "planted" not in out
    assert re.fullmatch(r"read \(0\.0 MB; its name comes from the folder's list\)", line(out, "MSFT annual report 2's data file"))
    assert "(3 years from 2 reports; " in line(out, "MSFT revenue by segment")


def test_the_annual_reports_are_the_newest_three_and_only_numbers_in_the_form_of_one() -> None:
    forms = ("10-K", "10-Q", "10-K", "10-K")
    recent = {"form": list(forms), "filingDate": ["2026-02-01", "2025-11-01", "2025-02-01", "2024-02-01"],
              "accessionNumber": [f"0000000011-2{6 - n}-000001" for n in range(4)], "primaryDocument": [f"inv-{n}.htm" for n in range(4)]}
    older = {"0000000011-23-000001": "2023-02-01", "0000000011-22-000001": "2022-02-01", "0000000011-25-000008": "2025-03-01"}
    named = prove.annuals({"filings": {"recent": recent}}, older)
    assert named == [("0000000011-26-000001", "inv-0.htm"), ("0000000011-24-000001", "inv-2.htm"), ("0000000011-23-000001", "inv-3.htm")]
    recent = {name: values[:1] for name, values in recent.items()}
    assert prove.annuals({"filings": {"recent": recent}}, older) == [("0000000011-26-000001", "inv-0.htm"), ("0000000011-25-000008", None), ("0000000011-23-000001", None)]
    assert prove.annual_numbers([("us-gaap:Assets", figure(accn="x")), ("us-gaap:Assets", figure(form="10-Q")), ("us-gaap:Assets", figure(filed="soon"))]) == {}
    with pytest.raises(sec.NotRead):
        prove.annuals({"filings": {"recent": {}}}, older)  # the figures alone name no report to ask for


def test_when_the_time_is_used_up_no_further_file_is_asked_for_and_what_came_is_kept(run: Run, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    ticks = iter(range(0, 10_000, 100))  # the clock is read at the start and before each file: the fourth file comes too late
    monkeypatch.setattr(prove, "_now", lambda: next(ticks))
    code, out, asked = run(answers())
    assert code == 1 and asked[-3:] == [own(11), own(22), own(33)]
    assert line(out, "AAPL annual report's data file") == "NOT ANSWERED: the time of this run is used up" and out.count("the time of this run is used up") == 17
    assert "NOTE questions without an answer about the segments: 17" in out and "NOTE questions without an answer: 0\n" in out
    kept = json.loads((tmp_path / "proof" / "segments.json").read_bytes())
    assert len(kept["MSFT"]["joined"]["lines"]["revenue"]["years"]) == 2 and kept["AAPL"]["reports"] == [] == list(kept["AAPL"]["joined"]["lines"])


def test_when_the_size_limit_is_reached_no_further_file_is_asked_for(run: Run, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(prove, "MAX_SEGMENT_BYTES", len(report(11)) + 1)
    code, out, asked = run(answers())
    assert code == 1 and asked[-2:] == [own(11), own(22)] and out.count("NOT ANSWERED: the size limit of the reports' data files is reached") == 18


def listing(*rows: dict[str, Any]) -> dict[str, Any]:
    return {"directory": {"name": "/Archives/edgar/data/11/000000001126000001", "item": list(rows)}}


def test_a_file_under_another_name_is_found_by_the_folders_list(run: Run) -> None:
    rows = listing({"name": "inv-1.htm", "size": "9"}, {"name": "other_htm.xml", "size": "900"}, {"name": "FilingSummary.xml", "size": ""})
    code, out, asked = run(answers(**{own(11): 404, own(11, "index.json"): rows, own(11, "other_htm.xml"): report(11)}))
    first = asked.index(own(11))
    assert code == 0 and asked[first:first + 4] == [own(11), own(11, "index.json"), own(11, "other_htm.xml"), own(22)]
    assert "its name comes from the folder's list" in line(out, "MSFT annual report's data file")


@pytest.mark.parametrize("rows, why", [
    ([], "the list of the report's files has another shape than the one expected"),
    (listing({"size": "9"}), "the list of the report's files has another shape than the one expected"),
    (listing(), "the list of the report's files names 0 data files, not one"),
    (listing({"name": "a_htm.xml"}, {"name": "b_htm.xml"}), "the list of the report's files names 2 data files, not one"),
    (listing({"name": "a_htm.xml", "size": str(sec.MAX_BYTES + 1)}), "the report's data file is larger than this reader takes"),
    (listing({"name": "../../../a_htm.xml", "size": "9"}), "the address is not one this reader may ask"),
])
def test_a_list_that_names_no_file_to_ask_for_is_said_and_the_next_company_is_asked(run: Run, rows: Any, why: str) -> None:
    code, out, asked = run(answers(**{own(11): 404, own(11, "index.json"): json.dumps(rows)}))
    assert code == 1 and line(out, "MSFT annual report's data file") == f"NOT ANSWERED: {why}" and asked[asked.index(own(11, "index.json")) + 1] == own(22)
    assert "MSFT revenue by segment" not in out and "NOTE questions without an answer about the segments: 1" in out


@pytest.mark.parametrize("status", [403, 429, 500])
def test_a_refusal_at_the_reports_costs_no_answer_of_the_ten(run: Run, tmp_path: Path, status: int) -> None:
    code, out, asked = run(answers(**{own(11): status}))
    assert code == 1 and asked[-1] == own(11)  # nothing is asked after a refusal
    before, _, after = out.partition("NOTE questions without an answer: 0\n")
    assert after and "NOT ANSWERED" not in before and after.count("NOT ANSWERED: the SEC") == 20  # two reports of each company; a third is named by nothing
    kept = json.loads((tmp_path / "proof" / "answers.json").read_bytes())
    assert set(kept) == {*prove.COMPANIES, "pages"}


def test_a_fault_or_the_contact_line_in_a_report_costs_no_answer_of_the_ten(run: Run, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    code, out, _ = run(answers(**{own(11): file(f"<inv:note>{EMAIL}</inv:note>", fact(1))}))
    assert code == 1 and out.splitlines()[-1] == "companies: stopped: something to be saved or printed holds the contact line"
    assert "NOTE questions without an answer: 0\n" in out and (tmp_path / "proof" / "answers.json").exists()
    assert not (tmp_path / "proof" / "segments-MSFT.xml").exists()

    def broken(*_: Any) -> None:
        raise LookupError(CONTACT)

    monkeypatch.setattr(segments, "read", broken)
    code, out, _ = run(answers())
    assert code == 1 and out.splitlines()[-1] == "companies: stopped by a fault of this code (LookupError)" and "NOTE questions without an answer: 0\n" in out


@pytest.mark.parametrize("wrong", [
    {"filings": None}, {"filings": {"recent": {}}}, record(11, forms=("10-Q", "10-K/A", "8-K", "10-KT")), record(11, form=["10-K"]),
    record(11, accessionNumber=["planted"] * 4), record(11, primaryDocument=[None] * 4),
])
def test_a_record_without_an_annual_report_is_said(run: Run, wrong: dict[str, Any]) -> None:
    code, out, asked = run(answers(**{sec.submissions(11): {"cik": 11, "sic": "1"} | wrong}))
    assert code == 1 and line(out, "MSFT annual report's data file") == "NOT ANSWERED: the record names no annual report in the shape expected"
    assert not {own(11), before(11)} & set(asked) and asked[-1] == before(110) and "planted" not in out


def test_the_newest_annual_report_is_no_quarter_and_no_correction() -> None:
    assert prove.newest_annual(record(11)) == ("0000000011-26-000001", "inv-1.htm")


def test_a_company_without_segments_is_an_answer(run: Run) -> None:
    code, out, _ = run(answers(**{own(11): file(fact(100))}))
    assert code == 0 and line(out, "MSFT revenue by segment") == line(out, "MSFT operating income by segment") == "not found"


# ── the contact line ───────────────────────────────────────────────────────────────────────────────────────────────
def test_without_the_line_nothing_is_asked(run: Run, monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    for value in ("", "Invented Reader", f"{CONTACT}\n"):
        monkeypatch.setenv("SEC_CONTACT", value)
        code, out, asked = run(answers())
        assert code == 1 and not asked and out.startswith("companies: nothing was asked: SEC_CONTACT ") and len(out.splitlines()) == 1
        assert "nvented" not in out
    assert not (tmp_path / "proof").exists()


@pytest.mark.parametrize("text", [CONTACT, f"x {EMAIL.upper()} y", "robot&#64;invented.example"])
@pytest.mark.parametrize("address", [sec.TICKERS, sec.company_facts(22), sec.PAGES["privacy"]])
def test_an_answer_that_holds_the_line_is_not_saved_and_ends_the_run(run: Run, tmp_path: Path, address: str, text: str) -> None:
    code, out, asked = run(answers(**{address: f'{{"seen": "{text}"}}'}))
    assert code == 1 and asked[-1] == address  # nothing is asked after it
    assert out.splitlines()[-1] == "companies: stopped: something to be saved or printed holds the contact line"
    assert EMAIL not in out.lower()
    for file in (tmp_path / "proof").rglob("*"):
        assert b"nvented.example" not in file.read_bytes().lower()


def test_the_name_alone_is_not_saved_either(run: Run, tmp_path: Path) -> None:
    code, out, _ = run(answers(**{sec.submissions(11): '{"seen": "Invented Reader"}'}))
    assert code == 1 and "holds the contact line" in out.splitlines()[-1] and not (tmp_path / "proof" / "record-MSFT.json").exists()


@pytest.mark.parametrize("body", [f"<p>{EMAIL}</p>".encode("utf-16"), b"\x1f\x8b packed", b"caf\xe9"])
def test_an_answer_that_is_not_plain_text_is_not_saved_and_the_rest_goes_on(run: Run, tmp_path: Path, body: bytes) -> None:
    given = answers(**{sec.PAGES["access"]: body})
    code, out, asked = run(given)
    assert code == 1 and len(asked) == len(given)
    assert line(out, "page access") == "NOT ANSWERED: the answer is not plain UTF-8 text"
    assert not (tmp_path / "proof" / "page-access.html").exists()


def test_a_line_that_holds_it_is_not_printed(capsys: pytest.CaptureFixture[str], tmp_path: Path) -> None:
    with pytest.raises(prove.HoldsContact):
        prove.Proof(sec.Reader(CONTACT), tmp_path).say(f"PROOF x: {EMAIL}")
    assert capsys.readouterr().out == ""


def test_a_fault_of_the_code_says_only_its_kind(run: Run, monkeypatch: pytest.MonkeyPatch) -> None:
    def broken(_: Any) -> None:
        raise LookupError(CONTACT)

    monkeypatch.setattr(prove, "figures", broken)
    code, out, _ = run(answers())
    assert code == 1 and out.splitlines()[-1] == "companies: stopped by a fault of this code (LookupError)" and EMAIL not in out


# ── when something is not there ────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("status", [403, 429])
def test_a_refusal_ends_the_asking_with_a_plain_reason(run: Run, status: int) -> None:
    code, out, asked = run(answers(**{sec.submissions(11): status}))
    assert code == 1 and asked == [sec.TICKERS, sec.submissions(11)]
    assert line(out, "MSFT record") == f"NOT ANSWERED: the SEC refused the request (HTTP {status})"
    assert "NOTE files saved: 2" in out  # what came before it is kept, and the answers


def test_not_there_is_said_and_the_rest_goes_on(run: Run) -> None:
    given = answers(**{sec.company_facts(22): 404, sec.PAGES["access"]: 404})
    code, out, asked = run(given)
    assert code == 1 and len(asked) == len(given) and "NOTE questions without an answer: 2" in out
    assert line(out, "WMT figures") == "NOT ANSWERED: the SEC has nothing at this address"
    assert line(out, "BA segments") == "not carried (0 of 9 figures)"
    assert "NOTE questions without an answer about the segments: 0" in out  # counted apart; the exit code holds both


@pytest.mark.parametrize("shape", [[], {}, {"facts": []}, {"facts": {}}, {"facts": {"us-gaap": {"Assets": {"units": {"USD": ["x"]}}}}}, "text"])
def test_another_shape_is_not_an_answer(run: Run, shape: Any) -> None:
    code, out, _ = run(answers(**{sec.company_facts(11): json.dumps(shape), sec.submissions(22): json.dumps([])}))
    assert code == 1 and "PROOF MSFT the figures' questions: NOT ANSWERED: the answer has another shape than the one expected" in out
    assert line(out, "WMT industry code").startswith("NOT ANSWERED: ")


@pytest.mark.parametrize("shape", [[], "text", {"0": {"ticker": "MSFT", "cik_str": "11"}}, {"0": {"ticker": "OTHER", "cik_str": 1}}])
def test_a_ticker_list_without_our_companies(run: Run, shape: Any) -> None:
    code, out, asked = run(answers(**{sec.TICKERS: json.dumps(shape)}))
    assert code == 1 and out.count("its number was not found in the ticker list") == len(prove.COMPANIES)
    assert len(asked) == 1 + len(sec.PAGES)


@pytest.mark.parametrize("body, reason", [("null", "the answer is empty"), ("<html>", "the answer is not JSON")])
def test_an_empty_answer_and_one_that_is_not_json_are_said(run: Run, body: str, reason: str) -> None:
    code, out, _ = run(answers(**{sec.company_facts(11): body, sec.submissions(22): body}))
    assert code == 1 and line(out, "MSFT figures") == line(out, "WMT record") == f"NOT ANSWERED: {reason}"
    assert "NOTE questions without an answer: 2" in out


def test_a_sentence_that_changed_is_counted_and_named_in_the_file(run: Run, tmp_path: Path) -> None:
    changed = PAGE["privacy"].replace("no more than 10 requests", "no more than 5 requests").replace("may be copied", "can be copied")
    code, out, _ = run(answers(**{sec.PAGES["privacy"]: changed}))
    assert code == 1 and line(out, "page privacy") == "2 of 3 quoted sentences found word for word"
    assert line(out, "what is public information") == "NOT ANSWERED: the sentence was not found"
    kept = json.loads((tmp_path / "proof" / "answers.json").read_bytes())
    assert kept["pages"]["privacy"]["quotes not found word for word"] == ["limit users to a total of no more than 10 requests per second"]


# ── the single answers ─────────────────────────────────────────────────────────────────────────────────────────────
def test_segments_are_seen_when_a_figure_names_one() -> None:
    found = prove.figures(facts(Revenues=[figure(segment="us-gaap:CloudMember"), figure(segment=None), figure()]))
    assert prove.segment_answer(found) == "carried (1 of 3 figures, in the fields segment)"


@pytest.mark.parametrize("what, wrong", [("filing", ""), ("filing", None), ("form", "  "), ("period", "2025"), ("filing date", "soon"), ("filing date", None)])
def test_a_field_that_is_empty_or_no_date_does_not_count(what: str, wrong: Any) -> None:
    field = prove.FIELDS[what]
    assert prove.field_answer(prove.figures(facts(Assets=[figure(), figure(**{field: wrong})])), what) == f"carried by some figures (1 of 2, field {field})"
    assert prove.field_answer(prove.figures(facts(Assets=[figure(**{field: wrong})])), what) == f"not carried (0 of 1, field {field})"


def test_a_tag_only_in_old_filings_is_not_called_in_use() -> None:
    found = prove.figures(facts(Assets=[figure()], InterestExpense=[figure(end="2015-12-31", filed="2016-02-01")]))
    assert prove.tag_answer(prove.tags_of(found, "interest expense")) == "found, but in no recent filing (in use: none; no longer in use: 1)"


def test_a_name_from_outside_reaches_the_log_only_in_the_form_of_a_name(run: Run) -> None:
    planted = "InterestExpense\n::error::planted"
    bad = facts(**{"InterestExpense": [figure(**{"x\n::warning::planted": 1})], planted: [figure()]})
    record = {"sic": "1", "sic\n::notice::planted": "1"}
    _, out, _ = run(answers(**{sec.company_facts(11): bad, sec.submissions(11): record}))
    assert "planted" not in out and not re.search(r"^::", out, re.MULTILINE)
    assert "in use: us-gaap:InterestExpense;" in line(out, "MSFT interest expense")


def test_a_long_list_of_names_is_cut_in_the_line() -> None:
    found = prove.figures(facts(**{f"ShareBasedCompensation{n}": [figure()] for n in range(20)}))
    answer = prove.tag_answer(prove.tags_of(found, "share-based pay"))
    assert answer.count("us-gaap:") == prove.NAMES_IN_A_LINE and " and 8 more;" in answer


def test_a_page_is_read_by_paragraphs() -> None:
    page = "<style>p{}</style><h2>One</h2><p>Two “quoted”  <a href='#'>and&nbsp;linked</a>.</p><ul><li>Three</li></ul><script>four()</script>".encode()
    assert prove.paragraphs(page) == ["One", 'Two "quoted" and linked.', "Three"]


def test_it_takes_one_folder(capsys: pytest.CaptureFixture[str]) -> None:
    assert prove.main([]) == prove.main(["a", "b"]) == 2 and "usage" in capsys.readouterr().out
