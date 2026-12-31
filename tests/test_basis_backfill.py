"""PLAN-0003 T10 and T11 — `python -m ingest --basis-backfill` and the daily run's price lines, end to end through
`main` with an in-memory stand-in for the database and for Yahoo. It proves the wiring: which series are asked, over
which dates, what the public log says and what it must not say. The SQL, the roles and the tables' own rules are
proved by tests/db/test_price_basis_job.py in CI.
"""

from __future__ import annotations

import datetime as dt
from contextlib import contextmanager
from decimal import Decimal
from typing import Any

import psycopg
import pytest

from ingest import __main__ as M
from ingest.fred import Observation, ParsedSeries
from ingest.job import (
    KIND_BASIS_BACKFILL,
    KIND_FULL_CHECK,
    KIND_FULL_SERIES,
    SQL_LAST_FULL_PASS,
    BasisRow,
    count_text,
    history_start,
)

TODAY = dt.datetime.now(dt.timezone.utc).date()


def ago(days: int) -> dt.date:
    return TODAY - dt.timedelta(days=days)


# date → (adjusted close, raw close, split ratio, dividend)
Answer = dict[dt.date, tuple[str, str, str, str]]
# PUB's split is outside the 30-day window and stored history starts near the 13 months: a daily run asks the window
PUB: Answer = {ago(380): ("50", "101", "1", "0"), ago(200): ("50.5", "51", "2", "0"), ago(8): ("51", "51", "1", "0")}
HID: Answer = {ago(3000): ("7", "9", "1", "0"), ago(8): ("8", "8.5", "1", "0.4")}


class Result:
    def __init__(self, rows: list[tuple]) -> None:
        self.rows = rows

    def fetchone(self) -> tuple | None:
        return self.rows[0] if self.rows else None

    def fetchall(self) -> list[tuple]:
        return self.rows


