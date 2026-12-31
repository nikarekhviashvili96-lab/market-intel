"""The repairs of the two reviews of the bank tables (2026-12-31): a wrong figure never stands in a table; in doubt it is left
out with its reason, and what is calculated from it too. Every case is one the reviewer produced, with invented banks."""

from __future__ import annotations

from typing import Any

import pytest

from ingest.research import bank_tables, banking, check, fields
from tests.test_research_fields import bank, key, ratio, stored

TODAY = "2026-12-31"
NO_TOP = "not calculated: the total assets and at least 5 banks do not stand on one date"


def total(amount: str = "1000", date: str = "2025-12-31", **more: Any) -> dict[str, Any]:
    return stored("assets", amount, date, **{"id": "f-total", **more})


def five(amounts: tuple[int, ...] = (300, 100, 80, 70, 50), date: str = "2025-12-31") -> list[dict[str, Any]]:
    return [bank(f"{name} Bank", str(a), date) for name, a in zip(("Gamma", "Delta", "Epsilon", "Zeta", "Eta"), amounts, strict=True)]


def bank_in(document: int, name: str, assets: str, date: str = "2025-12-31") -> dict[str, Any]:
    return {**bank(name, assets, date), "document": document}


def banks(*found: dict[str, Any]) -> dict[str, Any]:
    return bank_tables.tables(list(found))["largest_banks"]


def top(made: dict[str, Any]) -> list[tuple[str, str | None, str | None]]:
    return [(r["state"], r["shown"], r["reason"]) for r in made["top"]]


# ── 3. banks of unlike dates ───────────────────────────────────────────────────────────────────────────────────────
def test_no_share_of_the_largest_when_a_bank_of_another_date_is_larger() -> None:
    made = banks(total(), bank("Alpha Bank", "400", "2024-12-31"), bank("Beta Bank", "60", "2024-12-31"), *five((50, 40, 30, 20, 10)))
    reason = "not calculated: Alpha Bank has larger assets on another date (2024-12-31)"
    assert top(made) == [(bank_tables.NOT_FOUND, None, reason)] * 2
    assert [(r["bank"], r["date"]) for r in made["rows"]] == [*((f"{n} Bank", "2025-12-31") for n in ("Gamma", "Delta", "Epsilon", "Zeta", "Eta")), ("Alpha Bank", "2024-12-31"), ("Beta Bank", "2024-12-31")]
    assert made["note"] == "Ranked by assets among the banks of 2025-12-31 only. Of another date, and not ranked with them: Alpha Bank (2024-12-31), Beta Bank (2024-12-31)."


def test_a_smaller_bank_of_another_date_stands_below_and_costs_no_share() -> None:
    made = banks(total(), bank("Alpha Bank", "45", "2024-12-31"), *five())
    assert [r[1] for r in top(made)] == ["48.0%", "60.0%"] and made["rows"][-1]["bank"] == "Alpha Bank"
    larger_than_the_fifth = banks(total(), bank("Alpha Bank", "75", "2024-12-31"), *five())
    assert [r[1] for r in top(larger_than_the_fifth)] == ["48.0%", None]  # it could be one of the five, never of the three


def test_the_tables_own_date_stands_first_and_the_largest_bank_is_never_cut_off() -> None:
    """The owner's order of 2026-12-31, point 4: the table begins with the largest bank of its own date; before it the newest group stood first."""
    made = banks(*(bank(f"Bank {chr(65 + n)}", str(100 + n)) for n in range(12)), bank("Old Bank", "900", "2024-12-31"), bank("New Bank", "5", "2026-06-30"))
    assert [r["bank"] for r in made["rows"]] == [*(f"Bank {c}" for c in "LKJIHGFED"), "Old Bank"]
    made = banks(bank("Bank A", "100"), bank("New Bank", "5", "2026-06-30"), bank("Bank B", "90"))
    assert [r["bank"] for r in made["rows"]] == ["Bank A", "Bank B", "New Bank"] and made["date"] == "2025-12-31"


