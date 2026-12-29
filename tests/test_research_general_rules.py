"""The owner's round of corrections of 2026-12-29 (D-747), points 1 to 8: rules for every country and every topic. The real
check, the real rounds and the real report; no model, no web. The stand-in law is about an invented bank."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from ingest.research import check, claims, doubts, form, gaps, latin, plan, reader, report, roles, rounds, skills, store
from tests import research_answers as a
from tests.research_web import Web, page
from tests.test_research_doubts import corrected, reviewed, settled
from tests.test_research_plan import answer as plan_answer
from tests.test_research_plan import question
from tests.test_research_report import FINE, PLAIN, edited, judged, kept_texts, ready, result, row, sentence, table, text_block  # noqa: F401 — `ready` is a fixture
from tests.test_research_rounds import NOW, answer_all, folder, found, material, said, statement, write  # noqa: F401 — `folder` is a fixture


def figure(value: str = "250 billion lari", date: str = "December 2025", applies: str = "now", **more: Any) -> dict[str, Any]:
    """A statement of q1 with the figure of the stand-in assessment, document 3."""
    return statement("q1", "Total assets were 250 billion lari.", 3, a.Q_FIGURE, figure={"value": value, "date": date, "applies": applies}, **more)


def marked(folder: Path, *ids: str, **change: Any) -> None:  # noqa: F811
    """Changes these questions of the kept plan; without a change they ask for a figure."""
    kept = json.loads((folder / rounds.PLAN).read_text(encoding="utf-8"))
    for q in kept["questions"]:
        if q["id"] in ids:
            q.update(change or {"figure": "the assets today"})
    (folder / rounds.PLAN).write_text(json.dumps(kept), encoding="utf-8")


# ── 1. a figure and its date ───────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize(("asked", "is_marked"), [
    ("How much does each member pay?", True), ("How large is the reserve today?", True), ("What is the maximum amount of the fine?", True), ("What is the size of the market?", True),
    ("Who decides?", False), ("What does the law say of a licence?", False), ("What are the limits on the regulator's independence?", False),
])
def test_code_marks_a_question_that_plainly_asks_for_a_figure(asked: str, is_marked: bool) -> None:
    given = plan_answer()
    given["questions"][2]["question"] = asked
    made = plan.first(given)
    assert made.questions[2]["figure"] == ("Matter 2" if is_marked else None)
    given["questions"][2]["figure"] = "the sum in force"
    assert plan.first(given).questions[2]["figure"] == "the sum in force" and plan.read(json.loads(json.dumps(made.kept()))) == made


@pytest.mark.parametrize(("value", "is_one"), [
    ("30,000 lari", True), ("5%", True), ("EUR 100 000", True), ("2000 lari", True), ("3 million", True), ("2025", False), ("31 December 2025", False),
    ("June 2018", False), ("Law No 54", False), ("Article 15", False), ("100", False), ("a great deal", False),
])
def test_what_is_a_figure(value: str, is_one: bool) -> None:
    assert claims.is_figure(value) is is_one


@pytest.mark.parametrize(("given", "rules"), [
    ({}, {}), ({"value": "250 billion"}, {}), ({"value": "250"}, {"field value": 1}), ({"value": "999 billion lari"}, {"field value": 1}),
    ({"value": "December 2025"}, {"field value": 1}), ({"date": "December"}, {"field date": 1}), ({"date": "December 2019"}, {"field date": 1}),
])
def test_a_figure_stands_as_written_with_its_unit_and_its_date(folder: Path, given: dict[str, str], rules: dict[str, int]) -> None:  # noqa: F811
    got = found(folder, figure(**given))
    assert bool(got.statements[0]["figure"]) is not bool(rules) and got.rules == rules and got.failed == 0


def test_a_statement_about_a_figure_leaves_the_question_open_however_often_it_was_searched(folder: Path) -> None:  # noqa: F811
    answer_all(folder)
    assert rounds.second(folder, "Georgia", NOW) == {}
    marked(folder, "q1")
    assert rounds.second(folder, "Georgia", NOW) == {"again-1": ["q1"]}
    assert material(folder, "again-1")["questions"][0]["figure"] == "the assets today"
    head, _ = rounds.draft_for_the_lead(folder, "Georgia")
    assert [q["state"] for q in head["questions"][:2]] == ["open", "answered"]


@pytest.mark.parametrize(("applies", "is_answered"), [("now", True), ("later", False)])
def test_the_figure_of_today_answers_and_a_later_one_alone_does_not(folder: Path, applies: str, is_answered: bool) -> None:  # noqa: F811
    marked(folder, "q1")
    got = found(folder, figure(applies=applies))
    assert ("q1" in gaps.answered(got.statements, rounds.the_plan(folder).questions)) is is_answered
    assert "q1" in gaps.answered(got.statements)


def test_not_covered_says_which_figure_was_sought_and_no_line_goes_around_it(ready: Path) -> None:  # noqa: F811
    marked(ready, "q1")
    found_ = judged(ready, edited())  # its line gives a number, but no statement holds it as the figure
    assert found_.glance == [] and found_.rules[check.NO_FIGURE] == 1
    body = row(result(ready)).body
    assert body is not None and body["not_covered"].startswith("Not covered: Matter 0 (the figure sought: the assets today); ")


def test_the_line_holds_the_figure_itself_and_the_change_adopted_for_later(ready: Path) -> None:  # noqa: F811
    marked(ready, "q1")
    later = statement("q1", "It rises to 100 billion soms.", 2, a.Q_RUSSIAN, figure={"value": "100 billion soms", "date": "1 April 2024", "applies": "later"})
    later["quotes"][0]["translation"] = "The smallest charter capital of a bank is 100 billion soms from 1 April 2024."
    write(ready, "reading-1", said(figure(), statement("q7"), statement("q13"), later))
    reviewed(ready)
    line = {"question": "q1", "answer": "250 billion lari at the end of 2025", "rests_on": ["s1"]}
    [kept] = judged(ready, edited(text_block(sentence()), glance=[line])).glance
    assert kept["answer"] == "250 billion lari at the end of 2025; already adopted: 100 billion soms from 1 April 2024" and kept["rests_on"] == ["s1", "s4"]
    told = {**line, "answer": "250 billion lari; 100 billion soms from 1 April 2024", "rests_on": ["s1", "s4"]}
    assert judged(ready, edited(glance=[told])).glance[0]["answer"] == told["answer"]  # not said twice
    vague = {**line, "answer": "Far from what is wanted"}
    got = judged(ready, edited(glance=[vague]))
    assert got.glance == [] and got.rules == {check.NO_FIGURE: 1}


# ── 2. who creates, owns and supervises ────────────────────────────────────────────────────────────────────────────
def body_said(name: str = "The Bank", **known: list[str]) -> dict[str, Any]:
    return {"name": name, **{what: known.get(what, []) for what in plan.TELLS}}


def seen(*bodies: dict[str, Any]) -> dict[str, Any]:
    """The lead researcher's second look: it names each body in the official language too."""
    return {"questions": [], "thin": [], "bodies": [{**b, "local": "ბანკი"} for b in bodies]}


