"""PLAN-0007 T2 (SPEC-0022 REQ-2204): the automatic monthly issue is what it was before "Skip what I already have" was
built. tests/fixtures/newsletter_scheduled_before.json is what a scheduled run did with the code of before that plan
(recorded at the commit that adds this file, with ingest/ untouched): every statement with its values, the shortlist,
the writer's files, the public log and the stored issue. A scheduled run of today must do the same, letter by letter.

A later change that means to alter the monthly issue records the file anew and says so; no other change may."""

from __future__ import annotations

import datetime as dt
import json
import uuid
from contextlib import nullcontext
from dataclasses import asdict, replace
from pathlib import Path
from typing import Any

import pytest

from ingest import newsletter
from tests import newsletter_run as fixture
from tests.newsletter_run import ITEMS, answer
from tests.test_newsletter_run import Database, Steps

BEFORE = Path(__file__).with_name("fixtures") / "newsletter_scheduled_before.json"


def _at(day: int, hour: int = 8) -> dt.datetime:
    return dt.datetime(2024, 2, day, hour, tzinfo=dt.UTC)


# The month's items: the four of the shared run, a title stored a second time, a source that
# may not be summarised, the month's first and last second — and one item a second outside each end.
MONTH = [
    *(replace(item, published_at=_at(5 + n)) for n, item in enumerate(ITEMS)),
    replace(ITEMS[0], link="https://www.eba.europa.eu/again", published_at=_at(20)),
    replace(ITEMS[3], link="https://www.finma.ch/first", title="Guidance on Amber capital", published_at=_at(1, 0)),
    replace(ITEMS[3], link="https://www.finma.ch/last", title="Report on Birch liquidity",
            published_at=dt.datetime(2024, 2, 29, 23, 59, 59, tzinfo=dt.UTC)),
    replace(ITEMS[3], link="https://www.finma.ch/early", title="Report on Cedar stress tests",
            published_at=dt.datetime(2024, 1, 31, 23, 59, 59, tzinfo=dt.UTC)),
    replace(ITEMS[3], link="https://www.finma.ch/late", title="Report on Dahlia supervision",
            published_at=dt.datetime(2024, 3, 1, tzinfo=dt.UTC)),
]


class Recorded(Database):
    """Keeps every statement in its order; one it does not know fails the run (tests/test_newsletter_run.py)."""

    def __init__(self) -> None:
        super().__init__()
        self.items = MONTH
        self.said: list[Any] = []

    def execute(self, sql: str, params: tuple[Any, ...]) -> Database:
        values = [None if sql == newsletter.SQL_SOURCE and n == 7 else value for n, value in enumerate(params)]  # read_at
        self.said.append([sql, values])
        return super().execute(sql, params)


def record(tmp: Path, monkeypatch: pytest.MonkeyPatch, capfd: pytest.CaptureFixture[str]) -> Any:
    """Both steps of one scheduled run for February 2024, as plain JSON."""
    fixture.give_inputs(monkeypatch, origin="scheduled", period="2024-02")
    asked = fixture.answer_the_web(monkeypatch)
    monkeypatch.delenv("GITHUB_OUTPUT", raising=False)
    db, steps = Recorded(), Steps(tmp)
    monkeypatch.setattr(newsletter, "_connect", lambda: nullcontext(db))
    ended = [steps.prepare()]
    writer = {p.name: p.read_text(encoding="utf-8") for p in sorted(steps.folder.iterdir())}
    run = newsletter.load_state(steps.state)
    ended.append(steps.guard(answer()))
    found = {
        "ended": ended, "asked": sorted(asked), "statements": db.said, "writer_files": writer,
        "period": [run.request.start, run.request.end], "radar_items": run.items, "selection": asdict(run.selection),
        "issues": db.issues, "log": "".join(capfd.readouterr()),
    }
    return json.loads(json.dumps(found, default=lambda v: str(v) if isinstance(v, uuid.UUID) else v.isoformat()))


def test_a_scheduled_run_is_the_same_as_before(tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
                                               capfd: pytest.CaptureFixture[str]) -> None:
    before = json.loads(BEFORE.read_text(encoding="utf-8"))
    now = record(tmp_path, monkeypatch, capfd)
    assert now["ended"] == [0, 0] and now["radar_items"] == 7
    for part in before:  # part by part, so that a failure names the part
        assert now[part] == before[part], part
    assert set(now) == set(before)
