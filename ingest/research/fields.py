"""A figure of the "Banking Sector Overview" as a FIELD, and its check (the owner's order of 2026-12-30, Part 2; decided
point 3). A session does not write a figure into a sentence: it fills a field, and code makes the tables from the fields
that stand (bank_tables.py).

A field as a session writes it is `FIELD`: which figure of the fixed list (`FIGURES`), the bank it is of, the number as
the source writes it, its scale, its unit and currency, its date, its scope, and the row or sentence of one document that
holds it.

What stands, and where:
- The number with its scale and its unit: by `figures.stands`, the one rule for that, in the quoted row or sentence or its
  translation. A table's own cell, its column's heading, its row's heading and the line above the table count as the
  place of the unit. A field that fails here is left out.
- The name of the figure ("non-performing" for the NPL ratio) and, for a bank's figure, the bank's name: for a number of a
  table in ITS OWN row, its column's heading or the line above the table, never in another row of the quotation; for a
  number of a sentence in the quotation or the translation. Without them the field is left out: a capital ratio is never
  told as another, nor one bank's assets as another's. A sentence that names one bank is no figure of all banks.
- "1.234" and "1,234": the mark is a decimal one where the document writes its decimals with it, and for a point beside a
  scale word ("1.234 billion"); it parts thousands where the document shows that. Where nobody can tell, the field is left
  out (`MARK`).
- The date: its year in the number's own cell, its column's or its row's heading; else the year that follows the amount
  ("19.0 per cent in 2024"); else the year nearest the number in the quotation; else in the line above the table or in the translation. A month, a day or a quarter that stands nowhere is cut
  off and the year stays. A field whose year stands nowhere keeps its value and loses its date: it is shown as "date not
  confirmed" and takes part in no calculation and no series.
- The scope: its words in the same places. A scope that does not stand becomes None; the field stays and is calculated
  with nothing.

What it does not prove: that a table's row is of the whole sector when no heading near it says so, or that the bank listed
first is the largest. The reviewers read for that.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from decimal import Decimal
from functools import lru_cache
from typing import Any

from ingest.research import check, fetch, figures, form, hosts
from ingest.research import text as t

SCALES = {"one": "", "thousand": "thousand", "million": "million", "billion": "billion", "trillion": "trillion"}
UNITS = ("number", "currency", "%", "text", "yes/no")
ALL_BANKS, ONE_BANK, ECONOMY, NO_SCOPE = "all banks", "one bank", "economy", "none"
_OF_BANKS = (ALL_BANKS, "commercial banks", "systemically important banks")
SCOPES = (*_OF_BANKS, ONE_BANK, ECONOMY, NO_SCOPE)
_NARROWER = r"commercial\s+banks?|systemically\s+important|d-sibs?"
_SCOPE = {"commercial banks": r"commercial\s+banks?", "systemically important banks": r"systemically\s+important|systemic\s+banks?|d-sibs?",
          ECONOMY: r"gdp|gross\s+domestic\s+product|econom"}
_A_BANK = r"banks?|banking|credit\s+institutions?|deposit[\s-]takers?"
_NO_NAME = frozenset("bank banks of the and jsc ojsc cjsc llc plc ltd inc ag sa group joint stock company".split())
_DATE = re.compile(r"(?P<y>(?:19|20)\d\d)(?:-(?P<m>0[1-9]|1[0-2])(?:-(?P<d>0[1-9]|[12]\d|3[01]))?|-Q(?P<q>[1-4]))?")
_YEAR = re.compile(r"(?<!\d)(?<!\d,)(?:19|20)\d\d(?![.,]?\d)")
_MONTHS = "January February March April May June July August September October November December".split()
_QUARTERS = ("first", "second", "third", "fourth")
MIN_QUOTE = 8  # characters: a row of a table is short


@dataclass(frozen=True)
class Figure:
    id: str
    question: int  # of the eleven fixed questions
    label: str
    unit: str  # of UNITS
    named: str  # the words by which a source, or its translation, names it
    scopes: tuple[str, ...] = _OF_BANKS
    counted: str = ""  # the thing a bare number counts

    @property
    def per_bank(self) -> bool:
        return self.scopes == (ONE_BANK,)


_PCT, _MONEY = "%", "currency"
FIGURES: tuple[Figure, ...] = (
    Figure("banks", 1, "Number of banks", "number", _A_BANK, counted="banks"),
    Figure("assets", 1, "Total assets", _MONEY, r"assets"),
    Figure("gdp", 1, "GDP", _MONEY, r"gdp|gross\s+domestic\s+product", (ECONOMY,)),
    Figure("usd_rate", 1, "Exchange rate, local currency for one US dollar", _MONEY, r"exchange\s+rate|usd|dollar", (NO_SCOPE,)),
    Figure("assets_to_gdp", 1, "Assets to GDP", _PCT, r"gdp|gross\s+domestic\s+product"),
    Figure("financial_system_share", 1, "Share of banks in the financial system", _PCT, r"financial\s+(?:system|sector)"),
    Figure("bank_assets", 2, "Assets", _MONEY, r"assets", (ONE_BANK,)),
    Figure("bank_share", 2, "Market share", _PCT, r"share|assets|market", (ONE_BANK,)),
    Figure("bank_owner", 2, "Owner", "text", r"own|shareholder|subsidiar|parent|controll|held\s+by|belongs|stake", (ONE_BANK,)),
    Figure("bank_systemic", 2, "Systemically important", "yes/no", r"systemic|d-sibs?|sifi", (ONE_BANK,)),
    Figure("top3_share", 2, "Share of the three largest banks", _PCT, r"(?:three|3)\s+(?:largest|biggest)|(?:largest|biggest|top)[\s-]+(?:three|3)"),
    Figure("top5_share", 2, "Share of the five largest banks", _PCT, r"(?:five|5)\s+(?:largest|biggest)|(?:largest|biggest|top)[\s-]+(?:five|5)"),
    Figure("state_share", 3, "State-owned banks, share of assets", _PCT, r"state|government|public"),
    Figure("foreign_share", 3, "Foreign-owned banks, share of assets", _PCT, r"foreign|non-?resident"),
    Figure("private_share", 3, "Private domestic banks, share of assets", _PCT, r"private|domestic"),
    Figure("car", 4, "Total capital ratio", _PCT, r"capital"),
    Figure("tier1", 4, "Tier 1 capital ratio", _PCT, r"tier\s?(?:1|one|i\b)|core\s+capital"),
    Figure("cet1", 4, "CET1 ratio", _PCT, r"cet\s?1|common\s+equity"),
    Figure("npl", 4, "Non-performing loans", _PCT, r"non-?\s?performing|npls?|overdue|past\s+due|stage\s+3|impaired"),
    Figure("provisions", 4, "Provisions to non-performing loans", _PCT, r"provision|coverage|allowance|reserve"),
    Figure("roa", 4, "Return on assets", _PCT, r"roa|return\s+on\s+(?:average\s+)?assets"),
    Figure("roe", 4, "Return on equity", _PCT, r"roe|return\s+on\s+(?:average\s+)?(?:equity|capital)"),
    Figure("lcr", 4, "Liquidity coverage ratio", _PCT, r"lcr|liquidity\s+coverage"),
    Figure("nsfr", 4, "Net stable funding ratio", _PCT, r"nsfr|net\s+stable\s+funding"),
    Figure("liquidity", 4, "Liquidity ratio (local)", _PCT, r"liquid"),
    Figure("loans", 5, "Loans", _MONEY, r"loans?|credit|lending"),
    Figure("loans_corporate", 5, "Loans to companies", _MONEY, r"corporate|legal\s+entit|business|compan|non-?financial|enterprise"),
    Figure("loans_household", 5, "Loans to households", _MONEY, r"household|retail|individual|consumer|natural\s+person|mortgage"),
    Figure("deposits", 5, "Deposits", _MONEY, r"deposits?"),
    Figure("loans_to_deposits", 5, "Loans to deposits", _PCT, r"deposits?|ltd"),
    Figure("loans_fx_share", 5, "Loans in foreign currency, share", _PCT, r"foreign[\s-]+currenc|fx|dollari[sz]"),
    Figure("deposits_fx_share", 5, "Deposits in foreign currency, share", _PCT, r"foreign[\s-]+currenc|fx|dollari[sz]"),
    Figure("deposit_limit", 8, "Deposit insurance limit", _MONEY, r"deposit|insur|guarantee|compensat|cover", (NO_SCOPE,)),
    Figure("deposit_fund", 8, "Deposit insurance fund", _MONEY, r"fund|reserve", (NO_SCOPE,)),
)
BY_ID = {f.id: f for f in FIGURES}


def for_question(number: int) -> list[Figure]:
    """The figures the fixed question of this number asks for, in the order of the tables."""
    return [f for f in FIGURES if f.question == number]


FIELD = form.object_of(
    question=form.text_of(4), what=form.choice(*BY_ID), bank=form.or_null(form.text_of(120)), value=form.text_of(120),
    scale=form.choice(*SCALES), unit=form.choice(*UNITS), currency=form.or_null(form.text_of(40)), date=form.or_null(form.text_of(10)),
    scope=form.choice(*SCOPES), document=form.NUMBER, quote=form.text_of(1_500), translation=form.or_null(form.text_of(2_500)),
    method=form.or_null(form.text_of(300)))
FIELDS = form.list_of(FIELD, 200)  # a session's answer holds it beside its statements

# The rules by which a field is left out, and those by which it only loses a part
FORM, VALUE, WHAT, BANK, METHOD = "field form", "field value", "field what", "field bank", "field method"
DATE, DATE_CUT, SCOPE = "field date", "field date cut to what stands", "field scope"
MARK, ONE_BANK_SAID = "field number mark", "field of one bank"


@dataclass
class Checked:
    """What the check returns. `fields` are plain data for the stored body; each has "id" ("f1", …), "amount" (the number
    times its scale as a decimal string, None for a text), "currency" as code names it, and "label" of its source."""

    fields: list[dict[str, Any]] = field(default_factory=list)
    left_out: list[dict[str, Any]] = field(default_factory=list)  # as given, with "rules"
    problems: list[str] = field(default_factory=list)  # "f4: field date": the field stayed and lost that part
    rules: Counter[str] = field(default_factory=Counter)


def written(given: Mapping[str, Any]) -> str | None:
    """The field's amount in one piece, as `figures.amounts` reads it; None when it is no single amount of its unit."""
    figure = BY_ID[given["what"]]
    value, scale = t.flat(t.fold(given["value"])), SCALES[given["scale"]]
    if figure.unit == _PCT:
        said = f"{value}%" if not scale and not given["currency"] else ""
    elif figure.unit == _MONEY:
        said = " ".join(x for x in (value, scale, given["currency"] or "") if x) if given["currency"] else ""
    else:
        said = " ".join(x for x in (value, scale, figure.counted) if x) if not given["currency"] else ""
    found = figures.amounts(said)
    if len(found) != 1 or len(t.numbers(value)) != 1 or not re.fullmatch(r"-?[\d.,' ]+", value):
        return None
    if (figure.unit == _PCT) != (found[0].unit == "%") or figure.unit == _MONEY and found[0].unit in ("", "%", "pp", "bp", "‰"):
        return None
    return said


