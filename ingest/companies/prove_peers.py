"""The proof of the peers on the ten companies the owner named (SPEC-0026 REQ-2613; D-761 point 3): python -m ingest.companies.prove_peers <folder>

It has no database and stores nothing on the site. It answers what must be seen in a real answer before the job relies on it:
  1. the SEC's list of tickers: how many companies;
  2. the "frames" of the last year: their fields, how many companies each holds, and whether the ten are among them;
  3. the main file of each one's newest annual report, an address the job may not ask yet (REPORT below): whether the part on competition is found,
     which companies it names, with the quote (ingest/companies/competitors.py).
Lines begin with PROOF or NOTE. The names of competitors and the quotes stand in peers.json, not in the log. Every answer is looked through for
the contact line before it is saved, as in prove.py, and a refusal ends the asking.
"""

from __future__ import annotations

import datetime as dt
import json
import re
import sys
from pathlib import Path
from typing import Any

from ingest.companies import competitors, listings, peers, sec
from ingest.companies.prove import COMPANIES, HoldsContact, Proof, ciks, listed, names, newest_annual

# the report itself, one file of its folder: "x.htm" as the company's record names it
REPORT = re.compile(r"https://www\.sec\.gov/Archives/edgar/data/[1-9][0-9]{0,9}/[0-9]{18}/[A-Za-z0-9][A-Za-z0-9_-]{0,79}\.htm")


class PeersProof(Proof):
    def run(self) -> int:
        answer = self.data("ticker list", sec.TICKERS, "tickers.json")
        everyone, numbers = listings.of_tickers(answer), ciks(answer)
        self.say(f"NOTE companies in the list: {len({one.cik for one in everyone})}")
        year = dt.datetime.now(dt.UTC).year - 1
        for tag in peers.REVENUE:
            self.ask(f"frame {tag} {year}", lambda tag=tag: self.frame(tag, year, numbers))
        kept = {ticker: self.competitors(ticker, numbers.get(ticker), [(one.cik, one.name) for one in everyone]) for ticker in COMPANIES}
        self.save("peers.json", (json.dumps(kept, indent=1, ensure_ascii=False) + "\n").encode())
        self.say(f"NOTE files saved: {self.saved}")
        self.say(f"NOTE questions without an answer: {self.open}")
        return 1 if self.open else 0

    def frame(self, tag: str, year: int, numbers: dict[str, int]) -> str:
        answer = sec.parsed(self.fetch(sec.frame(tag, year), f"frame-{tag}-{year}.json"))
        rows = answer.get("data") if isinstance(answer, dict) else None
        if not isinstance(rows, list) or not rows or not isinstance(rows[0], dict):
            raise sec.NotRead("the answer has another shape than the one expected")
        found = peers.of_frame(answer)
        return (f"{len(rows)} rows, {len(found)} usable (fields {listed(names(rows[0]))}); of the ten: "
                f"{listed([ticker for ticker, cik in numbers.items() if str(cik) in found])}")

    def competitors(self, ticker: str, cik: int | None, everyone: list[tuple[str, str]]) -> list[dict[str, Any]]:
        found: list[competitors.Found] = []

        def answer() -> str:
            if cik is None:
                raise sec.NotRead("its number was not found in the ticker list")
            record = sec.parsed(self.fetch(sec.submissions(cik), f"record-{ticker}.json"))
            page = sec.text_of(self.fetch(sec.report_file(cik, *newest_annual(record)), f"report-{ticker}.htm"))
            speaking = competitors.parts(competitors.text_paragraphs(page))
            found.extend(competitors.find(page, str(cik), everyone))
            return f"{len(speaking)} paragraphs on competition, {len(found)} companies of the list named in them"

        self.ask(f"{ticker} competitors in its annual report", answer)
        return [{"cik": one.cik, "name": one.name, "sentences": one.times, "quote": one.quote} for one in found]


def main(argv: list[str], transport: Any = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")  # type: ignore[union-attr]  # L-001
    if len(argv) != 1:
        print("usage: python -m ingest.companies.prove_peers <folder>")
        return 2
    try:
        return PeersProof(sec.Reader(sec.contact_line(), also=(REPORT,), transport=transport), Path(argv[0])).run()
    except sec.NoContact as exc:
        print(f"companies: nothing was asked: {exc}")
    except HoldsContact:
        print("companies: stopped: something to be saved or printed holds the contact line")
    except Exception as exc:  # noqa: BLE001 — its text could hold anything, and the log is public
        print(f"companies: stopped by a fault of this code ({type(exc).__name__})")
    return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
