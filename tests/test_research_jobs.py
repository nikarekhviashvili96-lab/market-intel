"""PLAN-0016 T5 (ADR-0116 §2, §5, §6; ADR-0117 §2, §4; REQ-2507, REQ-2508, REQ-2516, REQ-2517; AC-2521, AC-2522): the two
database jobs of a Research run and what passes between them. A stand-in connection and a stand-in run list; no model, no
network, no database. The names in quotes are the cases of the plan's §2a."""

from __future__ import annotations

import copy
import datetime as dt
import json
import shutil
import subprocess
import urllib.request
from pathlib import Path
from typing import Any

import pytest

from ingest.research import form, joined, prepare, sealed, skills, store
from tests import research_answers as a

ID = "0b9f3a52-6c1d-4f7e-9a55-2f1f5a0c7d11"
NOW = dt.datetime(2027, 1, 8, 15, 0, tzinfo=dt.UTC)  # 19:00 in Tbilisi, a day with the ordinary limit of 2 units
KEY = "k" * 44
OVERVIEW = {"mode": "overview", "language": "en", "country": "Georgia", "topic": None, "own_topic": "SECRET words of the owner", "standards": [],
            "focus": "SECRET interest"}
ASKED = {"id": ID, **OVERVIEW}
needs_openssl =pytest.mark.skipif(shutil.which("openssl") is None, reason="no openssl on this machine")


class Connection:
    """Answers the two questions of the jobs and keeps what is inserted."""

    def __init__(self, request: dict[str, Any] | None = None, has_report: bool = False, fault: Exception | None = None) -> None:
        self.request, self.has_report, self.fault = request, has_report, fault
        self.rows: list[tuple[Any, ...]] = []

    def execute(self, sql: str, values: tuple[Any, ...]) -> Any:
        found: Any = None
        if sql == prepare.SQL_REQUEST:
            assert values == (ID,)
            found = (*(self.request[name] for name in prepare.FIELDS), self.has_report) if self.request else None
        elif sql == prepare.SQL_SINGLE:
            found = ([],)
        elif sql == store.SQL_INSERT:
            if self.fault:
                raise self.fault
            self.rows.append(values)
        else:
            raise AssertionError(sql)
        return type("Cursor", (), {"fetchone": lambda _: found})()


def run(title: str = "research overview", hours_ago: float = 2, number: int = 5, **more: Any) -> dict[str, Any]:
    at = NOW - dt.timedelta(hours=hours_ago)
    return {"id": number, "run_number": number, "event": "workflow_dispatch", "display_title": title, "status": "completed",
            "created_at": f"{at:%Y-%m-%dT%H:%M:%SZ}", "updated_at": f"{at + dt.timedelta(minutes=40):%Y-%m-%dT%H:%M:%SZ}", **more}


# ── prepare: id, mode, limit ───────────────────────────────────────────────────────────────────────────────────────
def test_id_and_mode():
    assert prepare.read_request(Connection(OVERVIEW), ID, "overview") == {"id": ID, **OVERVIEW}
    for given, mode, request, has_report in (
            ("", "overview", OVERVIEW, False), (ID + " ", "overview", OVERVIEW, False), (f"{ID}' or true", "overview", OVERVIEW, False),
            (ID.replace("-", ""), "overview", OVERVIEW, False),
            (ID, "", OVERVIEW, False), (ID, "Overview", OVERVIEW, False), (ID, "all", OVERVIEW, False),
            (ID, "comparison", OVERVIEW, False), (ID, "overview", None, False), (ID, "overview", OVERVIEW, True),
            (ID, "overview", {**OVERVIEW, "mode": "comparison"}, False)):
        with pytest.raises(prepare.Stop):
            prepare.read_request(Connection(request, has_report), given, mode)


@pytest.mark.parametrize("mode", ["probe", "planted"])
def test_the_hand_modes_take_a_saved_overview(mode: str):
    assert prepare.read_request(Connection(OVERVIEW), ID, mode)["mode"] == "overview"


def test_a_standard_without_its_checked_list_does_not_start():
    asked = {**OVERVIEW, "mode": "comparison", "standards": ["basel-core-principles"]}
    with pytest.raises(prepare.Stop):
        prepare.read_request(Connection(asked), ID, "comparison")
    assert prepare.read_request(Connection({**asked, "standards": ["good-practice"]}), ID, "comparison")["standards"] == ["good-practice"]


