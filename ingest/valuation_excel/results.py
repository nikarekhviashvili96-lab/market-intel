"""The stored result of each formula of the workbook, for the file the site makes (2027-01-02).

A spreadsheet program opens a file from the internet in a protected view first, and a phone only shows it: both show the stored results
and calculate nothing. Without them every figure would be a nought. So the formulas of the finished workbook are calculated here, only
those kinds that writer.py and methods.py write, and the results are stored; the program calculates them again as soon as it may.

Nothing here decides a figure of the site: it reads the cells and the formulas as they stand in the workbook. A formula of a kind that is
not known here raises, so no wrong figure is stored in silence; the proof beside a real Excel is run by hand (tests/test_valuation_excel.py)."""
from __future__ import annotations

import datetime as dt
import operator
import re
from decimal import ROUND_HALF_UP, Decimal
from typing import Any, Callable

TOKEN = re.compile(r"""\s*(?:(?P<text>"(?:[^"]|"")*")|(?P<ref>(?:(?:'(?P<quoted>[^']+)'|(?P<plain>[A-Za-z]+))!)?\$?(?P<c1>[A-Z]{1,2})\$?(?P<r1>\d+)(?::\$?(?P<c2>[A-Z]{1,2})\$?(?P<r2>\d+))?(?![A-Za-z0-9(]))"""
                   r"""|(?P<number>\d+(?:\.\d+)?)|(?P<name>[A-Z]+)(?=\()|(?P<sign><>|<=|>=|[-+*/^&=<>(),{}]))""")
EPOCH = dt.date(1899, 12, 30)
COMPARE = {"=": operator.eq, "<>": operator.ne, "<": operator.lt, ">": operator.gt, "<=": operator.le, ">=": operator.ge}


class Unknown(ValueError):
    """A formula of a kind this module does not know."""


class Fault(ArithmeticError):
    """What a spreadsheet program shows as an error cell."""


class Table(list):
    """The cells of a range, or a list of results: every value in the order of its rows."""


def at_column(name: str) -> int:
    worth = 0
    for letter in name:
        worth = worth * 26 + ord(letter) - 64
    return worth - 1


def number(worth: Any) -> float:
    if isinstance(worth, Table):
        raise Unknown("a range where one figure is meant")
    if worth is None:
        return 0.0
    if isinstance(worth, (bool, int, float)):
        return float(worth)
    raise Fault(f"{worth!r} is no number")


def words(worth: Any) -> str:
    if worth is None:
        return ""
    if isinstance(worth, bool):
        return str(worth).upper()
    return worth if isinstance(worth, str) else f"{worth:.15g}"


def each(act: Callable[..., Any], *given: Any) -> Any:
    """One figure from one figure each, or a list where one of them is a list."""
    size = next((len(one) for one in given if isinstance(one, Table)), None)
    if size is None:
        return act(*given)
    return Table(act(*row) for row in zip(*(one if isinstance(one, Table) else [one] * size for one in given)))


def calculated(act: Callable[[float, float], float]) -> Callable[[Any, Any], Any]:
    def one(a: Any, b: Any) -> float:
        try:
            return act(number(a), number(b))
        except (ZeroDivisionError, OverflowError) as error:
            raise Fault(str(error)) from error
    return lambda a, b: each(one, a, b)


def compared(sign: str) -> Callable[[Any, Any], Any]:
    def one(a: Any, b: Any) -> bool:
        if a is None or b is None:  # an empty cell is a nought beside a number and no words beside words
            other = b if a is None else a
            empty: Any = "" if isinstance(other, str) else 0.0
            a, b = (empty if a is None else a), (empty if b is None else b)
        a, b = (one.lower() if isinstance(one, str) else one for one in (a, b))
        if isinstance(a, str) != isinstance(b, str):  # every text stands after every number
            a, b = float(isinstance(a, str)), float(isinstance(b, str))
        return COMPARE[sign](a, b)
    return lambda a, b: each(one, a, b)


