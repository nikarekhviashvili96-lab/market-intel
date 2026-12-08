"""SPEC-0003: the NBG and Geostat parsers (ingest/georgia.py) on answers shaped like the real ones (checked 2026-11-29)."""

from __future__ import annotations

import datetime as dt
import io
import zipfile
from decimal import Decimal

import pytest

from ingest.georgia import GeorgiaParseError, cpi_link, parse_cpi_yoy_xlsx, parse_fx_csv, parse_policy_rates

FX = (
    "﻿Code,Quantity,Rate,Diff,Name,Date,ValidFromDate\n"
    "USD,1,3.0914,0.0030,x,12/20/2021,12/21/2021\n"
    "USD,1,3.0972,0.0015,x,12/16/2021,12/17/2021\n"
    "USD,1,3.0972,0.0015,x,12/16/2021,12/17/2021\n"  # NBG repeats a row now and then
    "USD,1,3.0957,0.0021,x,12/15/2021,12/16/2021\n"
)


def test_fx_csv_by_valid_from_date_oldest_first_repeat_collapsed() -> None:
    obs = parse_fx_csv(FX, "USD").observations
    assert [(o.date.isoformat(), o.value) for o in obs] == [
        ("2021-12-16", Decimal("3.0957")),
        ("2021-12-17", Decimal("3.0972")),
        ("2021-12-21", Decimal("3.0914")),
    ]


def test_fx_csv_divides_by_quantity_and_refuses_bad_answers() -> None:
    ten = "Code,Quantity,Rate,Diff,Name,Date,ValidFromDate\nAED,10,7.0561,0,x,11/26/2026,11/27/2026\n"
    assert parse_fx_csv(ten, "AED").observations[0].value == Decimal("0.70561")
    for bad in (
        FX.replace("3.0957", "n/a"),  # not a number
        FX + "USD,1,3.1000,0.0000,x,12/16/2021,12/17/2021\n",  # one date, two different values
        "Code,Rate\nUSD,3\n",  # wrong header
        "Code,Quantity,Rate,Diff,Name,Date,ValidFromDate\n",  # empty
        FX.replace("USD,1,3.0914", "EUR,1,3.0914"),  # another currency
    ):
        with pytest.raises(GeorgiaParseError):
            parse_fx_csv(bad, "USD")


def test_policy_rates_all_pages_on_the_tbilisi_date() -> None:
    pages = [
        {"meta": {"total": 3}, "data": [{"date": "2026-10-21T07:49:05.042Z", "rate": "8.25", "change": 0.0},
                                         {"date": "2026-05-06T07:45:45.869Z", "rate": "8.25", "change": 0.25}]},
        {"meta": {"total": 3}, "data": [{"date": "2008-01-22T21:30:00.000Z", "rate": "10", "change": 0.0}]},
    ]
    obs = parse_policy_rates(pages).observations
    assert [(o.date, str(o.value)) for o in obs] == [
        (dt.date(2008, 1, 23), "10"),  # 21:30 UTC is already the next day in Tbilisi (UTC+4); never "1E+1"
        (dt.date(2026, 5, 6), "8.25"),
        (dt.date(2026, 10, 21), "8.25"),
    ]
    for bad in ([{"data": [{"date": "2026-10-21T07:49:05Z", "rate": "abc"}]}], [{"errors": []}], [{"data": []}],
                [{"data": [{"date": "2026-10-21T07:49:05Z", "rate": "250"}]}]):
        with pytest.raises(GeorgiaParseError):
            parse_policy_rates(bad)


def _xlsx(rows: list[list[str | float | None]], sheet: str = "Georgia") -> bytes:
    """A minimal workbook: one sheet, text cells as shared strings, numbers as numbers."""
    strings: list[str] = []
    xml_rows = []
    for r, row in enumerate(rows, start=1):
        cells = []
        for c, v in enumerate(row):
            ref = f"{chr(65 + c) if c < 26 else 'A' + chr(65 + c - 26)}{r}"
            if v is None:
                continue
            if isinstance(v, str):
                strings.append(v)
                cells.append(f'<c r="{ref}" t="s"><v>{len(strings) - 1}</v></c>')
            else:
                cells.append(f'<c r="{ref}"><v>{v}</v></c>')
        xml_rows.append(f'<row r="{r}">{"".join(cells)}</row>')
    m = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("xl/workbook.xml", f'<workbook xmlns="{m}" xmlns:r="{rel}"><sheets>'
                                      f'<sheet name="{sheet}" sheetId="1" r:id="rId1"/></sheets></workbook>')
        z.writestr("xl/_rels/workbook.xml.rels",
                   '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')
        z.writestr("xl/sharedStrings.xml", f'<sst xmlns="{m}">' + "".join(f"<si><t>{s}</t></si>" for s in strings) + "</sst>")
        z.writestr("xl/worksheets/sheet1.xml", f'<worksheet xmlns="{m}"><sheetData>{"".join(xml_rows)}</sheetData></worksheet>')
    return buf.getvalue()


MONTHS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"]
LAYOUT = [
    ["CONSUMER PRICE INDICES IN GEORGIA"],
    [],
    ["Level", "Code", "Groups", "2025"] + [None] * 11 + ["2026", None, None],
    [None, None, None] + MONTHS + ["I", "II", "III"],
    [None, None, "Total"] + [103.0 + i / 10 for i in range(12)] + [105.8512, 104.0, "..."],
    [None, "1", "Food", 110.0] + [110.0] * 14,
]


def test_cpi_yoy_xlsx_reads_the_total_row_as_percent_and_skips_unpublished_months() -> None:
    obs = parse_cpi_yoy_xlsx(_xlsx(LAYOUT)).observations
    assert len(obs) == 14  # 12 months of 2025, Jan and Feb 2026; March is "..." (not yet published)
    assert (obs[0].date, obs[0].value) == (dt.date(2025, 1, 1), Decimal("3"))
    assert (obs[-2].date, obs[-2].value) == (dt.date(2026, 1, 1), Decimal("5.8512"))
    assert (obs[-1].date, obs[-1].value) == (dt.date(2026, 2, 1), Decimal("4"))


def test_cpi_yoy_xlsx_refuses_a_changed_layout() -> None:
    for bad in (
        _xlsx(LAYOUT, sheet="Tbilisi"),  # no "Georgia" sheet
        _xlsx([r for r in LAYOUT if not (len(r) > 2 and r[2] == "Total")]),  # no Total row
        _xlsx([LAYOUT[0], LAYOUT[1], LAYOUT[2], LAYOUT[3], [None, None, "Total", 1.5] + [103.0] * 14]),  # not an index
        b"not a zip file",
    ):
        with pytest.raises(GeorgiaParseError):
            parse_cpi_yoy_xlsx(bad)


def test_cpi_link_follows_the_monthly_media_id_and_refuses_a_page_without_it() -> None:
    page = '<a href="/media/84609/consumer-price-index-2010%3D100.xlsx">x</a>' \
        '<a href="/media/84610/consumer-price-index-to-the-same-month-of-previous-year.xlsx">y</a>'
    assert cpi_link(page) == "https://www.geostat.ge/media/84610/consumer-price-index-to-the-same-month-of-previous-year.xlsx"
    with pytest.raises(GeorgiaParseError):
        cpi_link("<html>moved</html>")