# ── 4. the total of all banks only ─────────────────────────────────────────────────────────────────────────────────
def test_a_share_only_from_a_total_of_all_banks() -> None:
    made = bank_tables.tables([total("600", scope="systemically important banks"), *five()])
    assert made["calculated"] == [] and top(made["largest_banks"])[0][2] == "not calculated: the total assets found are of systemically important banks, not of all banks"
    assert made["largest_banks"]["rows"][0]["share"]["reason"] == "not calculated: the total assets found are of systemically important banks, not of all banks"
    both = bank_tables.tables([total("600", scope="systemically important banks"), total(id="f-all", document=2), *five()])
    assert {c["of"][-1] for c in both["calculated"]} == {"f-all"} and [r[1] for r in top(both["largest_banks"])] == ["48.0%", "60.0%"]


# ── 5. one bank under two names, two banks under one ───────────────────────────────────────────────────────────────
def test_one_bank_under_two_names_is_one_row_with_both() -> None:
    made = banks(total(), bank("First National Bank", "300"), bank_in(2, "First National Bank of Freedonia", "300"), bank("Firefly Bank JSC", "200"), bank_in(2, "Firefly", "200"),
                 bank("Sylvania Bank", "50"), bank("Chicolini Bank", "40"), bank("Trentino Bank", "30"))
    assert [(r["bank"], r["also_named"]) for r in made["rows"][:2]] == [("First National Bank of Freedonia", ["First National Bank"]), ("Firefly Bank JSC", [])]
    assert len(made["rows"]) == 5 and [r[1] for r in top(made)] == ["55.0%", "62.0%"]


def test_two_banks_are_never_made_one_and_what_stays_unclear_costs_the_shares_of_the_largest() -> None:
    made = banks(total(), bank("Teasdale Bank", "100"), bank_in(3, "Bank of Teasdale", "90"), *five())
    assert [r["bank"] for r in made["rows"]].count("Teasdale Bank") == 1 and "Bank of Teasdale" in [r["bank"] for r in made["rows"]]
    reason = 'not calculated: it is not clear whether "Bank of Teasdale" and "Teasdale Bank" are one bank'
    assert top(made) == [(bank_tables.NOT_FOUND, None, reason)] * 2 and reason.partition(": it ")[2] in made["note"]
    same_day_same_assets = banks(total(), bank("Teasdale Bank", "100"), bank_in(3, "Bank of Teasdale", "100"), *five())
    assert len(same_day_same_assets["rows"]) == 7 and top(same_day_same_assets)[0][1] is None  # "of" is never dropped alone
    other = banks(total(), bank("National Bank", "100"), bank("First National Bank", "90"), *five())
    assert len(other["rows"]) == 7 and top(other)[0][2] == 'not calculated: it is not clear whether "First National Bank" and "National Bank" are one bank'


# ── 7. a year alone is no day ──────────────────────────────────────────────────────────────────────────────────────
def test_a_rate_of_a_year_is_not_the_rate_of_its_last_day() -> None:
    assets, rate = stored("assets", "900", "2025", id="f1"), stored("usd_rate", "450", "2025", "none", id="f2")
    row = key(bank_tables.tables([assets, rate]), "assets_usd")
    assert (row["state"], row["reason"]) == (bank_tables.NOT_FOUND, "not calculated: total assets and the exchange rate are of 2025, which names no day")
    assert key(bank_tables.tables([{**assets, "date": "2025-12"}, {**rate, "date": "2025-12"}]), "assets_usd")["value"] is None


def test_two_stocks_of_a_year_are_of_one_day_only_in_one_document() -> None:
    loans, deposits = stored("loans", "500", "2025", id="f1"), stored("deposits", "400", "2025", id="f2")
    assert key(bank_tables.tables([loans, deposits]), "loans_to_deposits")["shown"] == "125.0%"
    row = key(bank_tables.tables([loans, {**deposits, "document": 2}]), "loans_to_deposits")
    assert (row["value"], row["reason"]) == (None, "not calculated: loans and deposits are of 2025 in two documents, which may be two days")
    assert bank_tables.tables([total(date="2025"), *(bank_in(1, f"Bank {c}", "10", "2025") for c in "ABCDE")])["calculated"][-1]["what"] == "top5_share"
    assert bank_tables.tables([total(date="2025"), *(bank(f"Bank {c}", "10", "2025") for c in "ABCDE")])["calculated"] == []  # the banks are of document 3


