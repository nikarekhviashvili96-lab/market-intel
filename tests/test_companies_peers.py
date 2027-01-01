"""SPEC-0026 REQ-2613 (D-761 point 3): peers proposed by code from all companies that report to the SEC. Every company, code and amount here is
INVENTED, in the shape we expect; what only a database shows is in tests/db/test_companies_peers.py."""

from __future__ import annotations

import datetime as dt
import re
import uuid
from dataclasses import replace
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest

from ingest.companies import peers, sec
from ingest.companies.peers import Filer, Named
from tests.companies_stand_ins import Memory, Sec, record
from tests.test_companies_migration import statements

TODAY = dt.date(2026, 12, 31)
BN = 10**9


def filer(cik: int, code: str | None = "3711", revenue: float | None = 100, **more: Any) -> Filer:
    return Filer(str(cik), f"Invented {cik} Inc.", f"T{cik}", None if revenue is None else Decimal(str(revenue)) * BN, None if revenue is None else dt.date(2025, 12, 31),
                 code, f"Trade {code}" if code else None, TODAY, **more)


OWN = filer(1)


def order(*others: Filer, own: Filer = OWN, named: Any = ()) -> list[tuple[str, str]]:
    return [(peer.cik, peer.evidence) for peer in peers.propose(own, others, named)]


# ── the order of evidence ──────────────────────────────────────────────────────────────────────────────────────────
def test_a_named_competitor_then_the_same_code_then_a_neighbouring_one_then_the_weak_ones() -> None:
    others = [filer(2, "9999", 101), filer(3, "3790", 90), filer(4, "3711", 1), filer(5, "3714", 99), filer(6, "3711", 40), filer(7, "2000", 5)]
    named = [Named("7", "We compete with Invented 7.", "https://www.sec.gov/Archives/edgar/data/1/1/a.htm")]
    assert order(*others, named=named) == [("7", "named"), ("6", "same code"), ("5", "related code"), ("4", "same code, other size"), ("3", "broad code"), ("2", "size")]
    assert [peer.weak for peer in peers.propose(OWN, others, named)] == [False, False, False, True, True, True]


def test_within_one_evidence_the_nearest_in_size_stands_first_whether_larger_or_smaller() -> None:
    assert [cik for cik, _ in order(filer(2, revenue=300), filer(3, revenue=50), filer(4, revenue=110), filer(5, revenue=10))] == ["4", "3", "2", "5"]


def test_a_bank_stands_only_beside_banks_and_one_whose_industry_is_not_known_nowhere() -> None:
    bank, insurer, unknown = filer(2, "6021"), filer(3, "6311"), filer(4, None)
    assert order(bank, insurer, unknown) == []
    assert order(OWN, insurer, unknown, filer(5, "6022", 90), own=bank) == [("5", "related code")]
    said = [Named("2", "We compete with Invented 2.", "x")]
    assert order(bank, named=said) == [], "a bank an ordinary company names is not put beside it either"
    assert order(unknown, named=[Named("4", "We compete with Invented 4.", "x")]) == [], "nor one of which nobody knows whether it is a bank"


def test_the_industry_of_a_competitor_it_names_is_asked_first_whatever_its_size() -> None:
    own = replace(OWN, named=(Named("9", "We compete with Invented 9.", "x"), Named("8", "We compete with Invented 8.", "x"), Named("404", "y", "x")))
    filers = {one.cik: one for one in (own, filer(2, None), replace(filer(9, None), revenue=None), filer(8))}
    assert peers.missing([own], {cik: replace(one, code_read_on=TODAY if one.industry_code else None) for cik, one in filers.items()}) == ["9", "2"]


def test_the_company_itself_and_one_named_twice_are_never_two_peers() -> None:
    said = [Named(cik, "x", "y") for cik in ("1", "2", "2", "404")]
    assert order(OWN, filer(2), named=said) == [("2", "named")]


def test_the_limits_of_a_similar_size() -> None:
    assert order(filer(2, revenue=4)) == [("2", "same code")] and order(filer(2, revenue=3.99)) == [("2", "same code, other size")]
    assert order(filer(2, "3714", 3.99)) == [] == order(filer(2, "3790", 2501))
    assert order(filer(2, "2000", 300)) == [("2", "size")] and order(filer(2, "2000", 301)) == []


def test_a_code_of_three_digits_is_the_one_of_four_with_a_nought_before_it() -> None:
    assert order(filer(2, "0700"), own=replace(OWN, industry_code="700")) == [("2", "same code")]