class Database:
    """The few reads and writes the prices part of `main` and `ingest.job.run` make, kept in lists."""

    def __init__(self, registry: list[tuple[str, bool]], tracked: set[str], run_log_readable: bool = False) -> None:
        self.registry, self.tracked, self.readable = registry, tracked, run_log_readable
        self.obs: list[tuple] = []  # series, date, value, as_of, source, run id
        self.basis: list[tuple] = []  # series, date, raw close, split ratio, dividend, as_of, source, run id
        self.runs: list[tuple] = []
        self.known_sources: set[str] = set()  # of READ_FROM's: none, as before their migration
        self.companies: set[str] | None = set()  # the tickers of the page Companies; None: before their migration

    def __enter__(self) -> "Database":
        return self

    def __exit__(self, *a: object) -> None:
        return None

    @contextmanager
    def transaction(self):
        kept = (list(self.obs), list(self.basis), list(self.runs))
        try:
            yield
        except BaseException:
            self.obs, self.basis, self.runs = kept
            raise

    @contextmanager
    def cursor(self):
        yield self

    def executemany(self, sql: str, rows: list[tuple]) -> None:
        (self.obs if "into markets.observations" in sql else self.basis).extend(rows)

    def seed(self, series: str, answer: Answer) -> None:
        """Adjusted closes as the job stored them before it knew raw closes."""
        old = dt.datetime(2026, 1, 1, tzinfo=dt.timezone.utc)
        self.obs.extend((series, day, Decimal(cells[0]), old, "yahoo", None) for day, cells in answer.items())

    def latest(self, table: list[tuple], series: str) -> dict[dt.date, tuple]:
        out: dict[dt.date, tuple] = {}
        as_of = 3 if table is self.obs else 5
        for row in sorted((r for r in table if r[0] == series), key=lambda r: (r[1], r[as_of])):
            out[row[1]] = row
        return out

    def execute(self, sql: str, params: tuple = ()) -> Result:
        if sql == M.SQL_RECENT_DISPATCHES:
            return Result([])
        if sql == M.SQL_KNOWN_SOURCES:
            return Result([(source,) for source in params[0] if source in self.known_sources])
        if sql == SQL_LAST_FULL_PASS:
            assert "job_runs" not in sql and params == (), "the job asks the function, never the table (D-095)"
            if not self.readable:  # the code is deployed before the migration
                raise psycopg.errors.UndefinedFunction("function core.last_full_check() does not exist")
            passes = (KIND_FULL_CHECK, KIND_BASIS_BACKFILL)
            done = [r[3] for r in self.runs if r[4] == "success" and len(r) == 8 and r[7] in passes]
            return Result([(max(done) if done else None,)])
        if "s.owner_only," in sql:  # the registry, with each series' oldest stored date
            return Result([(sid, "yahoo", private, min((r[1] for r in self.obs if r[0] == sid), default=None))
                           for sid, private in self.registry])
        if "quote_currency from core.series" in sql:
            return Result([])
        if sql == "select * from companies.track_prices()":
            if self.companies is None:  # the code is deployed before the migration
                raise psycopg.errors.UndefinedFunction("function companies.track_prices() does not exist")
            self.registry.extend((sid, True) for sid in sorted(self.companies) if sid not in dict(self.registry))
            return Result([(sid,) for sid in sorted(self.companies)])
        if "portfolio.tracked_symbols" in sql:
            return Result([(sid,) for sid in sorted(self.tracked)])
        if "max(o.observation_date) from markets.observations o join" in sql:
            return Result([(sid, max(r[1] for r in self.obs if r[0] == sid))
                           for sid in {r[0] for r in self.obs}])
        if "select source_id, frequency from core.series" in sql:
            return Result([("yahoo", "Daily")])
        if "min(observation_date), max(observation_date) from markets.observations" in sql:
            days = [r[1] for r in self.obs if r[0] == params[0]]
            return Result([(min(days), max(days)) if days else (None, None)])
        if "select count(*), max(observation_date) from markets.observations_latest" in sql:
            days = list(self.latest(self.obs, params[0]))
            return Result([(len(days), max(days) if days else None)])
        if "from markets.observations_latest" in sql:
            return Result([(d, r[2]) for d, r in self.latest(self.obs, params[0]).items() if d >= params[1]])
        if "observation_date = any" in sql:
            return Result([(d, r[3], r[4]) for d, r in self.latest(self.basis, params[0]).items() if d in params[1]])
        if "from markets.price_basis_latest" in sql:
            return Result([(d, r[2], r[3], r[4]) for d, r in self.latest(self.basis, params[0]).items()
                           if d >= params[1]])
        if "from markets.price_basis where" in sql:
            return Result([(1,)] if any(r[0] == params[0] for r in self.basis) else [])
        if "insert into core.job_runs" in sql:
            self.runs.append(params)
            return Result([])
        raise AssertionError(f"a statement this stand-in does not know: {sql}")


def yahoo(answers: dict[str, Answer], asked: list[tuple[tuple[str, ...], dt.date, dt.date]]) -> type:
    class Yahoo:
        source_id = "yahoo"

        def __init__(self) -> None:
            self.basis: dict[str, tuple[BasisRow, ...]] = {}

        def fetch(self, symbols: list[str], start: dt.date, end: dt.date) -> dict[str, ParsedSeries]:
            asked.append((tuple(symbols), start, end))
            got: dict[str, ParsedSeries] = {}
            for symbol in symbols:
                days = sorted(d for d in answers.get(symbol, {}) if start <= d <= end)
                if not days:
                    continue
                cells = answers[symbol]
                got[symbol] = ParsedSeries(tuple(Observation(d, Decimal(cells[d][0])) for d in days), ())
                self.basis[symbol] = tuple(BasisRow(d, *(Decimal(v) for v in cells[d][1:])) for d in days)
            return got

    return Yahoo


