"""PLAN-0018 T4 (SPEC-0027 REQ-2703, REQ-2706; ADR-0120): the Companies job stores ONE document of a company's inputs of the valuation
after the company itself, with an INVENTED SEC and a database in memory (tests/companies_stand_ins.py). The document holds what the
filings give and nothing of a day; a failure in making it costs the company nothing that is stored."""

from __future__ import annotations

import dataclasses
import datetime as dt
import socket
from decimal import Decimal
from typing import Any

import pytest

from ingest.companies import job, measures
from ingest.companies.measures import Close
from ingest.valuation_inputs import document, stored
from tests.companies_made_up import day
from tests.companies_stand_ins import CONTACT, filings
from tests.test_companies_job import World


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(*_: object, **__: object) -> None:
        raise AssertionError("a test tried to reach the network")

    monkeypatch.setattr(socket, "getaddrinfo", refuse)


@pytest.fixture()
def world() -> World:
    found = World()
    found.sec.company(11)
    found.db.ask("INV")
    return found


def rows(world: World) -> list[dict[str, Any]]:
    return world.db.tables["valuation_inputs"]


def test_a_stored_company_gets_one_document_of_its_inputs_and_nothing_of_a_day_stands_in_it(world: World) -> None:
    world.db.closes["INV"] = Close(day("2026-05-29"), Decimal(120))
    assert world.run() == 0 and world.db.ends() == [("stored", None)]
    [row] = rows(world)
    [company] = world.db.tables["companies"]
    assert (row["company_id"], row["shape_version"], row["mapping_version"]) == (company["id"], document.SHAPE, world.names.version)
    assert row["fingerprint"] == document.fingerprint(row["document"]) and sorted(row) == sorted((
        "id", "number", "company_id", "shape_version", "mapping_version", "fingerprint", "document"))  # no time, no number given by the job
    held = document.from_document(row["document"])
    assert (held.ticker, held.financial, held.years[-1].fiscal_year, held.years[-1].revenue) == ("INV", False, 2025, Decimal(1000))
    industry = world.db.industry(company["id"])
    assert held.playbooks == tuple(book for book in (industry.playbook, industry.second) if book and book != "none")
    assert not [name for name in document.MARKET if name in row["document"]]
    assert (held.price, held.market_value, held.today, held.risk_free) == (None, None, None, None)
    assert len(world.results("market_value")) > 0  # the close made stage 1's measure, and is not in the document


def test_the_document_with_the_days_close_put_in_is_what_stage_one_gives_from_the_stored_figures(world: World) -> None:
    world.run()
    seen: list[measures.Company] = []
    real = job.Job.measure

    def keep(self: job.Job, company: Any, about: measures.Company, *more: Any, **named: Any) -> None:
        seen.append(about)
        real(self, company, about, *more, **named)

    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(job.Job, "measure", keep)
        world.now += dt.timedelta(days=1)
        world.run(refresh=True)
    close, today = Close(day("2026-05-29"), Decimal(120)), dt.date(2026, 6, 1)
    held = document.from_document(rows(world)[0]["document"])
    direct = stored.from_company(world.registry, dataclasses.replace(seen[0], close=close), "INV", held.playbooks, Decimal("5.07"), close.day, today)
    again = document.with_market(held, close.value, close.day, Decimal("5.07"), close.day, today)
    assert again == direct and direct.years


def test_a_new_reading_that_finds_the_same_adds_no_second_document(world: World) -> None:
    world.run()
    world.now += dt.timedelta(days=1)
    assert world.run(refresh=True) == 0 and len(rows(world)) == 1


def test_a_document_that_comes_back_is_stored_again_as_the_newest(world: World) -> None:
    world.run()
    first = rows(world)[0]
    other = {**first["document"], "filing": "another"}
    world.db.add_inputs(first["company_id"], 1, 1, document.fingerprint(other), other)
    world.now += dt.timedelta(days=1)
    world.run(refresh=True)
    assert [row["fingerprint"] for row in rows(world)] == [first["fingerprint"], document.fingerprint(other), first["fingerprint"]]


