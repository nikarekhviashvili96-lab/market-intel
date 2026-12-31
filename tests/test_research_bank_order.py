"""The owner's order of 2026-12-31 on the tables of a "Banking Sector Overview" (D-768), point by point. The country, its
banks and its sites are made up (tests/research_banking.py); no figure, bank or address of a real country stands here."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from decimal import Decimal

import pytest

from ingest.research import bank_tables, banking, check, fields, reader, report, roles, rounds, skills, store
from tests import research_banking as b
from tests.test_research_banking import given_to
from tests.test_research_fields import bank, key, ratio, stored


@pytest.fixture
def run(tmp_path: Path) -> Path:
    return b.whole(tmp_path)


def of_five(folder: Path) -> str:
    return next(s for s, ids in rounds.given(folder).items() if "q5" in ids)


def refused(folder: Path, said: Any, session: str | None = None) -> dict[str, list[str]]:
    record = reader.checked(folder)
    return banking.refused(record, rounds.given(folder), {session or of_five(folder): {"refused_for": said}})


# ── 2. "the site refused us" ───────────────────────────────────────────────────────────────────────────────────────
def test_a_refusal_is_said_of_the_figure_that_was_sought_there_and_of_no_other() -> None:
    made = bank_tables.tables([], {"loans": ["statistics.freedonia.example"]})
    assert (key(made, "loans")["state"], key(made, "loans")["hosts"]) == (bank_tables.REFUSED, ["statistics.freedonia.example"])
    others = [r for r in made["key_figures"] if r["what"] != "loans"]
    assert {r["state"] for r in others} == {bank_tables.NOT_FOUND} and not any(r["hosts"] for r in others)  # the deposit insurance limit too
    assert made["refused_hosts"] == ["statistics.freedonia.example"]  # said once, under the tables
    assert bank_tables.tables([])["refused_hosts"] == []


def test_a_refusal_counts_only_as_the_record_has_it(run: Path) -> None:
    assert refused(run, [{"refusal": 1, "what": ["loans_household", "deposits"]}]) == {"loans_household": ["www.fsb.org"], "deposits": ["www.fsb.org"]}
    assert refused(run, None) == {} and refused(run, []) == {}  # a session that names no figure: nothing is "refused"
    assert refused(run, [{"refusal": 2, "what": ["loans"]}]) == {}  # no such refusal in the record
    assert refused(run, [{"refusal": 1, "what": ["npl"]}]) == {}  # no figure of this session's questions
    assert refused(run, [{"refusal": 1, "what": ["loans"], "more": 1}, "x", {"refusal": "1", "what": ["loans"]}]) == {}  # another form
    other = next(s for s in roles.READING if s != of_five(run) and any(banking.wanted(q) for q in rounds.given(run)[s]))
    own = [f["what"] for q in rounds.given(run)[other] for f in banking.wanted(q)]
    assert refused(run, [{"refusal": 1, "what": own[:1]}], other) == {}  # that session did not meet the refusal


def test_the_page_names_the_site_once_and_one_cell_says_refused(run: Path) -> None:
    row = store.judge(b.result(run), b.REQUEST, "7")
    assert row.body
    made = row.body["banking"]
    states = {r["label"]: r["cell"]["state"] for r in made["key_figures"]}
    assert [label for label, state in states.items() if state == "refused"] == ["Loans to households"]
    assert states["Loans in foreign currency, share"] == "not found" and made["refused_hosts"] == ["www.fsb.org"]


def test_a_refusal_never_ends_the_search(tmp_path: Path) -> None:
    b.started(tmp_path)
    b.read_by_all(tmp_path)
    b.write(tmp_path, roles.LEAD_SECOND, {"questions": [], "thin": [], "bodies": []})
    sent = rounds.second(tmp_path, "Freedonia", b.NOW)
    asked = {q["id"]: q for name in sent for q in given_to(tmp_path, name)["questions"]}
    assert "loans_household" in {f["what"] for f in asked["q5"]["fields"]}  # refused in the first round, asked again in the second
    task = skills.compose("reading-1")
    assert "`refused_for`" in task and "A refusal never ends the search" in task


# ── 1. the newest figures ──────────────────────────────────────────────────────────────────────────────────────────
DAY = "2026-12-31"


def said(*found: dict[str, Any]) -> list[dict[str, Any]]:
    return [{"field": f} for f in found]


@pytest.mark.parametrize("date, old", [("2024-08", True), ("2025-11-30", True), ("2025", False), ("2025-12-31", False), ("2025-Q3", True), ("2025-Q4", False), ("2024", True), (None, False)])
def test_a_figure_is_old_when_its_period_ended_more_than_twelve_months_before_the_run(date: str | None, old: bool) -> None:
    assert fields.is_old(date, DAY) is old and not fields.is_old(date, None)


def test_an_old_figure_is_wanted_again_and_the_newest_of_two_counts() -> None:
    old, new = stored("assets", "900", "2024-08-31", id="f1"), stored("assets", "1000", "2026-09-30", id="f2")
    assert "assets" not in banking.missing(said(old))["q1"]  # without the run's day nobody can say
    assert "assets" in banking.missing(said(old), DAY)["q1"] and banking.old(said(old), DAY) == {"assets": "2024-08-31"}
    assert "assets" not in banking.missing(said(old, new), DAY)["q1"] and banking.old(said(old, new), DAY) == {}
    whole = said(old, stored("banks", "17", "2026-09"), stored("gdp", "5000", "2024", "economy"))
    assert "q1" not in banking.without_a_needed_one(whole) and "q1" in banking.without_a_needed_one(whole, DAY)
    undated = said(stored("assets", "1000", None))  # found, but its date stands nowhere beside it: nobody can say how new it is
    assert "assets" in banking.missing(undated, DAY)["q1"] and "assets" not in banking.missing(undated)["q1"]
    limit = said(stored("deposit_limit", "50000", "2019", "none"))
    assert "deposit_limit" not in banking.missing(limit, DAY).get("q8", [])  # a limit of a law may be old and in force


def test_an_old_figure_says_newest_found_in_its_cell() -> None:
    made = bank_tables.tables([stored("assets", "900", "2024-08-31"), stored("banks", "17", "2026-09"), stored("deposit_limit", "50000", "2019", "none"),
                               bank("Alpha Bank", "400", "2024-08-31")], today=DAY)
    assert key(made, "assets")["newest_found"] is True and "newest_found" not in key(made, "banks") and "newest_found" not in key(made, "deposit_limit")
    assert made["largest_banks"]["rows"][0]["assets"]["newest_found"] is True
    assert "newest_found" not in key(bank_tables.tables([stored("assets", "900", "2024-08-31")]), "assets")


def test_a_later_round_is_told_which_figure_must_be_newer(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    b.started(tmp_path)
    b.read_by_all(tmp_path)
    b.write(tmp_path, roles.LEAD_SECOND, {"questions": [], "thin": [], "bodies": []})
    monkeypatch.setattr(rounds, "_today", lambda now: "2027-06-30")  # the made-up figures are of the end of 2025
    sent = rounds.second(tmp_path, "Freedonia", b.NOW)
    asked = {q["id"]: q for name in sent for q in given_to(tmp_path, name)["questions"]}
    newer = {f["what"]: f.get("newer_than") for f in asked["q1"]["fields"]}
    assert newer["assets"] == "2025-12-31" and "q1" in rounds.third(tmp_path, "Freedonia", b.NOW) + [q for ids in sent.values() for q in ids]


def test_the_readers_go_to_the_statistics_first() -> None:
    task = skills.compose("reading-1")
    assert "statistics section of the central bank's or the supervisor's own site FIRST" in task and "`newer_than`" in skills.compose(roles.AGAIN[0])
    assert "older than twelve months is not the newest" in task


# ── 3. the tables and the text agree ───────────────────────────────────────────────────────────────────────────────
REPORT = """Deposit Fund of Freedonia. Annual report 2025
Deposits of one person are insured up to 50,000 pesos at each bank since 2025.
Foreign-owned banks held 39.5 per cent of the assets of all banks at the end of 2025.
Loans in foreign currency were 41.0 per cent of all loans of banks and deposits in foreign currency 52.0 per cent of all deposits of banks in 2025.
The assets of all banks were about 5,000 billion pesos in 2025, the governor said.
"""
LINES = REPORT.splitlines()
ALL = [f"q{n}" for n in range(1, 12)]


def read_of(text: str = REPORT) -> check._Read:
    document = check.Document(1, "https://fund.freedonia.example/report", "Annual report", "official", len(text), "en")
    return check._Read(check.Record({1: document}, [check.Part("reading-1", 1, 0, text)]), "reading-1")


def told(question: int, text: str, value: str, line: int, date: str | None = "2025", applies: str = "now") -> dict[str, Any]:
    return {"id": f"s{question}{line}", "session": "reading-1", "question": f"q{question}", "text": text, "figure": {"value": value, "date": date, "applies": applies},
            "quotes": [{"document": 1, "text": LINES[line], "translation": None}]}


LIMIT = told(8, "Deposits are insured up to 50,000 pesos for one person at each bank.", "50,000 pesos", 1)
FOREIGN = told(3, "Foreign-owned banks held 39.5 per cent of the assets of all banks at the end of 2025.", "39.5 per cent", 2, "the end of 2025")
BOTH = told(5, "Loans in foreign currency were 41.0 per cent of loans, and deposits in foreign currency 52.0 per cent of deposits.", "41.0 per cent", 3)
LOANS = told(5, "Loans in foreign currency were 41.0 per cent of all loans of banks in 2025.", "41.0 per cent", 3)


def test_a_figure_of_the_text_fills_the_table_after_the_same_check_as_a_field() -> None:
    checked = fields.Checked()
    made = banking.from_the_text([LIMIT, FOREIGN, LOANS], read_of(), ALL, "reading-1", checked)
    assert [(f["what"], f["amount"], f["date"], f["scope"], f["label"]) for f in checked.fields] == [
        ("deposit_limit", "50000", "2025", "none", "official"), ("foreign_share", "39.5", "2025-12-31", "all banks", "official"), ("loans_fx_share", "41.0", "2025", "all banks", "official")]
    assert [s["id"] for s in made] == ["f1", "f2", "f3"] and all(s["field"]["quote"] in LINES for s in made)
    tables = bank_tables.tables(checked.fields)
    assert [key(tables, what)["shown"] for what in ("deposit_limit", "foreign_share", "loans_fx_share")] == ["50,000 pesos", "39.5%", "41.0%"]
    # the very entry code wrote passes the field check by itself: no looser way in
    again = fields.check_fields([{k: v for k, v in checked.fields[0].items() if k in fields.FIELD["properties"]} | {"currency": "pesos"}], read_of(), ALL)
    assert [f["amount"] for f in again.fields] == ["50000"]


def test_a_figure_the_check_does_not_let_in_stays_out_and_the_table_says_so() -> None:
    checked = fields.Checked()
    not_there = told(8, "Deposits are insured up to 70,000 pesos.", "70,000 pesos", 1)  # the quotation has another number
    later = {**LIMIT, "figure": {**LIMIT["figure"], "applies": "later"}}
    one_bank = told(1, "The assets of banks were about 5,000 billion pesos, the governor said.", "5,000 billion pesos", 4)
    assert banking.from_the_text([not_there, later, BOTH], read_of(), ALL, "reading-1", checked) == [] and checked.fields == []  # BOTH: nobody can say which of the two it is
    record = check.Record({}, [])
    made = banking.tables([BOTH, one_bank], record, {}, {})
    assert key(made, "loans_fx_share")["reason"] == banking.IN_THE_TEXT and key(made, "deposits_fx_share")["reason"] == banking.IN_THE_TEXT
    assert key(made, "deposit_limit")["reason"] is None and key(made, "loans_fx_share")["state"] == bank_tables.NOT_FOUND


def test_a_field_of_the_session_is_not_doubled_by_its_statement() -> None:
    checked = fields.Checked()
    banking.from_the_text([LIMIT], read_of(), ALL, "reading-1", checked)
    assert banking.from_the_text([LIMIT, FOREIGN], read_of(), ALL, "reading-1", checked)[0]["field"]["what"] == "foreign_share" and len(checked.fields) == 2


def test_the_readers_are_told_to_give_every_figure_of_a_statement_as_a_field() -> None:
    assert "you also give as a field" in skills.compose("reading-1")


# ── 4. the largest banks ───────────────────────────────────────────────────────────────────────────────────────────
def owner(name: str, of: str) -> dict[str, Any]:
    return stored("bank_owner", None, None, "one bank", bank=name, value=of, id=f"o-{name}")


def test_the_largest_stands_first_and_a_bank_without_assets_or_share_is_not_in_the_table() -> None:
    made = bank_tables.tables([bank("Beta Bank", "300"), bank("Alpha Bank", "900"), owner("Gamma Bank", "Firefly Group"), owner("Alpha Bank", "The state"),
                               stored("bank_share", "12.5", "2025-12-31", "one bank", bank="Delta Bank", id="sh-d")])["largest_banks"]
    assert [r["bank"] for r in made["rows"]] == ["Alpha Bank", "Beta Bank", "Delta Bank"]  # Gamma Bank has neither
    assert all(r["assets"]["value"] is not None or r["share"]["value"] is not None for r in made["rows"])
    assert made["rows"][0]["owner"]["shown"] == "The state"


def test_the_banks_of_the_tables_date_stand_first_by_assets_whatever_date_another_has() -> None:
    made = bank_tables.tables([bank("Bank A", "100"), bank("New Bank", "5", "2026-06-30"), bank("Bank B", "90")])["largest_banks"]
    assert [r["bank"] for r in made["rows"]] == ["Bank A", "Bank B", "New Bank"] and made["date"] == "2025-12-31"


def test_a_bank_named_without_its_assets_is_asked_for_again(tmp_path: Path) -> None:
    found = said(bank("Alpha Bank", "900"), owner("Gamma Bank", "Firefly Group"), owner("Alpha Bank JSC", "The state"))
    assert banking.banks_without_assets(found) == ["Gamma Bank"] and "bank_assets" in banking.missing(found)["q2"]
    assert "bank_assets" not in banking.missing(said(bank("Alpha Bank", "900"), owner("Alpha Bank", "The state")))["q2"]
    task = skills.compose(roles.AGAIN[0])
    assert "`banks_without_assets`" in task and "all of ONE date" in skills.compose("reading-1")


# ── 6. the series, and the main figures ────────────────────────────────────────────────────────────────────────────
def test_cet1_npl_and_roa_are_figures_a_question_is_not_whole_without() -> None:
    assert {"cet1", "npl", "roa"} <= set(banking._NEEDED[4])
    whole = said(*(ratio(what, "1.0", "2025") for what in ("car", "npl", "roa", "roe")))
    assert "q4" in banking.without_a_needed_one(whole) and "q4" not in banking.without_a_needed_one([*whole, *said(ratio("cet1", "14.0", "2025"))])


def test_a_series_of_years_from_the_yearly_reports_of_one_site() -> None:
    yearly = [{**ratio("npl", value, year), "document": n, "id": f"n{year}"} for n, (year, value) in enumerate((("2022", "4.0"), ("2023", "3.6"), ("2024", "3.3"), ("2025", "3.1")), 1)]
    sites = {1: "bank.freedonia.example", 2: "bank.freedonia.example", 3: "bank.freedonia.example", 4: "bank.freedonia.example", 5: "other.example"}
    apart = bank_tables.tables(yearly)["soundness"]
    assert apart["years"] == ["2025"]  # one document a row, as before: the newest report alone
    made = bank_tables.tables(yearly, sites=sites)["soundness"]
    row = made["rows"][0]
    assert made["years"] == ["2022", "2023", "2024", "2025"] and [c["shown"] for c in row["cells"].values()] == ["4.0%", "3.6%", "3.3%", "3.1%"]
    assert row["several"] is True and made["apart"] == []
    two_sites = bank_tables.tables(yearly, sites={**sites, 2: "other.example", 3: "third.example"})["soundness"]
    assert "several" not in two_sites["rows"][0]  # never one series out of two sources
    page = banking.for_page({**bank_tables.tables(yearly, sites=sites), "largest_banks": {"date": None, "rows": [], "top": [], "note": None}, "key_figures": []},
                            {f["id"]: {"field": f, "press": False} for f in yearly}, lambda entry: entry)
    assert page["soundness"]["rows"][0]["method"] == [bank_tables.SEVERAL_REPORTS]


def test_no_row_in_which_everything_is_empty() -> None:
    made = bank_tables.tables([ratio("npl", "3.1", "2025")])["soundness"]
    assert [r["what"] for r in made["rows"]] == ["npl"] and "Return on assets" in made["missing"] and "Non-performing loans" not in made["missing"]
    assert bank_tables.tables([])["soundness"]["rows"] == []


# ── 8. the labels ──────────────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("name, address, own", [
    ("Firefly Bank JSC", "https://www.fireflybank.example/reports/2025", True), ("Firefly Bank", "https://ir.firefly-bank.example/annual", True),
    ("Bank of Teasdale", "https://bankofteasdale.example/", True), ("Firefly Bank", "https://fireflybank.co.zz/x", True),
    # the review of 2026-12-31: nothing less than the whole name as the one label a site is registered under
    ("Firefly Bank", "https://ir.firefly.example/annual", False), ("Standard Bank", "https://standard.example/", False),
    ("Firefly Bank", "https://fireflybank.attacker.example/", False), ("Firefly Bank", "https://fireflybankgroup.example/", False),
    ("Firefly Bank", "https://myfireflybank.example/", False), ("Firefly Bank", "https://fireflybank.co.attacker.example/", False), ("AB", "https://ab.example/", False),
    ("Firefly Bank", "https://fireflynews.example/banks", False), ("Firefly Bank", "https://daily.example/firefly-bank", False),
    ("Bank of Teasdale", "https://teasdaletimes.example/", False), ("ABC Bank", "https://abcd.example/", False), ("Firefly Bank", "not an address", False)])
def test_a_site_is_a_banks_own_when_it_carries_the_banks_name(name: str, address: str, own: bool) -> None:
    assert fields.is_own_site(name, address) is own


def test_a_banks_figure_from_its_own_site_is_labelled_company_and_never_press() -> None:
    text = "Firefly Bank. Annual report 2025\nTotal assets of Firefly Bank were 820 billion pesos on 31 December 2025.\nTotal assets of Sylvania Bank were 300 billion pesos on 31 December 2025.\n"
    document = check.Document(1, "https://www.fireflybank.example/report-2025", "Annual report", "press", len(text), "en")
    read = check._Read(check.Record({1: document}, [check.Part("reading-1", 1, 0, text)]), "reading-1")

    def given(name: str, value: str, line: int) -> dict[str, Any]:
        return {"question": "q2", "what": "bank_assets", "bank": name, "value": value, "scale": "billion", "unit": "currency", "currency": "pesos", "date": "2025-12-31",
                "scope": "one bank", "document": 1, "quote": text.splitlines()[line], "translation": None, "method": None}

    found = fields.check_fields([given("Firefly Bank", "820", 1), given("Sylvania Bank", "300", 2)], read, ["q2"])
    assert [f["label"] for f in found.fields] == ["company", "press"]  # what it says of another bank is no company's own figure
    own, other = (banking.as_statement(f, "reading-1") for f in found.fields)
    assert own["press"] is True and other["press"] is True  # what is calculated from it keeps its "press only" mark
    assert report.PUBLISHERS["company"] == "Company" and check._RANK["international"] < check._RANK["company"] == check._RANK["press"]  # no better than other press
    total = {**stored("assets", "8200000000000", "2025-12-31", id="f-t"), "label": "official", "question": "q1", "quote": "x", "translation": None}
    made = bank_tables.tables([*found.fields, total])
    page = banking.for_page(made, {f["id"]: banking.as_statement(f, "reading-1") for f in (*found.fields, total)}, lambda entry: entry)
    firefly = next(r for r in page["largest_banks"]["rows"] if r["bank"] == "Firefly Bank")
    # the second review, S4: the name of a site proves no owner, so the cell keeps "press only" as every source that is not official
    assert firefly["assets"].get("company") is True and firefly["assets"]["press_only"] is True and firefly["share"]["press_only"] is True


# ── 7. the form ────────────────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("amount, said_as, short", [("79178215812", "GEL", "GEL 79.2 bn"), ("5120400000000", "pesos", "5.12 tn pesos"), ("1450200000", "pesos", "1.5 bn pesos"),
                                                    ("50000", "pesos", None), ("2500000", "FRP", "FRP 2.5 m")])
def test_an_amount_is_rounded_for_the_eye_in_decimal(amount: str, said_as: str, short: str | None) -> None:
    assert banking.short({**stored("assets", amount, "2025"), "currency_said": said_as}) == short
    assert banking.short(stored("npl", "3.1", "2025")) is None


def test_the_page_gets_the_rounded_amount_beside_the_exact_one(run: Path) -> None:
    row = store.judge(b.result(run), b.REQUEST, "7")
    assert row.body
    cell = next(r["cell"] for r in row.body["banking"]["key_figures"] if r["label"] == "Total assets")
    assert (cell["shown"], cell["short"]) == ("5,120.4 billion pesos", "5.12 tn pesos")
    assert "short" not in next(r["cell"] for r in row.body["banking"]["key_figures"] if r["label"] == "Number of banks")


def test_the_editor_and_the_lead_are_told_what_belongs_and_what_comes_first() -> None:
    editor, lead = skills.compose(roles.EDITOR), skills.compose(roles.LEAD)
    assert "`in_short` begins with the size of the sector" in editor and "does not belong here" in editor
    assert "never about a detail of another body's rules" in lead and "sector as a whole" in lead


# ── the two reviews of 7f92803 (2026-12-31) ────────────────────────────────────────────────────────────────────────
def test_more_refusal_numbers_than_addresses_end_no_report(run: Path) -> None:
    """Several numbers may name one address: the count is no fault, and what is not the run's own is left out."""
    result = b.result(run)
    result["refusal_numbers"] = {**{str(n): b.REFUSED for n in range(1, 400)}, "x": b.REFUSED, "9999": "https://www.imf.org/never", "1234567": b.REFUSED}
    row = store.judge(result, b.REQUEST, "7")
    assert row.status == "ok" and row.body and row.body["banking"]["refused_hosts"] == ["www.fsb.org"]
    assert len(store._refusal_numbers({str(n): b.REFUSED for n in range(5000)}, check.Record({}, [], refused=[b.REFUSED]))) == store.MAX_REFUSAL_NUMBERS
    with pytest.raises(ValueError):
        store._refusal_numbers(["x"], check.Record({}, []))


