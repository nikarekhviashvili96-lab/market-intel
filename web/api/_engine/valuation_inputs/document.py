"""The stored document of a company's inputs, and the one function the calculation beside the site calls
(SPEC-0027 REQ-2703, REQ-2706, REQ-2707, REQ-2714; ADR-0120; PLAN-0018 T4).

The Companies job stores ONE document for a company: its `rules.Stored` as plain JSON, that is the figures, notes,
sources and failed checks of the filings. It holds no result, no suggestion, and neither the day's price nor the day's
rate. The site's server reads the newest document, the stored close and the stored ten-year yield, and hands them to
`answer`, which puts the market in (`with_market`), runs the rules and the engine, and gives back plain data. So a rule,
a held table or a rate can change without the SEC being read again.

Pure: no database, no network, Decimal only. A number is text, so that it is exact; a day is ISO text. A document of
another shape is refused in one sentence, never guessed. This module imports nothing of stage 1's package:
it must load where only the rules, the settings file and the engine are packed.
"""
from __future__ import annotations

import dataclasses
import datetime as dt
import functools
import hashlib
import importlib
import json
import re
from decimal import Decimal, localcontext
from typing import Any

from . import alike, rules, settings
from .rules import Stored, Year, exact, in_words

SHAPE = 1  # of the document; another number is another shape, and is refused
# What is the day's, not the filings': never in the document, put in by `with_market`
MARKET = ("market_value", "newest_cover", "newest_cover_day", "price", "price_day", "risk_free", "risk_free_day", "today")
MILLION = Decimal(1_000_000)
# The digits 0 to 9 only (another script's digits are no number here), and the whole text
_NUMBER, _DAY = re.compile(r"-?[0-9]+(?:\.[0-9]+)?(?:E([+-]?[0-9]+))?"), re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
LONGEST_NUMBER, MOST_EXPONENT = 80, 99  # characters; powers of ten. The rules calculate with 50 digits: nothing they make is longer
ALL_THREE = "all three"
# The rules' warning → the note's id. Under the first two the engine leaves its own line out (ingest/valuation/model.py, Note).
# The page shows a note under an input's row when the note's id is that input's id: so the sentence of two playbooks stands under the beta.
NOTE_IDS = {"investments_not_counted": "long_term_investments", "pension_not_counted": "pension_deficit", "two_playbooks": "beta_unlevered"}
# One matter, one line: where the engine says it itself (its warning's id, how its sentence starts), the rules' line is left out
SAID_BY_THE_ENGINE = {"margin_below_zero": ("margin_year_0", "The operating margin of year 0"), "no_price": ("price", "no stored price"),
                      "no_dilution_read": ("share_count", "The diluted and basic numbers of shares could not both be read")}
NOT_COUNTED = ("long_term_investments", "pension_deficit")  # the notes that an amount is not counted, by the id of its input
NO_RESULT = "The rules have no result for these stored figures."


class NotADocument(ValueError):
    """Why what was given is not a document of the inputs, in one sentence."""


# ------------------------------------------------------------------------------------------- one value, there and back
def _is_number(raw: str) -> bool:
    """Whether a text is a number a document may hold: the whole of it, no longer than a number of the rules, its power of ten bounded."""
    found = _NUMBER.fullmatch(raw) if len(raw) <= LONGEST_NUMBER else None
    return found is not None and (found.group(1) is None or (len(found.group(1)) <= 4 and abs(int(found.group(1))) <= MOST_EXPONENT))


def _number_out(value: Decimal, where: str) -> str:
    if not isinstance(value, Decimal) or not value.is_finite() or not _is_number(str(value)):
        raise NotADocument(f"{where} is not a number that can be written down exactly.")
    return str(value)


def _number_in(raw: Any, where: str) -> Decimal:
    try:
        if not isinstance(raw, str) or not _is_number(raw):
            raise ArithmeticError
        return Decimal(raw)
    except ArithmeticError:
        raise NotADocument(f"{where} is not a number written as text.") from None


