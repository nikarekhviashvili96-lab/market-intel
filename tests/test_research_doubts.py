"""The review of a report made by a research plan (the owner's order of 2026-12-28, point 6): the passage around every
quotation, doubts only, one correction, one second look. The real check and the real passages; no model, no web."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from ingest.research import check, doubts, findings, form, joined, kept, prepare, reader, roles, rounds, server, session, skills
from tests import research_answers as a
from tests.research_web import Web, page
from tests.test_research_rounds import NOW, answer_all, folder, material, said, statement, write  # noqa: F401 — `folder` is a fixture

POWER = "The Bank may withdraw the licence of a commercial bank."


def doubt(which: str, reason: str = "claim_stronger_than_source", other: str | None = None) -> dict[str, Any]:
    return {"id": which, "reason": reason, "other": other}


def reviewed(folder: Path, *given: dict[str, Any], silent: str | None = None) -> None:
    """The three reviewers' answers; each doubt goes to the reviewer that was given its statement."""
    found, record, asked = rounds._final(folder)
    for name, ids in doubts.shares(found.statements, list(asked)).items():
        write(folder, name, None if name == silent else {"doubts": [d for d in given if d["id"] in ids]})


def settled(folder: Path) -> doubts.Settled:
    found, record, asked = rounds._final(folder)
    return doubts.settle(found.statements, list(asked), rounds.answers(folder), record)


def corrected(which: str, new: dict[str, Any] | None) -> dict[str, Any]:
    return {"corrected": [{"id": which, "statement": new}]}


@pytest.fixture
def ready(folder: Path) -> Path:  # noqa: F811
    """Every question has a statement: s1 (q1), s2 (q7), s3 (q13) of reading-1, s4 (q2) … of the others; s1 is about a power."""
    answer_all(folder)
    write(folder, "reading-1", said(statement("q1", POWER, quoted=a.Q_POWER, article="Article 15"), statement("q7"), statement("q13")))
    record = reader.Record(folder)
    record.parts += [(roles.CORRECT, n, 0, len(d[1])) for n, d in a.DOCUMENTS.items()]
    record.save()
    return folder


# ── what a reviewer gets ───────────────────────────────────────────────────────────────────────────────────────────
def test_the_statements_are_shared_by_question_in_the_plans_order(ready: Path) -> None:
    found, _, asked = rounds._final(ready)
    shares = doubts.shares(found.statements, list(asked))
    assert list(shares) == list(roles.REVIEWERS) and [len(ids) for ids in shares.values()] == [6, 6, 6]
    assert shares["reviewer-1"][0] == "s1" and shares["reviewer-2"][0] == "s2"  # q7
    assert doubts.shares(found.statements[:2], list(asked)) == {"reviewer-1": ["s1"], "reviewer-2": ["s2"]}


def test_every_statement_comes_with_the_whole_article_and_a_passage_stands_once(ready: Path) -> None:
    [piece] = rounds.for_the_review(ready)["reviewer-1"]
    first = piece["statements"][0]
    passages = {p["passage"]: p for p in piece["passages"]}
    around = passages[first["quotes"][0]["passage"]]
    assert first["text"] == POWER and first["question"].endswith("?")
    assert around["text"].startswith("Article 15. Withdrawal") or "Article 15. Withdrawal" in around["text"]
    assert "Article 40 provides" in around["text"] and "15%" in around["text"]  # what the quotation leaves out
    assert len(passages) == 2 and {s["quotes"][0]["passage"] for s in piece["statements"][1:]} == {2}


def test_a_long_draft_goes_out_in_pieces_each_with_its_own_passages(ready: Path) -> None:
    write(ready, "reading-1", said(*(statement("q1", f"The Bank supervises commercial banks ({'x' * 500}{'y' * n}).") for n in range(60))))
    pieces = rounds.for_the_review(ready)["reviewer-1"]
    assert len(pieces) > 1 and all(p["statements"] and p["passages"] for p in pieces)
    for piece in pieces:
        assert len(json.dumps(piece, ensure_ascii=False)) < 1.2 * doubts.MOST_A_PIECE
        assert {q["passage"] for s in piece["statements"] for q in s["quotes"]} <= {p["passage"] for p in piece["passages"]}


def handed(folder: Path, name: str, piece: int) -> str:
    """One answer of `read_draft`, letter for letter as the client gets it."""
    asked = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "read_draft", "arguments": {"piece": piece}}}
    answer = server.Server(folder, name).answer(asked)
    assert answer is not None
    return str(answer["result"]["content"][0]["text"])


