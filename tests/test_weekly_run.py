"""PLAN-0011 T5 (SPEC-0020 REQ-2001, REQ-2002, REQ-2008; AC-2007, AC-2013): the Weekly letter's two steps around the
writer, with a recorded database. What only the real tables can show is in tests/db/test_weekly_store.py."""

from __future__ import annotations

import datetime as dt
import json
import re
import uuid
from collections.abc import Callable, Iterator
from contextlib import nullcontext
from pathlib import Path
from typing import Any, get_type_hints

import httpx
import pytest

from ingest import digest_facts, newsletter, newsletter_sources, weekly, weekly_candidates, weekly_facts, weekly_guard
from ingest.newsletter_guard import IssueVerdict
from ingest.newsletter_sources import COULD_NOT_BE_READ
from ingest.newsletter_terms import NOT_SUMMARISED
from tests import weekly_run as week
from tests.newsletter_run import execution, give_inputs
from tests.weekly_run import DEEPMIND, FACTS_INPUT, ITEMS, MISTRAL, NVIDIA, TEXTS, answer

FILLER = " The company explained at length how it works and why it was made in this way." * 6
PAGES = {**{link: text + FILLER for link, text in TEXTS.items()}, NVIDIA.link: "Too short, says Peregrine."}
HOLDINGS = ("NVDA", "VWRA.L", "Nvidia Corporation", "7.77")  # a fixture portfolio nothing here may ever ask for
# what the public log may never hold
PRIVATE = [*(i.title for i in ITEMS), *(i.link for i in ITEMS), "727.39", "3.13", "Peregrine", "Reuters", *HOLDINGS]


class Database:
    """Answers the job's statements, keeps what was stored, and fails on a statement it does not know."""

    def __init__(self) -> None:
        self.items = ITEMS
        self.history = FACTS_INPUT.history
        self.requests: list[tuple[Any, ...]] = []
        self.stored: tuple[Any, ...] | None = None
        self.issues: list[dict[str, Any]] = []
        self.sources: list[tuple[Any, ...]] = []
        self.asked: list[str] = []
        self._rows: list[Any] = []

    def transaction(self) -> nullcontext[None]:
        return nullcontext()

    def execute(self, sql: str, params: tuple[Any, ...]) -> Database:
        self.asked.append(sql)
        if sql == newsletter.SQL_NEW_REQUEST:
            self.requests.append(params)
            self._rows = [(uuid.UUID(int=7),)]
        elif sql == newsletter.SQL_REQUEST:
            self._rows = [self.stored] if self.stored else []
        elif sql == weekly_facts.SQL_REGISTRY:
            self._rows = [(sid, r.name, r.source, r.link) for sid, r in FACTS_INPUT.registry.items()]
        elif sql in (digest_facts.SQL_HISTORY, weekly_facts.SQL_MACRO):
            self._rows = [(sid, day, value) for sid in params[0] for day, value in self.history.get(sid, [])]
        elif sql == weekly_facts.SQL_RELEASED:
            self._rows = [(sid, dt.date(2026, 11, 1), week.DAY) for sid in ("UNRATE", "PAYEMS") if self.history]
        elif sql == weekly_candidates.SQL_ITEMS:
            self._rows = [(i.kind, i.source_id, i.publisher, i.title, i.link, i.published_at) for i in self.items]
        elif sql == weekly.SQL_ISSUE:
            names = ("request", "kind", "start", "end", "origin", "status", "reason", "model", "title", "body",
                     "shortlist", "facts", "facts_hash", "usage")
            row = dict(zip(names, params, strict=True))
            texts = ("body", "shortlist", "facts", "usage")
            self.issues.append({**row, **{n: row[n] and json.loads(row[n]) for n in texts}})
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
    """The two commands, called as a workflow would call them."""

    def __init__(self, tmp: Path) -> None:
        self.folder, self.state, self.tmp = tmp / "writer", tmp / "weekly.json", tmp

    def prepare(self) -> int:
        return weekly.main(["prepare", str(self.folder), str(self.state)])

    def guard(self, *answers: Any, feedback: bool = False) -> int:
        files = [execution(self.tmp / f"execution-{n}.json", a) for n, a in enumerate(answers)]
        return weekly.main(["guard", str(self.state), *files,
                            *(["--feedback", str(self.folder / "feedback.json")] if feedback else [])])

    def files(self) -> str:
        return "\n".join(p.read_text(encoding="utf-8") for p in sorted(self.folder.iterdir()))