@pytest.mark.parametrize("amount, short", [("999960000", "1.0 bn pesos"), ("999940000", "999.9 m pesos"), ("999999999999", "1.00 tn pesos"), ("1" + "0" * 38, None), ("1e38", None),
                                           ("NaN", None), ("Infinity", None), ("not a number", None), ("9999999999999999", None), ("-2500000", "-2.5 m pesos")])
def test_the_rounded_amount_never_raises_and_never_grows_long(amount: str, short: str | None) -> None:
    assert banking.short({**stored("assets", amount, "2025"), "currency_said": "pesos"}) == short
    assert banking.short({**stored("assets", "5000000", "2025"), "currency_said": "x" * 80}) is None and banking.short({"what": "assets"}) is None


GROWTH = """Bank of Freedonia. Review 2025
Deposits grew by 12 per cent in 2025 and loans to deposits of banks stayed stable.
Bank credit to GDP of all banks was 61 per cent in 2025.
Loans to agriculture of all banks were 300 billion pesos in 2025.
Total loans of all banks were 980 billion pesos on 30 June 2025.
Total loans of all banks were 995 billion pesos in March 2026.
The capital adequacy ratio of banks must be at least 12 per cent in 2025.
"""


def of_growth(question: int, text: str, value: str, line: int, date: str | None = "2025") -> dict[str, Any]:
    return {**told(question, text, value, 1, date), "quotes": [{"document": 1, "text": GROWTH.splitlines()[line], "translation": None}]}


