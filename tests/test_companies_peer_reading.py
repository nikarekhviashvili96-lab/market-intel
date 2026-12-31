"""D-769 point 4, the better choice of peers inside the job: the yearly reading of other companies' annual reports, its number and its time a
run, and the turn in which the new rule takes over, company by company. Every company, code, word and amount here is INVENTED; what only a
database shows is in tests/db/test_companies_peers.py."""

from __future__ import annotations

import datetime as dt
import inspect
import json
from collections import Counter
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest

from ingest.companies import peer_score, peers, sec, store
from tests.companies_stand_ins import record
from tests.test_companies_peers import World

GADGETS = "we make gadgets and widgets and sprockets, and gadgets again"
TRACTORS = "we build tractors and ploughs and harrows, and tractors again"
MIGRATION = (Path(__file__).resolve().parents[1] / "supabase" / "migrations" / "20261231000900_spec0026_peer_score.sql").read_text(encoding="utf-8")


@pytest.fixture()
def world() -> World:
    return World()


def report(world: World, cik: int, said: str | int, code: str) -> None:
    """The company's record names an annual report, and the report describes its business in `said` (or answers with a status)."""
    number = f"{cik:010d}-26-000001"
    recent = {"form": ["10-K"], "filingDate": ["2026-02-01"], "accessionNumber": [number], "primaryDocument": [f"inv-{cik}.htm"]}
    world.sec.answers[sec.submissions(cik)] = {**record(cik=cik, sic=code, sicDescription=f"Trade {code}"), "filings": {"recent": recent}}
    world.sec.answers[sec.report_file(cik, number, f"inv-{cik}.htm")] = said if isinstance(said, int) else f"<p>Item 1. Business</p><p>{said}</p><p>Item 1A. Risk Factors</p><p>many</p>".encode()


def town(world: World, alike: str = "3790", **said: str | int) -> Any:
    """One company on the site that makes gadgets; three of its wide industry group that make them too and one that builds tractors; and two of
    another trade. By code and size alone the older rule calls the first four weak."""
    world.db.scored = True
    company = world.site(1, "3711", 100)
    report(world, 1, GADGETS, "3711")
    for cik, words, code in ((10, GADGETS, alike), (11, GADGETS, alike), (12, GADGETS, alike), (13, TRACTORS, alike), (30, TRACTORS, "2000"), (31, TRACTORS, "2000")):
        world.other(cik, code, 80 + cik)
        report(world, cik, said.get(f"c{cik}", words), code)
    return company


def reports_asked(world: World) -> int:
    return sum("Archives" in one for one in world.sec.asked)


def rule(out: str) -> str:
    return next(line.split("the rule of each company: ")[1] for line in out.splitlines() if "the rule of each company" in line)


