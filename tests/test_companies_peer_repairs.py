"""D-769 point 4, the repairs after the two reviews of the reading inside the job: a report made to be slow, a report whose reading ends in a
fault, amounts that are no figures, January, and the turn back. Every company, code, word and amount here is INVENTED."""

from __future__ import annotations

import datetime as dt
import json
import time
from decimal import Decimal
from typing import Any

import pytest

from ingest.companies import competitors, peer_score, peers, sec
from ingest.companies.peers import Named
from tests.companies_stand_ins import DatabaseRefuses
from tests.test_companies_peer_reading import GADGETS, TRACTORS, report, reports_asked, rule, town
from tests.test_companies_peers import BN, OWN, World, filer, frame

LISTED = [("20", "Invented 20 Inc."), *((str(n), f"Made {n} Up Inc.") for n in range(100, 400))]
# each about a megabyte; before the repair the first two took ten seconds on the author's machine, and "lists inside lists" and the two
# of "open tags" did not end in several minutes
HOSTILE = {
    "one sentence of a megabyte": "<p>" + "compete with " * 80_000 + "</p>",
    "one sentence with a name at its end": "<p>We " + "compete with " * 80_000 + " Invented 20</p>",
    "lists inside lists": "<p>x;</p><p>we compete with:</p>" * 25_000,
    "many short sentences": "<p>" + "We compete with Invented 20 here. " * 30_000 + "</p>",
    "a name behind a colon, many times": ("<p>We " + "compete with " * 290 + ": Invented 20 and others</p>") * 250,
    "many names in one sentence": "<p>We compete with " + ", ".join(f"Made {n} Up Inc." for n in range(100, 400)) * 100 + "</p>",
    "many paragraphs that speak": "<p>We compete with Invented 20 here.</p>" * 30_000,
    "item 2 many times": "<p>Item 1. Business</p>" + "<p>word here</p>" * 25_000 + "<p>Item 2</p>" * 25_000,
    "open tags": "<" * 1_000_000,
    "open tags with a letter": "<a " * 300_000,
    "one tag never closed": "<a " + "x " * 500_000,
    "tags of the longest length": ("<a " + "x " * 9_000 + ">") * 50,
    "end tags": "</a " * 250_000,
    "declarations": "<!" * 500_000,
    "many empty paragraphs": "<p>" * 330_000,
    "an open comment": "<!--" + "x" * 1_000_000,
    "open entities": "<p>" + "&" * 1_000_000 + "</p>",
    # each opens something that a ">" does not close: the parser keeps it all to the end, and there searched the rest again for each of them
    "comments never closed": "<!--x>" * 500_000,
    "comments never closed, behind a text": "<p>We compete with Invented 20 here.</p>" + "<!-- x > " * 330_000,
    "marked sections never closed": "<![CDATA[x>" * 270_000,
    "marked sections never opened": "<![CDATA[" * 330_000,
    "instructions": "<?" * 1_500_000,
    "instructions with an end": "<?x>" * 750_000,
    "declarations with an end": "<!x>" * 750_000,
    "end tags without a name": "</" * 1_500_000,
    "a script never closed": "<script>" + "</x>" * 750_000,
}
MOMENT = 15.0  # seconds: the slowest case took about two on the author's machine, and a loaded one is several times slower (L-019)


@pytest.fixture()
def world() -> World:
    return World()


def newest(world: World, cik: int) -> dict[str, Any]:
    return next(row for row in reversed(world.db.tables["filers"]) if row["cik"] == str(cik))


# ── S2: a report made to be slow ───────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("name", list(HOSTILE))
def test_a_hostile_megabyte_is_looked_through_in_a_moment(name: str) -> None:
    started = time.monotonic()
    try:
        paragraphs = competitors.text_paragraphs(HOSTILE[name])
        competitors.find(paragraphs, "1", LISTED)
        peer_score.counted(peer_score.business(paragraphs), "Invented 1 Inc.")
    except competitors.TooSlow:
        pass  # the fuse is an end too
    assert time.monotonic() - started < MOMENT


