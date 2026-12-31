"""The topic "Banking Sector Overview" from the plan to the page (the owner's order of 2026-12-30, Part 2), with an invented
country and invented banks (tests/research_banking.py); and that every other topic goes the way it went."""

from __future__ import annotations

import datetime as dt
import json
import re
from pathlib import Path
from typing import Any

import pytest

from ingest.research import bank_tables, banking, fields, findings, joined, plan, reader, roles, rounds, session, skills, store
from tests import research_banking as b
from tests.test_research_plan import answer as other_plan
from tests.test_research_rounds import REQUEST as OTHER
from tests.test_research_rounds import answer_all
from tests.test_research_rounds import folder as other_folder  # noqa: F401 — a fixture


@pytest.fixture
def run(tmp_path: Path) -> Path:
    return b.whole(tmp_path)


def judged(folder: Path) -> store.Row:
    return store.judge(b.result(folder), b.REQUEST, "7")


def body(folder: Path) -> dict[str, Any]:
    row = judged(folder)
    assert row.status == "ok" and row.body, (row.reason, row.log)
    return row.body


def key(found: dict[str, Any], label: str) -> dict[str, Any]:
    return next(r["cell"] for r in found["banking"]["key_figures"] if r["label"] == label)


def given_to(folder: Path, name: str) -> dict[str, Any]:
    return json.loads(rounds.material_file(folder, name).read_text(encoding="utf-8"))


# ── the topic and its questions ────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize(("own", "asked"), [("Banking Sector Overview", True), (" banking  sector OVERVIEW ", True), ("Banking sector", False), ("Banking Sector Overview of banks", False), (None, False)])
def test_the_topic_is_known_by_its_exact_name(own: str | None, asked: bool) -> None:
    assert banking.is_asked({**b.REQUEST, "own_topic": own}) is asked and bool(banking.fixed({**b.REQUEST, "own_topic": own})) is asked


def test_the_page_offers_the_topic_under_the_same_name_first() -> None:
    web = b.ROOT / "web"
    assert f'export const BANKING = "{banking.TOPIC}";' in (web / "lib/research-request.ts").read_text(encoding="utf-8")
    assert "= [BANKING, " in (web / "app/components/research/TopicField.tsx").read_text(encoding="utf-8")
    assert "EXAMPLES = [BANKING, " in (web / "app/components/research/ResearchForm.tsx").read_text(encoding="utf-8")


def test_eleven_questions_with_the_heavy_ones_apart() -> None:
    assert len(banking.QUESTIONS) == 11 and all(q["main"] and len(q["question"]) <= 300 and len(q["title"]) <= 80 for q in banking.QUESTIONS)
    session = {n: q["session"] for n, q in enumerate(banking.QUESTIONS, 1)}
    assert len({session[2], session[4], session[5]}) == 3 and {*session.values()} == {1, 2, 3, 4, 5}
    weigh = [sum(banking.WEIGHTS[n] for n in session if session[n] == s) for s in range(1, 6)]
    assert max(weigh) - min(weigh) <= 1
    assert {f.question for f in fields.FIGURES} <= {*session}


def test_the_plan_holds_the_fixed_questions_whatever_the_lead_researcher_wrote() -> None:
    given = b.lead(own=6)
    given["questions"][3] |= {"question": "Are the banks fine?", "main": False, "session": 1}  # its title still names it
    given["questions"][0], given["questions"][5] = given["questions"][5], given["questions"][0]
    made = plan.first(given, banking.QUESTIONS)
    assert [(q["question"], q["title"], q["main"], q["session"]) for q in made.questions[:11]] == [(q["question"], q["title"], True, q["session"]) for q in banking.QUESTIONS]
    assert made.questions[3]["search_local"] == ["Fredonia Soundness pesos"] and len(made.main()) == 11 and len(made.questions) == 17
    assert all(1 <= len(made.of(n)) <= plan.MOST_OF_A_SESSION for n in range(1, 6))
    assert plan.read(json.loads(json.dumps(made.kept())), banking.QUESTIONS) == made and banking.holds(made.questions)


