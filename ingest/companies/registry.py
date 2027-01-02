"""The registries of Companies (SPEC-0026 REQ-2616; ADR-0119 §1; PLAN-0017 T1): the lines, the measures and the names the SEC's
data uses for our lines, each a versioned file beside this one. A measure has one definition, its `expression`, and
ingest/companies/measures.py calculates exactly that; a file that is not whole, or that defines something twice, does not load.
"""

from __future__ import annotations

import ast
import datetime as dt
import hashlib
import json
import re
from collections.abc import Iterator
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any

FOLDER = Path(__file__).resolve().parent
KINDS = ("ordinary", "financial")
MEASURE_UNITS = ("money", "percent", "times")
LINE_UNITS = ("money", "shares", "rate")
ONE_OFFS = ("charge", "gain", "tax")
# the words an expression may use → how many arguments each takes
FUNCTIONS = {"opening": 1, "average": 1, "prior": 1, "average_growth": 2, "if_filed": 1, "tax_rate": 0, "latest": 1, "close": 0}
# What a measure is calculated over when a quarter is asked for (SPEC-0026, D-761 point 2): see Registry.over_a_quarter
QUARTER, TWELVE_MONTHS, AT_END = "quarter", "last twelve months", "at the quarter's end"
# Debt against profit made of two amounts over a period: by the rule below it would be of the quarter, and the owner's rule (2026-12-31)
# is that debt against profit is never made from a single quarter
DEBT_AGAINST_PROFIT = ("cover",)
_ID = re.compile(r"[a-z][a-z0-9_]*")
_TAG = re.compile(r"(?:dei:)?[A-Z][A-Za-z0-9]*")


class RegistryError(ValueError):
    """A registry file is not whole, or says something twice."""


@dataclass(frozen=True)
class Line:
    id: str
    name: str
    meaning: str
    unit: str
    statement: str
    period: str  # "flow" or "date"
    one_off: str | None = None
    total: str | None = None  # the line the tax rule weighs where a filing gives this one-off item only inside that total


@dataclass(frozen=True)
class Measure:
    id: str
    version: int
    label: str
    short: str  # its everyday name on the page, and in `tells` the one sentence on what it says: words for the reader, not of the definition
    words: str
    tells: str
    expression: str
    unit: str
    fits: tuple[str, ...]
    places: tuple[str, ...]
    better: str
    source: str
    tree: ast.expr


@dataclass(frozen=True)
class Constant:
    value: Decimal
    since: dt.date  # for periods that begin on this day or later
    source: str


@dataclass(frozen=True)
class Registry:
    version: tuple[int, int]  # of the lines, of the measures
    lines: dict[str, Line]
    measures: dict[str, Measure]
    constants: dict[str, Constant]
    places: tuple[str, ...]

    def at(self, place: str) -> list[Measure]:
        """The measures of a block or an angle, in the file's order."""
        if place not in self.places:
            raise KeyError(place)
        return [measure for measure in self.measures.values() if place in measure.places]

    def over_a_quarter(self, measure_id: str) -> str:
        """What a measure is calculated over when a quarter is asked for, decided by its definition alone. A measure that sets an
        amount over a period against one that stands at a day (a return on assets, debt against profit, a market value against
        earnings, inventory against revenue) is never made from a single quarter: three months against a whole balance would be a
        quarter of the truth, so it uses the last twelve months to the quarter's end and says so. So does one that holds a rate of
        a year. One made only of amounts over a period (a margin, a growth, a cash flow) is of the quarter itself; one made only of
        what stands at a day is given at the quarter's end."""
        if self._names(measure_id) & {*DEBT_AGAINST_PROFIT}:
            return TWELVE_MONTHS
        flows, days, rates = self._made_of(self.measures[measure_id].tree)
        return TWELVE_MONTHS if rates or flows and days else QUARTER if flows else AT_END

    def _names(self, measure_id: str) -> set[str]:
        """The measure and every measure it is made of."""
        return {measure_id}.union(*(self._names(name) for name in names_in(self.measures[measure_id].tree) if name in self.measures))

    def _made_of(self, tree: ast.AST) -> tuple[bool, bool, bool]:
        """Whether it holds an amount over a period, one at a day, a rate of a year."""
        flows, days, rates = calls(tree, "tax_rate"), calls(tree, "close"), False
        for name in names_in(tree):
            if name in self.measures:
                inner = self._made_of(self.measures[name].tree)
                flows, days, rates = flows or inner[0], days or inner[1], rates or inner[2]
            else:
                line = self.lines[name]
                flows, days, rates = flows or line.period == "flow", days or line.period == "date", rates or line.unit == "rate"
        return flows, days, rates

    def fingerprint(self, measure_id: str) -> str:
        """Of the whole definition, the measures it is made of included: it changes when any of them does."""
        measure = self.measures[measure_id]
        inner = [self.fingerprint(name) for name in sorted(names_in(measure.tree)) if name in self.measures]
        whole = json.dumps([ast.unparse(measure.tree), measure.words, measure.unit, measure.better, measure.fits, inner])
        return hashlib.sha256(whole.encode()).hexdigest()[:12]


