"""The industry playbooks (SPEC-0026 REQ-2609 to REQ-2611; PLAN-0017 T6): one file for each industry in playbooks/, with the measures
that matter there. A file that lacks something does not load.

A measure is of one of two kinds. "calculated from the filings": it is a row of measures.json, and its label, unit and formula are
that row's; the file repeats the formula for its reader, and a different wording is refused as a second definition. "stated by the
company": a filing's text gives it, which the second half of stage 1 reads; until then it carries `waits`, the reason why it is empty.

A published figure of an industry is a REFERENCE: the totals of the source's groups, word for word as its table has them, shown for
comparison only and never as a level (what is good, normal or weak): the source gives none. A level is the owner's judgement, or our
own calculation once there is one; without either `no_level` says so. Which groups may stand beside a company is told by its
industry code (industries.py). A file is a draft until the owner has read it; "final" needs the day he did.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import json
import re
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any

from ingest.companies import sentences
from ingest.companies.registry import MEASURE_UNITS, Registry, RegistryError, names_in, read

FOLDER = Path(__file__).resolve().parent / "playbooks"
CALCULATED, STATED = "calculated from the filings", "stated by the company"
DRAFT, FINAL = "draft", "final"
LEVELS = ("good", "normal", "weak")
OURS, JUDGEMENT = "our own calculation", "the owner's judgement"  # intent §7 question 20; a published figure is a reference
NO_LEVEL, NO_REFERENCE = "no level: ", "no reference: "
NONE = "none"  # what a company's row names when no playbook fits; so no playbook may have this name
FEWEST, MOST = 3, 5  # calculated measures of a playbook (REQ-2609)
_NAME = re.compile(r"[a-z][a-z0-9-]{0,49}")
_ID = re.compile(r"[a-z][a-z0-9_]*")


class PlaybookError(RegistryError):
    """A playbook is not whole, or says something against the registry or another playbook."""


@dataclass(frozen=True)
class Level:
    name: str
    low: Decimal | None
    high: Decimal | None
    whom: str  # which companies it is for
    source: dict[str, Any]


@dataclass(frozen=True)
class Reference:
    """One column of a published table: a figure for each group of companies, added up by the source."""

    name: str
    link: str
    date: str  # the day it was read
    as_of: str
    column: str
    groups: dict[str, tuple[int, str]]  # the group → its number of firms, and its cell as printed: "7.50%"


@dataclass(frozen=True)
class PlaybookMeasure:
    id: str
    kind: str
    label: str
    unit: str
    formula: str
    lines: tuple[str, ...]  # what it rests on; none for what a filing's text gives
    comes_from: str
    levels: tuple[Level, ...]
    no_level: str
    reference: Reference | None
    no_reference: str
    misleads: str
    next: str
    sentence: str  # the form of its sentence; "" for what a filing's text gives
    waits: str


@dataclass(frozen=True)
class Playbook:
    name: str
    version: int
    status: str
    title: str
    companies: str
    measures: tuple[PlaybookMeasure, ...]
    fingerprint: str

    @property
    def mark(self) -> str:
        """What stands beside everything taken from it: "draft" until the owner has read it (REQ-2610)."""
        return "" if self.status == FINAL else DRAFT

    @property
    def calculated(self) -> tuple[PlaybookMeasure, ...]:
        return tuple(measure for measure in self.measures if measure.kind == CALCULATED)


def lines_of(registry: Registry, measure: str) -> set[str]:
    """The lines a measure rests on, those of the measures it is made of included (what the tax rate rests on is not)."""
    names = names_in(registry.measures[measure].tree)
    return {name for name in names if name in registry.lines}.union(*(lines_of(registry, name) for name in names if name in registry.measures))


# ── a file ─────────────────────────────────────────────────────────────────────────────────────────────────────────
def _need(row: Any, where: str, texts: tuple[str, ...], others: tuple[str, ...] = (), optional: tuple[str, ...] = ()) -> None:
    if not isinstance(row, dict):
        raise PlaybookError(f"{where} is not whole")
    for name in (*texts, *others):
        if row.get(name) in (None, "", [], {}) or name in texts and (not isinstance(row[name], str) or not row[name].strip()):
            raise PlaybookError(f"{where} lacks {name}")
    if unknown := set(row) - {*texts, *others, *optional}:
        raise PlaybookError(f"{where} has unknown fields: {', '.join(sorted(unknown))}")


def _day(text: Any, where: str) -> None:
    try:
        dt.date.fromisoformat(text)
    except (TypeError, ValueError):
        raise PlaybookError(f"{where} has no proper date") from None


def _end(row: dict[str, Any], end: str, where: str) -> Decimal | None:
    if end not in row:
        return None
    try:
        value = Decimal(row[end]) if isinstance(row[end], str) else Decimal("NaN")
    except InvalidOperation:
        value = Decimal("NaN")
    if not value.is_finite():
        raise PlaybookError(f"{where}: {end} is no number written as text")
    return value


def _level(row: Any, where: str) -> Level:
    _need(row, f"{where}, a level", ("level", "whom"), ("source",), ("from", "to"))
    if row["level"] not in LEVELS:
        raise PlaybookError(f"{where}: the level {row['level']!r} is not one of {', '.join(LEVELS)}")
    where = f"{where}, the level {row['level']!r}"
    low, high = _end(row, "from", where), _end(row, "to", where)
    if (low is None or high is None) if row["level"] == "normal" else (low is None and high is None):
        raise PlaybookError(f"{where} lacks from or to")
    if low is not None and high is not None and low > high:
        raise PlaybookError(f"{where}: from is above to")
    source = row["source"]
    kind = source.get("kind") if isinstance(source, dict) else None
    if kind not in (OURS, JUDGEMENT):
        raise PlaybookError(f"{where}: its source is not {OURS} or {JUDGEMENT}; a published figure is a reference, never a level")
    _need(source, f"{where}, its source", ("kind", "date"), ("companies",) if kind == OURS else ())
    _day(source["date"], f"{where}, its source")
    if kind == OURS and (type(source["companies"]) is not int or source["companies"] < 1):
        raise PlaybookError(f"{where}, its source: companies is no number of companies")
    return Level(row["level"], low, high, row["whom"], source)


def _levels(row: dict[str, Any], where: str) -> tuple[Level, ...]:
    said = row.get("no_level")
    if bool(row.get("levels")) == bool(said):
        raise PlaybookError(f"{where} needs levels with their source, or no_level with the reason, and not both")
    if said and (not isinstance(said, str) or not said.startswith(NO_LEVEL) or not said.removeprefix(NO_LEVEL).strip()):
        raise PlaybookError(f"{where}: no_level does not say why")
    levels = tuple(_level(level, where) for level in row.get("levels", ()))
    if len({level.name for level in levels}) != len(levels):
        raise PlaybookError(f"{where} has one level twice")
    top, bottom = Decimal("Infinity"), Decimal("-Infinity")
    for one, other in ((one, other) for one in levels for other in levels if one is not other):
        if max(bottom if level.low is None else level.low for level in (one, other)) < min(top if level.high is None else level.high for level in (one, other)):
            raise PlaybookError(f"{where}: the levels {one.name!r} and {other.name!r} overlap")
    return levels


def _reference(row: dict[str, Any], where: str) -> Reference | None:
    said, found = row.get("no_reference"), row.get("reference")
    if bool(found) == bool(said):
        raise PlaybookError(f"{where} needs a reference, or no_reference with the reason, and not both")
    if said:
        if not isinstance(said, str) or not said.startswith(NO_REFERENCE) or not said.removeprefix(NO_REFERENCE).strip():
            raise PlaybookError(f"{where}: no_reference does not say why")
        return None
    where = f"{where}, its reference"
    _need(found, where, ("name", "link", "date", "as_of", "column"), ("groups",))
    _day(found["date"], where)
    if not re.fullmatch(r"https://\S+", found["link"]):
        raise PlaybookError(f"{where}: link is no address")
    groups: dict[str, tuple[int, str]] = {}
    for one in found["groups"]:
        _need(one, f"{where}, a group", ("group", "cell"), ("firms",))
        if type(one["firms"]) is not int or not re.fullmatch(r"-?[0-9]+\.[0-9]+%", one["cell"]) or one["group"] in groups:
            raise PlaybookError(f"{where}: the group {one['group']!r} is not as a table prints it, or stands twice")
        groups[one["group"]] = one["firms"], one["cell"]
    return Reference(found["name"], found["link"], found["date"], found["as_of"], found["column"], groups)


def compared(reference: Reference, groups: tuple[str, ...]) -> str:
    """The published totals of these groups in words, for the end of a sentence: figures only, no word on how the company stands."""
    cells = sorted(Decimal(reference.groups[group][1].removesuffix("%")) for group in groups)
    lowest, highest = (sentences.percent(cell / 100) for cell in (cells[0], cells[-1]))
    names = [f"“{group}”" for group in groups]
    if len(groups) == 1:
        return f"for comparison: the total of the US group {names[0]} was {lowest} ({reference.as_of})"
    return f"for comparison: the totals of the {len(groups)} US groups {', '.join(names[:-1])} and {names[-1]} ran from {lowest} to {highest} ({reference.as_of})"


def _calculated(row: dict[str, Any], registry: Registry, where: str) -> tuple[str, str]:
    """Its label and unit, which are the registry's."""
    about = registry.measures.get(row["id"])
    if about is None:
        raise PlaybookError(f"{where} is not in measures.json")
    if row["formula"] != about.words:
        raise PlaybookError(f"{where} has a second definition: its formula is not the one of measures.json")
    if unknown := set(row["lines"]) - set(registry.lines):
        raise PlaybookError(f"{where} names an unknown line: {', '.join(sorted(unknown))}")
    if sorted(row["lines"]) != sorted(lines_of(registry, row["id"])):
        raise PlaybookError(f"{where}: its lines are not those its formula uses")
    if about.unit != "percent":
        raise PlaybookError(f"{where}: a sentence can be put together for a percent only")
    if sorted(re.findall(r"\{[^{}]*\}|[{}]", row["sentence"])) != ["{value}", "{year}"]:
        raise PlaybookError(f"{where}: its sentence does not hold {{value}} and {{year}} once each")
    return about.label, about.unit