@pytest.mark.parametrize("question, text, value, line", [
    (5, "Deposits grew by 12 per cent in 2025, and the loans to deposits ratio stayed stable.", "12 per cent", 1),
    (1, "Bank credit to GDP was 61 per cent in 2025.", "61 per cent", 2),
    (5, "Loans to agriculture were 300 billion pesos in 2025.", "300 billion pesos", 3),
    (4, "The capital adequacy ratio of banks must be at least 12 per cent.", "12 per cent", 6)])
def test_a_growth_a_part_or_another_ratio_in_the_text_is_no_figure_of_the_tables(question: int, text: str, value: str, line: int) -> None:
    checked = fields.Checked()
    assert banking.from_the_text([of_growth(question, text, value, line)], read_of(GROWTH), ALL, "reading-1", checked) == [] and checked.fields == []


@pytest.mark.parametrize("said_as, date", [("31 December 2025", "2025-12-31"), ("December 31, 2025", "2025-12-31"), ("June 2025", "2025-06"), ("Q4 2025", "2025-Q4"), ("2025-Q2", "2025-Q2"),
                                           ("the end of 2025", "2025-12-31"), ("2025", "2025"), ("2025-06-30", "2025-06-30"), ("early 2025", None), ("2024 and 2025", None), ("FY2025", None), (None, None)])