# ── 8. a figure for later ──────────────────────────────────────────────────────────────────────────────────────────
def test_a_figure_for_later_never_hides_the_one_in_force() -> None:
    later, now = stored("deposit_limit", "100000", "2028-01-01", "none", id="f1"), stored("deposit_limit", "50000", "2026-01-01", "none", id="f2")
    row = key(bank_tables.tables([later, now], today=TODAY), "deposit_limit")
    assert (row["field"], row["also"]) == ("f2", [{"kind": bank_tables.LATER, "field": "f1"}])
    alone = key(bank_tables.tables([later], today=TODAY), "deposit_limit")
    assert (alone["state"], alone["shown"], alone["reason"], alone["also"]) == (bank_tables.NOT_FOUND, None, "the figure in force was not found, only one for later", [{"kind": bank_tables.LATER, "field": "f1"}])
    assert key(bank_tables.tables([stored("deposit_limit", "50000", "2026", "none", id="f2")], today=TODAY), "deposit_limit")["field"] == "f2"  # this year is not later


def test_nothing_is_calculated_from_a_figure_for_later() -> None:
    made = bank_tables.tables([stored("loans", "500", "2027-12-31", id="f1"), stored("deposits", "400", "2027-12-31", id="f2"), ratio("npl", "2", "2027"), ratio("npl", "3", "2025")], today=TODAY)
    assert made["calculated"] == [] and made["soundness"]["years"] == ["2025"]
    assert sorted(banking.rests_on(made)) == ["f1", "f2", "fnpl20252", "fnpl20272"]  # the later ones are on the page, beside


# ── 9. a series ────────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_newest_years_lead_and_the_older_source_stands_beside() -> None:
    old = [ratio("roe", str(10 + y - 2014), str(y), 1) for y in range(2014, 2021)]
    made = bank_tables.tables([*old, ratio("roe", "22", "2024"), ratio("roe", "23", "2025")])["soundness"]
    row = next(r for r in made["rows"] if r["what"] == "roe")
    assert made["years"] == ["2024", "2025"] and (row["document"], [c["shown"] for c in row["cells"].values()]) == (2, ["22%", "23%"])
    assert [(c["date"], c["shown"], c["document"]) for c in row["other_dates"]] == [("2020", "16%", 1), ("2019", "15%", 1), ("2018", "14%", 1)] and made["apart"] == []


def test_a_mid_year_value_never_takes_the_years_place() -> None:
    made = bank_tables.tables([ratio("car", "18", "2025-06"), ratio("car", "17", "2024"), ratio("npl", "5", "2025-Q2")])["soundness"]
    car, npl = (next(r for r in made["rows"] if r["what"] == what) for what in ("car", "npl"))
    assert made["years"] == ["2024"] and car["cells"]["2024"]["shown"] == "17%" and [(c["date"], c["shown"]) for c in car["other_dates"]] == [("2025-06", "18%")]
    assert (npl["state"], [c["shown"] for c in npl["cells"].values()], [c["date"] for c in npl["other_dates"]]) == (bank_tables.FOUND, [None], ["2025-Q2"])
    year_end = bank_tables.tables([ratio("car", "18", "2025-12"), ratio("car", "19", "2024-Q4")])["soundness"]
    assert [c["shown"] for c in year_end["rows"][0]["cells"].values()] == ["19%", "18%"]


def test_one_row_of_a_series_is_of_one_definition() -> None:
    made = bank_tables.tables([ratio("npl", "3.1", "2025", method="90 days past due"), ratio("npl", "9.9", "2024", method="stage 3 loans"), ratio("npl", "5", "2023")])["soundness"]
    row = next(r for r in made["rows"] if r["what"] == "npl")
    assert made["years"] == ["2025"] and [c["shown"] for c in row["cells"].values()] == ["3.1%"] and row["method"] == ["90 days past due"]
    assert [(c["date"], c["shown"]) for c in row["other_dates"]] == [("2024", "9.9%"), ("2023", "5%")] and made["apart"] == []
    two = bank_tables.tables([ratio("npl", "3.1", "2025", method="90 days past due"), ratio("npl", "9.9", "2025", method="stage 3 loans"), ratio("npl", "9.7", "2024", method="stage 3 loans")])["soundness"]
    assert [[c["shown"] for c in r["cells"].values()] for r in (*two["rows"][:1], *two["apart"])] == [[None, "3.1%"], ["9.7%", "9.9%"]] or [[c["shown"] for c in r["cells"].values()] for r in (*two["rows"][:1], *two["apart"])] == [["9.7%", "9.9%"], [None, "3.1%"]]


