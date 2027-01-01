"""SPEC-0027 REQ-2703, REQ-2729, AC-2729 (CI database): "Save my case" in a real database — the owner saves under a name, again under the same
name, puts it away and brings it back, and no row changes; a row holds his inputs and what they stood on, and has no place for a result; the
limits hold. Who may read and write at all is held with the sister tables in tests/db/test_companies_access.py. INVENTED companies.

NOT RUN on the author's machine: it needs the database of GitHub."""

from __future__ import annotations

import uuid
from decimal import Decimal
from typing import Any

import psycopg
import pytest
from psycopg.types.json import Jsonb

from tests.companies_made_up import day
from tests.db.test_companies_access import JOB, insert, new_company, put, saved_row

E = psycopg.errors
MARK = ("company_id", "created_by", "name", "state")
FULL = {"site_version": "aaf02695", "price": Decimal("195.20"), "price_day": day("2026-12-31"), "risk_free": Decimal("4.31"), "risk_free_day": day("2026-12-30"),
        "report": "10-K filed Feb 10, 2026", "report_end": day("2025-12-31"), "equity_premium": Decimal("4.62"), "equity_premium_day": day("2026-12-01"),
        "beta_unlevered": Decimal("0.87"), "beta_group": "Aerospace/Defense", "beta_of": "January 2026",
        "debt_spread": Decimal("0.40"), "debt_rating": "Aaa/AAA", "debt_spread_of": "January 2026", "document_print": "a" * 64}


def his(s) -> tuple[uuid.UUID, uuid.UUID]:
    """A company, and the owner signed in."""
    s.role(JOB)
    company = new_company(s)
    owner = s.new_account()
    s.make_owner(owner)
    s.user(owner)
    return company, owner


def mark(company: uuid.UUID, owner: uuid.UUID, state: str, name: str = "My case") -> dict[str, Any]:
    return {key: value for key, value in saved_row(company, owner, state=state, name=name).items() if key in MARK}


def test_saving_twice_putting_away_and_bringing_back_only_add_rows(s) -> None:
    company, owner = his(s)
    first = put(s, "saved_valuations", saved_row(company, owner, **FULL))
    second = put(s, "saved_valuations", saved_row(company, owner, inputs="growth_base=14.5&case=bull"))
    assert first["id"] != second["id"] and first["created_at"] < second["created_at"]
    for state in ("put away", "brought back"):
        put(s, "saved_valuations", mark(company, owner, state))
    rows = s.rows("select state, inputs from companies.saved_valuations order by created_at")
    assert rows == [("saved", "growth_base=12"), ("saved", "growth_base=14.5&case=bull"), ("put away", None), ("brought back", None)]
    assert s.rows("select price::text, risk_free::text, figures ->> 'cash' from companies.saved_valuations where id = %s", (first["id"],)) == [("195.20", "4.31", "640")]


def test_another_account_reads_none_of_his_rows_not_even_with_the_owners_role(s) -> None:
    company, owner = his(s)
    put(s, "saved_valuations", saved_row(company, owner))
    other = s.new_account()
    s.user(other)
    assert s.rows("select * from companies.saved_valuations") == []
    s.admin()  # there is one owner at a time: the role moves to the other account
    s.conn.execute("update core.user_roles set role = 'viewer' where user_id = %s", (owner,))
    s.make_owner(other)
    s.user(other)
    assert s.rows("select * from companies.saved_valuations") == []
    s.refused(*insert("saved_valuations", saved_row(company, owner)))
    s.refused(*insert("saved_valuations", mark(company, other, "put away")), error=E.CheckViolation)  # of his own he has none