@pytest.mark.parametrize(("runs", "units", "single", "may"), [
    ([], 1, 0, True), ([run()], 1, 0, True), ([run(), run(number=4, hours_ago=3)], 1, 0, False),  # "limit again"
    ([run()], 2, 0, False), ([], 2, 0, True),
    ([run("research comparison")], 1, 0, False),  # may have had two standards
    ([run("research comparison")], 1, [1.5], True),  # the stored report says it had one
    ([run("research overview")], 1, [1.5], True), ([run(), run(number=4, hours_ago=3)], 1, [1.5, 2.5], False),  # an overview is one unit at least
    # started 23:30 yesterday and stored after midnight: it says nothing of today's Comparison
    ([run("research comparison", 19.5, 3), run("research comparison", 10, 4)], 1, [18.9], False),
    ([run("research comparison", 19.5, 3), run("research comparison", 10, 4)], 1, [18.9, 9.5], True),
    # today's Comparison waited while yesterday's ended: the report is of the earlier one
    ([run("research comparison", 19.4, 3), run("research comparison", 18.85, 4)], 1, [18.8], False),
    ([run("research comparison", 10, 4)], 1, [18.9], False),  # stored before today's Comparison started
    ([run("research comparison", 19.5, 3, updated_at="soon"), run("research comparison", 10, 4)], 1, [9.5], False),
    ([run("research probe"), run("research planted", 3, 4)], 1, 0, False), ([run("something else")], 1, 0, False),
    ([run(hours_ago=20), run(hours_ago=21, number=4)], 1, 0, True),  # yesterday in Tbilisi
    ([run(hours_ago=18.9), run(hours_ago=18.95, number=4)], 1, 0, False),  # after midnight in Tbilisi, still yesterday in UTC
    ([run(hours_ago=0.2)], 1, 0, False), ([run(hours_ago=0.26)], 1, 0, True),  # 15 minutes apart
    ([run(status="in_progress")], 1, 0, False), ([run(status="queued")], 1, 0, False), ([run(status="queued", hours_ago=30)], 1, 0, False),
    ([run(number=11, hours_ago=0.01), run(number=12, hours_ago=0.01)], 1, 0, True),  # a later start looks at this one, not the reverse
    ([run(number=10, id=10, hours_ago=0), run()], 1, 0, True),  # this run itself
    ([run(event="pull_request"), run(event="pull_request", number=4)], 1, 0, True),  # anyone can list a run of any name so
    ([run(conclusion="failure"), run(conclusion="cancelled", number=4)], 1, 0, False),  # a failed run counts
    ([run(created_at="soon")], 1, 0, False), (["x"], 1, 0, False),  # what cannot be read stops
])
def test_the_days_limit(runs: list[Any], units: int, single: Any, may: bool):
    """`single`: how many hours ago each report with one standard was stored."""
    single = [NOW - dt.timedelta(hours=h) for h in single or ()]
    if may:
        prepare.hold_the_limits(runs, units, single, NOW, own_number=10)
    else:
        with pytest.raises(prepare.Stop):
            prepare.hold_the_limits(runs, units, single, NOW, own_number=10)


@pytest.mark.parametrize(("day", "hour", "is_quiet"), [(2, 13, False), (2, 14, True), (2, 23, True), (3, 11, True), (3, 12, False), (4, 1, False)])
def test_no_start_when_the_newsletter_may_need_the_plan(day: int, hour: int, is_quiet: bool):
    """A run may take six hours: the last one starts at 13:59 UTC and is over before 20:00."""
    assert prepare.is_quiet(dt.datetime(2027, 1, day, hour, 59 if hour == 13 else 0, tzinfo=dt.UTC)) is is_quiet


@pytest.mark.parametrize(("at", "limit"), [
    (dt.datetime(2026, 12, 28, 8, 0, tzinfo=dt.UTC), 6),
    (dt.datetime(2027, 1, 2, 13, 59, tzinfo=dt.UTC), 6),  # the last start that is possible on 2 January, the last day with 6
    (dt.datetime(2027, 1, 3, 12, 0, tzinfo=dt.UTC), 2),  # the first start that is possible on 3 January, the first day with 2
    (dt.datetime(2027, 1, 4, 8, 0, tzinfo=dt.UTC), 2), (dt.datetime(2027, 12, 28, 8, 0, tzinfo=dt.UTC), 2),
])
def test_six_units_a_day_up_to_2_january_and_then_two_by_itself(at: dt.datetime, limit: int):
    """The owner's order of 2026-12-28 (PLAN-0016, deviations): for a time, by the date in the code."""
    def earlier(count: int) -> list[dict[str, Any]]:  # 20 minutes apart, the last one 20 minutes ago
        starts = [at - dt.timedelta(minutes=20 * (n + 1)) for n in range(count)]
        return [run(number=n + 1, created_at=f"{start:%Y-%m-%dT%H:%M:%SZ}", updated_at=f"{start:%Y-%m-%dT%H:%M:%SZ}") for n, start in enumerate(starts)]

    assert prepare.units_a_day(at.astimezone(prepare.TBILISI).date()) == limit
    prepare.hold_the_limits(earlier(limit - 1), 1, [], at, own_number=10)
    with pytest.raises(prepare.Stop, match=f"the day's limit of {limit} Research units is reached"):
        prepare.hold_the_limits(earlier(limit), 1, [], at, own_number=10)
    # the other limits are what they were, on a day with 6 too
    for held in ([run(created_at=f"{at - dt.timedelta(minutes=14):%Y-%m-%dT%H:%M:%SZ}")],  # under 15 minutes
                 [run(status="in_progress", created_at=f"{at - dt.timedelta(hours=1):%Y-%m-%dT%H:%M:%SZ}")]):  # one run at a time
        with pytest.raises(prepare.Stop):
            prepare.hold_the_limits(held, 1, [], at, own_number=10)


def test_the_day_of_the_limit_is_a_day_in_tbilisi():
    midnight = dt.datetime(2027, 1, 2, 20, 0, tzinfo=dt.UTC)  # 00:00 on 3 January in Tbilisi
    assert prepare.units_a_day((midnight - dt.timedelta(seconds=1)).astimezone(prepare.TBILISI).date()) == 6
    assert prepare.units_a_day(midnight.astimezone(prepare.TBILISI).date()) == 2 == prepare.UNITS_A_DAY


