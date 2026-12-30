"""The counts over the newest stored Research report (ingest/research/look.py and its workflow; D-757): right numbers, and
never a word of the report in the public log."""

from __future__ import annotations

import re
from typing import Any

import pytest

from ingest.research import doubts, look, prepare
from tests.test_research_workflow import without_comments

WORKFLOW = without_comments(".github/workflows/research-look.yml")
PAGES = ("https://www.fsb.org/page", "https://news.example.com/story", "https://sub.bis.org/register", "https://notbis.org/x")


def statement(number: int, session: str, page: int, text: str, press: bool = True, figure: Any = None, question: str = "q1") -> dict[str, Any]:
    return {"id": f"s{number}", "session": session, "question": question, "text": text, "press": press, "figure": figure,
            "quotes": [{"document": page, "text": "Zebra words"}]}


def stored() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    statements = [
        statement(1, "reading-1", 1, "Zebra: 12 are listed.", figure={"value": "12"}),
        statement(2, "reading-1", 2, "Zebra says so."),
        statement(3, "again-1", 3, "Zebra rules."),
        statement(4, "third", 4, "Zebra adds.", question="q9"),
        statement(5, "reading-2", 1, "Zebra law.", press=False),
    ]
    out = [{"session": "reading-2", "question": "q2", "text": "Zebra: at most 1000 dollars.", "rules": ["numbers", "zebra rule"]}]
    record = {
        "statements": statements, "left_out": out, "refused": ["https://zebra.example/list.xlsx"], "unreadable": ["https://zebra.example/page"],
        "doubts": [{"id": "s8", "session": "reviewer-2", "reason": doubts.REASONS[0], "other": None, "outcome": doubts.NOT_CORRECTED},
                   {"id": "s9", "session": "zebra", "reason": "zebra", "other": None, "outcome": "zebra"},
                   {"id": "s7", "session": "reviewer-1", "reason": "zebra words", "other": None, "outcome": "zebra words"}],
        "plan": {"questions": [{"id": "q1", "figure": "zebra", "main": True}, {"id": "q2", "figure": "zebra", "main": False}, {"id": "q9", "figure": None, "main": True}]},
        "sessions": [{"session": name, "usd": usd} for name, usd in (("lead", 0.2), ("reading-1", 1.96), ("reading-2", None), ("again-1", 1.0), ("third", 0.41))],
    }
    body = {"evidence": {"s2": [{"source": 1}], "s5": [{"source": 2}]}, "sources": [{"n": 1, "address": PAGES[1]}, {"n": 2, "address": PAGES[0]}], "record": record}
    return body, [{"address": address, "title": "Zebra title"} for address in PAGES]


def test_the_counts() -> None:
    said = look.lines(*stored())
    assert said[0] == "passed statements 5, in the text 2, left out by the check 1, doubted 3"
    for line in (
        "reading-1: usd 1.96, passed 2, in the text 1",
        "reading-2: usd unknown, passed 1, in the text 1",
        "third round: questions with a statement that no earlier session answered 1, figures 0",
        f"doubted by reviewer-2: {doubts.REASONS[0]}, not corrected: 1",
        "doubted by reviewer-1: other, other: 1",
        "the numbers of the documents hold: yes",
        "passed statements called press 4, in the text 1; of them on a site the list knows today 2, not in the text 2",
        "figure asked by question 1, main: passed statements 4, with a figure 1, in the text 2, left out 0",
        "figure asked by question 2: passed statements 0, with a figure 0, in the text 0, left out 1; numbers 1",
    ):
        assert line in said
    assert said[-1] == "not readable 1, refused 1; by the address's ending: page 1, xlsx 1"


def test_numbers_that_do_not_hold_are_said() -> None:
    body, documents = stored()
    assert "the numbers of the documents hold: no" in look.lines(body, documents[::-1])


def test_no_word_of_the_report_is_printed() -> None:
    assert not re.search("zebra|example|dollars", "\n".join(look.lines(*stored())), re.IGNORECASE)


@pytest.mark.parametrize("row", [None, ({"form": 2, "zebra": 1}, []), RuntimeError("zebra")])
def test_a_fault_says_none_of_its_words(row: Any, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    asked: list[str] = []

    class Database:
        def __enter__(self) -> Database:
            return self

        def __exit__(self, *_: object) -> None:
            return None

        def execute(self, sql: str) -> Database:
            asked.append(sql)
            return self

        def fetchone(self) -> Any:
            if isinstance(row, Exception):
                raise row
            return row

    monkeypatch.setattr(prepare, "connect", Database)
    assert look.main() == 1
    said = capsys.readouterr().out
    assert said.startswith("look: stopped: ") and said.count("\n") == 1 and "zebra" not in said
    assert asked == [look.SQL_READ_ONLY, look.SQL_NEWEST]


def test_the_workflow_reads_with_one_key_in_one_step_and_takes_no_input() -> None:
    assert re.findall(r"secrets\.\w+", WORKFLOW) == ["secrets.INGEST_DATABASE_URL"] and WORKFLOW.count("env:") == 1
    assert "\non:\n  workflow_dispatch:\n\n" in WORKFLOW and "inputs" not in WORKFLOW and "schedule" not in WORKFLOW
    assert "\npermissions:\n  contents: read\n" in WORKFLOW and WORKFLOW.count("permissions:") == 1
    assert not any(word in WORKFLOW.lower() for word in ("claude", "anthropic", "oauth", "github.token", "artifact"))
    used = re.findall(r"uses: (\S+)", WORKFLOW)
    assert len(used) == 2 and set(used) <= set(re.findall(r"uses: (\S+)", without_comments(".github/workflows/research.yml")))
    shells = re.findall(r"^        run: (.*(?:\n {10}.*)*)", WORKFLOW, re.MULTILINE)
    assert len(shells) == 4 and not any("${{" in shell for shell in shells)
    assert WORKFLOW.index("github.run_attempt != 1") < WORKFLOW.index("runner.debug == '1'") < WORKFLOW.index("uses:")


def test_the_module_only_reads() -> None:
    assert look.SQL_READ_ONLY.endswith("read only")
    assert look.SQL_NEWEST.lstrip().startswith("select") and not re.search(r"\b(?:insert|update|delete)\b", look.SQL_NEWEST)