def figures(given: list[Any]) -> list[float]:
    """The numbers among the values: a text or an empty cell takes no part."""
    flat = [one for some in given for one in (some if isinstance(some, Table) else [some])]
    return [float(one) for one in flat if isinstance(one, (int, float)) and not isinstance(one, bool)]


def some(given: list[Any]) -> list[float]:
    found = figures(given)
    if not found:
        raise Fault("no number")
    return found


def quantile(ordered: list[float], share: float) -> float:
    place = (len(ordered) - 1) * share
    below = int(place)
    above = min(below + 1, len(ordered) - 1)
    return ordered[below] + (ordered[above] - ordered[below]) * (place - below)


def rounded(worth: float, digits: int) -> Decimal:
    return Decimal(f"{worth:.15g}").quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP)


def product(values: list[float]) -> float:
    out = 1.0
    for one in values:
        out *= one
    return out


def found_at(value: Any, over: Table) -> int:
    same = compared("=")
    place = next((n for n, one in enumerate(over, 1) if one is not None and same(one, value)), None)
    if place is None:
        raise Fault("not found")
    return place


def looked_up(value: Any, over: Table, out: Table) -> Any:
    place = [n for n, one in enumerate(over) if isinstance(one, (int, float)) and one <= number(value)]
    if not place:
        raise Fault("below the first")
    return out[place[-1]]


FUNCTIONS: dict[str, Callable[..., Any]] = {
    "SUM": lambda *a: sum(figures(list(a))), "MIN": lambda *a: min(figures(list(a)), default=0.0), "MAX": lambda *a: max(figures(list(a)), default=0.0),
    "COUNT": lambda *a: float(len(figures(list(a)))), "MEDIAN": lambda *a: quantile(sorted(some(list(a))), 0.5), "PRODUCT": lambda *a: product(figures(list(a))),
    "SMALL": lambda over, n: sorted(some([over]))[int(n) - 1], "LARGE": lambda over, n: sorted(some([over]), reverse=True)[int(n) - 1],
    "QUARTILE": lambda over, n: quantile(sorted(some([over])), number(n) / 4), "SUMPRODUCT": lambda one: sum(figures([one])),
    "COUNTA": lambda *a: float(sum(1 for some_ in a for one in (some_ if isinstance(some_, Table) else [some_]) if one is not None)),
    "COUNTIF": lambda over, what: float(sum(1 for one in over if isinstance(one, str) and one.lower() == what.lower())),
    "AND": lambda *a: all(number(one) != 0 for one in a), "OR": lambda *a: any(number(one) != 0 for one in a), "NOT": lambda one: number(one) == 0,
    "N": lambda one: number(one) if isinstance(one, (int, float)) else 0.0, "ISNUMBER": lambda one: isinstance(one, (int, float)) and not isinstance(one, bool),
    "ABS": lambda one: abs(number(one)), "ROUND": lambda one, n: float(rounded(number(one), int(n))), "FIXED": lambda one, n: f"{rounded(number(one), int(n)):,}",
    "DATE": lambda y, m, d: float((dt.date(int(y), int(m), int(d)) - EPOCH).days), "ROWS": lambda over: float(len(over)),
    "MATCH": lambda value, over, _exact: float(found_at(value, over)), "INDEX": lambda over, n: over[int(n) - 1], "LOOKUP": looked_up,
}