@pytest.mark.parametrize(("day", "hour", "may"), [(2, 13, True), (2, 14, False), (2, 20, False), (3, 0, False), (3, 11, False), (3, 12, True), (4, 3, True)])
def test_no_run_around_the_third(day: int, hour: int, may: bool):
    now = dt.datetime(2027, 1, day, hour, 30 if hour == 11 else 0, tzinfo=dt.UTC)
    if may:
        prepare.hold_the_limits([], 1, [], now, own_number=10)
    else:
        with pytest.raises(prepare.Stop):
            prepare.hold_the_limits([], 1, [], now, own_number=10)


@pytest.mark.parametrize(("answer", "may"), [
    ({"total_count": 1, "workflow_runs": [run()]}, True), ({"total_count": 101, "workflow_runs": [run()] * 100}, False),
    ({"workflow_runs": [run()]}, False), ({"total_count": "1", "workflow_runs": [run()]}, False), ({"total_count": 0, "workflow_runs": None}, False)])
def test_a_list_of_runs_that_is_not_whole_stops(monkeypatch: pytest.MonkeyPatch, answer: dict[str, Any], may: bool):
    import io

    asked: list[str] = []
    monkeypatch.setattr(prepare.OPENER, "open", lambda request, timeout: asked.append(request.full_url) or io.BytesIO(json.dumps(answer).encode()))
    if may:
        assert prepare.other_runs("a/b", NOW, "t") == [run()]
        assert "event=workflow_dispatch" in asked[0]  # anyone can add runs of another event
    else:
        with pytest.raises((prepare.Stop, LookupError)):
            prepare.other_runs("a/b", NOW, "t")


def test_no_redirects():
    [handler] = [h for h in prepare.OPENER.handlers if isinstance(h, urllib.request.HTTPRedirectHandler)]
    assert handler.redirect_request(None, None, 302, "", {}, "https://evil.test/") is None


def environment(monkeypatch: pytest.MonkeyPatch, **more: str) -> None:
    for name, value in {"RESEARCH_MODE": "overview", "RESEARCH_REQUEST_ID": ID, "RESEARCH_REQUEST_KEY": KEY, "GH_TOKEN": "t", "GITHUB_RUN_ATTEMPT": "1",
                        "GITHUB_REPOSITORY": "a/b", "GITHUB_RUN_NUMBER": "10", "GITHUB_RUN_ID": "77", "INGEST_DATABASE_URL": "postgres://nowhere", **more}.items():
        monkeypatch.setenv(name, value)


OLD_ADDRESS = "RESEARCH_" + "DATABASE_URL"  # the secret that is never made (ADR-0118 §1); spelled in two halves so that no file names it


def test_the_two_jobs_connect_with_the_ingest_address_and_no_other(monkeypatch: pytest.MonkeyPatch):
    import psycopg

    asked: list[tuple[str, dict[str, Any]]] = []
    monkeypatch.setattr(psycopg, "connect", lambda url, **more: asked.append((url, more)) or "connected")
    monkeypatch.delenv("INGEST_DATABASE_URL", raising=False)
    monkeypatch.setenv(OLD_ADDRESS, "postgres://old")
    with pytest.raises(prepare.Stop, match="^INGEST_DATABASE_URL is not set$"):
        prepare.connect()
    monkeypatch.setenv("INGEST_DATABASE_URL", " postgres://ingest \n")
    assert prepare.connect() == "connected"
    assert asked == [("postgres://ingest", {"connect_timeout": 20})]
    assert store.prepare.connect is prepare.connect  # `store` has no way of its own to the database


def test_the_old_names_are_in_no_file_of_research():
    """No separate address and no separate role (ADR-0118 §1); the certificate is public and not named like a key file (§2)."""
    root = Path(prepare.__file__).resolve().parents[2]
    files = [*(root / "ingest" / "research").rglob("*.py"), *(root / "tests").rglob("test_research*.py"), root / "supabase" / "roles.sql",
             *(root / "supabase" / "migrations").glob("*research*"), *(root / ".github" / "workflows").glob("*.yml")]
    assert len(files) > 10
    for file in files:
        text = file.read_text(encoding="utf-8")
        for old in (OLD_ADDRESS, "research_" + "writer", "result-certificate" + ".pem"):
            assert old not in text, f"{file.name} names {old}"
    assert sealed.CERTIFICATE == Path(sealed.__file__).parent / "result-certificate.crt"
    assert not [f.name for f in Path(sealed.__file__).parent.iterdir() if f.suffix in (".pem", ".key")]


@needs_openssl
def test_prepare_seals_the_request_and_says_nothing_of_it(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]):
    environment(monkeypatch)
    monkeypatch.setattr(prepare, "connect", lambda: _with(Connection(OVERVIEW)))
    monkeypatch.setattr(prepare, "other_runs", lambda *_: [])
    monkeypatch.setattr(prepare, "now", lambda: NOW)
    assert prepare.main([str(tmp_path / "request")]) == 0
    kept = (tmp_path / "request").read_bytes()
    assert b"SECRET" not in kept and b"Georgia" not in kept
    assert json.loads(sealed.open_request(kept, KEY)) == {"id": ID, **OVERVIEW}
    said = capsys.readouterr().out
    assert said == "research: the request is ready\n"
    with pytest.raises(sealed.SealError):
        sealed.open_request(b"Salted__" + b"x" * 40, KEY)


