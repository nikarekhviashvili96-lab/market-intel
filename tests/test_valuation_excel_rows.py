"""The rows of the Excel file's football field are the site's (2027-01-02). What needs no spreadsheet package, so it runs everywhere."""
from __future__ import annotations

import re

from ingest.valuation_excel import methods
from tests import valuation_lab_bars_sample as bars


def test_the_names_of_the_rows_are_the_sites_own() -> None:
    words = (bars.sample.ROOT / "web" / "lib" / "companies" / "lab-words.ts").read_text(encoding="utf-8")
    table = re.search(r"const BAR_NAMES: Record<string, string> = \{(.*?)\n\};", words, re.S)
    assert table and dict(re.findall(r'(\w+): "([^"]+)"', table.group(1))) == methods.NAMES


def test_the_rows_their_order_and_their_reasons_are_the_calculations() -> None:
    got, _ = bars.whole()
    field, rows = got["lab"]["views"]["football_field"], methods.field_of(got)
    assert [(one["id"], one["reason"]) for one in rows] == [(one["id"], one["reason"]) for one in field]
    assert set(methods.NAMES) == set(methods.ABOUT) == {one["id"] for one in field}
    listed = methods.rows_of({"field": rows}, {one["id"]: ("a", "b", "c") for one in rows})
    assert [one["id"] for one in listed] == [one["id"] for one in field]
    assert [one["id"] for one in listed if one["cells"] is None] == ["analyst_targets"]


def test_what_is_typed_gives_the_calculations_multiples() -> None:
    """The stored figures as they are typed into the file, calculated here as its formulas do it, beside the calculation's own."""
    got, request = bars.whole()
    rows = {one["id"]: one for one in methods.field_of(got)}
    have = methods.beside_of(request, list(rows.values()))
    assert len(have["closes"]) > 250 and min(close for _day, close, _split in have["closes"]) == rows["price_range_52_weeks"]["low"]
    for one in rows["peers_ev_to_ebitda"]["figures"]["peers"]:
        peer = next(peer for peer in have["peers"] if peer["name"] == one["name"])
        lines = have["companies"][peer["at"]]["lines"]
        worth = peer["enterprise_value"] - peer["market_value"] + peer["market_value"] * peer["close"] / peer["stored_close"]
        assert abs(worth / (sum(lines["operating_income"]) + sum(lines["depreciation_amortisation"])) - float(one["multiple"]["exact"])) < 1e-9
    for one in rows["own_multiples"]["figures"]["multiples"]["ev_to_ebit"]["years"]:
        year = next(year for year in have["years"] if year["fiscal_year"] == one["fiscal_year"])
        worth = year["close"] * year["count"] * year["splits"] + year["enterprise_value"] - year["market_value"]
        assert abs(worth / year["operating_income_shown"] - float(one["multiple"]["exact"])) < 1e-9
