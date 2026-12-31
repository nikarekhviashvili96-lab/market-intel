"""D-761 point 3: the proof of the peers on an INVENTED SEC. It asks one address the job may not ask, and names nobody in the public log."""

from __future__ import annotations

import datetime as dt
import json
from pathlib import Path
from typing import Any

import httpx
import pytest

from ingest.companies import peers, prove_peers, sec
from tests.test_companies_peers import frame
from tests.test_companies_prove import NUMBERS, alone, own, record  # noqa: F401 — `alone`: no network, no pause, an invented contact line

YEAR = dt.datetime.now(dt.UTC).year - 1


def run(tmp_path: Path, capsys: pytest.CaptureFixture[str], **more: Any) -> tuple[int, str, list[str]]:
    given: dict[str, Any] = {sec.TICKERS: {str(n): {"cik_str": cik, "ticker": ticker, "title": f"Invented{cik} Inc."} for n, (ticker, cik) in enumerate(NUMBERS.items())}}
    given |= {sec.frame(tag, year): frame({cik: 5 * cik for cik in NUMBERS.values()}) for tag in (*peers.REVENUE, *prove_peers.INCOME) for year in (YEAR, YEAR - 1)}
    given |= {peers.float_frame(YEAR, quarter): frame({cik: 9 * cik for cik in NUMBERS.values()}) for quarter in (1, 2, 3, 4)}
    for cik in NUMBERS.values():
        trade = "gadgets and widgets and sprockets" if cik < 40 else "tractors and ploughs and harrows" if cik < 80 else "nothing told here"
        given |= {sec.submissions(cik): record(cik) | {"name": f"Invented{cik} Inc."}, own(cik, "inv-1.htm"): f"<p>Item 1. Business</p><p>We make {trade}.</p><p>Item 1A. Risk Factors</p>"
                                                                           "<h2>Competition</h2><p>We compete with Invented22 and Invented33.</p>"}
    given |= more
    asked: list[str] = []

    def handle(request: httpx.Request) -> httpx.Response:
        asked.append(str(request.url))
        answer = given[asked[-1]]
        if isinstance(answer, int):
            return httpx.Response(answer, content=iter([b"no"]))
        return httpx.Response(200, content=iter([answer.encode() if isinstance(answer, str) else json.dumps(answer).encode()]))

    code = prove_peers.main([str(tmp_path / "proof")], httpx.MockTransport(handle))
    return code, capsys.readouterr().out, asked