def test_the_table_has_no_place_for_a_result(s) -> None:
    """REQ-2703: a new column has to be added to this list by hand, and with it the question whether it is an input."""
    s.admin()
    columns = {name for (name,) in s.rows("select column_name from information_schema.columns where table_schema = 'companies' and table_name = 'saved_valuations'")}
    assert columns == {"id", "company_id", "created_at", "created_by", "name", "state", "inputs", "methods", "depth", "rules_version", "site_version", "price", "price_day",
                       "risk_free", "risk_free_day", "report", "report_end", "figures", "equity_premium", "equity_premium_day", "beta_unlevered", "beta_group", "beta_of",
                       "debt_spread", "debt_rating", "debt_spread_of", "document_print"}


@pytest.mark.parametrize("wrong", [
    {"name": " "}, {"name": ""}, {"name": " My case"}, {"name": "x" * 61}, {"name": "two\nlines"}, {"state": "deleted"},
    {"inputs": "Growth=12"}, {"inputs": "growth_base=<b>"}, {"inputs": "?growth_base=12"}, {"inputs": "growth_base=12&"}, {"inputs": "a=" + "1" * 2000}, {"inputs": None},
    {"methods": []}, {"methods": ["dcf", "guess"]}, {"methods": ["dcf"] * 5}, {"methods": None}, {"depth": "guess"}, {"depth": None}, {"rules_version": 0}, {"rules_version": None},
    {"site_version": "main"}, {"price": 0, "price_day": day("2026-12-31")}, {"price": "NaN", "price_day": day("2026-12-31")}, {"price": 5}, {"price_day": day("2026-12-31")},
    {"risk_free": 4}, {"risk_free": "NaN", "risk_free_day": day("2026-12-31")}, {"report": " "}, {"report": "x" * 201}, {"figures": None},
    {"figures": Jsonb([])}, {"figures": Jsonb({"value_per_share": "340.86"})}, {"figures": Jsonb({"cash": 640})}, {"figures": Jsonb({"cash": "much"})}, {"figures": Jsonb({"cash": None})},
    {"figures": Jsonb({"cash": {"exact": "1"}})}, {"figures": Jsonb({"cash": "1" * 2100})},
    {"figures": Jsonb({"cash": []})}, {"figures": Jsonb({"cash": ["1"]})}, {"figures": Jsonb({"cash": "1", "debt": ["1"]})}, {"figures": Jsonb({"cash": [["1"]]})},
    {"document_print": "a" * 63}, {"document_print": "G" * 64}, {"equity_premium": "4.62"}, {"equity_premium_day": day("2026-12-01")}, {"equity_premium": "NaN", "equity_premium_day": day("2026-12-01")},
    {"beta_unlevered": "0.87"}, {"beta_unlevered": "0.87", "beta_group": "Aerospace/Defense"}, {"beta_unlevered": -1, "beta_group": "Aerospace/Defense", "beta_of": "January 2026"},
    {"beta_unlevered": "0.87", "beta_group": " ", "beta_of": "January 2026"}, {"beta_unlevered": "0.87", "beta_group": "x" * 101, "beta_of": "January 2026"},
    {"debt_spread": "0.40"}, {"debt_spread": "0.40", "debt_spread_of": "January 2026"}, {"debt_spread": "NaN", "debt_rating": "Aaa/AAA", "debt_spread_of": "January 2026"},
])
def test_what_the_site_never_writes_is_refused(s, wrong: dict[str, Any]) -> None:
    company, owner = his(s)
    s.refused(*insert("saved_valuations", saved_row(company, owner) | wrong), error=E.CheckViolation)


def test_what_the_site_does_write_is_taken(s) -> None:
    company, owner = his(s)
    for good in ({}, FULL, {"inputs": ""}, {"name": "x" * 60}, {"name": "ჩემი შეფასება"}, {"inputs": "timing=end&growth_bear=-4.5&cost_of_debt_from=spread"}, {"figures": Jsonb({})},
                 {"methods": ["dcf", "economic_profit", "implied", "peers"]}, {"figures": Jsonb({"cash": "-640.5", "debt": "1E+3", "cover_shares": "0", "pension_deficit_current": "5", "equity_method_investments": "1", "unlisted_equity_investments": "2",
                                      "equity_method_income_inside": "0", "borrowings_opening": "3", "interest_expense": "4", "diluted_average": "5", "basic_average": "6"})}):
        put(s, "saved_valuations", saved_row(company, owner) | good)


