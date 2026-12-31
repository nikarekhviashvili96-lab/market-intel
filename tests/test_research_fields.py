"""The figures of a "Banking Sector Overview" (the owner's order of 2026-12-30, Part 2): a figure is a field, a field stands
in the row or sentence it quotes, and the tables and every calculated value are made by code from the fields that stand.
The country and its banks are made up (tests/fixtures/research_banking_freedonia.json)."""

from __future__ import annotations

import json
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest

from ingest.research import bank_tables, check, fields, figures, form
from ingest.research import text as t

WHOLE = json.loads((Path(__file__).parent / "fixtures" / "research_banking_freedonia.json").read_text(encoding="utf-8"))
TEXTS = {int(n): d["text"] for n, d in WHOLE["documents"].items()}
QUESTIONS = [f"q{n}" for n in range(1, 12)]
SESSION = "reading-1"
OTHER = """Bank of Freedonia. Notes, 2025
Капитал банковского сектора на 31.12.2025 составил 640 млрд песо.
Commercial banks held assets of 5,000 billion pesos at the end of 2025, after 4,400 billion pesos in 2024.
The banking sector's non-performing loans were 3.1 per cent of loans and its capital adequacy ratio stood at 18.4 per cent in 2025.
Total assets of the banking sector were USD 10.2 billion on 31 December 2025.
Banking sector, 31.12.2025 | Loans, billion pesos | Deposits, billion dollars
All banks | 3,005.8 | 6.7
"""


def read() -> check._Read:
    """Every document of the made-up country read whole by one session; 9 is one of this file."""
    kept = {**{int(n): (d["label"], d["text"]) for n, d in WHOLE["documents"].items()}, 9: ("official", OTHER)}
    documents = {n: check.Document(n, f"https://freedonia.example/{n}", f"Document {n}", label, len(text), "en") for n, (label, text) in kept.items()}
    return check._Read(check.Record(documents, [check.Part(SESSION, n, 0, text) for n, (_, text) in kept.items()]), SESSION)


def line(document: int, start: str) -> str:
    return next(x for x in {**TEXTS, 9: OTHER}[document].splitlines() if x.startswith(start))


def field(what: str, value: str, document: int, start: str, date: str | None, scope: str = "all banks", **more: Any) -> dict[str, Any]:
    figure = fields.BY_ID[what]
    return {"question": f"q{figure.question}", "what": what, "bank": None, "value": value, "scale": "one", "unit": figure.unit,
            "currency": "pesos" if figure.unit == "currency" else None, "date": date, "scope": scope, "document": document,
            "quote": line(document, start), "translation": None, "method": None, **more}


def checked(*given: dict[str, Any]) -> fields.Checked:
    return fields.check_fields(list(given), read(), QUESTIONS)


def stored(what: str, amount: str | None, date: str | None, scope: str | None = "all banks", document: int = 1, **more: Any) -> dict[str, Any]:
    """A field that stands, as the check stores it."""
    figure = fields.BY_ID[what]
    money = figure.unit == "currency"
    return {"id": more.pop("id", f"f{what}{date}{document}{more.get('bank', '')}"), "what": what, "bank": None, "value": amount, "amount": amount, "scale": "one", "unit": figure.unit,
            "currency": "peso" if money else None, "currency_said": "pesos" if money else None, "date": date, "scope": scope, "document": document, "label": "official", "method": None, **more}


def key(tables: dict[str, Any], what: str) -> dict[str, Any]:
    return next(r for r in tables["key_figures"] if r["what"] == what)


# ── 1. the whole made-up example ───────────────────────────────────────────────────────────────────────────────────
def test_the_whole_example_is_what_code_makes_of_it() -> None:
    found = fields.check_fields(WHOLE["given"], read(), QUESTIONS)
    assert {"fields": found.fields, "left_out": found.left_out, "problems": found.problems} == WHOLE["checked"]
    assert bank_tables.tables(found.fields, WHOLE["refused"]) == WHOLE["tables"]
    assert not found.left_out and len(found.fields) == len(WHOLE["given"])
    json.dumps(WHOLE["tables"])  # plain data