def test_code_asks_what_nobody_said_of_a_body(folder: Path) -> None:  # noqa: F811
    answer_all(folder)
    write(folder, roles.LEAD_SECOND, seen(
        body_said(supervises=["s1"], owns=["s99"]), body_said("The Reserve", creates=["s1"]), body_said("Commercial Bank", **{what: ["s1"] for what in plan.TELLS}), body_said("<b>")))
    assert rounds.second(folder, "Georgia", NOW) == {"again-1": ["q19"], "again-2": ["q20"]}
    bank, reserve = rounds.the_plan(folder).questions[18:]
    assert (bank["title"], bank["body"]) == ("The Bank: who creates it, who owns it", "The Bank")
    assert reserve["title"] == "The Reserve: who creates it, who owns it, who supervises it"  # s1 names no reserve
    assert material(folder, "again-1")["questions"][0]["question"].startswith("About The Bank: who creates it, who owns it, and by which law")


def test_the_questions_of_code_keep_to_the_plans_room_and_to_what_is_not_there(folder: Path) -> None:  # noqa: F811
    made = plan.more(plan.first(plan_answer(30)), {"questions": [question(n, main=False) for n in range(40, 50)]})
    bodies = [{"name": f"Body {'x' * n}", "local": None, "missing": ["owns"]} for n in range(1, 13)]
    full = plan.about_bodies(made, bodies)
    assert len(full.questions) == plan.MOST and plan.read(json.loads(json.dumps(full.kept()))) == full
    once = plan.about_bodies(plan.first(plan_answer()), bodies[:1])
    assert plan.about_bodies(once, bodies[:1]) == once and once.main() == plan.first(plan_answer()).main()