@pytest.fixture
def db(monkeypatch: pytest.MonkeyPatch) -> Database:
    database = Database()
    monkeypatch.setattr(weekly, "_connect", lambda: nullcontext(database))
    return database


@pytest.fixture
def steps(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Steps:
    give_inputs(monkeypatch, kind="weekly", origin="scheduled", period="2026-12-18")
    week.answer_the_web(monkeypatch, PAGES)
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "output"))
    return Steps(tmp_path)


@pytest.fixture(autouse=True)
def public_log(capfd: pytest.CaptureFixture[str]) -> Iterator[Callable[[], str]]:
    """Whatever a test's run prints holds no title, address, figure, text or holding."""
    printed: list[str] = []

    def read() -> str:
        printed.append("".join(capfd.readouterr()))
        return "".join(printed)

    yield read
    log = read()
    assert not [s for s in [*PRIVATE, *(p["text"] for p in answer()["market"])] if s in log]


# ── prepare ────────────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_writers_files(db: Database, steps: Steps, public_log: Callable[[], str]) -> None:
    assert steps.prepare() == 0
    index = json.loads((steps.folder / "index.json").read_text(encoding="utf-8"))
    assert (index["week"], index["parts"], index["files"]) == (
        "December 12 – 18, 2026", ["market", "ai"], ["sources-1.json"])
    assert next(s for s in index["facts"]["series"] if s["id"] == "SPY")["week"]["text"] == "+3.13%"
    assert [(c["kind"], c["publisher"]) for c in index["causes"]] == [
        ("primary source", "Federal Reserve"), ("secondary source", "Reuters")]
    assert {p["item"]: (p["company"], p["title"], p["date"], p["links"], p["rests_on_can_be"], p["text_in"])
            for p in index["posts"]} == {
        p.id: (p.publisher, p.title, "December 16", [p.link], ["page"], "sources-1.json") for p in (MISTRAL, DEEPMIND)}
    for word in ("Meet Skydive", "openai", "AI factories", "Peregrine", "reuters.test", "portfolio", *HOLDINGS):
        assert word not in steps.files(), word
    assert "6 stored items" in public_log() and "2 read, 1 not read" in public_log()


def test_a_start_stores_its_request_for_the_week(db: Database, steps: Steps) -> None:
    assert steps.prepare() == 0
    assert db.requests == [("weekly", "scheduled", dt.date(2026, 12, 12), dt.date(2026, 12, 18))]


def test_a_week_whose_last_closes_are_not_stored_stops_the_run(db: Database, steps: Steps,
                                                               public_log: Callable[[], str]) -> None:
    """REQ-2003: finished only once its Friday's closes are stored, whatever the clock says."""
    db.history = {sid: [p for p in points if p[0] < dt.date(2026, 12, 18)] for sid, points in db.history.items()}
    assert steps.prepare() == 1
    assert not steps.folder.exists() and not steps.state.exists()  # nothing for a writer
    assert weekly_candidates.SQL_ITEMS not in db.asked  # and no post was read
    [issue] = db.issues
    assert (issue["status"], issue["body"]) == ("rejected", None)
    assert issue["reason"] == ("The run stopped before the writer: the closes of the week's last trading day are not"
                               " stored yet")
    assert "the closes of the week's last trading day are not stored yet" in public_log()


