"""PLAN-0016 T11 (REQ-2504): each standard's checked list of requirements, as a Comparison would read it. No network: that a
list agrees with its primary document was checked by reading, and docs/domain/research-standards.md says how and when."""

from __future__ import annotations

import datetime as dt
import json
import re
from pathlib import Path
from typing import Any

import pytest

from ingest.research import check, form, prepare, text

ROOT = Path(__file__).parents[1]
DOMAIN = (ROOT / "docs/domain/research-standards.md").read_text(encoding="utf-8")
COUNTS = {"brrd": 24, "fsb-key-attributes": 12, "basel-core-principles": 29, "iadi-core-principles": 18}
WITHOUT = sorted(set(form.STANDARDS) - set(COUNTS) - {check.GOOD_PRACTICE})


def whole(standard: str) -> dict[str, Any]:
    return json.loads((prepare.STANDARDS / f"{standard}.json").read_text(encoding="utf-8"))


def test_every_file_is_a_known_standard_with_a_count_here():
    assert {file.name for file in prepare.STANDARDS.iterdir()} == {f"{name}.json" for name in COUNTS}
    assert set(COUNTS) <= set(form.STANDARDS) - {check.GOOD_PRACTICE}


@pytest.mark.parametrize("standard", COUNTS)
def test_a_list_has_its_count_and_the_shape_of_a_comparison(standard: str):
    rows = prepare.requirements(standard)
    assert len(rows) == COUNTS[standard]
    assert len({row["id"] for row in rows}) == len({row["title"].casefold() for row in rows}) == len(rows)
    for number, row in enumerate(rows, 1):
        assert set(row) == {"id", "title"}
        assert re.fullmatch(rf"[A-Za-z]+-?{number}", row["id"]), row  # in the standard's own order, none left out
        assert len(row["id"]) <= 20 and 0 < len(row["title"]) <= 200  # the limits of a statement's fields (form)
        assert row["title"] == " ".join(row["title"].split())
        assert text.is_plain(row["id"]) and text.is_plain(row["title"]), row


@pytest.mark.parametrize("standard", COUNTS)
def test_a_list_names_its_source_version_and_day_as_the_domain_note_does(standard: str):
    file = whole(standard)
    assert set(file) == {"standard", "source", "version", "read", "requirements"}
    assert file["standard"] == standard
    assert file["source"].startswith("https://") and file["version"]
    assert dt.date.fromisoformat(file["read"]) >= dt.date(2026, 12, 28)
    line = next(x for x in DOMAIN.splitlines() if x.startswith(f"| `{standard}` |"))
    for value in (file["source"], file["version"], file["read"], f"**{COUNTS[standard]}**"):
        assert value in line, value


def test_the_brrd_list_is_the_table_shown_to_the_owner():
    """Number, title and articles of each group stand in the note as in the file; every article named once."""
    named: list[str] = []
    for number, row in enumerate(prepare.requirements("brrd"), 1):
        title, articles = re.fullmatch(r"(.+) \((Articles? .+)\)", row["title"]).groups()
        assert f"| {number} | {title} | {articles.split(' ', 1)[1]}" in DOMAIN
        for first, last in re.findall(r"(\d+)[a-z]?(?: to (\d+)[a-z]?)?", articles):
            named += [str(n) for n in range(int(first), int(last or first) + 1)]
    numbers = {int(n) for n in named}
    assert numbers == {*range(3, 115), 128}  # 1, 2, 115 to 127 and 129 to 132 ask nothing of a country's law by topic


@pytest.mark.parametrize("standard", [*WITHOUT, "other", "../brrd", "BRRD", ""])
def test_a_standard_without_a_file_still_stops(standard: str):
    with pytest.raises(prepare.Stop):
        prepare.requirements(standard)


def test_a_list_alone_offers_no_comparison():
    """The files switch nothing on: the workflow and the site's route take an Overview only until T12."""
    workflow = (ROOT / ".github/workflows/research.yml").read_text(encoding="utf-8")
    assert "options: [probe, overview]" in workflow and "mode_form='^(probe|overview)$'" in workflow
    assert 'if (asked.mode !== "overview") return' in (ROOT / "web/lib/research-request.ts").read_text(encoding="utf-8")