def _day_out(value: dt.date, where: str) -> str:
    if not isinstance(value, dt.date) or isinstance(value, dt.datetime):
        raise NotADocument(f"{where} is not a day.")
    return value.isoformat()


def _day_in(raw: Any, where: str) -> dt.date:
    try:
        if not isinstance(raw, str) or not _DAY.fullmatch(raw):
            raise ValueError
        return dt.date.fromisoformat(raw)
    except ValueError:
        raise NotADocument(f"{where} is not a day written as year-month-day.") from None


def _plain(kind: type, article: str) -> tuple[Any, Any]:
    def there(value: Any, where: str) -> Any:
        if type(value) is not kind:
            raise NotADocument(f"{where} is not {article}.")
        return value

    return there, there


def _maybe(pair: tuple[Any, Any]) -> tuple[Any, Any]:
    return tuple(lambda value, where, one=one: None if value is None else one(value, where) for one in pair)  # type: ignore[return-value]


def _rows(out: Any, back: Any) -> tuple[Any, Any]:
    def listed(value: Any, where: str) -> list[Any]:
        return [out(one, f"{where}, row {at}") for at, one in enumerate(value, 1)]

    def read(raw: Any, where: str) -> tuple[Any, ...]:
        if not isinstance(raw, list):
            raise NotADocument(f"{where} is not a list.")
        return tuple(back(one, f"{where}, row {at}") for at, one in enumerate(raw, 1))

    return listed, read


def _pair(first: str, second: str, kinds: tuple[tuple[Any, Any], tuple[Any, Any]]) -> tuple[Any, Any]:
    """A row of two values under two names."""
    def out(value: Any, where: str) -> dict[str, Any]:
        if not isinstance(value, tuple) or len(value) != 2:
            raise NotADocument(f"{where} is not a pair of {first} and {second}.")
        return {first: kinds[0][0](value[0], f"{where}, {first}"), second: kinds[1][0](value[1], f"{where}, {second}")}

    def back(raw: Any, where: str) -> tuple[Any, Any]:
        _keys(raw, (first, second), where)
        return kinds[0][1](raw[first], f"{where}, {first}"), kinds[1][1](raw[second], f"{where}, {second}")

    return out, back


def _keys(raw: Any, names: tuple[str, ...], where: str) -> None:
    if not isinstance(raw, dict):
        raise NotADocument(f"{where} is not a set of named values.")
    for key in raw:
        if key not in names:
            raise NotADocument(f"{where} holds {key!r}, which is not part of it.")
    for name in names:
        if name not in raw:
            raise NotADocument(f"{where} has no {name}.")


def _year_out(year: Year, where: str) -> dict[str, Any]:
    if not isinstance(year, Year):
        raise NotADocument(f"{where} is not a fiscal year.")
    return {name: out(getattr(year, name), f"{where}, {name}") for name, (out, _) in YEAR.items()}


def _year_in(raw: Any, where: str) -> Year:
    _keys(raw, tuple(YEAR), where)
    return Year(**{name: back(raw[name], f"{where}, {name}") for name, (_, back) in YEAR.items()})


_TEXT, _YES, _WHOLE = _plain(str, "text"), _plain(bool, "yes or no"), _plain(int, "a whole number")
_AMOUNT, _DATE = (_number_out, _number_in), (_day_out, _day_in)
# By the type a field is declared with: a field of a type that is not here stops the module from loading, so a new field
# of `Stored` or `Year` cannot be forgotten by the document.
KINDS: dict[str, tuple[Any, Any]] = {
    "str": _TEXT, "bool": _YES, "int": _WHOLE, "dt.date": _DATE, "Decimal | None": _maybe(_AMOUNT), "dt.date | None": _maybe(_DATE),
    "tuple[str, ...]": _rows(*_TEXT), "tuple[dt.date, ...]": _rows(*_DATE), "tuple[Year, ...]": _rows(_year_out, _year_in),
    "tuple[tuple[str, dt.date], ...]": _rows(*_pair("check", "end", (_TEXT, _DATE))),
    "tuple[tuple[dt.date, Decimal], ...]": _rows(*_pair("day", "shares", (_DATE, _AMOUNT))),
}
YEAR = {field.name: KINDS[field.type] for field in dataclasses.fields(Year)}
STORED = {field.name: KINDS[field.type] for field in dataclasses.fields(Stored) if field.name not in MARKET}
assert all(name in {field.name for field in dataclasses.fields(Stored)} for name in MARKET)  # noqa: S101 - a renamed field is seen at once


