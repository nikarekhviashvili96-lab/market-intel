"""What a reading session read is never lost (the owner's order of 2026-12-30, points 1 to 5). A session must write at three
quarters of its money, its turns or its time; one that still ends without an answer hands its questions and the addresses it
opened to a session with fewer questions; the report is shown with what is open under "Not covered". The endings and the use
of the sessions are those of the runs 52496552705 and 52595013846. The real code from the first step to the row that is
stored; no model, no web, no network."""

from __future__ import annotations

import io
import json
from pathlib import Path
from typing import Any

import pytest

from ingest.research import findings, joined, pace, plan, prepare, reader, report, roles, rounds, server, session, shown, store
from tests import research_answers as a
from tests.research_web import Web, page
from tests.test_research_doubts import doubt, reviewed
from tests.test_research_plan import answer as plan_answer
from tests.test_research_report import edited
from tests.test_research_rounds import NOW, REQUEST, answer_all, documents, execution, folder, material, said, statement, write  # noqa: F401 — `folder` is a fixture

# session, its milliseconds, its turns, its price in US dollars, whether it answered: every session of the two runs that
# answers questions. The questions of each stand in the first run's log only (3, 4, 4, 3, 4, 5, then 10 and 10).
MEASURED = [
    ("reading-1", 188_424, 45, 1.1212, True), ("reading-2", 257_305, 46, 1.4939, True), ("reading-3", 383_264, 47, 2.1358, False),
    ("reading-4", 182_319, 44, 1.2500, True), ("reading-5", 286_442, 45, 1.8615, True), ("reading-6", 348_192, 71, 1.6607, True),
    ("again-1", 133_574, 35, 0.9691, True), ("again-2", 188_066, 40, 1.0469, True),
    ("reading-1", 201_747, 40, 1.1613, True), ("reading-2", 364_185, 70, 2.0407, False), ("reading-3", 306_829, 59, 1.6635, True),
    ("reading-4", 260_536, 55, 1.3948, True), ("reading-5", 428_411, 65, 2.0754, False), ("reading-6", 269_119, 59, 1.5867, True),
    ("again-1", 141_291, 38, 0.9512, True), ("again-2", 176_948, 40, 1.2829, False), ("third", 90_915, 16, 0.4238, True)]


# ── 1. three quarters ──────────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize(("name", "ms", "turns", "usd", "_"), MEASURED)
def test_the_stand_in_for_the_money_is_above_every_measured_price(name: str, ms: int, turns: int, usd: float, _: bool) -> None:
    assert pace.at_most_spent(ms / 1000, turns) >= round(usd, 2)


def test_no_measured_session_would_have_been_stopped_far_before_three_quarters() -> None:
    """Of its cap a session has really spent more than half when it must write, or it had ended by itself before."""
    for name, ms, turns, usd, _ in MEASURED:
        part = min(1.0, 0.75 * roles.MOST_USD[name] / pace.at_most_spent(ms / 1000, turns)) if name in roles.ROUNDS else 1.0
        assert part == 1.0 or 0.5 <= part * usd / roles.MOST_USD[name] <= 0.76, name


def test_a_session_that_was_lost_would_have_had_to_write_before_its_end() -> None:
    lost = [(name, ms, turns) for name, ms, turns, _, answered in MEASURED if not answered]
    assert len(lost) == 4 and all(pace.must_write(name, 0.9 * ms / 1000, int(0.9 * turns)) for name, ms, turns in lost)


def test_three_quarters_by_turns() -> None:
    for name in roles.ROUNDS:
        most = 0.75 * roles.TURNS[name]
        assert not pace.must_write(name, 0, int(most - 0.5)) and pace.must_write(name, 0, int(most + 0.5))
        assert pace.at_most_spent(0, int(most)) < 0.75 * roles.MOST_USD[name]  # here it is the turns that say so