def test_a_new_mapping_with_the_same_figures_adds_a_row_that_names_it(world: World) -> None:
    world.run()
    world.names = dataclasses.replace(world.names, version=world.names.version + 1)
    world.now += dt.timedelta(days=1)
    assert world.run(refresh=True) == 0
    first, second = rows(world)
    assert second["mapping_version"] == first["mapping_version"] + 1 == world.names.version
    assert second["fingerprint"] == first["fingerprint"] and second["document"] == first["document"]  # the mapping is not in the document
    world.now += dt.timedelta(days=1)
    assert world.run(refresh=True) == 0 and len(rows(world)) == 2


OTHER_RULES: dict[str, Any] = {"facts": {"ifrs-full": {"Revenue": {"units": {"EUR": [
    {"start": "2025-01-01", "end": "2025-12-31", "val": 5, "accn": "0000000011-26-000009", "form": "20-F", "filed": "2026-03-01"}]}}}}}


def test_a_company_that_was_never_covered_gets_no_document(world: World) -> None:
    world.sec.company(11, facts=OTHER_RULES)
    assert world.run() == 0 and world.db.ends() == [("stored", job.NOT_COVERED)] and rows(world) == []


def test_a_company_that_stops_being_covered_gets_a_document_without_a_year_so_that_its_old_one_is_not_the_newest(world: World) -> None:
    world.run()
    world.sec.company(11, facts=OTHER_RULES)
    world.now += dt.timedelta(days=1)
    assert world.run(refresh=True) == 0 and world.db.ends()[-1] == ("stored", job.NOT_COVERED)
    old, new = rows(world)
    assert document.from_document(old["document"]).years and document.from_document(new["document"]) == document.rules.Stored("INV", ())
    got = document.answer({"document": new["document"], "market": {"close": "20", "close_day": "2026-05-29", "risk_free": "5", "risk_free_day": "2026-05-29",
                                                                   "today": "2026-06-01"}})
    assert got["missing"] == ["the figures of a fiscal year are missing"] and got["answer"]["refusals"]
    assert all(case["per_share_price_day"] is None and case["per_share_balance_day"] is None for case in got["answer"]["cases"].values())
    world.now += dt.timedelta(days=1)
    assert world.run(refresh=True) == 0 and len(rows(world)) == 2  # said once


def test_a_financial_company_gets_a_document_that_says_financial_and_nothing_else(world: World) -> None:
    world.sec.company(12, "BNK", sic="6021", name="Invented Bank")
    world.db.tables["additions"].clear()
    world.db.ask("BNK")
    assert world.run() == 0 and world.db.ends() == [("stored", job.BANKS)]
    [row] = rows(world)
    assert {key: value for key, value in row["document"].items() if value not in (None, "", [], False)} == {"shape": 1, "ticker": "BNK", "financial": True}
    assert document.from_document(row["document"]).financial
    world.now += dt.timedelta(days=1)
    assert world.run(refresh=True) == 0 and len(rows(world)) == 1


@pytest.mark.parametrize("how", ["the making fails", "the database refuses the document"])
def test_a_failure_in_making_the_document_loses_nothing_of_the_company_and_the_run_is_red(
        world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], how: str) -> None:
    def fails(*_: object) -> None:
        raise KeyError("INV 1000 " + CONTACT)

    if how == "the making fails":
        monkeypatch.setattr(job.inputs_document, "to_document", fails)
    else:
        world.db.broken = "valuation_inputs"
    kind = "KeyError" if how == "the making fails" else "DatabaseRefuses"
    assert world.run() == 1  # red, as for its other faults
    said = f"The figures are stored, but the inputs of the valuation could not be made from them through a fault of the site ({kind})."
    assert world.db.ends() == [("stored", said)] and rows(world) == []  # the words themselves: a second constant of the same name once took their place
    assert all(world.db.tables[name] for name in ("companies", "documents", "figures", "checks", "measures", "industries"))
    out = capsys.readouterr().out
    assert f"companies: a fault of this code or of the database (the inputs of the valuation, {kind}): 1" in out and "companies: stored: 1" in out
    assert "INV" not in out and "1000" not in out and CONTACT not in out and "address" not in out
    monkeypatch.undo()
    world.db.broken = None
    world.now += dt.timedelta(days=1)
    assert world.run(refresh=True) == 0 and len(rows(world)) == 1  # the next run makes it
