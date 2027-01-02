"""The lab of one INVENTED company with every bar of the football field drawn (D-777): python -m tests.valuation_lab_bars_sample

ZZFORG of tests/valuation_page_sample.py, with what the site's server hands over beside it (ingest/valuation_inputs/beside.py): a year and
more of daily closes, six invented peers of which one is left out, and the company's own last five fiscal years of which one is left
out. Made by the one function the service calls, the real rules and the real engine, and written to
web/tests/fixtures/valuation-lab-bars-sample.json; no figure of the answer is typed. Run it again after a change of the rules, the
engine or the lab: tests/test_valuation_lab_bars_sample.py is red until then.
"""

from __future__ import annotations

import dataclasses
import datetime as dt
import json
import sys
from decimal import Decimal as D
from typing import Any

from ingest.valuation.lab import PARTS
from ingest.valuation_inputs.document import answer
from tests import valuation_page_sample as sample

OUT = sample.ROOT / "web" / "tests" / "fixtures" / "valuation-lab-bars-sample.json"
TICKER = "ZZFORG"
MILLION = 1_000_000
PRICE_DAY = "2026-02-27"
QUARTERS = [("2025-01-01", "2025-03-31"), ("2025-04-01", "2025-06-30"), ("2025-07-01", "2025-09-30"), ("2025-10-01", "2025-12-31")]
LINES = ("revenue", "operating_income", "depreciation_amortisation", "net_income")


def quarters(lines: tuple[list[int], ...], whole: int | None = None, market: int | None = None, close_day: str = PRICE_DAY) -> list[dict[str, Any]]:
    """Stage 1's rows of four quarters, in dollars, from millions; the two values at a close for the newest."""
    rows: list[dict[str, Any]] = [
        {"item": item, "basis": "quarter", "quarter_start": start, "quarter_end": end, "value": str(values[at] * MILLION), "close_day": None, "close": None}
        for at, (start, end) in enumerate(QUARTERS) for item, values in zip(LINES, lines)]
    for item, value in (("enterprise_value", whole), ("market_value", market)):
        if value is not None:
            rows.append({"item": item, "basis": "at the quarter's end", "quarter_start": QUARTERS[-1][0], "quarter_end": QUARTERS[-1][1],
                         "value": str(value * MILLION), "close_day": close_day, "close": "50.00"})
    return rows


OWN_QUARTERS = quarters(([1800, 1850, 1950, 2010], [300, 320, 350, 384], [50, 50, 60, 60], [220, 240, 260, 280]))
# name, enterprise value in millions, the day it stands at, the closes handed over: the last one has no close on the day of the price
PEERS = (("Invented Valves", 11_200, PRICE_DAY, []), ("Invented Pumps", 12_400, PRICE_DAY, []),
         ("Invented Bearings", 13_100, "2026-02-13", [["2026-02-13", "50.00", "1"], [PRICE_DAY, "51.50", "1"]]),
         ("Invented Castings", 14_600, PRICE_DAY, []), ("Invented Gears", 16_900, PRICE_DAY, []),
         ("Invented Couplings", 15_000, "2026-02-13", []))
YEARS = {  # fiscal year: bridge, EBITDA, operating income, revenue in millions; the close at its end; the count of shares near it
    2021: (500, 1180, 905, 5530, "118.40", ("2022-01-28", "104")),
    2022: (420, 1050, 836, 5890, "131.75", ("2023-01-27", "103")),
    2023: (360, 1330, 1116, 6450, None, ("2024-01-26", "102")),  # no close is stored: the year is left out
    2024: (330, 1400, 1180, 6980, "172.10", ("2025-01-31", "101")),
    2025: (320, 1574, 1354, 7610, "189.30", ("2026-01-30", "100")),
}


def closes() -> list[list[str]]:
    """A close on every weekday from the middle of February 2025: down to the summer, up to November, then to the price."""
    turns = [(dt.date(2025, 2, 14), D("171.00")), (dt.date(2025, 7, 9), D("142.35")), (dt.date(2025, 11, 12), D("214.80")), (dt.date(2026, 2, 27), D("195.20"))]
    out = []
    for (start, low), (end, high) in zip(turns, turns[1:]):
        for at in range((end - start).days):
            day = start + dt.timedelta(days=at)
            if day.weekday() < 5:
                out.append([day.isoformat(), f"{low + (high - low) * at / (end - start).days:.2f}", "1"])
    return [*out, [PRICE_DAY, "195.20", "1"]]


def own() -> dict[str, Any]:
    years, ends = [], []
    for year, (bridge, ebitda, income, revenue, close, _) in YEARS.items():
        end = f"{year}-12-31"
        values = {"enterprise_value": 19_520 + bridge, "market_value": 19_520, "ebitda": ebitda, "operating_income_shown": income, "revenue_shown": revenue}
        years += [{"measure": measure, "fiscal_year": year, "period_end": end, "value": str(value * MILLION)} for measure, value in values.items()]
        if close is not None:
            ends.append([f"{year}-12-30", close, "1"])
    return {"years": years, "closes": ends, "splits": [], "quarters": OWN_QUARTERS}


def peers() -> dict[str, Any]:
    lines = ([1000] * 4, [200] * 4, [50] * 4, [150] * 4)
    return {"confirmed": True, "own": OWN_QUARTERS,
            "peers": [{"name": name, "quarters": quarters(lines, worth, worth - 1500, day), "closes": rows} for name, worth, day, rows in PEERS]}


def whole() -> tuple[dict[str, Any], dict[str, Any]]:
    """The calculation's answer, and the request it answers."""
    stored, _ = sample.companies()[TICKER]
    stored = dataclasses.replace(stored, counts=tuple((dt.date.fromisoformat(day), D(count)) for *_, (day, count) in YEARS.values()))
    asked = {**sample.asked_of(stored), "settings": {"searches": True, "lab": list(PARTS)}, "prices": {"closes": closes()}, "peers": peers(), "own": own()}
    return answer(asked, sample.held()), asked


def made() -> str:
    note = "An INVENTED company with invented peers. Made by python -m tests.valuation_lab_bars_sample with the real rules and the real engine; never typed."
    return json.dumps({"note": note, "ticker": TICKER, "whole": whole()[0]}, ensure_ascii=False, separators=(",", ":")) + "\n"


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    OUT.write_text(made(), encoding="utf-8", newline="\n")
    print(f"written: {OUT}")