def test_the_form_of_a_field_is_a_closed_schema_and_the_example_has_it() -> None:
    assert all(not form.shape_problems(given, fields.FIELD) for given in WHOLE["given"])
    assert form.shape_problems({**WHOLE["given"][0], "estimate": "about 20"}, fields.FIELD)
    assert {f.question for f in fields.FIGURES} == {1, 2, 3, 4, 5, 8} and [f.id for f in fields.for_question(3)] == ["state_share", "foreign_share", "private_share"]
    assert set(bank_tables.KEY) - {"assets_usd"} <= set(fields.BY_ID) and set(bank_tables.SOUNDNESS) <= set(fields.BY_ID)


# ── 2. a field stands ──────────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("given", [
    field("assets", "5,120.4", 1, "Total", "2025-12-31", scale="billion"),  # the unit in the line above the table, the date in the column's heading
    field("assets", "5120.4", 1, "Total", "2025-12-31", scale="billion"), field("assets", "5,120,400", 1, "Total", "2025-12-31", scale="million"),
    field("banks", "19", 1, "Number", "2024-12-31"), field("car", "18.4", 2, "Capital", "2025", "commercial banks"),
    field("loans", "3,005.8", 9, "All banks", "2025-12-31", scale="billion"),  # the unit in the heading of its column
    field("deposits", "6.7", 9, "All banks", "2025-12-31", scale="billion", currency="dollars"),
    field("npl", "3.1", 9, "The banking sector's", "2025"), field("car", "18.4", 9, "The banking sector's", "2025"),  # "stood at 18.4 per cent"
    field("assets", "10.2", 9, "Total assets of", "2025-12-31", scale="billion", currency="USD"),
    field("assets", "5,000", 9, "Commercial banks held", "2025", "commercial banks", scale="billion"),
    field("bank_assets", "64", 5, "The Daily", "2025-06", "one bank", bank="Teasdale Bank", scale="billion"),
    field("bank_owner", "Teasdale family", 5, "The Daily", "2025", "one bank", bank="Teasdale Bank"),
    field("bank_systemic", "no", 3, "Chicolini", "2025-12-31", "one bank", bank="Chicolini Bank"),
])
def test_a_field_stands_whole(given: dict[str, Any]) -> None:
    found = checked(given)
    assert not found.left_out and not found.problems
    assert {k: found.fields[0][k] for k in given if k != "currency"} == {k: v for k, v in given.items() if k != "currency"}


def test_what_the_check_stores_of_a_field() -> None:
    (kept,) = checked(field("assets", "5,120.4", 1, "Total", "2025-12-31", scale="billion")).fields
    assert (kept["id"], kept["amount"], kept["currency"], kept["currency_said"], kept["label"]) == ("f1", "5120400000000.0", "peso", "pesos", "official")
    assert fields.amount(kept) == Decimal("5120.4") * 10 ** 9
    assert checked(field("bank_owner", "Teasdale family", 5, "The Daily", "2025", "one bank", bank="Teasdale Bank")).fields[0]["label"] == "press"


def test_a_row_in_another_language_stands_by_its_translation() -> None:
    given = field("assets", "640", 9, "Капитал", "2025-12-31", scale="billion", translation="The assets of the banking sector on 31.12.2025 were 640 billion pesos.")
    assert checked(given).fields and checked({**given, "translation": None}).left_out[0]["rules"] == [fields.VALUE]
    assert checked({**given, "translation": "The assets of the banking sector on 31.12.2025 were 650 billion pesos."}).left_out[0]["rules"] == ["numbers of a translation"]


def test_stood_at_is_an_amount_and_at1_is_a_name() -> None:
    said = t.fold("The ratio stood at 3.1% and AT1 capital at 2 billion pesos.")
    assert [(str(x.value), x.unit) for x in figures.amounts(said)] == [("3.1", "%"), ("2", "peso")]


