"""SPEC-0024 REQ-2404, REQ-2407; PLAN-0015 T1: the 15 FRED rows of the migration carry the title, the units and the
frequency that FRED's own page of each series showed on 2026-12-26 (docs/domain/fred.md, "SPEC-0024 series against FRED's
pages"). The rows stay for good once merged, so the text of the migration itself is read here; the CI database test
(tests/db/test_spec0024_series.py) reads the same table from the built registry."""

from __future__ import annotations

import re
from pathlib import Path

MIGRATION = Path(__file__).parent.parent / "supabase" / "migrations" / "20261226001500_spec0024_fred_series.sql"
EURO_AREA = "(EA11-1999, EA12-2001, EA13-2007, EA15-2008, EA16-2009, EA17-2011, EA18-2014, EA19-2015, EA20-2023)"
# id → FRED's title, FRED's units without the seasonal adjustment, the registry's frequency word.
# FRED's frequency for ECBDFR is "Daily, 7-Day"; the registry keeps "Daily", as it does for DFF (migration 20261128000300).
FRED_PAGE: dict[str, tuple[str, str, str]] = {
    "CP0000EZCCM086NEST": (f"Harmonized Index of Consumer Prices: Total for Euro Area {EURO_AREA}", "Index 2025=100", "Monthly"),
    "00XEFDEZCCM086NEST": (
        f"Harmonized Index of Consumer Prices: Overall Index Excluding Energy, Food, Alcohol, and Tobacco for Euro Area {EURO_AREA}",
        "Index 2025=100", "Monthly"),
    "ECBDFR": ("ECB Deposit Facility Rate for Euro Area", "Percent", "Daily"),
    "CLVMNACSCAB1GQEA": (f"Real Gross Domestic Product for Euro Area {EURO_AREA}", "Millions of Chained 2010 Euros", "Quarterly"),
    "DEXUSEU": ("U.S. Dollars to Euro Spot Exchange Rate", "U.S. Dollars to One Euro", "Daily"),
    "IUDSOIA": ("Daily Sterling Overnight Index Average (SONIA) Rate", "Percent", "Daily"),
    "LRHUTTTTGBM156S": (
        "Infra-Annual Labor Statistics: Monthly Unemployment Rate Total: 15 Years or over for United Kingdom", "Percent", "Monthly"),
    "NGDPRSAXDCGBQ": ("Real Gross Domestic Product (GDP) for United Kingdom", "Millions of Domestic Currency", "Quarterly"),
    "DEXUSUK": ("U.S. Dollars to U.K. Pound Sterling Spot Exchange Rate", "U.S. Dollars to One U.K. Pound Sterling", "Daily"),
    "IRLTLT01GBM156N": (
        "Interest Rates: Long-Term Government Bond Yields: 10-Year: Main (Including Benchmark) for United Kingdom", "Percent", "Monthly"),
    "IRSTCI01JPM156N": (
        "Interest Rates: Immediate Rates (< 24 Hours): Call Money/Interbank Rate: Total for Japan", "Percent", "Monthly"),
    "LRHUTTTTJPM156S": (
        "Infra-Annual Labor Statistics: Monthly Unemployment Rate Total: 15 Years or over for Japan", "Percent", "Monthly"),
    "JPNRGDPEXP": ("Real Gross Domestic Product for Japan", "Billions of Chained 2015 Yen", "Quarterly"),
    "DEXJPUS": ("Japanese Yen to U.S. Dollar Spot Exchange Rate", "Japanese Yen to One U.S. Dollar", "Daily"),
    "IRLTLT01JPM156N": (
        "Interest Rates: Long-Term Government Bond Yields: 10-Year: Main (Including Benchmark) for Japan", "Percent", "Monthly"),
}
ROW = re.compile(
    r"\(\s*'(?P<id>[^']+)',\s*'fred-third-party',\s*'(?P<title>(?:[^']|'')*)',\s*'(?:[^']|'')*',\s*"  # id, source, title, short title
    r"'(?:[^']|'')*',\s*'(?P<units>(?:[^']|'')*)',\s*'[^']*',\s*'(?P<frequency>[^']*)',"  # definition, units, sign, frequency
)


def rows() -> dict[str, tuple[str, str, str]]:
    text = MIGRATION.read_text(encoding="utf-8")
    return {m["id"]: (m["title"], m["units"], m["frequency"]) for m in ROW.finditer(text)}


def test_the_fifteen_rows_say_what_freds_pages_say() -> None:
    got = rows()
    assert len(FRED_PAGE) == 15 and set(got) == set(FRED_PAGE)
    for sid, expected in FRED_PAGE.items():
        assert got[sid] == expected, sid
