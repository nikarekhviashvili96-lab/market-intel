"""D-769 point 4, the repairs after the second correctness review (C1 to C7): never fewer peers to show than the older rule gives, whatever
the owner removed; a company on the new rule stays on it through a new candidate and through a night at the border; a new annual report that
fails or says nothing costs no older names and no older words; a refusal of the SEC is no attempt. Every company, code, word and amount here
is INVENTED; what only a database shows is in tests/db/test_companies_peers.py."""

from __future__ import annotations

import datetime as dt
import itertools
import json
import re
import uuid
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest

from ingest.companies import peer_score, peers, sec
from ingest.companies.peer_score import Facts
from tests.companies_stand_ins import record
from tests.test_companies_peer_reading import GADGETS, TRACTORS, report, reports_asked, rule, town
from tests.test_companies_peer_repairs import newest
from tests.test_companies_peers import OWN, World, filer, with_report

FEWEST_SHOWN, MOST_SHOWN = 4, 6  # web/lib/companies/peer-rules.ts: FEWEST_PEERS and MOST_PEERS


@pytest.fixture()
def world() -> World:
    return World()


def shown(stored: list[tuple[str, bool]], removed: frozenset[str] = frozenset()) -> list[str]:
    """What the page shows of a stored list (cik, weak) before he has confirmed a set, as web/lib/companies/peer-set.ts lays it out: without
    those he removed, the good ones to six, the weak ones only as far as four."""
    left = [one for one in stored if one[0] not in removed]
    taken: list[str] = []
    for cik, weak in [one for one in left if not one[1]] + [one for one in left if one[1]]:
        if len(taken) < (FEWEST_SHOWN if weak else MOST_SHOWN):
            taken.append(cik)
    return taken


def both(own: Any, others: list[peers.Filer], facts: dict[str, Facts]) -> tuple[list[tuple[str, bool]], list[tuple[str, bool]]]:
    return ([(one.peer.cik, peer_score.is_weak(one)) for one in peer_score.propose(own, others, facts)], [(peer.cik, peer.weak) for peer in peers.propose(own, others)])


# ── C1: never fewer to show than the older rule gives ──────────────────────────────────────────────────────────────
def test_when_he_removed_the_four_nearest_in_size_the_new_list_still_shows_the_two_the_older_one_shows() -> None:
    sized = [filer(n, "2000", 100 + n) for n in range(10, 16)]  # six for which the size alone speaks
    new, old = both(OWN, sized, {})
    removed = frozenset(cik for cik, _ in old[:4])
    assert len(shown(old)) == 4 and len(shown(old, removed)) == 2
    assert len(new) == 6 and len(shown(new)) == 4 and len(shown(new, removed)) == 2, "before the repair four were stored, and none was left to show"


def test_whatever_he_removed_the_new_list_shows_a_set_of_four_wherever_the_older_one_does() -> None:
    """The job cannot read his removals (it has no right on them), so this holds for every set of them: each peer of the older list is in the
    new one too, as long as neither is cut at peers.KEPT."""
    others = [filer(2, "3711", 90), filer(3, "3711", 120), filer(4, "3712", 100), filer(5, "3790", 95), *(filer(n, "2000", 100 + n) for n in range(10, 15))]
    facts = {"1": Facts(words={"gadgets": 9}), "5": Facts(words={"gadgets": 9}), "4": Facts(words={"gadgets": 9})}
    new, old = both(OWN, others, facts)
    assert {cik for cik, _ in old} <= {cik for cik, _ in new} and len(new) < peers.KEPT
    everyone = sorted({cik for cik, _ in new})
    for many in range(len(everyone) + 1):
        for removed in map(frozenset, itertools.combinations(everyone, many)):
            assert len(shown(new, removed)) >= min(FEWEST_SHOWN, len(shown(old, removed))), sorted(removed)