def long_law(folder: Path, articles: int = 12, sentences: int = 60) -> list[str]:
    """Document 1 becomes a law of long articles in Georgian letters, about 5,000 characters each; the first sentence of
    each article comes back."""
    firsts: list[str] = []
    text, outline = "", []
    for n in range(1, articles + 1):
        first = f"The Bank keeps rule {'abcdefghijklmnop'[n - 1] * 5} of its own for every commercial bank."
        letters = ("აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ"[(n + k) % 33] * 40 for k in range(sentences))
        outline.append([len(text), f"Article {n}. Rule"])
        text += f"Article {n}. Rule\n{first}\n" + "".join(f'ეროვნული ბანკი "ზედამხედველობს" ბანკებს {word}.\n' for word in letters)
        firsts.append(first)
    outline.append([len(text), "Supervision"])
    text += f"Supervision\n{a.Q_LAW}\n"  # what the other sessions quote
    file = kept._file(folder, 1)
    before = json.loads(file.read_text(encoding="utf-8"))
    file.write_text(json.dumps({**before, "text": text, "outline": outline, "links": [], "tables": []}), encoding="utf-8")
    record = reader.Record(folder)
    record.parts = [(name, number, 0, len(text)) if number == 1 else (name, number, start, end) for name, number, start, end in record.parts]
    record.save()
    return firsts


def on_each(firsts: list[str], times: int) -> dict[str, Any]:
    """Statements on every article, and then on every article again."""
    return said(*(statement("q1", first, quoted=first, article=f"Article {n}") for _ in range(times) for n, first in enumerate(firsts, 1)))


