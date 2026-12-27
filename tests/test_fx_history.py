"""The one-time reading of a year of past exchange rates (D-712; ingest/fx_history.py): Kazakhstan alone, dry unless
`--write` is given. No test here asks the network or a database: the bank is a mock transport that answers from the
recorded file (tests/fixtures/economy/nbk_dated.xml, the bank's answer for 24.12.2026 cut to its US-dollar entry), and
the database is a small stand-in that keeps what the job's own storing code (ingest/job.py run) inserts."""

from __future__ import annotations

import datetime as dt
from decimal import Decimal
from pathlib import Path
from typing import Any

import httpx
import psycopg
import pytest

from ingest import economy, fx_history

FIXTURE = Path(__file__).parent / "fixtures" / "economy" / "nbk_dated.xml"
NOW = dt.datetime(2026, 12, 27, 20, 0, tzinfo=dt.timezone.utc)  # 28 December, 01:00, in Kazakhstan
LAST_DAY = dt.date(2026, 12, 27)  # the day before the run day there


def answer_for(day: str, rate: str = "461.66") -> bytes:
    return FIXTURE.read_bytes().replace(b"24.12.2026", day.encode()).replace(b"461.66", rate.encode())


class Bank:
    """Answers each dated request with the recorded file under the asked date; counts and keeps what was asked."""

    def __init__(self, refuse_at: int | None = None, status: int = 403, rates: dict[str, str] | None = None) -> None:
        self.asked: list[httpx.Request] = []
        self.refuse_at, self.status, self.rates = refuse_at, status, rates or {}

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.asked.append(request)
        if self.refuse_at is not None and len(self.asked) >= self.refuse_at:
            return httpx.Response(self.status, content=b"no")
        day = request.url.params["fdate"]
        return httpx.Response(200, content=answer_for(day, self.rates.get(day, "461.66")))


def read(bank: Bank, days: int, pauses: list[float] | None = None) -> fx_history.Reading:
    with httpx.Client(transport=httpx.MockTransport(bank)) as client:
        return fx_history.read_history(client, "kazakhstan", days, NOW, (pauses if pauses is not None else []).append)


class Conn:
    """What ingest/job.py run needs of a connection: the registry row, the stored dates, the inserts."""

    def __init__(self) -> None:
        self.stored: dict[dt.date, Decimal] = {}
        self.inserted: list[tuple[Any, ...]] = []
        self.runs: list[tuple[Any, ...]] = []
        self._answer: Any = None
        self.broken = False  # every statement fails with a database error

    def transaction(self) -> "Conn":
        return self

    def cursor(self) -> "Conn":
        return self

    def __enter__(self) -> "Conn":
        return self

    def __exit__(self, *a: object) -> None:
        return None

    def execute(self, sql: str, params: tuple[Any, ...] = ()) -> "Conn":
        if self.broken:
            raise psycopg.errors.InsufficientPrivilege("a text that names the row and its rate 461.66")
        if sql == fx_history.SQL_LAST_STORED:
            self._answer = [(self.stored[max(self.stored)],)] if self.stored else [None]
        elif "from core.series" in sql:
            self._answer = [("nbk", "Daily")]
        elif "min(observation_date)" in sql:
            self._answer = [(min(self.stored, default=None), max(self.stored, default=None))]
        elif "from markets.observations_latest" in sql:
            self._answer = [(day, value) for day, value in self.stored.items() if day >= params[1]]
        elif "insert into core.job_runs" in sql:
            self.runs.append(params)
        else:
            raise AssertionError(f"a statement the stand-in does not know: {sql[:40]}")
        return self

    def fetchone(self) -> Any:
        return self._answer[0]

    def fetchall(self) -> Any:
        return self._answer

    def executemany(self, sql: str, rows: list[tuple[Any, ...]]) -> None:
        if "insert into markets.observations " in sql:
            for row in rows:
                assert row[0] == "NBKKZTUSD"
                self.stored[row[1]] = row[2]
            self.inserted.extend(rows)
        else:
            assert rows == [], "only exchange-rate rows are written"


# ── the reader ──────────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_recorded_answer_is_cut_to_its_dollar_entry() -> None:
    body = FIXTURE.read_bytes()
    assert body.count(b"<item>") == 1 and b"<title>USD</title>" in body and b"<date>24.12.2026</date>" in body


def test_the_dated_answer_gives_the_days_rate() -> None:
    got = fx_history.parse_nbk_dated(FIXTURE.read_bytes(), dt.date(2026, 12, 24))
    assert [(o.date.isoformat(), str(o.value)) for o in got.observations] == [("2026-12-24", "461.66")]


def test_a_rate_for_a_hundred_dollars_is_divided() -> None:
    body = FIXTURE.read_bytes().replace(b"<quant>1<", b"<quant>100<")
    assert str(fx_history.parse_nbk_dated(body, dt.date(2026, 12, 24)).observations[0].value) == "4.6166"


