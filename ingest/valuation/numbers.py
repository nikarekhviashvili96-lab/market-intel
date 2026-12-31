"""Exact decimal arithmetic and the ONE rounding rule of the valuation (SPEC-0027 REQ-2702, ADR-0120 point 3).

Every number is a `Decimal` calculated in one fixed context; no binary float exists anywhere in the package, and the
context traps one that is mixed in. A number leaves the engine as a `Num`: its exact value and the text to show,
rounded half away from zero to the digits shown. The site prints the text and rounds nothing.
"""
from __future__ import annotations

from dataclasses import dataclass
from decimal import (
    ROUND_HALF_EVEN,
    ROUND_HALF_UP,
    Context,
    Decimal,
    DivisionByZero,
    FloatOperation,
    InvalidOperation,
    Overflow,
    localcontext,
)
from typing import Any

PRECISION = 50
CONTEXT = Context(
    prec=PRECISION,
    rounding=ROUND_HALF_EVEN,
    traps=[InvalidOperation, DivisionByZero, Overflow, FloatOperation],
)
# The largest input the engine takes has sixteen digits before the point; anything larger is not a number of a
# company, and it keeps every text within the context's precision.
LARGEST_EXPONENT = 15
# The size alone does not bound the work: "1." and a hundred thousand noughts is a small number. A number written as text is no
# longer than a number of a stored document (ingest/valuation_inputs/document.py, LONGEST_NUMBER).
LONGEST_TEXT = 80
MINUS = "\u2212"


def exact() -> Any:
    """The engine's own context, whatever context the caller has set."""
    return localcontext(CONTEXT)


def to_decimal(raw: object) -> Decimal | None:
    """A number as an exact decimal, or None when `raw` is not one.

    Accepted: an int, a Decimal, a string of digits. Refused: a float (it is not exact: 1.005 is not 1.005 in
    binary), a bool, NaN, an infinity, an empty string, digits grouped with "_", a number beyond sixteen digits before the
    point, and a text longer than eighty characters.
    """
    if isinstance(raw, bool):
        return None
    if isinstance(raw, int):
        number = Decimal(raw)
    elif isinstance(raw, Decimal):
        number = raw
    elif isinstance(raw, str):
        if len(raw) > LONGEST_TEXT or "_" in raw or not raw.strip():
            return None
        try:
            number = Decimal(raw.strip())
        except (InvalidOperation, ValueError):
            return None
    else:
        return None
    if not number.is_finite():
        return None
    if number != 0 and (number.adjusted() > LARGEST_EXPONENT or number.adjusted() < -2 * LARGEST_EXPONENT):
        return None
    return number


def text(value: Decimal, digits: int, signed: bool = False) -> str:
    """THE rounding rule: the exact value rounded half away from zero to `digits`, with thousands grouped.

    `signed` puts "+" before a positive difference or effect. Zero never carries a sign.
    """
    with exact():
        shown = value.quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP)
        body = f"{abs(shown):,.{digits}f}"
    if shown < 0:
        return MINUS + body
    if signed and shown > 0:
        return "+" + body
    return body


@dataclass(frozen=True)
class Num:
    """One number of the answer: the exact value, and its text by the one rounding rule."""

    exact: Decimal
    text: str


def num(value: Decimal, digits: int, signed: bool = False) -> Num:
    return Num(exact=value, text=text(value, digits, signed))