class Reader:
    """One formula, read once: a function of the sheet's cells, and the cells it needs."""

    def __init__(self, formula: str, sheet: str) -> None:
        self.sheet, self.needs, self.at = sheet, [], 0  # type: ignore[var-annotated]
        self.tokens: list[tuple[str, Any]] = []
        place = 0
        while place < len(formula):
            found = TOKEN.match(formula, place)
            if found is None:
                raise Unknown(f"{formula[place:place + 30]!r} in {formula[:80]!r}")
            kind = "ref" if found["ref"] else str(found.lastgroup)
            self.tokens.append((kind, found if kind == "ref" else found[kind]))
            place = found.end()
        self.run = self.compare()
        if self.at != len(self.tokens):
            raise Unknown(f"words after the end of {formula[:80]!r}")

    def sign(self, *wanted: str) -> str | None:
        if self.at < len(self.tokens) and self.tokens[self.at][0] == "sign" and self.tokens[self.at][1] in wanted:
            self.at += 1
            return str(self.tokens[self.at - 1][1])
        return None

    def need(self, wanted: str) -> None:
        if self.sign(wanted) is None:
            raise Unknown(f"{wanted!r} is missing")

    def chain(self, below: Callable[[], Any], signs: dict[str, Callable[[Any, Any], Any]]) -> Any:
        left = below()
        while (sign := self.sign(*signs)) is not None:
            left = (lambda a, b, act: lambda cells: act(a(cells), b(cells)))(left, below(), signs[sign])
        return left

    def compare(self) -> Any:
        return self.chain(self.join, {sign: compared(sign) for sign in COMPARE})

    def join(self) -> Any:
        return self.chain(self.add, {"&": lambda a, b: words(a) + words(b)})

    def add(self) -> Any:
        return self.chain(self.times, {"+": calculated(operator.add), "-": calculated(operator.sub)})

    def times(self) -> Any:
        return self.chain(self.power, {"*": calculated(operator.mul), "/": calculated(operator.truediv)})

    def power(self) -> Any:
        return self.chain(self.single, {"^": calculated(operator.pow)})

    def single(self) -> Any:  # a minus before a figure binds tighter than the power, as in Excel
        if self.sign("-"):
            inner = self.single()
            return lambda cells: each(lambda one: -number(one), inner(cells))
        if self.sign("+"):
            return self.single()
        if self.sign("("):
            inner = self.compare()
            self.need(")")
            return inner
        if self.sign("{"):
            listed = Table()
            while not self.sign("}"):
                kind, worth = self.tokens[self.at]
                self.at += 1
                listed.append(worth[1:-1] if kind == "text" else float(worth))
                self.sign(",")
            return lambda cells: listed
        kind, worth = self.tokens[self.at] if self.at < len(self.tokens) else ("", None)
        self.at += 1
        if kind == "number":
            return (lambda fixed: lambda cells: fixed)(float(worth))
        if kind == "text":
            return (lambda fixed: lambda cells: fixed)(worth[1:-1].replace('""', '"'))
        if kind == "ref":
            return self.place(worth)
        if kind == "name":
            return self.function(worth)
        raise Unknown(f"{worth!r} where a figure is meant")

    def place(self, found: re.Match[str]) -> Any:
        sheet = found["quoted"] or found["plain"] or self.sheet
        r1, c1 = int(found["r1"]) - 1, at_column(found["c1"])
        if found["c2"] is None:
            key = (sheet, r1, c1)
            self.needs.append((sheet, r1, c1, r1, c1))
            return lambda cells: cells.one(key)
        area = (sheet, r1, c1, int(found["r2"]) - 1, at_column(found["c2"]))
        self.needs.append(area)
        return lambda cells: cells.many(area)

    def function(self, name: str) -> Any:
        self.need("(")
        given: list[Any] = []
        while not self.sign(")"):
            given.append(self.compare())
            self.sign(",")
        if name == "IF":  # only the side that is taken is calculated
            test, yes, no = given
            return lambda cells: yes(cells) if number(test(cells)) != 0 else no(cells)
        if name == "CHOOSE":
            which, *rest = given
            return lambda cells: rest[int(number(which(cells))) - 1](cells)
        if name == "ISERROR":
            return lambda cells: cells.faults(given[0])
        act = FUNCTIONS.get(name)
        if act is None:
            raise Unknown(f"the function {name}")

        def run(cells: Cells) -> Any:
            values = [one(cells) for one in given]
            if name in ("COUNTA", "ROWS", "COUNTIF"):
                return act(*(one if isinstance(one, Table) else Table([one]) for one in values[:1]), *values[1:])
            return act(*values)
        return run