# ── reading a file ─────────────────────────────────────────────────────────────────────────────────────────────────
def _once(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    """json keeps the last of two equal names without a word; here it is an error."""
    found: dict[str, Any] = {}
    for name, value in pairs:
        if name in found:
            raise RegistryError(f"{name!r} stands twice in one place")
        found[name] = value
    return found


def read(path: Path) -> dict[str, Any]:
    try:
        found = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=_once)
    except json.JSONDecodeError as exc:
        raise RegistryError(f"{path.name} is not JSON: {exc}") from None
    if not isinstance(found, dict) or type(found.get("version")) is not int or found["version"] < 1:
        raise RegistryError(f"{path.name} has no version")
    return found


def _row(row: Any, needed: tuple[str, ...], optional: tuple[str, ...] = ()) -> None:
    where = f"the row {row.get('id', '?')!r}" if isinstance(row, dict) else "a row"
    if not isinstance(row, dict) or not isinstance(row.get("id"), str) or not _ID.fullmatch(row["id"]):
        raise RegistryError(f"{where} has no proper id")
    for name in needed:
        if row.get(name) in (None, "", []) or isinstance(row[name], str) and not row[name].strip():
            raise RegistryError(f"{where} lacks {name}")
    if unknown := set(row) - set(needed) - set(optional) - {"id"}:
        raise RegistryError(f"{where} has unknown fields: {', '.join(sorted(unknown))}")


def _one_of(row: dict[str, Any], field: str, allowed: tuple[str, ...]) -> None:
    for value in row[field] if isinstance(row[field], list) else [row[field]]:
        if value not in allowed:
            raise RegistryError(f"the row {row['id']!r}: {field} {value!r} is not one of {', '.join(allowed)}")


def lines_of(found: dict[str, Any]) -> dict[str, Line]:
    lines: dict[str, Line] = {}
    for row in found["lines"]:
        _row(row, ("name", "meaning", "unit", "statement", "period"), ("one_off", "total"))
        _one_of(row, "unit", LINE_UNITS)
        _one_of(row, "period", ("flow", "date"))
        if "one_off" in row:
            _one_of(row, "one_off", ONE_OFFS)
        if row["id"] in lines or row["name"] in {line.name for line in lines.values()}:
            raise RegistryError(f"the line {row['id']!r} is defined twice")
        lines[row["id"]] = Line(**row)
    for line in lines.values():
        if line.total and (line.total not in lines or not line.one_off):
            raise RegistryError(f"the line {line.id!r}: its total {line.total!r} is no line, or it is no one-off item")
    return lines


# ── the expressions ────────────────────────────────────────────────────────────────────────────────────────────────
def names_in(tree: ast.AST) -> set[str]:
    called = {id(node.func) for node in ast.walk(tree) if isinstance(node, ast.Call)}
    return {node.id for node in ast.walk(tree) if isinstance(node, ast.Name) and id(node) not in called}


def calls(tree: ast.AST, function: str) -> bool:
    return any(isinstance(node, ast.Call) and node.func.id == function for node in ast.walk(tree))


