"""PLAN-0006 T9 (SPEC-0019 REQ-1902, REQ-1908, REQ-1911): the two steps of a run, with a recorded database. What only the
real tables can show is in tests/db/test_newsletter_store.py."""

from __future__ import annotations

import datetime as dt
import json
import uuid
from collections.abc import Callable, Iterator
from contextlib import nullcontext
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest

from ingest import newsletter, newsletter_sources
from ingest.digest_facts import item_id
from ingest.newsletter_sources import COULD_NOT_BE_READ
from ingest.newsletter_terms import NOT_SUMMARISED
from tests import newsletter_run as fixture
from tests.newsletter_run import AT, ITEMS, PRIVATE, READ, TITLES, TODAY, UNREAD, WITHHELD, answer, execution

EBA, FSB = (item_id("c", link) for link in READ)


class Database:
    """Stands in for the connection: answers the job's statements and keeps what was stored."""

    def __init__(self) -> None:
        self.items = ITEMS
        self.requests: list[tuple[Any, ...]] = []
        self.stored: tuple[Any, ...] | None = None  # the row a given request id finds
        self.earlier: list[tuple[dt.date, dt.date, dt.datetime]] = []  # good issues: period, and when asked for
        self.issues: list[dict[str, Any]] = []
        self.sources: list[tuple[Any, ...]] = []
        self.fails_on = ""
        self._rows: list[Any] = []

    def transaction(self) -> nullcontext[None]:
        return nullcontext()

    def execute(self, sql: str, params: tuple[Any, ...]) -> Database:
        if self.fails_on and self.fails_on in sql:
            self.fails_on = ""  # once
            raise ValueError(f"a message that quotes {PRIVATE[1]}")
        if sql == newsletter.SQL_NEW_REQUEST:
            self.requests.append(params)
            self._rows = [(uuid.UUID(int=7),)]
        elif sql == newsletter.SQL_REQUEST:
            self._rows = [self.stored] if self.stored else []
        elif sql == newsletter.SQL_ITEMS:
            self._rows = [(i.source_id, i.publisher, i.category, i.title, i.link, i.published_at) for i in self.items
                          if params[0] <= i.published_at < params[1]]
        elif sql == newsletter.SQL_GOOD_ISSUES:
            self._rows = self.earlier
        elif sql == newsletter.SQL_STORED:  # every item stored when it was published, none summarised yet
            self._rows = [(i.source_id, i.title, i.link, i.published_at, i.published_at, False) for i in self.items
                          if params[1] <= i.published_at < params[2]]
        elif sql == newsletter.SQL_ISSUE:
            names = ("request", "kind", "start", "end", "origin", "status", "reason", "model", "title", "body",
                     "shortlist", "usage")
            row = dict(zip(names, params, strict=True))
            self.issues.append({**row, **{n: row[n] and json.loads(row[n]) for n in ("body", "shortlist", "usage")}})
            self._rows = [(len(self.issues),)]
        elif sql == newsletter.SQL_SOURCE:
            self.sources.append(params)
        else:
            raise AssertionError("an unknown statement")
        return self

    def fetchone(self) -> Any:
        return self._rows[0] if self._rows else None

    def fetchall(self) -> list[Any]:
        return self._rows


class Steps:
    """The two commands, called as the workflow calls them."""

    def __init__(self, tmp: Path) -> None:
        self.folder, self.state, self.tmp = tmp / "writer", tmp / "state.json", tmp

    def prepare(self) -> int:
        return newsletter.main(["prepare", str(self.folder), str(self.state)])

    def guard(self, *answers: Any, feedback: bool = False, **more: Any) -> int:
        files = [execution(self.tmp / f"execution-{n}.json", a, **more) for n, a in enumerate(answers)]
        return newsletter.main(["guard", str(self.state), *files,
                                *(["--feedback", str(self.folder / "feedback.json")] if feedback else [])])

    def files(self) -> str:
        return "\n".join(p.read_text(encoding="utf-8") for p in sorted(self.folder.iterdir()))


@pytest.fixture
def db(monkeypatch: pytest.MonkeyPatch) -> Database:
    database = Database()
    monkeypatch.setattr(newsletter, "_connect", lambda: nullcontext(database))
    return database


