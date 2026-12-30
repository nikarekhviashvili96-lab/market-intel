"""What stage 2 reads from an annual report's own data file beside the segments (SPEC-0027 §4b and §4f step 7; PLAN-0018 T2; the owner's
answer 5 of 2026-12-30). The file is read by `segments.read`; here are the two rules of `from_file` in us_gaap.json:

- an amount at a day that the SEC's collected figures leave out because the report gives it by class of share (Boeing's liquidation
  preference of 5,750, Procter & Gamble's preferred shares of 756 inside its equity);
- how much of a gain on disposals stands inside the operating income the company reports, read from the report's own sum.

Every figure made here says in its note that it comes from the file. Nothing is made that the file does not prove: no amount, no figure.
"""

from __future__ import annotations

import datetime as dt
from collections.abc import Collection
from decimal import Decimal

from ingest.companies.figures import Document, Figure
from ingest.companies.registry import Mapping, OperatingSum
from ingest.companies.segments import YEAR, Report

FROM_FILE = "read from the annual report's own data file"  # in the note of every figure made here: the job tells them by it
BY_CLASS = "added over the classes the report names"
CURRENCY = "USD"
STANDARD, OWN = "us-gaap:", "own:"


def figures(report: Report, document: Document, names: Mapping, days: Collection[dt.date]) -> list[Figure]:
    """Both rules for one annual report. `days`: the days this report's collected figures stand at; an amount at another day is not taken."""
    return [*at_a_day(report, document, names, days), *gains_inside(report, document, names)]


# ── an amount at a day ─────────────────────────────────────────────────────────────────────────────────────────────
def at_a_day(report: Report, document: Document, names: Mapping, days: Collection[dt.date]) -> list[Figure]:
    """For each line of `at_a_day` and each day: the first of the line's plain names that the file gives, for the whole company or, where
    it gives the name only by the members of one single axis (the classes of preferred shares), added over them. A name given in any other
    cut proves no amount of the whole company and is passed over."""
    found = []
    for line in names.at_a_day:
        tags = [way[0][1] for way in names.ways[line] if len(way) == 1 and way[0][0] > 0 and way[0][1] not in names.parts]
        for day in sorted(days):
            for tag in tags:
                got = _whole(report, STANDARD + tag, day)
                if got is None:
                    continue
                value, by_class = got
                note = "; ".join(filter(None, (names.notes.get(tag), BY_CLASS if by_class else None, FROM_FILE)))
                found.append(Figure(line, value, day, document, tag, note=note, stand_in=tag in names.notes))
                break
    return found


def _whole(report: Report, tag: str, day: dt.date) -> tuple[Decimal, bool] | None:
    """The amount of the whole company under one name at one day, and whether it was added over the members of one axis."""
    given = {place.members: value for place, value in report.at_a_day.items() if (place.tag, place.end, place.currency) == (tag, day, CURRENCY)}
    if frozenset() in given:
        return given[frozenset()], False
    if given and all(len(members) == 1 for members in given) and len({axis for members in given for axis, _ in members}) == 1:
        return sum(given.values(), Decimal(0)), True
    return None


# ── a gain inside operating income ─────────────────────────────────────────────────────────────────────────────────
def gains_inside(report: Report, document: Document, names: Mapping) -> list[Figure]:
    """For every fiscal year of the file in which a gain or loss on disposals stands: the amount of it inside operating income, where the
    report's own sum tells. One figure, or none."""
    rule = names.operating_sum
    if rule is None:
        return []
    years: dict[tuple[dt.date, dt.date], dict[str, Decimal]] = {}
    for place, value in report.figures.items():
        if not place.members and place.currency == CURRENCY and YEAR[0] <= (place.end - place.start).days + 1 <= YEAR[1]:
            years.setdefault((place.start, place.end), {})[place.tag] = value
    found = []
    for (start, end), stand in sorted(years.items()):
        told = inside(stand, rule, names)
        if told is not None:
            value, place, note = told
            found.append(Figure(rule.line, value, end, document, place, start, note="; ".join(filter(None, (note, FROM_FILE)))))
    return found


def inside(stand: dict[str, Decimal], rule: OperatingSum, names: Mapping) -> tuple[Decimal, str, str] | None:
    """(the amount inside, its place, what must be said) from the whole company's amounts of one year, by name; None where the report
    names no gain, or its sum does not tell. Every way the costs may be added up is tried with every gain alone and with all together,
    and exactly one answer must come of it: two that differ prove nothing."""
    total, revenue = stand.get(STANDARD + rule.total), next((stand[STANDARD + tag] for tag in rule.revenue if STANDARD + tag in stand), None)
    gains = {}
    for line in rule.gains:
        tag = next((way[0][1] for way in names.ways[line] if len(way) == 1 and STANDARD + way[0][1] in stand), None)
        if tag and stand[STANDARD + tag]:
            gains[tag] = stand[STANDARD + tag]
    if total is None or revenue is None or not gains:
        return None
    choices = [((tag,), value) for tag, value in gains.items()] + ([(tuple(gains), sum(gains.values(), Decimal(0)))] if len(gains) > 1 else [])
    own = [value for tag, value in stand.items() if tag.startswith(OWN) and value]
    answers: dict[Decimal, tuple[str, str]] = {}
    unsure = False
    for costs in rule.costs:
        if not all(STANDARD + tag in stand for tag in costs):
            continue
        rest = total - revenue + sum((stand[STANDARD + tag] for tag in costs), Decimal(0))  # what operating income holds beyond revenue less these costs
        if rest == 0:
            answers[Decimal(0)] = (" + ".join((f"{rule.total} - {next(tag for tag in rule.revenue if STANDARD + tag in stand)}", *costs)), rule.outside)
        unsure |= any(abs(value) == abs(rest) for value in own)  # one line of its own closes the sum without any gain
        for tags, gain in choices:
            closing = [value for value in own if abs(value) == abs(rest - gain)]
            if rest == gain:
                answers[gain] = (" + ".join(tags), "")
            elif len(closing) == 1:
                answers[gain] = (" + ".join(tags), rule.with_own_line)
            elif closing:
                unsure = True
    if unsure or len(answers) != 1:
        return None
    [(value, (place, note))] = answers.items()
    return value, place, note