def test_without_a_size_of_its_own_the_same_industry_stands_the_largest_first_and_says_so() -> None:
    found = peers.propose(replace(OWN, revenue=None), [filer(2, revenue=1), filer(3, revenue=9), filer(4, "3714"), filer(5, "2000")])
    assert [(peer.cik, peer.weak) for peer in found] == [("3", True), ("2", True)] and "cannot be compared" in found[0].reason


def test_at_most_twelve() -> None:
    assert len(peers.propose(OWN, [filer(n) for n in range(2, 40)])) == 12


@pytest.mark.parametrize("other, said", [
    (filer(2, revenue=97.69), "The same industry at the SEC: Trade 3711; revenue $97.7bn in the year to Dec 2025."), (filer(2, "3714", 275.2), "A neighbouring industry at the SEC: Trade 3714; revenue $275bn in the year to Dec 2025."),
    (filer(2, revenue=0.0052), "The same industry at the SEC: Trade 3711; but far smaller: revenue $5.2m in the year to Dec 2025."),
    (filer(2, revenue=9_000), "The same industry at the SEC: Trade 3711; but far larger: revenue $9,000bn in the year to Dec 2025."),
    (filer(2, "3790"), "Only the wide industry group is the same: Trade 3790; revenue $100bn in the year to Dec 2025."), (filer(2, "2000"), "Only the size is similar: revenue $100bn in the year to Dec 2025; its industry is Trade 2000."),
    (replace(filer(2), industry=None), "The same industry at the SEC: code 3711; revenue $100bn in the year to Dec 2025."),
])
def test_each_peer_has_one_short_reason(other: Filer, said: str) -> None:
    assert [peer.reason for peer in peers.propose(OWN, [other])] == [said]


# ── the frames ─────────────────────────────────────────────────────────────────────────────────────────────────────
def frame(rows: dict[int, Any], end: str = "2025-12-31", fill: int = 100) -> dict[str, Any]:
    """`fill` more companies the list does not have, so that it is long enough to be a year of everybody."""
    return {"data": [{"cik": cik, "val": value, "end": end, "accn": "x"} for cik, value in {**{800_000 + n: 5 for n in range(fill)}, **rows}.items()]}


def test_a_frame_that_is_short_or_odd_is_not_used() -> None:
    assert peers.of_frame(frame({7: 9}))["7"] == (Decimal(9), dt.date(2025, 12, 31))
    for answer in (None, [], {"data": 1}, {"rows": []}, frame({7: 9}, fill=98)):
        assert peers.of_frame(answer) == {}


@pytest.mark.parametrize("wrong", [{"cik": "7"}, {"cik": True}, {"cik": 0}, {"val": "9"}, {"val": True}, {"val": 0}, {"val": -4}, {"val": 2 * 10**12}, {"val": None},
                                   {"end": None}, {"end": "2025-13-01"}, {"end": "1925-01-01"}])
def test_a_row_of_a_frame_that_is_no_amount_of_a_company_is_left_out(wrong: dict[str, Any]) -> None:
    answer = frame({})
    answer["data"].append({"cik": 7, "val": 9, "end": "2025-12-31"} | wrong)
    assert len(peers.of_frame(answer)) == 100


def test_the_size_is_the_largest_of_its_names_in_the_newest_year_that_has_one() -> None:
    there = Sec()
    first, second, _ = peers.REVENUE
    there.answers |= {sec.frame(first, 2025): frame({7: 9}), sec.frame(second, 2025): frame({7: 4}), sec.frame(first, 2024): frame({7: 100, 8: 3}, "2024-12-31")}
    found = peers.sizes(there.reader(), TODAY)
    assert found["7"] == (Decimal(9), dt.date(2025, 12, 31)) and found["8"] == (Decimal(3), dt.date(2024, 12, 31))
    assert len(there.asked) == 9, "nine questions a run, however many companies there are"