# ------------------------------------------------------------------------------------------- the document
def without_market(stored: Stored) -> Stored:
    """The same company with nothing of a day's price or rate: what a document holds."""
    return dataclasses.replace(stored, **dict.fromkeys(MARKET))


def _in_order(years: Any) -> None:
    """The fiscal years stand oldest first, each once: the rules read the last as year 0 and each one's neighbour as the year before."""
    for before, after in zip(years, years[1:]):
        if not (isinstance(before, Year) and isinstance(after, Year) and type(before.fiscal_year) is int and type(after.fiscal_year) is int
                and isinstance(before.end, dt.date) and isinstance(after.end, dt.date) and before.fiscal_year < after.fiscal_year and before.end < after.end):
            raise NotADocument("years are not in order, the oldest first and each once.")


def to_document(stored: Stored) -> dict[str, Any]:
    """A `Stored` as plain JSON, without what is the day's (`MARKET`). Raises `NotADocument` for a value that cannot be written exactly."""
    if not isinstance(stored, Stored):
        raise NotADocument("What was given is not a company's stored inputs.")
    if isinstance(stored.years, tuple):
        _in_order(stored.years)
    return {"shape": SHAPE, **{name: out(getattr(stored, name), name) for name, (out, _) in STORED.items()}}


def from_document(plain: Any) -> Stored:
    """The `Stored` a document holds, the market left empty. Raises `NotADocument` with one sentence for an unknown key, a
    missing key, a value of another type or another shape."""
    where = "The document of the inputs"
    if not isinstance(plain, dict) or "shape" not in plain:
        raise NotADocument(f"{where} does not say which shape it has.")
    if type(plain["shape"]) is not int or plain["shape"] != SHAPE:
        raise NotADocument(f"{where} is of shape {plain['shape']!r}; this code reads shape {SHAPE} only.")
    _keys(plain, ("shape", *STORED), where)
    found = Stored(**{name: back(plain[name], name) for name, (_, back) in STORED.items()})
    _in_order(found.years)
    return found


