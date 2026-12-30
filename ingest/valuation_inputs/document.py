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

from . import rules, settings
from .rules import Stored, Year, exact, in_words

SHAPE = 1  # of the document; another number is another shape, and is refused
# What is the day's, not the filings': never in the document, put in by `with_market`
MARKET = ("market_value", "newest_cover", "newest_cover_day", "price", "price_day", "risk_free", "risk_free_day", "today")
MILLION = Decimal(1_000_000)
_NUMBER, _DAY = re.compile(r"-?\d+(\.\d+)?(E[+-]?\d+)?"), re.compile(r"\d{4}-\d{2}-\d{2}")
ALL_THREE = "all three"
# The rules' warning → the note's id. Under the first two the engine leaves its own line out (ingest/valuation/model.py, Note).
# The page shows a note under an input's row when the note's id is that input's id: so the sentence of two playbooks stands under the beta.
NOTE_IDS = {"investments_not_counted": "long_term_investments", "pension_not_counted": "pension_deficit", "two_playbooks": "beta_unlevered"}
# One matter, one line: where the engine says it itself (its warning's id, how its sentence starts), the rules' line is left out
SAID_BY_THE_ENGINE = {"margin_below_zero": ("margin_year_0", "The operating margin of year 0"), "no_price": ("price", "no stored price"),
                      "no_dilution_read": ("share_count", "The diluted and basic numbers of shares could not both be read")}
NO_RESULT = "The rules have no result for these stored figures."


class NotADocument(ValueError):
    """Why what was given is not a document of the inputs, in one sentence."""


# ------------------------------------------------------------------------------------------- one value, there and back
def _number_out(value: Decimal, where: str) -> str:
    if not isinstance(value, Decimal) or not value.is_finite():
        raise NotADocument(f"{where} is not a number that can be written down exactly.")
    return str(value)


def _number_in(raw: Any, where: str) -> Decimal:
    if not isinstance(raw, str) or not _NUMBER.fullmatch(raw):
        raise NotADocument(f"{where} is not a number written as text.")
    return Decimal(raw)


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


def to_document(stored: Stored) -> dict[str, Any]:
    """A `Stored` as plain JSON, without what is the day's (`MARKET`). Raises `NotADocument` for a value that cannot be written exactly."""
    if not isinstance(stored, Stored):
        raise NotADocument("What was given is not a company's stored inputs.")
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
    return Stored(**{name: back(plain[name], name) for name, (_, back) in STORED.items()})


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


def _refused(sentence: str, id_: str = "request") -> dict[str, Any]:
    """The same shape as an answer, with no case and the reason in words."""
    return {"kind": {"name": "not read", "recommended": None, "sentence": sentence, "reasons": [], "warned": True}, "missing": [],
            "price_day": None, "growth_cut": False, "growth_cut_cases": [], "suggestions": [], "far_outside": [],
            "answer": {"refusals": [{"id": id_, "case": ALL_THREE, "sentence": sentence}], "warnings": [], "cases": {}, "price": None,
                       "implied": None, "sensitivity": None, "as_if": None, "effects": None, "peer_multiples": None, "notes": [], "order": None}}


def _market(raw: Any) -> dict[str, Any]:
    where = "The market"
    _keys(raw, ("close", "close_day", "risk_free", "risk_free_day", "today"), where)
    found = {name: _maybe(_AMOUNT if name in ("close", "risk_free") else _DATE)[1](raw[name], f"{where}, {name}") for name in raw}
    for value, day in (("close", "close_day"), ("risk_free", "risk_free_day")):
        if (found[value] is None) != (found[day] is None):
            raise NotADocument(f"{where}: {value} and {day} come together.")
    return found


def answer(plain: Any, held: settings.Settings | None = None) -> dict[str, Any]:
    """What the service answers. `plain`: {"document": the stored document, "market": {"close", "close_day", "risk_free"
    (percent), "risk_free_day", "today"}, each a text or null, "values": the owner's own values in the form of §4m
    (`shared`, `bear`, `base`, `bull`) or absent, "settings": the engine's settings of a request or absent}.
    Gives the kind of company, what is missing, the rules' suggestions with their reasons, and under `answer` the engine's
    own plain answer; the rules' warnings stand in its `notes`. What cannot be read is refused in words, in the same shape.
    Never raises for what `plain` says."""
    try:
        if not isinstance(plain, dict):
            raise NotADocument("The request is not a set of named values.")
        for key in plain:
            if key not in ("document", "market", "values", "settings"):
                raise NotADocument(f"The request holds {key!r}, which is not part of it.")
        for key in ("document", "market"):
            if key not in plain:
                raise NotADocument(f"The request has no {key}.")
        stored, market = from_document(plain["document"]), _market(plain["market"])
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
    theirs = [(one["id"], one["sentence"]) for one in result["warnings"]]
    back = {note: rule for rule, note in NOTE_IDS.items()}
    kept, seen = [], {sentence for _, sentence in theirs}
    for note in result["notes"]:
        pair = SAID_BY_THE_ENGINE.get(back.get(note["id"], note["id"]))
        if note["text"] in seen or (pair and any(id_ == pair[0] and sentence.startswith(pair[1]) for id_, sentence in theirs)):
            continue
        seen.add(note["text"])
        kept.append(note)
    result["notes"] = kept
    growth = next((far for far in found.far_outside if far.driver == "growth"), None)
    return {"kind": engine.to_plain(found.kind), "missing": list(found.missing),
            "price_day": in_words(market["close_day"]) if market["close_day"] else None,
            "growth_cut": bool(growth and growth.cut_by_limit), "growth_cut_cases": list(growth.cut_cases) if growth else [],
            "suggestions": [{"id": one.id, "case": one.case, "value": str(one.value), "why": one.why, "source": one.source, "date": one.date}
                            for one in found.suggestions],
            "far_outside": engine.to_plain(list(found.far_outside)), "answer": result}