def test_the_date_of_a_figure_of_the_text_is_read_whole_or_not_at_all(said_as: str | None, date: str | None) -> None:
    assert banking.date_of(said_as) == date


def test_the_texts_own_day_goes_into_the_field_and_a_date_that_cannot_be_kept_gives_none() -> None:
    whole = of_growth(5, "Total loans of all banks were 980 billion pesos on 30 June 2025.", "980 billion pesos", 4, "30 June 2025")
    checked = fields.Checked()
    banking.from_the_text([whole], read_of(GROWTH), ALL, "reading-1", checked)
    assert [(f["what"], f["date"]) for f in checked.fields] == [("loans", "2025-06-30")]
    for date in ("31 December 2025", "early 2025"):  # a day the quotation does not have; a date nobody can read whole
        again = fields.Checked()
        assert banking.from_the_text([{**whole, "figure": {**whole["figure"], "date": date}}], read_of(GROWTH), ALL, "reading-1", again) == [] and again.fields == []


def test_a_newer_figure_of_the_text_is_kept_beside_an_older_field() -> None:
    older = of_growth(5, "Total loans of all banks were 980 billion pesos on 30 June 2025.", "980 billion pesos", 4, "30 June 2025")
    newer = of_growth(5, "Total loans of all banks were 995 billion pesos in March 2026.", "995 billion pesos", 5, "March 2026")
    checked = fields.Checked()
    banking.from_the_text([older, newer], read_of(GROWTH), ALL, "reading-1", checked)
    assert [f["date"] for f in checked.fields] == ["2025-06-30", "2026-03"] and key(bank_tables.tables(checked.fields), "loans")["date"] == "2026-03"
    again = fields.Checked()
    banking.from_the_text([newer, older], read_of(GROWTH), ALL, "reading-1", again)
    assert [f["date"] for f in again.fields] == ["2026-03"]  # an older one of the text adds nothing to a newer field