@pytest.fixture
def steps(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Steps:
    fixture.give_inputs(monkeypatch)
    fixture.answer_the_web(monkeypatch)
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "output"))
    return Steps(tmp_path)


@pytest.fixture
def public_log(capfd: pytest.CaptureFixture[str]) -> Iterator[Callable[[], str]]:
    """Whatever the test's run prints, on both streams, holds no title, address or text of the fixture."""
    printed: list[str] = []

    def read() -> str:
        printed.append("".join(capfd.readouterr()))
        return "".join(printed)

    yield read
    log = read()
    assert log and not [s for s in [*PRIVATE, *(i["summary"] for i in answer()["items"])] if s in log]


# ── prepare ────────────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_writers_files_hold_the_read_candidates_and_nothing_of_the_others(
        db: Database, steps: Steps, public_log: Callable[[], str]) -> None:
    assert steps.prepare() == 0
    index = json.loads((steps.folder / "index.json").read_text(encoding="utf-8"))
    assert {i["item"]: (i["title"], i["links"], i["rests_on_can_be"], i["text_in"]) for i in index["items"]} == {
        id_: (TITLES[link][1], [link], ["page"], "sources-1.json") for id_, link in zip((EBA, FSB), READ)}
    assert index["files"] == ["sources-1.json"]
    texts = json.loads((steps.folder / "sources-1.json").read_text(encoding="utf-8"))
    assert {t["item"] for t in texts} == {EBA, FSB} and all(set(t) == {"item", "page"} for t in texts)
    for link in (UNREAD, WITHHELD):
        for word in (link, TITLES[link][1], TITLES[link][0].upper(), item_id("c", link)):
            assert word not in steps.files()
    assert "Peregrine" not in steps.files()
    assert "4 Radar items in the period, 3 on the shortlist, 1 withheld" in public_log()


def test_a_long_text_is_folded_and_no_word_is_lost() -> None:
    text = "one two 14.35 " * 1_000 + "\n" + "end"
    lines = newsletter._lines(text)
    assert max(map(len, lines)) <= newsletter.LINE_CHARS and " ".join(lines).split() == text.split()


def test_the_most_candidates_fit_the_files_and_one_more_does_not(tmp_path: Path, db: Database, steps: Steps) -> None:
    steps.prepare()
    run = newsletter.load_state(steps.state)
    one = run.sources.read[0]
    many = tuple(replace(one, candidate=replace(one.candidate, link=f"https://www.eba.europa.eu/{n}")) for n in range(34))
    assert newsletter.write_writer_files(tmp_path / "a", replace(run, sources=replace(run.sources, read=many[:33]))) == 11
    with pytest.raises(ValueError):
        newsletter.write_writer_files(tmp_path / "b", replace(run, sources=replace(run.sources, read=many)))


def test_the_state_comes_back_as_it_was(tmp_path: Path, db: Database, steps: Steps) -> None:
    steps.prepare()
    run = newsletter.load_state(steps.state)
    newsletter.save_state(tmp_path / "again.json", run)
    assert newsletter.load_state(tmp_path / "again.json") == run
    assert run.sources.read[0].candidate.published_at == AT


def test_a_hand_start_takes_the_last_30_days_and_stores_its_request(db: Database, steps: Steps) -> None:
    assert steps.prepare() == 0
    assert db.requests == [("regulatory", "generated", TODAY - dt.timedelta(days=29), TODAY)]


def test_a_period_is_a_whole_month(db: Database, steps: Steps, monkeypatch: pytest.MonkeyPatch) -> None:
    fixture.give_inputs(monkeypatch, origin="scheduled", period="2024-02")
    db.items = [replace(ITEMS[0], published_at=dt.datetime(2024, 2, 29, 23, 59, tzinfo=dt.UTC)),
                replace(ITEMS[1], published_at=dt.datetime(2024, 3, 1, 0, 0, tzinfo=dt.UTC))]
    assert steps.prepare() == 0
    assert db.requests == [("regulatory", "scheduled", dt.date(2024, 2, 1), dt.date(2024, 2, 29))]
    assert newsletter.load_state(steps.state).items == 1