class Cells:
    """Every filled cell of the workbook. A formula's cell is calculated once, after the cells it reads."""

    def __init__(self, sheets: dict[str, dict[int, dict[int, Any]]], strings: dict[int, str]) -> None:
        self.worth: dict[tuple[str, int, int], Any] = {}
        self.formulas: dict[tuple[str, int, int], str] = {}
        self.rows: dict[str, dict[int, list[int]]] = {}
        for name, rows in sheets.items():
            self.rows[name] = {}
            for r, columns in rows.items():
                for c, cell in columns.items():
                    kind, key = type(cell).__name__, (name, r, c)
                    if kind == "Formula":
                        self.formulas[key] = cell.formula
                    elif kind in ("Number", "Datetime"):
                        self.worth[key] = float(cell.number)
                    elif kind == "String":
                        self.worth[key] = strings[cell.string]
                    elif kind != "Blank":
                        raise Unknown(f"a cell of the kind {kind}")
                self.rows[name][r] = sorted(columns)
        self.faulty = False

    def one(self, key: tuple[str, int, int]) -> Any:
        worth = self.worth.get(key)
        if isinstance(worth, Fault):
            raise worth
        return worth

    def many(self, area: tuple[str, int, int, int, int]) -> Table:
        sheet, r1, c1, r2, c2 = area
        return Table((self.worth.get if self.faulty else self.one)((sheet, r, c)) for r in range(r1, r2 + 1) for c in range(c1, c2 + 1))

    def faults(self, inner: Any) -> Any:
        self.faulty = True
        try:
            got = inner(self)
        except Fault:
            return True
        finally:
            self.faulty = False
        return Table(isinstance(one, Fault) for one in got) if isinstance(got, Table) else isinstance(got, Fault)

    def read_by(self, reader: Reader) -> list[tuple[str, int, int]]:
        out = []
        for sheet, r1, c1, r2, c2 in reader.needs:
            rows = self.rows[sheet]
            for r in range(r1, r2 + 1):
                out += [(sheet, r, c) for c in rows.get(r, ()) if c1 <= c <= c2 and (sheet, r, c) in self.formulas]
        return out

    def calculate(self) -> None:
        readers: dict[tuple[str, int, int], Reader] = {}
        for start in self.formulas:
            waiting = [start]
            while waiting:
                key = waiting[-1]
                if key in self.worth:
                    waiting.pop()
                    continue
                if key in readers:  # seen before, and what it reads is calculated by now
                    try:
                        worth = readers[key].run(self)
                        worth = 0.0 if worth is None else worth
                    except Fault as error:
                        worth = error
                    if isinstance(worth, Table):
                        raise Unknown(f"a list in one cell: {key}")
                    self.worth[key] = worth
                    waiting.pop()
                    continue
                reader = readers[key] = Reader(self.formulas[key].lstrip("="), key[0])
                open_ones = [one for one in self.read_by(reader) if one not in self.worth]
                if any(one in readers for one in open_ones):
                    raise Unknown(f"a circle of formulas at {key}")
                waiting += open_ones


def store(workbook: Any) -> dict[str, Any]:
    """Puts the result of every formula into its cell, before the workbook is closed; gives them as {"Sheet!A1": result}."""
    sheets = {one.name: one for one in workbook.worksheets()}
    strings = {at: text for text, at in workbook.str_table.string_table.items()}
    cells = Cells({name: one.table for name, one in sheets.items()}, strings)
    cells.calculate()
    out = {}
    for (name, r, c) in cells.formulas:
        worth = cells.worth[(name, r, c)]
        sheets[name].table[r][c] = sheets[name].table[r][c]._replace(value="#VALUE!" if isinstance(worth, Fault) else worth)
        letters = (chr(64 + c // 26) if c >= 26 else "") + chr(65 + c % 26)
        out[f"{name}!{letters}{r + 1}"] = worth
    return out