def _measure(row: Any, registry: Registry, book: str) -> PlaybookMeasure:
    where = f"{book}: the measure {row.get('id', '?')!r}" if isinstance(row, dict) else f"{book}: a measure"
    if not isinstance(row, dict) or row.get("kind") not in (CALCULATED, STATED):
        raise PlaybookError(f"{where} lacks kind, or it is not one of the two")
    texts = ("id", "kind", "formula", "comes_from", "misleads", "next")
    calculated = row["kind"] == CALCULATED
    _need(row, where, (*texts, "sentence") if calculated else (*texts, "label", "unit", "waits"), ("lines",) if calculated else (),
          ("levels", "no_level", *(("reference", "no_reference") if calculated else ())))
    if not _ID.fullmatch(row["id"]):
        raise PlaybookError(f"{where} has no proper id")
    if calculated:
        label, unit = _calculated(row, registry, where)
    else:
        label, unit = row["label"], row["unit"]
        if row["id"] in registry.measures or label in {measure.label for measure in registry.measures.values()}:
            raise PlaybookError(f"{where} has a second definition: it is a measure of measures.json")
        if unit not in MEASURE_UNITS:
            raise PlaybookError(f"{where}: unit {unit!r} is not one of {', '.join(MEASURE_UNITS)}")
    levels, reference = _levels(row, where), _reference(row, where) if calculated else None
    for field in ("misleads", "next"):
        if word := sentences.VERDICT.search(row[field]):
            raise PlaybookError(f"{where}: {field} holds the word of a level, {word[0]!r}")
    if calculated:  # whatever the sentence can come to say must pass its check
        for value in (Decimal("0.05"), Decimal("0.1"), Decimal(-1)):
            try:
                sentences.sentence(row["sentence"], [(2024, Decimal("0.1")), (2025, value)], compared(reference, tuple(reference.groups)) if reference else "")
            except ValueError as exc:
                raise PlaybookError(f"{where}: {exc}") from None
    return PlaybookMeasure(row["id"], row["kind"], label, unit, row["formula"], tuple(row.get("lines", ())), row["comes_from"], levels,
                           row.get("no_level", ""), reference, row.get("no_reference", ""), row["misleads"], row["next"], row.get("sentence", ""), row.get("waits", ""))