def test_those_for_which_the_size_alone_speaks_stand_last_in_the_new_list() -> None:
    sized, coded = [filer(n, "2000", 100 + n) for n in range(10, 16)], [filer(n, "3711", 100) for n in range(2, 4)]
    found = [one.peer.evidence for one in peer_score.propose(OWN, sized + coded, {})]
    assert found == ["same code"] * 2 + ["size"] * 6


# ── C2: a company on the new rule is not asked again whether enough is read ────────────────────────────────────────
def test_a_new_candidate_that_is_not_read_yet_does_not_send_a_company_back_to_the_older_rule(world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    company = town(world)
    assert world.run() is None and rule(capsys.readouterr().out) == "new: 1"
    world.other(14, "3790", 97)  # a new company of its wide group comes to the SEC's list
    report(world, 14, GADGETS, "3790")
    monkeypatch.setattr(peers, "MOST_READS", 0)  # and this night's reading does not reach it
    world.today += dt.timedelta(days=1)
    assert world.run() is None and rule(capsys.readouterr().out) == "new: 1"
    assert all(row[9] is not None for row in world.db.proposed(company, True))
    assert not peers.Peers(world.db, world.sec.reader(), world.today).ready(next(own for _, own in peers.Peers(world.db, world.sec.reader(), world.today).owns())), "the test of readiness itself would say no"


def test_a_company_that_was_never_on_the_new_rule_is_still_asked_whether_enough_is_read(world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr(peers, "MOST_READS", 2)
    town(world)
    assert world.run() is None and rule(capsys.readouterr().out) == "old, not enough read: 1"


# ── C3: at the border the rule does not change from night to night ─────────────────────────────────────────────────
def at_the_border(monkeypatch: pytest.MonkeyPatch, world: World, lost: dict[str, int]) -> None:
    """On a night named in `lost` that many of the new list's good ones are weak: a likeness that has fallen just below what counts."""
    real = peer_score.propose

    def falls(own: peers.Filer, *more: Any) -> Any:
        found, left = [], lost.get(world.today.isoformat(), 0)
        for one in reversed(real(own, *more)):
            if left and not peer_score.is_weak(one):
                one, left = replace(one, peer=replace(one.peer, evidence="same code")), left - 1
            found.append(one)
        return found[::-1]

    monkeypatch.setattr(peer_score, "propose", falls)


def test_ten_nights_at_the_border_keep_the_new_rule_and_a_clear_fall_ends_it(world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    company = town(world, alike="3711", c13=GADGETS)  # four of its code that sell what it sells: four good ones by either rule
    start, lost = world.today, {}
    at_the_border(monkeypatch, world, lost)
    lost |= {(start + dt.timedelta(days=night)).isoformat(): 1 for night in range(1, 11, 2)}  # every other night one of the four is just below
    rules = []
    for _ in range(11):
        assert world.run() is None
        rules.append(rule(capsys.readouterr().out))
        assert all(row[9] is not None for row in world.db.proposed(company, True))
        world.today += dt.timedelta(days=1)
    assert rules == ["new: 1"] * 11, "one good one fewer than a whole set is no reason to leave"
    lost[world.today.isoformat()] = peers.STAYS + 1
    assert world.run() is None and rule(capsys.readouterr().out) == FIRST, "more than the margin fewer, for the first time: the new rule's list, as it is now"
    assert [row[5] for row in world.db.proposed(company, True)][:4] == [False, False, True, True], "the two that fell are marked weak, never hidden"
    world.today += dt.timedelta(days=1)
    lost[world.today.isoformat()] = peers.STAYS + 1
    assert world.run() is None and rule(capsys.readouterr().out) == "old, the new has fewer good ones: 1", "and in the next run too: the older list again"
    assert all(row[9] is None for row in world.db.proposed(company, True))
    world.today += dt.timedelta(days=1)
    lost[world.today.isoformat()] = 1
    assert world.run() is None and rule(capsys.readouterr().out) == "old, the new has fewer good ones: 1", "and the way back in needs the whole set"


@pytest.mark.parametrize("new, old, turn", [(4, 11, True), (3, 11, True), (2, 11, False), (3, 4, True), (0, 1, True), (0, 2, False), (0, 0, True)])
def test_a_company_on_the_new_rule_leaves_it_only_by_more_than_the_margin(new: int, old: int, turn: bool) -> None:
    assert peers.takes_over(new, old, True) is turn


# ── two at the border at once: the list does not swing between the rules (night of 2027-01-01) ─────────────────────────────
FIRST = "new, fewer good ones in this run only: 1"
FAULT = "a fault"


def runs(world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], company: uuid.UUID, nights: list[Any], days: int = 1) -> list[str]:
    """One run for each entry, `days` apart: so many of the new list's good ones are weak in it, or the scoring breaks (FAULT). Gives back
    whose list the company has after each run."""
    lost: dict[str, int] = {}
    at_the_border(monkeypatch, world, lost)
    falls = peer_score.propose

    def breaks(*_: Any) -> Any:
        raise ValueError("a text that could hold anything")

    has = []
    for night in nights:
        lost[world.today.isoformat()] = 0 if night == FAULT else night
        with monkeypatch.context() as patch:
            patch.setattr(peer_score, "propose", breaks if night == FAULT else falls)
            assert world.run() == ("NewRuleValueError" if night == FAULT else None)
        capsys.readouterr()
        stored = world.db.proposed(company, True)
        assert len({row[9] is None for row in stored}) == 1, "a list is of one rule"
        has.append("old" if stored[0][9] is None else "new")
        world.today += dt.timedelta(days=days)
    return has


def test_two_at_the_border_at_once_for_ten_runs_never_change_the_rule(world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    company = town(world, alike="3711", c13=GADGETS)  # four good ones by either rule
    assert runs(world, monkeypatch, capsys, company, [0, 2] * 5) == ["new"] * 10, "four, two, four, two: the list never goes from one rule to the other"
    assert [row[5] for row in world.db.proposed(company, True)][:4] == [False, False, True, True], "and in a run with two fewer they are shown as weak"


def test_a_real_and_lasting_loss_goes_back_to_the_older_list_in_the_second_run(world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    company = town(world, alike="3711", c13=GADGETS)
    assert runs(world, monkeypatch, capsys, company, [0, 2, 2, 2, 2, 2, 2, 2, 0, 2]) == ["new", "new", *["old"] * 6, "new", "new"], \
        "back after two runs; the older list stays while the loss lasts, and the way in needs the whole set again"


def test_a_fault_in_between_is_no_run_of_the_two_and_two_runs_on_one_day_are_one(world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    company = town(world, alike="3711", c13=GADGETS)
    assert runs(world, monkeypatch, capsys, company, [0, 2, FAULT, 0, 2, FAULT, 2, 2, 2, 0]) == ["new"] * 6 + ["old"] * 3 + ["new"], \
        "a fault keeps the stored list; the loss before it and the loss after it are two in a row, and a good run between them is not"
    other = World()
    company = town(other, alike="3711", c13=GADGETS)
    assert runs(other, monkeypatch, capsys, company, [0, 2, 2, 2], days=0) == ["new"] * 4, "a second run on the same day says nothing new"
    other.today += dt.timedelta(days=1)
    assert runs(other, monkeypatch, capsys, company, [2]) == ["old"]


@pytest.mark.parametrize("stored_good, days_ago, old, back", [(2, 1, 4, True), (2, 0, 4, False), (2, None, 4, False), (3, 1, 4, False), (4, 9, 4, False), (0, 1, 2, True), (0, 1, 1, False)])
def test_only_a_stored_list_that_fell_short_on_an_earlier_day_makes_a_loss_lasting(stored_good: int, days_ago: int | None, old: int, back: bool) -> None:
    today = dt.date(2027, 1, 1)
    assert peers.lasting(stored_good, None if days_ago is None else today - dt.timedelta(days=days_ago), old, today) is back


# ── C4: a new annual report of a company on the site that fails ────────────────────────────────────────────────────
OLDER, NEWER = "0000000001-26-000001", "0000000001-27-000001"


def newer(world: World, company: uuid.UUID, said: str | bytes | int) -> str:
    """The company's next annual report is here: the figures have it, and its record names it. Its address."""
    folder = sec.report_file(1, NEWER, "")
    world.db.add("documents", [{"company_id": company, "way": "sec", "source_id": NEWER, "link": folder, "form": "10-K", "kind": "annual", "is_amendment": False,
                                "period_start": dt.date(2026, 1, 1), "period_end": dt.date(2026, 12, 31), "filed": dt.date(2027, 2, 1)}])
    recent = {"form": ["10-K"], "filingDate": ["2027-02-01"], "accessionNumber": [NEWER], "primaryDocument": ["inv-1.htm"]}
    world.sec.answers[sec.submissions(1)] = {**record(cik=1, sic="3711"), "filings": {"recent": recent}}
    world.sec.answers[folder + "inv-1.htm"] = said if isinstance(said, int | bytes) else f"<p>{said}</p>".encode()
    return folder + "inv-1.htm"


def named_first(world: World, scored: bool = True) -> uuid.UUID:
    world.db.scored = scored
    company = with_report(world, "We compete with Invented 20 Inc. and others.")
    world.other(20, "2000", 5000)
    world.other(21, "2000", 5000)
    world.other(10, "3711", 90)  # one that code and size propose: a company for which nothing is found keeps the set it has
    assert world.run() is None and world.proposed(company)[0] == ("20", "named")
    world.today += dt.timedelta(days=40)
    return company


def names_line(out: str) -> str:
    return next(line for line in out.splitlines() if "looked through for names" in line)


@pytest.mark.parametrize("said", [404, b"\xff\xfe\x00", "<!--x>" * 20_000])
def test_a_new_report_that_fails_keeps_last_years_names_with_their_own_link_and_is_tried_again_after_days(world: World, said: Any, capsys: pytest.CaptureFixture[str]) -> None:
    company = named_first(world)
    capsys.readouterr()
    address = newer(world, company, said)
    assert world.run() is None
    assert names_line(capsys.readouterr().out).endswith("looked through for names: 1, of them not readable: 1")
    first = world.db.proposed(company)[0]
    assert first[1] == "20" and first[4] == "named" and first[8] == sec.report_file(1, OLDER, "inv-1.htm"), "the quote stands in the older report: its link"
    assert world.run() is None and reports_asked(world) == 0, "not in every run"
    world.today += dt.timedelta(days=peers.RETRY_DAYS - 1)
    assert world.run() is None and reports_asked(world) == 0
    world.today += dt.timedelta(days=1)
    world.sec.answers[address] = b"<p>We compete with Invented 21 Inc. and others.</p>"
    capsys.readouterr()
    assert world.run() is None
    assert names_line(capsys.readouterr().out).endswith("looked through for names: 1, of them not readable: 0")
    first = world.db.proposed(company)[0]
    assert (first[1], first[4], first[8]) == ("21", "named", address) and "20" not in [row[1] for row in world.db.proposed(company) if row[4] == "named"]


SILENT = "<p>Item 1. Business</p><p>We sell gadgets in many markets and say nothing of anybody else.</p><p>Item 1A. Risk Factors</p><p>many</p>"


def test_a_new_report_we_recognise_that_names_nobody_ends_last_years_names_and_is_not_asked_again(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    """The real reading of a second report, no stand-in of it: what the newest report no longer says is no longer shown as said. Until the
    verifier's point 1 this test gave a report WITHOUT a heading of Item 1 and asserted that the names go; that case is the next test now."""
    company = named_first(world)
    capsys.readouterr()
    newer(world, company, SILENT.encode())
    assert world.run() is None
    assert names_line(capsys.readouterr().out).endswith("looked through for names: 1, of them not readable: 0")
    assert "named" not in [what for _, what in world.proposed(company)]
    kept = newest(world, 1)
    assert kept["report"] == sec.report_file(1, NEWER, "inv-1.htm") and json.loads(kept["names"]) == [peers.competitors.VERSION, []]
    world.today += dt.timedelta(days=peers.RETRY_DAYS)
    assert world.run() is None and reports_asked(world) == 0


def test_a_new_report_we_do_not_recognise_that_names_nobody_keeps_last_years_names_and_is_tried_again(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    """No heading of Item 1 and no name found: the form is one this code does not know, and its silence proves nothing. Neither the look for
    names nor the reading of the words that follows it in the same run, or in a later one, may empty the names."""
    company = named_first(world)
    capsys.readouterr()
    address = newer(world, company, "We sell gadgets in many markets and say nothing of anybody else.")
    older = sec.report_file(1, OLDER, "inv-1.htm")
    for night in range(2 * peers.RETRY_DAYS + 1):
        assert world.run() is None
        first = world.db.proposed(company)[0]
        assert (first[1], first[4], first[8]) == ("20", "named", older), night
        assert newest(world, 1)["report"] == older
        if night == 0:
            assert names_line(capsys.readouterr().out).endswith("looked through for names: 1, of them not readable: 1")
        assert reports_asked(world) == (1 if night % peers.RETRY_DAYS == 0 else 0), night
        world.today += dt.timedelta(days=1)
    world.today += dt.timedelta(days=peers.RETRY_DAYS)
    world.sec.answers[address] = b"<p>We compete with Invented 21 Inc. and others.</p>"
    assert world.run() is None and world.proposed(company)[0] == ("21", "named"), "no heading, but it names somebody: that is read"


# ── the verifier's point 2: a fault in the scoring of a company that has the new rule's list ───────────────────────
def test_a_fault_in_the_scoring_of_a_company_on_the_new_rule_keeps_its_stored_list_and_is_told(world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    company = town(world)
    assert world.run() is None and rule(capsys.readouterr().out) == "new: 1"
    stored, rows = world.db.proposed(company, True), len(world.db.tables["peer_proposals"])

    def breaks(*_: Any) -> Any:
        raise ValueError("a text that could hold anything")

    world.today += dt.timedelta(days=1)
    with monkeypatch.context() as patch:
        patch.setattr(peer_score, "propose", breaks)
        assert world.run() == "NewRuleValueError"
        assert rule(capsys.readouterr().out) == "new kept, a fault of the new: 1"
        assert world.db.proposed(company, True) == stored and len(world.db.tables["peer_proposals"]) == rows, "nothing is written over it"
    with monkeypatch.context() as patch:
        patch.setattr(peer_score, "weights", breaks)  # the fault that ends the new part for every company
        assert world.run() == "NewRuleValueError"
        assert rule(capsys.readouterr().out) == "new kept, a fault of the new: 1" and world.db.proposed(company, True) == stored
    assert world.run() is None and rule(capsys.readouterr().out) == "new: 1"


def test_without_the_migration_a_failed_new_report_is_as_before(world: World) -> None:
    """The day of an attempt has no column there: the report is remembered as looked through, as before this repair."""
    company = named_first(world, scored=False)
    newer(world, company, 404)
    assert world.run() is None and world.run() is None and reports_asked(world) == 0


# ── C5: a second yearly report whose description is not found ──────────────────────────────────────────────────────
def test_a_second_report_without_a_heading_we_know_keeps_the_older_words_and_is_tried_again_after_days(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    town(world)
    world.run()
    read_on = world.today
    world.today += dt.timedelta(days=peers.YEAR)
    number = f"{10:010d}-26-000001"
    world.sec.answers[sec.report_file(10, number, "inv-10.htm")] = f"<p>Part I</p><p>What we do</p><p>{TRACTORS}</p><p>Item 1A. Risk Factors</p><p>many</p>".encode()
    capsys.readouterr()
    assert world.run() is None
    assert "read: 6, tried without a text: 1" in capsys.readouterr().out
    kept = newest(world, 10)
    assert json.loads(kept["words"])["gadget"] == 2 and kept["read_on"] == read_on and kept["tried_on"] == world.today
    world.today += dt.timedelta(days=peers.RETRY_DAYS - 1)
    assert world.run() is None and reports_asked(world) == 0
    world.today += dt.timedelta(days=1)
    assert world.run() is None and reports_asked(world) == 1


def test_a_first_report_without_a_description_is_remembered_as_read_with_no_words(world: World) -> None:
    town(world, c10="")
    world.sec.answers[sec.report_file(10, f"{10:010d}-26-000001", "inv-10.htm")] = b"<p>Part I</p><p>nothing we know</p>"
    assert world.run() is None
    assert newest(world, 10)["words"] == "{}" and newest(world, 10)["read_on"] == world.today, "nothing older to keep: asked again in a year"


def test_the_heading_business_overview_begins_a_description() -> None:
    for heading in ("Item 1. Business Overview", "ITEM 1. BUSINESS OVERVIEW", "Item 1. Business"):
        assert peer_score.business([heading, "we make gadgets", "Item 1A. Risk Factors"]) == "we make gadgets", heading
    assert peer_score.business(["Item 1. Business Overview of the year and other things", "we make gadgets", "Item 1A."]) == "", "a sentence is no heading"


# ── C6 and C7: a refusal of the SEC ────────────────────────────────────────────────────────────────────────────────
def test_a_refusal_of_the_sec_is_no_attempt_and_the_log_still_counts_what_was_read(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    town(world, c12=403)
    assert world.run() is None
    out = capsys.readouterr().out
    line = next(line for line in out.splitlines() if "annual reports of other companies read" in line)
    assert out.count("the SEC was asked nothing more") == 1 and "read: 2, tried without a text: 0" in line and "ended by a fault of this code or of the database: 0" in line
    assert newest(world, 12)["tried_on"] is None, "the refused report was not tried"
    one = peers.Peers(world.db, world.sec.reader(), world.today)
    assert [cik for cik in ("10", "11", "12", "13") if one.filers[cik].tried_on is not None] == ["13"], "its own and one candidate were read before the refusal"


def test_a_refusal_at_a_report_that_was_tried_before_leaves_the_day_of_that_attempt(world: World) -> None:
    town(world, c12=404)
    world.run()
    before = world.today
    world.today += dt.timedelta(days=peers.RETRY_DAYS)
    world.sec.answers[sec.report_file(12, f"{12:010d}-26-000001", "inv-12.htm")] = 403
    assert world.run() is None and newest(world, 12)["tried_on"] == before


# ── after the proof on GitHub (run 53003968987) ────────────────────────────────────────────────────────────────────
MIGRATIONS = Path(__file__).resolve().parents[1] / "supabase" / "migrations"


def test_no_constraint_the_migration_names_is_a_name_postgresql_has_given_by_itself() -> None:
    """PostgreSQL names the check of a column <table>_<column>_check and a check of the table <table>_check, _check1, …; the first migration
    of the peers names none of its own. Run 53003968987's database job stopped at a constraint named like the check of the column `quote`."""
    first = re.sub(r"--[^\n]*", "", (MIGRATIONS / "20261231000500_spec0026_peers.sql").read_text(encoding="utf-8"))
    later = re.sub(r"--[^\n]*", "", (MIGRATIONS / "20261231000900_spec0026_peer_score.sql").read_text(encoding="utf-8"))
    assert " constraint " not in first, "every name of the first migration is PostgreSQL's own"
    for table in ("peer_proposals", "filers"):
        body = re.search(rf"create table companies\.{table} \((.*?)\n\);", first, re.DOTALL)
        assert body is not None
        lines = [line.strip() for line in body[1].splitlines() if line.strip()]
        given = {f"{table}_{line.split()[0]}_check" for line in lines if " check (" in line and not line.startswith("check")}
        given |= {f"{table}_check{n or ''}" for n in range(sum(line.startswith("check") for line in lines))}
        dropped = frozenset(re.findall(rf"alter table companies\.{table} drop constraint (\w+)", later))
        assert dropped <= given, "only a name that is there can be dropped"
        change = "".join(re.findall(rf"alter table companies\.{table}\s+add .*?;", later, re.DOTALL))
        named = re.findall(r"add constraint (\w+)", change)
        columns = {f"{table}_{name}_check" for name in re.findall(r"add column (\w+) [^,;]*?check \(", change)}
        assert len(named) == len(frozenset(named)) and not columns & frozenset(named), "nor the name of a check of a column this migration adds"
        assert not (given - dropped) & frozenset(named), table
        assert not columns & given and all(not re.fullmatch(rf"{table}_check\d*", name) for name in named)
    assert "add constraint peer_proposals_quote_check" not in later


def test_a_word_and_its_plural_are_one_word_and_a_word_that_only_looks_like_one_stays() -> None:
    for plural, one in (("sellers", "seller"), ("associates", "associate"), ("vehicles", "vehicle"), ("companies", "company"), ("businesses", "business"), ("boxes", "box"),
                        ("launches", "launch"), ("sizes", "size"), ("licenses", "license")):
        assert peer_score.singular(plural) == one == peer_score.singular(one), plural
    for same in ("business", "access", "various", "status", "analysis", "series", "species", "always", "apps", "news", "gaming"):
        assert peer_score.singular(same) == same
    counts = peer_score.counted("our sellers sell here, and a seller sells more; other sellers come")
    assert counts["seller"] == 3 and "sellers" not in counts


def test_two_forms_of_one_word_are_one_shared_word_and_fewer_than_three_shared_words_are_no_same_business() -> None:
    """Run 53003968987: a payroll company was "the same business" as a retailer by "associates, associate, founders", and a payments company
    as a marketplace by "sellers, seller"."""
    texts = {"1": "our sellers and each seller list gadgets", "2": "sellers pay a fee, and a seller is paid", "3": "we drill wells", "4": "we lend money"}
    words = peer_score.weights({cik: peer_score.counted(text) for cik, text in texts.items()})
    like, shared = peer_score.likeness(words["1"], words["2"])
    assert shared == ("seller",) and like >= peer_score.LIKE, "alike by one word in two forms"
    facts = {cik: Facts(words=its) for cik, its in words.items()}
    [one] = peer_score.propose(OWN, [filer(2, "2000", 100)], facts)
    assert one.peer.evidence == "size" and peer_score.is_weak(one) and "sells" not in one.parts and "Both describe" not in one.peer.reason
    three = {"1": Facts(words={"gadget": 9, "widget": 8, "sprocket": 7}), "2": Facts(words={"gadget": 9, "widget": 8, "sprocket": 7})}
    two = {"1": Facts(words={"gadget": 9, "widget": 8}), "2": Facts(words={"gadget": 9, "widget": 8})}
    assert peer_score.propose(OWN, [filer(2, "2000", 100)], three)[0].peer.evidence == "same business" and peer_score.MIN_SHARED == 3
    assert peer_score.propose(OWN, [filer(2, "2000", 100)], two)[0].peer.evidence == "size"


# ── the plural rule before the first words are stored (the verifier, after ce5f1cb5) ───────────────────────────────
PAIRS = [("service", "services"), ("device", "devices"), ("house", "houses"), ("warehouse", "warehouses"), ("purchase", "purchases"), ("database", "databases"),
         ("analysis", "analyses"), ("battery", "batteries"), ("movie", "movies"), ("cookie", "cookies"), ("shoe", "shoes"), ("vehicle", "vehicles"), ("glass", "glasses"),
         ("source", "sources"), ("license", "licenses"), ("business", "businesses"), ("cache", "caches"), ("niche", "niches"), ("virus", "viruses"), ("campus", "campuses"),
         ("bonus", "bonuses"), ("cause", "causes"), ("launch", "launches"), ("search", "searches"), ("brush", "brushes"), ("index", "indexes"), ("size", "sizes"),
         ("axle", "axles"), ("axis", "axes"), ("crisis", "crises"), ("potato", "potatoes"), ("video", "videos"), ("photo", "photos"), ("camera", "cameras"),
         ("company", "companies"), ("technology", "technologies"), ("seller", "sellers"), ("associate", "associates"), ("process", "processes"), ("expense", "expenses"),
         ("course", "courses"), ("release", "releases"), ("enterprise", "enterprises"), ("store", "stores"), ("club", "clubs"), ("game", "games"), ("gamer", "gamers")]
SHORT = [("gas", "gases"), ("bus", "buses"), ("lens", "lenses"), ("taxi", "taxis"), ("bias", "biases"), ("hero", "heroes")]  # the singular is too short to be changed
STAY = ["goods", "customs", "means", "savings", "earnings", "proceeds", "premises", "headquarters", "series", "species", "always", "perhaps", "whereas", "overseas",
        "logistics", "electronics", "analytics", "graphics", "economics", "robotics", "clothes", "chaos", "atlas", "canvas", "corps", "business", "access", "various",
        "status", "analysis", "basis", "apps", "news", "gaming", "towards", "sometimes"]


def test_a_word_and_its_plural_land_on_the_word_as_a_reader_writes_it() -> None:
    for one, many in PAIRS + SHORT:
        assert peer_score.singular(many) == one == peer_score.singular(one), many
    for same in STAY:
        assert peer_score.singular(same) == same, same


def test_no_two_different_words_of_these_meet() -> None:
    words = [word for pair in PAIRS + SHORT for word in pair] + STAY + ["good", "custom", "mean", "saving", "earning", "proceed", "premise", "graphic", "axe", "base", "bases"]
    under: dict[str, list[str]] = {}
    for word in words:
        under.setdefault(peer_score.singular(word), []).append(word)
    together = {frozenset(pair) for pair in PAIRS + SHORT} | {frozenset(("base", "bases"))}
    assert [found for found in under.values() if len(frozenset(found)) > 1 and frozenset(found) not in together] == []


def test_a_word_everybody_uses_is_left_out_in_whichever_form_it_stands() -> None:
    """Until this repair "companies" was counted as "company", a word of COMMON, and "officers'" own plural forms likewise."""
    assert "company" in peer_score.COMMON and "director" in peer_score.OFFICES
    assert peer_score.counted("many companies and their directors make gadgets; other companies sell") == {"many": 1, "make": 1, "gadget": 1, "sell": 1}
    assert peer_score.counted("gadget makers love gadgets; the maker prevails", "Gadget Makers Inc.") == {"love": 1, "prevail": 1}, "its own name, as written and as counted"
    assert peer_score.counted("gadget makers love gadgets; the maker prevails", "Gadgets Maker Inc.") == {"love": 1, "prevail": 1}


def test_a_fault_of_the_weights_is_counted_for_a_company_without_a_scored_list_too(world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    company = town(world)

    def breaks(*_: Any) -> Any:
        raise ValueError("a text that could hold anything")

    monkeypatch.setattr(peer_score, "weights", breaks)
    assert world.run() == "NewRuleValueError" and rule(capsys.readouterr().out) == "old, a fault of the new: 1"
    assert all(row[9] is None for row in world.db.proposed(company, True)), "the older rule's list"