def test_what_is_not_known_of_a_named_body_stands_under_not_covered(ready: Path) -> None:  # noqa: F811
    write(ready, roles.EDITOR, edited(bodies=[body_said("Bank", supervises=["s3"], owns=["s99"]), body_said("Never Named Fund")]))
    body = row(result(ready)).body
    assert body is not None and body["not_covered"].endswith("; Bank: who creates it, who owns it.") and "Never" not in body["not_covered"]
    write(ready, roles.EDITOR, edited(bodies=[body_said("Bank", **{what: ["s3"] for what in plan.TELLS})]))
    body = row(result(ready)).body
    assert body is not None and "who" not in body["not_covered"]


def test_a_body_the_editor_did_not_list_is_found_by_its_name(ready: Path) -> None:  # noqa: F811
    write(ready, roles.EDITOR, edited(text_block(sentence("The law is the Law on the National Bank."), sentence())))
    body = row(result(ready)).body
    assert body is not None and body["not_covered"].endswith("; National Bank: who creates it, who owns it, who supervises it.")


# ── 3. only, never, the first, no other ────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("claim", [
    "The Bank is the only supervisor.", "It never paid.", "It was the first bank to fail.", "No other body may act.", "The Bank alone decides.", "None of them failed.",
    "It is solely for banks.", "Its exclusive right is this.", "No body other than the Bank may act.", "Only two banks hold it.", "It failed for the first time.", "Nobody pays.",
])
def test_a_claim_of_exclusivity_is_seen_and_needs_its_source(claim: str) -> None:
    assert claims.exclusive(claim) and claims.exclusive_without_source(claim, [a.Q_LAW]) and not claims.exclusive_without_source(claim, [claim])


@pytest.mark.parametrize("plain", [
    "Not only the Bank decides.", "It acts only if the court agrees.", "Only when it fails does it pay.", "It may act only with consent.", "It rose in the first quarter.",
    "Only 5% was paid.", "The first loss falls on the owners.", "A stand-alone fund pays.", "In the first half of the year it fell.", "The first 30 days are free.", "It is nonetheless so.",
    "First, the owners pay.", "It may be used only in exceptional cases.", "It is the First Deputy's task.", "The reports read mention only one case.",
])
def test_what_is_no_claim_of_exclusivity(plain: str) -> None:
    assert not claims.exclusive(plain) and not claims.exclusive_without_source(plain, [])


def test_the_same_word_about_another_thing_is_no_source() -> None:
    claim = "The Bank is the only supervisor of insurers."
    assert claims.exclusive_without_source(claim, ["The ministry is the only owner of the railway."])
    assert not claims.exclusive_without_source(claim, ["Insurers have the Bank as their sole supervisor."])


ONLY = "The Bank is the only supervisor of commercial banks."


def test_code_sends_an_exclusive_statement_back_and_a_correction_that_keeps_it_falls(ready: Path) -> None:  # noqa: F811
    write(ready, "reading-1", said(statement("q1", ONLY), statement("q7"), statement("q13")))
    reviewed(ready)
    [piece] = rounds.for_the_corrections(ready, NOW)
    assert [s["id"] for s in piece["statements"]] == ["s1"] and "the reports read mention" in piece["statements"][0]["doubt"]
    assert settled(ready).doubts == [{"id": "s1", "reason": "exclusive_wording", "other": None, "session": doubts.BY_CODE, "outcome": doubts.NOT_CORRECTED}]
    record = reader.Record(ready)
    record.parts += [(roles.CORRECT, 1, 0, len(a.LAW))]
    record.save()
    write(ready, roles.REVIEWER_AGAIN, {"doubts": []})
    write(ready, roles.CORRECT, corrected("s1", statement("q1", "Commercial banks are supervised by the Bank alone.")))
    assert settled(ready).doubts[0]["outcome"] == doubts.FAILED
    write(ready, roles.CORRECT, corrected("s1", statement("q1", "The reports read mention the Bank as supervisor of commercial banks.")))
    assert settled(ready).doubts[0]["outcome"] == doubts.CORRECTED and settled(ready).lost() == 0