def yearly(pairs: tuple[tuple[str, str], ...], first: int = 1, **more: Any) -> list[dict[str, Any]]:
    return [{**ratio("npl", value, year), "document": n, "id": f"n{year}-{n}", **more} for n, (year, value) in enumerate(pairs, first)]


def test_a_joined_series_never_hides_a_newer_year_and_never_joins_two_methods() -> None:
    old_site, new_one = yearly((("2021", "5.0"), ("2022", "4.0"), ("2023", "3.6"))), yearly((("2025", "3.1"),), 9)
    sites = {1: "bank.freedonia.example", 2: "bank.freedonia.example", 3: "bank.freedonia.example", 9: "other.example"}
    made = bank_tables.tables([*old_site, *new_one], sites=sites)["soundness"]
    assert "several" not in made["rows"][0] and made["years"] == ["2025"]  # the document with the newest year stays the row
    methods = [{**f, "method": m} for f, m in zip(yearly((("2023", "3.6"), ("2024", "3.3"), ("2025", "3.1"))), ("90 days past due", "stage 3 loans", "stage 3 loans"), strict=True)]
    assert "several" not in bank_tables.tables(methods, sites=sites)["soundness"]["rows"][0]
    one = [{**f, "method": "stage 3 loans"} for f in yearly((("2023", "3.6"), ("2024", "3.3"), ("2025", "3.1")))]
    assert bank_tables.tables(one, sites=sites)["soundness"]["rows"][0]["several"] is True