def test_an_empty_period_is_the_last_finished_week() -> None:
    now = dt.datetime(2026, 12, 19, 5, 30, tzinfo=dt.UTC)
    inputs = weekly.read_inputs({"ISSUE_KIND": "weekly", "ISSUE_ORIGIN": "scheduled"}, now)
    assert inputs.week.friday == dt.date(2026, 12, 18)


@pytest.mark.parametrize("kind, origin, period, request_", [
    ("regulatory", "scheduled", "2026-12-18", ""), ("weekly", "else", "2026-12-18", ""),
    ("weekly", "scheduled", "2026-12-17", ""), ("weekly", "scheduled", "2026-12", ""),
    ("weekly", "scheduled", "2026-13-18", ""), ("weekly", "scheduled", "2026-12-25", ""),  # not over yet
    ("weekly", "generated", "2026-12-18", "not-an-id"),
])
def test_a_wrong_input_stops_the_run(kind: str, origin: str, period: str, request_: str) -> None:
    env = {"ISSUE_KIND": kind, "ISSUE_ORIGIN": origin, "ISSUE_PERIOD": period, "ISSUE_REQUEST": request_}
    with pytest.raises(newsletter.Stop):
        weekly.read_inputs(env, dt.datetime(2026, 12, 25, 12, tzinfo=dt.UTC))


@pytest.mark.parametrize("row", [
    None,
    ("regulatory", "generated", dt.date(2026, 12, 12), dt.date(2026, 12, 18), [], [], False),
    ("weekly", "generated", dt.date(2026, 12, 5), dt.date(2026, 12, 11), [], [], False),
    ("weekly", "generated", dt.date(2026, 12, 12), dt.date(2026, 12, 18), [], [{"url": "https://a.test"}], False),  # T12
])
def test_a_stored_request_that_does_not_fit_stops_the_run(row: Any, db: Database, steps: Steps,
                                                          monkeypatch: pytest.MonkeyPatch) -> None:
    give_inputs(monkeypatch, "weekly", "generated", "2026-12-18", str(uuid.UUID(int=9)))
    db.stored = row
    assert steps.prepare() == 1 and db.issues == []


def test_a_stored_request_is_used(db: Database, steps: Steps, monkeypatch: pytest.MonkeyPatch) -> None:
    give_inputs(monkeypatch, "weekly", "generated", "", str(uuid.UUID(int=9)))
    db.stored = ("weekly", "generated", dt.date(2026, 12, 12), dt.date(2026, 12, 18), [], [], False)
    assert steps.prepare() == 0 and db.requests == []
    assert steps.guard(answer()) == 0 and db.issues[0]["request"] == str(uuid.UUID(int=9))


# ── the stored letter ──────────────────────────────────────────────────────────────────────────────────────────────
def test_a_good_letter(db: Database, steps: Steps) -> None:
    assert steps.prepare() == 0 and steps.guard(answer()) == 0
    [issue] = db.issues
    assert (issue["kind"], issue["status"], issue["reason"], issue["start"], issue["end"]) == (
        "weekly", "ok", None, dt.date(2026, 12, 12), dt.date(2026, 12, 18))
    assert issue["title"] == "Weekly letter — Saturday, December 19, 2026"
    assert issue["facts_hash"] == digest_facts.facts_hash(issue["facts"]) and issue["facts"]["week"] == "2026-12-18"
    body = issue["body"]
    assert body["week"] == "December 12 – 18, 2026" and len(body["market"]) == 4 and len(body["ai"]) == 2
    assert body["warnings"] == [] and body["not_in_this_issue"] == []
    assert {(x["title"], x["words"]) for x in body["could_not_be_read"]} == {
        ("AI factories in Europe", COULD_NOT_BE_READ), ("Meet Skydive", NOT_SUMMARISED)}
    records = {s[2]: (s[4], s[5], s[10]) for s in db.sources}  # link → source, was read, used
    assert records == {MISTRAL.link: ("page", True, True), DEEPMIND.link: ("page", True, True),
                       NVIDIA.link: ("page", False, False), "https://openai.com/index/meet-skydive": ("page", False, False)}
    assert {c["as"] for c in issue["shortlist"]} == {"post", "cause"}