# ── 11. two sources that disagree ──────────────────────────────────────────────────────────────────────────────────
def test_two_sources_that_disagree_are_both_named_at_the_figure() -> None:
    first, second = stored("assets", "900", "2025-12-31", id="f1"), {**stored("assets", "750", "2025-12-31", id="f2", document=2), "label": "international"}
    older, same = stored("assets", "800", "2024-12-31", id="f3", document=2), stored("assets", "900", "2025-12-31", id="f4", document=4)
    row = key(bank_tables.tables([first, second, older, same]), "assets")
    assert (row["field"], row["also"]) == ("f1", [{"kind": bank_tables.ANOTHER, "field": "f2"}])
    assert banks(total(), bank("Gamma Bank", "300"), {**bank_in(2, "Gamma Bank", "450"), "id": "f-press", "label": "press"})["rows"][0]["assets"]["also"] == [{"kind": bank_tables.ANOTHER, "field": "f-press"}]


def test_the_dollar_value_is_calculated_from_the_figure_in_the_row_above_it() -> None:
    shown, other = stored("assets", "900", "2026", id="f1"), stored("assets", "750", "2025-12-31", id="f2", document=2)
    rate = stored("usd_rate", "450", "2025-12-31", "none", id="f3")
    made = bank_tables.tables([shown, other, rate])
    assert key(made, "assets")["field"] == "f1" and made["calculated"] == []
    assert key(made, "assets_usd")["reason"] == "not calculated: total assets is of 2026 and the exchange rate of 2025-12-31"


# ── 12. what no table shows ────────────────────────────────────────────────────────────────────────────────────────
def test_a_share_above_a_hundred_is_not_shown_and_a_total_of_zero_divides_nothing() -> None:
    made = bank_tables.tables([total("900"), bank("Gamma Bank", "1200")])
    assert made["calculated"] == [] and made["largest_banks"]["rows"][0]["share"]["reason"] == "not calculated: the bank's assets are larger than the total assets"
    published = stored("bank_share", "133", "2025-12-31", "one bank", 3, bank="Gamma Bank", id="f9")
    cell = bank_tables.tables([bank("Gamma Bank", "1200"), published])["largest_banks"]["rows"][0]["share"]
    assert (cell["shown"], cell["field"], cell["reason"]) == (None, None, "not shown: a share above 100% is no share")
    zero = bank_tables.tables([total("0"), *five()])
    assert zero["calculated"] == [] and zero["largest_banks"]["rows"][0]["share"]["reason"] == "not calculated: the total assets are zero"
    assert top(zero["largest_banks"])[0][2] == "not calculated: the total assets are zero"
    over = bank_tables.tables([total("400"), *five()])["largest_banks"]
    assert top(over) == [(bank_tables.NOT_FOUND, None, "not calculated: the banks' assets are larger than the total assets")] * 2
    assert bank_tables.tables([stored("top3_share", "120", "2025", id="f8")])["largest_banks"]["top"][0]["reason"] == "not shown: a share above 100% is no share"


def test_the_reason_of_assets_only_in_us_dollars_is_right() -> None:
    usd = {**stored("assets", "2000000000", "2025-12-31", id="f1"), "currency": "USD", "currency_said": "USD"}
    made = bank_tables.tables([usd, stored("gdp", "4000", "2025", "economy", id="f2")])
    assert key(made, "assets")["reason"] == "found only in US dollars: see the next row"
    assert key(made, "assets_to_gdp")["reason"] == "not calculated: total assets is in USD and GDP in peso"
    in_dollars = bank_tables.tables([usd, {**stored("gdp", "4000000000", "2025", "economy", id="f2"), "currency": "USD"}])
    assert key(in_dollars, "assets_to_gdp")["shown"] == "50.0%"