# ── a whole run ────────────────────────────────────────────────────────────────────────────────────────────────────
class World:
    def __init__(self) -> None:
        self.sec, self.db, self.today = Sec(), Memory(), TODAY
        self.amounts: dict[int, float] = {}

    def site(self, cik: int, code: str, revenue: float | None = None, kind: str = "ordinary") -> uuid.UUID:
        [(company,)] = self.db.add("companies", [{"addition_id": None, "country": "US", "cik": str(cik)}], "id")
        self.db.add("company_details", [{"company_id": company, "name": f"Invented {cik} Inc.", "ticker": f"T{cik}", "kind": kind, "financial_kind": None, "industry_code": code}])
        if revenue is not None:
            self.db.add("measures", [{"company_id": company, "measure_id": "revenue_shown", "basis": "fiscal year", "fiscal_year": 2025, "segment": None, "value": Decimal(str(revenue)) * BN,
                                      "reason": None, "period_start": dt.date(2025, 1, 1), "period_end": dt.date(2025, 12, 31), "unit": "money", "currency": "USD", "fingerprint": str(cik)}])
        self.other(cik, code, revenue)
        return company

    def other(self, cik: int, code: str, revenue: float | None, *more_tickers: str) -> None:
        for ticker in (f"T{cik}", *more_tickers):
            self.db.add("listings", [{"source": "sec", "ticker": ticker, "cik": str(cik), "name": f"Invented {cik} Inc.", "exchange": None, "list_order": 1, "listed": True}])
        self.sec.answers[sec.submissions(cik)] = record(cik=cik, sic=code, sicDescription=f"Trade {code}")
        if revenue is not None:
            self.amounts[cik] = int(revenue * BN)

    def run(self) -> str | None:
        self.sec.asked.clear()
        self.sec.answers[sec.frame(peers.REVENUE[0], self.today.year - 1)] = frame(self.amounts)
        with_figures = self.db.transaction
        self.db.transaction = lambda: _plain(with_figures)  # type: ignore[method-assign]
        self.db.day = self.today  # the database stamps a set with the day it is stored on
        return peers.refresh(self.db, self.sec.reader(peers.REPORT, peers.FLOAT), self.today)

    def codes_asked(self) -> list[int]:
        return [int(found[1]) for address in self.sec.asked if (found := re.search(r"submissions/CIK0*(\d+)", address))]

    def proposed(self, company: uuid.UUID) -> list[tuple[str, str]]:
        return [(row[1], row[4]) for row in self.db.proposed(company)]


def _plain(_: Any) -> Any:
    import contextlib

    return contextlib.nullcontext()  # the memory's own rule on measures without figures is not of this table


@pytest.fixture()
def world() -> World:
    return World()