@pytest.mark.parametrize("inputs", [
    {"kind": "weekly"}, {"kind": "Regulatory"}, {"kind": ""}, {"origin": "by hand"}, {"origin": "scheduled"},
    {"period": "2026-13"}, {"period": "2026-1"}, {"period": "2026-11\n"}, {"period": "$(id)"}, {"period": "0000-01"},
    {"period": "9999-12"}, {"period": f"{TODAY:%Y-%m}"}, {"request": "7"}, {"request": "' or true"},
    {"request": f"{uuid.UUID(int=7)}\n"},
])
def test_an_input_that_is_not_allowed_stops_the_run_before_anything_is_stored(
        db: Database, steps: Steps, monkeypatch: pytest.MonkeyPatch, inputs: dict[str, str],
        capfd: pytest.CaptureFixture[str]) -> None:
    fixture.give_inputs(monkeypatch, **inputs)
    assert steps.prepare() == 1
    assert not db.requests and not db.issues and not steps.folder.exists()
    assert "a fault of the run" not in "".join(capfd.readouterr())  # refused by its own rule


@pytest.mark.parametrize("today, accepted", [
    (dt.date(2026, 12, 31), False),  # its last day is not over
    (dt.date(2027, 1, 1), True), (dt.date(2027, 1, 3), True),  # the scheduler's first real start
])
def test_a_month_can_be_asked_for_once_it_has_ended(today: dt.date, accepted: bool) -> None:
    given = {"ISSUE_KIND": "regulatory", "ISSUE_ORIGIN": "scheduled", "ISSUE_PERIOD": "2026-12", "ISSUE_REQUEST": ""}
    if accepted:
        inputs = newsletter.read_inputs(given, today)
        assert inputs.period == (dt.date(2026, 12, 1), dt.date(2026, 12, 31)) and inputs.request is None
    else:
        with pytest.raises(newsletter.Stop, match="has not ended"):
            newsletter.read_inputs(given, today)


ROW = ("regulatory", "generated", TODAY - dt.timedelta(days=29), TODAY, ["Resolution"], [], False)


def test_a_stored_request_is_used_as_it_is(db: Database, steps: Steps, monkeypatch: pytest.MonkeyPatch) -> None:
    fixture.give_inputs(monkeypatch, request=str(uuid.UUID(int=9)))
    db.stored = ROW
    assert steps.prepare() == 0 and not db.requests
    request = newsletter.load_state(steps.state).request
    assert (request.id, request.focus) == (str(uuid.UUID(int=9)), ("Resolution",))


@pytest.mark.parametrize("stored", [
    None, ("weekly", *ROW[1:]), ("regulatory", "scheduled", *ROW[2:]), (*ROW[:5], [{"url": "https://imf.test/1"}], False),
], ids=["no row", "another kind", "another origin", "links"])
def test_a_stored_request_that_does_not_fit_stops_the_run(
        db: Database, steps: Steps, monkeypatch: pytest.MonkeyPatch, stored: tuple[Any, ...] | None) -> None:
    fixture.give_inputs(monkeypatch, request=str(uuid.UUID(int=9)))
    db.stored = stored
    assert steps.prepare() == 1 and not steps.folder.exists()


def period(first: int, last: int, *, origin: str = "generated", skip: bool = False) -> tuple[Any, ...]:
    """A stored request from `first` to `last`, in days before today."""
    start, end = (TODAY - dt.timedelta(days=n) for n in (first, last))
    return ("regulatory", origin, start, end, [], [], skip)


@pytest.mark.parametrize("stored, says", [
    (period(5, -1), "after today"), (period(3, 4), "after its last day"), (period(199, 0), "more than 92 days"),
    (period(92, 0), "more than 92 days"), (period(40, 10, origin="scheduled", skip=True), "cannot skip"),
], ids=["ends tomorrow", "ends before it starts", "200 days", "93 days", "the tick on a scheduled row"])
def test_the_stored_request_is_checked_again(
        db: Database, steps: Steps, monkeypatch: pytest.MonkeyPatch, capfd: pytest.CaptureFixture[str],
        stored: tuple[Any, ...], says: str) -> None:
    asked = fixture.answer_the_web(monkeypatch)
    fixture.give_inputs(monkeypatch, origin=stored[1], period="2024-02" if stored[1] == "scheduled" else "",
                        request=str(uuid.UUID(int=9)))
    if stored[1] == "scheduled":  # the row must fail by its tick, not by another month than the input's
        stored = (*stored[:2], dt.date(2024, 2, 1), dt.date(2024, 2, 29), *stored[4:])
    db.stored = stored
    assert steps.prepare() == 1
    assert not asked and not db.issues and not steps.folder.exists()  # nothing requested, stored or written
    log = "".join(capfd.readouterr())
    assert says in log and not any(str(day) in log for day in stored[2:4])  # the log is public: never a date