def test_a_sentence_of_the_report_with_such_a_word_and_no_source_is_left_out(ready: Path) -> None:  # noqa: F811
    allowed = "The reports read mention the Bank as the only supervisor of commercial banks."
    got = judged(ready, edited(text_block(sentence(ONLY), sentence(allowed), sentence()), table(["Other supervisors", "None"], rests_on="s3")))
    assert kept_texts(got) == [allowed, PLAIN] and got.rules == {check.EXCLUSIVE: 2} and len(got.sections[0]["blocks"]) == 1


# ── 4. an idea of a standard ───────────────────────────────────────────────────────────────────────────────────────
IDEA = {"idea": "major acquisitions", "standard": "Core Principles", "rests_on": ["s1"]}


def with_an_idea(folder: Path, *more: dict[str, Any]) -> None:  # noqa: F811
    write(folder, "reading-1", said(statement("q1", "The assessment speaks of major acquisitions of banks and the Core Principles.", 3, a.Q_GRADE, level="law"),
                                    statement("q7"), statement("q13"), *more))
    reviewed(folder)


def test_what_an_international_body_writes_is_no_passage_of_the_law(ready: Path) -> None:  # noqa: F811
    with_an_idea(ready)
    got = rounds.found_so_far(ready)
    assert got.statements[0]["level"] is None and got.rules == {check.NO_LAW: 1}


def test_the_report_says_that_the_law_does_not_name_the_idea(ready: Path) -> None:  # noqa: F811
    with_an_idea(ready)
    wrong, right = sentence("The law gives the Bank power over major acquisitions.", "s1"), sentence("The assessment looked at major acquisitions of banks.", "s1")
    got = judged(ready, edited(text_block(wrong, right), standard_ideas=[IDEA, {**IDEA, "standard": "Acme Rules"}], glance=[]))
    assert kept_texts(got) == [right["text"], 'The law, as far as it was read, does not name "major acquisitions": it is an idea of Core Principles.']
    assert got.rules == {check.NO_LAW: 1, check.OTHER_NAME: 1}  # the sentence; and a standard nobody named
    unused = judged(ready, edited(standard_ideas=[IDEA]))
    assert kept_texts(unused) == [PLAIN]


def test_an_idea_with_a_passage_of_the_law_is_the_laws(ready: Path) -> None:  # noqa: F811
    with_an_idea(ready, statement("q1", "The Bank may withdraw a licence.", quoted=a.Q_POWER, level="law"))
    text = "The law gives the Bank a capital requirement to enforce."
    got = judged(ready, edited(text_block(sentence(text, "s4")), standard_ideas=[{"idea": "capital requirements", "standard": "Core Principles", "rests_on": ["s1", "s4"]}]))
    assert kept_texts(got) == [text]


@pytest.mark.parametrize(("text", "says"), [
    ("The law provides for a fast track.", True), ("Under the law, fast tracks exist.", True), ("The law read does not name a fast track.", False),
    ("The law has a similar tool, but the fast track is the standard's idea.", False), ("The standard asks for a fast track; the law is silent.", False),
])
def test_when_a_text_says_that_the_law_has_an_idea(text: str, says: bool) -> None:
    assert claims.says_law_has(text, "fast track") is says


@pytest.mark.parametrize("mark", ["in place", "partly", "not in place"])
def test_a_row_of_the_comparison_says_the_law_has_it_only_with_a_passage_of_the_law(mark: str) -> None:
    rows = a.comparison(KA2=a.requirement(2, mark), KA3=a.requirement(3, mark, 3, a.Q_GRADE, row=None))
    got = {s["requirement"]["id"]: s["requirement"]["mark"] for s in check.check_reading(rows, a.COMPARISON_RECORD, a.STANDARD).statements}
    assert got["KA2"] == mark and got["KA3"] == (mark if mark == "not in place" else form.NOT_ESTABLISHED)