def parsed(date: str | None) -> tuple[int, int, int, int] | None:
    """Year, month, day and quarter of a field's date ("2025", "2025-12", "2025-12-31", "2025-Q4"); 0 where it has none."""
    found = _DATE.fullmatch(date or "")
    return (int(found["y"]), int(found["m"] or 0), int(found["d"] or 0), int(found["q"] or 0)) if found else None


def _column(folded: str, at: int, end: int) -> list[str] | None:
    """Of a bare number [at, end) in a table: its own cell before it, the heading of its column, the heading of its row.
    None when the number stands in no table."""
    first, last = folded.rfind("\n", 0, at) + 1, folded.find("\n", end)
    line = folded[first:last if last >= 0 else len(folded)]
    cells, place = line.split(" | "), at - first
    if len(cells) < 2:
        return None
    column = line[:place].count(" | ")
    begins = sum(len(cell) + 3 for cell in cells[:column])
    above, rest = "", folded[:max(0, first - 1)].split("\n") if first else []
    while rest and len(rest[-1].split(" | ")) == len(cells):
        above = rest.pop().split(" | ")[column]
    return [line[begins:place], above, cells[0] if column else ""]


def _table_head(folded: str, at: int) -> list[str]:
    """Of a row of a table: its heading row and the line above the table. A text has no number to hang a column on."""
    first, last = folded.rfind("\n", 0, at) + 1, folded.find("\n", at)
    cells = len(folded[first:last if last >= 0 else len(folded)].split(" | "))
    above, rest = "", folded[:max(0, first - 1)].split("\n") if first else []
    while cells > 1 and rest and len(rest[-1].split(" | ")) == cells:
        above = rest.pop()
    return [x for x in (above, rest[-1] if cells > 1 and rest and len(rest[-1]) <= 200 else "") if x]


