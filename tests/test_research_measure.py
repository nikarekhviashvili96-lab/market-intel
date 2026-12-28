"""How many of the owner's own questions a plan has (his order of 2026-12-28): the session answers with ids, code counts.
No model."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from ingest.research import form, joined, measure, plan, prepare, roles, rounds, server, session, skills
from tests.test_research_plan import answer, later
from tests.test_research_rounds import REQUEST, folder, write  # noqa: F401 — `folder` is a fixture

LIST = {"topic": "resolution", "title": "T", "questions": [
    {"id": "authority", "title": "A", "ask": "Which body?", "points": [{"id": "law", "ask": "Which law?"}, {"id": "head", "ask": "Who heads it?"}]},
    {"id": "fund", "title": "F", "ask": "Who pays?", "points": [{"id": "size", "ask": "How much?"}]}]}
IDS = ["authority", "authority/law", "authority/head", "fund", "fund/size"]


def found(**by: str | None) -> dict[str, Any]:
    return {"found": [{"id": name.replace("__", "/"), "by": q} for name, q in by.items()]}


@pytest.fixture
def ready(folder: Path) -> Path:  # noqa: F811
    (folder / "list.json").write_text(json.dumps(LIST), encoding="utf-8")
    (folder / server.REQUEST).write_text(json.dumps({**REQUEST, "topic": "resolution", "own_topic": None}), encoding="utf-8")
    return folder


def test_code_counts_what_the_session_found() -> None:
    made = plan.more(plan.first(answer()), later(40))
    said = found(authority="q1", authority__law="q19", fund=None, fund__size="q99", other="q1")
    assert measure.count(IDS, said, made) == {
        "questions": 2, "questions_found": 1, "points": 3, "points_found": 1, "questions_found_in_the_first_round": 1, "points_found_in_the_first_round": 0,
        "missing": ["authority/head", "fund", "fund/size"]}


@pytest.mark.parametrize("said", [None, {}, "SECRET", {"found": [{"id": "authority"}]}])
def test_without_a_usable_answer_it_was_not_measured(said: Any) -> None:
    assert measure.count(IDS, said, plan.first(answer())) is None
    assert measure.count([], found(), plan.first(answer())) is None


def asked(folder: Path, request: dict[str, Any]) -> dict[str, Any]:  # noqa: F811
    """What the measuring session is handed for this request."""
    (folder / server.REQUEST).write_text(json.dumps(request), encoding="utf-8")
    assert session.main(["measure-draft", str(folder), str(folder / "list.json")]) == 0
    draft = server.Server(folder, roles.MEASURE).call("read_draft", {})["draft"]
    assert draft.startswith(server.DRAFT_DATA)
    return json.loads(draft.split("\n")[2])


def test_only_the_probes_own_request_prints_the_counts(ready: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    """S1: a probe of a saved request printed what its topic is."""
    asked(ready, prepare.PROBE_REQUEST)
    write(ready, roles.MEASURE, found(authority="q1"), 0.05)
    monkeypatch.setenv("RESEARCH_MODE", "probe")
    capsys.readouterr()
    assert session.main(["measured", str(ready)]) == 0
    assert capsys.readouterr().out == ("NOTE measure: questions found 1 of 2, points found 0 of 3\n"
                                       "NOTE measure: not found: authority/law, authority/head, fund, fund/size\n")
    assert measure.checked(json.loads((ready / measure.OUTCOME).read_text(encoding="utf-8")))["usd"] == 0.05  # type: ignore[index]
    for mode, request in (("probe", {**prepare.PROBE_REQUEST, "id": "x"}), ("overview", prepare.PROBE_REQUEST), ("probe", REQUEST)):
        monkeypatch.setenv("RESEARCH_MODE", mode)
        (ready / server.REQUEST).write_text(json.dumps(request), encoding="utf-8")
        assert session.main(["measured", str(ready)]) == 0
        assert capsys.readouterr().out == "research: the measure is done\n"


def test_every_topic_gives_the_measuring_session_the_same_work(ready: Path, capsys: pytest.CaptureFixture[str]) -> None:
    """S2: with empty lists for every other topic the length of the step, which is public, told the topic."""
    saved = {**REQUEST, "topic": "resolution", "own_topic": None}
    of_the_list = asked(ready, saved)
    of_another = asked(ready, REQUEST)
    assert of_the_list == of_another and [entry["id"] for entry in of_another["list"]] == IDS and len(of_another["plan"]) == 18
    said_, kept_ = [], []
    for request in (saved, REQUEST):
        asked(ready, request)
        write(ready, roles.MEASURE, found(authority="q1"), 0.05)
        capsys.readouterr()
        assert session.main(["measured", str(ready)]) == 0
        said_.append(capsys.readouterr().out)
        kept_.append((ready / measure.OUTCOME).exists())
        (ready / measure.OUTCOME).unlink(missing_ok=True)
    assert said_[0] == said_[1] and kept_ == [True, False]  # the answer for another topic is thrown away


def test_the_session_must_answer_every_entry_of_the_owners_list() -> None:
    entries = measure.entries(json.loads((Path(__file__).parent / "research_measure" / "bank-resolution.json").read_text(encoding="utf-8")))
    assert len(entries) == measure.ENTRIES == len({entry["id"] for entry in entries})
    whole = {"found": [{"id": entry["id"], "by": None} for entry in entries]}
    assert not form.shape_problems(whole, measure.SCHEMA) and form.shape_problems({"found": whole["found"][1:]}, measure.SCHEMA)
    assert "every entry" in form.task(roles.MEASURE)


def test_the_measure_never_harms_a_report(ready: Path) -> None:
    """Its session may fail or reach the plan's limit when the report is written already."""
    execution = ready / "execution.json"
    execution.write_text(json.dumps([{"type": "result", "is_error": True, "result": "Claude usage limit reached"}]), encoding="utf-8")
    assert session.main(["keep", roles.MEASURE, str(ready), str(execution)]) == 0
    write(ready, roles.EDITOR, {"SECRET": 1})
    result = joined.join(ready, REQUEST, "77")
    assert result["reason"] is None and result["measure"] is None and roles.MEASURE not in result["answers"]


GOOD = {"questions": 20, "questions_found": 17, "points": 70, "points_found": 51, "questions_found_in_the_first_round": 15,
        "points_found_in_the_first_round": 40, "missing": ["fund/size"], "usd": None}


@pytest.mark.parametrize("change", [{"questions": "SECRET"}, {"questions": -1}, {"questions": True}, {"points": 201}, {"missing": ["<b>"]}, {"missing": "x"},
                                    {"usd": "1"}, {"more": 1}])
def test_only_counts_and_ids_are_stored(change: dict[str, Any]) -> None:
    assert measure.checked(GOOD) == GOOD and measure.checked(None) is None
    with pytest.raises(ValueError):
        measure.checked({**GOOD, **change})
    with pytest.raises(ValueError):
        measure.checked([])


def test_the_measuring_session_has_its_task_and_no_method() -> None:
    assert skills.compose(roles.MEASURE) == form.task(roles.MEASURE) + "\n" and "`list`" in skills.compose(roles.MEASURE)
    assert session.allowed_tools(roles.MEASURE) == {"mcp__reader__read_draft"} and roles.MEASURE not in roles.ALL
    assert "measure" not in json.dumps(sorted(rounds.schema(roles.EDITOR)))
