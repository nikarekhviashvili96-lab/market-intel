"""What stage 2 reads from an annual report's own data file beside the segments (SPEC-0027 §4b and §4f; PLAN-0018 T2; the owner's
answer 5 of 2026-12-30; the review of 2026-12-30). The file is read by `segments.read`; here are the two rules of `from_file` in
us_gaap.json:

- an amount at a day that the SEC's collected figures leave out because the report gives it by class of share or by kind of plan
  (Boeing's liquidation preference of 5,750, Procter & Gamble's preferred shares of 756, the overfunded pension plans of both);
- how much of a gain on disposals, or of the income from equity-method investments, stands inside the operating income the company
  reports, read from the report's own sum.

Every figure made here says in its note that it comes from the file. Nothing is made that the file does not prove: no amount, no figure.
"""

from __future__ import annotations

import datetime as dt
from collections.abc import Collection
from decimal import Decimal
from itertools import combinations

from ingest.companies.figures import Document, Figure
from ingest.companies.registry import AtADay, Mapping, OperatingSum
from ingest.companies.segments import YEAR, Report

FROM_FILE = "read from the annual report's own data file"  # in the note of every figure made here: the job tells them by it
BY_MEMBER = "added over the classes or kinds the report names"
CURRENCY = "USD"
STANDARD, OWN = "us-gaap:", "own:"
OWN_YEARS = 2  # a line under the company's own name closes the sum only when one name does so in at least this many years of a file
Period = tuple[dt.date, dt.date]
Told = tuple[Decimal, str, str]  # the amount inside, its place, what must be said


def figures(report: Report, document: Document, names: Mapping, days: Collection[dt.date]) -> list[Figure]:
    """Both rules for one annual report. `days`: the days this report's collected figures stand at; an amount at another day is not taken."""
    return [*at_a_day(report, document, names, days), *inside_operating_income(report, document, names)]


# ── an amount at a day ─────────────────────────────────────────────────────────────────────────────────────────────
def at_a_day(report: Report, document: Document, names: Mapping, days: Collection[dt.date]) -> list[Figure]:
    """For each line of `at_a_day` and each day: the first of the line's plain names that the file gives, for the whole company or, where
    it gives the name only by the members of the line's one axis, added over them. A name given in any other cut proves no amount of the
    whole company and is passed over."""
    found = []
    for line, how in names.at_a_day.items():
        tags = [way[0][1] for way in names.ways[line] if len(way) == 1 and way[0][0] > 0 and way[0][1] not in names.parts]
        for day in sorted(days):
            for tag in tags:
                got = _whole(report, tag, day, how)
                if got is None:
                    continue
                value, added = got
                note = "; ".join(filter(None, (names.notes.get(tag), BY_MEMBER if added else None, FROM_FILE)))
                found.append(Figure(line, value, day, document, tag, note=note, stand_in=tag in names.notes))
                break
    return found


def _by_member(report: Report, tag: str, day: dt.date) -> dict[frozenset[tuple[str, str]], Decimal]:
    return {place.members: value for place, value in report.at_a_day.items() if (place.tag, place.end, place.currency) == (STANDARD + tag, day, CURRENCY)}


def _whole(report: Report, tag: str, day: dt.date, how: AtADay) -> tuple[Decimal, bool] | None:
    """The amount of the whole company under one name at one day, and whether it was added over the members of the line's axis."""
    given = _by_member(report, tag, day)
    if frozenset() in given:
        return given[frozenset()], False
    if not given or not all(len(members) == 1 and next(iter(members))[0] == STANDARD + how.axis for members in given):
        return None
    if how.same_members_as and how.same_members_as != tag and set(given) != set(_by_member(report, how.same_members_as, day)):
        return None  # a class may be missing from the sum: the other name stands for other members
    if how.members:  # only the members named are added: another member of the axis may be a subtotal, and would be counted twice
        given = {members: value for members, value in given.items() if next(iter(members))[1] in {STANDARD + member for member in how.members}}
        if not given:
            return None
    return sum(given.values(), Decimal(0)), True


