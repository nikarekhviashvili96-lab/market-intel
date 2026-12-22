"""SPEC-0013 REQ-1301, REQ-1309, REQ-1320, REQ-1323 (CI database): the new Radar institutions and AI sources are
registered owner-only and AI items go in with region 'ai'; "Updated … Tbilisi" reads the latest successful run only;
the schedule (ADR-0103) has its three cron jobs, sends nothing and logs "skipped: no secret" while the Vault secret is
missing, starts only the two scheduled workflows, and no account of the site can call it or read its log."""

from __future__ import annotations

import datetime as dt
import uuid

import psycopg

from ingest import feeds

NEW_SOURCES = {"srb", "fdic", "worldbank", "adb", "eib", "aiib", "openai", "deepmind", "mittr", "arstechnica", "theverge"}
RADAR_2026_12_22 = {"finma", "esrb"}  # owner, 2026-12-22: supabase/migrations/20261223000200_radar_finma_esrb.sql


def test_new_sources_are_registered_owner_only(s) -> None:
    s.admin()
    rows = dict(s.rows("select id, shareable from core.sources where id = any(%s)", (list(NEW_SOURCES),)))
    assert set(rows) == NEW_SOURCES and not any(rows.values())


def test_finma_and_esrb_are_registered_owner_only_and_take_radar_items(s) -> None:
    s.admin()
    rows = dict(s.rows("select id, shareable from core.sources where id = any(%s)", (list(RADAR_2026_12_22),)))
    assert set(rows) == RADAR_2026_12_22 and not any(rows.values())
    assert RADAR_2026_12_22 <= set(feeds.FEEDS)  # every feed source has its registry row
    s.role("ingest_writer")
    now = lambda: dt.datetime.now(dt.timezone.utc)  # noqa: E731
    at = dt.datetime(2026, 12, 14, 9, tzinfo=dt.timezone.utc)
    for source_id, publisher in (("finma", "FINMA"), ("esrb", "ESRB")):
        item = [feeds.FeedItem("A publication", f"https://{source_id}.test/1", publisher, "Press release", at)]
        assert feeds.store(s.conn, source_id, "radar", lambda item=item: item, now).rows_added == 1
    assert s.rows("select count(*) from markets.feed_items where source_id = any(%s) and kind = 'radar'",
                  (list(RADAR_2026_12_22),)) == [(2,)]


def test_ai_items_carry_their_region(s) -> None:
    s.role("ingest_writer")
    now = lambda: dt.datetime.now(dt.timezone.utc)  # noqa: E731
    at = dt.datetime(2026, 12, 12, 9, tzinfo=dt.timezone.utc)
    item = [feeds.FeedItem("A new model", "https://ai.test/1", "OpenAI", "News", at)]
    assert feeds.store(s.conn, "openai", "news", lambda: item, now, "ai").rows_added == 1
    assert s.rows("select region from markets.feed_items where link = 'https://ai.test/1'") == [("ai",)]


def test_last_success_ignores_failed_runs(s) -> None:
    s.admin()
    ok, bad = dt.datetime(2026, 12, 12, 6, tzinfo=dt.timezone.utc), dt.datetime(2026, 12, 12, 8, tzinfo=dt.timezone.utc)
    for ended, result in ((ok, "success"), (bad, "failed")):
        s.conn.execute(
            "insert into core.job_runs (run_id, source_id, started_at, ended_at, result, rows_added) values"
            " (%s, 'srb', %s, %s, %s, 0)", (uuid.uuid4(), ended, ended, result))
    owner = s.new_account()
    s.make_owner(owner)
    s.user(owner)
    assert s.rows("select ended_at from core.last_success where source_id = 'srb'") == [(ok,)]
    stranger = s.new_account()
    s.admin()  # a new account is a viewer: take the role away, as test_digest_access does
    s.conn.execute("delete from core.user_roles where user_id = %s", (stranger,))
    s.user(stranger)  # an account without a role reads nothing
    assert s.rows("select count(*) from core.last_success") == [(0,)]


def test_three_cron_jobs_at_their_times(s) -> None:
    s.admin()
    jobs = dict(s.rows("select jobname, schedule from cron.job where jobname in"
                       " ('feeds-every-2-hours', 'prices-after-us-close', 'digest-0730-tbilisi')"))
    assert jobs == {"feeds-every-2-hours": "5 */2 * * *", "prices-after-us-close": "30 22 * * *",
                    "digest-0730-tbilisi": "30 3 * * *"}


def test_without_the_vault_secret_a_job_sends_nothing_and_logs_why(s) -> None:
    s.admin()
    if s.rows("select count(*) from vault.decrypted_secrets where name = 'github_dispatch_token'")[0][0]:
        return  # a database that has the secret is not this test's case
    before = s.rows("select count(*) from net.http_request_queue")[0][0]
    assert s.rows("select scheduler.dispatch('ingest.yml', '{\"part\": \"feeds\"}'::jsonb)") == [("skipped",)]
    assert s.rows("select workflow, outcome, request_id from scheduler.dispatch_log order by id desc limit 1") == [
        ("ingest.yml", "skipped: no secret", None)]
    assert s.rows("select count(*) from net.http_request_queue")[0][0] == before


def test_only_the_two_scheduled_workflows_can_be_started(s) -> None:
    s.admin()
    s.refused("select scheduler.dispatch('regenerate.yml')", error=psycopg.errors.RaiseException)


def test_no_site_account_can_dispatch_or_read_the_log(s) -> None:
    owner = s.new_account()
    s.make_owner(owner)
    for become in (lambda: s.user(owner), lambda: s.role("anon"), lambda: s.role("ingest_writer"),
                   lambda: s.role("ai_reader")):
        become()
        s.refused("select scheduler.dispatch('ingest.yml')")
        s.refused("select count(*) from scheduler.dispatch_log")