def _with(conn: Any) -> Any:
    import contextlib

    return contextlib.nullcontext(conn)


@pytest.mark.parametrize("fault", ["list", "database", "request", "attempt"])
def test_any_fault_stops_prepare_without_its_words(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], fault: str):
    def fail(*_: object) -> Any:
        raise OSError("SECRET address")

    environment(monkeypatch, **({"GITHUB_RUN_ATTEMPT": "2"} if fault == "attempt" else {}))
    monkeypatch.setattr(prepare, "now", lambda: NOW)
    monkeypatch.setattr(prepare, "other_runs", fail if fault == "list" else lambda *_: [])
    monkeypatch.setattr(prepare, "connect", fail if fault == "database" else lambda: _with(Connection(None if fault == "request" else OVERVIEW)))
    assert prepare.main([str(tmp_path / "request")]) == 1
    assert not (tmp_path / "request").exists()
    said = capsys.readouterr().out
    assert said.startswith("research: stopped: ") and "SECRET" not in said and ID not in said


# ── a session's answer ─────────────────────────────────────────────────────────────────────────────────────────────
LIMIT = "Claude AI usage limit reached|1767000000"


def execution(folder: Path, *messages: Any) -> Path:
    file = folder / "execution.json"
    file.write_text(json.dumps([{"type": "system", "subtype": "init", "model": "claude-sonnet"}, *messages]), encoding="utf-8")
    return file


def result(**fields: Any) -> dict[str, Any]:
    return {"type": "result", "subtype": "success", "is_error": False, **fields}


def test_the_answer_of_an_execution_file(tmp_path: Path):
    assert joined.read_execution(execution(tmp_path, result(structured_output={"a": 1}))) == {"answer": {"a": 1}, "model": "claude-sonnet", "limit": False}
    assert joined.read_execution(execution(tmp_path, result(result='```json\n{"a": 1}\n```')))["answer"] == {"a": 1}
    for broken in (result(result="no json"), result(is_error=True, result='{"a": 1}'), {"type": "assistant"}, "x"):
        assert joined.read_execution(execution(tmp_path, broken))["answer"] is None
    assert joined.read_execution(tmp_path / "nothing")["answer"] is None
    (tmp_path / "bad").write_text("{", encoding="utf-8")
    assert joined.read_execution(tmp_path / "bad") == {"answer": None, "model": None, "limit": False}


@pytest.mark.parametrize("said", [LIMIT, "Claude usage limit reached. Your limit will reset at 3pm.", "You've hit your limit · resets 3pm", "You've reached your usage limit"])
def test_plan_limit_reason(tmp_path: Path, said: str):
    """The wording is NOT verified against a real run; anything unknown is "a session did not finish"."""
    assert joined.read_execution(execution(tmp_path, result(is_error=True, result=said)))["limit"] is True
    assert joined.read_execution(execution(tmp_path, result(is_error=True, subtype="error_during_execution", errors=[said])))["limit"] is True


@pytest.mark.parametrize("messages", [
    [result(result=LIMIT)], [result(structured_output={"text": LIMIT})],  # the model's own words
    [{"type": "assistant", "message": {"content": [{"type": "text", "text": LIMIT}]}}, result(is_error=True, result="Something else")],
    [{"type": "user", "message": {"content": [{"type": "tool_result", "content": LIMIT}]}}, result(is_error=True, subtype="error_max_turns")],
    [result(is_error=True, result=LIMIT), result(structured_output={"a": 1})],  # not the final one
    [result(is_error=True, result=f"The page says: {LIMIT}")], [result(is_error="yes", result=LIMIT)],
    [result(is_error=True, result={"text": LIMIT})], [result(is_error=True, permission_denials=[LIMIT])]])
def test_planted_limit_sentence(tmp_path: Path, messages: list[Any]):
    assert joined.read_execution(execution(tmp_path, *messages))["limit"] is False


# ── joining ────────────────────────────────────────────────────────────────────────────────────────────────────────
def answers_of(request: dict[str, Any], operations: list[Any] | None = None) -> dict[str, Any]:
    found = {**a.answers(a.power(), assessments=(a.grade(),)), "review": {"operations": operations or []},
             "conclusions": {"sentences": [{"text": "The Bank supervises banks.", "rests_on": ["s2"]}]}}
    return {name: found[name] for name in joined.sessions(request)}


def result_of(operations: list[Any] | None = None, **changed: Any) -> dict[str, Any]:
    """A run's result as `join` seals it, with the stand-in documents."""
    record = a.record()
    documents = [{"number": n, "address": address, "title": d.title, "label": "press", "length": d.length, "language": d.language,
                  "refused": None, "opened_at": "2026-12-25T15:00:00+00:00", "tables": []}
                 for n, d in record.documents.items() for address in [{1: "https://bank.gov.uz/1", 2: "https://lex.gov.uz/2", 3: "https://www.imf.org/3"}.get(n, d.address)]]
    request = {"id": ID, **OVERVIEW}
    return {"request": ID, "run": "77", "reason": None, "answers": answers_of(request, operations), "model": "claude-sonnet", "methods": joined.methods(request),
            "documents": documents, "unreadable": [], "refused": [], "refused_more": 0,
            "parts": [[p.session, p.document, p.start, p.text, p.whole_start, p.whole_end] for p in record.parts], **changed}


