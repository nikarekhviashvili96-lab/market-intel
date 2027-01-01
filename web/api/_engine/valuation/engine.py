"""The valuation of SPEC-0027: which value is used (§4m rules 1 to 8), what is refused, and the three cases.

`value(request)` is the one way in. It reads no file, no database, no network and no clock: the day of the price is
a figure of the request (ADR-0120). It raises nothing: what cannot be valued comes back as a `Refusal` with the
specification's fixed sentence, and an input that is missing is named, never filled.
"""
from __future__ import annotations

from dataclasses import dataclass, field, fields, replace
from datetime import date
from decimal import Decimal
from typing import Any

from . import core
from .model import (
    ALL,
    ALL_THREE,
    CASES,
    COST_OF_DEBT_FROM,
    DRIVERS,
    INPUTS,
    NO_SUGGESTION_FROM_OUTSIDE,
    WORDS,
    Answer,
    BridgeLine,
    CaseAnswer,
    CostOfCapital,
    EconomicProfit,
    Figures,
    InputAnswer,
    History,
    InputValue,
    KeepsReturn,
    Note,
    Peer,
    PeerFigures,
    Operating,
    Refusal,
    Request,
    ReturnRule,
    Settings,
    Shares,
    TerminalAnswer,
    Warning,
    YearLine,
)
from .numbers import Num, exact, num, text, to_decimal
from .sentences import (
    BETA_BELOW_ZERO,
    BORROW_BELOW,
    BOTH_DEBT_COSTS,
    COST_ABOVE_ZERO,
    DIRECT_LINE,
    DIRECT_LINE_NO_PARTS,
    HAND_EXAMPLE_RETURN,
    DILUTED_BELOW_BASIC,
    KEEPS_FINANCIAL,
    FINANCIAL,
    GROWTH_FOREVER,
    GROWTH_LINE,
    GROWTH_WHY,
    LINE_BELOW_ZERO,
    LOSSES_LEFT,
    MARGIN_BELOW_ZERO,
    MARGIN_WHOLE,
    MISSING,
    NAMES,
    NEAR_COST,
    NO_DILUTION,
    NO_PRICE,
    NO_RESULT,
    NOT_AN_INPUT,
    NOT_CARRIED,
    NOT_COUNTED_INVESTMENTS,
    NOT_COUNTED_PENSION,
    OUTSIDE_RANGE,
    PRICE_DAY_BEFORE,
    PRICE_WITHOUT_DAY,
    RANGE_MINE,
    RANGE_OWN_PAST,
    RANGE_STAND_IN,
    RELEVER,
    RETURN_AT_COST,
    RETURN_BELOW_GROWTH,
    RETURN_FALLS,
    RETURN_FALLS_LATER,
    RETURN_FALLS_NO_YEAR,
    RETURN_FEW,
    RETURN_GROWTH_BELOW_ZERO,
    RETURN_LIMIT_NOT_ABOVE,
    RETURN_MIDDLE_NOT_ABOVE,
    RETURN_MEDIAN_ONE_YEAR,
    RETURN_MEDIAN_YEARS,
    RETURN_TWICE_MEDIAN,
    RETURN_YEAR_NOT_ABOVE,
    RETURN_ZERO,
    REVENUE_FALL,
    SALES_TO_CAPITAL,
    SET_APART,
    SHARES_ABOVE_ZERO,
    SHARES_CHANGED,
    SPLIT,
    TAX_RATES_DIFFER,
    TERMINAL_ON_LOSS,
    TERMINAL_SHARE,
    WEIGHT_BELOW_ZERO,
    WEIGHTS,
)

HUNDRED = Decimal(100)
MOST_YEARS = 50
MOST_DIGITS = 6
DIGITS = {"percent": 1, "rate": 2, "number": 4, "times": 2, "shares": 3}
PER_SHARE_DIGITS = 2
FACTOR_DIGITS = 6
SHARE_WARNING = Decimal(5) / HUNDRED  # §4f step 12: more than 5% either way
SHARE_REFUSAL = Decimal(12) / Decimal(10)  # more than 1.2 times, or less than the count / 1.2
GROWTH_FOREVER_CAP = Decimal(3)  # §4d: the lower of the risk-free rate and 3%

NOT_COUNTED = {"long_term_investments": NOT_COUNTED_INVESTMENTS, "pension_deficit": NOT_COUNTED_PENSION}
# §4m, the table's last column: the sensible range of a value of mine, in the input's own unit
RANGES = {
    "growth": (-20, 60), "margin": (-30, 70), "sales_to_capital": (Decimal(2) / 10, 20), "wacc_direct": (3, 20),
    "risk_free": (0, 10), "beta_unlevered": (Decimal(3) / 10, 2), "relever_debt_weight": (0, 80),
    "equity_premium": (2, 10), "debt_spread": (0, 15), "tax_capital": (0, 40), "debt_weight": (0, 80),
    "tax_start": (0, 40), "tax_end": (0, 40),
}
BRIDGE_IDS = ("cash", "long_term_investments", "debt", "pension_deficit", "preferred_shares", "minority_interests")
TERMINAL_SHARE_LIMIT = Decimal(75)  # §4d: above 75% of the value of the operating assets, a warning
RETURN_LIMIT = Decimal(30)  # §4d, rule A: no return on new capital starts above 30% (a judgement, as the 5 years of the halving are)
RETURNS_ASKED = 5  # and the rule asks for five yearly returns of the company's own


@dataclass(frozen=True)
class Start:
    """§4d, rule A, asked of one run: its points 2 and 3. Every rate in percent."""

    count: int
    middle: Decimal | None
    year_last: Decimal | None  # EBIT(10) x (1 - tax(10)) / IC(9); None where IC(9) is at or below zero
    start: Decimal | None  # R0; None: the rule does not reach this run, and new capital earns its cost
    why: str  # "falls", or why not: "few", "middle", "shrinks", "year", "limit"


