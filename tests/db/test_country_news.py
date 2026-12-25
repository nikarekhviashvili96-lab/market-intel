"""SPEC-0018 REQ-1808, REQ-1814; AC-1810 (CI database) — PLAN-0013 T2: the eight outlets of the country news, what the
two new columns of markets.feed_items take, and who reads the items. Every title is invented."""

from __future__ import annotations

import datetime as dt
import uuid

import psycopg

from ingest import feeds

SHARED = {"eurasianet"}  # group N1
OWNER_ONLY = {"astanatimes", "kursiv", "cbunews", "newsam", "bne"}  # N2
NEVER_SHARED = {"timesca", "kg24"}  # N3
ALL = sorted(SHARED | OWNER_ONLY | NEVER_SHARED)
OURS = "select source_id from markets.feed_items where link like 'https://country.test/%%' order by source_id"
INSERT = (
    "insert into markets.feed_items (link, source_id, kind, region, title, publisher, category, published_at, as_of,"
    " run_id, countries, topic_pass) values (%s, %s, 'news', 'em', 'Sample headline', 'Sample', 'News', now(), now(),"
    " %s, %s, %s)"
)


def _run(s, source_id: str) -> uuid.UUID:
    run_id = uuid.uuid4()
    now = dt.datetime.now(dt.timezone.utc)
    s.conn.execute(
        "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added, error_text)"
        " values (%s, %s, %s, %s, 'success', 1, null)", (run_id, source_id, now, now))
    return run_id


def _store_one_each(s) -> None:
    s.role("ingest_writer")
    for source_id in ALL:
        s.conn.execute(INSERT, (f"https://country.test/{source_id}", source_id, _run(s, source_id), ["kz", "uz"], True))


def test_the_eight_sources_and_their_flags(s) -> None:
    s.admin()
    rows = {r[0]: r[1:] for r in s.rows(
        "select id, shareable, terms_url, sharing_basis, sharing_decided from core.sources where id = any(%s)", (ALL,))}
    assert set(rows) == set(ALL)
    assert {i for i, r in rows.items() if r[0]} == SHARED
    for source_id, (_shareable, terms_url, basis, decided) in rows.items():
        assert terms_url.startswith("https://"), source_id
        assert basis.endswith("only title, link, outlet, category and date are stored"), source_id
        assert decided == dt.date(2026, 12, 22), source_id


def test_the_outlets_left_out_are_not_registered(s) -> None:
    s.admin()
    assert s.rows("select id from core.sources where name ~* 'trend|azernews|kun\\.uz|daryo|akipress|armenpress'") == []
    # the owner, 2026-12-25: "leave out APA, RFE/RL and Azatutyun"
    assert s.rows("select id from core.sources where name ~* '^apa$|rfe|azatutyun' or terms_url ~* 'apa\\.az|rferl|azatutyun'") == []


def test_the_columns_take_the_five_country_codes_only(s) -> None:
    s.role("ingest_writer")
    run_id = _run(s, "eurasianet")

    def link(name: str) -> str:
        return f"https://country.test/{name}"

    s.conn.execute(INSERT, (link("all"), "eurasianet", run_id, ["kz", "uz", "kg", "am", "az"], True))
    s.conn.execute(INSERT, (link("none"), "eurasianet", run_id, [], False))
    for name, countries in (("ge", ["ge"]), ("mixed", ["kz", "us"]), ("upper", ["KZ"]), ("word", ["kazakhstan"]),
                            ("null", ["kz", None])):
        s.refused(INSERT, (link(name), "eurasianet", run_id, countries, True), psycopg.errors.CheckViolation)


def test_items_that_are_not_country_news_hold_nothing_in_the_new_columns(s) -> None:
    s.role("ingest_writer")
    s.conn.execute(
        "insert into markets.feed_items (link, source_id, kind, title, publisher, category, published_at, as_of, run_id)"
        " values ('https://country.test/radar', 'bis', 'radar', 'Sample', 'BIS', 'News', now(), now(), %s)",
        (_run(s, "bis"),))
    assert s.rows("select countries, topic_pass from markets.feed_items where link = 'https://country.test/radar'") == [
        (None, None)]
    s.admin()
    assert s.rows("select count(*) from markets.feed_items where region <> 'em'"
                  " and (countries is not null or topic_pass is not null)") == [(0,)]


def test_the_owner_reads_every_item_and_a_viewer_only_the_shareable_ones(s) -> None:
    _store_one_each(s)
    owner, viewer = s.new_account(), s.new_account()
    s.make_owner(owner)
    s.user(owner)
    assert [r[0] for r in s.rows(OURS)] == ALL
    s.user(viewer)
    assert {r[0] for r in s.rows(OURS)} == SHARED
    # asked directly, by region or by source
    assert {r[0] for r in s.rows("select source_id from markets.feed_items where region = 'em' or source_id = any(%s)",
                                 (ALL,))} == SHARED
    s.anon()
    s.refused("select * from markets.feed_items")


def test_the_two_personal_use_outlets_can_never_be_made_shareable(s) -> None:
    s.admin()
    for source_id in sorted(NEVER_SHARED):
        s.refused("update core.sources set shareable = true where id = %s", (source_id,), psycopg.errors.CheckViolation)
    # the check names these two only: another outlet's flag stays the owner's to decide
    s.conn.execute("update core.sources set shareable = true where id = 'astanatimes'")


def test_the_feeds_run_stores_country_items_and_their_rule_result(s) -> None:
    """PLAN-0013 T4 on the real table: the job's own statement, as the job's own role."""
    s.role("ingest_writer")
    at = dt.datetime(2026, 12, 25, 9, tzinfo=dt.timezone.utc)
    items = [feeds.FeedItem(title, f"https://country.test/{n}", "Kursiv Media", "News", at) for n, title in enumerate([
        "Invented: Kazakhstan and Uzbekistan agree on a loan", "Invented: Baku hosts a concert", "Invented: Paris market opens"])]

    def now() -> dt.datetime:
        return dt.datetime.now(dt.timezone.utc)

    run = feeds._store_country(s.conn, "kursiv", lambda: items, now, 0)
    assert (run.result, run.rows_added, run.error) == ("success", 2, None)
    assert s.rows("select link, kind, region, publisher, category, published_at, image_url, countries, topic_pass"
                  " from markets.feed_items where link like 'https://country.test/%%' order by link", ()) == [
        ("https://country.test/0", "news", "em", "Kursiv Media", "News", at, None, ["kz", "uz"], True),
        ("https://country.test/1", "news", "em", "Kursiv Media", "News", at, None, ["az"], False)]
    again = feeds._store_country(s.conn, "kursiv", lambda: items, now, 0)
    assert (again.result, again.rows_added) == ("success", 0)
    # a source that is not registered: a note, and the connection still works
    unknown = feeds._store_country(s.conn, "nobody", lambda: items, now, 0)
    assert unknown.result == "failed" and (unknown.error or "").endswith("this run is not recorded")
    assert s.rows("select count(*) from markets.feed_items where source_id = 'nobody'") == [(0,)]