def keep(folder: Path, request: dict[str, Any], **changed: Any) -> None:
    for name, answer in answers_of(request).items():
        joined.keep_answer(folder, name, changed.get(name.replace("-", "_"), {"answer": answer, "model": "claude-sonnet", "limit": False}))


def test_the_sessions_of_a_run():
    assert joined.sessions(OVERVIEW) == ("law", "sector", "assessments", "review", "conclusions")
    assert joined.sessions({**OVERVIEW, "language": "ka"})[-1] == "georgian"
    two = joined.sessions({**OVERVIEW, "mode": "comparison", "standards": ["good-practice", "brrd"]})
    assert two == (*form.COMPARISON_READING, "review-1", "review-2", "conclusions")
    assert joined.sessions({**OVERVIEW, "mode": "comparison", "standards": ["brrd"]}) == (*form.COMPARISON_READING[:3], "review", "conclusions")


def test_joining_takes_every_session_or_gives_a_reason(tmp_path: Path):
    from tests.research_web import Web, page

    web = Web(tmp_path, {"bank.gov.uz/law": page("<title>Law</title><p>Article 5. The Bank.</p>")})
    web.open("https://bank.gov.uz/law")
    web.reader().read(1, 0, 100)
    keep(tmp_path, OVERVIEW)
    whole = joined.join(tmp_path, ASKED, "77")
    assert (whole["request"], whole["run"]) == (ID, "77")
    # nothing more of the reader's record: no robots rules, no addresses that failed, no hashes of a site's file
    assert set(whole) == {"request", "run", "reason", "answers", "model", "methods", "documents", "parts", "unreadable", "refused", "refused_more"}
    assert whole["reason"] is None and set(whole["answers"]) == set(joined.sessions(OVERVIEW))
    assert whole["parts"] == [["law", 1, 0, "Article 5. The Bank.", True, True]] and whole["documents"][0]["title"] == "Law"
    assert whole["model"] == "claude-sonnet"
    assert whole["methods"][0] == {"session": "law", "name": "legal-analyst", "version": skills.load("legal-analyst").version, "sha256": skills.load("legal-analyst").sha256}

    joined.keep_answer(tmp_path, "sector", {"answer": None, "model": None, "limit": False})
    assert joined.join(tmp_path, ASKED, "77") == {"request": ID, "run": "77", "reason": "no_answer"}
    joined.keep_answer(tmp_path, "review", {"answer": None, "model": None, "limit": True})
    assert joined.join(tmp_path, ASKED, "77") == {"request": ID, "run": "77", "reason": "plan_limit"}  # it is why the others did not finish
    with pytest.raises(ValueError):
        joined.keep_answer(tmp_path, "../law", {})


@pytest.mark.parametrize(("cut", "holds"), [(0, True), (1, False)])
def test_store_knows_the_edges_of_a_part(tmp_path: Path, cut: int, holds: bool):
    """The first and the last word of a part read can be quoted in `store` too, but not when the part was cut inside them."""
    from ingest.research import check
    from tests.research_web import Web, page

    said = "The Bank supervises every credit institution"
    text = f"Before it. {said} and after it."
    web = Web(tmp_path, {"bank.gov.uz/law": page(text, "text/plain")})
    web.open("https://bank.gov.uz/law")
    web.reader().read(1, text.index(said) + cut, len(said) - 2 * cut)
    keep(tmp_path, OVERVIEW)
    record = store._record(json.loads(json.dumps(joined.join(tmp_path, ASKED, "77"))))
    piece = said[cut:len(said) - cut]
    assert bool(check._Read(record, "law").quote_places({"document": 1, "text": piece})) is holds


def test_the_reason_of_a_refused_draft_reaches_the_page(tmp_path: Path):
    """The first Overview (run 52254272352) was refused for its failed statements and the page said "no answer"."""
    keep(tmp_path, OVERVIEW, review={"answer": None, "model": None, "limit": False}, conclusions={"answer": None, "model": None, "limit": False})
    joined.keep_refusal(tmp_path, "too_many_failed")
    result = joined.join(tmp_path, ASKED, "77")
    assert result == {"request": ID, "run": "77", "reason": "too_many_failed"}
    row = judged(result)
    assert (row.status, row.reason, row.body) == ("refused", "too_many_failed", None)
    assert judged({**result, "reason": "SECRET"}).reason == "check_fault"  # the form's codes only
    joined.keep_answer(tmp_path, "review", {"answer": None, "model": None, "limit": True})
    assert joined.join(tmp_path, ASKED, "77")["reason"] == "plan_limit"


def test_a_session_that_never_ran_has_no_answer(tmp_path: Path):
    assert joined.join(tmp_path, ASKED, "77")["reason"] == "no_answer"


# ── store: opens, checks, inserts ──────────────────────────────────────────────────────────────────────────────────
def judged(result: Any, **request: Any) -> store.Row:
    return store.judge(result, {**ASKED, **request}, "77")


