"""The topic playbooks (the owner's order of 2026-12-28, points 4 and 5): a file of the repository, and a list the session
`plan` makes. No model, no network."""

from __future__ import annotations

import copy
import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from ingest.research import form, playbooks, skills

FILE = playbooks.FOLDER / "resolution.json"


def written(folder: Path, change: Callable[[dict[str, Any]], object]) -> Path:
    found = json.loads(FILE.read_text(encoding="utf-8"))
    change(found)
    (folder / "resolution.json").write_text(json.dumps(found), encoding="utf-8")
    return folder


def plan_answer(count: int = 12) -> dict[str, Any]:
    return {"questions": [{"title": f"Topic {n}", "ask": f"What does the law say of topic {n}?", "session": f"reading-{n % 6 + 1}",
                           "points": [{"ask": "Who decides?"}, {"ask": "Since when?"}]} for n in range(count)]}


# ── a file ─────────────────────────────────────────────────────────────────────────────────────────────────────────
def test_the_first_playbook_covers_the_owners_list() -> None:
    book = playbooks.load("resolution")
    assert book is not None and (book.topic, book.version, len(book.sha256)) == ("resolution", 1, 64)
    assert [q["id"] for q in book.questions] == [
        "authority", "other-authorities", "triggers", "purposes", "tools", "bridge-bank", "write-down", "safeguards", "stays", "special-manager",
        "appeal", "planning", "mrel", "resolution-fund", "emergency-liquidity", "deposit-insurance", "latest-changes", "cases",
        "international-findings", "plans"]
    assert [q for session in playbooks.SESSIONS for q in book.of(session)] == list(book.questions)
    assert all(skills.load(name) for names in book.methods.values() for name in names)
    assert all(p["ask"].endswith("?") for q in book.questions for p in q["points"])  # questions, not answers


def test_every_file_is_a_topic_of_the_form_and_can_be_read() -> None:
    names = [path.stem for path in playbooks.FOLDER.glob("*")]
    assert names and set(names) <= set(form.SUBJECTS)
    assert all(playbooks.load(name) for name in names)


def test_a_topic_without_a_file_has_none(tmp_path: Path) -> None:
    assert playbooks.load(None) is None
    assert playbooks.load("crypto", tmp_path) is None
    for word in ("../resolution", "Resolution", "", "a topic of my own"):
        with pytest.raises(playbooks.PlaybookError, match="^not a topic of the form$"):
            playbooks.load(word)


def test_line_ends_do_not_change_the_hash(tmp_path: Path) -> None:
    text = FILE.read_bytes().replace(b"\r\n", b"\n")
    (tmp_path / "resolution.json").write_bytes(text.replace(b"\n", b"\r\n"))
    book, same = playbooks.load("resolution"), playbooks.load("resolution", tmp_path)
    assert book is not None and same is not None and book.sha256 == same.sha256


@pytest.mark.parametrize(("change", "said"), [
    (lambda f: f.update(more=1), "a field that is not in the form"),
    (lambda f: f.update(version=0), "too small"),
    (lambda f: f.update(version=True), "not integer"),
    (lambda f: f.update(version="1"), "not integer"),
    (lambda f: f.update(topic="crypto"), "topic is another one"),
    (lambda f: f.update(title="**Bank**"), "title: not plain"),
    (lambda f: f.update(questions=f["questions"][:9]), "number of entries"),
    (lambda f: f.update(questions=f["questions"] * 2), "number of entries"),
    (lambda f: f.update(questions=f["questions"][:16]), "reading-6: no question"),
    (lambda f: f["questions"][3].update(id="authority"), "one question's id twice"),
    (lambda f: f["questions"][3].update(title="resolution authority and its Governance"), "one title twice"),
    (lambda f: f["questions"][3].update(session="reading-7"), "not one of the list"),
    (lambda f: f["questions"][3].update(id="Two words"), "an id of another form"),
    (lambda f: f["questions"][3].update(points=[]), "number of entries"),
    (lambda f: f["questions"][3].update(points=[{"id": f"p{n}", "ask": "Who?"} for n in range(7)]), "number of entries"),
    (lambda f: f["questions"][3].update(points=[{"id": "a", "ask": "Who?"}] * 2), "one point's id twice"),
    (lambda f: f["questions"][3].update(ask="See www.bank.test?"), "not plain text"),
    (lambda f: f["questions"][3].update(ask="Who?\nWhen?"), "not plain text"),
    (lambda f: f["questions"][3].update(ask="Who\u200b?"), "not plain text"),
    (lambda f: f["groups"].reverse(), "not the six sessions"),
    (lambda f: f["groups"][0].update(methods=["poet"]), "a method that is not there"),
    (lambda f: f["groups"][0].update(methods=["../skills/editor"]), "a method that is not there"),
    (lambda f: f["groups"][0].update(methods=["editor", "editor"]), "a method that is not there"),
])
def test_a_file_that_is_not_as_agreed_is_refused(tmp_path: Path, change: Callable[[dict[str, Any]], object], said: str) -> None:
    with pytest.raises(playbooks.PlaybookError) as caught:
        playbooks.load("resolution", written(tmp_path, change))
    assert said in str(caught.value)