# ── 3. a field is left out ─────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize(("given", "rule"), [
    (field("assets", "5,120.5", 1, "Total", "2025-12-31", scale="billion"), fields.VALUE),  # another number
    (field("assets", "5,120.4", 1, "Total", "2025-12-31", scale="million"), fields.VALUE),  # a thousand times less
    (field("assets", "5,120.4", 1, "Total", "2025-12-31", scale="billion", currency="US dollars"), fields.VALUE),  # another currency
    (field("deposits", "6.7", 9, "All banks", "2025-12-31", scale="billion", currency="USD"), fields.VALUE),  # "dollars" is not told as US dollars
    (field("car", "18.4", 1, "Total", "2025"), fields.VALUE),  # no per cent there
    (field("npl", "18.4", 2, "Capital", "2025", "commercial banks"), fields.WHAT),  # the capital ratio told as bad loans
    (field("lcr", "3.1", 2, "Non-performing", "2025", "commercial banks"), fields.WHAT),
    (field("bank_assets", "980,500", 3, "Sylvania", "2025-12-31", "one bank", bank="Firefly Bank", scale="million"), fields.BANK),  # another bank's row
    (field("bank_owner", "Firefly Group", 3, "Sylvania", "2025-12-31", "one bank", bank="Sylvania Commercial Bank"), fields.VALUE),
    (field("assets", "5,120.4", 1, "Total", "2025-12-31", scale="billion", quote="Total assets | 4,480.0 | 5,120.4 | 5,900.0"), check.QUOTE_NOT_READ),
    ({**field("assets", "5,120.4", 1, "Total", "2025-12-31", scale="billion"), "document": 7}, check.DOCUMENT_NOT_READ),
    (field("assets", "5,120.4", 1, "Total", "2025-12-31", scale="billion", question="q12"), check.OTHER_QUESTION),
    (field("assets", "5,120.4", 1, "Total", "31.12.2025", scale="billion"), fields.FORM),  # the date in no form code reads
    (field("assets", "about 5,120.4", 1, "Total", "2025-12-31", scale="billion"), fields.FORM),  # words in the number
    (field("assets", "4,480.0 to 5,120.4", 1, "Total", "2025-12-31", scale="billion"), fields.FORM),
    (field("assets", "5,120.4", 1, "Total", "2025-12-31", scale="billion", currency=None), fields.FORM),
    (field("assets", "5,120.4", 1, "Total", "2025-12-31", "economy", scale="billion"), fields.FORM),  # a scope the figure has not
    (field("bank_assets", "980,500", 3, "Sylvania", "2025-12-31", "one bank", scale="million"), fields.FORM),  # a bank's figure without the bank
    (field("car", "18.4", 2, "Capital", "2025", "commercial banks", unit="currency"), fields.FORM),
    (field("bank_systemic", "probably", 3, "Chicolini", "2025-12-31", "one bank", bank="Chicolini Bank"), fields.FORM),
    (field("assets", "5,120.4", 1, "Total", "2025-12-31", scale="billion", method="see https://freedonia.example"), check.PLAIN_TEXT),
])
def test_a_field_is_left_out_with_its_rule(given: dict[str, Any], rule: str) -> None:
    found = checked(given)
    assert not found.fields and found.left_out[0]["rules"] == [rule] and found.rules[rule] == 1
    assert found.left_out[0]["id"] == "f1" and found.left_out[0]["value"] == given["value"]  # as given, for the owner's eyes


def test_an_entry_of_another_form_costs_itself_only_and_ids_count_on() -> None:
    good = field("banks", "17", 1, "Number", "2025-12-31")
    found = fields.check_fields([{"what": "banks", "value": 17}, good, "banks: 17", {**good, "estimate": "20"}], read(), QUESTIONS)
    assert [f["id"] for f in found.fields] == ["f2"] and [(f["id"], f["rules"]) for f in found.left_out] == [("f1", [fields.FORM]), ("f3", [fields.FORM]), ("f4", [fields.FORM])]
    later = fields.check_fields([good], read(), QUESTIONS, found)
    assert later is found and [f["id"] for f in found.fields] == ["f2", "f5"]
    assert fields.check_fields(None, read(), QUESTIONS).fields == []


