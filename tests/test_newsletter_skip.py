"""PLAN-0007 T2 (SPEC-0022 REQ-2203, REQ-2204; AC-2204, AC-2205): which items of a period the job leaves out because an
earlier issue already had them. The same fixture and the same expected links as the site's own test,
web/tests/newsletter-new-items.test.ts. The two statements on the real tables: tests/db/test_newsletter_store.py."""

from __future__ import annotations

import datetime as dt
import json
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest

from ingest import newsletter
from ingest.newsletter import Request
from ingest.newsletter_select import select
from ingest.newsletter_terms import may_give_to_writer
from ingest.newsletter_topics import RadarItem

FIXTURE: dict[str, Any] = json.loads(
    (Path(__file__).with_name("fixtures") / "newsletter_new_items.json").read_text(encoding="utf-8"))
moment = dt.datetime.fromisoformat


class Tables:
    """Answers the job's reads from the fixture, as the database would."""

    def __init__(self, fixture: dict[str, Any] = FIXTURE) -> None:
        self.fixture, self.asked, self._rows = fixture, [], []

    def execute(self, sql: str, params: tuple[Any, ...]) -> Tables:
        self.asked.append(sql)
        issues = {i["id"]: i for i in self.fixture["issues"]}
        good = {n for n, i in issues.items() if (i["kind"], i["status"]) == (params[0], "ok")}
        items = [(i, moment(i["published_at"]), moment(i["stored_at"])) for i in self.fixture["items"]]
        if sql == newsletter.SQL_ITEMS:
            self._rows = [(i["source_id"], i["source_id"].upper(), "report", i["title"], i["link"], at)
                          for i, at, _ in items if params[0] <= at < params[1]]
        elif sql == newsletter.SQL_GOOD_ISSUES:
            self._rows = [(dt.date.fromisoformat(i["start"]), dt.date.fromisoformat(i["end"]), moment(i["asked_at"]))
                          for n, i in issues.items() if n in good]
        elif sql == newsletter.SQL_STORED:
            used = {s["link"] for s in self.fixture["summarised"] if s["issue"] in good}
            self._rows = [(i["source_id"], i["title"], i["link"], at, stored, i["link"] in used)
                          for i, at, stored in items if params[1] <= at < params[2]]
        else:
            raise AssertionError("an unknown statement")
        return self

    def fetchall(self) -> list[Any]:
        return self._rows


def request(period: dict[str, Any], *, skip: bool = True, origin: str = "generated") -> Request:
    start, end = (dt.date.fromisoformat(period[name]) for name in ("start", "end"))
    return Request("", "regulatory", origin, start, end, skip=skip)


def links(items: list[RadarItem]) -> list[str]:
    return sorted(i.link for i in items)


@pytest.mark.parametrize("period", FIXTURE["periods"], ids=lambda p: f"{p['start']} to {p['end']}")
def test_the_new_items_of_a_period(period: dict[str, Any]) -> None:
    tables, asked = Tables(), request(period)
    items = newsletter.load_items(tables, asked)
    assert len(items) == period["items"]
    new, left_out = newsletter.leave_out(tables, asked, items)
    assert (links(new), left_out) == (period["new"], period["left_out"])
    chosen = select(new, may_give_to_writer)
    assert {link for c in (*chosen.candidates, *chosen.withheld) for link in c.links} == set(period["new"])


@pytest.mark.parametrize("period", FIXTURE["periods"], ids=lambda p: f"{p['start']} to {p['end']}")
@pytest.mark.parametrize("how", [{"skip": False}, {"skip": True, "origin": "scheduled"}],
                         ids=["tick off", "a scheduled run never skips"])
def test_without_the_skip_the_list_is_todays_and_no_earlier_issue_is_read(
        period: dict[str, Any], how: dict[str, Any]) -> None:
    tables, asked = Tables(), request(period, **how)
    items = newsletter.load_items(tables, asked)
    assert newsletter.leave_out(tables, asked, items) == (items, 0)
    assert tables.asked == [newsletter.SQL_ITEMS]


def test_an_item_stored_between_the_two_reads_is_new() -> None:
    """The feeds write while the job reads: an item the second read did not see cannot have been had."""
    asked = request(FIXTURE["periods"][1])
    late = replace(newsletter.load_items(Tables(), asked)[0], link="https://www.fsb.org/just-now", title="Just now")
    new, _ = newsletter.leave_out(Tables(), asked, [late])
    assert new == [late]


def test_an_item_stored_at_the_very_moment_an_issue_was_asked_for_is_new() -> None:
    fixture = {**FIXTURE, "summarised": [], "items": [
        {**FIXTURE["items"][0], "stored_at": stored, "link": f"https://www.eba.europa.eu/{n}", "title": f"Title {n}"}
        for n, stored in enumerate(("2027-01-10T09:59:59.999999+00:00", "2027-01-10T10:00:00+00:00"))]}
    asked = request(FIXTURE["periods"][1])
    tables = Tables(fixture)
    new, left_out = newsletter.leave_out(tables, asked, newsletter.load_items(tables, asked))
    assert (links(new), left_out) == (["https://www.eba.europa.eu/1"], 1)


@pytest.mark.parametrize("days, copy", [(30, True), (31, False)])
def test_the_look_back_for_a_copy_ends_30_days_before_the_period(days: int, copy: bool) -> None:
    asked = request(FIXTURE["periods"][0])
    original = dt.datetime.combine(asked.start - dt.timedelta(days=days), dt.time(8), dt.UTC).isoformat()
    first = {**FIXTURE["items"][0], "published_at": original, "stored_at": original}
    again = {**first, "link": "https://www.eba.europa.eu/again", "published_at": "2027-01-12T08:00:00+00:00",
             "stored_at": "2027-01-12T08:00:00+00:00"}
    tables = Tables({**FIXTURE, "items": [first, again]})
    _, left_out = newsletter.leave_out(tables, asked, newsletter.load_items(tables, asked))
    assert left_out == int(copy)