def test_a_report_the_parser_cannot_cut_in_time_is_given_up() -> None:
    ticks = iter(range(0, 10_000, 30))
    assert issubclass(competitors.TooSlow, sec.NotRead), "it is handled as a report nobody can read"
    with pytest.raises(competitors.TooSlow):
        competitors.text_paragraphs("<p>We make gadgets.</p>" * 10_000, clock=lambda: next(ticks))


def test_a_report_that_leaves_much_unread_at_its_end_is_refused_and_one_that_leaves_little_is_read() -> None:
    for opened in ("<!--x>", "<![CDATA[x>"):
        with pytest.raises(competitors.TooSlow):
            competitors.text_paragraphs("<p>We make gadgets.</p>" + opened * (competitors.MOST_TAG // len(opened) + 1))
    assert competitors.text_paragraphs("<p>We make gadgets.</p><!-- a note nobody closed")[0] == "We make gadgets."
    assert competitors.text_paragraphs("<p>One.</p><!--" + "x> " * competitors.MOST_TAG + "--><p>Two.</p>") == ["One.", "Two."], "a long comment that is closed costs nothing"


def test_a_very_long_sentence_is_cut_and_what_stands_before_the_cut_is_still_found() -> None:
    long = "<p>We compete with Invented 20 Inc. and " + "others and " * 2_000 + "Made 100 Up Inc. in every market</p>"
    assert [one.cik for one in competitors.find(long, "1", LISTED)] == ["20"]


def test_a_list_and_a_report_have_an_end_however_long_they_are() -> None:
    many = ["Our competitors include:", *(f"Made {100 + n % 300} Up Inc.;" for n in range(1_000))]
    items, _ = competitors._items(many)
    assert len(items) == competitors.MOST_ITEMS
    assert len(competitors.text_paragraphs("<p>word</p>" * (competitors.MOST_PARAGRAPHS + 500))) == competitors.MOST_PARAGRAPHS


def test_a_stray_angle_is_text_and_the_report_around_it_is_read_as_before() -> None:
    assert competitors.text_paragraphs("<p>revenue < cost, and 3 << 4</p><p>next</p>") == ["revenue < cost, and 3 << 4", "next"]


# ── S1: the reading of one report never costs the others ───────────────────────────────────────────────────────────
def test_a_report_whose_reading_ends_in_any_fault_is_tried_counted_and_the_reading_goes_on(world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    town(world)
    real = competitors.find

    def breaks(page: str, own: str, listed: Any) -> Any:
        if own == "10":
            raise ValueError("a text that could hold anything")
        return real(page, own, listed)

    monkeypatch.setattr(peers.competitors, "find", breaks)
    assert world.run() is None
    out = capsys.readouterr().out
    assert "read: 6, tried without a text: 0, still to read: 0, ended by a fault of this code or of the database: 1" in out and rule(out) == "new: 1"
    assert newest(world, 10)["tried_on"] == world.today and newest(world, 10)["read_on"] is None
    world.today += dt.timedelta(days=peers.RETRY_DAYS - 1)
    assert world.run() is None and reports_asked(world) == 0
    world.today += dt.timedelta(days=1)
    assert world.run() is None and reports_asked(world) == 1


def test_a_report_the_table_refuses_costs_no_other(world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    town(world)
    real = world.db.add

    def refuses(table: str, rows: Any, *more: Any, **named: Any) -> Any:
        if table == "filers" and any(row["cik"] == "11" and row.get("words") is not None for row in rows):
            raise DatabaseRefuses("a text that could hold anything")
        return real(table, rows, *more, **named)

    monkeypatch.setattr(world.db, "add", refuses)
    assert world.run() is None
    assert "read: 6, tried without a text: 0, still to read: 0, ended by a fault of this code or of the database: 1" in capsys.readouterr().out


def test_a_refusal_of_the_sec_still_ends_the_reading(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    company = town(world, c12=403)
    assert world.run() is None
    out = capsys.readouterr().out
    assert out.count("the SEC was asked nothing more") == 1 and out.count("annual reports of other companies read: 2, tried without a text: 0, still to read: 5") == 1, "what was stored before the refusal is counted (second correctness review, C7)"
    assert {what for _, what in world.proposed(company)} == {"broad code", "size"}, "the older lists are written all the same"


def test_a_report_is_stored_as_tried_before_it_is_parsed_so_a_killed_run_does_not_meet_it_first(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    town(world)
    real, met = peers.Peers.report_of, []

    def killed(self: peers.Peers, one: peers.Filer, everyone: Any) -> Any:
        met.append(one.cik)
        if len(met) == 1:
            raise KeyboardInterrupt  # the run is ended from outside in the middle of this report
        return real(self, one, everyone)

    monkeypatch.setattr(peers.Peers, "report_of", killed)
    with pytest.raises(KeyboardInterrupt):
        world.run()
    first = met[0]
    assert newest(world, int(first))["tried_on"] == world.today
    assert world.run() is None and first not in met[1:] and len(met) == 7


def test_the_time_of_a_run_holds_against_a_slow_parse_too(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    town(world)
    real, met = peers.Peers.report_of, []

    def slow(self: peers.Peers, one: peers.Filer, everyone: Any) -> Any:
        met.append(one.cik)
        world.sec.clock += peers.READ_SECONDS + 1  # the parse of this one report takes longer than the whole run has
        return real(self, one, everyone)

    monkeypatch.setattr(peers.Peers, "report_of", slow)
    assert world.run() is None and len(met) == 1


def test_the_names_kept_of_a_report_are_few_enough_for_the_table(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    long = [Named(str(n), "q" * 3000, "x", (n,)) for n in range(1, 200)]
    kept = peers.fitting(long)
    assert 0 < len(kept) <= peers.MOST_NAMED and kept == tuple(long[:len(kept)])
    assert len(json.dumps([4, [[one.cik, one.quote, list(one.places)] for one in kept]], ensure_ascii=False)) < 100_000 > peers.NAMES_LETTERS
    monkeypatch.setattr(peers, "MOST_NAMED", 2)
    town(world, c10=f"We compete with Invented 11 Inc., Invented 12 Inc. and Invented 13 Inc. Besides, {GADGETS}")
    assert world.run() is None
    assert [one[0] for one in json.loads(newest(world, 10)["names"])[1]] == ["11", "12"]


def test_a_fault_in_the_reading_of_a_site_companys_own_report_costs_no_list(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    from tests.test_companies_peers import with_report

    company = with_report(world, "We compete with Invented 10 Inc. and others.")
    world.other(10, "3711", 90)

    def breaks(*_: Any) -> Any:
        raise ValueError("a text that could hold anything")

    monkeypatch.setattr(peers.competitors, "find", breaks)
    assert world.run() is None and world.proposed(company) == [("10", "same code")]
    assert world.run() is None and reports_asked(world) == 0, "and it is not asked for in every run"


def test_a_site_companys_own_report_that_is_too_slow_costs_only_itself_and_is_not_asked_again(world: World) -> None:
    from tests.test_companies_peers import with_report

    company = with_report(world, "We compete with Invented 10 Inc. and others.", "<!--x>" * 20_000)
    world.other(10, "3711", 90)
    assert world.run() is None and world.proposed(company) == [("10", "same code")] and reports_asked(world) == 1
    assert world.run() is None and reports_asked(world) == 0


def test_a_site_companys_own_report_is_remembered_before_it_is_cut_so_one_that_ends_the_run_does_not_come_back(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    from tests.test_companies_peers import with_report

    company = with_report(world, "We compete with Invented 10 Inc. and others.")
    world.other(10, "3711", 90)

    def killed(*_: Any) -> Any:
        raise KeyboardInterrupt  # the run is ended from outside in the middle of this report

    with monkeypatch.context() as patch:
        patch.setattr(peers.competitors, "find", killed)
        with pytest.raises(KeyboardInterrupt):
            world.run()
    assert reports_asked(world) == 1
    assert world.run() is None and reports_asked(world) == 0 and world.proposed(company) == [("10", "same code")]


def test_a_killed_second_look_at_the_same_report_keeps_the_names_it_had(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    from tests.test_companies_peers import with_report

    company = with_report(world, "We compete with Invented 20 Inc. and others.")
    world.other(20, "2000", 5000)
    assert world.run() is None and world.proposed(company) == [("20", "named")]

    def killed(*_: Any) -> Any:
        raise KeyboardInterrupt

    monkeypatch.setattr(peers.competitors, "VERSION", 99)
    monkeypatch.setattr(peers.competitors, "find", killed)
    with pytest.raises(KeyboardInterrupt):
        world.run()
    assert world.run() is None and reports_asked(world) == 0 and world.proposed(company) == [("20", "named")]


def test_a_refusal_of_the_sec_at_a_site_companys_own_report_is_no_attempt(world: World) -> None:
    from tests.test_companies_peers import with_report

    with_report(world, "We compete with Invented 20 Inc. and others.")
    address = next(one for one in world.sec.answers if one.endswith("inv-1.htm"))
    text, world.sec.answers[address] = world.sec.answers[address], 403
    world.run()
    world.sec.answers[address] = text
    assert world.run() is None and reports_asked(world) == 1


def test_names_the_table_refuses_cost_only_that_report(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    from tests.test_companies_peers import with_report

    company = with_report(world, "We compete with Invented 20 Inc. and others.")
    world.other(10, "3711", 90)
    world.other(20, "2000", 5000)
    real = world.db.add

    def refuses(table: str, rows: Any, *more: Any, **named: Any) -> Any:
        if table == "filers" and any("compete with" in (row.get("names") or "") for row in rows):
            raise DatabaseRefuses("a text that could hold anything")
        return real(table, rows, *more, **named)

    monkeypatch.setattr(world.db, "add", refuses)
    assert world.run() is None and world.proposed(company) == [("10", "same code")]
    assert world.run() is None and reports_asked(world) == 0


# ── N2: characters nobody sees ─────────────────────────────────────────────────────────────────────────────────────
def test_a_quote_holds_no_hidden_characters_and_a_normal_one_stays_letter_for_letter() -> None:
    hidden = "\u202e\u2066\u200b\u200f\ufeff\u2060"
    [one] = competitors.find(f"<p>We compete{hidden} with {hidden}Invented 20 Inc.{hidden} and others.</p>", "1", LISTED)
    assert one.quote == "We compete with Invented 20 Inc. and others."
    normal = "We compete with Invented 20 Inc. – “Société Générale” (日本), 5% & more; it’s a market of €3 bn."
    assert competitors.quote(normal, "Invented 20") == normal
    long = "We compete with Invented 20 Inc. and " + hidden * 200 + "others."
    assert competitors.quote(long, "Invented 20") == "We compete with Invented 20 Inc. and others.", "what is dropped does not count for the length"
    longer = "others and " * 100 + "Invented 20 Inc. " + "and others " * 100
    assert competitors.quote(longer, "Invented 20") in longer and len(competitors.quote(longer, "Invented 20")) <= competitors.LONGEST


# ── U1: amounts that are no figures ────────────────────────────────────────────────────────────────────────────────
def test_an_amount_below_a_dollar_is_no_figure_and_a_ratio_that_cannot_be_written_costs_nothing() -> None:
    found = peers.of_frame(frame({7: Decimal("1E-30"), 8: Decimal("0.99"), 9: 1}))
    assert "7" not in found and "8" not in found and found["9"][0] == 1
    assert "7" not in peers.of_frame(frame({7: Decimal("-0.5")}), signed=True) and peers.of_frame(frame({7: -5}), signed=True)["7"][0] == -5
    assert peers.share(Decimal("1E+40"), Decimal("1E-40")) is None and peers.share(Decimal(1), Decimal(0)) is None and peers.share(None, Decimal(1)) is None
    assert peers.share(Decimal(1), Decimal(4)) == Decimal("0.25")


# ── C2: January ────────────────────────────────────────────────────────────────────────────────────────────────────
def test_in_january_the_year_before_gives_the_figures_and_the_newer_year_wins_company_by_company(world: World) -> None:
    town(world)
    world.today = dt.date(2027, 1, 5)
    sizes = {cik: int(amount) for cik, amount in world.amounts.items()}
    world.amounts = {11: 200 * BN}  # of the year just ended only one has reported
    first, operating = peers.REVENUE[0], peers.INCOME[0]
    world.sec.answers |= {sec.frame(first, 2025): frame(sizes), sec.frame(first, 2024): frame({10: 45 * BN, 11: 80 * BN}, "2024-12-31"),
                          sec.frame(operating, 2025): frame({10: 9 * BN, 11: 1}), sec.frame(operating, 2026): frame({11: 50 * BN}, "2026-12-31"),
                          peers.float_frame(2025, 2): frame({10: 500 * BN}, "2025-06-30")}
    assert world.run() is None
    ten, eleven = newest(world, 10), newest(world, 11)
    assert (ten["revenue"], ten["revenue_end"], ten["margin"], ten["growth"], ten["public_float"]) == (90 * BN, dt.date(2025, 12, 31), Decimal("0.1"), Decimal(1), 500 * BN)
    assert (eleven["revenue"], eleven["margin"], eleven["growth"]) == (200 * BN, Decimal("0.25"), Decimal("1.1978")), "its newer year, with that year's income and the year before it"


# ── C3: a failed second reading ────────────────────────────────────────────────────────────────────────────────────
def test_a_failed_second_reading_keeps_the_older_words_and_is_asked_again_after_days_not_a_year(world: World) -> None:
    town(world)
    world.run()
    world.today += dt.timedelta(days=peers.YEAR)
    report(world, 10, 404, "3790")
    assert world.run() is None and reports_asked(world) == 7
    assert json.loads(newest(world, 10)["words"])["gadgets"] == 2 and newest(world, 10)["tried_on"] == world.today != newest(world, 10)["read_on"]
    world.today += dt.timedelta(days=peers.RETRY_DAYS - 1)
    assert world.run() is None and reports_asked(world) == 0
    world.today += dt.timedelta(days=1)
    assert world.run() is None and reports_asked(world) == 1


# ── C5: the reason of a weak proposal ──────────────────────────────────────────────────────────────────────────────
def test_the_size_is_named_only_where_it_gave_points() -> None:
    [far] = peer_score.propose(OWN, [filer(2, "3711", 1)], {})
    assert far.parts == {"code": Decimal("10.0")} and far.peer.reason.startswith("Weak proposal, please check: only the industry code speaks for it. ")
    [near] = peer_score.propose(OWN, [filer(2, "3711", 90)], {})
    assert near.peer.reason.startswith("Weak proposal, please check: only the industry code and the size speak for it. ")
    [sized] = peer_score.propose(OWN, [filer(2, "2000", 90)], {})
    assert sized.peer.reason.startswith("Weak proposal, please check: only the size speaks for it. ")


# ── the turn back ──────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_company_whose_new_list_later_has_too_few_good_ones_gets_the_older_list_again(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    company = town(world, c12=TRACTORS)  # two good ones by the new rule; with three it would stay, by the margin of peers.STAYS (second correctness review, C3)
    assert world.run() is None and rule(capsys.readouterr().out) == "new: 1"
    assert world.db.proposed(company, True)[0][9] is not None
    for cik in (40, 41, 42, 43):  # four of its own code come to the list, and they build tractors: good by the older rule, weak by the new
        world.other(cik, "3711", 60 + cik)
        report(world, cik, TRACTORS, "3711")
    world.today += dt.timedelta(days=1)
    assert world.run() is None and rule(capsys.readouterr().out) == "old, the new has fewer good ones: 1"
    found = world.db.proposed(company, True)
    assert [(row[4], row[5], row[9], row[10]) for row in found[:4]] == [("same code", False, None, None)] * 4 and all(row[9] is None for row in found)