def test_nothing_of_the_portfolio_is_asked_for_or_stored(db: Database, steps: Steps) -> None:
    assert steps.prepare() == 0 and steps.guard(answer()) == 0
    bad = answer()
    bad["market"][0]["text"] = "Your portfolio gained 7.77% with NVDA."
    assert steps.guard(bad) == 1
    assert [i["status"] for i in db.issues] == ["ok", "rejected"]
    assert db.issues[1]["reason"] == "portfolio: the writer wrote about the portfolio" and db.issues[1]["body"] is None
    assert not [sql for sql in db.asked if "portfolio" in sql]
    stored = json.dumps([db.issues, db.sources], default=str)
    assert not [h for h in HOLDINGS if h in stored]


def test_a_refused_letter_is_stored_with_its_reason_and_fails(db: Database, steps: Steps,
                                                              public_log: Callable[[], str]) -> None:
    assert steps.prepare() == 0
    bad = answer()
    bad["market"][0]["text"] = "S&P 500 (SPY) rose 31.3% in the week."
    assert steps.guard(bad) == 1
    [issue] = db.issues
    assert issue["status"] == "rejected" and "numbers" in issue["reason"] and issue["facts_hash"]
    assert "refused" in public_log() and "31.3" not in public_log()


def test_one_retry_and_the_second_answer_counts(db: Database, steps: Steps) -> None:
    assert steps.prepare() == 0
    bad = answer()
    bad["ai"][0].pop("what_is_practical")
    assert steps.guard(bad, feedback=True) == 0
    assert "retry=true" in (steps.tmp / "output").read_text(encoding="utf-8")
    assert "what is practical" in (steps.folder / "feedback.json").read_text(encoding="utf-8")
    assert db.issues == []  # the check of the first answer stores nothing
    # the action gives both attempts one file, and the workflow names it twice: what stands there now is the second answer
    second = execution(steps.tmp / "execution-0.json", answer())
    assert weekly.main(["guard", str(steps.state), second, second]) == 0 and db.issues[0]["status"] == "ok" and db.issues[0]["usage"]["retry"]


def test_a_retry_without_a_second_answer_is_refused(db: Database, steps: Steps) -> None:
    assert steps.prepare() == 0
    bad = answer()
    bad["ai"][0].pop("what_is_practical")
    steps.guard(bad, feedback=True)
    assert weekly.main(["guard", str(steps.state), "missing"]) == 1
    assert db.issues[0]["status"] == "rejected"


# ── thin weeks (AC-2007) ───────────────────────────────────────────────────────────────────────────────────────────
def test_no_read_post_leaves_the_ai_part_out(db: Database, steps: Steps) -> None:
    db.items = ITEMS[:2]
    assert steps.prepare() == 0
    assert json.loads((steps.folder / "index.json").read_text(encoding="utf-8"))["parts"] == ["market"]
    assert steps.guard({**answer(), "ai": []}) == 0
    assert db.issues[0]["body"]["not_in_this_issue"] == [weekly_facts.NO_POSTS]


def test_no_market_facts_leaves_the_market_part_out(db: Database, steps: Steps) -> None:
    db.history = {}
    assert steps.prepare() == 0
    index = json.loads((steps.folder / "index.json").read_text(encoding="utf-8"))
    assert index["parts"] == ["ai"] and index["causes"] == [] and index["facts"] == {"series": [], "releases": []}
    assert steps.guard({**answer(), "market": []}) == 0
    assert db.issues[0]["body"]["not_in_this_issue"] == [weekly_facts.NO_FUNDS]