def expression(text: str, where: str) -> ast.expr:
    """The tree of an expression that holds nothing but names, whole numbers, + - * / and the words of FUNCTIONS."""
    try:
        tree = ast.parse(text, mode="eval").body
    except (SyntaxError, ValueError):
        raise RegistryError(f"{where}: the expression cannot be read") from None
    for node in _nodes(tree):
        match node:
            case ast.Name() | ast.BinOp(op=ast.Add() | ast.Sub() | ast.Mult() | ast.Div()) | ast.UnaryOp(op=ast.USub()):
                pass
            case ast.Constant(value=int() as value) if not isinstance(value, bool):
                pass
            case ast.Call(func=ast.Name(id=name), args=args, keywords=[]) if FUNCTIONS.get(name) == len(args):
                if name in ("if_filed", "latest") and not isinstance(args[0], ast.Name):
                    raise RegistryError(f"{where}: {name}() takes a line")
                if name == "average_growth" and not (isinstance(args[1], ast.Constant) and type(args[1].value) is int and args[1].value > 0):
                    raise RegistryError(f"{where}: average_growth() takes a number of years")
            case _:
                raise RegistryError(f"{where}: the expression holds something that is not allowed")
    return tree


def _nodes(tree: ast.expr) -> Iterator[ast.expr]:
    yield tree
    for child in ast.iter_child_nodes(tree):
        if isinstance(child, ast.expr) and not (isinstance(tree, ast.Call) and child is tree.func):
            yield from _nodes(child)


def _check_names(measures: dict[str, Measure], lines: dict[str, Line]) -> None:
    def flows(tree: ast.AST) -> bool:
        """Whether something in it runs over a period: such a thing has no opening value."""
        return any(isinstance(node, ast.Call) for node in ast.walk(tree)) or any(
            lines[name].period == "flow" if name in lines else flows(measures[name].tree) for name in names_in(tree))

    def walk(measure: Measure, above: tuple[str, ...]) -> bool:
        if measure.id in above:
            raise RegistryError(f"the measure {measure.id!r} is defined by itself")
        rests = any(isinstance(node, ast.Call) and node.func.id == "tax_rate" for node in ast.walk(measure.tree))
        for name in sorted(names_in(measure.tree)):
            if name in measures:
                rests |= walk(measures[name], (*above, measure.id))
            elif name in lines:
                rests = True
            else:
                raise RegistryError(f"the measure {measure.id!r} names {name!r}, which is neither a line nor a measure")
        return rests

    for measure in measures.values():
        if not walk(measure, ()):
            raise RegistryError(f"the measure {measure.id!r} rests on no line")
        for node in ast.walk(measure.tree):
            if isinstance(node, ast.Call):
                name = node.func.id
                if name in ("average", "opening") and flows(node.args[0]):
                    raise RegistryError(f"the measure {measure.id!r}: {name}() takes only what stands at a day")
                if name in ("if_filed", "latest") and node.args[0].id not in lines:
                    raise RegistryError(f"the measure {measure.id!r}: {name}() takes a line")


def measures_of(found: dict[str, Any], lines: dict[str, Line]) -> dict[str, Measure]:
    places = tuple(found["places"])
    measures: dict[str, Measure] = {}
    for row in found["measures"]:
        _row(row, ("version", "label", "short", "words", "tells", "expression", "unit", "fits", "places", "better", "source"))
        _one_of(row, "unit", MEASURE_UNITS)
        _one_of(row, "fits", KINDS)
        _one_of(row, "places", places)
        _one_of(row, "better", ("high", "low", "none"))
        if type(row["version"]) is not int or row["version"] < 1:
            raise RegistryError(f"the row {row['id']!r} has no proper version")
        if row["id"] in lines:
            raise RegistryError(f"{row['id']!r} is a line and a measure")
        if row["id"] in measures or row["label"] in {measure.label for measure in measures.values()}:
            raise RegistryError(f"the measure {row['id']!r} is defined twice")
        if row["short"] in {measure.short for measure in measures.values()}:
            raise RegistryError(f"the measure {row['id']!r} has the everyday name of another one: {row['short']!r}")
        measures[row["id"]] = Measure(**{**row, "fits": tuple(row["fits"]), "places": tuple(row["places"])},
                                      tree=expression(row["expression"], f"the measure {row['id']!r}"))
    _check_names(measures, lines)
    return measures


def constants_of(found: dict[str, Any]) -> dict[str, Constant]:
    constants = {}
    for name, row in found.get("constants", {}).items():
        try:
            constants[name] = Constant(Decimal(row["value"]), dt.date.fromisoformat(row["from"]), row["source"])
        except (KeyError, TypeError, ValueError, InvalidOperation):
            raise RegistryError(f"the constant {name!r} lacks its value, its first day or its source") from None
        if not isinstance(row["value"], str) or not row["source"].strip():
            raise RegistryError(f"the constant {name!r} lacks its value, its first day or its source")
    return constants