def test_the_newest_period_stands_first_whatever_its_form_and_a_missing_scope_only_breaks_a_tie() -> None:
    june, year, quarter = stored("npl", "4.0", "2025-06", id="june"), stored("npl", "3.1", "2025", id="year"), stored("npl", "3.0", "2025-Q4", id="q4")
    assert [f["id"] for f in sorted([june, year, quarter], key=bank_tables._order)][-1] == "june"
    no_scope, undated = {**stored("banks", "15", "2026-03-31", id="new"), "scope": None}, stored("banks", "16", None, id="undated")
    older, same = stored("banks", "17", "2025-12-31", id="older"), {**stored("banks", "14", "2025-12-31", id="same"), "scope": None}
    assert [f["id"] for f in sorted([undated, same, older, no_scope], key=bank_tables._order)] == ["new", "older", "same", "undated"]


def test_the_banks_table_takes_the_newest_date_that_has_enough_banks() -> None:
    old_many = [bank(f"Bank {c}", str(100 + n), "2024-12-31") for n, c in enumerate("ABCDEFG")]
    new_five = [{**bank(f"Bank {c}", str(200 + n), "2026-09-30"), "id": f"new-{c}"} for n, c in enumerate("ABCDE")]
    made = bank_tables.tables([*old_many, *new_five], today=DAY)["largest_banks"]
    assert made["date"] == "2026-09-30" and [r["bank"] for r in made["rows"][:5]] == ["Bank E", "Bank D", "Bank C", "Bank B", "Bank A"]
    marks = {r["bank"]: r["assets"].get("newest_found", False) for r in made["rows"]}
    assert marks["Bank A"] is False and marks["Bank G"] is True  # G has nothing newer than 2024
    few = bank_tables.tables([*old_many, *new_five[:2]], today=DAY)["largest_banks"]
    assert few["date"] == "2024-12-31" and "newest_found" not in next(r for r in few["rows"] if r["bank"] == "Bank A")["assets"]  # A has a newer figure, of another date
    # D4: a later figure of the same bank that is itself old still means the one shown is not the newest found
    both_old = bank_tables.tables([*old_many, {**bank("Bank A", "150", "2025-06-30"), "id": "mid"}], today=DAY)["largest_banks"]
    assert "newest_found" not in next(r for r in both_old["rows"] if r["bank"] == "Bank A")["assets"] and next(r for r in both_old["rows"] if r["bank"] == "Bank B")["assets"]["newest_found"] is True


def test_the_age_of_the_banks_assets_is_judged_bank_by_bank(tmp_path: Path) -> None:
    found = said(bank("Alpha Bank", "900", "2026-09-30"), bank("Beta Bank", "300", "2024-08-31"), {**bank("Beta Bank JSC", "280", "2023-12-31"), "id": "older"})
    assert banking.banks_with_old_assets(found, DAY) == {"Beta Bank": "2024-08-31"} and banking.old(found, DAY) == {"bank_assets": "2024-08-31"}
    assert "bank_assets" in banking.missing(found, DAY)["q2"] and "bank_assets" not in banking.missing(found)["q2"]
    assert banking.banks_with_old_assets(said(bank("Alpha Bank", "900", "2026-09-30")), DAY) == {} and "`banks_with_old_assets`" in skills.compose(roles.AGAIN[0])


# ── the second review of 2026-12-31: the whole sentence has the plain form of a level, or nothing is taken ────────────
PLAIN = """Bank of Freedonia. Review 2025
Total loans of all banks were 300 billion pesos on 31 December 2025.
State-owned banks held 35 per cent of the assets of all banks in 2025.
Total assets of all banks were 900 billion pesos in 2025.
The capital adequacy ratio of all banks was 18.5 per cent in 2025.
Total deposits of all banks were 700 billion pesos in 2025.
Non-performing loans of all banks were 3.1 per cent in 2025.
Loans in foreign currency of all banks were 41.0 per cent of total loans in 2025.
The return on assets of all banks was 2.2 per cent in 2025.
"""
MONEY_Q = {"loans": 5, "assets": 1, "deposits": 5}


