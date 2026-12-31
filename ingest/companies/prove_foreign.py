"""A proof for the documents of stage 3 (D-769 point 2a): foreign companies that report to the SEC themselves. NEVER MERGED.

  1. how many companies filed a 20-F or a 40-F in the last four quarters (the SEC's own quarterly list of filings), and how many of them
     have a ticker in the SEC's list;
  2. of ten of them: which rules and currency their figures carry, which years stand under one set of tags, how fresh they are, and
     whether anything but the annual report carries figures.
Lines begin with PROOF or NOTE; what is saved is looked through for the contact line, as in prove.py.
"""

from __future__ import annotations

import datetime as dt
import json
import re
import sys
from pathlib import Path
from typing import Any

from ingest.companies import sec
from ingest.companies.prove import HoldsContact, Proof

INDEX = re.compile(r"https://www\.sec\.gov/Archives/edgar/full-index/20[0-9]{2}/QTR[1-4]/form\.idx")
TEN = ("TM", "SAP", "TSM", "ASML", "NVO", "UL", "BABA", "SHEL", "CNI", "RY")
ANNUAL = ("20-F", "40-F", "20-F/A", "40-F/A")
LINES = {
    "revenue": ("Revenue", "RevenueFromContractsWithCustomers", "Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet", "RevenueAndOperatingIncome"),
    "operating profit": ("ProfitLossFromOperatingActivities", "OperatingIncomeLoss"),
    "net profit": ("ProfitLossAttributableToOwnersOfParent", "ProfitLoss", "NetIncomeLoss"),
    "assets": ("Assets",),
    "equity": ("EquityAttributableToOwnersOfParent", "Equity", "StockholdersEquity"),
    "operating cash flow": ("CashFlowsFromUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivities"),
    "shares": ("EntityCommonStockSharesOutstanding",),
}


def quarters(today: dt.date) -> list[tuple[int, int]]:
    year, quarter = today.year, (today.month - 1) // 3 + 1
    found = []
    for _ in range(4):
        found.append((year, quarter))
        year, quarter = (year, quarter - 1) if quarter > 1 else (year - 1, 4)
    return found


class ForeignProof(Proof):
    def run(self) -> int:
        answer = self.data("ticker list", sec.TICKERS, "tickers.json")
        numbers = sec.ticker_numbers(answer)
        listed = set(numbers.values())
        filers: dict[str, set[int]] = {"20-F": set(), "40-F": set()}
        for year, quarter in quarters(dt.datetime.now(dt.UTC).date()):
            def count(year: int = year, quarter: int = quarter) -> str:
                body = self.reader.get(f"https://www.sec.gov/Archives/edgar/full-index/{year}/QTR{quarter}/form.idx")
                here = {"20-F": 0, "40-F": 0}
                for line in body.splitlines():
                    form = line[:12].strip().decode("latin-1")
                    if form in here and (at := re.search(rb"edgar/data/([0-9]+)/", line)):
                        filers[form].add(int(at[1]))
                        here[form] += 1
                return f"20-F {here['20-F']}, 40-F {here['40-F']}"
            self.ask(f"annual reports of foreign companies {year} quarter {quarter}", count)
        for form, them in filers.items():
            self.say(f"NOTE companies with a {form} in four quarters: {len(them)}, with a ticker: {len(them & listed)}")
        both = filers["20-F"] | filers["40-F"]
        self.say(f"NOTE both together: {len(both)}, with a ticker: {len(both & listed)}")
        kept: dict[str, Any] = {}
        for ticker in TEN:
            self.ask(f"{ticker} figures", lambda ticker=ticker: self.company(ticker, numbers.get(ticker), kept))
        self.save("foreign.json", (json.dumps(kept, indent=1, default=str) + "\n").encode())
        self.say(f"NOTE questions without an answer: {self.open}")
        return 1 if self.open else 0

    def company(self, ticker: str, cik: int | None, kept: dict[str, Any]) -> str:
        if cik is None:
            raise sec.NotRead("its number was not found in the ticker list")
        facts = sec.parsed(self.reader.get(sec.company_facts(cik)))["facts"]
        rows = [(space, tag, unit, row) for space, tags in facts.items() for tag, one in tags.items() for unit, those in one["units"].items() for row in those]
        forms: dict[str, int] = {}
        for *_, row in rows:
            forms[str(row.get("form"))] = forms.get(str(row.get("form")), 0) + 1
        lines: dict[str, Any] = {}
        said = []
        for name, tags in LINES.items():
            best: dict[str, Any] = {}
            for space, tag, unit, row in rows:
                if tag not in tags or row.get("form") not in ANNUAL or not row.get("end"):
                    continue
                if row.get("start") and not 350 <= (dt.date.fromisoformat(row["end"]) - dt.date.fromisoformat(row["start"])).days <= 380:
                    continue
                held = best.setdefault(f"{space}:{tag} {unit}", {})
                if row["end"] not in held or held[row["end"]][1] < row["filed"]:
                    held[row["end"]] = (row["val"], row["filed"])
            lines[name] = {tag: dict(sorted(held.items())[-8:]) for tag, held in best.items()}
            newest = max(((max(held), len(held), tag) for tag, held in best.items()), default=None)
            said.append(f"{name}: " + (f"{newest[2]}, {newest[1]} years to {newest[0]}" if newest else "none"))
        kept[ticker] = {"cik": cik, "forms": forms, "spaces": sorted(facts), "lines": lines, "newest": max(str(row.get("filed")) for *_, row in rows)}
        return (f"rules {'+'.join(sorted(facts))}; forms " + ", ".join(f"{form} {n}" for form, n in sorted(forms.items())) + f"; newest filed {kept[ticker]['newest']}; " + "; ".join(said))


def main(argv: list[str]) -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    sec.MAX_BYTES = 200_000_000  # the quarterly list is long
    try:
        return ForeignProof(sec.Reader(sec.contact_line(), also=(INDEX,)), Path(argv[0])).run()
    except sec.NoContact as exc:
        print(f"companies: nothing was asked: {exc}")
    except HoldsContact:
        print("companies: stopped: something to be saved or printed holds the contact line")
    except Exception as exc:  # noqa: BLE001 — its text could hold anything, and the log is public
        print(f"companies: stopped by a fault of this code ({type(exc).__name__})")
    return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