@pytest.mark.parametrize(
    ("old", "new"),
    [
        (b"<date>24.12.2026</date>", b"<date>23.12.2026</date>"),  # the answer is for another day than the asked one
        (b"<date>24.12.2026</date>", b""),
        (b"<date>24.12.2026</date>", b"<date>24.12.2026</date><date>24.12.2026</date>"),
        (b"<title>USD</title>", b"<title>EUR</title>"),
        (b"461.66", b"n/a"),
        (b"461.66", b"-1"),
        (b"<quant>1<", b"<quant>0<"),
        (b"<rates>", b"<rates"),
    ],
)
def test_a_changed_answer_is_refused(old: bytes, new: bytes) -> None:
    body = FIXTURE.read_bytes()
    assert old in body
    with pytest.raises(economy.EconomyParseError) as refused:
        fx_history.parse_nbk_dated(body.replace(old, new), dt.date(2026, 12, 24))
    assert "461" not in str(refused.value) and "Alternate" not in str(refused.value)  # never a word of the answer


def test_two_dollar_entries_are_refused() -> None:
    body = FIXTURE.read_bytes()
    start, end = body.index(b"<item>"), body.index(b"</item>") + len(b"</item>")
    with pytest.raises(economy.EconomyParseError):
        fx_history.parse_nbk_dated(body[:end] + body[start:end] + body[end:], dt.date(2026, 12, 24))


# ── the reading ─────────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_days_asked_are_the_ones_before_the_run_day_where_the_bank_is() -> None:
    bank = Bank()
    got = read(bank, 5)
    asked = [r.url.params["fdate"] for r in bank.asked]
    assert asked == ["27.12.2026", "26.12.2026", "25.12.2026", "24.12.2026", "23.12.2026"]  # the newest first
    assert all(r.url.host == "nationalbank.kz" and r.url.path == "/rss/get_rates.cfm" for r in bank.asked)
    assert [o.date for o in got.series.observations] == [LAST_DAY - dt.timedelta(days=n) for n in range(4, -1, -1)]
    assert (got.first, got.last, got.refusal) == (dt.date(2026, 12, 23), LAST_DAY, None)


def test_a_year_is_365_requests_one_after_another_with_a_pause_between() -> None:
    bank, pauses = Bank(), []
    got = read(bank, 365, pauses)
    assert len(bank.asked) == 365 and len(got.series.observations) == 365
    assert got.first == LAST_DAY - dt.timedelta(days=364)
    assert pauses == [fx_history.PAUSE_SECONDS] * 364  # between two requests, none after the last
    assert fx_history.PAUSE_SECONDS >= 1


def test_the_request_is_the_daily_readers_own() -> None:
    """The same client, time limit and user agent as the daily job's: nothing is dressed up as a browser."""
    bank = Bank()
    read(bank, 1)
    assert bank.asked[0].headers["user-agent"].startswith("python-httpx/")
    assert bank.asked[0].method == "GET"


@pytest.mark.parametrize("status", [403, 404, 429, 500, 503])
def test_a_refusal_stops_the_reading_at_once_and_is_reported(status: int) -> None:
    bank, pauses = Bank(refuse_at=4, status=status), []
    got = read(bank, 30, pauses)
    assert len(bank.asked) == 4  # nothing is asked after the refusal, and the refused day is not asked again
    assert got.refusal == f"nationalbank.kz answered HTTP {status}"
    assert [o.date for o in got.series.observations] == [LAST_DAY - dt.timedelta(days=n) for n in (2, 1, 0)]


def test_a_refusal_of_the_first_request_leaves_nothing() -> None:
    got = read(Bank(refuse_at=1), 30)
    assert got.series is None and got.refusal and (got.first, got.last) == (None, None)


def test_a_host_that_cannot_be_reached_stops_the_reading() -> None:
    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no route")

    with httpx.Client(transport=httpx.MockTransport(down)) as client:
        got = fx_history.read_history(client, "kazakhstan", 10, NOW, lambda s: None)
    assert got.series is None and got.refusal == "request to nationalbank.kz failed: ConnectError"


def test_a_redirect_to_another_site_is_refused_before_it_is_asked() -> None:
    asked: list[str] = []

    def elsewhere(request: httpx.Request) -> httpx.Response:
        asked.append(request.url.host)
        return httpx.Response(302, headers={"Location": "https://example.com/rates"})

    with httpx.Client(transport=httpx.MockTransport(elsewhere)) as client:
        got = fx_history.read_history(client, "kazakhstan", 10, NOW, lambda s: None)
    assert asked == ["nationalbank.kz"] and got.series is None and "another address" in (got.refusal or "")