def test_a_period_of_exactly_92_days_is_accepted(db: Database, steps: Steps, monkeypatch: pytest.MonkeyPatch) -> None:
    fixture.give_inputs(monkeypatch, request=str(uuid.UUID(int=9)))
    db.stored = period(91, 0)
    assert steps.prepare() == 0


def test_never_filled_with_old_items(
        db: Database, steps: Steps, monkeypatch: pytest.MonkeyPatch, public_log: Callable[[], str]) -> None:
    """AC-2208: 40 items, 38 of them already had. The job reads and hands over the two new ones only, stores a good
    issue of two items, and an old item in the writer's answer is refused by the guard's own rule."""
    old = [replace(ITEMS[0], link=f"https://www.eba.europa.eu/old-{n}", title=f"Report number {n} on capital",
                   published_at=AT - dt.timedelta(days=10)) for n in range(38)]
    db.items = [*old, *ITEMS[:2]]
    db.stored = period(20, 0, skip=True)
    db.earlier = [(TODAY - dt.timedelta(days=60), TODAY - dt.timedelta(days=5), AT - dt.timedelta(days=5))]
    fixture.give_inputs(monkeypatch, request=str(uuid.UUID(int=9)))
    asked = fixture.answer_the_web(monkeypatch)
    assert steps.prepare() == 0
    assert sorted(asked) == sorted(READ) and "old-" not in steps.files() and "Report number" not in steps.files()
    assert steps.guard(answer()) == 0
    body = db.issues[0]["body"]
    assert body["chosen_from"] == {"skip": True, "can_be_summarised": 2, "left_out": 38}
    assert sum(len(t["items"]) for t in body["topics"]) == 2 and body["could_not_be_read"] == []
    assert [c["link"] for c in db.issues[0]["shortlist"]] and "old-" not in json.dumps(db.issues[0], default=str)
    assert (db.issues[0]["start"], db.issues[0]["end"]) == db.stored[2:4]
    with_old = answer()
    with_old["items"].append({**with_old["items"][0], "item": item_id("c", old[0].link), "link": old[0].link})
    assert steps.guard(with_old) == 1
    assert db.issues[1]["status"] == "rejected" and "is not a read candidate" in db.issues[1]["reason"]
    assert "2 new items that can be summarised, 38 left out" in public_log()


def test_every_item_already_had_ends_as_an_empty_run(
        db: Database, steps: Steps, monkeypatch: pytest.MonkeyPatch, public_log: Callable[[], str]) -> None:
    """The count changed between the press and the run, and nothing is left: refused and red, as every empty run."""
    db.stored = period(20, 0, skip=True)
    db.earlier = [(TODAY - dt.timedelta(days=60), TODAY, AT + dt.timedelta(minutes=1))]
    fixture.give_inputs(monkeypatch, request=str(uuid.UUID(int=9)))
    asked = fixture.answer_the_web(monkeypatch)
    assert steps.prepare() == 1
    (issue,) = db.issues
    assert issue["status"] == "rejected" and "no source could be read" in issue["reason"] and issue["body"] is None
    assert not asked and not db.sources  # no request to a source, no reading record
    assert not steps.folder.exists() and not steps.state.exists()
    assert "0 new items that can be summarised" in public_log()


def test_nothing_read_is_a_refused_issue_and_no_writer_file(
        db: Database, steps: Steps, monkeypatch: pytest.MonkeyPatch, public_log: Callable[[], str]) -> None:
    fixture.answer_the_web(monkeypatch, dict.fromkeys(TITLES, "short"))
    assert steps.prepare() == 1
    (issue,) = db.issues
    assert issue["status"] == "rejected" and "no source could be read" in issue["reason"] and issue["body"] is None
    assert len(db.sources) == 4 and not any(row[5] for row in db.sources)
    assert not steps.folder.exists() and not steps.state.exists()