def load(folder: Path = FOLDER) -> Registry:
    line_file, measure_file = read(folder / "lines.json"), read(folder / "measures.json")
    lines = lines_of(line_file)
    return Registry((line_file["version"], measure_file["version"]), lines, measures_of(measure_file, lines),
                    constants_of(measure_file), tuple(measure_file["places"]))


# ── the names a source uses ────────────────────────────────────────────────────────────────────────────────────────
Way = tuple[tuple[int, str], ...]  # (1, "Assets"), (-1, "Goodwill"): the tags or named parts of one way to a line, with their signs


@dataclass(frozen=True)
class Part:
    """A named piece of a line, for example the short-term debt in the borrowings."""

    name: str
    ways: tuple[Way, ...]
    adds_up: tuple[str, ...] = ()  # the subtotals that must add up without it before it counts as none; no name: it never does
    not_beside: tuple[str, ...] = ()  # lines that may hold it unnamed, beside which the sums prove nothing
    unless: tuple[str, ...] = ()  # tags that show the piece is there under another name
    note: str = ""  # what must be said beside a figure it is a piece of
    stand_in: bool = False  # its ways give the piece under a wider or a less sure name: said by its note, never taken where a filing gives the figure itself, and not at all beside a tag of `unless`
    within: tuple[str, ...] = ()  # the subtotals that must equal their lines plus this piece, to the dollar, before a way of it is taken
    could_hold: tuple[str, ...] = ()  # with `within`: amounts the name of the way could also hold; optional lines left out of the sum that add to no more than them leave nothing proven
    not_below: tuple[str, ...] = ()  # names of its own pieces: an amount smaller than one of them is not what the name of the way says, and is not read
    if_unnamed: str = ""  # said beside a figure made without it, where no name of it stands and nothing proves there is none; empty: no such figure


@dataclass(frozen=True)
class Sum:
    """A printed subtotal of the balance sheet and the lines it is made of (the owner's decision of 2026-12-29)."""

    lines: tuple[tuple[str, ...], ...]  # of each the first name that stands in the filing
    perhaps: tuple[str, ...]  # a line of the sheet at one company, only a note at another


@dataclass(frozen=True)
class OperatingSum:
    """How a report adds its operating income up, to tell whether a gain on disposals stands inside it (SPEC-0027 §4b)."""

    line: str  # our line for the amount that stands inside
    total: str
    revenue: tuple[str, ...]  # the first name that stands in the report
    costs: tuple[tuple[str, ...], ...]  # each a way of single costs
    gains: tuple[str, ...]  # our lines over a period whose amount may stand inside
    outside: str  # said beside a figure of nothing: a warning the valuation must show
    with_own_line: str  # said where one line under the company's own name closes the sum
    perhaps: tuple[str, ...] = ()  # single costs that are a line of operating income at one company and none at another
    held: str = ""  # our line at a day: a company that holds it and names no amount of `gains` is told by a sum that closes

    @property
    def tags(self) -> set[str]:
        return {self.total, *self.revenue, *self.perhaps, *(tag for way in self.costs for tag in way)}


@dataclass(frozen=True)
class AtADay:
    """How a line is read at a day from an annual report's own data file where the report gives it only by the members of one axis."""

    axis: str  # the one axis over whose members the amount may be added
    same_members_as: str = ""  # a name of the line that must stand for the same members at that day: else a member may be missing from the sum
    members: tuple[str, ...] = ()  # where given: the only members that are added; any other member of the axis is passed over (it may be a subtotal)