def test_an_answer_in_another_form_stops_the_reading() -> None:
    bank = Bank(refuse_at=3, status=200)  # HTTP 200 with a body that is not the bank's file
    got = read(bank, 30)
    assert len(bank.asked) == 3 and len(got.series.observations) == 2
    assert got.refusal == "National Bank of Kazakhstan: the answer is not XML"


@pytest.mark.parametrize(
    ("rate", "passes"),
    [("461.66", True), ("659", True), ("661", False), ("356", True), ("354", False), ("46.166", False), ("4616.6", False)],
)
def test_a_rate_that_cannot_be_right_stops_the_reading(rate: str, passes: bool) -> None:
    """A misplaced decimal mark is a factor of ten; a step of more than 30 % of the earlier day's rate is refused, as
    in the daily job: from 659 to the next day's 461.66 is a fall of 29.9 %, from 661 one of 30.2 %."""
    got = read(Bank(rates={"26.12.2026": rate}), 2)
    assert (got.refusal is None) is passes
    if not passes:
        assert "implausible rate" in got.refusal and len(got.series.observations) == 1


@pytest.mark.parametrize("rate", ["46.166", "4616.6", "153", "1378"])
def test_the_first_day_read_has_no_neighbour_and_is_still_held_against_the_recorded_rate(rate: str) -> None:
    got = read(Bank(rates={"27.12.2026": rate}), 1)
    assert got.series is None and "implausible rate" in (got.refusal or "")


def test_the_first_day_read_within_the_range_passes() -> None:
    for rate in ("154", "1377"):  # the recorded 459.23, divided and multiplied by three
        assert read(Bank(rates={"27.12.2026": rate}), 1).refusal is None


def test_only_as_many_days_as_a_year_may_be_asked() -> None:
    for days in (0, -1, 367, 3650):
        with pytest.raises(ValueError):
            read(Bank(), days)


# ── storing ─────────────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_second_run_adds_no_duplicate() -> None:
    conn = Conn()
    reading = read(Bank(), 365)
    first = fx_history.store(conn, reading, lambda: NOW)
    assert (first.result, first.rows_added) == ("success", 365) and len(conn.stored) == 365
    second = fx_history.store(conn, read(Bank(), 365), lambda: NOW)
    assert (second.result, second.rows_added) == ("success", 0)
    assert len(conn.inserted) == 365 and len(conn.stored) == 365
    assert min(conn.stored) == LAST_DAY - dt.timedelta(days=364) and max(conn.stored) == LAST_DAY
    assert [run[1] for run in conn.runs] == ["nbk", "nbk"]  # a run record each, under the bank's own source


def test_a_day_already_stored_by_the_daily_job_is_not_written_again() -> None:
    conn = Conn()
    conn.stored[LAST_DAY] = Decimal("461.66")
    got = fx_history.store(conn, read(Bank(), 3), lambda: NOW)
    assert got.rows_added == 2 and [row[1] for row in conn.inserted] == [LAST_DAY - dt.timedelta(days=2), LAST_DAY - dt.timedelta(days=1)]