def test_the_whole_proof(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    code, out, asked = run(tmp_path, capsys)
    assert code == 0 and len(asked) == len(set(asked)) == 1 + 3 + 20 + 3 + 2 + 4 and "NOT ANSWERED" not in out, out
    assert "110 rows, 110 usable (fields accn, cik, end, val); of the ten: MSFT, WMT, BA" in out
    assert "PROOF frame public float" in out and "PROOF the better choice: 0 records of other companies asked, 0 of their annual reports read, 10 of all reports read have a description" in out
    assert "PROOF the lists of the old rule and of the new one: 10 companies, 10 with a new list, 9 with four or more that are not weak" in out
    assert "PROOF MSFT competitors in its annual report: 1 paragraphs on competition, 2 companies of the list named in them" in out
    assert "PROOF WMT competitors in its annual report: 1 paragraphs on competition, 1 companies" in out, "never itself"
    assert "Invented" not in out, "the log is public"
    kept = json.loads((tmp_path / "proof" / "peers.json").read_text(encoding="utf-8"))
    assert kept["MSFT"][0] == {"cik": "22", "name": "Invented22", "sentences": 1, "quote": "We compete with Invented22 and Invented33."}


def test_what_cannot_be_read_is_said_and_the_rest_goes_on(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    code, out, _ = run(tmp_path, capsys, **{own(11, "inv-1.htm"): 404, sec.frame("Revenues", YEAR): {"data": []}})
    assert code == 1 and out.count("NOT ANSWERED") == 2 and "questions without an answer: 2" in out and "PROOF PG competitors in its annual report: 1 " in out


def test_an_answer_with_the_contact_line_is_not_saved(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    code, out, _ = run(tmp_path, capsys, **{own(11, "inv-1.htm"): "<p>robot@invented.example</p>"})
    assert code == 1 and "holds the contact line" in out and not (tmp_path / "proof" / "report-MSFT.htm").exists()


def test_the_job_may_not_ask_for_a_report_itself() -> None:
    address = own(11, "inv-1.htm")
    assert prove_peers.REPORT.fullmatch(address) and not any(form.fullmatch(address) for form in sec.ALLOWED)
    with pytest.raises(sec.NotRead, match="not one this reader may ask"):
        sec.Reader("Invented Reader robot@invented.example").get(address)
    for wrong in (address + "?x", address.replace(".htm", ".exe"), address.replace("www.sec.gov", "www.sec.gov.example"), address.replace("inv-1", "../inv-1")):
        assert not prove_peers.REPORT.fullmatch(wrong)


def test_the_lists_of_both_rules_stand_side_by_side_in_the_files_and_not_in_the_log(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    code, out, _ = run(tmp_path, capsys)
    kept = json.loads((tmp_path / "proof" / "before-after.json").read_text(encoding="utf-8"))
    assert code == 0 and list(kept) == list(NUMBERS) and "gadgets" not in out and "T22" not in out
    old, new = kept["MSFT"]["old rule"], kept["MSFT"]["new rule"]
    assert [peer["evidence"] for peer in old[:3]] == ["named", "named", "same code"] and len(old) == 9
    assert [(peer["ticker"], peer["evidence"]) for peer in new[:2]] == [("WMT", "named"), ("BA", "named")], "both make gadgets too, and the nearer in size is first"
    assert new[0]["parts"]["names it"] == "30.0" and new[0]["parts"]["sells"] == "20.0" and "Both describe gadget, sprocket, widget." in new[0]["reason"]
    assert new[0]["quote"] == "We compete with Invented22 and Invented33." and new[0]["link"] == own(11, "inv-1.htm")
    seen = {peer["ticker"]: peer for peer in kept["WMT"]["new rule"]}
    assert seen["MSFT"]["evidence"] == "named by it" and seen["MSFT"]["link"] == own(11, "inv-1.htm") and seen["BA"]["evidence"] == "named"
    assert kept["PG"]["has a description"] is True and all(peer["weak"] == (peer["evidence"] == "same code") for one in kept.values() for peer in one["new rule"])
    page = (tmp_path / "proof" / "before-after.md").read_text(encoding="utf-8")
    assert "| Company | Old rule | New rule |" in page and "| MSFT | WMT, BA, " in page and "## PG" in page


def test_the_asking_of_other_companies_has_a_cap_and_a_last_second(tmp_path: Path, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch) -> None:
    others = {f"X{cik}": cik for cik in range(1000, 1009)}
    more: dict[str, Any] = {sec.TICKERS: {str(n): {"cik_str": cik, "ticker": ticker, "title": f"Invented{cik} Inc."} for n, (ticker, cik) in enumerate((NUMBERS | others).items())}}
    more |= {sec.frame(tag, year): frame({cik: 5 * cik for cik in NUMBERS.values()} | {cik: 400 + cik % 10 for cik in others.values()}) for tag in peers.REVENUE for year in (YEAR, YEAR - 1)}
    for cik in others.values():
        more |= {sec.submissions(cik): record(cik) | {"name": f"Invented{cik} Inc."}, own(cik, "inv-1.htm"): "<p>Item 1. Business</p><p>We make gadgets and widgets.</p><p>Item 2. Properties</p><p>We compete with Invented11 Inc.</p>"}
    monkeypatch.setattr(prove_peers, "ASKED", 5)
    monkeypatch.setattr(prove_peers, "READS", 3)
    code, out, asked = run(tmp_path, capsys, **more)
    assert code == 0 and "PROOF the better choice: 5 records of other companies asked, 3 of their annual reports read, 13 of all" in out
    assert sum("submissions/CIK000000100" in address for address in asked) == 5 and sum("/data/100" in address for address in asked) == 3
    kept = json.loads((tmp_path / "proof" / "before-after.json").read_text(encoding="utf-8"))
    assert sum(peer["evidence"] == "named by it" and peer["ticker"].startswith("X") for peer in kept["MSFT"]["new rule"]) == 3
    monkeypatch.setattr(prove_peers, "RECORD_SECONDS", -1.0)
    monkeypatch.setattr(prove_peers, "REPORT_SECONDS", -1.0)
    code, out, _ = run(tmp_path, capsys, **more)
    assert code == 0 and "PROOF the better choice: 0 records of other companies asked, 0 of their annual reports read" in out
