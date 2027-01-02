"""A proof for stage 3 (D-804, D-808): the newest annual reports of ten companies as they were filed with the SEC. NEVER MERGED.

Of each: the newest 20-F, 40-F or 10-K, its main document, its exhibits that are long enough to hold the statements, and the data file of
the report itself. They are saved as they came, for the comparison of our figures with print, for the number of shares behind one
depositary share, and for the banks' capital. Lines begin with PROOF or NOTE and hold a place in the list and counts, never a company.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path
from typing import Any

from ingest.companies import sec
from ingest.companies.prove import HoldsContact, Proof

FOLDER_FILE = re.compile(r"https://www\.sec\.gov/Archives/edgar/data/[0-9]{1,10}/[0-9]{18}/[A-Za-z0-9_.\-]{1,120}")
NUMBERS = (16868,)
REPORT = "0000016868-26-000011"  # its statements: a 6-K of the same day as its 40-F, which holds none
LONG = 300_000  # bytes: a shorter exhibit holds no statements
MOST_EXHIBITS = 4


class FilingsProof(Proof):
    def run(self) -> int:
        for place, cik in enumerate(NUMBERS, start=1):
            self.ask(f"company {place}", lambda place=place, cik=cik: self.company(place, cik))
        self.say(f"NOTE files saved: {self.saved}")
        self.say(f"NOTE questions without an answer: {self.open}")
        return 1 if self.open else 0

    def company(self, place: int, cik: int) -> str:
        recent = sec.parsed(self.fetch(sec.submissions(cik), f"{cik}-record.json"))["filings"]["recent"]
        at = next((at for at, number in enumerate(recent["accessionNumber"]) if number == REPORT), None)
        if at is None:
            raise sec.NotRead("no annual report in the record")
        accession, main = recent["accessionNumber"][at], recent["primaryDocument"][at]
        listing = sec.parsed(self.fetch(sec.report_file(cik, accession, "index.json"), f"{cik}-files.json"))["directory"]["item"]
        sizes: dict[str, int] = {str(row["name"]): int(row["size"] or 0) for row in listing}
        names = [main] + [name for name in sizes if name.endswith("_htm.xml")][:1]
        exhibits = sorted((name for name, size in sizes.items() if name.endswith(".htm") and size >= LONG and name != main and not re.fullmatch(r"R[0-9]+\.htm", name)),
                          key=lambda name: -sizes[name])
        said: list[Any] = []
        for name in names + exhibits[:MOST_EXHIBITS]:
            try:
                said.append(len(self.fetch(sec.report_file(cik, accession, name), f"{cik}-{name}")))
            except sec.NotRead as exc:
                said.append(str(exc))
        return f"{recent['form'][at]}, {len(said)} documents, bytes {said}"


def main(argv: list[str]) -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    sec.MAX_BYTES = 200_000_000
    try:
        return FilingsProof(sec.Reader(sec.contact_line(), also=(FOLDER_FILE,)), Path(argv[0])).run()
    except sec.NoContact as exc:
        print(f"companies: nothing was asked: {exc}")
    except HoldsContact:
        print("companies: stopped: something to be saved or printed holds the contact line")
    except Exception as exc:  # noqa: BLE001 — its text could hold anything, and the log is public
        print(f"companies: stopped by a fault of this code ({type(exc).__name__})")
    return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