_DATE_WORDS = r"the|end|close|start|beginning|of|year|fiscal|financial|early|late|mid|first|second|third|fourth|quarter|half|q[1-4]|\d{1,2}(?:st|nd|rd|th)?|jan\w*|feb\w*|mar\w*|apr\w*|may|jun\w*|jul\w*|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*"
# "… per cent in 2024", "… pesos from 1 January 2028", "… at the end of 2025": the year behind an amount, before any other number
_YEAR_BEHIND = re.compile(rf"[^\d;|\n()]{{0,40}}?\b(?:in|at|of|from|on|for)\s+(?:(?:{_DATE_WORDS})[\s-]+){{0,5}}((?:19|20)\d\d)(?![.,]?\d)", re.IGNORECASE)
_AGAINST = re.compile(r"\b(?:from|against|compared|versus|vs|than|after|previous|earlier|instead)\b", re.IGNORECASE)
_ONE_BANK = re.compile(r"\b(?:[A-Z][\w'&-]*\s+){1,4}Bank\b(?!\s+of\b)|\bBank\s+of\s+[A-Z]")
_MANY_BANKS = re.compile(r"\bbanks\b|\bbanking\s+(?:sector|system|industry)|\bcredit\s+institutions\b|\bdeposit[\s-]takers\b", re.IGNORECASE)