def start_of_return(returns: tuple[Decimal, ...], cost: Decimal, forever: Decimal, last: core.Year) -> Start:
    """Who qualifies, and the start: the lowest of the middle of five own returns, the return the forecast itself shows
    in its last year, and 30%. Asked anew of every run, with that run's cost of capital, growth for ever and forecast."""
    count = len(returns)
    year_last = None if last.capital_opening <= 0 else last.ebit * (1 - last.tax_rate) / last.capital_opening * HUNDRED
    if count < RETURNS_ASKED:
        return Start(count, None, year_last, None, "few")
    middle = sorted(returns)[RETURNS_ASKED // 2]
    if middle <= cost:
        return Start(count, middle, year_last, None, "middle")
    if forever < 0:
        return Start(count, middle, year_last, None, "shrinks")
    start = min(one for one in (middle, year_last, RETURN_LIMIT) if one is not None)
    if start <= cost:  # a return never starts below its cost and rises
        return Start(count, middle, year_last, None, "year" if year_last is not None and year_last <= cost else "limit")
    return Start(count, middle, year_last, start, "falls")


@dataclass
class _Book:
    """The values of a request, by whose they are."""

    suggestion: dict[tuple[str, str], Any] = field(default_factory=dict)
    mine: dict[tuple[str, str], Any] = field(default_factory=dict)
    typed: dict[tuple[str, str], dict[int, Decimal]] = field(default_factory=dict)
    meta: dict[str, InputValue] = field(default_factory=dict)
    refusals: list[Refusal] = field(default_factory=list)
    growth_held: int = 0  # so many first years stand at the start of the path itself (core.growth_path)
    growth_keeps: Decimal = core.SEVEN_TENTHS


@dataclass
class _Facts:
    revenue: Decimal
    margin: Decimal
    capital: Decimal
    balance_day: date
    price: Decimal | None
    price_day: date | None
    leases: Decimal | None
    last_growth: Decimal | None = None
    last_sales: Decimal | None = None  # sales to capital of year 0 itself
    sales_history: tuple[Decimal, ...] = ()  # the yearly sales to capital behind the rule, oldest first
    stand_ins: tuple[str, ...] = ()  # the drivers whose suggestions are not made from the company's own years
    roic_median: Decimal | None = None
    roic_median_years: int | None = None
    roic_note: str = ""
    returns: tuple[Decimal, ...] = ()  # §4d, rule A: the newest yearly returns on capital, at most five, oldest first
    growth_history: tuple[Decimal, ...] = ()  # REQ-2758: the company's own yearly growth rates behind the start, oldest first
    noted: tuple[str, ...] = ()  # the ids the caller's own notes speak of
    cover: Decimal | None = None
    averages: bool = False  # both the diluted and the basic number of the report are there
    cover_day: str = ""
    diluted: Decimal | None = None
    basic: Decimal | None = None
    newest: Decimal | None = None
    newest_day: str = ""


@dataclass
class _State:
    """What one case uses, kept so that `around.py` can value the same case again with one thing changed."""

    sliders: dict[str, Any]
    tax_start: Decimal
    tax_end: Decimal
    cost: Decimal
    forever: Decimal
    new_return: Decimal
    amounts: dict[str, Decimal]
    count: Decimal | None
    carry_rate: Decimal | None
    timing: str
    direct: bool
    falls: bool = False  # §4d, rule A: `new_return` is only the start, and the part above the cost halves every 5 years
    each: bool = False  # a value per share is shown
    priced: bool = False  # and it is carried to the day of the price
    days: int | None = None


def value(request: Request) -> Answer:
    """The whole valuation of one request. Never raises."""
    with exact():
        made: list[Any] = []  # the finished forecast's own tools, for the one line of "Why they differ"
        try:
            answer = _value(request, made)
        except ArithmeticError:
            answer = Answer(refusals=(Refusal("calculation", ALL_THREE, NO_RESULT),), warnings=(), cases={})
        financial = isinstance(request, Request) and isinstance(request.figures, Figures) \
            and request.figures.financial is not False  # §4a, REQ-2704: refused like the headline, no check at all
        if isinstance(request, Request) and request.peers is not None and not financial:
            from .peers import check  # §4i: beside the headline, after it, and with no way into it (identity 9)

            answer = replace(answer, peer_multiples=check(request.peers, made[0].growth_at if made else None))
        if made and isinstance(request.settings, Settings) and request.settings.lab:
            from . import lab  # beside the answer, after it: the lab reads the answer and changes no value of it

            try:
                answer = replace(answer, lab=lab.build(made[0], answer, lab.read_parts(request.settings.lab) or ()))
            except ArithmeticError:
                answer = replace(answer, lab={"parts": [], "reason": NO_RESULT})
        return answer


# What a request that arrives as a document may say. `return_new_capital`, `years` and `growth_years` are not among
# the settings: they are the hand examples' own, and only code that builds a `Settings` itself can set them
# (reviews of 2026-12-30). A valuation asked for by a document has ten years, five of them of growth.
# `growth_held` is the same: no document can hold growth level.
SETTINGS_OF_A_DOCUMENT = ("money_digits", "implied_driver", "searches", "lab")


def request_from_document(plain: Any) -> tuple[Request | None, tuple[Refusal, ...]]:
    """A request that arrives as plain data (JSON): `figures` (with `shares`), `values` (a list of
    {id, value, whose, case, year, source, date}), and optionally `document` (§4m's own), `settings` and `peers`
    (with a list `peers`). A key this function does not know is refused, never dropped; with a refusal there is no
    request. The numbers themselves are judged by `value`."""
    refused: list[Refusal] = []

    def built(kind: Any, content: Any, where: str, allowed: tuple[str, ...] | None = None) -> Any:
        names = allowed if allowed is not None else tuple(f.name for f in fields(kind))
        if not isinstance(content, dict):
            refused.append(Refusal(where, ALL_THREE, NOT_AN_INPUT.format(id=where)))
            return None
        for key in content:
            if key not in names:
                refused.append(Refusal(str(key), ALL_THREE, NOT_AN_INPUT.format(id=key)))
        try:
            return kind(**{key: worth for key, worth in content.items() if key in names})
        except TypeError:  # a part without what it cannot be without: a value with no id, a peer with no name
            refused.append(Refusal(where, ALL_THREE, NOT_AN_INPUT.format(id=where)))
            return None

    if not isinstance(plain, dict):
        return None, (Refusal("request", ALL_THREE, NOT_AN_INPUT.format(id="request")),)
    for key in plain:
        if key not in ("figures", "values", "document", "settings", "peers", "history", "notes"):
            refused.append(Refusal(str(key), ALL_THREE, NOT_AN_INPUT.format(id=key)))
    raw = plain.get("figures")
    figures = built(Figures, raw, "figures")
    if figures is not None and raw.get("shares") is not None:
        figures = replace(figures, shares=built(Shares, raw["shares"], "shares"))
    values = plain.get("values")
    if not isinstance(values, (list, tuple)):
        refused.append(Refusal("values", ALL_THREE, NOT_AN_INPUT.format(id="values")))
        values = ()
    rows = tuple(built(InputValue, row, "values") for row in values)
    if any(isinstance(row, InputValue) and not isinstance(row.id, str) for row in rows):
        refused.append(Refusal("values", ALL_THREE, NOT_AN_INPUT.format(id="values")))
    settings = Settings()
    if plain.get("settings") is not None:
        settings = built(Settings, plain["settings"], "settings", SETTINGS_OF_A_DOCUMENT)
    peers = None
    if plain.get("peers") is not None:
        peers = built(PeerFigures, plain["peers"], "peers")
        listed = plain["peers"].get("peers", ()) if isinstance(plain["peers"], dict) else ()
        if peers is not None:
            if not isinstance(listed, (list, tuple)):
                refused.append(Refusal("peers", ALL_THREE, NOT_AN_INPUT.format(id="peers")))
                listed = ()
            peers = replace(peers, peers=tuple(built(Peer, one, "peers") for one in listed))
    history = None if plain.get("history") is None else built(History, plain["history"], "history")
    notes = () if plain.get("notes") is None else plain["notes"]
    if not isinstance(notes, (list, tuple)):
        refused.append(Refusal("notes", ALL_THREE, NOT_AN_INPUT.format(id="notes")))
        notes = ()
    notes = tuple(built(Note, one, "notes") for one in notes)
    if refused:
        return None, tuple(refused)
    return Request(figures, rows, settings, plain.get("document"), peers, history, notes), ()


def value_of_document(plain: Any) -> Answer:
    """`value` for a request that arrives as plain data. Never raises."""
    request, refused = request_from_document(plain)
    if request is None:
        return Answer(refusals=refused, warnings=(), cases={})
    return value(request)


def values_from_document(document: Any) -> tuple[tuple[InputValue, ...], tuple[Refusal, ...]]:
    """§4m's document of the owner's values: `shared: {id: value}` and, for each of `bear`, `base`, `bull`,
    `{id: value}` with typed years under `years: {driver: {year: value}}`. Returns the values of mine and what of
    the document's own shape was refused; the values themselves are judged by `value`."""
    values: list[InputValue] = []
    refused: list[Refusal] = []
    if not isinstance(document, dict):
        return (), (Refusal("document", ALL_THREE, NOT_AN_INPUT.format(id="document")),)
    for part, content in document.items():
        case = ALL if part == "shared" else part
        if case not in (ALL, *CASES) or not isinstance(content, dict):
            refused.append(Refusal(str(part), ALL_THREE, NOT_AN_INPUT.format(id=part)))
            continue
        for key, raw in content.items():
            if key == "years" and case != ALL:
                if not isinstance(raw, dict) or not all(isinstance(v, dict) for v in raw.values()):
                    refused.append(Refusal("years", case, NOT_AN_INPUT.format(id="years")))
                    continue
                for driver, by_year in raw.items():
                    for year, typed in by_year.items():
                        number = to_decimal(year) if isinstance(year, str) else None
                        year = int(number) if number is not None and number == number.to_integral_value() else year
                        values.append(InputValue(str(driver), typed, whose="mine", case=case, year=year))
            else:
                values.append(InputValue(str(key), raw, whose="mine", case=case))
    return tuple(values), tuple(refused)


# -------------------------------------------------------------------------------------------- reading a request
def _whole(raw: Any, least: int, most: int) -> int | None:
    if isinstance(raw, bool) or not isinstance(raw, int) or not least <= raw <= most:
        return None
    return raw


def _day(raw: Any) -> date | None:
    if not isinstance(raw, str):
        return None
    try:
        return date.fromisoformat(raw)
    except ValueError:
        return None


def _facts(figures: Figures, refuse: Any) -> _Facts | None:
    numbers: dict[str, Decimal | None] = {}
    for name in ("revenue", "operating_margin", "invested_capital"):
        raw = getattr(figures, name)
        numbers[name] = to_decimal(raw)
        if raw is None:
            refuse(name, MISSING.format(name=name))
        elif numbers[name] is None or (name == "revenue" and numbers[name] < 0):
            refuse(name, NOT_AN_INPUT.format(id=name))
    balance_day = _day(figures.balance_day)
    if figures.balance_day is None:
        refuse("balance_day", MISSING.format(name="balance_day"))
    elif balance_day is None:
        refuse("balance_day", NOT_AN_INPUT.format(id="balance_day"))
    optional: dict[str, Decimal | None] = {}
    for name, positive in (("price", True), ("operating_lease_liabilities", False), ("last_growth", False),
                           ("last_sales_to_capital", False)):
        raw = getattr(figures, name)
        optional[name] = to_decimal(raw)
        if raw is not None and (optional[name] is None or (positive and optional[name] <= 0)):
            refuse(name, NOT_AN_INPUT.format(id=name))
    price_day = _day(figures.price_day)
    if figures.price_day is not None and price_day is None:
        refuse("price_day", NOT_AN_INPUT.format(id="price_day"))
    counts: dict[str, Decimal | None] = {}
    days: dict[str, str] = {}
    shares = figures.shares
    if shares is not None and not isinstance(shares, Shares):
        refuse("shares", NOT_AN_INPUT.format(id="shares"))
    elif shares is not None:
        for name in ("cover", "diluted_average", "basic_average", "newest_cover"):
            raw = getattr(shares, name)
            counts[name] = to_decimal(raw)
            if raw is not None and (counts[name] is None or counts[name] <= 0):
                refuse(name, NOT_AN_INPUT.format(id=name))
        for name in ("cover_day", "newest_cover_day"):
            raw = getattr(shares, name)
            if raw is not None and _day(raw) is None:
                refuse(name, NOT_AN_INPUT.format(id=name))
            days[name] = raw if isinstance(raw, str) else ""
    if None in (numbers["revenue"], numbers["operating_margin"], numbers["invested_capital"], balance_day):
        return None
    averages = None not in (counts.get("diluted_average"), counts.get("basic_average"))
    return _Facts(
        revenue=numbers["revenue"], margin=numbers["operating_margin"], capital=numbers["invested_capital"],
        balance_day=balance_day, price=optional["price"], price_day=price_day,
        leases=optional["operating_lease_liabilities"], last_growth=optional["last_growth"],
        last_sales=optional["last_sales_to_capital"],
        cover=counts.get("cover"), averages=averages, cover_day=days.get("cover_day", ""),
        diluted=counts.get("diluted_average"), basic=counts.get("basic_average"),
        newest=counts.get("newest_cover"), newest_day=days.get("newest_cover_day", ""),
    )


def _book(values: Any, years: int) -> _Book:
    book = _Book()
    for item in values:
        if not isinstance(item, InputValue) or not isinstance(item.id, str):
            book.refusals.append(Refusal("values", ALL_THREE, NOT_AN_INPUT.format(id="values")))
            continue
        label = item.id if item.year is None else f"{item.id}_year_{item.year}"
        scope = item.case if isinstance(item.case, str) and item.case in CASES else ALL_THREE

        def refuse(label: str = label, scope: str = scope) -> None:
            book.refusals.append(Refusal(label, scope, NOT_AN_INPUT.format(id=label)))

        known = item.id in INPUTS or item.id == COST_OF_DEBT_FROM
        if not known or item.whose not in ("suggestion", "mine") or not isinstance(item.case, str) \
                or item.case not in (ALL, *CASES):
            refuse()
            continue
        driver = item.id in DRIVERS
        if driver != (item.case != ALL) and (driver or item.whose == "suggestion"):
            refuse()  # a driver always belongs to one case; every other input has one suggestion for all three
            continue
        if item.whose == "suggestion" and (item.id in NO_SUGGESTION_FROM_OUTSIDE or item.year is not None):
            refuse()
            continue
        if item.id in WORDS:
            worth: Any = item.value if isinstance(item.value, str) and item.value in WORDS[item.id] else None
        else:
            worth = to_decimal(item.value)
        if worth is None:
            refuse()
            continue
        if item.year is not None:
            year = _whole(item.year, 1, years)
            if not driver or year is None:
                refuse()
                continue
            typed = book.typed.setdefault((item.id, item.case), {})
            if year in typed:
                refuse()
                continue
            typed[year] = worth
            continue
        store = book.suggestion if item.whose == "suggestion" else book.mine
        if (item.id, item.case) in store:
            refuse()
            continue
        store[(item.id, item.case)] = worth
        if item.whose == "suggestion":
            book.meta[item.id] = item
    return book


def _value(request: Request, made: list[Any]) -> Answer:
    general: list[Refusal] = []

    def refuse(rid: str, sentence: str) -> None:
        general.append(Refusal(rid, ALL_THREE, sentence))

    blank = {name: CaseAnswer(name=name) for name in CASES}
    if not isinstance(request, Request):
        refuse("request", NOT_AN_INPUT.format(id="request"))
        return Answer(refusals=tuple(general), warnings=(), cases=blank)
    figures, settings, values = request.figures, request.settings, request.values
    if not isinstance(figures, Figures):
        refuse("figures", NOT_AN_INPUT.format(id="figures"))
    if not isinstance(values, (tuple, list)):
        refuse("values", NOT_AN_INPUT.format(id="values"))
    years = growth_years = money = None
    if not isinstance(settings, Settings):
        refuse("settings", NOT_AN_INPUT.format(id="settings"))
    else:
        years = _whole(settings.years, 1, MOST_YEARS)
        growth_years = _whole(settings.growth_years, 1, years or 0)
        growth_held = _whole(settings.growth_held, 0, years or 0)
        money = _whole(settings.money_digits, 0, MOST_DIGITS)
        for name, read in (("years", years), ("growth_years", growth_years), ("growth_held", growth_held), ("money_digits", money)):
            if read is None:
                refuse(name, NOT_AN_INPUT.format(id=name))
        fixed_return = to_decimal(settings.return_new_capital)
        if settings.return_new_capital is not None and fixed_return is None:
            refuse("return_new_capital", NOT_AN_INPUT.format(id="return_new_capital"))
        if not isinstance(settings.implied_driver, str) or settings.implied_driver not in ("growth", "margin"):
            refuse("implied_driver", NOT_AN_INPUT.format(id="implied_driver"))
        if settings.searches is not True and settings.searches is not False:
            refuse("searches", NOT_AN_INPUT.format(id="searches"))
        from .lab import read_parts

        if read_parts(settings.lab) is None:
            refuse("lab", NOT_AN_INPUT.format(id="lab"))
    if general:
        return Answer(refusals=tuple(general), warnings=(), cases=blank)
    if figures.financial is not False:
        # §4a, REQ-2704: refused in the engine itself, whatever is asked; anything but a plain "no" counts as yes
        return Answer(refusals=(Refusal("method", ALL_THREE, FINANCIAL),), warnings=(), cases={},
                      keeps_return=KeepsReturn(reason=KEEPS_FINANCIAL))
    facts = _facts(figures, refuse)
    history = History() if request.history is None else request.history
    median = median_years = None
    note = ""
    sales_history: tuple[Decimal, ...] = ()
    returns: tuple[Decimal, ...] = ()
    growth_history: tuple[Decimal, ...] = ()
    if not isinstance(history, History):
        refuse("history", NOT_AN_INPUT.format(id="history"))
    else:
        median = to_decimal(history.return_on_capital_median)
        if history.return_on_capital_median is not None and median is None:
            refuse("return_on_capital_median", NOT_AN_INPUT.format(id="return_on_capital_median"))
        median_years = _whole(history.return_on_capital_years, 0, MOST_YEARS)
        if history.return_on_capital_years is not None and median_years is None:
            refuse("return_on_capital_years", NOT_AN_INPUT.format(id="return_on_capital_years"))
        note = history.return_on_capital_note or ""
        if not isinstance(note, str):
            refuse("return_on_capital_note", NOT_AN_INPUT.format(id="return_on_capital_note"))
        yearly = history.sales_to_capital_values
        if yearly is not None:
            read = [to_decimal(one) for one in yearly] if isinstance(yearly, (list, tuple)) else [None]
            if None in read:
                refuse("sales_to_capital_values", NOT_AN_INPUT.format(id="sales_to_capital_values"))
            else:
                sales_history = tuple(read)
        yearly = history.return_on_capital_values
        if yearly is not None:
            read = [to_decimal(one) for one in yearly] if isinstance(yearly, (list, tuple)) else [None]
            if None in read:
                refuse("return_on_capital_values", NOT_AN_INPUT.format(id="return_on_capital_values"))
            else:
                returns = tuple(read[-RETURNS_ASKED:])
        yearly = history.growth_values
        if yearly is not None:
            read = [to_decimal(one) for one in yearly] if isinstance(yearly, (list, tuple)) else [None]
            if None in read:
                refuse("growth_values", NOT_AN_INPUT.format(id="growth_values"))
            else:
                growth_history = tuple(read)
    notes = request.notes if isinstance(request.notes, (list, tuple)) else None
    if notes is None or not all(isinstance(n, Note) and isinstance(n.id, str) and isinstance(n.text, str)
                                for n in notes):
        refuse("notes", NOT_AN_INPUT.format(id="notes"))
        notes = ()
    if general or facts is None:
        return Answer(refusals=tuple(general), warnings=(), cases=blank, notes=tuple(notes))
    facts.roic_median, facts.roic_median_years, facts.roic_note = median, median_years, note
    facts.sales_history = sales_history
    facts.returns = returns
    facts.growth_history = growth_history
    if isinstance(history, History) and history.stand_ins is not None:
        if isinstance(history.stand_ins, (list, tuple)) and all(one in ("growth", "margin") for one in history.stand_ins):
            facts.stand_ins = tuple(history.stand_ins)  # anything else names no driver, and the sentence is said as before
    facts.noted = tuple(n.id for n in notes if n.text.strip())  # a note that says nothing stands for nothing
    mine, refused = ((), ()) if request.document is None else values_from_document(request.document)
    book = _book([*values, *mine], years)
    book.growth_held = growth_held
    book.refusals.extend(refused)  # the refusals of the document's own shape arrive with the answer
    cases: dict[str, CaseAnswer] = {}
    for name in CASES:
        one = _Case(name, book, facts, years, growth_years, money, fixed_return)
        try:
            cases[name] = one.answer()
        except ArithmeticError:
            cases[name] = CaseAnswer(name=name, refusals=(Refusal("calculation", name, NO_RESULT),))
            one.state = None
        if name == "base":
            base = one
    def once(lines: list[Any], kind: Any) -> tuple[Any, ...]:
        """The general list: what all three cases say in the same words stands once, for all three."""
        out: list[Any] = []
        for line in lines:
            alike = [one for one in lines if (one.id, one.sentence) == (line.id, line.sentence)]
            shared = kind(line.id, ALL_THREE, line.sentence)
            if {one.case for one in alike} >= set(CASES):
                line = shared
            if line not in out:
                out.append(line)
        return tuple(out)

    refusals = once([r for case in cases.values() for r in case.refusals], Refusal)
    warnings = once([w for case in cases.values() for w in case.warnings], Warning)
    price = None if facts.price is None else num(facts.price, PER_SHARE_DIGITS)
    from .around import Around  # here, not above: around.py builds on this file

    around = Around(book, facts, years, growth_years, money, fixed_return, cases, base, settings.implied_driver)
    around.searches = settings.searches
    made.append(around)
    keeps = around.keeps_return()
    return Answer(refusals=refusals, warnings=warnings, cases=cases, price=price, notes=tuple(notes),
                  effects=around.effects(), as_if=around.as_if(), implied=around.implied(),
                  sensitivity=around.sensitivity(), order=around.order(), keeps_return=keeps,
                  gap=around.gap(keeps), range_line=_range_line(cases, book, facts),
                  margin_line=around.margin_half_way(), steady_line=around.steady())


def _range_line(cases: dict[str, CaseAnswer], book: _Book, facts: _Facts) -> str | None:
    """REQ-2735: which of the three sentences on the range stands beside Bear, Base and Bull, or none."""
    worth = [case.per_share_price_day or case.per_share_balance_day for case in cases.values()]
    if len(worth) != len(CASES) or None in worth or len({one.text for one in worth}) == 1:
        return None
    for name in ("bear", "bull"):
        for driver in ("growth", "margin"):
            if cases[name].inputs[driver].origin == "mine" or book.typed.get((driver, name)):
                return RANGE_MINE
    return RANGE_STAND_IN if facts.stand_ins else RANGE_OWN_PAST


# ---------------------------------------------------------------------------------------------------- one case
class _Case:
    def __init__(self, name: str, book: _Book, facts: _Facts, years: int, growth_years: int, money: int,
                 fixed_return: Decimal | None = None) -> None:
        self.name, self.book, self.facts, self.fixed_return = name, book, facts, fixed_return
        self.years, self.growth_years, self.money = years, growth_years, money
        self.refusals: list[Refusal] = [r for r in book.refusals if r.case in (name, ALL_THREE)]
        self.warnings: list[Warning] = []
        self.rows: dict[str, InputAnswer] = {}
        self.state: _State | None = None

    # -- small tools
    def refuse(self, rid: str, sentence: str) -> None:
        refusal = Refusal(rid, self.name, sentence)
        if refusal not in self.refusals:
            self.refusals.append(refusal)

    def missing(self, rid: str) -> None:
        if not any(r.id == rid for r in self.refusals):
            self.refuse(rid, MISSING.format(name=INPUTS[rid][1]))

    def warn(self, wid: str, sentence: str) -> None:
        self.warnings.append(Warning(wid, self.name, sentence))

    def shown(self, rid: str, worth: Any) -> Num | str | None:
        if worth is None or isinstance(worth, str):
            return worth
        kind = INPUTS[rid][0]
        return num(worth, self.money if kind == "money" else DIGITS[kind])

    def mine(self, rid: str) -> tuple[Any, str | None]:
        if (rid, self.name) in self.book.mine:
            return self.book.mine[(rid, self.name)], self.name
        if rid not in DRIVERS and (rid, ALL) in self.book.mine:
            return self.book.mine[(rid, ALL)], ALL_THREE
        return None, None

    def suggested(self, rid: str) -> Any:
        return self.book.suggestion.get((rid, self.name if rid in DRIVERS else ALL))

    def put(self, rid: str, suggestion: Any, used: Any, origin: str, scope: str | None = None,
            mine: Any = None) -> None:
        meta = self.book.meta.get(rid)
        self.rows[rid] = InputAnswer(
            id=rid, suggestion=self.shown(rid, suggestion), used=self.shown(rid, used), origin=origin, scope=scope,
            mine=self.shown(rid, mine), source=meta.source if meta else None, date=meta.date if meta else None)

    def plain(self, rid: str, suggestion: Any = None, absent: str = "missing") -> Any:
        """§4m rule 8: the case's own value of mine; else the value of mine for all three; else the suggestion."""
        own, scope = self.mine(rid)
        suggestion = self.suggested(rid) if suggestion is None else suggestion
        if own is not None:
            self.put(rid, suggestion, own, "mine", scope, own)
            return own
        self.put(rid, suggestion, suggestion, "suggestion" if suggestion is not None else absent)
        return suggestion

    # -- the answer
    def answer(self) -> CaseAnswer:
        f, name = self.facts, self.name
        risk_free = self.plain("risk_free")
        beta_u = self.plain("beta_unlevered")
        premium = self.plain("equity_premium")
        tax_capital = self.plain("tax_capital")
        tax_start, tax_end = self.plain("tax_start"), self.plain("tax_end")
        timing = self.plain("timing", "middle")
        sliders = {driver: self.plain(driver) for driver in DRIVERS}

        # rule 3: the weights
        debt_s = self.suggested("debt_weight")
        equity_s = None if debt_s is None else HUNDRED - debt_s
        (debt_m, debt_scope), (equity_m, equity_scope) = self.mine("debt_weight"), self.mine("equity_weight")
        if debt_m is not None and equity_m is not None:
            debt_w, equity_w = debt_m, equity_m
            self.put("debt_weight", debt_s, debt_m, "mine", debt_scope, debt_m)
            self.put("equity_weight", equity_s, equity_m, "mine", equity_scope, equity_m)
            if text(debt_m + equity_m, 1) != text(HUNDRED, 1):
                self.refuse("debt_weight", WEIGHTS.format(sum=text(debt_m + equity_m, 1)))
        elif debt_m is not None:
            debt_w, equity_w = debt_m, HUNDRED - debt_m
            self.put("debt_weight", debt_s, debt_m, "mine", debt_scope, debt_m)
            self.put("equity_weight", equity_s, equity_w, "follows")
        elif equity_m is not None:
            debt_w, equity_w = HUNDRED - equity_m, equity_m
            self.put("equity_weight", equity_s, equity_m, "mine", equity_scope, equity_m)
            self.put("debt_weight", debt_s, debt_w, "follows")
        else:
            debt_w, equity_w = debt_s, equity_s
            origin = "suggestion" if debt_s is not None else "missing"
            self.put("debt_weight", debt_s, debt_s, origin)
            self.put("equity_weight", equity_s, equity_s, origin)

        # rule 4: one debt weight or two
        relever_m, relever_scope = self.mine("relever_debt_weight")
        if relever_m is not None:
            relever = relever_m
            self.put("relever_debt_weight", debt_w, relever_m, "mine", relever_scope, relever_m)
        else:
            relever = debt_w
            origin = "missing" if debt_w is None else (
                "suggestion" if self.rows["debt_weight"].origin == "suggestion" else "follows")
            self.put("relever_debt_weight", debt_w, debt_w, origin)

        # rule 5: the cost of debt or its spread
        (spread_m, spread_scope), (cost_m, cost_scope) = self.mine("debt_spread"), self.mine("cost_of_debt")
        spread_s = self.suggested("debt_spread")
        marked, _ = self.mine(COST_OF_DEBT_FROM)
        if cost_m is not None and not (spread_m is not None and marked == "spread"):
            debt_cost = cost_m
            self.put("cost_of_debt", None, cost_m, "mine", cost_scope, cost_m)
            self.put("debt_spread", spread_s, None if risk_free is None else cost_m - risk_free, "not used",
                     spread_scope, spread_m)
            if spread_m is not None and marked is None:
                self.warn("cost_of_debt", BOTH_DEBT_COSTS)
        else:
            spread = self.plain("debt_spread")
            debt_cost = None if spread is None or risk_free is None else risk_free + spread
            if cost_m is not None:
                self.put("cost_of_debt", None, cost_m, "not used", cost_scope, cost_m)
            else:
                self.put("cost_of_debt", None, debt_cost, "follows" if debt_cost is not None else "missing")

        # the hard refusals of the parts stand whether or not the parts are used: a refused value is not kept
        if beta_u is not None and beta_u < 0:
            self.refuse("beta_unlevered", BETA_BELOW_ZERO)
        if relever is not None and relever >= HUNDRED:
            self.refuse("relever_debt_weight", RELEVER)

        # rule 1: the cost of capital from its parts
        absent = [rid for rid, worth in (("risk_free", risk_free), ("equity_premium", premium),
                                         ("beta_unlevered", beta_u), ("tax_capital", tax_capital),
                                         ("debt_weight", debt_w)) if worth is None]
        if not absent and debt_w != 0 and debt_cost is None:
            absent.append("debt_spread")
        beta = equity_cost = parts = None
        if not absent and not self.refusals_of("beta_unlevered", "relever_debt_weight"):
            beta = core.beta_with_debt(beta_u, tax_capital / HUNDRED, relever / HUNDRED)
            equity_cost = core.cost_of_equity(risk_free, beta, premium)
            parts = core.wacc(equity_w / HUNDRED, equity_cost, debt_w / HUNDRED, debt_cost or Decimal(0),
                              tax_capital / HUNDRED)

        # rule 2: set directly, it beats the parts
        direct, direct_scope = self.mine("wacc_direct")
        self.put("wacc_direct", None, direct, "mine" if direct is not None else "suggestion", direct_scope, direct)
        if direct is not None:
            cost = direct
            if direct <= 0:
                self.refuse("wacc_direct", COST_ABOVE_ZERO)
        else:
            cost = parts
            for rid in absent:
                self.missing(rid)
            if parts is not None and parts <= 0:
                self.refuse("wacc", COST_ABOVE_ZERO)
        # One rule (the owner, 2026-12-31): the value is carried at the cost of equity of the parts, whether the cost of
        # capital comes from them or is set directly, so that a cost set at what the parts give is the same value.
        # Only where a part is missing, and so no cost of equity is, it is carried at the cost set directly.
        carry_rate = equity_cost if equity_cost is not None else direct

        # §4d: growth for ever and the return on new capital
        forever_s = None if risk_free is None else min(risk_free, GROWTH_FOREVER_CAP)
        forever = self.plain("growth_forever", forever_s)
        if forever is None:
            self.missing("risk_free")
        elif forever <= -HUNDRED:
            self.refuse("growth_forever", REVENUE_FALL)  # REQ-2727: growth at or below -100% has no result
        new_return = self.plain("return_new_capital", cost if self.fixed_return is None else self.fixed_return)
        if cost is not None and cost > 0 and forever is not None and forever >= cost:
            self.refuse("growth_forever", GROWTH_FOREVER.format(g=text(forever, 2), w=text(cost, 2)))
        if new_return is not None and new_return == 0 and forever is not None and forever != 0:
            self.refuse("return_new_capital", RETURN_ZERO)

        for rid, worth in (("tax_start", tax_start), ("tax_end", tax_end)):
            if worth is None:
                self.missing(rid)

        # rule 7: a typed year beats its slider; the path does not bend around it
        paths: dict[str, list[Decimal]] = {}
        origins: dict[str, list[str]] = {}
        for driver in DRIVERS:
            typed = self.book.typed.get((driver, name), {})
            slider = sliders[driver]
            if slider is None and len(typed) < self.years:
                self.missing(driver)
            path: list[Decimal] = []
            for year in range(1, self.years + 1):
                if year in typed:
                    worth = typed[year]
                elif slider is None or (driver == "growth" and forever is None):
                    worth = None
                elif driver == "growth":
                    worth = core.growth_path(slider, forever, year, self.book.growth_held, self.book.growth_keeps)
                elif driver == "margin":
                    worth = core.margin_path(slider, f.margin, year, self.growth_years)
                else:
                    worth = slider
                path.append(worth)
            for rid, floor, sentence in (("growth", -HUNDRED, REVENUE_FALL), ("sales_to_capital", Decimal(0),
                                                                             SALES_TO_CAPITAL)):
                if driver != rid:
                    continue
                if slider is not None and slider <= floor and len(typed) < self.years:
                    self.refuse(rid, sentence)
                for year, worth in typed.items():
                    if worth <= floor:
                        self.refuse(f"{rid}_year_{year}", sentence)
            paths[driver] = path
            slider_origin = self.rows[driver].origin
            origins[driver] = ["mine" if year in typed else slider_origin for year in range(1, self.years + 1)]

        # §4f: the bridge's amounts and the count of shares
        amounts: dict[str, Decimal] = {}
        for rid in ("cash", "debt", "preferred_shares", "minority_interests"):
            amounts[rid] = self.plain(rid)
            if amounts[rid] is None:
                self.missing(rid)
        for rid in ("long_term_investments", "pension_deficit"):
            worth = self.plain(rid, absent="not counted")
            if worth is None and rid not in f.noted:  # the caller's own note says it, with its reason
                self.warn(rid, NOT_COUNTED[rid])
            amounts[rid] = worth if worth is not None else Decimal(0)
        if f.cover is None:
            count_s = None
        elif not f.averages:
            count_s = f.cover  # §4h: the count without dilution, with its warning below
        else:
            count_s = core.shares_of_the_balance_sheet_day(f.cover, f.diluted, f.basic)
        count = self.plain("share_count", count_s)
        count_mine = self.rows["share_count"].origin == "mine"
        if not count_mine and f.cover is not None and not f.averages:
            self.warn("share_count", NO_DILUTION)
        elif not count_mine and f.cover is not None and f.diluted < f.basic:
            self.warn("share_count", DILUTED_BELOW_BASIC.format(diluted=text(f.diluted, DIGITS["shares"]),
                                                                basic=text(f.basic, DIGITS["shares"])))
        if count_mine and count <= 0:
            self.refuse("share_count", SHARES_ABOVE_ZERO)

        if self.refusals:
            return CaseAnswer(name=name, refusals=tuple(self.refusals), warnings=tuple(self.warnings),
                              inputs=self.rows)

        # ------------------------------------------------- what stands on weak ground is said (§4m, §4j)
        self.sensible(risk_free, cost, forever, new_return)
        if relever_m is not None:
            self.warn("relever_debt_weight", SET_APART.format(a=text(relever, 1), b=text(debt_w, 1)))
        if tax_capital is not None and tax_capital != tax_end:
            self.warn("tax_capital", TAX_RATES_DIFFER.format(a=text(tax_capital, 1), b=text(tax_end, 1)))
        if f.margin < 0:
            self.warn("margin_year_0", MARGIN_BELOW_ZERO.format(margin=text(f.margin, 1)))
        if cost - forever < 1:
            self.warn("growth_forever", NEAR_COST.format(g=text(forever, 2), w=text(cost, 2)))
        if self.fixed_return is not None:
            self.warn("settings", HAND_EXAMPLE_RETURN.format(r=text(self.fixed_return, 2)))

        self.state = _State(sliders=sliders, tax_start=tax_start, tax_end=tax_end, cost=cost, forever=forever,
                            new_return=new_return, amounts=amounts, count=count, carry_rate=carry_rate,
                            timing=timing, direct=direct is not None)

        # ------------------------------------------------------------------ the working: §4b, §4d, §4e, §4i
        rate = cost / HUNDRED
        rows, losses_left = core.forecast(
            f.revenue, f.capital, [g / HUNDRED for g in paths["growth"]], [m / HUNDRED for m in paths["margin"]],
            [core.tax_path(tax_start, tax_end, year, self.years) / HUNDRED for year in range(1, self.years + 1)],
            paths["sales_to_capital"])
        last = rows[-1]
        # §4d, rule A: asked of this case's own cost, growth for ever and forecast, unless a setting of the hand examples holds the return
        rule = None
        if self.fixed_return is None:
            asked = start_of_return(f.returns, cost, forever, last)
            own, scope = self.mine("return_new_capital")
            if asked.start is not None and own is not None:  # the owner's own is held for ever; the suggestion beside it is the start
                self.put("return_new_capital", asked.start, own, "mine", scope, own)
            elif asked.start is not None:
                new_return = self.state.new_return = asked.start
                self.state.falls = True
                self.put("return_new_capital", asked.start, asked.start, "suggestion")
            rule = self.return_rule(asked, cost)
        if self.state.falls:
            end = core.terminal_fading(last.ebit, forever / HUNDRED, tax_end / HUNDRED, new_return / HUNDRED, rate)
        else:
            end = core.terminal(last.ebit, forever / HUNDRED, tax_end / HUNDRED, new_return / HUNDRED, rate)
        money = self.money
        lines: list[YearLine] = []
        sum_end = sum_mid = returns = Decimal(0)
        for row in rows:
            factor_end = core.factor(rate, row.year)
            factor_mid = core.factor(rate, row.year - core.HALF)
            profit = core.economic_profit(row.nopat, row.capital_opening, rate)
            sum_end += row.fcff * factor_end
            sum_mid += row.fcff * factor_mid
            returns += profit * factor_end
            index = row.year - 1
            lines.append(YearLine(
                year=row.year, growth=num(row.growth * HUNDRED, 1), growth_origin=origins["growth"][index],
                revenue=num(row.revenue, money), margin=num(row.margin * HUNDRED, 1),
                margin_origin=origins["margin"][index], ebit=num(row.ebit, money),
                operating_costs=num(row.revenue - row.ebit, money),
                loss_carried_opening=num(row.loss_opening, money), taxed_profit=num(row.taxed_profit, money),
                tax_rate=num(row.tax_rate * HUNDRED, 1), tax=num(row.tax, money), nopat=num(row.nopat, money),
                sales_to_capital=num(row.sales_to_capital, DIGITS["times"]),
                sales_to_capital_origin=origins["sales_to_capital"][index],
                reinvestment=num(row.reinvestment, money), fcff=num(row.fcff, money),
                invested_capital=num(row.capital, money), economic_profit=num(profit, money),
                factor_year_end=num(factor_end, FACTOR_DIGITS), factor_mid_year=num(factor_mid, FACTOR_DIGITS),
                present_value_year_end=num(row.fcff * factor_end, money),
                present_value_mid_year=num(row.fcff * factor_mid, money)))
        tv_end = end.value * core.factor(rate, self.years)
        tv_mid = end.value * core.factor(rate, self.years - core.HALF)
        value_end, value_mid = sum_end + tv_end, sum_mid + tv_mid
        operating = value_mid if timing == "middle" else value_end
        tv_used = tv_mid if timing == "middle" else tv_end
        returns += (end.value - last.capital) * core.factor(rate, self.years)
        if losses_left > 0:
            self.warn("losses_carried", LOSSES_LEFT.format(amount=text(losses_left, money)))
        share = tv_used / operating * HUNDRED if operating != 0 else Decimal(0)
        if share > TERMINAL_SHARE_LIMIT:
            self.warn("terminal_value", TERMINAL_SHARE.format(share=text(share, 1)))
        if last.ebit < 0:
            self.warn("terminal_value", TERMINAL_ON_LOSS.format(amount=text(last.ebit, money)))
        terminal = TerminalAnswer(
            nopat=num(end.nopat, money), reinvestment=num(end.reinvestment, money), fcff=num(end.fcff, money),
            value=num(end.value, money), present_value_year_end=num(tv_end, money),
            present_value_mid_year=num(tv_mid, money),
            share=num(share, 1),
            losses_left=num(losses_left, money))
        return_last = None if last.capital_opening <= 0 else num(  # a loss on capital below zero would read as a profit
            last.ebit * (1 - last.tax_rate) / last.capital_opening * HUNDRED, 1)

        if return_last is not None and f.roic_median is not None and f.roic_median > 0 \
                and return_last.exact > 2 * f.roic_median:
            years_said = "" if not f.roic_median_years else (
                RETURN_MEDIAN_ONE_YEAR if f.roic_median_years == 1 else RETURN_MEDIAN_YEARS.format(n=f.roic_median_years))
            sentence = RETURN_TWICE_MEDIAN.format(x=return_last.text, m=text(f.roic_median, 1), years=years_said)
            self.warn("return_on_capital", sentence + (" " + f.roic_note if f.roic_note else ""))
        if direct is not None:
            form = DIRECT_LINE if parts is not None else DIRECT_LINE_NO_PARTS
            line = form.format(x=text(direct, 2), y=text(parts, 2) if parts is not None else "",
                               k=text(equity_cost, 2) if equity_cost is not None else "")
        else:
            line = None
        capital_cost = CostOfCapital(
            beta=None if beta is None else num(beta, DIGITS["number"]),
            cost_of_equity=None if equity_cost is None else num(equity_cost, 2),
            cost_of_debt=None if debt_cost is None else num(debt_cost, 2),
            wacc_parts=None if parts is None else num(parts, 2), wacc=num(cost, 2), direct=direct is not None,
            carried_at=None if carry_rate is None else num(carry_rate, 2), line=line)

        # ------------------------------------------------------------------------------ the bridge, §4f
        equity = (operating + amounts["cash"] + amounts["long_term_investments"] - amounts["debt"]
                  - amounts["pension_deficit"] - amounts["preferred_shares"] - amounts["minority_interests"])
        bridge = [BridgeLine(1, "operating_assets", "+", num(operating, money), "calculated")]
        for step, rid, sign in ((2, "cash", "+"), (3, "long_term_investments", "+"), (4, "debt", "-"),
                                (5, "operating_lease_liabilities", "not taken off"), (6, "pension_deficit", "-"),
                                (7, "preferred_shares", "-"), (8, "minority_interests", "-")):
            if step == 5:
                amount = None if f.leases is None else num(f.leases, money)
                bridge.append(BridgeLine(step, rid, sign, amount, "figure"))
            else:
                bridge.append(BridgeLine(step, rid, sign, num(amounts[rid], money), self.rows[rid].origin))

        each = at_price = difference = days = None
        if count is None:
            self.missing("share_count")
        elif not count_mine and f.newest is not None and self.split(f):
            pass
        else:
            each = core.per_share(equity, count)
        if f.price is None:
            self.warn("price", NO_PRICE)
        if f.price_day is None and f.price is not None:
            self.warn("price", PRICE_WITHOUT_DAY)
        if f.price_day is not None and f.price_day < f.balance_day:
            self.warn("price", PRICE_DAY_BEFORE.format(price_day=f.price_day.isoformat(),
                                                       balance_day=f.balance_day.isoformat()))
        elif f.price_day is not None:
            days = (f.price_day - f.balance_day).days
            if carry_rate is None or carry_rate <= -HUNDRED:
                self.warn("carry", NOT_CARRIED)
            elif each is not None:
                at_price = core.carried(each, carry_rate / HUNDRED, days)
                if f.price is not None:
                    difference = num((at_price / f.price - 1) * HUNDRED, 1, signed=True)
        average = num(core.average_growth([row.growth for row in rows[:self.growth_years]]) * HUNDRED, 1)
        self.state.each, self.state.priced, self.state.days = each is not None, at_price is not None, days
        return CaseAnswer(
            name=name, refusals=tuple(self.refusals), warnings=tuple(self.warnings), inputs=self.rows,
            cost_of_capital=capital_cost, years=tuple(lines), terminal=terminal,
            operating=Operating(num(value_end, money), num(value_mid, money), num(operating, money)),
            economic_profit=EconomicProfit(num(f.capital, money), num(returns, money),
                                           num(f.capital + returns, money)),
            return_on_capital_last_year=return_last, return_rule=rule, bridge=tuple(bridge), equity=num(equity, money),
            shares=None if count is None else num(count, DIGITS["shares"]),
            per_share_balance_day=None if each is None else num(each, PER_SHARE_DIGITS), days_carried=days,
            growth_average=average, growth_line=GROWTH_LINE.format(
                years=" \u00b7 ".join(f"{'Year' if at == 0 else 'year'} {year}: {lines[year - 1].growth.text}%"
                                      for at, year in enumerate(dict.fromkeys((1, self.growth_years, self.years)))),
                m=self.growth_years, d=average.text),
            growth_why=GROWTH_WHY.format(g=text(forever, 2)),
            per_share_price_day=None if at_price is None else num(at_price, PER_SHARE_DIGITS),
            difference=difference)

    def return_rule(self, asked: Start, cost: Decimal) -> ReturnRule:
        """What the page says of the return on new capital of this case: the field's sentence with every slot filled."""
        n, rate = self.years, DIGITS["rate"]

        def shown(worth: Decimal | None) -> Num | None:
            return None if worth is None else num(worth, rate)

        slots = dict(n=n, w=text(cost, rate), m="" if asked.middle is None else text(asked.middle, rate),
                     y="" if asked.year_last is None else text(asked.year_last, rate))
        half = quarter = None
        if asked.why == "falls":
            half, quarter = cost + (asked.start - cost) / 2, cost + (asked.start - cost) / 4
            form = RETURN_FALLS if asked.year_last is not None else RETURN_FALLS_NO_YEAR
            sentence = form.format(r=text(asked.start, rate), **slots) + RETURN_FALLS_LATER.format(
                a=n + 6, x=text(half, rate), b=n + 11, z=text(quarter, rate))
        elif asked.why == "few":
            sentence = RETURN_FEW.format(n=asked.count, s="" if asked.count == 1 else "s")
        else:
            sentence = {"middle": RETURN_MIDDLE_NOT_ABOVE, "shrinks": RETURN_GROWTH_BELOW_ZERO, "year": RETURN_YEAR_NOT_ABOVE,
                        "limit": RETURN_LIMIT_NOT_ABOVE}[asked.why].format(**slots)
        return ReturnRule(used=self.state.falls, count=asked.count, middle=shown(asked.middle), year_last=shown(asked.year_last),
                          start=shown(asked.start), after_5_years=shown(half), after_10_years=shown(quarter), sentence=sentence)

    def sensible(self, risk_free: Decimal | None, cost: Decimal, forever: Decimal, new_return: Decimal) -> None:
        """§4m, the table's last column: a value of mine outside its sensible range is used as it is, and said."""

        def outside(rid: str, label: str, worth: Decimal, low: Any, high: Any) -> None:
            kind = INPUTS[rid][0]
            digits = self.money if kind == "money" else DIGITS[kind]
            unit = "%" if kind in ("percent", "rate") else ""
            if worth < low or worth > high:
                self.warn(label, OUTSIDE_RANGE.format(
                    name=NAMES[rid], value=text(worth, digits) + unit, low=text(Decimal(low), digits) + unit,
                    high=text(Decimal(high), digits) + unit))

        def driver(rid: str, label: str, worth: Decimal) -> None:
            if rid == "margin" and worth >= HUNDRED:
                self.warn(label, MARGIN_WHOLE)
            else:
                outside(rid, label, worth, *RANGES[rid])

        for rid, row in self.rows.items():
            if rid in ("debt_weight", "equity_weight") and row.origin in ("mine", "follows") and row.used.exact < 0:
                self.warn(rid, WEIGHT_BELOW_ZERO.format(which="debt" if rid == "debt_weight" else "equity",
                                                        value=text(row.used.exact, 1)))
            if rid == "debt_weight" and row.origin == "follows":
                outside(rid, rid, row.used.exact, *RANGES[rid])  # the equity weight of mine set it
            if row.origin != "mine" or not isinstance(row.used, Num):
                continue
            worth = row.used.exact
            suggestion = row.suggestion.exact if isinstance(row.suggestion, Num) else None
            if rid in DRIVERS:
                driver(rid, rid, worth)
            elif rid == "debt_spread" and worth < 0:
                self.warn(rid, BORROW_BELOW)
            elif rid == "cost_of_debt" and risk_free is not None:
                outside(rid, rid, worth, risk_free, 20)
            elif rid == "growth_forever":
                outside(rid, rid, worth, -2, GROWTH_FOREVER_CAP if risk_free is None else min(risk_free,
                                                                                              GROWTH_FOREVER_CAP))
            elif rid == "return_new_capital" and worth < forever:
                self.warn(rid, RETURN_BELOW_GROWTH.format(r=text(worth, 2), g=text(forever, 2)))
            elif rid == "return_new_capital":
                outside(rid, rid, worth, cost, max(2 * cost, RETURN_LIMIT))  # so that rule A's own suggestion never warns
            elif rid in BRIDGE_IDS and worth < 0:
                self.warn(rid, LINE_BELOW_ZERO.format(name=NAMES[rid], value=text(worth, self.money)))
            elif rid in BRIDGE_IDS and suggestion is not None:
                outside(rid, rid, worth, *sorted((suggestion / 2, 2 * suggestion)))  # a suggestion of 0: 0 to 0
            elif rid == "share_count" and suggestion is not None:
                outside(rid, rid, worth, suggestion * 8 / 10, suggestion * 12 / 10)
            elif rid in RANGES:
                outside(rid, rid, worth, *RANGES[rid])
        for rid in DRIVERS:
            for year, worth in sorted(self.book.typed.get((rid, self.name), {}).items()):
                driver(rid, f"{rid}_year_{year}", worth)

    def refusals_of(self, *ids: str) -> bool:
        return any(r.id in ids for r in self.refusals)

    def split(self, f: _Facts) -> bool:
        """§4f step 12, identity 11: the newest cover count against the cover count of the balance-sheet day.
        True when the change is a factor above 1.2 or below 1 / 1.2: then no value per share is shown."""
        ratio = f.newest / f.cover
        slots = dict(a=text(f.cover, DIGITS["shares"]), a_day=f.cover_day, b=text(f.newest, DIGITS["shares"]),
                     b_day=f.newest_day)
        if ratio > SHARE_REFUSAL or ratio < 1 / SHARE_REFUSAL:
            self.refuse("share_count", SPLIT.format(n=text(ratio, 2), **slots))
            return True
        if abs(ratio - 1) > SHARE_WARNING:
            self.warn("share_count", SHARES_CHANGED.format(**slots))
        return False