# ── 5. recent changes ──────────────────────────────────────────────────────────────────────────────────────────────
def test_a_change_stands_with_the_main_question_it_matters_for_or_not_at_all(ready: Path) -> None:  # noqa: F811
    marked(ready, "q2", question="What was changed in the last two years?")
    changes = [{"question": q, "text": f"The Bank supervises commercial banks ({x}).", "rests_on": ["s3"]} for q, x in (("q1", "yes"), ("q13", "no main"), ("q2", "changes"), ("q99", "x"))]
    got = judged(ready, edited(changes=changes))
    last = got.sections[-1]
    assert last["heading"] == "Recent changes" and [r["cells"] for r in last["blocks"][0]["rows"]] == [["The Bank supervises commercial banks (yes).", "Matter 0"]]
    assert got.rules == {check.NOT_SERVED: 3}
    assert "Recent changes" not in [s["heading"] for s in judged(ready, edited()).sections]


def test_a_section_on_changes_of_the_editors_own_is_held_to_the_same(ready: Path) -> None:  # noqa: F811
    answer = edited(text_block(sentence(FINE, "s1"), sentence()))
    answer["sections"][0]["heading"] = "Recent developments"
    got = judged(ready, answer)
    assert kept_texts(got) == [FINE] and got.rules == {check.NOT_SERVED: 1}  # s3 answers q13, which is no main question


# ── 6. what the international institutions found ───────────────────────────────────────────────────────────────────
def test_their_findings_have_a_place_of_their_own(ready: Path) -> None:  # noqa: F811
    write(ready, "reading-1", said(statement("q1", "The IMF looked at the sector.", 3, a.Q_FIGURE), statement("q7", "A ministry plans a new banking act in 2027.", 4, a.Q_PRESS),
                                   statement("q13")))
    reviewed(ready)
    given = [{"by": "the IMF", "text": "The IMF counted 250 billion lari of assets.", "rests_on": ["s1"]}, {"by": "the IMF", "text": "It counted 250 billion.", "rests_on": ["s1"]},
             {"by": "the FSB", "text": "According to the press the FSB looked at it.", "rests_on": ["s2"]}]
    write(ready, roles.EDITOR, edited(text_block(sentence()), international=given))
    body = row(result(ready)).body
    assert body is not None and body["sections"][-1]["heading"] == "What the IMF found"
    assert [s["text"] for s in body["sections"][-1]["blocks"][0]["sentences"]] == [given[0]["text"]]
    assert body["not_covered"].endswith("what the World Bank and the FSB found.")


def refusing(folder: Path) -> None:  # noqa: F811
    web = Web(folder, {"imf.org/report": page(status=403), "www.imf.org/report": page(status=403)})
    web.open("https://www.imf.org/report", session="reading-1")


def test_when_a_site_refuses_code_asks_for_the_findings_on_the_authoritys_own_pages(folder: Path) -> None:  # noqa: F811
    answer_all(folder)
    refusing(folder)
    assert rounds.second(folder, "Georgia", NOW) == {"again-1": ["q19"]}
    q = rounds.the_plan(folder).questions[-1]
    assert q["title"] == "Findings of the IMF, from the authority's own pages" and "authority page" in q["where"] and "the IMF" in q["question"]
    write(folder, "reading-1", said(statement("q1", "The IMF looked at it.", 3, a.Q_FIGURE), statement("q7"), statement("q13")))
    assert rounds.refused_institutions(folder, rounds.found_so_far(folder)) == []  # another report of theirs could be read


def test_not_covered_says_whose_site_refused(ready: Path) -> None:  # noqa: F811
    refusing(ready)
    body = row(result(ready)).body
    assert body is not None and "what the IMF, the World Bank and the FSB found (the site of the IMF could not be read" in body["not_covered"]


# ── 7. Latin letters, and a rank is a rank ─────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize(("name", "in_latin"), [
    ("საბანკო კანონი №54, 12.05.2020", "sabanko kanoni №54, 12.05.2020"), ("Закон о банках № 7", "Zakon o bankakh № 7"), ("ЗАКОН", "ZAKON"),
    ("Νόμος 4261/2014", "Nomos 4261/2014"), ("Հայաստան", "Hayastan"), ("Loi n° 5 du 3 août", "Loi n° 5 du 3 août"),
])
def test_a_name_in_latin_letters_keeps_its_number_and_date(name: str, in_latin: str) -> None:
    assert latin.written(name) == in_latin and latin.is_latin(in_latin)