_WITH_A_MARK = re.compile(r"(?<![\d.,])\d+([.,])(?:\d{1,2}|\d{4,})(?![\d.,]*\d)")


@lru_cache(maxsize=64)
def _decimal_marks(folded: str) -> frozenset[str]:
    """The marks this document writes before one, two, or four and more digits of an AMOUNT, a number with its unit, scale or
    currency beside it: its decimal marks. "Table 2.1", "31.12" and "12.2025" show nothing about the way it writes amounts."""
    text = t.flat(folded)
    return frozenset(m[1] for m in _WITH_A_MARK.finditer(text) if any(p.match(text, m.end() + (text[m.end():m.end() + 1] == " ")) for p in (figures._SHARE, figures._SCALE, figures._CURRENCY))
                     or any(re.fullmatch(r"\s?", text[c.end():m.start()]) for c in figures._CURRENCY.finditer(text, max(0, m.start() - 15), m.start())))


def _reads(mark: str, folded: str, has_scale_word: bool) -> str | None:
    """How "1.234" or "1,234" is read in this document: "thousands", "decimal", or None where nobody can tell."""
    decimal, other = _decimal_marks(folded), "," if mark == "." else "."
    if mark in figures._thousands(folded) or decimal == {other}:
        return "thousands"
    if decimal == {mark} or mark == "." and has_scale_word and not decimal:
        return "decimal"
    return None


