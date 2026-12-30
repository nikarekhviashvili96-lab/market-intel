"""Nothing that was found is ever thrown away (the owner's order of 2026-12-30, evening): with one statement that passed the check
there is a report, marked "Partial report", that says in plain lines what is missing and why. One made-up run for each way
a run could end without a report, from the sessions' answers through the workflow's own commands to the row that is stored.
The reports of WAYS are the files web/tests/fixtures/research-kept-*.json, which web/tests/research-kept.test.tsx shows.
No model, no web, no network."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from ingest.research import check, claims, doubts, findings, form, joined, latin, report, roles, rounds, session, store
from ingest.research import text as t
from tests import research_answers as a
from tests.test_research_doubts import doubt
from tests.test_research_never_lost import Run
from tests.test_research_report import LISTS, sentence, text_block
from tests.test_research_rounds import REQUEST, execution, said, statement

FIXTURES = Path(__file__).resolve().parents[1] / "web" / "tests" / "fixtures"
LIMIT = {"is_error": True, "result": "Claude usage limit reached"}
BANK, POWER = "The Bank supervises commercial banks.", "The Bank may withdraw a licence when a bank breaches the capital requirement."
FINE, ASSETS = "A breach is punished with a fine of up to 1,500 lari a day.", "The assets of the banking sector were counted at the end of 2025."
NEWS, MINIMUM = "A ministry plans a new banking act in 2027, the press reports.", "The minimum charter capital of a bank is 100 billion soums."
WRONG = "The Bank supervises 4321 banks."
SOURCES = [{"document": 1, "title": "Law on the National Bank", "date": None, "version": None, "read": "original", "text_date": None},
           {"document": 2, "title": "Law on banks", "date": "April 2024", "version": None, "read": "original", "text_date": None},
           {"document": 3, "title": "Detailed Assessment of Observance", "date": "June 2018", "version": None, "read": "original", "text_date": None}]
FOUND: dict[str, list[dict[str, Any]]] = {
    "q1": [statement("q1", BANK), statement("q1", POWER, quoted=a.Q_POWER, article="Article 15", level="law")],
    "q2": [statement("q2", FINE, quoted=a.Q_FINE, article="Article 15", level="law")],
    "q3": [statement("q3", ASSETS, 3, a.Q_FIGURE, figure={"value": "250 billion lari", "date": "December 2025", "applies": "now"})],
    "q4": [{**statement("q4", MINIMUM, 2), "quotes": [a.quote(2, a.Q_RUSSIAN, "The minimum size of a bank's charter capital is 100 billion soums from 1 April 2024.")]}],
    "q5": [statement("q5", NEWS, 4, a.Q_PRESS)],
}


class Kept(Run):
    """A run that may break off anywhere. `found`: what each question's session answers; the others say nothing."""

    def read(self, found: dict[str, list[dict[str, Any]]], until: str | None = None) -> None:
        """The rounds; the session `until` meets the plan's usage limit and ends them."""
        def answer(name: str) -> dict[str, Any]:
            return said(*(s for q in rounds.given(self.folder)[name] for s in found.get(q, ())), sources=SOURCES)

        for name in roles.READING:
            if name == until:
                assert self.limit(name) == 1
                return
            self.keep(name, answer(name), 1.0)
        self.keep(roles.LEAD_SECOND, {"questions": [], "thin": [], "bodies": []}, 0.25)
        for which, names in (("second", roles.AGAIN), ("third", (roles.THIRD,))):
            assert session.main(["assign", which, str(self.folder)]) == 0
            for name in names:
                if name in rounds.given(self.folder):
                    self.keep(name, said(), 0.5)

    def limit(self, name: str) -> int:
        return session.main(["keep", name, str(self.folder), execution(self.folder, name, **LIMIT)])

    def review(self, *given: dict[str, Any], silent: tuple[str, ...] = (), instead: Any = None) -> None:
        assert session.main(["draft", "reviewers", str(self.folder)]) == 0
        found, _, asked = rounds._final(self.folder)
        for name, ids in doubts.shares(found.statements, list(asked)).items():
            self.keep(name, instead if name in silent else {"doubts": [d for d in given if d["id"] in ids]}, 0.4)

    def write(self, answer: Any) -> None:
        assert session.main(["draft", "editor", str(self.folder)]) == 0
        self.keep(roles.EDITOR, answer, 0.6)

    def ids(self, *questions: str) -> list[str]:
        return [s["id"] for s in rounds.found_so_far(self.folder).statements if s["question"] in questions]

    def row(self, request: dict[str, Any] = REQUEST) -> store.Row:
        assert session.main(["seal", str(self.folder), str(self.folder / "out")]) == 0
        return store.judge(json.loads((self.folder / "out").read_text(encoding="utf-8")), request, "77")