@pytest.mark.parametrize("swapped", [{"request": ID.replace("0b", "1b")}, {"request": None}, {"run": "78"}, {"run": 77}])
@pytest.mark.parametrize("reason", [None, "no_answer", "plan_limit"])
def test_the_result_of_another_request_or_run_is_not_taken(swapped: dict[str, Any], reason: str | None):
    given = result_of() if reason is None else {"request": ID, "run": "77", "reason": reason}
    assert judged(given).reason == reason
    assert judged({**given, **swapped}).reason == "check_fault"
    for name in swapped:
        assert judged({k: v for k, v in given.items() if k != name}).reason == "check_fault"


def test_a_good_result_becomes_a_report():
    row = judged(result_of())
    assert (row.status, row.reason, row.model) == ("ok", None, "claude-sonnet")
    assert [p["id"] for p in row.body["parts"]][:2] == ["p1", "p2"] and row.body["review"] == []
    assert {"name", "version", "sha256", "session"} == set(row.body["methods"][0])
    assert row.documents[0] == {"address": "https://bank.gov.uz/1", "title": "Document 1", "time": "2026-12-25T15:00:00+00:00", "label": "official",
                                "language": "en", "refused": None}
    assert "Minimal" not in json.dumps(row.documents)


def _with_time(time: Any) -> dict[str, Any]:
    good = result_of()
    return {**good, "documents": [{**good["documents"][0], "opened_at": time}, *good["documents"][1:]]}


def test_a_result_with_more_than_a_run_can_read_is_refused(monkeypatch: pytest.MonkeyPatch):
    """T7's review, S6: the result comes from the machine that read the web, so its sizes are bounded before anything is stored."""
    from ingest.research import fetch

    assert (store.MAX_DOCUMENTS, store.MAX_BODY) == (3 * fetch.MAX_DOCUMENTS, 3_000_000) and store.MAX_DOCUMENTS == 36
    good = result_of()
    assert judged(good).status == "ok"
    many = [good["documents"][n % len(good["documents"])] for n in range(37)]  # the same numbers again: one more entry than a run can open
    assert judged({**good, "documents": many}).reason == "check_fault"
    assert judged({**good, "documents": {"1": good["documents"][0]}}).reason == "check_fault"
    assert judged({**good, "unreadable": [f"https://bank.gov.uz/{n}" for n in range(36)]}).status == "ok"
    assert judged({**good, "unreadable": [f"https://bank.gov.uz/{n}" for n in range(37)]}).reason == "check_fault"
    assert judged({**good, "unreadable": "https://bank.gov.uz/1"}).reason == "check_fault"
    monkeypatch.setattr(store, "MAX_BODY", len(json.dumps(judged(good).body, ensure_ascii=False)))
    assert judged(good).status == "ok"
    monkeypatch.setattr(store, "MAX_BODY", store.MAX_BODY - 1)
    row = judged(good)
    assert (row.status, row.reason, row.body) == ("refused", "check_fault", None)


@pytest.mark.parametrize("time", ["2026-12-25T15:00:00+00:00", "2026-12-25T15:00:00Z"])
def test_a_documents_time_in_iso_8601_is_taken(time: str):
    row = judged(_with_time(time))
    assert row.status == "ok" and row.documents[0]["time"] == time


@pytest.mark.parametrize("time", ["yesterday", "", "2026-12-25", "2026-12-25T15:00:00", "25.12.2026 15:00", "2026-13-45T15:00:00+00:00",
                                  "<script>alert(1)</script>", 1766674800, None, "2026-12-25T15:00:00+00:00" + " " * 20])
def test_a_documents_time_that_is_not_iso_8601_refuses(time: Any):
    assert judged(_with_time(time)).reason == "check_fault"


def test_the_label_comes_from_the_address_not_from_the_research_machine():
    changed = result_of()
    changed["documents"][3]["label"] = "official"  # the press page
    changed["documents"][0]["refused"] = "https://blog.example/x"  # no body we know
    row = judged(changed)
    assert [d["label"] for d in row.documents] == ["official", "official", "international", "press"]
    assert row.documents[0]["refused"] is None
    changed["documents"][0]["refused"] = "https://www.imf.org/x"
    assert judged(changed).documents[0]["refused"] == "https://www.imf.org/x"


def test_missing_part_refuses():
    for name in joined.sessions(OVERVIEW):
        changed = result_of()
        del changed["answers"][name]
        row = judged(changed)
        assert (row.status, row.reason, row.body, row.documents) == ("refused", "no_answer", None, []), name


def test_hash_differs():
    for field, value in (("sha256", "0" * 64), ("version", 99), ("name", "editor")):
        changed = result_of()
        changed["methods"][0][field] = value
        assert judged(changed).reason == "method_differs"
    assert judged(result_of(methods=[])).reason == "method_differs"


def doubt(what: str, id_: str, reason: str = "quote_does_not_support") -> dict[str, Any]:
    return {"op": what, "id": id_, "reason": reason, "other": None, "topic": None}


def test_the_review_is_applied_and_kept():
    row = judged(result_of([doubt("remove", "s3"), doubt("mark", "s4")]))
    assert [s["id"] for s in row.body["removed"]["statements"]] == ["s3"]
    assert row.body["review"] == [{"session": "review", **doubt("remove", "s3")}, {"session": "review", **doubt("mark", "s4")}]
    assert judged(result_of([doubt("remove", "s99")])).reason == "review_answer"