def plainly(question: int, text: str, value: str, line: int, date: str | None = "2025") -> dict[str, Any]:
    return {**told(question, text, value, 1, date), "quotes": [{"document": 1, "text": PLAIN.splitlines()[line], "translation": None}]}


def promoted(s: dict[str, Any]) -> list[str]:
    checked = fields.Checked()
    banking.from_the_text([s], read_of(PLAIN), ALL, "reading-1", checked)
    return [f["what"] for f in checked.fields]


@pytest.mark.parametrize("question, text, value, line, date", [
    # the three of the review
    (5, "Total loans of all banks to households were 300 billion pesos on 31 December 2025.", "300 billion pesos", 1, "31 December 2025"),
    (3, "State-owned banks held 35 per cent of deposits in 2025.", "35 per cent", 2, "2025"),
    (1, "Total assets of banks owned by the state were 900 billion pesos in 2025.", "900 billion pesos", 3, "2025"),
    # a part, another base, a second number or a second clause, each written with the kind's own words
    (5, "Total loans of all banks in foreign currency were 300 billion pesos on 31 December 2025.", "300 billion pesos", 1, "31 December 2025"),
    (5, "Total loans of all banks, of which mortgage loans, were 300 billion pesos on 31 December 2025.", "300 billion pesos", 1, "31 December 2025"),
    (5, "Total loans of all banks excluding interbank lending were 300 billion pesos on 31 December 2025.", "300 billion pesos", 1, "31 December 2025"),
    (5, "Total loans of all banks were 300 billion pesos on 31 December 2025, up from 250 billion pesos.", "300 billion pesos", 1, "31 December 2025"),
    (5, "Total loans of all banks were 300 billion pesos on 31 December 2025 and deposits 700 billion pesos.", "300 billion pesos", 1, "31 December 2025"),
    (5, "Total loans of all banks were more than 300 billion pesos on 31 December 2025.", "300 billion pesos", 1, "31 December 2025"),
    (5, "Total loans of the five largest banks were 300 billion pesos on 31 December 2025.", "300 billion pesos", 1, "31 December 2025"),
    (5, "Total loans of all banks to companies were 300 billion pesos on 31 December 2025.", "300 billion pesos", 1, "31 December 2025"),
    (5, "Total loans were 300 billion pesos on 31 December 2025.", "300 billion pesos", 1, "31 December 2025"),  # whose loans, the sentence does not say
    (1, "Total assets of all banks in foreign currency were 900 billion pesos in 2025.", "900 billion pesos", 3, "2025"),
    (1, "Total assets of all banks under foreign control were 900 billion pesos in 2025.", "900 billion pesos", 3, "2025"),
    (1, "Total assets of all banks were 900 billion pesos in 2025, the governor said.", "900 billion pesos", 3, "2025"),
    (1, "Total assets of all banks and microfinance organisations were 900 billion pesos in 2025.", "900 billion pesos", 3, "2025"),
    (3, "State-owned banks held 35 per cent of loans in 2025.", "35 per cent", 2, "2025"),
    (3, "State-owned banks held 35 per cent in 2025.", "35 per cent", 2, "2025"),  # a share without its base
    (3, "State-owned banks held 35 per cent of the assets of all banks in the capital region in 2025.", "35 per cent", 2, "2025"),
    (3, "State-owned banks and foreign-owned banks held 35 per cent of the assets of all banks in 2025.", "35 per cent", 2, "2025"),
    (3, "The two state-owned banks held 35 per cent of the assets of all banks in 2025.", "35 per cent", 2, "2025"),
    (4, "The capital adequacy ratio of all banks for market risk was 18.5 per cent in 2025.", "18.5 per cent", 4, "2025"),
    (4, "The capital adequacy ratio of the largest bank was 18.5 per cent in 2025.", "18.5 per cent", 4, "2025"),
    (4, "The capital adequacy ratio of all banks was 18.5 per cent in 2025, against a requirement of 12 per cent.", "18.5 per cent", 4, "2025"),
    (4, "Non-performing loans of all banks to households were 3.1 per cent in 2025.", "3.1 per cent", 6, "2025"),
    (4, "Non-performing loans of all banks were 3.1 per cent of consumer loans in 2025.", "3.1 per cent", 6, "2025"),
    (4, "The return on assets of all banks before tax was 2.2 per cent in 2025.", "2.2 per cent", 8, "2025"),
    (5, "Total deposits of all banks from households were 700 billion pesos in 2025.", "700 billion pesos", 5, "2025"),
    (5, "Total deposits of all banks in foreign currency were 700 billion pesos in 2025.", "700 billion pesos", 5, "2025"),
    (5, "Loans in foreign currency of all banks were 41.0 per cent of total loans to companies in 2025.", "41.0 per cent", 7, "2025"),
    (5, "Loans in foreign currency of all banks were 41.0 per cent of total deposits in 2025.", "41.0 per cent", 7, "2025"),
    # the number in the sentence is not the figure
    (5, "Total loans of all banks were 250 billion pesos on 31 December 2025.", "300 billion pesos", 1, "31 December 2025"),
])
def test_a_sentence_that_is_not_the_plain_form_of_a_level_from_end_to_end_fills_no_table(question: int, text: str, value: str, line: int, date: str) -> None:
    assert promoted(plainly(question, text, value, line, date)) == []