@pytest.fixture
def run(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Kept:
    return Kept(tmp_path, monkeypatch)


def text(*sentences: tuple[str, str], **more: Any) -> dict[str, Any]:
    return {"in_short": [sentence(*s) for s in sentences][:7], "glance": [],
            "sections": [{"heading": "What the law says", "blocks": [text_block(*(sentence(*s) for s in sentences))]}], **LISTS, **more}


def page(row: store.Row) -> dict[str, Any]:
    assert (row.status, row.reason) == ("ok", None) and row.body is not None
    return {name: value for name, value in row.body.items() if name not in ("record", "methods", "review")}


def why(row: store.Row) -> list[str]:
    return page(row)["partial"]["why"]


def listed(row: store.Row) -> list[tuple[str, bool]]:
    return [(s["text"], s["not_reviewed"]) for q in page(row).get("plain", ()) for s in q["statements"]]


def shown(row: store.Row) -> str:
    return json.dumps(page(row), ensure_ascii=False)


# ── the owner's three, with two more, through to the page ──────────────────────────────────────────────────────────
def many_left_out(run: Kept) -> store.Row:
    run.read({**FOUND, "q6": [statement("q6", WRONG)] * 7})
    run.review()
    [one, two] = run.ids("q1")
    [fine] = run.ids("q2")
    run.write(text((BANK, one), (POWER, two), (FINE, fine), glance=[{"question": "q2", "answer": "Up to 1,500 lari a day", "rests_on": [fine]}]))
    return run.row()


def not_reviewed(run: Kept) -> store.Row:
    run.read(FOUND)
    run.review(silent=("reviewer-2",))
    reviewed = {s["id"] for s in rounds.for_the_editor(run.folder)[1]}
    given = [(s["text"], s["id"]) for s in rounds.found_so_far(run.folder).statements]
    assert 0 < len(reviewed) < len(given)
    run.write(text(*(x for x in given if x[1] in reviewed), *(("The Bank supervises banks.", i) for _, i in given if i not in reviewed)))
    return run.row()


def no_text(run: Kept) -> store.Row:
    run.read(FOUND)
    run.review()
    run.write(None)
    return run.row()


def one_language(run: Kept) -> store.Row:
    run.read(FOUND)
    run.review()
    run.write(text(*((s["text"], s["id"]) for s in rounds.found_so_far(run.folder).statements)))
    request = {**REQUEST, "language": "ka"}
    (run.folder / "request.json").write_text(json.dumps(request), encoding="utf-8")
    return run.row(request)


def at_the_limit(run: Kept) -> store.Row:
    run.read(FOUND, until="reading-4")
    return run.row()


NUMBERS = "one two three four five six seven eight nine ten eleven twelve".split()
WHAT = "licences deposits capital branches audits".split()


def on_press(run: Kept) -> store.Row:
    """The owner's run of 2026-12-30, by its numbers: 79 statements passed, the editor wrote 102 sentences, 61 of them on the press
    alone without a word of it and 12 with a name no source has. 71 were left out then, and the report had 978 words."""
    press = [f"A ministry plans part {n} of a new act on {what} in 2027." for what in WHAT for n in NUMBERS]
    law = [f"The Bank supervises {what} of commercial banks in case {n}." for what in WHAT for n in NUMBERS][:19]
    passed = [*((x, 4, a.Q_PRESS) for x in press), *((x, 1, a.Q_LAW) for x in law)]
    run.read({f"q{q + 1}": [statement(f"q{q + 1}", *x) for x in passed[q::8]] for q in range(8)})
    run.review()
    ids = {s["text"]: s["id"] for s in rounds.found_so_far(run.folder).statements}
    assert len(ids) == 79
    told = [*((x, ids[x]) for x in press[:50]), *((f"In 2027 {x[0].lower()}{x[1:-9]}.", ids[x]) for x in press[:11])]
    others = [(x, ids[x]) for x in law[:10]] + [(x.replace("supervises", "oversees"), ids[x]) for x in law[:10]] + [(x.replace("supervises", "watches"), ids[x]) for x in law[:9]]
    named = [(f"The ECB plans part {n}.", ids[x]) for n, x in zip(NUMBERS, law[7:19], strict=True)]
    written = [*told[:4], *others[:3], *told[4:], *others[3:], *named]
    assert (len(told), len(others), len(named), len(written)) == (61, 29, 12, 102)
    parts = [written[7:][n:n + 12] for n in range(0, 95, 12)]
    run.write({"in_short": [sentence(*s) for s in written[:7]], "glance": [],
               "sections": [{"heading": f"Part {n}", "blocks": [text_block(*(sentence(*s) for s in half)) for half in (part[:6], part[6:]) if half]} for n, part in zip(NUMBERS, parts, strict=False)], **LISTS})
    return run.row()


WAYS = {"press": on_press, "left-out": many_left_out, "not-reviewed": not_reviewed, "no-text": no_text, "one-language": one_language, "limit": at_the_limit}


@pytest.mark.parametrize("name", WAYS)
def test_the_page_reads_what_the_code_stores(run: Kept, name: str) -> None:
    assert json.loads((FIXTURES / f"research-kept-{name}.json").read_text(encoding="utf-8")) == page(WAYS[name](run))


def test_more_than_half_left_out_shows_the_others_and_says_how_many(run: Kept) -> None:
    row = many_left_out(run)
    assert why(row) == ["7 of the 13 statements found did not pass the check and were left out. What is shown here passed it."]
    assert WRONG not in shown(row) and BANK in shown(row) and [x for x, _ in listed(row)] == [f"{ASSETS[:-1]} (the figure: 250 billion lari, December 2025).", MINIMUM, NEWS]
    assert any("partial report yes" in line and "because of: left out" in line for line in row.log)


def sentences(row: store.Row) -> list[dict[str, Any]]:
    return [*page(row)["in_short"], *(s for section in page(row)["sections"] for b in section["blocks"] for s in b["sentences"])]


def test_what_rests_on_the_press_alone_is_marked_and_stays(run: Kept) -> None:
    row = on_press(run)
    assert row.body is not None and page(row)["partial"] is None, "a whole report"
    counts = row.body["record"]["counts"]
    assert (counts["sentences"], counts["sentences_left_out"], counts["rules"][check.PRESS_NOT_SAID], counts["rules"][check.OTHER_NAME]) == (102, 12, 61, 12)
    marked = [s for s in sentences(row) if s.get("press_only")]
    assert len(sentences(row)) == 90 and len(marked) == 61 and all("ministry" in s["text"] for s in marked) and "ECB" not in shown(row)


def test_what_passed_and_no_sentence_uses_is_listed_after_the_text(run: Kept) -> None:
    row = on_press(run)
    used = {i for s in sentences(row) for i in s["rests_on"]}
    also = [i for q in page(row)["plain"] for s in q["statements"] for i in s["rests_on"]]
    assert row.body is not None and len(also) == len(set(also)) == 19 == row.body["record"]["counts"]["statements_listed"]
    assert not used & set(also) and used | set(also) == {s["id"] for s in row.body["record"]["statements"]}
    assert all(s["press_only"] == ("ministry" in s["text"]) for q in page(row)["plain"] for s in q["statements"] if "press_only" in s)


@pytest.mark.parametrize(("written_as", "is_marked"), [("A ministry plans a new act in 2027.", True), ("A ministry reported a plan for 2027.", True), ("The press reports a plan for 2027.", False)])
def test_only_what_does_not_say_press_is_marked(run: Kept, written_as: str, is_marked: bool) -> None:
    """In a sentence, a line and a row alike."""
    run.read(FOUND)
    run.review()
    [i], [law] = run.ids("q5"), run.ids("q2")
    rows = {"kind": "table", "sentences": [], "columns": ["What", "When"], "rows": [{"cells": [written_as, "2027"], "rests_on": [i]}]}
    answer = text((written_as, i), (FINE, law), glance=[{"question": "q5", "answer": written_as, "rests_on": [i]}])
    answer["sections"][0]["blocks"].append(rows)
    run.write(answer)
    body = page(run.row())
    entries = [body["in_short"][0], body["glance"][0], body["sections"][0]["blocks"][1]["rows"][0]]
    assert [e.get("press_only", False) for e in entries] == [is_marked] * 3 and "press_only" not in body["in_short"][1]


def test_the_other_rules_of_a_sentence_on_the_press_stay(run: Kept) -> None:
    run.read(FOUND)
    run.review()
    [i] = run.ids("q5")
    run.write(text((BANK, run.ids("q1")[0]), ("A ministry plans 4321 acts.", i), ("The ECB plans a new act.", i)))
    row = run.row()
    assert [s["text"] for s in page(row)["in_short"]] == [BANK] and NEWS in [x for x, _ in listed(row)]


def test_exactly_half_left_out_is_no_line(run: Kept) -> None:
    run.read({**FOUND, "q6": [statement("q6", WRONG)] * 6})
    run.review()
    run.write(text((BANK, run.ids("q1")[0]), (FINE, *run.ids("q2")), *(("The Bank supervises banks.", i) for i in run.ids("q3", "q4", "q5"))))
    assert "why" not in (page(run.row())["partial"] or {})


def test_a_reviewer_without_an_answer(run: Kept) -> None:
    row = not_reviewed(run)
    marked = [x for x, unread in listed(row) if unread]
    assert marked and len(marked) == len(listed(row)), "the text uses all that was reviewed"
    assert why(row) == [f'{len(marked)} of the 6 statements that passed the check had no second look by a reviewer. Each of them is marked "not reviewed".']
    assert "The Bank supervises banks." not in shown(row), "no sentence of the text rests on what was not reviewed"
    text_of_it = {s["text"] for s in page(row)["in_short"]}
    assert text_of_it and not text_of_it & set(marked)


@pytest.mark.parametrize("instead", [{"doubts": [], "more": 1}, {"operations": []}, "SECRET"])
def test_a_reviewer_with_an_answer_of_another_form(run: Kept, instead: Any) -> None:
    run.read(FOUND)
    run.review(silent=roles.REVIEWERS, instead=instead)
    assert session.main(["draft", "editor", str(run.folder)]) == 1  # nothing to write from: the seal hands on what stands
    row = run.row()
    assert len(listed(row)) == 6 and all(unread for _, unread in listed(row)) and "SECRET" not in shown(row)


def test_no_text_is_the_plain_list_by_question_each_with_its_source(run: Kept) -> None:
    row = no_text(run)
    body = page(row)
    assert why(row) == ["No text was written, so what was found stands here as a list, by question, each statement with its source."]
    assert [q["question"] for q in body["plain"]] == [f"Matter {n}" for n in range(5)] and [len(q["statements"]) for q in body["plain"]] == [2, 1, 1, 1, 1]
    numbers = {s["n"]: s for s in body["sources"]}
    assert all(s["cites"] and set(s["cites"]) <= set(numbers) and not s["not_reviewed"] for q in body["plain"] for s in q["statements"])
    assert "Detailed Assessment of Observance" in [s["title"] for s in body["sources"]] and all(s["address"].startswith("https://") for s in body["sources"])
    assert f"{ASSETS[:-1]} (the figure: 250 billion lari, December 2025)." in [x for x, _ in listed(row)]
    assert (body["partial"]["answered"], body["in_short"], body["sections"]) == (5, [], [])


def test_an_official_grade_stands_beside_its_statement(run: Kept) -> None:
    grade = {"principle": "7", "grade": "Materially non-compliant", "date": "June 2018", "edition": "September 2012"}
    run.read({"q1": [statement("q1", "Major acquisitions were graded in the assessment.", 3, a.Q_GRADE, grade_row=grade)]})
    run.review()
    run.write(None)
    [(line, _)] = listed(run.row())
    assert line.casefold() == "major acquisitions were graded in the assessment (the official grade for principle 7: materially non-compliant, june 2018)."


@pytest.mark.parametrize(("answer", "said_"), [({"in_short": []}, "came back in a form that cannot be used"), ("SECRET", "came back in a form that cannot be used"),
                                               (text(("The ECB rules in 4321.", "s1")), "No sentence of the written text could be proved")])
def test_a_text_that_cannot_be_used(run: Kept, answer: Any, said_: str) -> None:
    run.read(FOUND)
    run.review()
    run.write(answer)
    row = run.row()
    assert said_ in why(row)[0] and len(listed(row)) == 6 and "ECB" not in shown(row) and "SECRET" not in shown(row)


def test_a_fault_while_the_text_is_checked_costs_the_text_only(run: Kept, monkeypatch: pytest.MonkeyPatch) -> None:
    run.read(FOUND)
    run.review()
    run.write(text((BANK, run.ids("q1")[0])))
    monkeypatch.setattr(report, "_changes", lambda *_: {}["x"])
    row = run.row()
    assert why(row)[0].startswith("The written text could not be checked") and len(listed(row)) == 6 and page(row)["in_short"] == []


# ── a run that was cut short ───────────────────────────────────────────────────────────────────────────────────────
def test_the_usage_limit_in_the_middle_of_the_reading(run: Kept) -> None:
    row = at_the_limit(run)
    assert why(row)[0] == "The plan's usage limit was reached before the work was finished, so a part of it was not done." and len(why(row)) == 3
    assert len(listed(row)) == 4 and all(unread for _, unread in listed(row))
    assert row.body is not None and row.body["record"]["counts"]["not_reviewed"] == 4


def test_the_usage_limit_at_a_reviewer_and_at_the_editor(run: Kept) -> None:
    run.read(FOUND)
    assert session.main(["draft", "reviewers", str(run.folder)]) == 0
    run.keep("reviewer-1", {"doubts": []}, 0.4)
    assert run.limit("reviewer-2") == 1
    row = run.row()
    assert {unread for _, unread in listed(row)} == {True, False} and len(why(row)) == 3
    run.review()
    assert run.limit(roles.EDITOR) == 1
    row = run.row()
    assert len(why(row)) == 2 and len(listed(row)) == 6 and not any(unread for _, unread in listed(row))


def test_the_usage_limit_with_nothing_found_says_so(run: Kept) -> None:
    run.read({}, until="reading-2")
    row = run.row()
    assert (row.status, row.reason, row.body) == ("refused", "plan_limit", None)


def test_a_step_that_failed_after_the_first_two_sessions(run: Kept) -> None:
    """A step's time ran out, or a code step stopped: the job goes straight to the seal."""
    for name in roles.READING[:2]:
        run.keep(name, said(*(s for q in rounds.given(run.folder)[name] for s in FOUND.get(q, ()))), 1.0)
    row = run.row()
    assert [x for x, _ in listed(row)] == [BANK, POWER, FINE] and len(why(row)) == 2


# ── one session's answer, one statement ────────────────────────────────────────────────────────────────────────────
def test_of_a_reading_of_another_form_what_has_the_form_is_checked_and_kept(run: Kept) -> None:
    broken = said(*FOUND["q1"], {"question": "q1", "text": "SECRET"}, statement("q1", WRONG), sources=[*SOURCES, "SECRET"], more=1)
    run.keep("reading-1", broken, 1.0)
    found = rounds.found_so_far(run.folder)
    assert [s["text"] for s in found.statements] == [BANK, POWER] and (found.total, found.failed) == (4, 2) and found.named["reading-1"] is None
    assert found.rules[check.ANSWER_SHAPE] == 1 and "SECRET" not in str(found.left_out) and found.sources[1]["title"] == "Law on the National Bank"
    assert len(listed(run.row())) == 2


def test_more_statements_than_the_form_takes_are_counted_not_passed_over(run: Kept) -> None:
    run.keep("reading-1", said(*[statement("q1")] * 83), 1.0)
    found = rounds.found_so_far(run.folder)
    assert (len(found.statements), found.total, found.failed) == (80, 83, 3)


def test_a_fault_at_one_statement_costs_that_statement(run: Kept, monkeypatch: pytest.MonkeyPatch) -> None:
    whole = findings.statement_holds

    def stops(s: dict[str, Any], *more: Any) -> bool:
        if s["text"] == FINE:
            s.pop("grade_row")
            raise AttributeError("SECRET")
        return whole(s, *more)

    monkeypatch.setattr(findings, "statement_holds", stops)
    run.read(FOUND)
    found = rounds.found_so_far(run.folder)
    assert len(found.statements) == 5 and found.rules[check.CHECK_STOPPED] == 1 and [s["text"] for s in found.left_out] == [FINE]


# ── the last steps ─────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_fault_of_the_last_look_on_the_reading_machine_keeps_the_sealed_result(run: Kept, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    run.read(FOUND)
    judge = store.judge

    def stops(*_: Any) -> store.Row:
        raise AssertionError("SECRET")

    monkeypatch.setattr(store, "judge", stops)
    assert session.main(["seal", str(run.folder), str(run.folder / "out")]) == 0 and "SECRET" not in capsys.readouterr().out
    assert judge(json.loads((run.folder / "out").read_text(encoding="utf-8")), REQUEST, "77").status == "ok"


@pytest.mark.parametrize(("given", "stored"), [("", "not stated"), ("m" * 300, "m" * 100)])
def test_the_name_of_the_model_costs_no_report(run: Kept, given: str, stored: str) -> None:
    """The table takes 1 to 100 characters: a longer one was a row that could not be stored."""
    run.read(FOUND)
    row = store.judge({**joined.join(run.folder, REQUEST, "77"), "model": given}, REQUEST, "77")
    assert (row.status, row.model) == ("ok", stored)


def test_a_body_that_is_too_large_loses_first_what_no_page_shows(run: Kept, monkeypatch: pytest.MonkeyPatch) -> None:
    whole = no_text(run)
    monkeypatch.setattr(store, "MAX_PLANNED_BODY", len(json.dumps(whole.body, ensure_ascii=False)) - 1)
    row = run.row()
    assert page(row) == page(whole) and row.body is not None and row.body["record"]["statements"] == [] and row.body["record"]["counts"]["statements"] == 6


# ── what stays closed ──────────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize(("name", "answer"), [("reading-3", said()), ("reading-3", None), ("again-1", None), (roles.LEAD_SECOND, None), ("reviewer-1", {"doubts": []}), ("reviewer-1", None), (roles.EDITOR, text((BANK, "s1"))), (roles.EDITOR, None)])
def test_a_session_with_more_than_its_own_tools_still_ends_the_run(run: Kept, name: str, answer: Any, capsys: pytest.CaptureFixture[str]) -> None:
    run.read(FOUND)
    file = Path(execution(run.folder, name, **({"structured_output": answer} if answer is not None else {"is_error": True, "subtype": "error_max_turns"})))
    messages = json.loads(file.read_text(encoding="utf-8"))
    messages[0]["tools"].append("Bash")
    file.write_text(json.dumps(messages), encoding="utf-8")
    assert session.main(["keep", name, str(run.folder), str(file)]) == 1 and "its own tools only" in capsys.readouterr().out
    row = run.row()
    assert (row.status, row.reason, row.body) == ("refused", "no_answer", None)


def test_another_method_than_the_repositorys_still_refuses(run: Kept) -> None:
    run.read(FOUND)
    result = joined.join(run.folder, REQUEST, "77")
    result["methods"][0]["sha256"] = "0" * 64
    assert store.judge(result, REQUEST, "77").reason == "method_differs"


def test_an_address_that_may_not_be_opened_still_refuses(run: Kept) -> None:
    run.read(FOUND)
    result = joined.join(run.folder, REQUEST, "77")
    result["documents"][0]["address"] = "http://10.0.0.1/"
    assert store.judge(result, REQUEST, "77").reason == "check_fault"


def test_where_no_statement_stands_there_is_still_no_report(run: Kept) -> None:
    run.read({"q6": [statement("q6", WRONG)] * 3})
    assert session.main(["draft", "reviewers", str(run.folder)]) == 1
    row = run.row()
    assert (row.status, row.reason) == ("refused", "no_answer")


def test_a_statement_somebody_doubted_is_not_in_the_list(run: Kept) -> None:
    run.read(FOUND)
    run.review(doubt(run.ids("q2")[0]))
    run.write(None)
    row = run.row()
    assert FINE not in [x for x, _ in listed(row)] and len(listed(row)) == 5


def test_every_reason_a_text_can_be_missing_for_has_its_words() -> None:
    assert set(report.NO_TEXT) <= set(form.REFUSALS)


# ── the security review of 2026-12-30 ──────────────────────────────────────────────────────────────────────────────
def test_entries_that_are_lost_take_no_id_from_those_that_are_checked(run: Kept) -> None:
    """20,000 entries of another form came before those of the next session: its first id was s20002, which no reviewer's answer can name."""
    run.read(FOUND)
    given = joined.read_execution(Path(execution(run.folder, "reading-1", structured_output=said(statement("q1", BANK), sources=SOURCES))))["answer"]
    joined.keep_answer(run.folder, "reading-1", {"answer": {**given, "statements": given["statements"] + [{"x": 1}] * 20_000}, "model": "m", "limit": False,
                                                 "usage": {"usd": 1.0, "turns": 1, "ms": 1}})
    found = rounds.found_so_far(run.folder)
    assert found.failed == 20_000 and [s["id"] for s in found.statements][:2] == ["s1", "s2"] and all(len(s["id"]) <= 5 for s in found.statements)


def test_a_statement_no_reviewer_can_name_never_stands_as_reviewed(run: Kept) -> None:
    run.read(FOUND)
    found, _, asked = rounds._final(run.folder)
    for s, name in zip(found.statements, ("s10000", "s99999"), strict=False):
        s["id"] = name
    answers = {name: {"doubts": []} for name in roles.REVIEWERS}
    assert doubts.not_reviewed(found.statements, list(asked), answers) == {"s10000", "s99999"}


@pytest.mark.parametrize(("version", "told"), [
    ("consolidated text as of 3 March 2024; see the offer of a friend", "in the version read (3 March 2024)"), ("Version 7, March 2024", "in the version read (March 2024)"),
    ("No 12 of 2024-03-05", "in the version read (2024-03-05)"), ("edition 05.03.2024 of the text", "in the version read (05.03.2024)"), ("the 2024 text", "in the version read (2024)"),
    ("the new text", "in the version read")])
def test_of_a_version_only_its_date_is_told(run: Kept, version: str, told: str) -> None:
    source = {"document": 1, "title": "Law on the National Bank", "date": None, "version": version, "read": "original", "text_date": None}
    s = {**statement("q2", "The fine has a ceiling.", quoted=a.Q_FINE, level="law"), "figure": {"value": "1,500 lari", "date": None, "applies": "now"}, "row": None}
    assert findings.figure_date(s, {1: source}) == told
    assert report._with_its_fields(s, {1: source}) == f"The fine has a ceiling (the figure: 1,500 lari, {told})."


def test_a_latin_spelling_longer_than_the_page_takes_leaves_the_original(run: Kept, monkeypatch: pytest.MonkeyPatch) -> None:
    run.read(FOUND)
    run.review()
    monkeypatch.setattr(latin, "shown", lambda text: text if text.startswith("Matter") else text + "x" * 1_600)
    run.write(None)
    assert BANK in [x for x, _ in listed(run.row())] and report.MOST_LISTED == 1_600
    assert t.date_in("") is None


# ── the correctness review of the same evening ─────────────────────────────────────────────────────────────────────
def failing_at(monkeypatch: pytest.MonkeyPatch, module: Any, name: str, words: str) -> None:
    """A fault of our own code at the text that holds these words, and at no other."""
    real = getattr(module, name)

    def broken(given: Any, *rest: Any, **more: Any) -> Any:
        if words in (given if isinstance(given, str) else given["text"]):
            raise ValueError("SECRET")
        return real(given, *rest, **more)

    monkeypatch.setattr(module, name, broken)


@pytest.mark.parametrize(("where", "name"), [("latin", "shown"), ("report", "_with_its_fields"), ("claims", "exclusive_without_source")])
def test_a_fault_of_our_code_at_one_statement_costs_that_statement(run: Kept, monkeypatch: pytest.MonkeyPatch, where: str, name: str) -> None:
    run.read(FOUND)
    run.review()
    run.write(None)
    before = [x for x, _ in listed(run.row())]
    failing_at(monkeypatch, {"latin": latin, "report": report, "claims": claims}[where], name, BANK)
    row = run.row()
    assert row.status == "ok" and [x for x, _ in listed(row)] == [x for x in before if x != BANK] and len(before) == 6 and "SECRET" not in shown(row)


def test_a_fault_while_a_claim_is_put_into_words_costs_that_statement(run: Kept, monkeypatch: pytest.MonkeyPatch) -> None:
    run.read({**FOUND, "q1": [statement("q1", ONLY_ONE), statement("q1", BANK)]})
    run.review()
    run.write(None)
    assert any(ONLY_ONE in x for x, _ in listed(run.row()))
    failing_at(monkeypatch, claims, "as_mentioned", ONLY_ONE)
    row = run.row()
    assert row.status == "ok" and not any(ONLY_ONE in x for x, _ in listed(row)) and BANK in [x for x, _ in listed(row)]


def test_a_fault_in_the_list_of_what_is_missing_costs_the_list_and_the_report_says_so(run: Kept, monkeypatch: pytest.MonkeyPatch) -> None:
    run.read(FOUND)
    run.review()
    run.write(None)
    monkeypatch.setattr(report, "not_covered", lambda *_: {}["x"])
    row = run.row()
    assert row.status == "ok" and row.body is not None and "could not be made" in json.dumps(row.body["not_covered"]) and len(listed(row)) == 6


ONLY_ONE = "The Bank is the only supervisor of commercial banks."


def test_a_sentence_on_the_press_and_an_official_source_has_no_mark(run: Kept) -> None:
    run.read(FOUND)
    run.review()
    [press], [law] = run.ids("q5"), run.ids("q2")
    answer = text((FINE, law))
    plan = "A ministry plans a new banking act in 2027."  # it does not say "press": on the press alone it would be marked
    answer["in_short"].append({"text": plan, "rests_on": [press, law]})
    run.write(answer)
    [both] = [s for s in page(run.row())["in_short"] if s["text"] == plan]
    assert "press_only" not in both and len(both["cites"]) == 2


@pytest.mark.parametrize(("words", "is_marked"), [
    ("A press release tells of a plan for 2027.", True), ("The press office told of a plan for 2027.", True), ("At a press conference a ministry told of 2027.", True),
    ("Press reports tell of a plan for 2027.", False), ("The press release is known from the press, for 2027.", False)])
def test_a_press_release_is_not_the_press(run: Kept, words: str, is_marked: bool) -> None:
    run.read(FOUND)
    run.review()
    [i] = run.ids("q5")
    run.write(text((words, i), (FINE, *run.ids("q2"))))
    assert page(run.row())["in_short"][0].get("press_only", False) is is_marked


def test_the_list_repeats_nothing_that_stands_only_in_a_row_or_a_line(run: Kept) -> None:
    run.read(FOUND)
    run.review()
    [fine], [news], (first, _) = run.ids("q2"), run.ids("q5"), run.ids("q1")
    answer = text((BANK, first), glance=[{"question": "q2", "answer": "Up to 1,500 lari a day", "rests_on": [fine]}])
    answer["sections"][0]["blocks"].append({"kind": "table", "sentences": [], "columns": ["What", "When"], "rows": [{"cells": ["A new act", "2027"], "rests_on": [news]}]})
    run.write(answer)
    also = [i for q in page(run.row())["plain"] for s in q["statements"] for i in s["rests_on"]]
    assert len(also) == 3 and not {first, fine, news} & set(also)


def test_a_statement_that_only_a_note_of_code_rests_on_is_listed(run: Kept) -> None:
    """Review, L1: the note says that the law does not use the words, and nothing of what the statement says."""
    run.read({**FOUND, "q6": [statement("q6", "A bridge bank is an idea of a standard for the banking sector.", 3, a.Q_FIGURE)]})
    run.review()
    [i], [first, _] = run.ids("q6"), run.ids("q1")
    note = {"text": "A note.", "rests_on": [i], "by_code": True}
    real = report._name_what_the_law_does_not

    def noted(made: report.Report, *rest: Any) -> None:
        real(made, *rest)
        made.sections[0]["blocks"].append({"kind": "text", "sentences": [dict(note)]})

    run.write(text((BANK, first)))
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(report, "_name_what_the_law_does_not", noted)
        body = page(run.row())
    assert body["sections"][0]["blocks"][-1]["sentences"][0]["text"] == "A note." and "by_code" not in json.dumps(body)
    assert i in [x for q in body["plain"] for s in q["statements"] for x in s["rests_on"]]


def test_one_statement_is_told_in_the_singular(run: Kept) -> None:
    run.read({"q1": [statement("q1", BANK)]})
    run.review(silent=roles.REVIEWERS)
    assert why(run.row())[0] == 'The one statement that passed the check had no second look by a reviewer. It is marked "not reviewed".'
    assert report._of_all(1, 3) == "1 of the 3 statements"


def test_our_own_words_never_make_a_statement_too_long_for_the_page(run: Kept) -> None:
    """Review, L4: 882 characters became 3,430, and the page refused the whole report."""
    claims_ = " ".join(["Only the Bank acts."] * 44)
    assert 850 < len(claims_) <= 900
    run.read({**FOUND, "q6": [statement("q6", claims_)]})
    run.review()
    run.write(None)
    [said_] = [x for x, _ in listed(run.row()) if "Only the Bank acts." in x]
    assert said_ == claims.MENTION + claims_
    s = {**statement("q1", BANK), "id": "s1", "row": None, "press": False}
    basis = report.Basis({"s1": s}, {}, {1: check.Document(1, "https://bank.example/1", "A law", "official", 10)}, set())
    long = " ".join(["Only the Bank acts."] * 35)
    assert basis.marked(long, ["s1"])[0] == claims.MENTION + long and len(basis.marked("Only the Bank acts. " * 19, ["s1"], most=400)[0]) <= 400