@dataclass(frozen=True)
class Mapping:
    version: int
    proof: str  # where and when the names were seen in real filings
    ways: dict[str, tuple[Way, ...]]
    parts: dict[str, Part]
    notes: dict[str, str]  # tag → what must be said beside a figure taken from it
    sums: dict[str, Sum]  # by the subtotal's own tag
    shown_by: dict[str, tuple[str, tuple[str, ...]]]  # line → what is missing, and the tags over a period that show the line is there
    at_a_day: dict[str, AtADay] = field(default_factory=dict)  # lines also read from an annual report's own data file, where the collected figures give no amount
    operating_sums: tuple[OperatingSum, ...] = ()  # read from that file too: one for each line that says what stands inside operating income
    space: str = "us-gaap"  # the list a plain name is of
    absent: dict[str, str] = field(default_factory=dict)  # lines this mapping has no name for → why

    @property
    def beside(self) -> set[str]:
        """The tags that make no figure, and only say something about one."""
        return {tag for total, one in self.sums.items() for tag in (total, *one.perhaps, *(name for names in one.lines for name in names))} | {
            tag for part in self.parts.values() for tag in (*part.unless, *part.not_beside, *part.not_below, *part.could_hold)} | {tag for _, tags in self.shown_by.values() for tag in tags}

    @property
    def tags_of_all(self) -> set[str]:
        """Every tag of every line with its list's name, as a report's own data file writes them."""
        return {tag if ":" in tag else f"{self.space}:{tag}" for tag in set().union(self.beside, *map(self.tags, self.ways.values()))}

    def tags(self, ways: tuple[Way, ...]) -> set[str]:
        """Every tag the ways can lead to."""
        return {tag for way in ways for _, name in way for tag in (self.tags(self.parts[name].ways) if name in self.parts else {name})}


def mapping(lines: dict[str, Line], path: Path = FOLDER / "us_gaap.json") -> Mapping:
    found = read(path)
    if not isinstance(found.get("proof"), str) or not found["proof"].strip():
        raise RegistryError(f"{path.name} does not say whether its names are proven")
    from_file = found.get("from_file", {})
    at_a_day, operating_sums = _at_a_day(from_file.get("at_a_day", {}), path), _operating_sums(from_file.get("operating_sum"), lines, path)
    if set(at_a_day) - set(found["lines"]) or any(lines[line].period != "date" or lines[line].unit != "money" for line in at_a_day if line in lines):
        raise RegistryError(f"{path.name}: a line read from the report's own file at a day is no amount of money at a day, or has no way")
    if inside := {one.line for one in operating_sums} & set(found["lines"]):
        raise RegistryError(f"{path.name}: {', '.join(sorted(inside))} is read from the report's own sum and from names, which is one too many")
    absent = found.get("absent", {})
    if (inside := set(absent) & set(found["lines"])) or not all(isinstance(why, str) and why.strip() for why in absent.values()):
        raise RegistryError(f"{path.name}: a line is absent and has a name, or is absent without a reason: {', '.join(sorted(inside))}")
    if wrong := (set(found["lines"]) | {one.line for one in operating_sums} | set(absent)) ^ set(lines):
        raise RegistryError(f"{path.name} and the lines differ: {', '.join(sorted(wrong))}")
    sums = {total: Sum(tuple(tuple(names.split(" | ")) for names in row["lines"]), tuple(row["perhaps"])) for total, row in found.get("sums", {}).items()}
    parts: dict[str, Part] = {}
    for part, row in found.get("parts", {}).items():
        if set(row) - {"name", "ways", "adds_up", "not_beside", "unless", "note", "if_unnamed", "stand_in", "within", "not_below", "could_hold"} or not row.get("name") or not _ID.fullmatch(part):
            raise RegistryError(f"{path.name}: the part {part!r} is not whole")
        parts[part] = Part(row["name"], _ways(row.get("ways"), part, parts), tuple(row.get("adds_up", ())), tuple(row.get("not_beside", ())),
                           tuple(row.get("unless", ())), row.get("note", ""), row.get("stand_in", False), tuple(row.get("within", ())), tuple(row.get("could_hold", ())), tuple(row.get("not_below", ())), row.get("if_unnamed", ""))
        if parts[part].stand_in is not True and "stand_in" in row or parts[part].stand_in and not parts[part].note:
            raise RegistryError(f"{path.name}: the part {part!r} is a stand-in only with `true` and with a note that says so")
        if unknown := {*parts[part].adds_up, *parts[part].within} - set(sums):
            raise RegistryError(f"{path.name}: {part!r} names an unknown subtotal: {', '.join(sorted(unknown))}")
    ways = {line: _ways(texts, line, parts) for line, texts in found["lines"].items()}
    ways |= {line: () for line in absent}
    for one in operating_sums:
        ways[one.line] = ()  # no name of the collected figures gives it: it is read from the report's own sum
    shown_by = {line: (row["missing"], tuple(row["tags"])) for line, row in found.get("shown_by", {}).items()}
    names = Mapping(found["version"], found["proof"], ways, parts, found.get("notes", {}), sums, shown_by, at_a_day, operating_sums, found.get("space", "us-gaap"), absent)
    if unknown := set(names.notes) - set().union(*map(names.tags, ways.values())):
        raise RegistryError(f"{path.name}: a note for a tag no line uses: {', '.join(sorted(unknown))}")
    proven, unproven, used = set(found.get("proven", {})), set(found.get("unproven", ())), set().union(names.beside, *(one.tags for one in operating_sums), *({how.axis, how.same_members_as} - {""} for how in at_a_day.values()), *map(names.tags, ways.values()))
    if wrong := (proven ^ unproven) ^ used | proven & unproven:
        raise RegistryError(f"{path.name}: neither proven nor unproven, or both, or not used: {', '.join(sorted(wrong))}")
    return names