def test_three_quarters_by_time(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(pace, "USD_A_SECOND", 0.0)
    for name in roles.ROUNDS:
        most = 0.75 * 60 * roles.MINUTES[name]
        assert not pace.must_write(name, most - 1, 1) and pace.must_write(name, most, 1)


def test_three_quarters_by_the_stand_in_for_the_money() -> None:
    for name in roles.ROUNDS:
        most = 0.75 * roles.MOST_USD[name] / pace.USD_A_SECOND
        assert not pace.must_write(name, most - 5, 1) and pace.must_write(name, most, 1)
        assert most < 0.75 * 60 * roles.MINUTES[name]


def at(monkeypatch: pytest.MonkeyPatch, seconds: float) -> None:
    monkeypatch.setattr(pace.time, "time", lambda: 1_000_000.0 + seconds)


def test_from_then_on_the_reading_tools_hand_over_nothing(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    web = Web(tmp_path, {"bank.gov.uz/law": page("<p>Article 5. The Bank supervises banks.</p>"), "bank.gov.uz/2": page("<p>Two.</p>")})
    at(monkeypatch, 0)
    tools = server.Server(tmp_path, "reading-1")
    tools._reader = web.reader("reading-1")
    tools._reader.shown.add(["https://bank.gov.uz/law", "https://bank.gov.uz/2"])
    assert tools.call("open", {"address": "https://bank.gov.uz/law"})["document"] == 1
    assert "Article 5" in tools.call("read", {"document": 1, "start": 0})["text"]
    at(monkeypatch, 450)
    asked, parts = list(web.asked), list(reader.Record(tmp_path).parts)
    for name, given in (("open", {"address": "https://bank.gov.uz/2"}), ("read", {"document": 1, "start": 0}), ("find", {"document": 1, "text": "Bank"}),
                        ("outline", {"document": 1})):
        assert tools.call(name, given) == {"write_now": pace.WRITE_NOW}
    assert web.asked == asked and reader.Record(tmp_path).parts == parts
    again = server.Server(tmp_path, "reading-1")  # a server that is started again does not start the clock again
    assert again.call("find", {"document": 1, "text": "Bank"}) == {"write_now": pace.WRITE_NOW}
    assert "write your answer now" in pace.WRITE_NOW


def test_a_slow_document_costs_the_session_no_money(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Review of #358, C1: a PDF that takes 115 seconds to open. The third round had its document and could read nothing of it."""
    now = [0.0]
    monkeypatch.setattr(pace.time, "time", lambda: 1_000_000.0 + now[0])
    web = Web(tmp_path, {"bank.gov.uz/law": page("<p>Article 5. The Bank supervises banks.</p>")})
    tools = server.Server(tmp_path, roles.THIRD)
    tools._reader = web.reader(roles.THIRD)
    tools._reader.shown.add(["https://bank.gov.uz/law"])
    quick = tools._reader.open

    def slow(*given: Any) -> dict[str, Any]:
        now[0] += 115
        return quick(*given)

    monkeypatch.setattr(tools._reader, "open", slow)
    assert tools.call("open", {"address": "https://bank.gov.uz/law"})["document"] == 1
    assert "Article 5" in tools.call("read", {"document": 1, "start": 0})["text"]
    assert search(tmp_path, roles.THIRD, monkeypatch) == 0
    now[0] += 60  # the model's own seconds
    assert "Article 5" in tools.call("read", {"document": 1, "start": 0})["text"]
    now[0] += 65
    assert tools.call("read", {"document": 1, "start": 0}) == {"write_now": pace.WRITE_NOW}


def test_waiting_still_counts_as_time() -> None:
    minutes = roles.MINUTES[roles.THIRD]
    assert pace.must_write(roles.THIRD, 45 * minutes, 1, 45 * minutes) and not pace.must_write(roles.THIRD, 45 * minutes - 1, 1, 45 * minutes - 1)


def test_each_session_has_its_own_clock_and_its_calls_count(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    at(monkeypatch, 0)
    assert [pace.is_over(tmp_path, "reading-1") for _ in range(113)].index(True) == 112  # the 113th of 150 turns
    assert not pace.is_over(tmp_path, "reading-2")
    at(monkeypatch, 90_000)
    assert not pace.is_over(tmp_path, "again-1") and not pace.is_over(tmp_path, "reviewer-1") and not pace.is_over(tmp_path, roles.LEAD)
    assert not (tmp_path / "pace-reviewer-1").exists()  # who reviews reads its whole draft


def search(folder: Path, name: str, monkeypatch: pytest.MonkeyPatch, words: str = "bank law") -> int:  # noqa: F811
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps({"tool_name": "WebSearch", "tool_input": {"query": words}})))
    return shown.main(["before", str(folder), name, "40"])


def test_from_then_on_no_search_is_made(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    at(monkeypatch, 0)
    server.Server(tmp_path, "reading-1")
    assert search(tmp_path, "reading-1", monkeypatch) == 0
    at(monkeypatch, 450)
    assert search(tmp_path, "reading-1", monkeypatch, "bank act") == shown.BLOCK and capsys.readouterr().err.strip() == pace.WRITE_NOW
    assert shown.queries(tmp_path, "reading-1") == ["bank law"]  # a search that was not made stands behind no question
    assert search(tmp_path, roles.LEAD, monkeypatch) == 0


def test_searches_and_calls_count_together(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    at(monkeypatch, 0)
    for _ in range(3):
        search(tmp_path, "third", monkeypatch)
    tools = server.Server(tmp_path, "third")
    answers = [tools.call("find", {"document": 1, "text": "Bank"}) for _ in range(35)]
    assert "write_now" not in answers[33] and "write_now" in answers[34]  # 38 of 50 turns, three of them searches


def test_a_clock_that_cannot_be_read_hands_over_nothing(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    (tmp_path / "pace-reading-1").write_text("no time\n", encoding="utf-8")
    assert server.Server(tmp_path, "reading-1").call("find", {"document": 1, "text": "Bank"}) == {"not_read": server.FAULT}
    assert search(tmp_path, "reading-1", monkeypatch) == shown.BLOCK


# ── the money of a run ─────────────────────────────────────────────────────────────────────────────────────────────
def test_the_worst_case_of_a_run_stays_within_twenty_dollars(folder: Path) -> None:  # noqa: F811
    """Every session at its cap, and as many as the code lets go out: 0.35 + 5 x 2.60 + 0.30 + 1.10 + 0.80 + 4.45 = 20.00."""
    assert roles.MOST_USD_A_RUN == 20.00 and {roles.MOST_USD[name] for name in roles.READING} == {2.60}
    answer_all(folder, silent=("reading-2", "reading-3", "reading-5"))
    for name in (roles.LEAD, *roles.READING, roles.LEAD_SECOND):
        write(folder, name, rounds._answer(folder, name), roles.MOST_USD[name])
    sent = rounds.second(folder, "Georgia", NOW)
    assert list(sent) == ["again-1"]  # one session for what was lost always fits
    write(folder, "again-1", None, roles.MOST_USD["again-1"])
    assert round(rounds.spent(folder) + roles.AFTER_THE_ROUNDS_USD, 2) == 19.20
    assert rounds.third(folder, "Georgia", NOW)  # what is left is the third round's cap to the cent
    write(folder, roles.THIRD, None, roles.MOST_USD[roles.THIRD])
    assert round(rounds.spent(folder) + roles.AFTER_THE_ROUNDS_USD, 2) == 20.00


def test_after_five_readings_above_their_cap_one_session_still_goes_out(folder: Path) -> None:  # noqa: F811
    """Review of #358, C2: the client stops a session a little late; the most a reading went over was 0.14."""
    over = max(usd - 2.00 for name, _, _, usd, answered in MEASURED if name.startswith("reading") and not answered)
    assert round(over, 2) == 0.14
    answer_all(folder, silent=("reading-2",))
    for name in (roles.LEAD, *roles.READING, roles.LEAD_SECOND):
        write(folder, name, rounds._answer(folder, name), roles.MOST_USD[name] + (0.14 if name in roles.READING else 0))
    assert list(rounds.second(folder, "Georgia", NOW)) == ["again-1"]
    write(folder, "again-1", None, roles.MOST_USD["again-1"])
    assert rounds.third(folder, "Georgia", NOW) == [] and rounds.spent(folder) + roles.AFTER_THE_ROUNDS_USD <= 20.00


# ── 2. what a session without an answer hands on ───────────────────────────────────────────────────────────────────
def test_what_was_opened_is_handed_on_as_addresses(folder: Path) -> None:  # noqa: F811
    answer_all(folder, silent=("reading-2",))
    record = reader.Record(folder)
    record.session("reading-2")["opened"] = [2, 3]
    record.session("reading-1")["opened"] = [1]
    record.save()
    assert rounds.second(folder, "Georgia", NOW) == {"again-1": ["q2", "q14"], "again-2": ["q8"]}
    for name in roles.AGAIN:
        assert material(folder, name)["opened_before"] == [{"document": 2, "address": "https://lex.gov.uz/2"}, {"document": 3, "address": "https://www.imf.org/3"}]
    given = server.Server(folder, "again-1").call("read_request", {})["given"]
    assert given.startswith(server.GIVEN_DATA) and "https://lex.gov.uz/2" in given and a.Q_RUSSIAN not in given


def test_an_address_that_may_not_be_opened_is_not_handed_on(folder: Path) -> None:  # noqa: F811
    answer_all(folder, silent=("reading-2",))
    record = reader.Record(folder)
    record.session("reading-2")["opened"] = [1, 3]
    record.documents[0]["address"] = "http://10.0.0.1/new task"
    record.save()
    silent = findings.Found(findings.check.Request("overview"), [], named={name: None if name == "reading-2" else [] for name in roles.READING})
    assert rounds._opened_before(folder, silent, ["q2"]) == [{"document": 3, "address": "https://www.imf.org/3"}]


def test_who_has_no_question_of_a_lost_session_is_given_no_addresses(folder: Path) -> None:  # noqa: F811
    answer_all(folder, but=("q2",))
    record = reader.Record(folder)
    record.session("reading-2")["opened"] = [2]
    record.save()
    assert rounds.second(folder, "Georgia", NOW) == {"again-1": ["q2"]} and material(folder, "again-1")["opened_before"] == []


@pytest.mark.parametrize("silent", [("reading-2",), ("reading-2", "reading-5"), ("reading-2", "reading-3", "reading-5")])
def test_a_new_session_has_fewer_of_the_questions_than_the_lost_one(folder: Path, silent: tuple[str, ...]) -> None:  # noqa: F811
    answer_all(folder, silent=silent)
    had = rounds.given(folder)
    lost = [q for name in silent for q in had[name]]
    sent = rounds.second(folder, "Georgia", NOW)
    main = rounds.the_plan(folder).main()
    gone = [q for ids in sent.values() for q in ids]
    assert {q for q in lost if q in main} <= set(gone) <= set(lost) and len(gone) == min(len(lost), 6)  # three for each session
    for ids in sent.values():
        assert all(len(set(ids) & set(had[name])) < len(had[name]) for name in silent)


def test_a_lost_side_question_pushes_no_main_question_out(tmp_path: Path) -> None:
    """Review of #358, C3: reading-2 had q2 and the side question q12; q1, q3, q4, q5 and q6 are open elsewhere."""
    (tmp_path / server.REQUEST).write_text(json.dumps(REQUEST), encoding="utf-8")
    rounds.start(tmp_path, NOW)
    given = plan_answer(16)
    for n, q in enumerate(given["questions"], 1):
        q["session"] = 2 if n in (2, 12) else (1, 3, 4, 5)[n % 4]
    write(tmp_path, roles.LEAD, given)
    rounds.first(tmp_path, NOW)
    documents(tmp_path)
    assert rounds.given(tmp_path)["reading-2"] == ["q2", "q12"]
    answer_all(tmp_path, but=("q1", "q3", "q4", "q5", "q6"), silent=("reading-2",))
    sent = rounds.second(tmp_path, "Georgia", NOW)
    assert sorted(q for ids in sent.values() for q in ids) == sorted(["q1", "q2", "q3", "q4", "q5", "q6", "q12"])
    assert not any({"q2", "q12"} <= set(ids) for ids in sent.values())


def test_a_lost_session_of_four_beside_open_main_questions(folder: Path) -> None:  # noqa: F811
    answer_all(folder, but=("q1", "q2", "q4", "q7", "q8"), silent=("reading-3",))  # it had q3 and q6, two main ones, q9 and q15
    sent = rounds.second(folder, "Georgia", NOW)
    assert sent == {"again-1": ["q1", "q3", "q7", "q8", "q15"], "again-2": ["q2", "q4", "q6", "q9"]}


def test_when_not_all_fit_the_lost_side_questions_go_before_other_side_questions(folder: Path) -> None:  # noqa: F811
    answer_all(folder, but=tuple(f"q{n}" for n in range(1, 19)), silent=("reading-3",))
    sent = rounds.second(folder, "Georgia", NOW)
    assert {q for ids in sent.values() for q in ids} == {*(f"q{n}" for n in range(1, 9)), "q9", "q15"}


def test_a_session_that_read_nothing_and_says_nothing_is_a_lost_one(folder: Path) -> None:  # noqa: F811
    """Review of #358, C1: told to write before it had read a word, it gives an answer that holds and is empty."""
    answer_all(folder)
    write(folder, "reading-2", said())
    assert rounds.found_so_far(folder).named["reading-2"] == []  # it read, and found nothing
    record = reader.Record(folder)
    record.parts = [part for part in record.parts if part[0] != "reading-2"]
    record.session("reading-2")["opened"] = [3]
    record.save()
    assert rounds.found_so_far(folder).named["reading-2"] is None
    rounds.second(folder, "Georgia", NOW)
    assert material(folder, "again-1")["opened_before"] == [{"document": 3, "address": "https://www.imf.org/3"}]


def test_the_third_round_is_a_small_portion_too(folder: Path) -> None:  # noqa: F811
    answer_all(folder, but=tuple(f"q{n}" for n in range(1, 9)))
    rounds.second(folder, "Georgia", NOW)
    for name in roles.AGAIN:
        write(folder, name, said())
    assert rounds.third(folder, "Georgia", NOW) == ["q1", "q2", "q3"] and rounds.MOST_THIRD == 3


# ── 3. smaller portions ────────────────────────────────────────────────────────────────────────────────────────────
def test_a_reading_session_never_gets_more_than_four_questions() -> None:
    """The dearest question of the two runs, 2.14 US dollars for 4, was lost at the old limit; four fit into the new one."""
    assert plan.MOST_OF_A_SESSION == 4 and 4 * 2.1358 / 4 < roles.MOST_USD["reading-1"]
    given = plan_answer(20)
    for q in given["questions"]:
        q["session"] = 1
    assert [len(plan.first(given).of(n)) for n in range(1, 6)] == [4] * 5
    with pytest.raises(plan.PlanError):
        plan.first(plan_answer(21))


# ── 4. and 5. the whole path ───────────────────────────────────────────────────────────────────────────────────────
STOPPED = {"subtype": "error_max_budget_usd", "is_error": True}


class Run:
    """A run from its plan to the stored row, each step the workflow's own command. What a session answers is given here."""

    def __init__(self, folder: Path, monkeypatch: pytest.MonkeyPatch, plan_given: dict[str, Any] | None = None) -> None:  # noqa: F811
        self.folder = folder
        monkeypatch.setenv("GITHUB_OUTPUT", str(folder / "output"))
        monkeypatch.setenv("GITHUB_RUN_ID", "77")
        monkeypatch.setattr(prepare, "now", lambda: NOW)
        monkeypatch.setattr(session.sealed, "seal_result", lambda found: found)
        (folder / server.REQUEST).write_text(json.dumps(REQUEST), encoding="utf-8")
        rounds.start(folder, NOW)
        self.keep(roles.LEAD, plan_given or plan_answer(), 0.24)
        assert session.main(["plan", str(folder)]) == 0
        documents(folder)

    def keep(self, name: str, answer: Any, usd: float, turns: int = 40, ms: int = 200_000) -> None:
        """An answer of None is a session stopped at its limit, as the action's file told it in the two runs."""
        result = {"total_cost_usd": usd, "num_turns": turns, "duration_ms": ms, **({"subtype": "success", "structured_output": answer} if answer is not None else STOPPED)}
        assert session.main(["keep", name, str(self.folder), execution(self.folder, name, **result)]) == 0

    def rounds(self, stopped: tuple[str, ...], silent_on: tuple[str, ...] = ()) -> None:
        """The three rounds. A session answers every question it has, but for those of `silent_on`."""
        def answer(name: str) -> Any:
            if name in stopped:
                return None
            return said(*(statement(q) for q in rounds.given(self.folder)[name] if q not in silent_on))

        for name in roles.READING:
            self.keep(name, answer(name), 2.74 if name in stopped else 1.6)
        assert session.main(["draft", roles.LEAD_SECOND, str(self.folder)]) == 0
        self.keep(roles.LEAD_SECOND, {"questions": [], "thin": [], "bodies": []}, 0.25)
        for which, names in (("second", roles.AGAIN), ("third", (roles.THIRD,))):
            assert session.main(["assign", which, str(self.folder)]) == 0
            for name in names:
                if name in rounds.given(self.folder):
                    self.keep(name, answer(name), 1.28 if name in stopped else 0.4 if name == roles.THIRD else 1.0)

    def end(self) -> tuple[int, store.Row]:
        """The review, the text and the seal; then what `store` makes of it. The code of the first draft."""
        code = session.main(["draft", "reviewers", str(self.folder)])
        if code == 0:
            reviewed(self.folder)
            assert session.main(["draft", "correct", str(self.folder)]) == session.main(["draft", "editor", str(self.folder)]) == 0
            self.keep(roles.EDITOR, edited(), 0.65)
        assert session.main(["seal", str(self.folder), str(self.folder / "out")]) == 0
        return code, store.judge(json.loads((self.folder / "out").read_text(encoding="utf-8")), REQUEST, "77")


@pytest.mark.parametrize("stopped", [("reading-2",), ("reading-2", "reading-5"), ("reading-2", "reading-3", "reading-5")])
def test_one_two_or_three_sessions_at_their_limit_and_the_report_is_shown(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, stopped: tuple[str, ...]) -> None:
    run = Run(tmp_path, monkeypatch)
    run.rounds(stopped)
    assert rounds.spent(tmp_path) + roles.AFTER_THE_ROUNDS_USD <= roles.MOST_USD_A_RUN
    code, row = run.end()
    assert code == 0 and (row.status, row.reason) == ("ok", None) and row.body is not None
    counts = row.body["record"]["counts"]
    assert counts["sessions_without_an_answer"] == len(stopped) and counts["main_questions_answered"] == counts["main_questions"] == 8
    asked = {q for name, ids in rounds.given(tmp_path).items() if name not in stopped for q in ids}
    titles = {q["id"]: q["title"] for q in rounds.the_plan(tmp_path).questions}
    for q, title in titles.items():  # what found no place in the later rounds is named, and nothing else is
        assert (f"{title};" in row.body["not_covered"]) == (q not in asked), q


def test_the_run_of_29_december_now_ends_in_a_report(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Run 52595013846: nine main questions; reading-2, reading-5 and again-2 stopped at their limit; a third round that left main
    questions open. It was refused with no_answer, and everything the other sessions had read was lost."""
    given = plan_answer(20)
    given["questions"][8]["main"] = True
    run = Run(tmp_path, monkeypatch, given)
    run.rounds(("reading-2", "reading-5", "again-2"), silent_on=("q5", "q8"))
    assert rounds.given(tmp_path)[roles.THIRD] == ["q5", "q8"]
    code, row = run.end()
    assert code == 0 and (row.status, row.reason) == ("ok", None) and row.body is not None
    counts = row.body["record"]["counts"]
    assert (counts["main_questions"], counts["main_questions_answered"], counts["sessions_without_an_answer"]) == (9, 7, 3)
    titles = {q["id"]: q["title"] for q in rounds.the_plan(tmp_path).questions}
    assert row.body["not_covered"].startswith(f"Not covered: {titles['q5']}; {titles['q8']}; ")
    assert not {"q5", "q8"} & {line["question"] for line in row.body["glance"]} and titles["q5"] not in json.dumps([row.body["glance"], row.body["sections"]])


HALF, MORE = ("q2", "q3", "q6", "q8"), ("q2", "q3", "q4", "q6", "q8")  # of the eight main questions


@pytest.mark.parametrize("open_ones", [HALF, MORE])
def test_half_open_is_shown_and_so_is_more(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, open_ones: tuple[str, ...]) -> None:
    """More than half was refused until the owner's second order of 2026-12-30 (tests/test_research_partial.py)."""
    run = Run(tmp_path, monkeypatch)
    run.rounds((), silent_on=open_ones)
    code, row = run.end()
    assert (code, row.status, row.reason) == (0, "ok", None) and row.body is not None
    titles = {q["id"]: q["title"] for q in rounds.the_plan(tmp_path).questions}
    assert row.body["not_covered"].startswith("Not covered: " + "; ".join(titles[q] for q in open_ones) + "; ")


def test_every_reading_stopped_is_no_report(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    run = Run(tmp_path, monkeypatch)
    run.rounds(roles.ROUNDS)
    code, row = run.end()
    assert (code, row.status, row.reason) == (1, "refused", "no_answer")


def test_the_machine_that_stores_counts_the_open_questions_itself(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """The sealed result comes from the machine that read the web: its own word that all was well is not believed."""
    run = Run(tmp_path, monkeypatch)
    run.rounds((), silent_on=HALF)
    run.end()
    result = joined.join(tmp_path, REQUEST, "77")
    assert store.judge(result, REQUEST, "77").status == "ok"
    assert store.judge(result, REQUEST, "77").log[0].startswith("main questions 8: with their answer 4, ")
    for name in roles.ROUNDS:
        if name in result["answers"]:
            result["answers"][name]["statements"] = []
    row = store.judge(result, REQUEST, "77")
    assert (row.status, row.reason) == ("refused", "no_answer") and row.log[1].startswith("main questions 8: with their answer 0, ")


def test_a_doubt_that_takes_the_only_answer_counts(folder: Path) -> None:  # noqa: F811
    """What the reviewers took out is no answer: with it, more than half of the main questions are open, and the report is partial."""
    answer_all(folder, but=HALF)
    found, _, _ = rounds._final(folder)
    [only] = [s["id"] for s in found.statements if s["question"] == "q4"]
    reviewed(folder)
    rounds.for_the_editor(folder)
    reviewed(folder, doubt(only))
    assert rounds.for_the_editor(folder)[2].main_states["open"] == 5
    made = report.judged({**rounds.answers(folder), roles.EDITOR: edited()}, rounds.given(folder), rounds.the_plan(folder), reader.checked(folder), REQUEST, {})
    assert made.found.main_states["open"] == 5 and report.standing(made).is_partial  # the machine that stores counts it by itself


def test_a_statement_without_the_figure_that_was_asked_for_refuses_no_report(folder: Path) -> None:  # noqa: F811
    """The owner's words of 2026-12-30: refused only when more than half of the main questions have no answer. Until then such a
    question counted as one of them; it is named under "Not covered" (tests/test_research_main_questions.py)."""
    answer_all(folder, but=HALF)
    rounds._final(folder)
    kept = rounds.the_plan(folder).kept()
    kept["questions"][3]["figure"] = "the size"  # q4: its statement holds no figure
    (folder / rounds.PLAN).write_text(json.dumps(kept), encoding="utf-8")
    assert rounds._final(folder)[0].main_states == {"with their answer": 3, "with statements but no figure of today with its date": 1, "searched and not found": 0, "open": 4}