# ── the command ─────────────────────────────────────────────────────────────────────────────────────────────────────
@pytest.fixture
def command(monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    """The command with the bank mocked, the clock fixed, no pause, and a database that must not be opened."""
    seen: dict[str, Any] = {"bank": Bank(), "connected": [], "conn": Conn()}

    def connect(url: str, **options: Any) -> Conn:
        seen["connected"].append((url, options))
        return seen["conn"]

    monkeypatch.setattr(fx_history, "_client", lambda: httpx.Client(transport=httpx.MockTransport(seen["bank"])))
    monkeypatch.setattr(fx_history, "_connect", connect)
    monkeypatch.setattr(fx_history, "_now", lambda: NOW)
    monkeypatch.setattr(fx_history.time, "sleep", lambda s: None)
    monkeypatch.delenv("INGEST_DATABASE_URL", raising=False)
    return seen


def test_without_write_nothing_is_written_and_no_database_is_opened(command: dict[str, Any], capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://example.invalid/db")  # even when the address is there
    assert fx_history.main(["backfill", "--country", "kazakhstan", "--days", "365"]) == 0
    out = capsys.readouterr().out
    assert command["connected"] == [] and command["conn"].inserted == [] and command["conn"].runs == []
    assert "DRY RUN" in out and "nothing was written" in out
    assert "365 days read, 2025-12-28 .. 2026-12-27" in out
    assert "461.66" not in out and "Alternate" not in out and "example.invalid" not in out  # counts only


def test_with_write_the_days_are_stored_and_counted(command: dict[str, Any], capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://example.invalid/db")
    assert fx_history.main(["backfill", "--country", "kazakhstan", "--days", "10", "--write"]) == 0
    out = capsys.readouterr().out
    assert len(command["connected"]) == 1 and len(command["conn"].inserted) == 10
    assert "rows added 10" in out and "DRY RUN" not in out and "example.invalid" not in out
    assert fx_history.main(["backfill", "--country", "kazakhstan", "--days", "10", "--write"]) == 0
    assert "rows added 0" in capsys.readouterr().out and len(command["conn"].inserted) == 10


def test_write_without_the_database_address_asks_nobody(command: dict[str, Any], capsys: pytest.CaptureFixture[str]) -> None:
    assert fx_history.main(["backfill", "--country", "kazakhstan", "--write"]) == 2
    assert command["bank"].asked == [] and command["connected"] == []
    assert "INGEST_DATABASE_URL" in capsys.readouterr().err


def test_a_refusal_ends_the_command_red_and_says_so(command: dict[str, Any], capsys: pytest.CaptureFixture[str]) -> None:
    command["bank"].refuse_at = 3
    assert fx_history.main(["backfill", "--country", "kazakhstan", "--days", "30"]) == 1
    out = capsys.readouterr().out
    assert "STOPPED" in out and "nationalbank.kz answered HTTP 403" in out and "2 days read" in out


WRITE = ["backfill", "--country", "kazakhstan", "--days", "30", "--write"]
ADDRESS = "postgresql://example.invalid/db"


def test_with_write_the_days_read_before_a_refusal_are_stored_and_the_command_ends_red(
        command: dict[str, Any], capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("INGEST_DATABASE_URL", ADDRESS)
    command["bank"].refuse_at = 3
    assert fx_history.main(WRITE) == 1
    assert sorted(command["conn"].stored) == [LAST_DAY - dt.timedelta(days=1), LAST_DAY]
    out = capsys.readouterr().out
    assert "STOPPED" in out and "rows added 2" in out


def test_a_database_that_cannot_be_opened_ends_red_with_the_errors_type_only(
        command: dict[str, Any], capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch) -> None:
    def refuses(url: str, **options: Any) -> Conn:
        raise psycopg.ProgrammingError('a text that quotes the address "hunter2"')

    monkeypatch.setenv("INGEST_DATABASE_URL", ADDRESS)
    monkeypatch.setattr(fx_history, "_connect", refuses)
    assert fx_history.main(WRITE) == 1
    printed = capsys.readouterr()
    assert "ProgrammingError" in printed.err and "hunter2" not in printed.err + printed.out
    assert command["conn"].inserted == []


def test_a_database_error_while_storing_ends_red_with_the_errors_type_only(
        command: dict[str, Any], capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("INGEST_DATABASE_URL", ADDRESS)
    command["conn"].broken = True
    assert fx_history.main(WRITE) == 1
    printed = capsys.readouterr()
    assert "InsufficientPrivilege" in printed.err and "461.66" not in printed.err + printed.out
    assert "rows added" not in printed.out and command["conn"].inserted == []


def test_an_address_that_is_no_address_asks_nobody_and_is_not_printed(
        command: dict[str, Any], capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("INGEST_DATABASE_URL", "hunter2 is no address")
    assert fx_history.main(WRITE) == 2
    printed = capsys.readouterr()
    assert command["bank"].asked == [] and command["connected"] == []
    assert "INGEST_DATABASE_URL" in printed.err and "hunter2" not in printed.err + printed.out


@pytest.mark.parametrize(("stored", "passes"), [("461.66", True), ("356", True), ("354", False), ("46.166", False)])
def test_the_newest_day_read_is_held_against_the_newest_stored_rate_before_anything_is_stored(
        command: dict[str, Any], capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch,
        stored: str, passes: bool) -> None:
    """As the daily job holds a new rate against the last stored one: beyond its limit nothing is written."""
    monkeypatch.setenv("INGEST_DATABASE_URL", ADDRESS)
    command["conn"].stored[dt.date(2026, 12, 28)] = Decimal(stored)  # the daily job's newest day
    assert fx_history.main(WRITE) == (0 if passes else 1)
    printed = capsys.readouterr()
    assert len(command["conn"].inserted) == (30 if passes else 0)
    assert ("NOT STORED" in printed.err) is not passes and stored not in printed.err + printed.out


@pytest.mark.parametrize("country", ["uzbekistan", "kyrgyzstan", "armenia", "azerbaijan"])
def test_the_four_other_banks_are_not_read(command: dict[str, Any], capsys: pytest.CaptureFixture[str], country: str) -> None:
    assert fx_history.main(["backfill", "--country", country, "--write"]) == 2
    assert command["bank"].asked == [] and command["connected"] == []
    assert "no reading" in capsys.readouterr().err


def test_the_default_is_a_year_and_dry(command: dict[str, Any], capsys: pytest.CaptureFixture[str]) -> None:
    assert fx_history.main(["backfill", "--country", "kazakhstan"]) == 0
    assert len(command["bank"].asked) == 365 and "DRY RUN" in capsys.readouterr().out