@pytest.fixture()
def world(monkeypatch: pytest.MonkeyPatch) -> Any:
    """Two price series — PUB (public, 13 months kept) and HID (owner-only, tracked, 10 years kept) — with adjusted
    closes stored and no price basis; nothing but prices may be touched."""
    db = Database([("HID", True), ("PUB", False)], {"HID"})
    db.seed("PUB", PUB)
    db.seed("HID", HID)
    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://stand-in")
    monkeypatch.delenv("FRED_API_KEY", raising=False)
    monkeypatch.delenv("FMP_API_KEY", raising=False)
    monkeypatch.setattr(M.psycopg, "connect", lambda *a, **k: db)
    for name in ("fetch_quotes", "store_quotes", "fill_profiles"):
        monkeypatch.setattr(M.prices, name, lambda *a, _n=name, **k: pytest.fail(f"{_n} must not run"))
    monkeypatch.setattr(M.feeds, "run_all", lambda *a, **k: pytest.fail("the feeds must not run"))
    monkeypatch.setattr(M.cot, "run", lambda *a, **k: pytest.fail("the CFTC must not run"))
    monkeypatch.setattr(M, "fred_fetch", lambda *a, **k: pytest.fail("FRED must not be fetched"))
    return db


def test_the_backfill_asks_every_price_series_for_its_full_history_and_a_second_run_writes_nothing(
    world: Database, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    asked: list[tuple[tuple[str, ...], dt.date, dt.date]] = []
    monkeypatch.setattr(M.prices, "YahooSource", yahoo({"PUB": PUB, "HID": HID}, asked))
    assert M.main(["--basis-backfill"]) == 0
    # one download per series over the dates the job keeps for it: 10 years for the tracked one, 13 months otherwise
    assert sorted(asked) == sorted([
        (("HID",), history_start(TODAY, "Daily", "yahoo", True), TODAY),
        (("PUB",), history_start(TODAY, "Daily", "yahoo", False), TODAY),
    ]), asked
    out = capsys.readouterr()
    assert "PUB: raw closes stored: 3, splits stored: 1" in out.out, out.out
    assert "private tickers (1): raw closes stored: 2, splits stored: 0 in all" in out.out, out.out
    assert "basis backfill: success; 2 price series, 0 failed" in out.out, out.out
    # REQ-508 / ADR-0105: the private ticker has no name and no line of its own (a full history names it by its length)
    assert "HID" not in out.out + out.err and M.PRIVATE not in out.out, out.out
    # every stored date has a raw close and a split ratio; the adjusted closes were within the tolerance: unchanged
    assert {(r[0], r[1]) for r in world.basis} == {(r[0], r[1]) for r in world.obs}
    assert len(world.obs) == 5 and all(r[2] > 0 and r[3] > 0 for r in world.basis)
    kinds = sorted((r[-1], r[4], r[6]) for r in world.runs)
    assert kinds == sorted([
        (KIND_FULL_SERIES, "success", count_text(3, 1)),  # the public ticker's own run record
        (KIND_FULL_SERIES, "success", count_text(2, 0)),  # the private ticker's counts: in its run record only
        (KIND_BASIS_BACKFILL, "success", None),
    ]), world.runs

    before = (list(world.obs), list(world.basis))
    assert M.main(["--basis-backfill"]) == 0
    out = capsys.readouterr()
    assert (world.obs, world.basis) == (before[0], before[1]), "the second run must write nothing"
    assert "PUB: raw closes stored: 0, splits stored: 0" in out.out, out.out
    assert "private tickers (1): raw closes stored: 0, splits stored: 0 in all" in out.out, out.out


def test_a_backfill_that_leaves_a_ticker_without_its_history_is_red_and_stores_nothing_for_it(
    world: Database, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(M.prices, "YahooSource", yahoo({"PUB": PUB}, []))  # Yahoo has nothing for the private one
    monkeypatch.setattr(M.prices, "RETRY_PAUSE_SECONDS", 0)
    monkeypatch.setattr(M.prices.time, "sleep", lambda seconds: None)
    assert M.main(["--basis-backfill"]) == 1
    out = capsys.readouterr()
    assert "basis backfill: failed; 2 price series, 1 failed" in out.out, out.out
    assert "HID" not in out.out + out.err, "the failure of a private ticker is reported without its name"
    assert not any(r[0] == "HID" for r in world.basis) and len([r for r in world.obs if r[0] == "HID"]) == 2
    assert [r[4] for r in world.runs if r[-1] == KIND_BASIS_BACKFILL] == ["failed"], world.runs
    assert len([r for r in world.basis if r[0] == "PUB"]) == 3, "the ticker that succeeded is complete"


def test_the_backfill_runs_alone_and_needs_only_the_database(monkeypatch: pytest.MonkeyPatch, capsys) -> None:
    monkeypatch.delenv("INGEST_DATABASE_URL", raising=False)
    monkeypatch.delenv("FRED_API_KEY", raising=False)
    assert M.main(["--basis-backfill"]) == 2
    err = capsys.readouterr().err
    assert "INGEST_DATABASE_URL" in err and "FRED_API_KEY" not in err, err
    assert M.main(["--basis-backfill", "--backfill"]) == 2
    assert M.main(["--basis-backfill", "--feeds-only"]) == 2


def test_the_daily_run_restates_a_private_ticker_without_a_line_of_its_own(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """T9 and T10 through `main`: the window shows a dividend that is not stored, so the private ticker's full history
    is downloaded once more — for that ticker alone — and the public log has its counts only inside the total."""
    db = Database([("HID", True), ("PUB", False)], {"HID"})
    db.seed("PUB", PUB)
    db.seed("HID", HID)
    asked: list[tuple[tuple[str, ...], dt.date, dt.date]] = []
    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://stand-in")
    monkeypatch.setenv("FRED_API_KEY", "stand-in")
    monkeypatch.delenv("FMP_API_KEY", raising=False)
    monkeypatch.setattr(M.psycopg, "connect", lambda *a, **k: db)
    monkeypatch.setattr(M.prices, "YahooSource", yahoo({"PUB": PUB, "HID": HID}, asked))
    monkeypatch.setattr(M.prices, "fetch_quotes", lambda symbols: {})
    monkeypatch.setattr(M.prices, "store_quotes", lambda *a, **k: 0)
    monkeypatch.setattr(M.prices, "fill_profiles", lambda *a, **k: (0, 0))
    monkeypatch.setattr(M.cot, "run", lambda *a, **k: ("success", 0, None))
    assert M.main(["--no-feeds"]) == 0
    out = capsys.readouterr()
    full = (("HID",), history_start(TODAY, "Daily", "yahoo", True), TODAY)
    # one batch for the window, then exactly one full-history download — for the ticker with the new dividend alone
    assert asked == [(("HID", "PUB"), ago(30), TODAY), full], asked
    # the function is missing here (code deployed before the migration): said plainly, and the daily run goes on
    assert "weekly full check: not run" in out.out and "core.last_full_check()" in out.out, out.out
    assert "PUB: success via yahoo" in out.out and "PUB: raw closes stored: 1, splits stored: 0" in out.out, out.out
    assert "private tickers (1): raw closes stored: 2, splits stored: 0 in all" in out.out, out.out
    assert M.PRIVATE not in out.out and "HID" not in out.out + out.err, out.out
    assert sorted(r[1] for r in db.basis if r[0] == "HID") == sorted(HID), "the restated history is stored in full"
    assert all(len(r) == 7 for r in db.runs), "a daily run without a full check writes no kind"


# ------------------------------------------------- the weekly full check through `main` (D-095; ADR-0105 decision 4)


def daily(monkeypatch: pytest.MonkeyPatch, answers: dict[str, Answer], asked: list) -> Database:
    """A daily prices run's world: the two series with their price basis stored, and a database that answers
    `core.last_full_check()` from its own run records."""
    db = Database([("HID", True), ("PUB", False)], {"HID"}, run_log_readable=True)
    db.seed("PUB", PUB)
    db.seed("HID", HID)
    old = dt.datetime(2026, 1, 1, tzinfo=dt.timezone.utc)
    for sid, answer in (("PUB", PUB), ("HID", HID)):  # the price basis as the backfill stored it
        db.basis.extend((sid, day, *(Decimal(v) for v in cells[1:]), old, "yahoo", None) for day, cells in answer.items())
    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://stand-in")
    monkeypatch.setenv("FRED_API_KEY", "stand-in")
    monkeypatch.delenv("FMP_API_KEY", raising=False)
    monkeypatch.setattr(M.psycopg, "connect", lambda *a, **k: db)
    monkeypatch.setattr(M.prices, "YahooSource", yahoo(answers, asked))
    monkeypatch.setattr(M.prices, "RETRY_PAUSE_SECONDS", 0)
    monkeypatch.setattr(M.prices.time, "sleep", lambda seconds: None)
    monkeypatch.setattr(M.prices, "fetch_quotes", lambda symbols: {})
    monkeypatch.setattr(M.prices, "store_quotes", lambda *a, **k: 0)
    monkeypatch.setattr(M.prices, "fill_profiles", lambda *a, **k: (0, 0))
    monkeypatch.setattr(M.cot, "run", lambda *a, **k: ("success", 0, None))
    return db


def a_pass(db: Database, kind: str, days_ago: float, result: str = "success") -> dt.datetime:
    ended = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=days_ago)
    db.runs.append(("run", "yahoo", ended, ended, result, 0, None, kind))
    return ended


def full_histories() -> list[tuple[tuple[str, ...], dt.date, dt.date]]:
    return sorted([
        (("HID",), history_start(TODAY, "Daily", "yahoo", True), TODAY),
        (("PUB",), history_start(TODAY, "Daily", "yahoo", False), TODAY),
    ])


def test_a_daily_run_8_days_after_the_last_full_pass_is_the_weekly_check_and_the_next_day_is_not(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    asked: list = []
    db = daily(monkeypatch, {"PUB": PUB, "HID": HID}, asked)
    last = a_pass(db, KIND_BASIS_BACKFILL, 8)  # the owner's backfill counts as the last full pass
    assert M.main(["--no-feeds"]) == 0
    out = capsys.readouterr()
    assert sorted(asked) == full_histories(), f"every price series in full, once: {asked}"
    assert f"weekly full check: due (the last full pass succeeded {last:%Y-%m-%d})" in out.out, out.out
    assert "weekly full check: success; 2 price series, 0 failed" in out.out, out.out
    assert "HID" not in out.out + out.err and M.PRIVATE not in out.out, out.out
    checks = [r for r in db.runs if len(r) == 8 and r[7] == KIND_FULL_CHECK]
    assert [(r[1], r[4], r[5], r[6]) for r in checks] == [("yahoo", "success", 0, None)], db.runs
    assert sorted(r[7] for r in db.runs if len(r) == 8) == sorted(
        [KIND_BASIS_BACKFILL, KIND_FULL_SERIES, KIND_FULL_SERIES, KIND_FULL_CHECK]), db.runs

    asked.clear()
    records = len(db.runs)
    assert M.main(["--no-feeds"]) == 0  # the next run: the check just succeeded
    out = capsys.readouterr()
    assert asked == [(("HID", "PUB"), ago(30), TODAY)], f"the window only: {asked}"
    assert f"weekly full check: not due (the last full pass succeeded {TODAY:%Y-%m-%d})" in out.out, out.out
    assert all(len(r) == 7 for r in db.runs[records:]), "no kind on an ordinary day's run records"


def test_a_daily_run_6_days_after_the_last_full_pass_is_an_ordinary_one(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    asked: list = []
    db = daily(monkeypatch, {"PUB": PUB, "HID": HID}, asked)
    a_pass(db, KIND_FULL_CHECK, 30)
    last = a_pass(db, KIND_FULL_CHECK, 6.9)  # the newest success decides
    assert M.main(["--no-feeds"]) == 0
    out = capsys.readouterr()
    assert asked == [(("HID", "PUB"), ago(30), TODAY)], asked
    assert f"weekly full check: not due (the last full pass succeeded {last:%Y-%m-%d})" in out.out, out.out
    assert not [r for r in db.runs[2:] if len(r) == 8], db.runs


def test_a_weekly_check_that_failed_for_a_ticker_is_due_again_on_the_next_run(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    asked: list = []
    db = daily(monkeypatch, {"PUB": PUB}, asked)  # Yahoo has nothing for the private ticker
    a_pass(db, KIND_FULL_CHECK, 7)
    assert M.main(["--no-feeds"]) == 0, "a failed check is a note in the log, not a red run"
    out = capsys.readouterr()
    assert "weekly full check: failed; 2 price series, 1 failed" in out.out, out.out
    assert "HID" not in out.out + out.err, out.out + out.err
    assert [r[4] for r in db.runs if len(r) == 8 and r[7] == KIND_FULL_CHECK] == ["success", "failed"], db.runs
    asked.clear()
    M.main(["--no-feeds"])
    out = capsys.readouterr()
    assert "weekly full check: due" in out.out, out.out
    assert (("PUB",), history_start(TODAY, "Daily", "yahoo", False), TODAY) in asked, asked


def test_without_a_full_pass_yet_the_daily_run_does_not_start_the_first_one(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    asked: list = []
    db = daily(monkeypatch, {"PUB": PUB, "HID": HID}, asked)
    a_pass(db, KIND_BASIS_BACKFILL, 30, result="failed")  # a backfill that failed is not a full pass
    assert M.main(["--no-feeds"]) == 0
    out = capsys.readouterr()
    assert "weekly full check: not run — no full pass yet" in out.out and "basis_backfill" in out.out, out.out
    assert asked == [(("HID", "PUB"), ago(30), TODAY)], asked
    assert all(len(r) == 7 for r in db.runs[1:]), db.runs


def test_a_database_without_the_function_does_not_fail_the_daily_run_and_starts_no_check(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    asked: list = []
    db = daily(monkeypatch, {"PUB": PUB, "HID": HID}, asked)
    db.readable = False  # the code is deployed, the migration is not applied
    a_pass(db, KIND_FULL_CHECK, 60)  # long overdue — but the job cannot know, and does not guess
    assert M.main(["--no-feeds"]) == 0
    out = capsys.readouterr()
    assert "weekly full check: not run — " in out.out and "core.last_full_check()" in out.out, out.out
    assert "20261223000100" in out.out, "the line names the migration that adds the function"
    assert asked == [(("HID", "PUB"), ago(30), TODAY)], f"the window only: {asked}"
    assert "PUB: success via yahoo" in out.out, out.out
    assert all(len(r) == 7 for r in db.runs[1:]), db.runs


# --- the companies of the page Companies (the owner's order of 2026-12-31, "the list with daily prices")


def test_every_company_of_the_site_gets_its_daily_close_and_its_history_and_the_log_names_none(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    asked: list = []
    db = daily(monkeypatch, {"PUB": PUB, "HID": HID, "INVCO": HID}, asked)
    db.companies = {"INVCO"}
    assert M.main(["--no-feeds"]) == 0
    out = capsys.readouterr()
    began = {sid: start for symbols, start, _ in reversed(asked) for sid in symbols}  # the first question for each
    assert began["INVCO"] == history_start(TODAY, "Daily", "yahoo", True) and began["PUB"] == ago(30), asked
    assert sorted(r[1] for r in db.obs if r[0] == "INVCO") == sorted(HID)
    assert "companies: a daily close is asked for 1 tickers" in out.out and "INVCO" not in out.out + out.err, out.out


def test_without_the_function_of_the_companies_the_daily_run_goes_on_as_before(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    asked: list = []
    daily(monkeypatch, {"PUB": PUB, "HID": HID}, asked).companies = None
    assert M.main(["--no-feeds"]) == 0
    assert asked == [(("HID", "PUB"), ago(30), TODAY)]
    assert "no price is fetched for them alone (UndefinedFunction)" in capsys.readouterr().out


def test_a_company_yahoo_has_no_price_for_does_not_make_every_day_a_full_check(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    asked: list = []
    db = daily(monkeypatch, {"PUB": PUB, "HID": HID}, asked)  # Yahoo does not know GONECO
    db.companies = {"GONECO"}
    a_pass(db, KIND_BASIS_BACKFILL, 8)
    assert M.main(["--no-feeds"]) == 0
    out = capsys.readouterr()
    assert "weekly full check: success; 3 price series, 0 failed" in out.out and "GONECO" not in out.out + out.err, out.out
    assert [r[4] for r in db.runs if len(r) == 8 and r[7] == KIND_FULL_CHECK] == ["success"]
    db.tracked = {"HID", "GONECO"}  # one the owner follows himself still counts: he can take it off his list
    db.runs.clear()
    a_pass(db, KIND_BASIS_BACKFILL, 8)
    assert M.main(["--no-feeds"]) == 0
    assert "weekly full check: failed; 3 price series, 1 failed" in capsys.readouterr().out