def test_a_fault_while_reading_is_a_refused_issue_without_the_faults_message(
        db: Database, steps: Steps, monkeypatch: pytest.MonkeyPatch, public_log: Callable[[], str]) -> None:
    def fault(candidates: Any) -> Any:
        raise RuntimeError(f"a message that quotes {PRIVATE[1]}")
    monkeypatch.setattr(newsletter, "read_sources", fault)
    assert steps.prepare() == 1
    assert db.issues[0]["reason"] == "The run stopped before the writer: a fault of the run (RuntimeError)"


def test_prepare_asks_only_the_addresses_on_its_list(
        db: Database, steps: Steps, monkeypatch: pytest.MonkeyPatch) -> None:
    asked = fixture.answer_the_web(monkeypatch)
    assert steps.prepare() == 0
    assert sorted(asked) == sorted([*READ, UNREAD])  # never the withheld one


# ── guard ──────────────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_good_answer_is_stored_with_every_field_by_code(
        db: Database, steps: Steps, public_log: Callable[[], str], monkeypatch: pytest.MonkeyPatch) -> None:
    steps.prepare()
    fixture.refuse_network(monkeypatch)  # "no request other than the reading step's own"
    assert steps.guard(answer()) == 0
    (issue,) = db.issues
    assert (issue["status"], issue["reason"], issue["model"]) == ("ok", None, "claude-sonnet-test")
    day = AT.date().isoformat()
    first, second = answer()["items"]
    unread = {"institution": "BIS", "date": day, "title": TITLES[UNREAD][1], "link": UNREAD, "words": COULD_NOT_BE_READ}
    withheld = {"institution": "FINMA", "date": day, "title": TITLES[WITHHELD][1], "link": WITHHELD,
                "words": NOT_SUMMARISED}
    body = issue["body"]
    assert sorted(body.pop("could_not_be_read"), key=lambda i: i["institution"]) == [unread, withheld]
    assert body == {
        "focus": [], "in_short": answer()["in_short"],
        "topics": [
            {"topic": 1, "name": "Recovery, Resolution and Deposit Insurance", "items": [
                {"id": FSB, "institution": "FSB", "date": day, "title": TITLES[READ[1]][1], "link": READ[1],
                 "mark": None, "star": False, "summary": first["summary"], "why_it_matters": "Speed keeps trust.",
                 "rests_on": "page"}]},
            {"topic": 2, "name": "Banking Supervision and Capital", "items": [
                {"id": EBA, "institution": "EBA", "date": day, "title": TITLES[READ[0]][1], "link": READ[0],
                 "mark": None, "star": True, "summary": second["summary"], "why_it_matters": "Banks need more capital.",
                 "rests_on": "page"}]},
        ],
        "also_worth_knowing": [], "counts": {"read": 2, "not_read": 1, "withheld": 1},
        "always_stay": [EBA, FSB], "warnings": [],
        "chosen_from": {"skip": False, "can_be_summarised": 3, "left_out": 0},
    }
    assert [(row[2], row[5], row[10]) for row in db.sources] == [
        *((r["link"], True, True) for r in issue["shortlist"] if r["read"]), (UNREAD, False, False),
        (WITHHELD, False, False)]
    assert [row[1] for row in db.sources] == [1, 2, 3, 4]
    assert issue["usage"] == {
        "radar_items": 4, "requests": 3, "pages": 2, "documents": 0, "retry": False,
        "characters": sum(row[8] or 0 for row in db.sources),
        "writer": [{"steps": 9, "input": 1200, "output": 340}]}
    assert "issue stored as a draft: 2 items under 2 topics" in public_log()