def playbook(path: Path, registry: Registry) -> Playbook:
    found, name = read(path), path.stem
    _need(found, name, ("playbook", "status", "title", "companies"), ("version", "measures"), ("read_by_owner",))
    if found["playbook"] != name or not _NAME.fullmatch(name) or name == NONE:
        raise PlaybookError(f"{name}: the file and the playbook in it have different names")
    if found["status"] not in (DRAFT, FINAL):
        raise PlaybookError(f"{name}: status {found['status']!r} is not {DRAFT} or {FINAL}")
    if (found["status"] == FINAL) != ("read_by_owner" in found):
        raise PlaybookError(f"{name}: a file is final when the owner has read it, and only then it names the day (read_by_owner)")
    if "read_by_owner" in found:
        _day(found["read_by_owner"], name)
    measures = tuple(_measure(row, registry, name) for row in found["measures"])
    if len({measure.id for measure in measures}) != len(measures) or len({measure.label for measure in measures}) != len(measures):
        raise PlaybookError(f"{name}: one measure stands twice")
    if not FEWEST <= sum(measure.kind == CALCULATED for measure in measures) <= MOST:
        raise PlaybookError(f"{name}: a playbook has {FEWEST} to {MOST} calculated measures")
    content = {field: said for field, said in found.items() if field not in ("version", "status", "read_by_owner")}  # his word changes no content
    mark = hashlib.sha256(json.dumps(content, sort_keys=True).encode()).hexdigest()[:12]
    return Playbook(name, found["version"], found["status"], found["title"], found["companies"], measures, mark)


def load(registry: Registry, folder: Path = FOLDER) -> dict[str, Playbook]:
    """Every playbook, by its name. One name means one thing in all of them, and no industry measure is left without a playbook."""
    books = {path.stem: playbook(path, registry) for path in sorted(folder.glob("*.json"))}
    if not books:
        raise PlaybookError("there is no playbook")
    if len({book.title for book in books.values()}) != len(books):
        raise PlaybookError("two playbooks have one title")
    known: dict[str, tuple[str, str, str, str]] = {}
    for book in books.values():
        for measure in book.measures:
            says = (measure.id, measure.label, measure.unit, measure.formula)
            if known.setdefault(measure.id, says) != says or known.setdefault(measure.label, says) != says:
                raise PlaybookError(f"{book.name}: the measure {measure.id!r} has a second definition in another playbook")
    if unused := {measure.id for measure in registry.at("industry")} - set(known):
        raise PlaybookError(f"industry measures without a playbook: {', '.join(sorted(unused))}")
    return books
