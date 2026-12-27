"""PLAN-0011 T5 (SPEC-0020 REQ-2001, REQ-2008, AC-2013), CI database: a whole run of the Weekly letter's two commands as
the job's role, on the real tables. The run without a database is tests/test_weekly_run.py."""

from __future__ import annotations

import uuid
from contextlib import nullcontext
from pathlib import Path
from typing import Any

import psycopg
import pytest

from ingest import digest_facts, weekly, weekly_facts
from tests import weekly_run as week
from tests.newsletter_run import execution, give_inputs
from tests.test_weekly_run import FILLER
from tests.weekly_run import DEEPMIND, FACTS_INPUT, HEADLINE, ITEMS, RADAR, answer

STORED = [i for i in ITEMS if i.source_id not in ("mistral", "nvidia")]  # their registry rows come with T1's migration


@pytest.fixture
def job(s, monkeypatch: pytest.MonkeyPatch):
    """The week's closes and items are stored, and the commands use the test's transaction, as the job's role."""
    s.admin()
    run = uuid.uuid4()
    s.conn.execute("insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added)"
                   " values (%s, 'fed', now(), now(), 'success', 4)", (run,))
    for sid in (*weekly_facts.FUNDS, *weekly_facts.RATES):
        for day, value in FACTS_INPUT.history[sid]:
            s.conn.execute("insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id)"
                           " select id, %s, %s, now(), source_id, %s from core.series where id = %s", (day, value, run, sid))
    for day, value, stored in (("2026-10-01", 4.4, "2026-11-06"), ("2026-11-01", 4.5, "2026-12-16")):
        s.conn.execute("insert into markets.observations (series_id, observation_date, value, as_of, source_id, run_id)"
                       " select id, %s::date, %s::numeric, %s::timestamptz, source_id, %s from core.series"
                       " where id = 'UNRATE'",
                       (day, value, f"{stored} 13:31+00", run))
    for i in STORED:
        s.conn.execute(
            "insert into markets.feed_items (link, source_id, kind, region, title, publisher, category, published_at,"
            " as_of, run_id) values (%s, %s, %s, %s, %s, %s, 'general', %s, now(), %s)",
            (i.link, i.source_id, i.kind, "global" if i.source_id in ("fed", "finnhub") else "ai", i.title, i.publisher,
             i.published_at, run))
    s.role("ingest_writer")
    monkeypatch.setattr(weekly, "_connect", lambda: nullcontext(s.conn))
    give_inputs(monkeypatch, "weekly", "scheduled", "2026-12-18")
    week.answer_the_web(monkeypatch, {DEEPMIND.link: week.TEXTS[DEEPMIND.link] + FILLER})
    return s


def letter() -> dict[str, Any]:
    out = answer()
    out["market"] = [p for p in out["market"] if p["cause_id"] in (None, RADAR.id, HEADLINE.id)]
    out["ai"] = [i for i in out["ai"] if i["item"] == DEEPMIND.id]
    return out


def prepare(tmp: Path) -> int:
    return weekly.main(["prepare", str(tmp / "writer"), str(tmp / "weekly.json")])


def guard(tmp: Path, given: object) -> int:
    return weekly.main(["guard", str(tmp / "weekly.json"), execution(tmp / "execution.json", given)])


def test_a_good_letter_with_its_request_facts_and_records(job, tmp_path: Path) -> None:
    assert prepare(tmp_path) == 0 and guard(tmp_path, letter()) == 0
    [(kind, status, title, start, end, facts, hash_, same_request)] = job.rows(
        "select i.kind, i.status, i.title, i.period_start::text, i.period_end::text, i.facts, i.facts_hash,"
        " i.request_id = r.id from markets.issues i, markets.issue_requests r")
    assert (kind, status, title, start, end, same_request) == (
        "weekly", "ok", "Weekly letter — Saturday, December 19, 2026", "2026-12-12", "2026-12-18", True)
    assert digest_facts.facts_hash(facts) == hash_
    assert next(f for f in facts["series"] if f["id"] == "SPY")["week"]["text"] == "+3.13%"
    assert [(r["id"], r["value_text"], r["date"]) for r in facts["releases"]] == [("UNRATE", "4.50%", "2026-12-16")]
    assert sorted(job.rows("select item_link, was_read, used from markets.issue_sources")) == [
        (DEEPMIND.link, True, True), ("https://openai.com/index/meet-skydive", False, False)]


def test_a_refused_letter_and_a_week_without_material(job, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    assert prepare(tmp_path) == 0
    bad = letter()
    bad["market"][0]["text"] = "Your portfolio rose 7.77%."
    assert guard(tmp_path, bad) == 1
    give_inputs(monkeypatch, "weekly", "scheduled", "2020-01-03")
    assert prepare(tmp_path) == 1
    assert job.rows("select status, reason, body is null, facts is null from markets.issues order by id") == [
        ("rejected", "portfolio: the writer wrote about the portfolio", True, False),
        ("rejected", "no material", True, False)]


def test_a_facts_only_run_stores_one_request_and_one_rejected_record_with_the_facts(
        job, monkeypatch: pytest.MonkeyPatch) -> None:
    """PLAN-0011 T16 (AC-2014), as the job's role on the real tables: the tables' own rules take the record."""
    give_inputs(monkeypatch, "weekly-facts", "generated", "2026-12-18")
    assert weekly.main(["facts"]) == 0
    assert job.rows("select kind, origin, period_start::text, period_end::text from markets.issue_requests") == [
        ("weekly", "generated", "2026-12-12", "2026-12-18")]
    [(kind, origin, status, reason, no_body, no_model, facts, hash_, same_request)] = job.rows(
        "select i.kind, i.origin, i.status, i.reason, i.body is null, i.model is null, i.facts, i.facts_hash,"
        " i.request_id = r.id from markets.issues i, markets.issue_requests r")
    assert (kind, origin, status, reason, no_body, no_model, same_request) == (
        "weekly", "generated", "rejected", "facts only, no writer", True, True, True)
    assert digest_facts.facts_hash(facts) == hash_ and facts["week"] == "2026-12-18"
    assert next(f for f in facts["series"] if f["id"] == "SPY")["week"]["text"] == "+3.13%"
    assert job.rows("select count(*) from markets.issue_sources") == [(0,)]


@pytest.mark.parametrize("table", ["lots", "sales", "portfolios", "watchlist"])
def test_the_job_is_refused_on_the_portfolio(job, table: str) -> None:
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        job.rows(f"select * from portfolio.{table}")  # noqa: S608 — the four names above