def test_without_the_migration_one_line_says_so_and_everything_is_as_before(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    company = town(world)
    world.db.scored = False
    assert world.run() is None, "no fault: the job ends as today"
    out = capsys.readouterr().out
    assert "the tables of the better choice are not there yet (migration 20261231000900): the older rule for every company" in out and "the rule of each company" not in out
    assert reports_asked(world) == 0 and not any("EntityPublicFloat" in one or "IncomeLoss" in one for one in world.sec.asked)
    assert {what for _, what in world.proposed(company)} == {"broad code", "size"}
    assert all("score" not in row and "parts" not in row for row in world.db.tables["peer_proposals"]) and all("words" not in row for row in world.db.tables["filers"])


def test_the_new_rule_takes_over_when_the_reports_are_read_and_a_second_run_asks_and_stores_nothing(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    company = town(world)
    assert world.run() is None
    out = capsys.readouterr().out
    assert "annual reports of other companies read: 7, tried without a text: 0, still to read: 0" in out and rule(out) == "new: 1"
    assert "Invented" not in out and "gadgets" not in out and "T10" not in out, "the log is public: counts only"
    found = world.db.proposed(company, True)
    assert [(row[1], row[4], row[5]) for row in found[:3]] == [("12", "same business", False), ("11", "same business", False), ("10", "same business", False)]
    assert found[0][6].startswith("Both describe gadgets") and found[0][9] > 20 and json.loads(found[0][10])["sells"] == "20.0"
    assert ("13", "broad code", True) in [(row[1], row[4], row[5]) for row in found] and all(row[9] is not None for row in found)
    kept = next(row for row in reversed(world.db.tables["filers"]) if row["cik"] == "10")
    assert json.loads(kept["words"])["gadgets"] == 2 and kept["read_on"] == world.today and len(kept["words"]) <= peers.WORDS_LETTERS and "make gadgets" not in kept["words"]
    before = world.db.count()
    assert world.run() is None and reports_asked(world) == 0 and world.db.count() == before, "a report is read once a year"
    world.today += dt.timedelta(days=peers.YEAR - 1)
    assert world.run() is None and reports_asked(world) == 0
    world.today += dt.timedelta(days=1)
    assert world.run() is None and reports_asked(world) == 7, "and after a year again"


def test_a_run_reads_no_more_than_its_number_and_the_next_goes_on_and_until_enough_is_read_the_older_list_stays(world: World, monkeypatch: pytest.MonkeyPatch,
                                                                                                                  capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr(peers, "MOST_READS", 2)
    company = town(world)
    older = World()
    twin = town(older)
    older.db.scored = False
    older.run()
    for night, left in ((1, 5), (2, 3)):
        assert world.run() is None and reports_asked(world) == 2
        out = capsys.readouterr().out
        assert f"read: 2, tried without a text: 0, still to read: {left}" in out and rule(out) == "old, not enough read: 1", night
        assert [row[1:] for row in world.db.proposed(company)] == [row[1:] for row in older.db.proposed(twin)], "row for row the older rule's list"
        assert all(row[9] is None and row[10] is None for row in world.db.proposed(company, True))
        world.today += dt.timedelta(days=1)
    assert world.run() is None and rule(capsys.readouterr().out) == "new: 1", "its own report and its four candidates are read: the third night"


def test_a_run_stops_reading_when_its_time_is_over(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(peers, "READ_SECONDS", 1.0)  # the stand-in's clock moves by the reader's pause, and a report is two questions
    town(world)
    assert world.run() is None and reports_asked(world) == 1


def test_a_report_nobody_can_read_is_remembered_as_tried_and_asked_again_after_some_days(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    company = town(world, c10=404, c11=b"\xff\xfe\x00")
    assert world.run() is None
    out = capsys.readouterr().out
    assert "tried without a text: " in out and "tried without a text: 0" not in out and rule(out) == "new: 1", "what was tried counts as read: it stops nobody"
    assert [row[1] for row in world.db.proposed(company, True) if row[4] == "same business"] == ["12"]
    world.today += dt.timedelta(days=peers.RETRY_DAYS - 1)
    assert world.run() is None and 10 not in world.codes_asked()
    world.today += dt.timedelta(days=1)
    assert world.run() is None and 10 in world.codes_asked()


def test_a_fault_in_the_scoring_of_one_company_leaves_its_older_list_and_is_told(world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    first = town(world)
    second = world.site(2, "3711", 95)
    report(world, 2, GADGETS, "3711")
    real = peer_score.propose

    def breaks(own: peers.Filer, *more: Any) -> Any:
        if own.cik == "2":
            raise ValueError("a text that could hold anything")
        return real(own, *more)

    monkeypatch.setattr(peer_score, "propose", breaks)
    assert world.run() == "NewRuleValueError"
    assert rule(capsys.readouterr().out) == "new: 1, old, a fault of the new: 1"
    assert world.db.proposed(first, True)[0][9] is not None
    assert [(row[1], row[4], row[9]) for row in world.db.proposed(second, True)][0] == ("1", "same code", None)


def test_a_fault_in_the_reading_costs_no_older_list(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    company = town(world)

    def breaks(self: peers.Peers) -> int:
        raise RuntimeError("a text that could hold anything")

    monkeypatch.setattr(peers.Peers, "more", breaks)
    assert world.run() == "NewRuleRuntimeError"
    assert {what for _, what in world.proposed(company)} == {"broad code", "size"} and reports_asked(world) == 0


def test_a_new_list_with_fewer_good_ones_than_the_older_does_not_take_over(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    company = town(world, alike="3711", c11=TRACTORS, c12=TRACTORS)  # four of the same code: the older rule calls all four good, the new one only the one alike
    assert world.run() is None and rule(capsys.readouterr().out) == "old, the new has fewer good ones: 1"
    assert [(row[4], row[9]) for row in world.db.proposed(company, True)][:4] == [("same code", None)] * 4


@pytest.mark.parametrize("new, old, turn", [(4, 11, True), (3, 11, False), (3, 3, True), (1, 4, False), (0, 0, True), (2, 1, True)])
def test_a_whole_set_of_good_ones_is_enough_for_the_turn(new: int, old: int, turn: bool) -> None:
    """The older rule calls every company of the same code good: to ask for as many would keep the lists the new rule is there to replace."""
    assert peers.takes_over(new, old) is turn


def test_the_site_company_is_never_stored_with_the_figures_of_its_own_reading(world: World) -> None:
    town(world)
    world.amounts[1] = 7 * 10**9  # the frames give it another revenue than the site's reading
    world.run()
    assert {row["revenue"] for row in world.db.tables["filers"] if row["cik"] == "1"} == {Decimal(7 * 10**9)}


def test_the_words_kept_of_a_description_are_all_it_has_and_of_a_very_long_one_the_most_used() -> None:
    few = Counter({"gadgets": 3, "widgets": 1})
    assert peers.bag(few) == {"gadgets": 3, "widgets": 1}
    many = Counter({f"{'w' * 12}{n:06d}": 1 + (n < 5) for n in range(4000)})
    kept = peers.bag(many)
    assert len(kept) <= peers.MOST_WORDS and len(json.dumps(kept)) <= peers.WORDS_LETTERS and all(f"{'w' * 12}{n:06d}" in kept for n in range(5))
    assert f"length(words) <= {peers.WORDS_LETTERS})" in MIGRATION, "the table takes what the code keeps"


def test_the_job_has_no_word_for_the_owners_choices() -> None:
    """They are rows the job neither reads nor writes (it has no right on them): the site lays them over every proposal, the new rule's too,
    so one he removed is not shown again (web/lib/companies/peer-set.ts); tests/db/test_companies_peers.py holds it in a database."""
    assert "peer_choices" not in inspect.getsource(store).split('"""', 2)[2] and "peer_choices" not in inspect.getsource(peers).split('"""', 2)[2]
    assert "peer_choices" not in inspect.getsource(peer_score)