def fingerprint(document: dict[str, Any]) -> str:
    """One document, one print, whatever the order of its keys."""
    return hashlib.sha256(json.dumps(document, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def with_market(stored: Stored, close: Decimal | None = None, close_day: dt.date | None = None, risk_free: Decimal | None = None,
                risk_free_day: dt.date | None = None, today: dt.date | None = None) -> Stored:
    """The day's close (dollars for one share), the risk-free rate (percent) and today put in: exactly what
    `stored.from_company` gives when it is handed the same close and rate. The market value is stage 1's measure
    `market_value`, redone from the document's counts: the last count up to the day of the close, times the close; none where
    the close or that count is older than the balance sheet of year 0, or where a newer count was given and not taken."""
    if (close is None) != (close_day is None):
        raise NotADocument("A close and its day come together.")
    bare = without_market(stored)
    if stored.financial or not stored.years:
        return dataclasses.replace(bare, today=today)
    day = close_day if close_day is not None else today or dt.date.max
    newest = max((count for count in stored.counts if count[0] <= day), default=None)
    market, balance = None, stored.years[-1].end
    if close is not None and close_day >= balance and newest is not None and newest[0] >= balance \
            and not any(newest[0] < refused <= close_day for refused in stored.counts_refused):
        with localcontext(prec=34):  # as stage 1 calculates a measure
            market = newest[1] * MILLION * close
        with exact():
            market = market / MILLION
    return dataclasses.replace(bare, market_value=market, newest_cover=newest and newest[1], newest_cover_day=newest and newest[0],
                               price=close, price_day=close_day, risk_free=risk_free, risk_free_day=risk_free_day, today=today)


# ------------------------------------------------------------------------------------------- the one function of the service
@functools.cache
def _held() -> settings.Settings:
    return settings.load()


def _engine() -> Any:
    """The engine: beside this package in the repository (`ingest.valuation`), or packed at the top beside the service."""
    try:
        return importlib.import_module("..valuation", __package__)
    except (ImportError, ValueError):
        return importlib.import_module("valuation")


# SPEC-0027 §4g, REQ-2731: the first line under the sensitivity table. The premium under our own rules is solved from the source's
# monthly inputs, which the versioned file of REQ-2703 (settings.json) does not hold yet: until it does, and the solver is built, the
# line says so in the specification's own form. It is no rule: no value, no suggestion and no slider mark reads it.
PREMIUM_LINE_NONE = "With a premium worked out under our own rules: not available ({what})."
PREMIUM_INPUTS_MISSING = ("the source's inputs of the month are not stored: the level of the S&P 500, its dividends and buybacks of the "
                          "last twelve months, the earnings of the base year, the expected growth of earnings, and the ten-year "
                          "average return on equity")
PREMIUM_NO_BASE = "Base has no value"


def premium_line(result: dict[str, Any]) -> str | None:
    """The line for an answer with cases; None where there is no table to stand under."""
    cases = result.get("cases") or {}
    if not cases:
        return None
    base = cases.get("base") or {}
    has_value = base.get("per_share_price_day") is not None or base.get("per_share_balance_day") is not None
    return PREMIUM_LINE_NONE.format(what=PREMIUM_INPUTS_MISSING if has_value else PREMIUM_NO_BASE)


def _refused(sentence: str, id_: str = "request") -> dict[str, Any]:
    """The same shape as an answer, with no case and the reason in words."""
    return {"kind": {"name": "not read", "recommended": None, "sentence": sentence, "reasons": [], "warned": True}, "missing": [],
            "price_day": None, "growth_cut": False, "growth_cut_cases": [], "suggestions": [], "reasons": [], "far_outside": [], "weak": {},
            "answer": {"refusals": [{"id": id_, "case": ALL_THREE, "sentence": sentence}], "warnings": [], "cases": {}, "price": None,
                       "steady_line": None, "implied": None, "sensitivity": None, "as_if": None, "effects": None, "peer_multiples": None, "notes": [], "order": None,
                       "keeps_return": None, "gap": None, "range_line": None, "margin_line": None}, "premium_line": None, "two_in_three": None}


def _market(raw: Any) -> dict[str, Any]:
    where = "The market"
    _keys(raw, ("close", "close_day", "risk_free", "risk_free_day", "today"), where)
    found = {name: _maybe(_AMOUNT if name in ("close", "risk_free") else _DATE)[1](raw[name], f"{where}, {name}") for name in raw}
    for value, day in (("close", "close_day"), ("risk_free", "risk_free_day")):
        if (found[value] is None) != (found[day] is None):
            raise NotADocument(f"{where}: {value} and {day} come together.")
    return found


def one_line_each(notes: list[dict[str, Any]], warnings: list[dict[str, Any]], cases: dict[str, Any]) -> list[dict[str, Any]]:
    """The rules' notes that stay beside the engine's own warnings: one matter, one line. A note goes when the engine says the same
    (the same sentence, or its own warning of that matter: `SAID_BY_THE_ENGINE`), when it was said already, and when it says that an
    amount is not counted or not taken off while the owner's own amount of that input is in use in every case. In use in one case
    only, the note stays: it is still true of the others."""
    theirs = [(one["id"], one["sentence"]) for one in warnings]
    back = {note: rule for rule, note in NOTE_IDS.items()}
    kept, seen = [], {sentence for _, sentence in theirs}
    for note in notes:
        pair = SAID_BY_THE_ENGINE.get(back.get(note["id"], note["id"]))
        if note["text"] in seen or (pair and any(id_ == pair[0] and sentence.startswith(pair[1]) for id_, sentence in theirs)):
            continue
        if note["id"] in NOT_COUNTED and cases and all(
                isinstance(case, dict) and ((case.get("inputs") or {}).get(note["id"]) or {}).get("origin") == "mine" for case in cases.values()):
            continue
        seen.add(note["text"])
        kept.append(note)
    return kept


def weak_results(found: rules.Inputs, cases: dict[str, Any]) -> dict[str, list[dict[str, str]]]:
    """For each case that has a result, the inputs whose value in use is a stand-in for the company's own figures, each with its one
    sentence: the mark that stands at the result. A figure the owner set himself takes the mark away."""
    out: dict[str, list[dict[str, str]]] = {}
    for name, case in cases.items():
        if not isinstance(case, dict):
            continue
        marks = []
        for one in found.suggestions:
            if one.weak and one.case in (name, rules.ALL) and ((case.get("inputs") or {}).get(one.id) or {}).get("origin") == "suggestion":
                marks.append({"id": one.id, "sentence": one.weak})
        out[name] = marks
    return out


NOT_STORED_YEAR = "A figure this needs is not stored for the year."
NO_YEAR_BEFORE = "It needs the year before, which is not stored."


def history(stored: Stored, engine: Any) -> dict[str, Any]:
    """The lab's five newest years of history, oldest first, on the forecast's own lines: money in millions of dollars, rates in
    percent, the return on invested capital on the year's average capital (the forecast's basis in the lab). A cell that cannot be
    made is null, with its reason under the line's name and `_reason`; never a nought."""
    years = stored.years
    out = []
    with exact():
        for at in range(max(0, len(years) - 5), len(years)):
            year = years[at]
            income, tax = year.operating_income_used, year.tax_rate_used
            nopat = None if income is None or tax is None else income * (1 - tax / 100)
            capital = rules.invested_capital(stored, at)
            before = rules.invested_capital(stored, at - 1) if at >= 1 else None
            reinvested = None if capital is None or before is None else capital - before
            cells = (("revenue", year.revenue, 0), ("growth", rules.growth_of(years, at), 1), ("margin", rules.margin_of(years, at), 1),
                     ("operating_profit", income, 0),
                     ("operating_costs", None if year.revenue is None or income is None else year.revenue - income, 0), ("tax_rate", tax, 1), ("nopat", nopat, 0), ("reinvestment", reinvested, 0),
                     ("free_cash_flow", None if nopat is None or reinvested is None else nopat - reinvested, 0), ("invested_capital", capital, 0),
                     ("sales_to_capital", rules.sales_to_capital_of(stored, at), 2), ("return_on_capital", rules.return_on_capital_of(stored, at), 1))
            line: dict[str, Any] = {"fiscal_year": year.fiscal_year, "end": year.end.isoformat()}
            for name, value, digits in cells:
                line[name] = None if value is None else engine.to_plain(engine.numbers.num(value, digits))
                needs_before = name in ("growth", "reinvestment", "free_cash_flow", "sales_to_capital", "return_on_capital")
                line[f"{name}_reason"] = None if value is not None else NO_YEAR_BEFORE if needs_before and at == 0 else NOT_STORED_YEAR
            out.append(line)
    return {"years": out, "free_cash_flow_said": "Operating profit after tax less the change of invested capital in the year."}


def answer(plain: Any, held: settings.Settings | None = None) -> dict[str, Any]:
    """What the service answers. `plain`: {"document": the stored document, "market": {"close", "close_day", "risk_free"
    (percent), "risk_free_day", "today"}, each a text or null, "values": the owner's own values in the form of §4m
    (`shared`, `bear`, `base`, `bull`) or absent, "settings": the engine's settings of a request or absent}.
    Gives the kind of company, what is missing, the rules' suggestions with their reasons (the reasons
    of what has no suggestion apart), and under `answer` the engine's
    own plain answer; the rules' warnings stand in its `notes`. What cannot be read is refused in words, in the same shape.
    With the setting `lab` (a list of "views", "one_at_a_time", "growth_by_margin": ingest/valuation/lab.py) the lab's figures stand
    under `lab`, beside the answer, with the history of the forecast's lines under its views; without it there is no such key.
    `prices` (the stored daily closes) and `peers` (the confirmed peers' stored quarters), each absent or as beside.py reads it,
    give the football field its entries of 52 weeks and of the peers' multiples, and `own` (the company's yearly measures, the closes
    at its fiscal year ends, its splits and quarters) the entry of its own multiples of five years; they reach nothing else, and one
    of them that cannot be read costs its own entries only, which then say why.
    Never raises for what `plain` says."""
    try:
        if not isinstance(plain, dict):
            raise NotADocument("The request is not a set of named values.")
        for key in plain:
            if key not in ("document", "market", "values", "settings", "prices", "peers", "own"):
                raise NotADocument(f"The request holds {key!r}, which is not part of it.")
        for key in ("document", "market"):
            if key not in plain:
                raise NotADocument(f"The request has no {key}.")
        stored, market = from_document(plain["document"]), _market(plain["market"])
        from . import beside  # it reads with this module's own readers

        # the optional parts, each read by itself: a fault in one costs its own entries of the football field, never the valuation
        faults: dict[str, str] = {}

        def part(key: str, read: Any) -> Any:
            try:
                return read(plain.get(key))
            except NotADocument as error:
                faults[key] = str(error)
                return None

        prices, peers, own = part("prices", beside.read_prices), part("peers", beside.read_peers), part("own", beside.read_own)
        try:
            found = rules.inputs(with_market(stored, **market), held or _held())
        except ArithmeticError:
            return _refused(NO_RESULT, "calculation")
    except NotADocument as error:
        return _refused(str(error))
    engine = _engine()
    request = engine.to_plain(found.request())
    request["notes"] = [{"id": NOTE_IDS.get(warning.id, warning.id), "text": warning.sentence} for warning in found.warnings]
    for key, name in (("values", "document"), ("settings", "settings")):
        if plain.get(key) is not None:
            request[name] = plain[key]
    result = engine.to_plain(engine.value_of_document(request))
    result["notes"] = one_line_each(result["notes"], result["warnings"], result["cases"])
    lab = result.pop("lab", None)  # beside the answer, and only where it was asked for: the answer keeps its shape
    if isinstance(lab, dict) and "views" in lab:
        lab["views"]["history"] = history(stored, engine)
        try:  # the entries made from what the site has stored, each in the place of the engine's entry without figures
            beside.entries(lab["views"]["football_field"], result, prices, peers, market["close"], market["close_day"],
                           stored.years[-1].end if stored.years else None, stored.ticker, engine, own, stored.counts, faults,
                           stored.preferred_missing and stored.preferred_shares is None)
        except ArithmeticError:
            pass  # the engine's own entries stay, each with its reason
    growth = next((far for far in found.far_outside if far.driver == "growth"), None)
    return {"kind": engine.to_plain(found.kind), "missing": list(found.missing),
            "price_day": in_words(market["close_day"]) if market["close_day"] else None,
            "growth_cut": bool(growth and growth.cut_by_limit), "growth_cut_cases": list(growth.cut_cases) if growth else [],
            "suggestions": [{"id": one.id, "case": one.case, "value": str(one.value), "why": one.why, "source": one.source, "date": one.date,
                             **({"weak": one.weak} if one.weak else {})} for one in found.suggestions],
            "weak": weak_results(found, result["cases"]),
            "reasons": engine.to_plain(list(found.reasons)),
            "far_outside": engine.to_plain(list(found.far_outside)), "answer": result, "premium_line": premium_line(result),
            # §4e, REQ-2736, REQ-2737: made from the finished answer, which it changes nowhere
            "two_in_three": alike.two_in_three(stored, held or _held(), result["cases"], plain.get("values"), engine),
            **({} if lab is None else {"lab": lab})}