def _own(folded: str, at: int, end: int) -> str | None:
    """Of a number of a table: the words of its own row, its column's heading and what stands above the table. None for a
    number of a sentence."""
    column = _column(folded, at, end)
    if column is None:
        return None
    first, last = folded.rfind("\n", 0, at) + 1, folded.find("\n", end)
    row = [cell for cell in folded[first:last if last >= 0 else len(folded)].split(" | ") if re.search(r"[^\W\d_]", cell)]
    return " ".join([*row, column[1], *figures._headings(folded, at, end)])


def _sentence(text: str, at: int, end: int, start: int, stop: int) -> str:
    first, last = text.rfind(". ", start, at), text.find(". ", end, stop)
    return text[first + 2 if first >= 0 else start:last if last >= 0 else stop]


def _years(said: str) -> list[tuple[int, int]]:
    return [(int(m[0]), m.start()) for m in _YEAR.finditer(said)]


def _year_stands(year: int, numbers: Sequence[tuple[int, int]], folded: str, start: int, end: int, others: Sequence[str]) -> bool:
    """The year belongs to one of these numbers: in its cell, column or row; else it is the nearest year of the quotation;
    else the quotation has no year and the line above the table or the translation has this one."""
    text = t.flat(folded)
    for at, to in numbers:
        own = _column(folded, at, to)
        if own and (told := {y for said in own for y, _ in _years(said)}):
            if year in told:
                return True
            continue
        if not own and (behind := _YEAR_BEHIND.match(text, to, end)):
            if year == int(behind[1]):
                return True
            continue
        near: dict[int, int] = {}
        # "400 billion, up from 350 billion at the end of 2024": that year is of the 350, and never of the 400. In "3.1 per cent and 18.4
        # per cent in 2025" it is of both: no word sets one against the other, and there is no second year
        quoted, told_there = text[start:end], _years(text[start:end])
        is_one_year = len({y for y, _ in told_there}) == 1
        taken = {start + m.start(1) for x in figures.amounts(quoted) if start + x.number_start != at and (m := _YEAR_BEHIND.match(quoted, x.number_end))
                 and not (is_one_year and not _AGAINST.search(quoted[max(0, x.start - 40):x.start]))}
        for y, place in told_there:
            place += start
            if place in taken:
                continue
            if not (place >= at and place < to):
                near[y] = min(near.get(y, 1 << 30), at - place - 4 if place < at else place - to)
        if near:
            best = min(near.values())
            if [y for y, far in near.items() if far == best] == [year]:
                return True
            continue
        if not told_there and any(year == y for said in others for y, _ in _years(said)):
            return True
    return False


def _rest_of_date(date: tuple[int, int, int, int], texts: Sequence[str]) -> str:
    """The date with as much of its month, day or quarter as these texts write, in English or in digits."""
    year, month, day, quarter = date
    said = " ".join(texts)
    if quarter:
        told = rf"\bq{quarter}\b|\b{quarter}q\b|\b{_QUARTERS[quarter - 1]}\s+quarter|\bquarter\s+{quarter}\b|\b{quarter}(?:st|nd|rd|th)\s+quarter"
        return f"{year}-Q{quarter}" if re.search(told, said, re.IGNORECASE) else str(year)
    if not month:
        return str(year)
    if month == 12 and day in (0, 31) and re.search(rf"\b(?:end|close)\s+of\s+(?:the\s+year\s+)?{year}\b|\b(?:year-?end|end-?of-?year)[\s-]+{year}\b|\bend-{year}\b", said, re.IGNORECASE):
        return f"{year}-12-31" if day else f"{year}-12"  # "at the end of 2025" is 31 December 2025
    name = _MONTHS[month - 1]
    in_digits = [(int(m[1]), int(m[3]), int(m[4])) for m in t._DATE.finditer(said) if m[1]] + [(int(m[7]), int(m[6]), int(m[5])) for m in t._DATE.finditer(said) if m[5]]
    if day and ((day, month, year) in in_digits or re.search(rf"\b0?{day}(?:st|nd|rd|th)?\s+{name[:3]}|\b{name[:3]}\w*\.?\s+0?{day}\b", said, re.IGNORECASE)):
        return f"{year}-{month:02d}-{day:02d}"
    if any((m, y) == (month, year) for _, m, y in in_digits) or re.search(rf"\b{name[:3]}(?:{name[3:]})?\b|(?<![\d./-])0?{month}[./-]{year}\b|\b{year}-{month:02d}\b", said, re.IGNORECASE):
        return f"{year}-{month:02d}"
    return str(year)


