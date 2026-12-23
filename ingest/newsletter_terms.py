"""The newsletter writer's boundary (ADR-0110 decision 4; SPEC-0019 REQ-1907, REQ-1908): for each Radar institution,
whether the text of its public pages and documents may be given to the AI writer.

A source marked "no" is taken out before anything is chosen, requested or written for the writer — not even its title
goes there — and is listed by code under "Could not be read" with NOT_SUMMARISED. A source missing from the table is
"no". Each row names the day its terms were read and the section of docs/domain/radar-sources.md that quotes them.
A mark is changed by a pull request, never by a setting; FINMA's by the owner's word only."""

from __future__ import annotations

import datetime as dt
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Protocol, TypeVar

NOT_SUMMARISED = "Not summarised: the source's terms do not allow it"


@dataclass(frozen=True)
class Terms:
    allowed: bool
    read_on: dt.date
    place: str  # the "###" heading in docs/domain/radar-sources.md


_READ = dt.date(2026, 12, 23)

# Keys are the source ids of the Radar items (ingest.feeds: FEEDS and "worldbank").
TERMS: dict[str, Terms] = {
    "bis": Terms(True, _READ, "Writer terms — BIS"),
    "fsb": Terms(True, _READ, "Writer terms — FSB"),
    "ecb": Terms(True, _READ, "Writer terms — ECB"),
    "eba": Terms(True, _READ, "Writer terms — EBA"),
    "fed": Terms(True, _READ, "Writer terms — Federal Reserve"),
    "esrb": Terms(True, _READ, "Writer terms — ESRB"),
    "boe": Terms(False, _READ, "Writer terms — Bank of England"),  # re-use is granted on request: unclear
    "srb": Terms(False, _READ, "Writer terms — SRB"),  # no permission found on the site
    "fdic": Terms(False, _READ, "Writer terms — FDIC"),  # terms page refuses scripts
    "adb": Terms(False, _READ, "Writer terms — ADB"),  # terms page refuses scripts
    "eib": Terms(False, _READ, "Writer terms — EIB"),  # prior written permission
    "aiib": Terms(False, _READ, "Writer terms — AIIB"),  # no derivative work
    "worldbank": Terms(False, _READ, "Writer terms — World Bank"),  # no derivative work
    "finma": Terms(False, dt.date(2026, 12, 22), "Writer terms — FINMA"),  # owner, 2026-12-22
}


class Sourced(Protocol):
    @property
    def source_id(self) -> str: ...


C = TypeVar("C", bound=Sourced)


def may_give_to_writer(source_id: str) -> bool:
    row = TERMS.get(source_id)
    return row is not None and row.allowed


def split_candidates(candidates: Iterable[C]) -> tuple[list[C], list[C]]:
    """(those that may be requested and written for the writer, those to list with NOT_SUMMARISED), order kept."""
    allowed: list[C] = []
    not_summarised: list[C] = []
    for candidate in candidates:
        (allowed if may_give_to_writer(candidate.source_id) else not_summarised).append(candidate)
    return allowed, not_summarised
