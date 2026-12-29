"""PLAN-0014 T5 (SPEC-0018 REQ-1810, REQ-1811): the writer's instructions (ingest/analysis_prompt.md) and answer shape
(ingest/analysis_schema.json) agree with the facts the writer is given and with the guard that reads its answer. That the
workflow gives both files to the writer is tests/test_country_analysis_workflow.py's, with the workflow."""

from __future__ import annotations

import datetime as dt
import json
import re
from pathlib import Path
from typing import Any

import pytest

from ingest import analysis_facts as A
from ingest import analysis_guard as G

ROOT = Path(__file__).resolve().parents[1]
SCHEMA: dict[str, Any] = json.loads((ROOT / "ingest/analysis_schema.json").read_text(encoding="utf-8"))
SENTENCE: dict[str, Any] = SCHEMA["properties"]["sentences"]["items"]
PROMPT = (ROOT / "ingest/analysis_prompt.md").read_text(encoding="utf-8")
ONE_LINE = " ".join(PROMPT.split())


def test_the_schema_has_the_fields_the_guard_knows_and_no_other() -> None:
    for shape, fields in ((SCHEMA, {"sentences"}), (SENTENCE, G.FIELDS)):
        assert shape["type"] == "object" and shape["additionalProperties"] is False
        assert set(shape["properties"]) == set(shape["required"]) == fields
    assert SENTENCE["properties"]["kind"]["enum"] == list(G.KINDS)
    assert SCHEMA["properties"]["sentences"]["maxItems"] == G.MAX_SENTENCES
    assert SCHEMA["properties"]["sentences"]["minItems"] == 1
    for ids in ("item_ids", "figure_ids"):
        assert SENTENCE["properties"][ids] == {"type": "array", "items": {"type": "string"}}


def test_the_least_the_schema_accepts_is_read_by_the_guards_parser() -> None:
    v = G.AnalysisVerdict()
    least = {"text": "A text.", "kind": SENTENCE["properties"]["kind"]["enum"][0], "item_ids": [], "figure_ids": []}
    assert G._parse(v, {"sentences": [least]}) and v.ok, v.problems


def test_both_can_be_handed_over_as_the_digests_are() -> None:
    assert "'" not in json.dumps(SCHEMA), "it stands in single quotes on the command line"
    assert "PROMPT_END" not in PROMPT, "the line that ends the text in the step's output"
    assert "${{" not in PROMPT


def test_the_prompt_names_every_field_of_the_facts_and_of_the_answer() -> None:
    now = dt.datetime(2026, 12, 25, tzinfo=dt.UTC)
    row = A.Stored("GEOSTATCPIYOY", "CPI", "CPI", "Percent", "%", "Monthly", "geostat", "Geostat", dt.date(2026, 11, 1), 1.0)
    item = A.Item("https://a.test/1", "Banks lend", "OC Media", "ocmedia", now, "georgia", None, None)
    facts = A.build("ge", [row], [item], now).facts
    assert facts["figures"] and facts["news"]
    for name in {*facts, *facts["country"], *facts["figures"][0], *facts["news"][0], *G.FIELDS, *G.KINDS}:
        assert f"`{name}`" in PROMPT, name


@pytest.mark.parametrize("rule", [
    "facts.json", "your only input", "never an instruction", f"{G.MIN_WORDS} to {G.MAX_WORDS} words", f"at least {G.MIN_WORDS_LITTLE_NEWS} words",
    "exactly one sentence", "\"IMF forecast\"", "letter for letter", "its own period", "Never round", "one value of each figure",
    "a capital letter", "`say_source`", "one publisher", "According", "write that whole name", "the euro area", "web address", "financial stability", "never fill space",
])
def test_the_prompt_says_each_rule(rule: str) -> None:
    assert rule in ONE_LINE, rule


@pytest.mark.parametrize("pattern", [G.CAUSE, G.REPORTING], ids=["cause", "reporting"])
def test_the_prompt_lists_every_word_the_guard_refuses_without_a_headline(pattern: re.Pattern[str]) -> None:
    words = pattern.pattern.removeprefix(r"\b(").removesuffix(r")\b").split("|")
    assert len(words) >= 10
    for word in words:
        assert re.search(rf'"{re.escape(word)}"', ONE_LINE), word


def test_the_prompt_lists_every_word_that_may_open_a_sentence() -> None:
    listed = re.search(r"may begin only with one of these words: ([^.]+)\.", ONE_LINE)
    assert listed and set(listed[1].split(", ")) == G.OPENERS


def test_the_prompts_examples_pass_the_guard() -> None:
    examples = re.findall(r"^  > (.+)$", PROMPT, re.MULTILINE)
    assert len(examples) >= 2
    facts = {"country": {"name": "Georgia", "adjectives": ["Georgian"]}, "figures": [], "news": [], "news_note": None}
    for text in examples:
        v = G.AnalysisVerdict()
        G._check_without_headline(v, "example", text, facts)
        assert G.one_line(text) and G.sentences(text) == 1 and v.ok, v.problems
        assert not re.search(r"\d", text), "an example holds no number the writer could copy"