def test_a_mark_holds_the_name_alone_and_only_of_a_saved_case(s) -> None:
    company, owner = his(s)
    s.refused(*insert("saved_valuations", mark(company, owner, "put away")), error=E.CheckViolation)  # nothing is saved yet
    put(s, "saved_valuations", saved_row(company, owner))
    s.refused(*insert("saved_valuations", mark(company, owner, "put away", "Another")), error=E.CheckViolation)
    for more in ({"inputs": ""}, {"methods": ["dcf"]}, {"figures": Jsonb({})}, {"report": "10-K"}, {"site_version": "aaf02695"},
                 {"equity_premium": "4.62", "equity_premium_day": day("2026-12-01")}, {"document_print": "a" * 64}):
        s.refused(*insert("saved_valuations", mark(company, owner, "put away") | more), error=E.CheckViolation)


def test_twenty_names_and_putting_one_away_makes_room(s) -> None:
    company, owner = his(s)
    for number in range(20):
        put(s, "saved_valuations", saved_row(company, owner, name=f"Case {number}"))
    s.refused(*insert("saved_valuations", saved_row(company, owner, name="One more")), error=E.CheckViolation)
    put(s, "saved_valuations", saved_row(company, owner, name="Case 3"))  # a name of the list is saved again
    put(s, "saved_valuations", mark(company, owner, "put away", "Case 3"))
    put(s, "saved_valuations", saved_row(company, owner, name="One more"))
    s.refused(*insert("saved_valuations", saved_row(company, owner, name="Case 3")), error=E.CheckViolation)  # it would be the twenty-first
    put(s, "saved_valuations", mark(company, owner, "brought back", "Case 3"))  # bringing back always works
    # 21 names are listed now: a name of the list is still saved again, a new one is not, and one put away is not until there is room
    put(s, "saved_valuations", saved_row(company, owner, name="Case 5"))
    put(s, "saved_valuations", saved_row(company, owner, name="Case 3"))
    s.refused(*insert("saved_valuations", saved_row(company, owner, name="Yet another")), error=E.CheckViolation)
    put(s, "saved_valuations", mark(company, owner, "put away", "Case 5"))
    s.refused(*insert("saved_valuations", saved_row(company, owner, name="Case 5")), error=E.CheckViolation)
    s.role(JOB)
    other = new_company(s, "Other")
    s.user(owner)
    put(s, "saved_valuations", saved_row(other, owner))  # each company has its own twenty


def test_fifty_versions_of_a_name(s) -> None:
    company, owner = his(s)
    for _ in range(50):
        put(s, "saved_valuations", saved_row(company, owner))
    s.refused(*insert("saved_valuations", saved_row(company, owner)), error=E.CheckViolation)
    put(s, "saved_valuations", mark(company, owner, "put away"))
    put(s, "saved_valuations", saved_row(company, owner, name="A new name"))


def test_every_constraint_has_the_name_given_to_it(s) -> None:
    """A later migration drops or replaces a check by its name: one that PostgreSQL named by itself would show here."""
    s.admin()
    given = {name for (name,) in s.rows("select conname from pg_constraint where conrelid = 'companies.saved_valuations'::regclass and contype in ('c', 'p', 'f', 'u')")}
    assert given == {"saved_valuations_pkey", "saved_valuations_company_id_fkey", *(f"saved_valuations_{part}_check" for part in (
        "name", "state", "inputs", "methods", "depth", "rules_version", "site_version", "price", "risk_free", "report", "figures", "equity_premium", "beta_unlevered", "beta_group", "beta_of", "debt_spread", "debt_rating",
        "debt_spread_of", "document_print", "price_and_day", "rate_and_day", "premium_and_day", "beta_and_source", "spread_and_source", "whole"))}
