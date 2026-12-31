"""SPEC-0026 REQ-2602 (CI database; the owner's order of 2026-12-30): companies.listings and its search. The rights of the table are held with those
of its sisters in tests/db/test_companies_access.py; here: the job writes with its own rights and in one transaction, a short list changes
nothing, and what the owner types finds the right eight. INVENTED companies."""

from __future__ import annotations

from typing import Any

import psycopg
import pytest

from ingest.companies import listings, sec
from ingest.companies.store import Store
from tests.companies_stand_ins import Sec
from tests.test_companies_listings import COUNT, first, names, second

JOB = "ingest_writer"
SOME = {"MSO": (900_001, "INVENTED MICROSOFTWARE CORP"), "MICR": (900_002, "Zebra Holdings"), "GOOX": (900_003, "Alphabetical Inc."), "GOOXL": (900_003, "Alphabetical Inc."),
        "BRX-B": (900_004, "Berk & Co /DE/"), "ZQ": (900_005, "Microbial 98765% Pure_Labs")}


def fill(s, rows: dict[str, tuple[int, str]]) -> str | None:
    s.role(JOB)
    there = Sec()
    there.answers |= {sec.TICKERS: first(rows), sec.EXCHANGES: second(rows)}
    return listings.refresh(Store(s.conn), there.reader())


def owner(s) -> None:
    uid = s.new_account()
    s.make_owner(uid)
    s.user(uid)


def search(s, text: str) -> list[str]:
    return [ticker for ticker, in s.rows("select ticker from companies.search_listings(%s)", (text,))]


def test_the_job_fills_it_and_a_second_run_adds_nothing(s) -> None:
    assert fill(s, names(**SOME)) is None and fill(s, names(**SOME)) is None
    s.admin()
    assert s.rows("select count(*) from companies.listings") == [(COUNT + len(SOME),)]


def test_a_much_shorter_list_changes_nothing(s) -> None:
    fill(s, names(**SOME))
    fill(s, names(1_000))
    owner(s)
    assert search(s, "zq") == ["ZQ"]


def test_a_run_that_fails_in_the_middle_leaves_every_row_out(s) -> None:
    good = listings.of_tickers(first(names(**SOME)))
    s.role(JOB)
    listings.store(Store(s.conn), good, [])
    # every name is new, so the rows need more than one statement; the table refuses the number of the last one
    bad = [listings.Listing(one.ticker, one.cik, f"{one.name} new", None) for one in good] + [listings.Listing("LAST", "0", "x", None)]
    with pytest.raises(psycopg.errors.CheckViolation):
        listings.store(Store(s.conn), bad, [])
    s.admin()
    assert s.rows("select count(*) from companies.listings") == [(len(good),)]


@pytest.mark.parametrize("typed, found", [
    ("goox", ["GOOX", "GOOXL"]), ("GOOXL", ["GOOXL"]), ("micr", ["MICR", "ZQ", "MSO"]),  # the ticker, the start of a name, the start of a word
    ("brx.b", ["BRX-B"]), ("BRX-B", ["BRX-B"]), ("berk co", ["BRX-B"]), ("  zebra  hold", ["MICR"]), ("softw", []),
    ("%", []), ("_", []), ("", []), ("'; drop table x; --", []), ("98765%", ["ZQ"]), ("pure_labs", ["ZQ"]), (".*", []), ("z%a", []),
])
def test_what_is_typed_finds_the_ticker_then_the_name_then_a_word_and_is_no_pattern(s, typed: str, found: list[str]) -> None:
    fill(s, names(**SOME))
    owner(s)
    assert search(s, typed) == found


def test_eight_rows_at_most_in_the_order_of_the_list(s) -> None:
    fill(s, names())
    owner(s)
    assert search(s, "invented") == [f"T{n}" for n in range(1, 9)]


def test_both_share_classes_name_the_company_that_is_on_the_site(s) -> None:
    fill(s, names(**SOME))
    s.role(JOB)
    [(company,)] = s.rows("insert into companies.companies (country, cik) values ('US', '900003') returning id")
    s.conn.execute("insert into companies.company_details (company_id, name, ticker, year_end_month, kind, accounting_rules)"
                   " values (%s, 'A', 'GOOXL', 12, 'ordinary', 'us_gaap')", (company,))
    owner(s)
    assert s.rows("select ticker, exchange, site_id, site_ticker from companies.search_listings('goox')") == [
        ("GOOX", "Nasdaq", company, "GOOXL"), ("GOOXL", "Nasdaq", company, "GOOXL")]
    assert s.rows("select site_id from companies.search_listings('micr') where site_id is not null") == []


def test_a_viewer_finds_nothing_and_the_others_may_not_ask(s) -> None:
    fill(s, names(**SOME))
    s.user(s.new_account())
    assert search(s, "goox") == []
    for role in ("ai_reader", JOB):
        s.role(role)
        s.refused("select * from companies.search_listings('goox')")
    s.anon()
    s.refused("select * from companies.search_listings('goox')")