# ── the page ───────────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_page_gets_what_stands_beside_a_figure_with_its_source() -> None:
    first, second = stored("assets", "900", "2025-12-31", id="f1"), stored("assets", "750", "2025-12-31", id="f2", document=2)
    mid = ratio("car", "18", "2025-06", id="f3")
    made = bank_tables.tables([first, second, mid, ratio("car", "17", "2024", id="f4"), bank("Teasdale Bank", "100"), bank_in(3, "Bank of Teasdale", "90")])
    known = {f["id"]: {"field": {**f, "quote": "x", "translation": None}, "press": False} for f in (first, second, mid)}
    known |= {i: {"field": {**bank("Teasdale Bank", "100"), "id": i}, "press": False} for i in banking.rests_on(made) if i not in known}
    page = banking.for_page(made, known, lambda entry: {**entry, "cites": [1]})
    assets = page["key_figures"][1]["cell"]
    assert assets["also"] == [{"kind": "another source", "label": "Total assets", "shown": "750 pesos", "date": "2025-12-31", "rests_on": ["f2"], "cites": [1]}]
    assert page["soundness"]["rows"][0]["other_dates"][0]["shown"] == "18%" and {"f2", "f3"} <= {*banking.rests_on(made)}
    assert "t is not clear whether" in page["largest_banks"]["note"]


def test_the_runs_day_is_the_day_its_last_document_was_opened() -> None:
    later, now = stored("deposit_limit", "100000", "2028-01-01", "none", id="f1"), stored("deposit_limit", "50000", "2026-01-01", "none", id="f2")
    assert check.Record({}, []).day is None
    made = banking.tables([{"field": later}, {"field": now}, {"id": "s1"}], check.Record({}, [], day=TODAY), {}, {})
    assert key(made, "deposit_limit")["field"] == "f2" and fields.parsed(TODAY)


# ── the check of a field (fields.py) ───────────────────────────────────────────────────────────────────────────────
REVIEW = """Bank of Sylvania. Banking sector review, 2025
Total assets of the banking sector were 1.234 billion pesos on 31 December 2025.
Gross domestic product was 2.5 billion pesos in 2025.
Assets of Firefly Bank were 300 billion pesos at the end of 2025.
The deposit insurance limit will rise to 100 thousand pesos from 1 January 2028; it is 50 thousand pesos in 2026.
The capital adequacy ratio of banks fell to 18.4 per cent in 2025 from 19.0 per cent in 2024.
Banking sector indicators, per cent
Indicator | 2023 | 2024 | 2025
Capital adequacy ratio | 17.1 | 17.9 | 18.4
Non-performing loans | 4.2 | 3.6 | 3.1
Assets of banks, 31.12.2025, million pesos
Bank | Assets | Share, %
Firefly Bank | 1,234 | 31.0
Teasdale Bank | 987 | 24.8
The exchange rate was 450 pesos for one US dollar on average in 2025.
Total assets of all banks were 900 billion pesos at the end of 2025.
"""
COMMAS = """Bank of Sampleland. Review
Total assets of banks were 1,234 billion pesos at the end of 2025.
Non-performing loans of banks were 3,1 per cent of loans in 2025.
"""
BARE = """Bank of Sampleland. Note
Total assets of banks were 1,234 billion pesos at the end of 2025.
Banks, 2025, million pesos
Item | Amount
Loans of banks | 2.345
"""
POINTS = """Bank of Sampleland. Bulletin
Total assets of banks were 1.234 billion pesos at the end of 2025.
Deposits of banks were 1.234.567 million pesos at the end of 2025.
"""
ALL = [f"q{n}" for n in range(1, 12)]


def judged(text: str, what: str, value: str, starts: tuple[str, ...], date: str | None, **more: Any) -> dict[str, Any]:
    """The field as the check leaves it: with "rules" when it is left out, with "problems" when it stands."""
    figure = fields.BY_ID[what]
    record = check.Record({1: check.Document(1, "https://sylvania.example/1", "Review", "official", len(text), "en")}, [check.Part("reading-1", 1, 0, text)])
    quote = "\n".join(next(x for x in text.splitlines() if x.startswith(s)) for s in starts)
    given = {"question": f"q{figure.question}", "what": what, "bank": None, "value": value, "scale": "one", "unit": figure.unit, "currency": "pesos" if figure.unit == "currency" else None,
             "date": date, "scope": figure.scopes[0], "document": 1, "quote": quote, "translation": None, "method": None, **more}
    found = fields.check_fields([given], check._Read(record, "reading-1"), ALL)
    return {**found.fields[0], "problems": found.problems} if found.fields else found.left_out[0]