# ── 4. a field stays and loses what does not stand ─────────────────────────────────────────────────────────────────
@pytest.mark.parametrize(("given", "date", "scope", "rule"), [
    (field("car", "18.4", 2, "Capital", "2023", "commercial banks"), None, "commercial banks", fields.DATE),  # the year of another column
    (field("assets", "4,480.0", 1, "Total", "2025-12-31", scale="billion"), None, "all banks", fields.DATE),
    (field("assets", "5,000", 9, "Commercial banks held", "2024", "commercial banks", scale="billion"), None, "commercial banks", fields.DATE),  # the year of the other amount
    (field("gdp", "9,850", 2, "The gross", "2026", "economy", scale="billion"), None, "economy", fields.DATE),
    (field("car", "18.4", 2, "Capital", "2025-12-31", "commercial banks"), "2025", "commercial banks", fields.DATE_CUT),  # the table says the year only
    (field("car", "18.4", 2, "Capital", "2025-Q4", "commercial banks"), "2025", "commercial banks", fields.DATE_CUT),
    (field("assets", "10.2", 9, "Total assets of", "2025-12-30", scale="billion", currency="USD"), "2025-12", "all banks", fields.DATE_CUT),  # another day
    (field("bank_assets", "64", 5, "The Daily", "2025-06-30", "one bank", bank="Teasdale Bank", scale="billion"), "2025-06", "one bank", fields.DATE_CUT),
    (field("car", "18.4", 2, "Capital", "2025"), "2025", None, fields.SCOPE),  # the table is of commercial banks
    (field("assets", "5,120.4", 1, "Total", "2025-12-31", "commercial banks", scale="billion"), "2025-12-31", None, fields.SCOPE),
    (field("assets", "5,120.4", 1, "Total", "2025-12-31", "systemically important banks", scale="billion"), "2025-12-31", None, fields.SCOPE),
])
def test_a_date_or_a_scope_that_does_not_stand_is_taken_off_and_the_field_stays(given: dict[str, Any], date: str | None, scope: str | None, rule: str) -> None:
    found = checked(given)
    assert not found.left_out and (found.fields[0]["date"], found.fields[0]["scope"]) == (date, scope)
    assert found.problems == [f"f1: {rule}"] and found.fields[0]["amount"] is not None


def test_a_change_of_method_stands_in_the_same_document_or_is_not_said() -> None:
    said = "From 2023 non-performing loans are counted by the 90 days past due rule."
    assert checked(field("npl", "3.1", 2, "Non-performing", "2025", "commercial banks", method=said)).fields[0]["method"] == said
    found = checked(field("npl", "3.1", 2, "Non-performing", "2025", "commercial banks", method="From 2024 non-performing loans are counted by a new rule."))
    assert found.fields[0]["method"] is None and found.problems == [f"f1: {fields.METHOD}"]


# ── 5. the tables ──────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_missing_figure_is_a_row_that_says_not_found_or_that_the_site_refused() -> None:
    """"Refused" only for the figure that was sought at the site that refused (the owner's order of 2026-12-31, point 2)."""
    made = bank_tables.tables([], {"loans": ["statistics.freedonia.example", "statistics.freedonia.example"], "car": ["bank.freedonia.example"]})
    assert [r["what"] for r in made["key_figures"]] == list(bank_tables.KEY)
    assert all(r["value"] is None and r["shown"] is None for r in made["key_figures"])  # never an estimate
    assert [r["what"] for r in made["key_figures"] if r["state"] == bank_tables.REFUSED] == ["car", "loans"]
    assert key(made, "loans")["hosts"] == ["statistics.freedonia.example"] and key(made, "banks")["state"] == bank_tables.NOT_FOUND and key(made, "banks")["hosts"] == []
    assert made["largest_banks"]["rows"] == [] and {r["state"] for r in made["largest_banks"]["top"]} == {bank_tables.NOT_FOUND}
    assert made["soundness"]["years"] == [] and made["calculated"] == []
    assert made["soundness"]["rows"] == [] and "Total capital ratio" in made["soundness"]["missing"]  # no row in which everything is empty


def test_assets_to_gdp_only_from_two_figures_of_one_year_in_one_currency() -> None:
    assets, gdp = stored("assets", "5120400000000", "2025-12-31", id="f1"), stored("gdp", "9850000000000", "2025", "economy", id="f2")
    made = bank_tables.tables([assets, gdp])
    row = key(made, "assets_to_gdp")
    assert (row["state"], row["shown"], row["calculation"], row["field"]) == (bank_tables.CALCULATED, "52.0%", "c1", None)
    assert made["calculated"] == [{"id": "c1", "what": "assets_to_gdp", "value": bank_tables._plain(Decimal("5120400000000") / Decimal("9850000000000") * 100), "unit": "%", "currency": None,
                                   "shown": "52.0%", "formula": "total assets divided by GDP of the same year", "of": ["f1", "f2"], "documents": [1], "date": "2025-12-31", "scope": "all banks"}]
    for other, reason in (({**gdp, "date": "2024"}, "not calculated: total assets is of 2025-12-31 and GDP of 2024"), ({**gdp, "currency": "USD"}, "not calculated: total assets is in peso and GDP in USD"),
                          ({**gdp, "date": None}, "not calculated: the date of GDP is not confirmed"), ({**gdp, "scope": None}, "not calculated: the scope of GDP is not confirmed"),
                          ({**gdp, "amount": "0"}, "not calculated: GDP is zero")):
        row = key(bank_tables.tables([assets, other]), "assets_to_gdp")
        assert (row["state"], row["value"], row["reason"]) == (bank_tables.NOT_FOUND, None, reason)
    assert key(bank_tables.tables([assets]), "assets_to_gdp")["reason"] == "not calculated: GDP is not in the report"
    assert key(bank_tables.tables([{**assets, "scope": None}, gdp]), "assets_to_gdp")["reason"] == "not calculated: the scope of total assets is not confirmed"
    published = stored("assets_to_gdp", "51.7", "2025", id="f3")
    assert key(bank_tables.tables([assets, gdp, published]), "assets_to_gdp")["field"] == "f3"  # what a source publishes is not calculated again