def test_an_item_that_rests_on_its_document(db: Database, steps: Steps, monkeypatch: pytest.MonkeyPatch) -> None:
    link, pdf = READ[0], f"{READ[0]}-resolution-buffer.pdf"
    text = "The Marlowe buffer is EUR 3.2 billion." + fixture.FILLER
    page = f'{fixture.PAGES[link]} <a href="{pdf}">Quillback resolution buffer</a>'
    monkeypatch.setattr(newsletter_sources, "pdf_text", lambda data: text)
    asked = fixture.answer_the_web(monkeypatch, {**fixture.PAGES, link: page, pdf: "%PDF-"})
    assert steps.prepare() == 0 and pdf in asked
    index = json.loads((steps.folder / "index.json").read_text(encoding="utf-8"))
    (eba,) = [i for i in index["items"] if i["item"] == EBA]
    assert eba["rests_on_can_be"] == ["document", "page"] and eba["links"] == [link, pdf]
    given = answer()
    given["items"][1].update(summary="The buffer is EUR 3.2 billion. It binds at once.", rests_on="document", link=pdf)
    given["in_short"][0]["text"] = "A buffer of EUR 3.2 billion is now law."
    assert steps.guard(given) == 0
    (item,) = db.issues[0]["body"]["topics"][1]["items"]
    assert (item["link"], item["rests_on"], item["mark"]) == (pdf, "document", None)
    of_item = [(row[1], row[3], row[4], row[5], row[10]) for row in db.sources if row[2] == link]
    first = of_item[0][0]
    assert of_item == [(first, link, "page", True, False), (first + 1, pdf, "document", True, True)]
    assert [row[1] for row in db.sources] == [1, 2, 3, 4, 5]
    assert (db.issues[0]["usage"]["pages"], db.issues[0]["usage"]["documents"]) == (2, 1)


def test_at_most_five_are_listed_the_highest_points_first(db: Database, steps: Steps) -> None:
    db.items = [*ITEMS, *(replace(ITEMS[3], link=f"https://www.finma.ch/{n}", title=f"{kind} {word} resolution",
                                  published_at=AT - dt.timedelta(days=n))
                          for n, (word, kind) in enumerate([("Amber", "Speech on"), ("Birch", "Final rule on"),
                                                            ("Cedar", "Consultation on"), ("Dahlia", "Final rule on"),
                                                            ("Elder", "Speech on"), ("Fern", "Speech on")]))]
    steps.prepare()
    assert steps.guard(answer()) == 0
    run, body = newsletter.load_state(steps.state), db.issues[0]["body"]
    unread = [*(r.candidate for r in run.sources.not_read), *run.selection.withheld]
    points = {c.link: c.points for c in unread}
    listed = [points[i["link"]] for i in body["could_not_be_read"]]
    assert len(unread) > 5 and listed == sorted(points.values(), reverse=True)[:5] and len(set(listed)) > 1
    assert body["counts"] == {"read": 2, "not_read": 1, "withheld": len(run.selection.withheld)}


def test_a_refused_answer_is_stored_with_its_reason_and_the_step_fails(
        db: Database, steps: Steps, public_log: Callable[[], str]) -> None:
    steps.prepare()
    bad = answer()
    bad["items"][1]["summary"] = "The buffer is 41.35% of capital. It binds at once."
    assert steps.guard(bad) == 1
    (issue,) = db.issues
    assert issue["status"] == "rejected" and "numbers" in issue["reason"] and issue["body"] == bad
    assert not any(row[10] for row in db.sources)
    assert "41.35" not in public_log()


def test_no_answer_and_a_file_nested_too_deeply_are_refused(db: Database, steps: Steps) -> None:
    steps.prepare()
    deep = steps.tmp / "deep.json"
    deep.write_text("[" * 200_000, encoding="utf-8")
    for path in ("missing", str(deep)):
        assert newsletter.main(["guard", str(steps.state), path]) == 1
    assert [(i["status"], i["body"], i["model"]) for i in db.issues] == [("rejected", None, "unknown")] * 2


def too_many_sentences() -> dict[str, Any]:
    faulty = answer()
    faulty["items"][0]["summary"] = "Payouts were quick. No scheme ran dry. All paid. None failed."
    return faulty


def test_a_format_fault_asks_for_a_second_answer_once(
        db: Database, steps: Steps, public_log: Callable[[], str]) -> None:
    steps.prepare()
    faulty = too_many_sentences()
    assert steps.guard(faulty, feedback=True) == 0
    assert (steps.tmp / "output").read_text(encoding="utf-8") == "retry=true\n" and not db.issues
    feedback = json.loads((steps.folder / "feedback.json").read_text(encoding="utf-8"))
    assert feedback["first_answer"] == faulty and "sentence" in feedback["problems"][0]
    assert steps.guard(faulty, answer()) == 0
    assert steps.guard(faulty, faulty) == 0  # still a format fault: stored, with a warning
    assert [i["body"]["warnings"] for i in db.issues] == [[], ["sentences"]]
    assert db.issues[0]["usage"]["retry"] is True and len(db.issues[0]["usage"]["writer"]) == 2