# ── what stands inside operating income ────────────────────────────────────────────────────────────────────────────
def inside_operating_income(report: Report, document: Document, names: Mapping) -> list[Figure]:
    """For every line of the mapping's operating sums and every fiscal year of the file that names an amount which may stand inside
    operating income: how much of it does, where the report's own sum tells. One figure for a line and a year, or none."""
    years: dict[Period, dict[str, Decimal]] = {}
    for place, value in report.figures.items():
        if not place.members and place.currency == CURRENCY and YEAR[0] <= (place.end - place.start).days + 1 <= YEAR[1]:
            years.setdefault((place.start, place.end), {})[place.tag] = value
    plain = {(place.tag, place.end) for place, value in report.at_a_day.items() if not place.members and place.currency == CURRENCY and value}
    held = {rule.line: {day for tag, day in plain if any(len(way) == 1 and STANDARD + way[0][1] == tag for way in names.ways.get(rule.held, ()))} for rule in names.operating_sums}
    return [Figure(rule.line, value, end, document, place, start, note="; ".join(filter(None, (note, FROM_FILE))))
            for rule in names.operating_sums for (start, end), (value, place, note) in sorted(inside(years, rule, names, held[rule.line]).items())]


def _sums(stand: dict[str, Decimal], rule: OperatingSum) -> list[tuple[Decimal, str]]:
    """Every way the report may add its operating income up: (what operating income holds beyond revenue less these costs, the names)."""
    total, revenue = stand.get(STANDARD + rule.total), next((tag for tag in rule.revenue if STANDARD + tag in stand), None)
    if total is None or revenue is None:
        return []
    perhaps = [tag for tag in rule.perhaps if stand.get(STANDARD + tag)]
    return [(total - stand[STANDARD + revenue] + sum((stand[STANDARD + tag] for tag in (*costs, *more)), Decimal(0)), " + ".join((f"{rule.total} - {revenue}", *costs, *more)))
            for costs in rule.costs if all(STANDARD + tag in stand for tag in costs) for many in range(len(perhaps) + 1) for more in combinations(perhaps, many)]


def _choices(stand: dict[str, Decimal], rule: OperatingSum, names: Mapping) -> list[tuple[str, Decimal]]:
    """The amounts that may stand inside: each of the rule's lines alone, and all of them together."""
    found = {}
    for line in rule.gains:
        tag = next((way[0][1] for way in names.ways[line] if len(way) == 1 and stand.get(STANDARD + way[0][1])), None)
        if tag:
            found[tag] = stand[STANDARD + tag]
    return [*found.items(), *([(" + ".join(found), sum(found.values(), Decimal(0)))] if len(found) > 1 else [])]


def inside(years: dict[Period, dict[str, Decimal]], rule: OperatingSum, names: Mapping, held: Collection[dt.date] = ()) -> dict[Period, Told]:
    """Year → (the amount inside, its place, what must be said), from the whole company's amounts of each year of one file, by name.
    A year whose sum closes with standard names alone is told by itself: with the amount (inside), or without a line for it (nothing
    inside). The years that are left are told only together: by one line under the company's own name, the same in each of them, with
    its sign. Two answers that differ for one year prove nothing, and that year gets no figure.
    `held`: the year ends at which the report names an amount of the rule's line at a day. A company that holds it and names no amount of
    it over the year has put that amount into a line we do not know; where the sum closes without any such line, nothing stands inside."""
    told: dict[Period, Told] = {}
    left: dict[Period, dict[str, set[tuple[Decimal, str]]]] = {}  # year → own name → the answers that name would give
    for period, stand in years.items():
        choices, sums = _choices(stand, rule, names), _sums(stand, rule)
        closed = [place for rest, place in sums if rest == 0]
        if rule.held and not choices and closed and period[1] in held:
            told[period] = (Decimal(0), closed[0], rule.outside)
        if not choices or not sums:
            continue
        answers = {Decimal(0): (place, rule.outside) for rest, place in sums if rest == 0}
        answers |= {amount: (tags, "") for rest, _ in sums for tags, amount in choices if rest == amount}
        if len(answers) == 1:
            [(amount, (place, note))] = answers.items()
            told[period] = (amount, place, note)
        elif not answers:
            left[period] = {tag: {(amount, tags) for rest, _ in sums for tags, amount in [("", Decimal(0)), *choices] if rest - amount == own}
                            for tag, own in stand.items() if tag.startswith(OWN) and own}
    closing = [tag for tag in set().union(*left.values()) if all(by.get(tag) for by in left.values())] if len(left) >= OWN_YEARS else []
    if len(closing) == 1 and all(len(by[closing[0]]) == 1 and next(iter(by[closing[0]]))[0] for by in left.values()):
        for period, by in left.items():
            [(amount, tags)] = by[closing[0]]
            told[period] = (amount, tags, rule.with_own_line)
    return told