def _name_words(name: str) -> list[str]:
    return [w for w in re.findall(r"\w+", t.fold(name).casefold()) if w not in _NO_NAME]


_LEGAL_FORM = frozenset("jsc ojsc cjsc pjsc llc plc ltd inc ag sa nv joint stock company".split())
COMPANY = "company"  # the label of a bank's figure read on the bank's own site


_SECOND_LEVEL = frozenset("com co org net gov edu ac".split())  # under a country's two letters these are no name of a site


def is_own_site(bank: str, address: str) -> bool:
    """The site is the bank's own (the owner's order of 2026-12-31, point 8; narrowed after the review of that day): the
    one label a site is registered under, hyphens apart, IS the bank's whole name as the source writes it, its word "bank"
    or "group" with it and its legal form without. Nothing less: no part of a label, no name without its "bank"
    ("Standard Bank" is not at home at standard.example), and no label further left, which anybody may set
    (fireflybank.another.example). A bank whose site is named otherwise stays "press"."""
    try:
        host = fetch.host(fetch.plain(address))
    except fetch.NotRead:
        return False
    whole = "".join(w for w in re.findall(r"[^\W_]+", t.fold(bank).casefold()) if w not in _LEGAL_FORM)
    labels = host.split(".")
    if len(labels) < 2 or len(whole) < 4:
        return False
    shared = 2 if ".".join(labels[-2:]) in hosts.SUFFIXES or len(labels[-1]) == 2 and labels[-2] in _SECOND_LEVEL else 1
    return len(labels) > shared and labels[-shared - 1].replace("-", "") == whole


def _holds_name(name: str, said: str) -> bool:
    """Every word of a name that is its own stands in the text, whole."""
    there = set(re.findall(r"\w+", said.casefold()))
    return bool(words := _name_words(name)) and set(words) <= there


def _scope_stands(scope: str, said: str) -> bool:
    if scope == ALL_BANKS:
        return bool(re.search(_A_BANK, said, re.IGNORECASE)) and not re.search(_NARROWER, said, re.IGNORECASE)
    return scope in (ONE_BANK, NO_SCOPE) or bool(re.search(_SCOPE[scope], said, re.IGNORECASE))


def _quote_rules(given: Mapping[str, Any], read: check._Read) -> list[str]:
    """Those of a statement's quotation (check._quote_rules) that fit a row of a table: it may be short and need not be a
    sentence in English, for the figure's name must stand in it or in its translation anyway."""
    quote = {"document": given["document"], "text": given["quote"], "translation": given["translation"]}
    if given["document"] not in read.runs:
        return [check.DOCUMENT_NOT_READ]
    if not read.quote_places(quote):
        return [check.QUOTE_NOT_READ]
    broken = [] if read.is_clear(quote) else [check.TABLE_QUOTE]
    if len(t.flat(t.fold(given["quote"]))) < MIN_QUOTE:
        broken.append("short quote")
    if t.names_a_host(given["quote"]):
        broken.append("web address in a quote")
    if given["translation"] is not None and Counter(t.numbers(given["translation"])) != Counter(t.numbers(given["quote"])):
        broken.append("numbers of a translation")
    return broken