@pytest.mark.parametrize("content", [b"", b"[]", b"{", b"\xff", b'{"topic": "resolution", "topic": "resolution"}', b"[" * 100_000],
                         ids=["empty", "a list", "cut", "no text", "one field twice", "nested"])
def test_a_file_that_is_no_playbook_at_all(tmp_path: Path, content: bytes) -> None:
    (tmp_path / "resolution.json").write_bytes(content)
    with pytest.raises(playbooks.PlaybookError):
        playbooks.load("resolution", tmp_path)


# ── a made list ────────────────────────────────────────────────────────────────────────────────────────────────────
def test_code_gives_the_ids_the_methods_and_the_hash() -> None:
    kept = playbooks.made(plan_answer())
    assert [q["id"] for q in kept["questions"]] == [f"q{n}" for n in range(1, 13)]
    assert [p["id"] for p in kept["questions"][11]["points"]] == ["q12-p1", "q12-p2"]
    book = playbooks.read_made(json.loads(json.dumps(kept)))  # as it comes back from the run's result
    assert (book.topic, book.version, book.methods) == (None, None, playbooks.METHODS)
    assert set(book.methods) == set(playbooks.SESSIONS) and all(skills.load(name) for names in book.methods.values() for name in names)
    assert [len(book.of(session)) for session in playbooks.SESSIONS] == [2] * 6
    other = plan_answer()
    other["questions"][0]["points"][0]["ask"] = "Who else decides?"
    assert playbooks.read_made(playbooks.made(other)).sha256 != book.sha256


@pytest.mark.parametrize("change", [
    lambda a: a.update(questions=a["questions"][:9]),
    lambda a: a.update(questions=plan_answer(19)["questions"]),
    lambda a: [q.update(session="reading-1") for q in a["questions"]],
    lambda a: [q.update(session="reading-1") for q in a["questions"][7:10]],  # five for one session
    lambda a: a["questions"][0].update(id="q1"),  # the ids are not the model's
    lambda a: a["questions"][0].update(points=[{"ask": "Who?"}] * 6),
    lambda a: a["questions"][0].update(points=[]),
    lambda a: a["questions"][0].update(ask="<b>SECRET</b>"),
    lambda a: a["questions"][0].update(ask="SECRET at https://secret.test/x"),
    lambda a: a["questions"][0].update(ask="SECRET" * 60),
    lambda a: a["questions"][0].update(title="Topic 1"),
    lambda a: a["questions"][0].update(SECRET=1),
])
def test_an_answer_of_plan_that_is_not_as_agreed_is_refused_without_a_word_of_it(change: Callable[[dict[str, Any]], object]) -> None:
    answer = plan_answer()
    change(answer)
    with pytest.raises(playbooks.PlaybookError) as caught:
        playbooks.made(answer)
    assert not any(word in str(caught.value) for word in ("SECRET", "Topic", "law", "Who"))


@pytest.mark.parametrize("answer", [None, [], "x", {}, {"questions": None}])
def test_no_answer_of_plan(answer: object) -> None:
    with pytest.raises(playbooks.PlaybookError):
        playbooks.made(answer)


@pytest.mark.parametrize("change", [
    lambda f: f["questions"][0].update(id="q2"),
    lambda f: f["questions"][0]["points"].reverse(),
    lambda f: f["questions"].reverse(),
    lambda f: f["questions"][0].update(ask="Look at www.evil.test"),
    lambda f: f.update(methods={}),
])
def test_a_made_list_that_comes_back_is_checked_again(change: Callable[[dict[str, Any]], object]) -> None:
    changed = copy.deepcopy(playbooks.made(plan_answer()))
    change(changed)
    with pytest.raises(playbooks.PlaybookError):
        playbooks.read_made(changed)


def test_the_schema_can_stand_in_the_actions_arguments() -> None:
    assert "'" not in json.dumps(playbooks.SCHEMA)
    assert form.shape_problems(plan_answer(), playbooks.SCHEMA) == []