def test_us_dollars_only_from_a_rate_of_the_same_date_or_a_published_figure() -> None:
    assets, rate = stored("assets", "5120400000000", "2025-12-31", id="f1"), stored("usd_rate", "512.04", "2025-12-31", "none", id="f2")
    row = key(bank_tables.tables([assets, rate]), "assets_usd")
    assert (row["state"], row["value"], row["shown"], row["currency"]) == (bank_tables.CALCULATED, "10000000000", "10,000,000,000 USD", "USD")
    assert key(bank_tables.tables([assets, {**rate, "date": "2025"}]), "assets_usd")["reason"] == "not calculated: total assets is of 2025-12-31 and the exchange rate of 2025"
    assert key(bank_tables.tables([assets, {**rate, "date": "2025-12-30"}]), "assets_usd")["state"] == bank_tables.NOT_FOUND
    assert key(bank_tables.tables([assets]), "assets_usd")["reason"] == "not calculated: the exchange rate is not in the report"
    in_dollars = {**stored("assets", "10200000000", "2025-12-31", id="f3"), "currency": "USD", "currency_said": "USD", "value": "10.2", "scale": "billion"}
    made = bank_tables.tables([assets, rate, in_dollars])
    assert (key(made, "assets_usd")["field"], key(made, "assets_usd")["shown"], key(made, "assets")["field"]) == ("f3", "10.2 billion USD", "f1") and made["calculated"] == []


def test_loans_to_deposits_only_of_one_date_and_one_scope() -> None:
    loans, deposits = stored("loans", "3005.8", "2025-12-31", id="f1"), stored("deposits", "3420.0", "2025-12-31", id="f2")
    assert key(bank_tables.tables([loans, deposits]), "loans_to_deposits")["shown"] == "87.9%"
    assert key(bank_tables.tables([loans, {**deposits, "scope": "commercial banks"}]), "loans_to_deposits")["reason"] == "not calculated: loans is of all banks and deposits of commercial banks"
    assert key(bank_tables.tables([loans, {**deposits, "date": "2025-09-30"}]), "loans_to_deposits")["state"] == bank_tables.NOT_FOUND
    older = [stored("loans", "2610.5", "2024-12-31", id="f3"), stored("deposits", "3100.2", "2024-12-31", id="f4")]
    made = bank_tables.tables([loans, {**deposits, "date": "2025-09-30"}, *older])  # the newest pair that fits, not the newest two
    assert made["calculated"][0]["of"] == ["f3", "f4"] and key(made, "loans_to_deposits")["date"] == "2024-12-31"


def test_the_arithmetic_is_decimal_and_only_the_shown_value_is_rounded() -> None:
    made = bank_tables.tables([stored("loans", "0.1", "2025-12-31", id="f1"), stored("deposits", "0.3", "2025-12-31", id="f2")])
    assert made["calculated"][0]["value"] == "33.33333333333333333333333333" and made["calculated"][0]["shown"] == "33.3%"
    made = bank_tables.tables([stored("loans", "1.1", "2025-12-31", id="f1"), stored("deposits", "1.0", "2025-12-31", id="f2")])
    assert made["calculated"][0]["value"] == "110"  # with binary floats 110.00000000000001


def bank(name: str, assets: str, date: str = "2025-12-31", **more: Any) -> dict[str, Any]:
    return stored("bank_assets", assets, date, "one bank", 3, bank=name, id=f"f-{name}", **more)