@pytest.mark.parametrize("question, text, value, line, date, what", [
    (5, "Total loans of all banks were 300 billion pesos on 31 December 2025.", "300 billion pesos", 1, "31 December 2025", "loans"),
    (5, "On 31 December 2025, total loans of the banking sector stood at about 300 billion pesos.", "300 billion pesos", 1, "31 December 2025", "loans"),
    (5, "According to the Bank of Freedonia, the total loans of commercial banks amounted to 300 billion pesos on 31 December 2025.", "300 billion pesos", 1, "31 December 2025", "loans"),
    (3, "State-owned banks held 35 per cent of the assets of all banks in 2025.", "35 per cent", 2, "2025", "state_share"),
    (3, "The share of state-owned banks in total banking assets was 35 per cent in 2025.", "35 per cent", 2, "2025", "state_share"),
    (3, "In 2025, state-owned banks accounted for around 35 per cent of total assets of the banking sector.", "35 per cent", 2, "2025", "state_share"),
    (1, "Total assets of all banks were 900 billion pesos in 2025.", "900 billion pesos", 3, "2025", "assets"),
    (1, "The total assets of the banking system reached 900 billion pesos in 2025.", "900 billion pesos", 3, "2025", "assets"),
    (4, "The capital adequacy ratio of all banks was 18.5 per cent in 2025.", "18.5 per cent", 4, "2025", "car"),
    (4, "The capital adequacy ratio stood at 18.5 per cent in 2025.", "18.5 per cent", 4, "2025", "car"),
    (5, "Total deposits of all banks were 700 billion pesos in 2025.", "700 billion pesos", 5, "2025", "deposits"),
    (4, "Non-performing loans of all banks were 3.1 per cent in 2025.", "3.1 per cent", 6, "2025", "npl"),
    (4, "Non-performing loans of all banks were 3.1 per cent of total loans in 2025.", "3.1 per cent", 6, "2025", "npl"),
    (5, "Loans in foreign currency of all banks were 41.0 per cent of total loans in 2025.", "41.0 per cent", 7, "2025", "loans_fx_share"),
    (4, "The return on assets of all banks was 2.2 per cent in 2025.", "2.2 per cent", 8, "2025", "roa"),
])
def test_a_plain_sentence_of_a_level_is_still_taken_into_the_table(question: int, text: str, value: str, line: int, date: str, what: str) -> None:
    assert promoted(plainly(question, text, value, line, date)) == [what]


def test_every_kind_taken_from_the_text_has_a_form_and_no_other_kind_is_taken() -> None:
    assert set(banking._FORMS) <= set(fields.BY_ID) and not any(fields.BY_ID[what].per_bank for what in banking._FORMS)
    assert not {"provisions", "liquidity", "usd_rate", "loans_household", "loans_corporate", "deposit_fund"} & set(banking._FORMS)  # a part, or words too many things share


def test_a_bare_year_that_is_not_over_stands_after_that_years_months_and_quarters() -> None:
    """D3: "2026" on 2026-12-31 may be cut from "January 2026": it does not beat 30 September 2026. A year that is over ends on its last day."""
    year, autumn, last = stored("assets", "900", "2026", id="year"), stored("assets", "950", "2026-09-30", id="autumn"), stored("assets", "800", "2025-12-31", id="last")
    assert [f["id"] for f in sorted([year, autumn, last], key=lambda f: bank_tables._order(f, DAY))] == ["autumn", "year", "last"]
    assert key(bank_tables.tables([year, autumn, last], today=DAY), "assets")["field"] == "autumn"
    over, june = stored("assets", "900", "2025", id="over"), stored("assets", "950", "2025-06", id="june")
    assert [f["id"] for f in sorted([june, over], key=lambda f: bank_tables._order(f, DAY))] == ["over", "june"]
    assert [f["id"] for f in sorted([year, autumn], key=bank_tables._order)] == ["year", "autumn"]  # without the run's day nobody can say


def test_a_calculated_amount_beyond_all_bounds_is_no_cell_and_no_fault() -> None:
    made = bank_tables._Made()
    cell = made.cell("assets_to_gdp", Decimal("1e40"), "%", "x", (), "2025", None)
    assert cell["state"] == bank_tables.NOT_FOUND and cell["value"] is None and made.calculated == []
    assert made.cell("assets_to_gdp", Decimal("NaN"), "%", "x", (), "2025", None)["state"] == bank_tables.NOT_FOUND


def test_the_banks_table_does_not_take_a_bare_year_that_is_not_over_before_that_years_autumn() -> None:
    """D3 in the table of the largest banks: its date is chosen by the same order as every cell."""
    bare = [bank(f"Bank {c}", str(100 + n), "2026") for n, c in enumerate("ABCDE")]
    autumn = [{**bank(f"Bank {c}", str(200 + n), "2026-09-30"), "id": f"autumn-{c}"} for n, c in enumerate("ABCDE")]
    assert bank_tables.tables([*bare, *autumn], today=DAY)["largest_banks"]["date"] == "2026-09-30"
    assert bank_tables.tables([*bare, *autumn], today="2027-03-01")["largest_banks"]["date"] == "2026"  # the year is over: it ends on its last day


def test_a_bank_under_two_spellings_keeps_the_order_of_the_dates() -> None:
    """D3 once more: the figures of two spellings taken together are sorted by the same order as every cell."""
    found = [{**bank("First National Bank of Freedonia", "300", "2026-09-30"), "id": "long-autumn"}, {**bank("First National Bank of Freedonia", "100", "2025"), "id": "long-old"},
             {**bank("First National Bank", "100", "2025"), "id": "short-old"}, {**bank("First National Bank", "200", "2026"), "id": "short-bare"}]
    banks, taken, _ = bank_tables._banks({"bank_assets": found}, DAY)
    assert len(banks) == 1 and taken
    assert [f["id"] for f in next(iter(banks.values()))["bank_assets"]][:2] == ["long-autumn", "short-bare"]
