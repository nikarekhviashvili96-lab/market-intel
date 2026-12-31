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
    given |= {sec.frame(tag, YEAR): frame({cik: 5 for cik in NUMBERS.values()}) for tag in peers.REVENUE}
    for cik in NUMBERS.values():
        given |= {sec.submissions(cik): record(cik), own(cik, "inv-1.htm"): "<h2>Competition</h2><p>We compete with Invented22 and Invented33.</p>"}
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
    assert code == 0 and len(asked) == len(set(asked)) == 1 + 3 + 20 and "NOT ANSWERED" not in out
    assert "110 rows, 110 usable (fields accn, cik, end, val); of the ten: MSFT, WMT, BA" in out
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