def test_the_largest_banks_are_ranked_on_one_date_and_at_most_ten() -> None:
    names = [f"Bank {chr(65 + n)}" for n in range(12)]
    made = bank_tables.tables([*(bank(name, str(100 + n)) for n, name in enumerate(names)), bank("Old Bank", "900", "2024-12-31"),
                               stored("bank_owner", "Rufus Holding", "2025", "one bank", 3, bank="JSC Bank L", id="f-owner")])["largest_banks"]
    # the fullest name a source gives: "JSC Bank L" and "Bank L" are one bank; the largest bank is of another date and stands below, never cut off
    assert [r["bank"] for r in made["rows"]] == ["JSC Bank L", *reversed(names[3:11]), "Old Bank"]
    assert made["date"] == "2025-12-31" and len(made["rows"]) == bank_tables.MOST_BANKS and made["rows"][0]["owner"]["shown"] == "Rufus Holding"
    assert made["rows"][0]["systemic"]["state"] == bank_tables.NOT_FOUND and made["rows"][1]["owner"]["state"] == bank_tables.NOT_FOUND
    few = bank_tables.tables([bank("Bank A", "100"), bank("Bank B", "90"), bank("Old Bank", "900", "2024-12-31")])["largest_banks"]
    assert [r["bank"] for r in few["rows"]] == ["Bank A", "Bank B", "Old Bank"] and few["date"] == "2025-12-31"  # a bank of another date is ranked with none


def test_a_market_share_is_calculated_from_the_total_of_the_same_date_only() -> None:
    total = stored("assets", "1000", "2025-12-31", id="f1")
    made = bank_tables.tables([total, bank("Bank A", "250"), bank("Bank C", "300"), bank("Bank B", "100", "2025-06-30")])
    second, first, third = made["largest_banks"]["rows"]
    assert (first["bank"], first["share"]["state"], first["share"]["shown"]) == ("Bank A", bank_tables.CALCULATED, "25.0%")
    assert next(c for c in made["calculated"] if c["id"] == first["share"]["calculation"])["of"] == ["f-Bank A", "f1"] and second["share"]["shown"] == "30.0%"
    assert (third["share"]["state"], third["share"]["reason"]) == (bank_tables.NOT_FOUND, "not calculated: the bank's assets and the total assets do not stand on one date")
    assert bank_tables.tables([{**total, "date": "2025"}, bank("Bank A", "250")])["calculated"] == []
    assert bank_tables.tables([{**total, "scope": None}, bank("Bank A", "250")])["calculated"] == []
    assert bank_tables.tables([{**total, "currency": "USD"}, bank("Bank A", "250")])["calculated"] == []
    published = stored("bank_share", "24.6", "2025-12-31", "one bank", 3, bank="Bank A", id="f9")
    made = bank_tables.tables([total, bank("Bank A", "250"), published])
    assert made["largest_banks"]["rows"][0]["share"]["field"] == "f9" and made["calculated"] == []


def test_the_top_three_and_five_need_the_total_and_five_banks_on_one_date() -> None:
    total = stored("assets", "1000", "2025-12-31", id="f1")
    five = [bank(f"Bank {c}", str(a)) for c, a in zip("ABCDE", (300, 200, 100, 50, 25), strict=True)]
    top = bank_tables.tables([total, *five])["largest_banks"]["top"]
    assert [(r["what"], r["state"], r["shown"]) for r in top] == [("top3_share", bank_tables.CALCULATED, "60.0%"), ("top5_share", bank_tables.CALCULATED, "67.5%")]
    calculated = bank_tables.tables([total, *five])["calculated"]
    assert calculated[-2]["of"] == ["f-Bank A", "f-Bank B", "f-Bank C", "f1"] and calculated[-1]["formula"] == "the assets of the 5 largest banks of this table divided by the total assets of the same date"
    for fewer in ([total, *five[:4]], [total, *five[:4], bank("Bank E", "25", "2025-06-30")], five, [{**total, "date": "2025-06-30"}, *five]):
        top = bank_tables.tables(fewer)["largest_banks"]["top"]
        assert [(r["state"], r["value"], r["reason"]) for r in top] == [(bank_tables.NOT_FOUND, None, "not calculated: the total assets and at least 5 banks do not stand on one date")] * 2
    published = stored("top3_share", "58", "2025", id="f8")
    assert bank_tables.tables([total, *five, published])["largest_banks"]["top"][0]["field"] == "f8"


def ratio(what: str, value: str, date: str | None, document: int = 2, scope: str | None = "commercial banks", **more: Any) -> dict[str, Any]:
    return stored(what, value, date, scope, document, **more)