def test_a_dropped_question_is_put_back_and_too_many_own_ones_are_cut() -> None:
    made = plan.first({**b.lead(own=8), "questions": b.lead(own=8)["questions"][1:]}, banking.QUESTIONS)
    assert [q["question"] for q in made.questions[:11]] == [q["question"] for q in banking.QUESTIONS] and len(made.questions) == 17
    assert made.notes == ("fixed questions put back by code: 1", "questions beyond those that may be added: 2")


@pytest.mark.parametrize("change", [
    lambda k: k["questions"][3].update(question="Are the banks fine?"), lambda k: k["questions"][3].update(main=False), lambda k: k["questions"][12].update(main=True),
    lambda k: k["questions"][3].update(where=["news"]), lambda k: k["questions"].pop(1)])
def test_a_kept_plan_that_changed_a_fixed_question_is_refused(change: Any) -> None:
    kept = json.loads(json.dumps(plan.first(b.lead(), banking.QUESTIONS).kept()))
    change(kept)
    for n, q in enumerate(kept["questions"], 1):
        q["id"] = f"q{n}"
    with pytest.raises(plan.PlanError):
        plan.read(kept, banking.QUESTIONS)


# ── what the sessions are given ────────────────────────────────────────────────────────────────────────────────────
def test_the_lead_gets_the_fixed_questions_and_a_reader_the_figures_to_fill_in(tmp_path: Path) -> None:
    b.started(tmp_path)
    assert [q["title"] for q in given_to(tmp_path, roles.LEAD)["fixed_questions"]] == [q["title"] for q in banking.QUESTIONS]
    asked = {q["id"]: q for name in roles.READING for q in given_to(tmp_path, name)["questions"]}
    assert {q for q in asked if "fields" in asked[q]} == {"q1", "q2", "q3", "q4", "q5", "q8"}
    assert {"what": "npl", "name": "Non-performing loans", "unit": "%", "scope": ["all banks", "commercial banks", "systemically important banks"], "of_each_bank": False} in asked["q4"]["fields"]


def test_a_missing_figure_goes_out_again_with_its_name(tmp_path: Path) -> None:
    b.started(tmp_path)
    b.read_by_all(tmp_path)
    b.write(tmp_path, roles.LEAD_SECOND, {"questions": [], "thin": [], "bodies": []})
    sent = rounds.second(tmp_path, "Freedonia", b.NOW)
    asked = {q["id"]: q for name in sent for q in given_to(tmp_path, name)["questions"]}
    assert {f["what"] for f in asked["q4"]["fields"]} == {"cet1", "provisions", "nsfr"} and "q9" not in asked
    assert "assets_to_gdp" not in {f["what"] for f in asked["q1"]["fields"]}  # code calculates it
    # without the CET1 ratio, and without the limit, it is no whole answer: these stand before q2, which is wanted only because one
    # bank's assets are of June 2025, more than twelve months before the run (the second review of 2026-12-31, D2)
    third = rounds.third(tmp_path, "Freedonia", b.NOW)
    assert third[:2] == ["q4", "q8"] and "q2" not in third[:2]
    statements = rounds.found_so_far(tmp_path).statements
    assert "q2" not in banking.without_a_needed_one(statements) and "q2" in banking.without_a_needed_one(statements, "2026-12-31")


def test_the_schema_and_the_task_are_the_same_for_every_topic_for_the_log_is_public() -> None:
    assert findings.SCHEMA["properties"]["fields"] == fields.FIELDS and "fields" not in findings.SCHEMA["required"]
    assert "'" not in json.dumps(findings.SCHEMA)  # it stands in the action's arguments (session._schema_out)
    task = skills.compose("reading-1")
    assert banking.TOPIC not in task and "Never work a figure out yourself" in task and "`fixed_questions`" in skills.compose(roles.LEAD)
    assert "has_tables_of_its_own" in skills.compose(roles.EDITOR) and 'begins with "f"' in skills.compose("reviewer-1")