def _at_a_day(rows: Any, path: Path) -> dict[str, AtADay]:
    try:
        found = {line: AtADay(**{**row, "members": tuple(row.get("members", ()))}) for line, row in rows.items()}
    except (TypeError, AttributeError):
        raise RegistryError(f"{path.name}: what is read at a day from the report's own file is not whole") from None
    if not all(_TAG.fullmatch(how.axis) and (not how.same_members_as or _TAG.fullmatch(how.same_members_as))
               and all(isinstance(member, str) and _TAG.fullmatch(member) for member in how.members) for how in found.values()):
        raise RegistryError(f"{path.name}: what is read at a day from the report's own file is not whole")
    return found


def _operating_sums(row: Any, lines: dict[str, Line], path: Path) -> tuple[OperatingSum, ...]:
    """One for each line of `lines`; they share the sum and differ in what may stand inside it."""
    if row is None:
        return ()
    try:
        found = tuple(OperatingSum(line, row["total"], tuple(row["revenue"]), tuple(tuple(way.split(" + ")) for way in row["costs"]), tuple(gains),
                                   row["outside"], row["with_own_line"], tuple(row.get("perhaps", ())), row.get("held", {}).get(line, "")) for line, gains in row["lines"].items())
    except (KeyError, TypeError, AttributeError):
        raise RegistryError(f"{path.name}: the sum of operating income is not whole") from None
    if set(row) - {"lines", "total", "revenue", "costs", "perhaps", "outside", "with_own_line", "held"} or set(row.get("held", {})) - set(row["lines"]) or not found or not all(
            (one.revenue and one.costs and one.gains and one.outside.strip() and one.with_own_line.strip()) for one in found):
        raise RegistryError(f"{path.name}: the sum of operating income is not whole")
    one = found[0]
    if not all(_TAG.fullmatch(tag) for tag in one.tags) or any(len(set(way)) != len(way) or set(way) & set(one.perhaps) for way in one.costs) or (
            len(set(one.costs)) != len(one.costs) or len(set(one.perhaps)) != len(one.perhaps)):
        raise RegistryError(f"{path.name}: the sum of operating income names something that is no tag, or a cost twice")
    if any(one.line not in lines or lines[one.line].period != "flow" or any(lines.get(gain) is None or lines[gain].period != "flow" or lines[gain].unit != "money"
                                                                           for gain in one.gains) for one in found):
        raise RegistryError(f"{path.name}: the sum of operating income needs lines over a period, for what stands inside and for what may")
    if any(one.held and (lines.get(one.held) is None or lines[one.held].period != "date" or lines[one.held].unit != "money") for one in found):
        raise RegistryError(f"{path.name}: what a company holds, in the sum of operating income, is a line of money at a day")
    return found


def _ways(texts: Any, line: str, parts: dict[str, Part]) -> tuple[Way, ...]:
    if not texts or len(set(texts)) != len(texts):
        raise RegistryError(f"{line!r} has no way, or one twice")
    ways = tuple(_way(text, line) for text in texts)
    if unknown := {name for way in ways for _, name in way if _ID.fullmatch(name)} - set(parts):
        raise RegistryError(f"{line!r} names an unknown part: {', '.join(sorted(unknown))}")
    return ways


def _way(text: str, line: str) -> Way:
    parts = text.split(" ")
    tags, signs = parts[0::2], ["+", *parts[1::2]]
    if len(tags) != len(signs) or not all(_TAG.fullmatch(tag) or _ID.fullmatch(tag) for tag in tags) or not set(signs) <= {"+", "-"} or len(set(tags)) != len(tags):
        raise RegistryError(f"{line!r}: the way {text!r} cannot be read")
    return tuple((1 if sign == "+" else -1, tag) for sign, tag in zip(signs, tags, strict=True))