def test_a_series_is_of_one_source_and_one_scope_and_a_second_source_stands_apart() -> None:
    first = [ratio("car", v, y) for y, v in (("2021", "19.8"), ("2022", "20.1"), ("2023", "18.9"), ("2025", "18.4"))]
    second = [ratio("car", v, y, 4, "all banks", label="international") for y, v in (("2024", "18.6"), ("2025", "18.3"))]
    made = bank_tables.tables([*first, *second])["soundness"]
    row = made["rows"][0]
    assert made["years"] == ["2021", "2022", "2023", "2024", "2025"] and (row["what"], row["document"], row["scope"]) == ("car", 2, "commercial banks")
    assert [row["cells"][y]["shown"] for y in made["years"]] == ["19.8%", "20.1%", "18.9%", None, "18.4%"]  # the other source's 2024 never fills the gap
    assert row["missing"] == ["2024"] and row["cells"]["2024"]["state"] == bank_tables.NOT_FOUND and {c["document"] for c in row["cells"].values()} == {2, None}
    (apart,) = made["apart"]
    assert (apart["document"], apart["scope"], apart["missing"]) == (4, "all banks", ["2021", "2022", "2023"]) and apart["cells"]["2024"]["shown"] == "18.6%"
    other_scope = bank_tables.tables([*first, ratio("car", "17.0", "2024", 2, "all banks")])["soundness"]
    assert other_scope["rows"][0]["cells"]["2024"]["value"] is None and other_scope["apart"][0]["scope"] == "all banks"  # one source, two definitions


def test_a_series_has_five_years_at_most_and_a_figure_without_a_date_is_in_none() -> None:
    made = bank_tables.tables([*(ratio("npl", "5", str(y)) for y in range(2018, 2026)), ratio("npl", "9", None, 4), ratio("roa", "2", "2025-09-30"), ratio("roa", "3", "2025-12-31")])
    sound = made["soundness"]
    assert sound["years"] == ["2021", "2022", "2023", "2024", "2025"] and sound["apart"] == []
    roa = next(r for r in sound["rows"] if r["what"] == "roa")
    assert roa["cells"]["2025"]["date"] == "2025-12-31" and roa["missing"] == ["2021", "2022", "2023", "2024"]  # the newest of a year
    undated = bank_tables.tables([ratio("npl", "9", None, 4)])
    assert undated["soundness"]["years"] == [] and key(undated, "npl")["shown"] == "9%" and key(undated, "npl")["date"] is None  # shown, with no date


def test_the_local_liquidity_ratio_is_asked_for_only_where_there_is_no_lcr_and_no_nsfr() -> None:
    local = fields.BY_ID["liquidity"].label  # a ratio that was not found has no row: it is named in "missing"
    assert local in bank_tables.tables([])["soundness"]["missing"]
    assert local not in bank_tables.tables([ratio("lcr", "182", "2025")])["soundness"]["missing"]


def test_a_change_of_method_the_source_names_is_said_in_its_row() -> None:
    made = bank_tables.tables([ratio("npl", "4.4", "2023", method="From 2023 by the 90 days rule."), ratio("npl", "5.2", "2022")])
    assert next(r for r in made["soundness"]["rows"] if r["what"] == "npl")["method"] == ["From 2023 by the 90 days rule."]


def test_the_key_figure_is_the_newest_of_the_best_source_and_the_others_are_named() -> None:
    press = {**stored("banks", "18", "2025-12-31", id="f1", document=5), "label": "press"}
    made = bank_tables.tables([press, stored("banks", "17", "2025-12-31", id="f2"), stored("banks", "19", "2024-12-31", id="f3"), stored("banks", "16", None, id="f4"),
                               {**stored("banks", "15", "2026-03-31", id="f5"), "scope": None}])
    row = key(made, "banks")
    # the review of 2026-12-31: the newest period stands first; a missing scope only breaks a tie within one date
    assert (row["field"], row["shown"], row["scope"], row["others"]) == ("f5", "15", None, ["f2", "f1", "f3", "f4"])
    assert key(bank_tables.tables([press]), "banks")["source_label"] == "press"
    calculated = bank_tables.tables([{**stored("loans", "1", "2025", id="f1"), "label": "press"}, stored("deposits", "2", "2025", id="f2")])
    assert key(calculated, "loans_to_deposits")["source_label"] == "press"  # as good as its worse source