def test_no_answer_of_a_draft_is_longer_than_the_client_hands_on(ready: Path) -> None:
    """The client keeps an answer above 25,000 tokens, or 50,000 characters, from the session: it writes it into a file, and
    a reviewer can open none. A letter that is not Latin may be a token of its own."""
    write(ready, "reading-1", on_each(long_law(ready), 2))
    pieces = rounds.for_the_review(ready)["reviewer-1"]
    session._hand_on(ready, "reviewer-1", pieces)
    lengths = [len(handed(ready, "reviewer-1", n)) for n in range(1, len(pieces) + 1)]
    assert sum(len(p["statements"]) for p in pieces) >= 24 and 1 < len(pieces) <= 5 and max(lengths) < 25_000
    listed = server.Server(ready, "reviewer-1").answer({"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    assert listed is not None
    declared = {tool["name"]: tool.get("_meta") for tool in listed["result"]["tools"]}
    # one statement alone may be longer than a piece: the tool says so itself, or the client would keep it from the session
    assert declared.pop("read_draft") == {"anthropic/maxResultSizeChars": server.MOST_AN_ANSWER} and 50_000 < server.MOST_AN_ANSWER <= 500_000
    assert set(declared.values()) == {None}


def test_statements_on_one_article_share_its_passage_whatever_order_they_came_in(ready: Path) -> None:
    write(ready, "reading-1", on_each(long_law(ready), 2))
    pieces = rounds.for_the_review(ready)["reviewer-1"]
    articles = [p["text"] for piece in pieces for p in piece["passages"] if "ბანკი" in p["text"]]
    assert len(articles) == len(set(articles)) == 12  # each article once in the whole draft
    asked = [s["question"] for piece in pieces for s in piece["statements"]]
    assert asked == sorted(asked, key=asked.index)  # a question's statements stay together
    for piece in pieces:
        there = {p["passage"]: p["text"] for p in piece["passages"]}
        assert all(q["text"] in there[q["passage"]] for s in piece["statements"] for q in s["quotes"] if q["document"] == 1 and s["question"] == "q1")


def test_two_cut_passages_of_one_long_article_are_one(ready: Path) -> None:
    [first] = long_law(ready, 1, 400)
    text = kept.Text(ready, 1, "https://bank.example/").text
    lines = text.split("\n")
    near = [first, lines[20], lines[35]]
    write(ready, "reading-1", said(*(statement("q1", first, quoted=quote) for quote in near)))
    piece = rounds.for_the_review(ready)["reviewer-1"][0]
    mine = [p for p in piece["passages"] if "ბანკი" in p["text"]]
    assert len(mine) == 1 and mine[0]["is_a_piece"] and all(quote in mine[0]["text"] for quote in near)
    assert mine[0]["text"] == text[mine[0]["from"]:mine[0]["from"] + len(mine[0]["text"])]


@pytest.mark.parametrize(("spans", "merged"), [
    ([(0, 100, False), (50, 200, True)], (0, 200, True)),  # the end is the cut one's
    ([(0, 100, True), (50, 200, False)], (0, 200, True)),  # the beginning is
    ([(0, 200, False), (50, 100, True)], (0, 200, False)), ([(0, 100, True), (0, 200, False)], (0, 200, False)),  # the whole one holds it
    ([(0, 100, True), (50, 200, True)], (0, 200, True)), ([(0, 200, True), (50, 100, True)], (0, 200, True)),
])
def test_what_is_joined_is_a_piece_when_one_of_its_ends_is_cut(spans: list[tuple[int, int, bool]], merged: tuple[int, int, bool]) -> None:
    """Review of #340, C2: a reviewer opens the document where a passage says that it is a piece."""
    cut: list[tuple[int, kept.Passage | None]] = [(1, kept.Passage(start, end, "", is_cut)) for start, end, is_cut in spans]
    [(_, found)] = doubts._together([({}, cut)])
    assert (found.start, found.end, found.is_cut) == merged


def test_the_correcting_session_gets_less_of_a_long_article_for_it_reads_again(ready: Path) -> None:
    [first] = long_law(ready, 1, 400)
    write(ready, "reading-1", said(statement("q1", first, quoted=first)))
    [s] = [s for s in rounds.found_so_far(ready).statements if s["text"] == first]
    before = rounds.for_the_review(ready)["reviewer-1"][0]["passages"][0]
    reviewed(ready, doubt(s["id"]))
    [piece] = rounds.for_the_corrections(ready, NOW)
    given = piece["passages"][0]
    assert first in given["text"] and given["is_a_piece"] and len(given["text"]) <= doubts.MOST_TO_CORRECT < len(before["text"]) <= doubts.MOST_A_STATEMENT


# ── an even share ──────────────────────────────────────────────────────────────────────────────────────────────────
def uneven(folder: Path) -> None:
    """q1, q2 and q3 have nine statements each, every other question one."""
    for name, question in (("reading-1", "q1"), ("reading-2", "q2"), ("reading-3", "q3")):
        given = json.loads((folder / f"answer-{name}.json").read_text(encoding="utf-8"))["answer"]
        write(folder, name, {**given, "statements": given["statements"] + [statement(question)] * 8})


def test_the_shares_are_even_by_what_is_to_be_read_and_keep_questions_whole(ready: Path) -> None:
    uneven(ready)
    found, _, asked = rounds._final(ready)
    shares = doubts.shares(found.statements, list(asked))
    assert [len(ids) for ids in shares.values()] == [18, 12, 12]  # by the number of questions it was 30, 6 and 6
    of = {s["id"]: s["question"] for s in found.statements}
    questions = [list(dict.fromkeys(of[i] for i in ids)) for ids in shares.values()]
    assert [q for share in questions for q in share] == list(asked)  # whole, and in the plan's order


def test_a_statement_with_more_quotations_weighs_more() -> None:
    given = [{"id": f"s{n}", "question": f"q{n}", "quotes": [{}] * quotes} for n, quotes in enumerate((4, 1, 1, 1), 1)]
    assert doubts.shares(given, ["q1", "q2", "q3", "q4"]) == {"reviewer-1": ["s1"], "reviewer-2": ["s2", "s3"], "reviewer-3": ["s4"]}


def test_the_machine_that_stores_deals_the_same_shares_without_the_texts(ready: Path) -> None:
    uneven(ready)
    found, record, asked = rounds._final(ready)
    before = doubts.shares(found.statements, list(asked))
    reviewed(ready, *(doubt(ids[-1]) for ids in before.values()))
    here = settled(ready)
    result = json.loads(json.dumps({"answers": rounds.answers(ready), "given": rounds.given(ready)}))
    for file in ready.glob("document-*.json"):
        file.unlink()
    there = findings.final(result["answers"], record, result["given"], rounds.the_plan(ready).questions, {}, "Georgia")
    assert doubts.shares(there.statements, list(asked)) == before
    assert doubts.settle(there.statements, list(asked), result["answers"], record) == here and len(here.doubts) == 3 and here.ignored == 0


def test_the_reviewers_drafts_go_through_the_fence_and_print_counts_only(ready: Path, monkeypatch: pytest.MonkeyPatch,
                                                                       capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setenv("GITHUB_OUTPUT", str(ready / "output"))
    assert session.main(["draft", "reviewers", str(ready)]) == 0
    assert (ready / "output").read_text(encoding="utf-8") == "reviewer_1=yes\nreviewer_2=yes\nreviewer_3=yes\n"
    states, *drafts = capsys.readouterr().out.splitlines()
    assert states == "research: main questions 8: with their answer 8, with statements but no figure of today with its date 0, searched and not found 0, open 0"
    assert drafts == [f"research: the draft for reviewer-{n} is ready: 6 statements in 1 pieces" for n in (1, 2, 3)]
    draft = server.Server(ready, "reviewer-1").call("read_draft", {})["draft"]
    sentence, mark, words, last = draft.split("\n")
    assert sentence == server.DRAFT_DATA and mark == last and POWER in words
    assert POWER not in skills.compose("reviewer-1")


def test_a_reviewer_reads_every_document_and_opens_none(tmp_path: Path) -> None:
    web = Web(tmp_path, {"bank.gov.uz/law": page("<p>Article 5. The Bank supervises banks.</p>")})
    web.open("https://bank.gov.uz/law", session="reading-1")
    for name in roles.REVIEWING:
        assert "Article 5" in web.reader(name).read(1, 0)["text"]
        assert server.Server(tmp_path, name).call("open", {"address": "https://bank.gov.uz/law"}) == {"not_read": server.NO_TOOL}
        assert session.allowed_tools(name) == session.allowed_tools("review")
    assert not reader.Record(tmp_path).parts  # what a reviewer reads is no basis for anything


# ── the doubts ─────────────────────────────────────────────────────────────────────────────────────────────────────
def test_without_a_doubt_everything_stands(ready: Path) -> None:
    reviewed(ready)
    found = settled(ready)
    assert len(found.statements) == 18 and not found.doubts and found.lost() == 0
    assert [s["question"] for s in found.statements] == [f"q{n}" for n in range(1, 19)]


def test_a_doubted_statement_that_is_not_corrected_is_left_out_and_counted_apart(ready: Path) -> None:
    reviewed(ready, doubt("s1"), doubt("s2", "contradicts", "s3"))
    found = settled(ready)
    assert {"s1", "s2"} & {s["id"] for s in found.statements} == set() and found.lost() == 2
    assert [(d["id"], d["outcome"], d["other"]) for d in found.doubts] == [("s1", doubts.NOT_CORRECTED, None), ("s2", doubts.NOT_CORRECTED, None)]


def test_all_may_be_doubted_and_the_limit_of_the_check_is_not_touched(ready: Path) -> None:
    reviewed(ready, *(doubt(f"s{n}") for n in range(1, 19)))
    assert settled(ready).statements == []


def test_an_operation_on_a_statement_of_another_reviewer_does_nothing(ready: Path) -> None:
    reviewed(ready)
    write(ready, "reviewer-1", {"doubts": [doubt("s2"), doubt("s99"), doubt("s1", "contradicts", "s1")]})
    found = settled(ready)
    assert [d["id"] for d in found.doubts] == ["s1"] and found.doubts[0]["other"] is None and found.ignored == 2


@pytest.mark.parametrize("silent", roles.REVIEWERS)
def test_what_was_not_reviewed_stands_as_that_and_the_editor_is_not_given_it(ready: Path, silent: str) -> None:
    """Until the owner's order of 2026-12-30, evening, a reviewer without an answer ended the report."""
    reviewed(ready, silent=silent)
    found, _, asked = rounds._final(ready)
    his = doubts.shares(found.statements, list(asked))[silent]
    stands = settled(ready)
    assert his and sorted(s["id"] for s in stands.statements if s.get("not_reviewed")) == sorted(his) and len(stands.statements) == len(found.statements)
    assert {s["id"] for s in rounds.for_the_editor(ready)[1]} == {s["id"] for s in found.statements} - set(his)


@pytest.mark.parametrize("answer", [{"doubts": [doubt("s1", "missing_topic")]}, {"doubts": [{"id": "s1", "op": "remove"}]}, {"operations": []}, "SECRET"])
def test_a_reviewer_can_only_doubt(ready: Path, answer: Any, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch) -> None:
    reviewed(ready)
    write(ready, "reviewer-1", answer)
    monkeypatch.setenv("GITHUB_OUTPUT", str(ready / "output"))
    assert session.main(["draft", "correct", str(ready)]) == 0
    out = capsys.readouterr().out
    assert "SECRET" not in out and "s1" not in out and settled(ready).doubts == []
    assert {s["id"] for s in settled(ready).statements if s.get("not_reviewed")} >= {"s1"}


def test_a_doubt_in_an_answer_of_another_form_still_counts(ready: Path) -> None:
    reviewed(ready)
    write(ready, "reviewer-1", {"doubts": [doubt("s1"), {"id": "s2"}], "more": 1})
    stands = settled(ready)
    assert "s1" not in [s["id"] for s in stands.statements] and [d["id"] for d in stands.doubts] == ["s1"] and any(s.get("not_reviewed") for s in stands.statements)


# ── the correction ─────────────────────────────────────────────────────────────────────────────────────────────────
BETTER = {"article": "Article 15", "quoted": a.Q_POWER}


def test_a_correction_stands_after_the_check_and_the_second_look(ready: Path) -> None:
    reviewed(ready, doubt("s1"))
    text = "The Bank may withdraw a licence when the bank breaches the capital requirement."
    write(ready, roles.CORRECT, corrected("s1", statement("q1", text, **BETTER)))
    [piece] = rounds.for_the_second_look(ready)
    assert [s["text"] for s in piece["statements"]] == [text] and "doubt" not in piece["statements"][0]
    write(ready, roles.REVIEWER_AGAIN, {"doubts": []})
    found = settled(ready)
    assert found.statements[0]["text"] == text and found.statements[0]["id"] == "s1" and found.lost() == 0
    assert found.doubts == [{**doubt("s1"), "session": "reviewer-1", "outcome": doubts.CORRECTED}]
    write(ready, roles.REVIEWER_AGAIN, {"doubts": [doubt("s1"), doubt("s2")]})  # s2 was not given to it
    again = settled(ready)
    assert again.doubts[0]["outcome"] == doubts.AGAIN and again.ignored == 1 and again.statements[0]["id"] != "s1"
    write(ready, roles.REVIEWER_AGAIN, None)  # unseen, it does not stand
    assert settled(ready).lost() == 1


@pytest.mark.parametrize(("change", "outcome"), [
    ({}, doubts.NOT_CORRECTED), ({"text": "The Bank may withdraw 4321 licences."}, doubts.FAILED), ({"question": "q7"}, doubts.FAILED),
    ({"quotes": [a.quote(1, "The Bank must withdraw the licence of every bank in the country at once.")]}, doubts.FAILED),
    ({"text": "The Bank may <b>withdraw</b> it."}, doubts.FAILED), (None, doubts.NOT_CORRECTED),
])
def test_a_correction_that_changes_nothing_or_does_not_hold_costs_the_statement(ready: Path, change: Any, outcome: str) -> None:
    reviewed(ready, doubt("s1"))
    new = None if change is None else {**statement("q1", POWER, **BETTER), **change}
    write(ready, roles.CORRECT, corrected("s1", new))
    write(ready, roles.REVIEWER_AGAIN, {"doubts": []})
    assert settled(ready).doubts[0]["outcome"] == outcome


def test_a_better_quotation_alone_is_a_correction(ready: Path) -> None:
    reviewed(ready, doubt("s1", "quote_does_not_support"))
    new = statement("q1", POWER, article="Article 15")
    write(ready, roles.CORRECT, corrected("s1", {**new, "quotes": [a.quote(1, a.Q_POWER), a.quote(1, a.Q_FINE)]}))
    write(ready, roles.REVIEWER_AGAIN, {"doubts": []})
    assert settled(ready).doubts[0]["outcome"] == doubts.CORRECTED


def test_a_statement_nobody_doubted_cannot_be_changed_by_the_correcting_session(ready: Path) -> None:
    reviewed(ready, doubt("s1"))
    write(ready, roles.CORRECT, corrected("s2", statement("q7", "Another sentence about banks.")))
    assert "Another sentence" not in json.dumps(settled(ready).statements)


def test_what_nobody_of_the_two_sessions_read_is_no_basis_of_a_correction(ready: Path) -> None:
    record = reader.Record(ready)
    record.parts = [p for p in record.parts if not (p[0] in ("reading-1", roles.CORRECT) and p[1] == 4)]
    record.save()
    reviewed(ready, doubt("s1"))
    write(ready, roles.CORRECT, corrected("s1", statement("q1", "A ministry plans a new act.", 4, a.Q_PRESS)))
    assert settled(ready).doubts[0]["outcome"] == doubts.FAILED


def test_the_correcting_session_gets_the_doubt_in_words_the_date_and_the_documents(ready: Path, monkeypatch: pytest.MonkeyPatch,
                                                                                  capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setenv("GITHUB_OUTPUT", str(ready / "output"))
    monkeypatch.setattr(prepare, "now", lambda: NOW)
    reviewed(ready, doubt("s1", "contradicts", "s4"))
    assert session.main(["draft", "correct", str(ready)]) == 0 and session.main(["draft", "reviewer-again", str(ready)]) == 0
    assert (ready / "output").read_text(encoding="utf-8") == "correct=yes\nreviewer_again=no\n"
    assert POWER not in capsys.readouterr().out
    tools = server.Server(ready, roles.CORRECT)
    assert "2026-12-31" in tools.call("read_request", {})["given"] and len(material(ready, roles.CORRECT)["documents"]) == 4
    words = tools.call("read_draft", {})["draft"]
    [entry] = json.loads(server.draft_file(ready, roles.CORRECT).read_text(encoding="utf-8"))["pieces"][0]["statements"]
    assert "another statement of the report says otherwise (s4)" == entry["doubt"] and entry["doubt"] in words
    assert entry["other_statement"] == "The Bank supervises commercial banks."


def test_nothing_doubted_is_no_correction(ready: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GITHUB_OUTPUT", str(ready / "output"))
    reviewed(ready)
    assert session.main(["draft", "correct", str(ready)]) == session.main(["draft", "reviewer-again", str(ready)]) == 0
    assert (ready / "output").read_text(encoding="utf-8") == "correct=no\nreviewer_again=no\n"


# ── what ends the rounds ───────────────────────────────────────────────────────────────────────────────────────────
def test_the_rounds_end_without_a_statement_that_stands(ready: Path, capsys: pytest.CaptureFixture[str]) -> None:
    wrong = statement("q1", "The Bank supervises 4321 banks.")
    write(ready, "reading-1", said(*[wrong] * 15))
    with pytest.raises(check.Refused, match="no_answer"):
        for name in roles.READING[1:]:
            write(ready, name, said())
        rounds.for_the_review(ready)
    assert session.main(["draft", "reviewers", str(ready)]) == 1
    assert "(no_answer)" in capsys.readouterr().out
    assert json.loads((ready / joined.REFUSAL_FILE).read_text(encoding="utf-8")) == {"reason": "no_answer"}
    write(ready, "reading-1", None)
    with pytest.raises(check.Refused, match="no_answer"):
        rounds.for_the_review(ready)


@pytest.mark.parametrize(("name", "code"), [("lead", 1), ("reviewer-1", 0), ("correct", 0), ("reviewer-again", 0), ("editor", 0)])
def test_who_must_answer(tmp_path: Path, name: str, code: int) -> None:
    assert session.main(["keep", name, str(tmp_path), str(tmp_path / "none.json")]) == code


def test_the_article_belongs_to_the_quotation_it_heads(ready: Path) -> None:
    write(ready, "reading-1", said({**statement("q1", POWER, quoted=a.Q_POWER, article="Article 15"),
                                    "quotes": [a.quote(1, a.Q_POWER), a.quote(1, a.Q_LAW)]}))
    [s] = [s for s in rounds.found_so_far(ready).statements if s["session"] == "reading-1"]
    assert [q["in_article"] for q in s["quotes"]] == [True, False] and isinstance(rounds.found_so_far(ready), findings.Found)


def test_every_reason_has_its_words() -> None:
    assert all(form.REVIEW_REASONS[reason]["en"].format(other="s1") for reason in doubts.REASONS) and "missing_topic" not in doubts.REASONS


def test_what_a_session_read_is_laid_together_once(ready: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """S6: it was done again for every doubted statement."""
    found, record, asked = rounds._final(ready)
    laid: list[Any] = []
    build = doubts._read_by
    monkeypatch.setattr(doubts, "_read_by", lambda *given: laid.append(given[1]) or build(*given))
    better = {"corrected": [{"id": s["id"], "statement": statement(s["question"], "The Bank supervises banks.")} for s in found.statements]}
    held, _ = doubts.corrected(found.statements, {s["id"]: doubt(s["id"]) for s in found.statements}, better, record)
    assert len(held) == len(found.statements) and len(laid) == len(set(laid)) == len({s["session"] for s in found.statements}) < len(held)