# ── 1. a point or a comma before three digits ──────────────────────────────────────────────────────────────────────
def test_a_point_before_three_digits_is_a_decimal_one_beside_a_scale_word_or_where_the_document_writes_so() -> None:
    assets = judged(REVIEW, "assets", "1.234", ("Total assets of the banking",), "2025-12-31", scale="billion")
    assert fields.amount(assets) == 1_234_000_000 and not assets["problems"]  # never 1,234 billion
    firefly = judged(REVIEW, "bank_assets", "1,234", ("Firefly Bank |",), "2025-12-31", scale="million", bank="Firefly Bank")
    assert fields.amount(firefly) == 1_234_000_000  # the document's decimals have points: its comma parts thousands
    assert fields.amount(judged(POINTS, "assets", "1.234", ("Total assets",), "2025", scale="billion")) == 1_234 * 10 ** 9  # "1.234.567": its points part thousands


def test_a_comma_before_three_digits_is_a_decimal_one_where_the_document_writes_decimals_so() -> None:
    assert fields.amount(judged(COMMAS, "assets", "1,234", ("Total assets",), "2025", scale="billion")) == 1_234_000_000


def test_a_mark_nobody_can_read_leaves_the_field_out() -> None:
    assert judged(BARE, "assets", "1,234", ("Total assets",), "2025", scale="billion")["rules"] == [fields.MARK]
    assert judged(BARE, "loans", "2.345", ("Loans of banks",), "2025", scale="million")["rules"] == [fields.MARK]  # no scale word beside it


# ── 2. the row and the column of a number ──────────────────────────────────────────────────────────────────────────
def test_the_name_of_a_figure_stands_in_the_numbers_own_row_or_column() -> None:
    both = ("Capital adequacy", "Non-performing loans |")
    assert judged(REVIEW, "npl", "18.4", both, "2025")["rules"] == [fields.WHAT]  # the capital row's number
    npl = judged(REVIEW, "npl", "3.1", both, "2025")
    assert (npl["amount"], npl["date"], npl["problems"]) == ("3.1", "2025", [])
    assert judged(REVIEW, "car", "18.4", both, "2025")["amount"] == "18.4"


def test_the_name_of_a_bank_stands_in_the_numbers_own_row() -> None:
    both = ("Firefly Bank |", "Teasdale Bank |")
    assert judged(REVIEW, "bank_assets", "987", both, "2025-12-31", scale="million", bank="Firefly Bank", scope="one bank")["rules"] == [fields.BANK]
    assert fields.amount(judged(REVIEW, "bank_assets", "987", both, "2025-12-31", scale="million", bank="Teasdale Bank", scope="one bank")) == 987_000_000
    assert judged(REVIEW, "bank_share", "24.8", both, "2025-12-31", bank="Firefly Bank", scope="one bank")["rules"] == [fields.BANK]


# ── 6. the year behind the amount ──────────────────────────────────────────────────────────────────────────────────
def test_the_year_that_follows_the_amount_is_its_own() -> None:
    ratio_line = ("The capital adequacy",)
    old = judged(REVIEW, "car", "19.0", ratio_line, "2025")
    assert (old["date"], old["problems"]) == (None, [f"f1: {fields.DATE}"])  # 2025 is nearer, and is the other amount's
    assert (judged(REVIEW, "car", "19.0", ratio_line, "2024")["date"], judged(REVIEW, "car", "18.4", ratio_line, "2025")["date"]) == ("2024", "2025")
    limit = ("The deposit insurance",)
    assert judged(REVIEW, "deposit_limit", "50", limit, "2028-01-01", scale="thousand", scope="none")["date"] is None
    assert judged(REVIEW, "deposit_limit", "50", limit, "2026", scale="thousand", scope="none")["date"] == "2026"
    assert judged(REVIEW, "deposit_limit", "100", limit, "2028-01-01", scale="thousand", scope="none")["date"] == "2028-01-01"