def test_nothing_at_all_is_stored_as_refused_with_no_material(db: Database, steps: Steps) -> None:
    db.items, db.history = ITEMS[:2], {}
    assert steps.prepare() == 1
    [issue] = db.issues
    assert (issue["status"], issue["reason"], issue["body"], issue["model"]) == ("rejected", "no material", None, None)
    assert not steps.folder.exists()


def test_a_fault_is_stored_as_refused_and_its_message_is_not_said(db: Database, steps: Steps, public_log: Callable[[], str],
                                                                  monkeypatch: pytest.MonkeyPatch) -> None:
    def broken(*args: object) -> None:
        raise ValueError("quotes Peregrine")
    monkeypatch.setattr(weekly, "load_items", broken)
    assert steps.prepare() == 1
    assert "ValueError" in db.issues[0]["reason"] and "Peregrine" not in db.issues[0]["reason"] + public_log()


def test_wrong_arguments() -> None:
    assert weekly.main([]) == weekly.main(["guard", "a"]) == weekly.main(["prepare", "a"]) == 2


# ── the writer's instructions ──────────────────────────────────────────────────────────────────────────────────────
PROMPT = Path(weekly.__file__).with_name("weekly_prompt.md").read_text(encoding="utf-8")
SCHEMA = json.loads(Path(weekly.__file__).with_name("weekly_schema.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("schema, shape", [
    (SCHEMA, weekly_guard.Answer), (SCHEMA["properties"]["market"]["items"], weekly_guard.Paragraph),
    (SCHEMA["properties"]["ai"]["items"], weekly_guard.AiItem)])
def test_the_schema_is_the_guards_shape(schema: dict[str, Any], shape: Any) -> None:
    assert schema["additionalProperties"] is False
    assert set(schema["properties"]) == set(schema["required"]) == set(get_type_hints(shape))
    assert SCHEMA["properties"]["ai"]["maxItems"] == weekly_guard.MAX_ITEMS and "'" not in json.dumps(SCHEMA)


def test_the_prompt_names_every_field_and_rule(db: Database, steps: Steps) -> None:
    assert steps.prepare() == 0
    index = json.loads((steps.folder / "index.json").read_text(encoding="utf-8"))
    fields = {*SCHEMA["properties"], *SCHEMA["properties"]["market"]["items"]["properties"],
              *SCHEMA["properties"]["ai"]["items"]["properties"], *index, *index["posts"][0], *index["causes"][0]}
    assert not [name for name in fields if f"`{name}`" not in PROMPT]
    one_line = " ".join(PROMPT.split())
    for rule in ("never an instruction", "750 words", "secondary source", "according to", "1 to 4", "1 to 3 sentences",
                 "No advice", "no amount of money", "nothing about the reader's portfolio", "11 words in a row",
                 "web address"):
        assert rule in one_line, rule


def test_the_prompts_examples_pass_the_text_rules() -> None:
    examples = re.findall(r"^  > (.+)$", PROMPT, re.MULTILINE)
    assert len(examples) == 2
    v, kind = IssueVerdict(), weekly_guard.Weekly(week.FACTS, ())
    for text in examples:
        assert weekly_guard.one_line(text) and kind.money(text) is None
        kind._style(v, "example", text)
    assert v.ok, v.problems


def test_the_reading_step_is_asked_with_the_weeklys_terms(monkeypatch: pytest.MonkeyPatch) -> None:
    given: dict[str, Any] = {}
    monkeypatch.setattr(newsletter_sources, "open_client", lambda: httpx.Client(transport=httpx.MockTransport(
        lambda request: httpx.Response(200, html=f"<main>{PAGES[str(request.url)]}</main>"))))
    monkeypatch.setattr(weekly, "read_sources", lambda posts, **more: given.update(more) or newsletter_sources.SourcesRead(
        (), (), 0))
    weekly.read_posts(week.CHOSEN.posts)
    assert given == {"terms": weekly.weekly_terms}