def test_every_company_on_the_site_gets_peers_from_the_whole_list(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    cars, shop = world.site(1, "3711", 100), world.site(2, "5331", 600)
    for cik in range(10, 16):
        world.other(cik, "3711", 50 + cik)
        world.other(cik + 10, "5331", 100 + cik)
    assert world.run() is None
    assert world.proposed(cars)[:6] == [(cik, "same code") for cik in ("15", "14", "13", "12", "11", "10")]
    assert {what for _, what in world.proposed(cars)[6:]} == {"size"}, "the shops stand behind, and are weak"
    assert world.proposed(shop) == [(str(cik), "same code") for cik in range(25, 19, -1)]
    out = capsys.readouterr().out
    assert "peers for 2 companies, 2 with four good ones or more, 2 proposals new or changed" in out
    assert "T1" not in out and "Invented" not in out, "the log is public"


def test_a_second_run_asks_no_industry_again_and_stores_nothing(world: World) -> None:
    world.site(1, "3711", 100)
    for cik in range(10, 14):
        world.other(cik, "3711", cik)
    world.run()
    before = world.db.count()
    assert world.run() is None and world.db.count() == before and world.codes_asked() == [] and len(world.sec.asked) == 9


def test_only_companies_of_a_similar_size_are_asked_the_nearest_first_until_there_are_enough(world: World) -> None:
    world.site(1, "3711", 100)
    for cik in range(10, 110):
        world.other(cik, "3711", 100 + cik)
    world.other(200, "3711", 1)  # a hundred times smaller
    world.other(201, "3711", None)  # its size is not known
    world.run()
    assert world.codes_asked() == list(range(10, 10 + peers.BATCH)), "the first batch gave eight good ones"


def test_the_days_number_of_industries_holds_over_two_runs_and_the_next_day_goes_on(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(peers, "MOST_CODES", 50)
    world.site(1, "3711", 100)
    for cik in range(10, 110):
        world.other(cik, "2000", 100 + cik)
    world.run()
    assert len(world.codes_asked()) == 50
    world.run()
    assert world.codes_asked() == []
    world.today += dt.timedelta(days=1)
    world.run()
    assert len(world.codes_asked()) == 50


def test_what_was_asked_before_a_refusal_is_kept_and_the_peers_are_made_from_it(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    company = world.site(1, "3711", 100)
    for cik in range(10, 15):
        world.other(cik, "3711", 100 + cik)
    world.sec.answers[sec.submissions(12)] = 403
    assert world.run() is None
    assert world.proposed(company) == [("10", "same code"), ("11", "same code")] and "asked nothing more" in capsys.readouterr().out


def test_a_refusal_of_the_frames_leaves_the_proposals_as_they_stand(world: World) -> None:
    company = world.site(1, "3711", 100)
    world.other(10, "3711", 90)
    world.run()
    before = world.db.count()
    world.sec.answers[sec.frame(peers.REVENUE[1], 2025)] = 403
    assert world.run() is None and world.db.count() == before and world.proposed(company) == [("10", "same code")]


@pytest.mark.parametrize("answer", [404, b"<html>", {"cik": 999, "name": "Another", "sic": "3711"}, {"cik": 10}, {"cik": 10, "name": "No code", "sic": ""}])
def test_a_record_that_says_nothing_is_asked_once_and_its_company_is_never_proposed(world: World, answer: Any) -> None:
    company = world.site(1, "3711", 100)
    world.other(10, "3711", 90)
    world.sec.answers[sec.submissions(10)] = answer
    world.run()
    assert world.codes_asked() == [10] and world.proposed(company) == []
    world.today += dt.timedelta(days=1)
    world.run()
    assert world.codes_asked() == []


def test_the_reading_of_the_site_counts_for_its_own_companies(world: World) -> None:
    first, second = world.site(1, "3711", 100), world.site(2, "3711", 90)
    world.amounts = {1: 1, 2: 1}  # the frames give another size; the stored figures win
    world.run()
    assert world.proposed(first) == [("2", "same code")] and world.proposed(second) == [("1", "same code")] and world.codes_asked() == []
    assert "revenue $90.0bn in the year to Dec 2025" in world.db.proposed(first)[0][6]


def test_one_company_is_one_peer_by_its_ordinary_share(world: World) -> None:
    company = world.site(1, "3711", 100)
    world.other(10, "3711", 90, "A-PB", "TTTTT")
    world.run()
    assert [row[2] for row in world.db.proposed(company)] == ["T10"]
    assert peers.ticker_of(["GOOXL", "GOOX", "GX-A"]) == "GOOX"


def with_report(world: World, *said: str, number: str = "0000000001-26-000001") -> uuid.UUID:
    company = world.site(1, "3711", 100)
    folder = sec.report_file(1, number, "")
    world.db.add("documents", [{"company_id": company, "way": "sec", "source_id": number, "link": folder, "form": "10-K", "kind": "annual", "is_amendment": False,
                                "period_start": dt.date(2025, 1, 1), "period_end": dt.date(2025, 12, 31), "filed": dt.date(2026, 2, 1)}])
    recent = {"form": ["10-K"], "filingDate": ["2026-02-01"], "accessionNumber": [number], "primaryDocument": ["inv-1.htm"]}
    world.sec.answers[sec.submissions(1)] = {**record(cik=1, sic="3711"), "filings": {"recent": recent}}
    world.sec.answers[folder + "inv-1.htm"] = "".join(f"<p>{one}</p>" for one in said).encode()
    return company


def test_a_competitor_the_report_names_stands_first_with_its_quote_and_the_report_is_read_once(world: World) -> None:
    company = with_report(world, "We compete with Invented 20 Inc. and others.")
    world.other(10, "3711", 90)
    world.other(20, "2000", 5000)  # neither its size nor its trade speaks for it
    assert world.run() is None
    first = world.db.proposed(company)[0]
    assert first[1:3] == ("20", "T20") and first[4:6] == ("named", False)
    assert first[7:] == ("We compete with Invented 20 Inc. and others.", sec.report_file(1, "0000000001-26-000001", "inv-1.htm"))
    assert world.proposed(company)[1] == ("10", "same code")
    before = world.db.count()
    assert world.run() is None and world.db.count() == before and not any("Archives" in one for one in world.sec.asked)


def test_a_report_that_names_nobody_is_read_once_too_and_one_that_cannot_be_read_costs_no_peer(world: World) -> None:
    company = with_report(world, "We compete with many.")
    world.other(10, "3711", 90)
    world.run()
    assert world.proposed(company) == [("10", "same code")] and sum("Archives" in one for one in world.sec.asked) == 1
    world.run()
    assert not any("Archives" in one for one in world.sec.asked)
    other = World()
    company = with_report(other, "x")
    other.other(10, "3711", 90)
    other.sec.answers[sec.report_file(1, "0000000001-26-000001", "inv-1.htm")] = 404
    assert other.run() is None and other.proposed(company) == [("10", "same code")]
    other.run()
    assert not any("Archives" in one for one in other.sec.asked), "it is not asked for in every run"


def test_better_rules_look_through_the_same_report_again(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    with_report(world, "We compete with many.")
    world.other(10, "3711", 90)
    world.run()
    monkeypatch.setattr(peers.competitors, "VERSION", 99)
    world.run()
    assert sum("Archives" in one for one in world.sec.asked) == 1


def test_a_company_no_longer_in_the_secs_list_is_nobodys_peer_and_stops_nobody(world: World) -> None:
    with_report(world, "We compete with many.")
    other = world.site(2, "3711", 90)
    world.db.tables["listings"] = [row for row in world.db.tables["listings"] if row["cik"] != "1"]
    world.other(10, "3711", 90)
    for _ in range(2):
        assert world.run() is None and world.proposed(other) == [("10", "same code")]


def test_frames_nobody_can_read_are_a_fault_that_is_told(world: World) -> None:
    world.site(1, "3711", 100)
    world.other(10, "3711", 90)
    world.run()
    world.amounts = {}
    world.sec.answers |= {sec.frame(tag, year): {"rows": []} for tag in peers.REVENUE for year in (2024, 2025)}
    assert peers.refresh(world.db, world.sec.reader(), TODAY) == "NoFrame"


def test_a_fault_gives_back_its_kind_only(world: World) -> None:
    world.site(1, "3711", 100)
    world.other(10, "3711", 90)
    world.db.broken = "peer_proposals"
    assert world.run() == "DatabaseRefuses"


def test_nothing_is_asked_when_there_is_no_company_or_no_list(world: World) -> None:
    assert world.run() is None and world.sec.asked == []


# ── the text of the migration ──
FILE = Path(__file__).resolve().parents[1] / "supabase" / "migrations" / "20261231000500_spec0026_peers.sql"
CODE = re.sub(r"--[^\n]*", "", FILE.read_text(encoding="utf-8"))
OURS = r"companies\.(?:filers|peer_proposals|peer_choices)(?:_current|_id_seq)?"
MANY = rf"{OURS}(?:, {OURS})*"
ALLOWED = (
    rf"create table {OURS} \(.*\)", rf"create index \w+ on {OURS} \([\w, ]+\)", rf"create view {OURS} with \(security_invoker = true\) as select .*",
    rf"alter table {OURS} enable row level security", rf"create trigger append_only before update or delete on {OURS} for each row execute function core\.refuse_change\(\)",
    rf"create trigger no_truncate before truncate on {OURS} for each statement execute function core\.refuse_change\(\)",
    rf"create policy read_owner on {OURS} for select to authenticated using \(\(select core\.app_role\(\)\) = 'owner'\)",
    r"create policy insert_owner on companies\.peer_choices for insert to authenticated with check \(\(select core\.app_role\(\)\) = 'owner' and created_by = \(select auth\.uid\(\)\)\)",
    rf"revoke all on (?:sequence )?{MANY} from public, anon, authenticated, service_role, ai_reader, ingest_writer", rf"grant select on {MANY} to authenticated",
    r"grant insert \(company_id, created_by, peer_cik, choice\) on companies\.peer_choices to authenticated",
    r"grant select on companies\.filers, companies\.peer_proposals to ingest_writer",
    r"grant insert \([\w, ]+\) on companies\.(?:filers|peer_proposals) to ingest_writer",
    r"create policy read_job on companies\.(?:filers|peer_proposals) for select to ingest_writer using \(true\)",
    r"create policy insert_job on companies\.(?:filers|peer_proposals) for insert to ingest_writer with check \(true\)",
)


def test_the_migration_only_adds_and_only_its_own_three_tables() -> None:
    assert [one for one in statements(CODE) if not any(re.fullmatch(form, one) for form in ALLOWED)] == []
    assert len(statements(CODE)) == 3 + 2 + 2 + 3 + 6 + 4 + 2 + 2 + 3 + 4


def test_the_tables_words_are_those_of_the_code() -> None:
    table = next(one for one in statements(CODE) if one.startswith("create table companies.peer_proposals"))
    lists = [re.findall(r"'([^']+)'", found) for found in re.findall(r"evidence in \(([^)]*)\)", table)]
    assert lists == [list(peers.EVIDENCE), list(peers.WEAK)] and f"between 1 and {peers.KEPT})" in table
