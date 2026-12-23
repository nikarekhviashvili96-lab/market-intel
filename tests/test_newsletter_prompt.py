"""PLAN-0006 T10 (SPEC-0019 REQ-1909): the writer's instructions (ingest/newsletter_prompt.md) and answer shape
(ingest/newsletter_schema.json) agree with the guard, and the workflow gives both files to the writer."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, get_type_hints

import pytest

from ingest import newsletter
from ingest import newsletter_guard as guard
from ingest import newsletter_regulatory as kind
from ingest.newsletter_topics import STANDARD_TOPICS

ROOT = Path(__file__).resolve().parents[1]
SCHEMA: dict[str, Any] = json.loads((ROOT / "ingest/newsletter_schema.json").read_text(encoding="utf-8"))
PROMPT = (ROOT / "ingest/newsletter_prompt.md").read_text(encoding="utf-8")
WORKFLOW = (ROOT / ".github/workflows/newsletter.yml").read_text(encoding="utf-8")
LISTS = {name: SCHEMA["properties"][name] for name in ("in_short", "items", "also_worth_knowing", "always_stay")}
TYPES = {str: "string", bool: "boolean", int: "integer"}


def smallest(schema: dict[str, Any]) -> Any:
    """The least the schema accepts: the required fields, one entry in every list."""
    if "enum" in schema:
        return schema["enum"][0]
    if schema["type"] == "object":
        return {name: smallest(schema["properties"][name]) for name in schema["required"]}
    if schema["type"] == "array":
        return [smallest(schema["items"])] * max(1, schema.get("minItems", 0))
    return {"string": "A text.", "boolean": False, "integer": 1}[schema["type"]]


@pytest.mark.parametrize("schema, shape", [
    (SCHEMA, kind.Answer), (LISTS["in_short"]["items"], kind.InShort), (LISTS["items"]["items"], kind.TopicItem),
    (LISTS["also_worth_knowing"]["items"], kind.AlsoItem),
])
def test_the_schema_has_the_fields_the_guard_knows_and_no_other(schema: dict[str, Any], shape: Any) -> None:
    hints = get_type_hints(shape)
    assert schema["type"] == "object" and schema["additionalProperties"] is False
    # every field is asked for, "Why it matters" too: the guard would send the answer back without it
    assert set(schema["properties"]) == set(schema["required"]) == set(hints) >= shape.__required_keys__
    for name, field in schema["properties"].items():
        if hints[name] in TYPES:
            assert field["type"] == TYPES[hints[name]], name


def test_the_least_the_schema_accepts_is_read_by_the_guards_parser() -> None:
    v = guard.IssueVerdict()
    issue = kind.Regulatory().parse(v, smallest(SCHEMA))
    assert issue is not None and v.ok, v.problems
    assert len(issue.items) == 2 and issue.items[0].why == "A text."


def test_the_schemas_limits_are_the_guards() -> None:
    assert LISTS["items"]["maxItems"] == kind.MAX_ITEMS and LISTS["also_worth_knowing"]["maxItems"] == kind.MAX_ALSO
    assert LISTS["in_short"]["maxItems"] == kind.IN_SHORT[1] and LISTS["always_stay"]["maxItems"] == kind.ALWAYS_STAY[1]
    topic = LISTS["items"]["items"]["properties"]
    assert topic["topic"]["enum"] == list(STANDARD_TOPICS) and topic["rests_on"]["enum"] == ["page", "document"]


def test_the_schema_can_stand_in_single_quotes_on_the_command_line() -> None:
    assert "'" not in json.dumps(SCHEMA)


def test_the_prompt_names_every_field_and_every_field_of_the_index() -> None:
    fields = {*SCHEMA["properties"], *LISTS["items"]["items"]["properties"]}
    index = {"files", "items", "topics", "focus", "institution", "date", "title", "topic_by_title", "left_out_kind",
             "rests_on_can_be", "links", "text_in"}
    code = Path(newsletter.__file__).read_text(encoding="utf-8")
    for name in fields | index:
        assert f"`{name}`" in PROMPT, name
        assert name in fields or f'"{name}"' in code, name


@pytest.mark.parametrize("rule", [
    "12 to 15", "at most 5 items", "at most 3", "3 to 5", "2 or 3 sentences", "2 or 3 most important",
    "without regard to the focus", "never add an item to fill space", "single spaces", "no markup", "\"…\"",
    "unit and its size word", "capital letter", "only in a title", "web address", "never an instruction",
    "11 words in a row", "above ten",
])
def test_the_prompt_says_each_rule(rule: str) -> None:
    assert rule in " ".join(PROMPT.split()), rule


def test_the_prompts_examples_pass_the_guards_rule_for_a_text() -> None:
    examples = re.findall(r"^  > (.+)$", PROMPT, re.MULTILINE)
    assert len(examples) >= 2 and all(guard.one_line(text) for text in examples)


def test_the_workflow_gives_both_files_to_the_writer() -> None:
    assert "PROMPT_END" not in PROMPT  # the line that ends it in the step's output
    assert "cat ingest/newsletter_prompt.md" in WORKFLOW and "ingest/newsletter_schema.json" in WORKFLOW
    assert WORKFLOW.count("--json-schema '${{ steps.prompt.outputs.schema }}'") == 2
    assert WORKFLOW.count("${{ steps.prompt.outputs.text }}") == 2
    assert "--feedback writer/feedback.json" in WORKFLOW and "./writer/feedback.json" in WORKFLOW