def missing(part: str, topic: str) -> dict[str, Any]:
    return {"op": "mark", "id": part, "reason": "missing_topic", "other": None, "topic": topic}


def test_the_stored_requests_subject_chooses_the_topics_the_review_may_name():
    """From the stored request to the review (`as_request`): a report on resolution is marked for MREL and cannot be marked
    for licensing; with no subject it is the other way round."""
    row = judged(result_of([missing("p5", "mrel")]), topic="resolution", own_topic=None)
    assert (row.status, row.reason) == ("ok", None)
    (part,) = (p for p in row.body["parts"] if p["id"] == "p5")
    assert len(part["missing"]) == 1 and part["missing"][0].startswith("The reviewer found nothing here on: MREL")
    assert row.body["review"] == [{"session": "review", **missing("p5", "mrel")}]
    refused = judged(result_of([missing("p3", "licensing")]), topic="resolution", own_topic=None)
    assert (refused.status, refused.reason, refused.body) == ("refused", "review_answer", None)
    # the same two answers for a request without a subject
    assert judged(result_of([missing("p5", "mrel")])).reason == "review_answer"
    general = judged(result_of([missing("p3", "licensing")]))
    assert general.status == "ok" and [p["missing"] for p in general.body["parts"] if p["id"] == "p3"] == [
        ["The reviewer found nothing here on: licensing and its withdrawal."]]


@pytest.mark.parametrize(("field", "value"), [
    ("text", "The Bank <b>supervises</b> banks."), ("text", "See https://evil.test/x for more."), ("quotes", [a.quote(1, a.Q_FINE.replace("1,500", "9,500"))])])
def test_a_statement_with_markup_or_an_altered_quote_reaches_neither_the_review_nor_the_report(field: str, value: Any):
    """Every statement is checked before an operation of the review is applied: the reviewer was never given this one."""
    changed = result_of()
    changed["answers"]["law"]["statements"][2][field] = value  # s3
    row = judged(changed)
    assert row.status == "ok" and [s["id"] for s in row.body["left_out"]["statements"]] == ["s3"]
    assert "s3" not in [s["id"] for p in row.body["parts"] for s in p.get("statements", ())]
    assert "evil.test" not in json.dumps(row.body) and "<b>" not in json.dumps(row.body)
    changed["answers"]["review"] = {"operations": [doubt("remove", "s3")]}
    assert judged(changed).reason == "review_answer"


def test_a_conclusion_on_a_removed_statement_is_left_out():
    row = judged(result_of([doubt("remove", "s2")]))
    [only] = row.body["left_out"]["statements"]
    assert row.status == "ok" and row.body["parts"][0]["sentences"] == [] and only["id"].startswith("k")


def test_more_than_half_left_out_is_refused_and_counted_in_the_log():
    changed = result_of()
    for session in form.OVERVIEW_READING:
        for s in changed["answers"][session]["statements"]:
            s["text"] = "SECRET, which does not exist."
    row = judged(changed)
    assert (row.status, row.reason, row.body) == ("refused", "too_many_failed", None)
    assert row.log[0] == "statements given 24, left out 24" and "SECRET" not in str(row.log)


@pytest.mark.parametrize("broken", [
    None, [], {}, "x", {"reason": "because"}, {"reason": None}, result_of(documents=None), result_of(parts=[["law", 1]]), result_of(parts=[["law", 77, 0, "x", True, True]]),
    result_of(parts=[["law", 1, 0, a.LAW]]), result_of(parts=[["law", 1, 0, a.LAW, 1, True]]), result_of(parts=[["law", 1, 0, a.LAW, True, None]]),
    result_of(documents=[{"number": 1}]), result_of(model=None), result_of(model="x" * 101), result_of(unreadable=[5])], ids=lambda x: str(x)[:20])
def test_a_result_of_another_shape_is_a_fault_not_a_report(broken: Any):
    row = judged(broken)
    assert (row.status, row.reason, row.body) == ("refused", "check_fault", None)


@pytest.mark.parametrize("reason", ["plan_limit", "no_answer"])
def test_a_reason_of_the_run_is_stored_as_it_is(reason: str):
    row = judged({"request": ID, "run": "77", "reason": reason})
    assert (row.status, row.reason, row.body, row.model) == ("refused", reason, None, None)


def test_every_reason_is_one_of_the_form():
    assert {"plan_limit", "no_answer", "check_fault", "method_differs"} <= set(form.REFUSALS)


@pytest.fixture(scope="module")
def pair(tmp_path_factory: pytest.TempPathFactory) -> dict[int, tuple[Path, str]]:
    """Throw-away keys of this test run."""
    folder, made = tmp_path_factory.mktemp("keys"), {}
    for bits in (2048, 3072):
        subprocess.run(["openssl", "req", "-x509", "-newkey", f"rsa:{bits}", "-nodes", "-subj", "/CN=test", "-days", "2", "-keyout", f"{bits}.half",
                        "-out", f"{bits}.crt"], cwd=folder, check=True, capture_output=True)
        made[bits] = (folder / f"{bits}.crt", (folder / f"{bits}.half").read_text())
    return made