@pytest.mark.parametrize("second, warnings", [(answer(), []), (too_many_sentences(), ["sentences"])])
def test_both_attempts_in_one_file_the_second_counts_and_the_firsts_use_is_kept(
        db: Database, steps: Steps, second: dict[str, Any], warnings: list[str]) -> None:
    """The writer's action gives every run the same file, so the second attempt takes the first one's place."""
    steps.prepare()
    path = execution(steps.tmp / "one.json", too_many_sentences())
    newsletter.main(["guard", str(steps.state), path, "--feedback", str(steps.folder / "feedback.json")])
    text = Path(execution(steps.tmp / "one.json", second)).read_text(encoding="utf-8")
    Path(path).write_text(text.replace('"num_turns": 9', '"num_turns": 4'), encoding="utf-8")
    assert newsletter.main(["guard", str(steps.state), path, path]) == 0
    assert db.issues[0]["body"]["warnings"] == warnings
    assert [w["steps"] for w in db.issues[0]["usage"]["writer"]] == [9, 4]


@pytest.mark.parametrize("given", [1, 2], ids=["no second file named", "the first attempt's file named again"])
def test_the_first_answer_is_never_taken_for_the_second(db: Database, steps: Steps, given: int) -> None:
    """The second attempt fails before it writes anything."""
    steps.prepare()
    path = execution(steps.tmp / "one.json", too_many_sentences())
    newsletter.main(["guard", str(steps.state), path, "--feedback", str(steps.folder / "feedback.json")])
    assert not Path(path).exists()
    assert newsletter.main(["guard", str(steps.state), *[path] * given]) == 1
    (issue,) = db.issues
    assert issue["status"] == "rejected" and "no structured answer" in issue["reason"]
    assert issue["usage"]["retry"] is True and issue["usage"]["writer"] == [{"steps": 9, "input": 1200, "output": 340}, {}]


def test_a_second_attempt_without_an_answer_is_refused(db: Database, steps: Steps) -> None:
    steps.prepare()
    assert steps.guard(too_many_sentences()) == 1
    assert steps.guard(too_many_sentences(), None) == 1
    assert [i["status"] for i in db.issues] == ["rejected", "rejected"]


@pytest.mark.parametrize("first", ["good", "refused"])
def test_no_second_answer_is_asked_for_otherwise(db: Database, steps: Steps, first: str) -> None:
    steps.prepare()
    given = answer()
    if first == "refused":
        given["always_stay"] = []
    assert steps.guard(given, feedback=True) == 0
    assert not (steps.tmp / "output").exists() and not (steps.folder / "feedback.json").exists() and not db.issues


def test_a_fault_while_storing_leaves_a_refused_issue_only(
        db: Database, steps: Steps, public_log: Callable[[], str]) -> None:
    steps.prepare()
    db.fails_on = "insert into markets.issues"
    assert steps.guard(answer()) == 1
    assert [(i["status"], i["reason"]) for i in db.issues] == [
        ("rejected", "The run stopped at the guard: a fault of the run (ValueError)")]
    assert "Traceback" not in public_log()


def test_the_models_name_is_cleaned(db: Database, steps: Steps) -> None:
    steps.prepare()
    assert steps.guard(answer(), model="claude\0-x\ud800 <b>" + "y" * 200) == 0
    assert db.issues[0]["model"].startswith("claude-xby") and len(db.issues[0]["model"]) == 100


def test_without_the_databases_address_the_run_fails(steps: Steps, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("INGEST_DATABASE_URL", raising=False)
    assert steps.prepare() == 1 and not steps.folder.exists()


def test_other_arguments_are_refused() -> None:
    for args in ([], ["prepare"], ["guard", "state"], ["guard", "s", "a", "b", "--feedback", "f"], ["store", "a", "b"]):
        assert newsletter.main(args) == 2
