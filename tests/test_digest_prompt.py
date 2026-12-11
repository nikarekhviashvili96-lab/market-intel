"""The writer's instructions (ingest/digest_prompt.md) and answer shape (ingest/digest_schema.json) agree with the guard:
every block the guard checks is required by the schema and named in the prompt, and the workflow reads both files."""

from __future__ import annotations

import json
from pathlib import Path

from ingest import digest_guard as G
from tests.test_digest_guard import GOOD

ROOT = Path(__file__).resolve().parents[1]


def test_the_schema_requires_what_the_guard_checks() -> None:
    schema = json.loads((ROOT / "ingest/digest_schema.json").read_text(encoding="utf-8"))
    assert set(schema["required"]) == set(GOOD) == {"headline", "sections", "watch_next", "market_read", "full",
                                                    "sentiment"}
    assert set(schema["properties"]["sections"]["required"]) == set(G.SECTIONS)
    assert set(schema["properties"]["full"]["required"]) == {"sections", "our_read", "risks"}
    assert "'" not in json.dumps(schema)  # it is passed inside single quotes on the command line


def test_the_prompt_names_every_block_and_the_workflow_reads_both_files() -> None:
    prompt = (ROOT / "ingest/digest_prompt.md").read_text(encoding="utf-8")
    for name in ("headline", "watch_next", "market_read", "full.sections", "full.our_read", "full.risks", "sentiment"):
        assert name in prompt, name
    workflow = (ROOT / ".github/workflows/digest.yml").read_text(encoding="utf-8")
    assert "ingest/digest_prompt.md" in workflow and "ingest/digest_schema.json" in workflow
    assert "--feedback feedback.json" in workflow and "Read(./feedback.json)" in workflow