# ── 7. the end of a year ───────────────────────────────────────────────────────────────────────────────────────────
def test_the_end_of_a_year_is_its_last_day_and_an_average_of_a_year_is_no_day() -> None:
    assets = judged(REVIEW, "assets", "900", ("Total assets of all banks",), "2025-12-31", scale="billion")
    assert (assets["date"], assets["problems"]) == ("2025-12-31", [])
    rate = judged(REVIEW, "usd_rate", "450", ("The exchange rate",), "2025-12-31", scope="none")
    assert (rate["date"], rate["problems"]) == ("2025", [f"f1: {fields.DATE_CUT}"])
    made = bank_tables.tables([{**assets, "id": "f1"}, {**rate, "id": "f2"}])
    assert made["calculated"] == [] and key(made, "assets_usd")["reason"] == "not calculated: total assets is of 2025-12-31 and the exchange rate of 2025"


# ── 12. a sentence of one bank ─────────────────────────────────────────────────────────────────────────────────────
def test_a_translation_of_several_rows_names_a_number_only_by_its_own_row() -> None:
    text = ("Banking sector of Freedonia, per cent\nBeholdning | 2023 | 2024 | 2025\nKapitaldekning | 17.1% | 17.9% | 18.4%\nMisligholdte | 4.2% | 3.6% | 3.1%\n\n" + "The words of the page go on here. " * 8)
    rows = ("Kapitaldekning | 17.1% | 17.9% | 18.4%", "Misligholdte | 4.2% | 3.6% | 3.1%")
    quote = "\n".join(rows)
    one_line = "Capital adequacy ratio 17.1% 17.9% 18.4%, non-performing loans 4.2% 3.6% 3.1%"
    by_row = one_line.replace(", ", "\n")
    assert judged(text, "npl", "18.4", ("Kapital",), "2025", quote=quote, translation=one_line)["rules"] == [fields.WHAT]
    assert judged(text, "npl", "18.4", ("Kapital",), "2025", quote=quote, translation=by_row)["rules"] == [fields.WHAT]
    assert judged(text, "npl", "3.1", ("Kapital",), "2025", quote=quote, translation=by_row)["amount"] == "3.1"
    assert judged(text, "npl", "3.1", ("Kapital",), "2025", quote=rows[1], translation="Non-performing loans 4.2% 3.6% 3.1%")["amount"] == "3.1"


@pytest.mark.parametrize("beside", ["Table 2.1", "Section 4.12 of the law", "31.12", "12.2025", "It opens at 10.30."])
def test_a_number_that_is_no_amount_shows_nothing_about_the_decimal_mark(beside: str) -> None:
    assert fields._decimal_marks(f"{beside}\nLoans of banks | 2.345") == frozenset()


@pytest.mark.parametrize(("text", "marks"), [("a ratio of 17.1 per cent", "."), ("17,1 %", ","), ("loans of USD 2,5 only", ","), ("12.25 billion pesos", ".")])
def test_an_amount_shows_the_decimal_mark(text: str, marks: str) -> None:
    assert fields._decimal_marks(text) == frozenset(marks)


def test_a_year_that_belongs_to_another_amount_is_never_this_ones() -> None:
    text = "Deposits of banks were 400 billion pesos, up from 350 billion pesos at the end of 2024. " + "The words of the page go on here. " * 8
    found = judged(text, "deposits", "400", ("Deposits",), "2024-12-31", scale="billion", currency="pesos")
    assert (found["amount"], found["date"]) == ("400000000000", None)
    text = "In 2025 the deposits of banks were 400 billion pesos, up from 350 billion pesos at the end of 2024. " + "The words of the page go on here. " * 8
    assert judged(text, "deposits", "400", ("In 2025",), "2025", scale="billion", currency="pesos")["date"] == "2025"


def test_a_sentence_that_names_one_bank_is_no_figure_of_all_banks() -> None:
    assert judged(REVIEW, "assets", "300", ("Assets of Firefly",), "2025", scale="billion")["rules"] == [fields.ONE_BANK_SAID]
    assert fields.amount(judged(REVIEW, "bank_assets", "300", ("Assets of Firefly",), "2025", scale="billion", bank="Firefly Bank", scope="one bank")) == 300 * 10 ** 9
    assert judged(REVIEW, "car", "18.4", ("The capital adequacy",), "2025")["scope"] == "all banks"