def _judge(given: Mapping[str, Any], read: check._Read, questions: Sequence[str]) -> tuple[list[str], dict[str, Any] | None, list[str]]:
    """The rules by which the field is left out; else the field as it stands, and the rules by which it lost a part."""
    figure = BY_ID[given["what"]]
    if not check._is_plain({**{k: v for k, v in given.items() if k not in ("quote", "translation", "unit")}, "quotes": [{"text": given["quote"], "translation": given["translation"]}]}):
        return [check.PLAIN_TEXT], None, []
    if given["question"] not in questions:
        return [check.OTHER_QUESTION], None, []
    date = parsed(given["date"])
    is_number = figure.unit in (_PCT, _MONEY, "number")
    said = written(given) if is_number else None
    if (given["unit"] != figure.unit or given["scope"] not in figure.scopes or figure.per_bank != (given["bank"] is not None) or given["date"] is not None and not date
            or is_number and not said or figure.unit == "yes/no" and given["value"] not in ("yes", "no") or not is_number and (given["scale"] != "one" or given["currency"])):
        return [FORM], None, []
    if broken := _quote_rules(given, read):
        return broken, None, []
    quote = {"document": given["document"], "text": given["quote"], "translation": given["translation"]}
    places = [(run.folded, i, j) for run, i, j in read.quote_places(quote)]
    translated = t.fold(given["translation"]) if given["translation"] else ""
    if translated:
        places.append((translated, 0, len(translated)))
    lost: list[str] = []
    # of a quotation of several rows of a table the translation counts row by row: all of it would name every number of it
    many = max((len(rows) for folded, i, j in places if folded is not translated and " | " in folded[i:j] and len(rows := folded[i:j].strip().split("\n")) > 1), default=1)
    lines = translated.split("\n")

    def row_of_translation(place: int) -> str:
        return translated if many == 1 else lines[place] if len(lines) == many else ""

    for folded, start, end in places:
        text = t.flat(folded)
        if said is not None:
            if not figures.stands(said, folded, start, end):
                continue
            size = figures.amounts(said)[0].size  # the number that is this amount, with the scale its heading gives it
            there = [(at, to, x) for x in figures.amounts(text[start:end]) for at, to in [(start + x.number_start, start + x.number_end)]
                     if figures._with_heading(x, figures._headings(folded, at, to)).size == size]
        else:
            there = []
        numbers = [(at, to) for at, to, _ in there]
        headings = [h for at, to in numbers for h in figures._headings(folded, at, to)] if said is not None else _table_head(folded, start)
        around = " ".join([text[start:end], *headings, translated])
        if figure.unit == "text" and not _holds_name(given["value"], around):
            continue

        def names(said_there: str) -> str | None:
            """The rule by which these words do not name the figure or its bank."""
            if not re.search(rf"(?<![^\W_])(?:{figure.named})", said_there, re.IGNORECASE):
                return WHAT
            return BANK if given["bank"] is not None and not _holds_name(given["bank"], said_there) else None

        if not numbers:
            missed = [names(around)]
        else:  # a number of a table is named by its own row and column, never by another row of the quotation
            owns = [(_own(folded, at, to), row_of_translation(folded.count("\n", start, at))) for at, to in numbers]
            missed = [names(f"{own or ''} {line}" if own is not None or many > 1 else around) for own, line in owns]
            if not figure.per_bank and given["scope"] in _OF_BANKS:
                missed = [rule or (ONE_BANK_SAID if _own(folded, at, to) is None and _ONE_BANK.search(said_one := _sentence(text, at, to, start, end)) and not _MANY_BANKS.search(said_one) else None)
                          for rule, (at, to) in zip(missed, numbers, strict=True)]
        if all(missed):
            lost = [missed[0]] if missed else lost  # type: ignore[list-item]
            continue
        there = [number for number, rule in zip(there, missed, strict=True) if not rule] if there else there
        numbers = [(at, to) for at, to, _ in there]
        reading = "thousands"
        if there and (mark := figures._AMBIGUOUS.fullmatch(text[there[0][0]:there[0][1]])):
            if (reading := _reads(mark[1], folded, there[0][2].scale != 1)) is None:  # type: ignore[assignment]
                lost = [MARK]
                continue
        kept, lost = dict(given), []
        if date:
            others = [*headings, translated]
            if said is not None and _year_stands(date[0], numbers, folded, start, end, others) or said is None and any(date[0] == y for x in (text[start:end], *headings, translated) for y, _ in _years(x)):
                kept["date"] = _rest_of_date(date, [text[start:end], *headings, translated])
                lost += [DATE_CUT] if kept["date"] != given["date"] else []
            else:
                kept["date"] = None
                lost.append(DATE)
        if not _scope_stands(given["scope"], around):
            kept["scope"] = None
            lost.append(SCOPE)
        if given["method"] is not None and not read.holds(given["document"], given["method"]):
            kept["method"] = None
            lost.append(METHOD)
        amount = figures.amounts(said)[0] if said is not None else None
        kept["amount"] = (str(amount.size) if reading == "thousands" else format(amount.size / 1000, "f")) if amount else None
        kept["currency_said"] = given["currency"]
        kept["currency"] = amount.unit if amount and figure.unit == _MONEY else None
        kept["label"] = read.label(given["document"])
        if kept["label"] == "press" and given["bank"] is not None and is_own_site(given["bank"], read.address(given["document"])):
            kept["label"] = COMPANY  # the bank's own report or site: no authority, and no press either
        return [], kept, lost
    return lost or [VALUE], None, []