# ── every other topic ──────────────────────────────────────────────────────────────────────────────────────────────
def test_another_topic_goes_the_way_it_went(other_folder: Path) -> None:  # noqa: F811
    """Its plan, its materials and its result have no word of this topic, and figures given as fields are not even looked at."""
    assert plan.first(other_plan()) == plan.first(other_plan(), banking.fixed(OTHER))
    answer_all(other_folder)
    plain = rounds.found_so_far(other_folder)
    first = json.loads((other_folder / "answer-reading-1.json").read_text(encoding="utf-8"))["answer"]
    b.write(other_folder, "reading-1", {**first, "fields": [b.WHOLE["given"][0], "of no form"]})
    with_fields = rounds.found_so_far(other_folder)
    assert with_fields.statements == plain.statements and with_fields.named == plain.named and not with_fields.bank.fields and not with_fields.bank.left_out
    assert given_to(other_folder, roles.LEAD) == {"today": "2026-12-31"} and all("fields" not in q for q in given_to(other_folder, "reading-1")["questions"])
    sealed = joined.join(other_folder, OTHER, "7")
    assert "refused_by" not in sealed
    row = store.judge(json.loads(json.dumps(sealed)), OTHER, "7")
    assert row.body and "banking" not in row.body and "figures" not in row.body["record"]["counts"] and "figures_left_out" not in row.body["record"]


# ── the report ─────────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_pages_sample_is_what_a_run_stores(run: Path) -> None:
    """web/tests/research-banking.test.tsx and web/e2e/research-banking.spec.ts read this one file."""
    made = json.loads(json.dumps(b.page_part(body(run)), ensure_ascii=False))
    assert json.loads(b.SAMPLE.read_text(encoding="utf-8")) == made, "write it again: python -m tests.research_banking"


def test_the_report_has_its_tables_and_its_order(run: Path) -> None:
    found = body(run)
    assert len(found["glance"]) == banking.MOST_LINES
    headings = [s["heading"] for s in found["sections"]]
    assert headings[-2:] == [banking.HEADINGS[9], banking.HEADINGS[11]] and headings[:2] == ["Who owns the banks", "Soundness"]
    assert len(found["banking"]["key_figures"]) == 28 and len(found["banking"]["largest_banks"]["rows"]) == 7
    assert found["partial"] is None and found["not_covered"]["lines"] == ["Soundness (not found: CET1 ratio)", "The safety net (not found: Deposit insurance limit)"]
    assert "World Bank" in found["banking"]["note"]


def test_every_number_of_the_tables_has_its_source_and_its_quotation(run: Path) -> None:
    found = body(run)
    for cell in (r["cell"] for r in found["banking"]["key_figures"]):
        if cell["shown"] is None:
            assert "cites" not in cell and "of" not in cell
        for f in cell.get("of", [cell] if cell["shown"] else []):
            assert f["cites"] and all(i in found["evidence"] for i in f["rests_on"])
    ratio = key(found, "Assets to GDP")
    assert (ratio["state"], ratio["shown"], [f["shown"] for f in ratio["of"]]) == ("calculated", "52.0%", ["5,120.4 billion pesos", "9,850 billion pesos"])
    assert key(found, "Total assets in US dollars")["shown"] == "10.0 billion US dollars"


def test_a_site_that_refused_is_named_at_its_own_question_only(run: Path) -> None:
    found = body(run)
    assert (key(found, "Loans to households")["state"], key(found, "Loans to households")["hosts"]) == ("refused", ["www.fsb.org"])
    assert key(found, "CET1 ratio")["state"] == "not found"


