"""The daily check (the owner's order of 2026-12-31, D-758 A6; PLAN-0017): which reports the SEC's record of a company names that its stored
reading does not rest on yet. Only code decides, by the SEC's own number of each report; nothing is asked and nothing is stored here.

Where it cannot be told whether a report was read, it counts as new: a reading too many adds no row but its own, a missed one is a wrong page.
The names of the fields in the record are from memory, as in ingest/companies/sec.py.
"""

from __future__ import annotations

import datetime as dt
from collections.abc import Collection, Sequence
from dataclasses import dataclass
from typing import Any

from ingest.companies import sec
from ingest.companies.figures import FOREIGN_FORMS, FORMS
from ingest.companies.prove import NUMBER, day

NOTHING_NEW, NEW_READ, NOT_THERE = "nothing new", "new report read", "figures not there yet"  # as the table report_checks keeps them
# A report that came after a newer one of its kind was read (its figures were late) is still looked for this long
STILL_AWAITED = dt.timedelta(days=30)


@dataclass(frozen=True)
class Report:
    number: str
    form: str
    filed: dt.date

    @property
    def kind(self) -> str:
        return FORMS[self.form][0] if self.form in FORMS else "annual"


@dataclass(frozen=True)
class Watch:
    """What one check found: the record itself, so that it is asked for once, its newest report, and the ones not read yet, newest first."""

    about: Any
    newest: Report
    new: tuple[Report, ...]

    def row(self, outcome: str, read: Sequence[Report] = ()) -> dict[str, Any]:
        """The row of the check. What is new and was not read waits; the newest of those is named."""
        waits = next((report for report in self.new if report not in read), None)
        return {"outcome": outcome, "newest_id": self.newest.number, "newest_form": self.newest.form, "newest_filed": self.newest.filed,
                "waiting_id": waits and waits.number, "waiting_form": waits and waits.form, "waiting_filed": waits and waits.filed,
                "read_ids": [report.number for report in read]}


def reports(about: Any, first: dt.date, last: dt.date) -> list[Report]:
    """The annual and quarterly reports of the record filed from `first` to `last`, amendments too, the newest first. One that cannot be
    read makes the whole record unusable: it could be the new one."""
    try:
        recent = about["filings"]["recent"]
        rows = [row for row in zip(recent["form"], recent["filingDate"], recent["accessionNumber"], strict=True) if row[0] in FORMS or row[0] in FOREIGN_FORMS]
    except (KeyError, TypeError, ValueError):
        raise sec.NotRead("the company's record lists its reports in another shape than the one expected") from None
    found = []
    for form, filed, number in rows:
        when = day(filed)
        if when is None or not isinstance(number, str) or not NUMBER.fullmatch(number):
            raise sec.NotRead("the company's record names a report without a day or a number in the shape expected")
        if first <= when <= last:
            found.append(Report(number, form, when))
    return sorted(found, key=lambda report: (report.filed, report.number), reverse=True)


def unread(found: Sequence[Report], read: Collection[str], today: dt.date) -> tuple[Report, ...]:
    """Of these reports, the newest first, those no reading rests on. Of each kind (annual, quarterly): every one filed since the newest that
    was read, or in the last days; when none of them was read, the newest. Older ones that never came into the figures are let be."""
    new = []
    for kind in ("annual", "quarterly"):
        of = [report for report in found if report.kind == kind]
        since = max((report.filed for report in of if report.number in read), default=of[0].filed if of else today)
        new += [report for report in of if report.number not in read and report.filed >= min(since, today - STILL_AWAITED)]
    return tuple(sorted(new, key=lambda report: (report.filed, report.number), reverse=True))