def test_a_reader_meets_latin_letters_only(ready: Path) -> None:  # noqa: F811
    source = {"document": 1, "title": "Закон о банках", "date": None, "version": None, "read": "original", "text_date": None}
    more = statement("q1", "The law is Закон о банках.", 2, a.Q_RUSSIAN)
    more["quotes"][0]["translation"] = "The smallest charter capital of a bank is 100 billion soms from 1 April 2024."
    write(ready, "reading-1", said(statement("q1", "A fine of up to 1,500 lari a day.", quoted=a.Q_FINE), statement("q7"), statement("q13"), more, sources=[source]))
    marked(ready, "q2", title="Вклады")
    write(ready, "reading-2", said())
    reviewed(ready)
    write(ready, roles.EDITOR, edited(text_block(sentence("The law is the Закон о банках.", "s4"), sentence())))
    body = row(result(ready)).body
    assert body is not None and body["sections"][0]["blocks"][0]["sentences"][0]["text"] == "The law is the Zakon o bankakh."
    assert "Vklady" in body["not_covered"]
    assert "Zakon o bankakh" in [s["title"] for s in body["sources"]]
    page_ = {name: body[name] for name in ("in_short", "glance", "sections", "sources", "not_covered")}
    assert latin.is_latin(json.dumps(page_, ensure_ascii=False)) and any("Минимальный" in q["text"] for quotes in body["evidence"].values() for q in quotes)


def test_letters_nobody_can_put_into_latin_ones_cost_the_sentence_and_the_title() -> None:
    assert not latin.is_latin(latin.written("قانون 5"))
    document = check.Document(1, "https://bank.gov.uz/1", "قانون البنوك", "official", 10)
    assert report._title(document, {"title": None}).endswith(": document")


@pytest.mark.parametrize(("cells", "kept"), [
    (["1", "2", "Next", "Next"], ["1", "2", "3", "4"]), (["1st", "next", "then"], ["1st", "2nd", "3rd"]), (["First", "Next in line"], ["First", "Second"]),
    (["9.", "next"], ["9.", "10."]), (["Next", "Fees"], ["Fees"]), (["Owners", "Next"], ["Owners"]), (["1", "Fees"], ["1", "Fees"]),
])
def test_next_is_never_a_rank(ready: Path, cells: list[str], kept: list[str]) -> None:  # noqa: F811
    """"Next" came from the session's text: neither our code nor the page writes it. Code writes the rank where the row before
    has one; else the row falls."""
    write(ready, "reading-1", said(statement("q1", "Owners pay fees first.", quoted=a.Q_FINE), statement("q7"), statement("q13")))
    reviewed(ready)
    rows = [[cell, "Fees"] for cell in cells]
    got = judged(ready, edited(text_block(), table(*rows, columns=("Rank", "What")), glance=[]))
    assert [r["cells"][0] for r in got.sections[0]["blocks"][1]["rows"]] == kept and got.rules[check.RANK] == len(cells) - len(kept)


# ── 8. the caps, and what the methods say ──────────────────────────────────────────────────────────────────────────
def test_the_session_that_corrects_has_twice_the_money_and_the_sum_is_the_same() -> None:
    assert roles.MOST_USD[roles.CORRECT] == 1.20 and round(sum(roles.MOST_USD.values()), 2) == 20.00
    used = {roles.LEAD: 0.23, roles.LEAD_SECOND: 0.26, "again-1": 1.05, "reviewer-1": 0.55, roles.EDITOR: 0.66, roles.MEASURE: 0.07}  # the most of any run so far
    assert all(roles.MOST_USD[name] > usd for name, usd in used.items())


def test_no_method_names_the_country_or_the_things_the_rules_came_from() -> None:
    """The rules are general: the owner's examples explain them and stand nowhere in what a session is told."""
    for name in (roles.LEAD, "reading-1", "again-1", "reviewer-1", roles.CORRECT, roles.EDITOR):
        told = form.task(name).casefold()
        assert not [word for word in ("georgia", "resolution", "deposit") if word in told], name
    assert all("reports read mention" in " ".join(skills.compose(name).split()) for name in ("reading-1", roles.CORRECT, roles.EDITOR))


def test_a_report_stored_before_these_rules_has_the_same_form() -> None:
    """The page's own sample is one: its parts are the ones a run stores today, so an old report opens as before."""
    sample = json.loads((Path(__file__).parent.parent / "web" / "tests" / "fixtures" / "research-report.json").read_text(encoding="utf-8"))
    assert sample["form"] == 2 and store.MAX_PLANNED_BODY > len(json.dumps(sample))