@pytest.mark.parametrize("address", ["https://news.example/x", "https://www.imf.org/other"])  # the press; another page of a site that was read
def test_the_press_or_a_site_that_was_read_is_no_refusal(run: Path, address: str) -> None:
    record = reader.Record(run)
    record.refusals[0] |= {"asked": address, "address": address}
    record.save()
    assert key(body(run), "Loans to households")["state"] == "not found"


def test_the_result_says_which_session_met_a_refusal(run: Path) -> None:
    met = reader.checked(run).refused_by
    assert met == {"reading-4": [b.REFUSED]} and joined.join(run, b.REQUEST, "7")["refused_by"] == met


@pytest.mark.parametrize("wrong", [{"reading-4": ["https://www.imf.org/never"]}, {"SECRET": []}, ["x"], {"reading-4": [7]}])
def test_a_refusal_nobody_met_is_a_fault(run: Path, wrong: Any) -> None:
    row = store.judge({**b.result(run), "refused_by": wrong}, b.REQUEST, "7")
    assert (row.status, row.reason) == ("refused", "check_fault")


def test_the_tables_get_the_runs_day_the_day_its_last_document_was_opened(run: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """A figure dated after it is one for later (bank_tables.tables)."""
    real, days = bank_tables.tables, []
    monkeypatch.setattr(bank_tables, "tables", lambda found, refused=None, today=None, sites=None: days.append(today) or real(found, refused, today, sites))
    body(run)
    opened = max(dt.datetime.fromisoformat(d["opened_at"]).astimezone(dt.UTC) for d in b.result(run)["documents"])
    assert days == [opened.date().isoformat()] and days[0] is not None


# ── the review ─────────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_doubted_figure_leaves_the_tables_and_every_figure_made_of_it(run: Path) -> None:
    gdp = b.of(run, "q1", "gdp")
    b.reviewed(run, gdp)
    found = body(run)
    assert key(found, "GDP")["state"] == "not found" and gdp not in found["evidence"]
    ratio = key(found, "Assets to GDP")
    assert ratio["shown"] is None and ratio["reason"] == "not calculated: GDP is not in the report"
    assert "9,850" not in json.dumps(b.page_part(found))


def test_the_reviewers_see_each_figure_in_words_with_its_quotation(run: Path) -> None:
    entries = {s["id"]: s for pieces in rounds.for_the_review(run).values() for p in pieces for s in p["statements"]}
    npl = entries[b.of(run, "q4", "npl")]
    assert npl["text"] == "Non-performing loans: 6.1% (2021, commercial banks)." and npl["quotes"][0]["text"].startswith("Non-performing loans to total loans")
    assert npl["quotes"][0]["passage"]


def test_a_figure_nobody_reviewed_says_so_and_the_report_is_a_partial_one(run: Path) -> None:
    b.reviewed(run, silent="reviewer-1")
    found = body(run)
    assert key(found, "Number of banks")["not_reviewed"] is True and any("second look" in line for line in found["partial"]["why"])


def test_the_editor_may_rest_on_a_figure_and_gets_no_row_twice(run: Path) -> None:
    head, statements, *_ = rounds.for_the_editor(run)
    assert head["has_tables_of_its_own"] is True and all(not s["passages"] for s in statements if s["id"].startswith("f"))
    sound = next(s for s in body(run)["sections"] if s["heading"] == "Soundness")
    assert sound["blocks"][0]["sentences"][1]["text"] == "Non-performing loans were 3.1% at the end of 2025."


# ── numbers from a model ───────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("change", [{"value": "9,999"}, {"scale": "million"}, {"quote": "GDP was 9,999 billion pesos in 2025."}, {"what": "deposits", "question": "q5"}, {"estimate": "about"}])
def test_a_figure_the_check_did_not_pass_is_shown_nowhere(run: Path, change: dict[str, Any]) -> None:
    session = next(s for s, ids in rounds.given(run).items() if "q1" in ids)
    given = b.answer(run, session)
    given["fields"] = [{**f, **change} if f["what"] == "gdp" else f for f in given["fields"]]
    b.write(run, session, given)
    b.reviewed(run)
    found = body(run)
    assert key(found, "GDP")["state"] == "not found" and key(found, "Assets to GDP")["shown"] is None
    page = json.dumps(b.page_part(found))
    assert "9,999" not in page and "9,850 million" not in page and found["record"]["counts"]["figures_left_out"] == 1


def test_a_run_with_figures_and_no_text_still_shows_its_tables(run: Path) -> None:
    b.write(run, roles.EDITOR, None)
    found = body(run)
    assert not found["sections"] and key(found, "Number of banks")["shown"] == "17" and found["partial"]["why"]


def test_a_question_without_the_figure_it_needs_is_partly_answered() -> None:
    lacks = banking.lacking(bank_tables.tables([]))
    assert {*lacks} == {"q1", "q2", "q3", "q4", "q5", "q8"} and lacks["q8"] == ["Deposit insurance limit"]
    assert {*banking.missing([])} == {*lacks} == {*banking.without_a_needed_one([])}


# ── what the log says, and the limits ──────────────────────────────────────────────────────────────────────────────
def names_of(row: store.Row) -> set[str]:
    return {re.sub(r" \d+", "", line.rpartition(":")[0]) for line in row.log if not line.startswith(("rule broken", "partial report", "review", "editor"))}  # what hangs on the answers and the sessions that ran


def test_the_log_has_the_same_lines_for_every_topic(tmp_path_factory: pytest.TempPathFactory, other_folder: Path) -> None:  # noqa: F811
    """The log is public: a line that only this topic has would tell what the run is about."""
    row = judged(b.whole(tmp_path_factory.mktemp("bank")))
    answer_all(other_folder)
    other = store.judge(json.loads(json.dumps(joined.join(other_folder, OTHER, "7"))), OTHER, "7")
    said = "\n".join((*row.log, row.counts))
    assert row.body and row.body["record"]["counts"]["figures"] == 56  # the record has them
    assert names_of(row) == names_of(other) != set() and not re.search(r"figures|^figure|\nfigure", said)
    assert not re.search(r"Freedonia|pesos|Sylvania|Banking Sector", said)


def test_the_log_does_not_say_that_a_plan_had_fixed_questions(run: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    made = plan.Plan("Freedonian", ({"id": "q1", "main": True},), (f"{plan.PUT_BACK}: 2", f"{plan.TOO_MANY}: 1", f"{plan.MOVED}: 3"))
    monkeypatch.setattr(rounds, "first", lambda *_: made)
    assert session.make_plan(str(run)) == 0
    said = capsys.readouterr().out
    assert f"{plan.MOVED}: 3" in said and plan.PUT_BACK not in said and plan.TOO_MANY not in said


def test_the_rows_of_other_sources_are_no_more_than_the_page_takes(monkeypatch: pytest.MonkeyPatch, run: Path) -> None:
    monkeypatch.setattr(bank_tables, "MOST_APART", 0)
    assert body(run)["banking"]["soundness"]["apart"] == []
    assert "each(soundness.apart, 60, series)" in Path("web/lib/research.ts").read_text(encoding="utf-8")


def test_the_topic_costs_no_more_than_any_other() -> None:
    assert round(sum(roles.MOST_USD.values()), 2) == 19.75 <= roles.MOST_USD_A_RUN and sum(roles.MINUTES.values()) <= roles.JOB_MINUTES


def test_a_fault_of_the_check_costs_one_figure(run: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    real = fields._judge
    monkeypatch.setattr(fields, "_judge", lambda given, *more: 1 / 0 if given["what"] == "gdp" else real(given, *more))
    found = rounds.found_so_far(run)
    assert len(found.bank.fields) == 55 and found.bank.left_out[0]["rules"] == ["check stopped"]
    ids = [f["id"] for f in (*found.bank.fields, *found.bank.left_out)]
    assert len({*ids}) == len(ids)