@needs_openssl
def test_open_check_insert(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], pair: dict[int, tuple[Path, str]]):
    certificate, key = pair[3072]
    file = tmp_path / "result"
    file.write_bytes(sealed.seal_result(json.dumps(result_of([doubt("remove", "s3")])).encode(), certificate))
    assert b"Bank" not in file.read_bytes()
    environment(monkeypatch, RESEARCH_RESULT_KEY=key)
    conn = Connection(OVERVIEW)
    monkeypatch.setattr(prepare, "connect", lambda: _with(conn))
    assert store.main([str(file)]) == 0
    [(request_id, status, reason, model, body, documents)] = conn.rows
    assert (request_id, status, reason, model) == (ID, "ok", None, "claude-sonnet")
    assert json.loads(body)["mode"] == "overview" and len(json.loads(documents)) == 4
    said = capsys.readouterr().out  # "counts only"
    assert said == (
        "research: statements given 24, left out 0\n"
        "research: sentences of the conclusions given 1, left out 0\n"
        "research: counted apart: table fields not established 0, not-found lines left out 0, links dropped 0\n"
        "research: stored: 24 statements given, 0 left out by the check, 1 removed by the review, 4 documents\n")


@needs_openssl
@pytest.mark.parametrize("content", [None, b"", b"not sealed"])
def test_a_result_that_cannot_be_opened(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], content: bytes | None,
                                        pair: dict[int, tuple[Path, str]]):
    file = tmp_path / "result"
    if content is not None:
        file.write_bytes(content)
    environment(monkeypatch, RESEARCH_RESULT_KEY=pair[3072][1])
    conn = Connection(OVERVIEW)
    monkeypatch.setattr(prepare, "connect", lambda: _with(conn))
    assert store.main([str(file)]) == 1
    reason = "no_answer" if content is None else "check_fault"  # the run broke off before it could seal anything
    assert conn.rows == [(ID, "refused", reason, None, None, "[]")]
    assert capsys.readouterr().out == f"research: refused: {reason}\n"


def test_store_writes_nothing_for_a_request_that_has_its_report(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]):
    environment(monkeypatch, RESEARCH_RESULT_KEY="x")
    conn = Connection(OVERVIEW, has_report=True)
    monkeypatch.setattr(prepare, "connect", lambda: _with(conn))
    assert store.main([str(tmp_path / "nothing")]) == 1
    assert conn.rows == [] and capsys.readouterr().out.startswith("research: stopped: ")


@pytest.mark.parametrize("mode", ["probe", "planted"])
def test_store_takes_no_hand_mode(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], mode: str):
    environment(monkeypatch, RESEARCH_RESULT_KEY="x", RESEARCH_MODE=mode)
    conn = Connection(OVERVIEW)
    monkeypatch.setattr(prepare, "connect", lambda: _with(conn))
    assert store.main([str(tmp_path / "nothing")]) == 1
    assert conn.rows == [] and capsys.readouterr().out == "research: stopped: a run by hand for a check stores nothing\n"


def test_two_stores_at_once_keep_one_report(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]):
    """The table holds one report a request (`unique` in T3's migration)."""
    import psycopg

    environment(monkeypatch, RESEARCH_RESULT_KEY="x")
    monkeypatch.setattr(prepare, "connect", lambda: _with(Connection(OVERVIEW, fault=psycopg.errors.UniqueViolation("SECRET"))))
    assert store.main([str(tmp_path / "nothing")]) == 1
    assert capsys.readouterr().out == "research: stopped: a report is already stored\n"


@needs_openssl
def test_sealing(pair: dict[int, tuple[Path, str]]):
    certificate, key = pair[3072]
    assert sealed.open_result(sealed.seal_result(b"\r\nx\n\x00", certificate), key) == b"\r\nx\n\x00"
    with pytest.raises(sealed.SealError):
        sealed.seal_result(b"x", pair[2048][0])  # a short key
    # A wrong key never gives the text. openssl answers it with a fault - or, on purpose and about once in 256, with
    # noise in place of a fault (its guard against a padding oracle), which `store` refuses as "not a result".
    text = b"the sealed text of a result " * 4
    try:
        opened = sealed.open_result(sealed.seal_result(text, certificate), pair[2048][1])
    except sealed.SealError:
        opened = b""
    assert text not in opened and b"sealed text" not in opened
    for weak in ("", "short"):
        with pytest.raises(sealed.SealError):
            sealed.seal_request(b"x", weak)
    assert "-aes-256-cbc" in sealed._REQUEST and "-pbkdf2" in sealed._REQUEST


@pytest.mark.parametrize("noise", [b"\x9c\x00\xff\x13 not json", b"", b"\xff\xfe"])
def test_noise_from_a_wrong_key_is_not_a_result(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, noise: bytes):
    file = tmp_path / "result"
    file.write_bytes(b"sealed")
    monkeypatch.setattr(sealed, "open_result", lambda data, key: noise)
    assert store._opened(file, "key") is None


def test_no_retry():
    """Nothing in the two jobs starts a run: they only read the list of runs, and never post."""
    for module in (prepare, joined, store, sealed):
        text = Path(module.__file__).read_text(encoding="utf-8")
        assert not any(word in text for word in ("dispatches", "rerun", 'method="POST"', "data=")), module.__name__


def test_a_result_is_not_changed_by_its_check():
    given = result_of([doubt("remove", "s3")])
    before = copy.deepcopy(given)
    judged(given)
    assert given == before
