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


def filled(text: str, **more: str) -> str:
    """A sentence of the calculation with something in each of its places."""
    return re.sub(r"\{(\w+)\}", lambda found: more.get(found.group(1), {"name": "operating income"}.get(found.group(1), "ZZ 7")), text)


def test_every_reason_of_the_calculation_has_a_few_words_for_summary() -> None:
    """Every sentence the calculation gives a row as its reason, found in its source, is known and said in at most six words."""
    source = (bars.sample.ROOT / "ingest" / "valuation_inputs" / "beside.py").read_text(encoding="utf-8")
    beside, sentences = methods.packed("beside"), methods.packed("sentences", "valuation")
    given = set(re.findall(r'"reason": ([A-Z_]+)', source)) | {"OWN_NOT_HANDED", "NO_BASE"}
    of_a_year = {"YEAR_NOT_ABOVE_ZERO"}  # the reason of one year that is left out, never of a row
    assert given - of_a_year <= {names[0] for names, _words in methods.SHORT} and {"NOT_CONFIRMED", "TOO_OLD", "MISSING"} <= given
    said = {name: methods.short_reason(filled(getattr(beside, name))) for name in given - of_a_year}
    for name in ("NO_QUARTERS", "OLDER", "CLOSE_MISSING", "LINE_MISSING"):
        whole = filled(beside.MISSING, what="ZZ: one more thing; " + filled(getattr(beside, name)))
        said[f"MISSING {name}"], said[f"OWN_FIGURE {name}"] = methods.short_reason(whole), methods.short_reason(filled(beside.OWN_FIGURE, what=whole))
    said["OWN_FIGURE"] = methods.short_reason(filled(beside.OWN_FIGURE, what=filled(beside.OWN_NOT_ABOVE_ZERO)))
    said["NONE_LEFT"] = methods.short_reason(filled(beside.NONE_LEFT, what=filled(beside.NOT_ABOVE_ZERO)))
    said |= {f"LAB {rid}": methods.short_reason(text) for rid, text in sentences.LAB_NOT_STORED.items()}
    said |= {"LAB_NO_PEERS": methods.short_reason(sentences.LAB_NO_PEERS), "LAB_NO_VALUE": methods.short_reason(sentences.LAB_NO_VALUE)}
    for name, words in said.items():
        assert 2 <= len(words.split()) <= 6 and "\u2026" not in words and "{" not in words, (name, words)
    assert said["OWN_NOT_ABOVE_ZERO"] == said["OWN_FIGURE"] == "operating income is not above zero" and said["NONE_LEFT"] == "no peer has this multiple"
    assert said["MISSING NO_QUARTERS"] == said["OWN_FIGURE NO_QUARTERS"] == "no quarter is stored"


def test_an_unknown_reason_is_shown_as_it_is_cut_at_a_word() -> None:
    assert methods.short_reason("Something new.") == "Something new."
    cut = methods.short_reason("Something new that nobody has ever heard of before this day.")
    assert cut == "Something new that nobody has ever heard of\u2026" and len(cut) <= methods.LONGEST_REASON
    assert len(methods.short_reason("x" * 90)) == methods.LONGEST_REASON and methods.short_reason(None) == "the calculation gives no reason"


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