def check_fields(given: Any, read: check._Read, questions: Sequence[str], checked: Checked | None = None) -> Checked:
    """Checks the fields of one session against what it read. An entry of another form is a field left out, never a lost
    answer; ids count on through `checked`, so a later session adds and never renumbers."""
    found = checked or Checked()
    for entry in given if isinstance(given, list) else []:
        number = len(found.fields) + len(found.left_out) + 1
        if form.shape_problems(entry, FIELD):
            broken, kept, lost = [FORM], None, []
            entry = {"what": entry.get("what") if isinstance(entry, dict) and isinstance(entry.get("what"), str) and entry.get("what") in BY_ID else None}
        else:
            broken, kept, lost = _judge(entry, read, questions)
        if kept is None:
            found.left_out.append({**entry, "id": f"f{number}", "rules": broken})
            found.rules.update(broken)
            continue
        found.fields.append({**kept, "id": f"f{number}"})
        found.problems += [f"f{number}: {rule}" for rule in lost]
        found.rules.update(lost)
    return found


# Figures that are published every month or quarter: one older than twelve months is looked for again, and the page says of
# it "newest found" (the owner's order of 2026-12-31, point 1). A limit of a law may be old and in force: it is none of them.
CURRENT = frozenset(("banks", "assets", "bank_assets", "car", "tier1", "cet1", "npl", "roa", "roe", "loans", "deposits"))
OLD_AFTER_MONTHS = 12


def period_end(date: str | None) -> tuple[int, int, int] | None:
    """Year, month and day on which the period the date names ends: a year with its December, a quarter with its last
    month, a month with a day no month has more of."""
    told = parsed(date)
    return (told[0], told[3] * 3 if told[3] else told[1] or 12, told[2] or 31) if told else None


def is_old(date: str | None, today: str | None) -> bool:
    """The period the date names ended more than twelve months before the run's day. Without a date or without a day of
    the run nobody can say."""
    ends, now = period_end(date), parsed(today)
    if not ends or not now:
        return False
    months = (now[0] - ends[0]) * 12 + now[1] - ends[1]
    return months > OLD_AFTER_MONTHS or months == OLD_AFTER_MONTHS and (now[2] or 1) > ends[2]


def amount(stored: Mapping[str, Any]) -> Decimal | None:
    return Decimal(stored["amount"]) if stored.get("amount") is not None else None
