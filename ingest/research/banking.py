"""The topic "Banking Sector Overview" (the owner's order of 2026-12-30, Part 2): what code fixes of it, beside the figures
(fields.py) and their tables (bank_tables.py).

- The topic is stored in the owner's own words and known by its exact name, in any case of its letters (`is_asked`). Every
  other topic goes the way it went: nothing here runs for it.
- Its eleven questions are written here, always main, always in this order, each with the session that reads for it. The lead
  researcher gives them search words in the country's language and adds up to six questions of its own (plan.py).
- A figure that stands is a statement too (`as_statement`): the reviewers may doubt it, the editor may rest a sentence on it,
  and its quotation stands behind its number on the page like any other.
- `for_page` turns the tables into what the page gets: each cell with its sources, a calculated one with its two figures.

The request is not public and a run's log is: so a session's schema and its task are the same for every topic, and only
what `read_request` hands over differs.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Iterable, Mapping, Sequence
from decimal import ROUND_HALF_EVEN, Decimal
from typing import Any

from ingest.research import bank_tables, check, fetch, fields, figures, form, gaps, hosts, latin
from ingest.research import text as t

TOPIC = "Banking Sector Overview"
MOST_LINES = 8  # of "At a glance"
SESSIONS = 5
_Q = tuple[int, int, str, str, tuple[str, ...], tuple[str, ...]]
# In the order in which they are cut into sessions: number, weight, title, question, where, searches in English. The heavy
# ones, 2, 4 and 5, come to three different sessions (gaps.split_by_weight; tests/test_research_banking.py).
_READ: tuple[_Q, ...] = (
    (1, 3, "The sector on one page", "How many banks are there, what are the banking sector's total assets in local currency and in US dollars, how large are they against GDP, and what is the banks' share of the financial system?",
     ("statistics", "authority page", "international report"), ("banking sector statistics total assets number of banks", "banking sector assets to GDP", "share of banks in financial system assets")),
    (3, 2, "Who owns the banks", "What share of the banking sector do state-owned, foreign-owned and private domestic banks hold, and which foreign banking groups are present?",
     ("statistics", "authority page", "international report"), ("state-owned banks share of banking assets", "foreign-owned banks share of banking assets")),
    (2, 4, "The largest banks", "Which are the largest banks, up to ten, each with its assets, market share, owner and whether it is systemically important, and what share do the largest three and five hold?",
     ("statistics", "authority page", "news"), ("largest banks by total assets", "domestic systemically important banks list", "bank annual report total assets shareholders")),
    (9, 2, "Bank failures, rescues, mergers and withdrawn licences", "Which banks failed, were rescued or merged, or lost their licence in the last ten years, each with its date?",
     ("authority page", "news", "international report"), ("bank licence revoked", "bank merger acquisition approved central bank", "bank bailout temporary administration")),
    (4, 4, "Soundness", "How sound are the banks: capital ratios, non-performing loans and provisions, profitability and liquidity, the newest figures and three to five years from one source?",
     ("statistics", "international report", "authority page"), ("financial soundness indicators banks", "financial stability report capital adequacy non-performing loans", "banking sector liquidity coverage ratio return on equity")),
    (10, 2, "Main risks", "What are the main risks of the banking sector, and what do the IMF, the World Bank and the rating agencies say of them, each with its date?",
     ("international report", "authority page", "news"), ("IMF Article IV banking sector risks", "financial stability report main risks banks", "rating agency banking system outlook")),
    (5, 3, "Loans, deposits and funding", "What are loans by type, deposits and the banks' other funding, how large are loans against deposits, and what share of loans and deposits is in foreign currency?",
     ("statistics", "authority page"), ("banking statistics loans to households loans to companies", "bank deposits statistics", "dollarisation of loans and deposits")),
    (6, 1, "Who supervises, licenses, resolves and insures", "Who supervises the banks, licenses them, resolves them and insures deposits, and which are the main laws?",
     ("law", "authority page"), ("law on banks supervision licensing", "deposit insurance agency law")),
    (8, 1, "The safety net", "What is the resolution regime for banks, up to which limit are deposits insured and how large is the fund, and who is the lender of last resort?",
     ("law", "authority page"), ("deposit insurance limit fund size", "bank resolution law emergency liquidity assistance")),
    (7, 3, "The main requirements", "Which capital requirements with their buffers, liquidity requirements and limits on exposures to one borrower are in force, and how far is Basel III applied?",
     ("regulation", "law", "authority page"), ("capital adequacy requirement buffers regulation", "Basel III implementation banks", "large exposure limit single borrower")),
    (11, 2, "What changes next", "Which laws and reforms for the banking sector are planned, drafted or already adopted for a later date, and at what stage is each?",
     ("authority page", "law", "news"), ("draft law on banks", "banking reform planned adopted")),
)
WEIGHTS = {number: weight for number, weight, *_ in _READ}
COUNT = len(_READ)
_CLOSED = "worldbank"  # the World Bank's own terms close its site to us (ingest/newsletter_terms.py)
NOTE = "The World Bank's own site was not read: its terms do not allow it. What stands here from the World Bank is what other sources quote."
# Of these figures a question is not whole without; every other missing one is named in its row of the table
_NEEDED = {1: ("banks", "assets", "assets_to_gdp"), 4: ("car", "cet1", "npl", "roa", "roe"), 5: ("loans", "deposits", "loans_to_deposits"), 8: ("deposit_limit",)}


def _questions() -> tuple[dict[str, Any], ...]:
    shares = gaps.split_by_weight({str(number): weight for number, weight, *_ in _READ}, SESSIONS)
    session = {int(q): n for n, share in enumerate(shares, 1) for q in share}
    return tuple({"question": question, "title": title, "main": True, "figure": None, "where": list(where), "search_en": list(searches), "session": session[number]}
                 for number, _, title, question, where, searches in sorted(_READ))


QUESTIONS = _questions()  # as a plan holds them, but for their ids and the searches in the country's language


def is_asked(request: Mapping[str, Any]) -> bool:
    return request.get("mode") == "overview" and " ".join((request.get("own_topic") or "").split()).casefold() == TOPIC.casefold()


def fixed(request: Mapping[str, Any]) -> tuple[dict[str, Any], ...]:
    """The questions code fixes for this request: none for any other topic."""
    return QUESTIONS if is_asked(request) else ()


def holds(questions: Sequence[Mapping[str, Any]]) -> bool:
    """This plan is one of the topic: its first eleven questions are the fixed ones."""
    return [q["question"] for q in questions[:COUNT]] == [q["question"] for q in QUESTIONS]


def number_of(question: str) -> int:
    """q4 → 4; 0 for a question that is not one of the eleven."""
    number = int(question[1:])
    return number if number <= COUNT else 0


# ── what the sessions are given ────────────────────────────────────────────────────────────────────────────────────
def for_the_lead() -> list[dict[str, Any]]:
    return [{"title": q["title"], "question": q["question"]} for q in QUESTIONS]


def wanted(question: str) -> list[dict[str, Any]]:
    """The figures a reader fills in as fields for this question."""
    return [{"what": f.id, "name": f.label, "unit": f.unit, "scope": list(f.scopes), "of_each_bank": f.per_bank} for f in fields.for_question(number_of(question))]


def newest(statements: Iterable[Mapping[str, Any]]) -> dict[str, str]:
    """A figure's id → the newest date a field of it has."""
    found: dict[str, str] = {}
    for s in statements:
        f = s.get("field")
        if f and f["date"] and (f["what"] not in found or fields.period_end(f["date"]) > fields.period_end(found[f["what"]])):  # type: ignore[operator]
            found[f["what"]] = f["date"]
    return found


def old(statements: Iterable[Mapping[str, Any]], today: str | None) -> dict[str, str]:
    """The figures published month by month of which the newest one found is more than twelve months old at the run's day,
    each with that date: they are looked for again (the owner's order of 2026-12-31, point 1)."""
    statements = list(statements)
    found = {what: date for what, date in newest(statements).items() if what in fields.CURRENT and what != "bank_assets" and fields.is_old(date, today)}
    if behind := banks_with_old_assets(statements, today):  # judged bank by bank: one bank's new figure makes no other's new
        found["bank_assets"] = min(behind.values(), key=lambda date: fields.period_end(date) or (0, 0, 0))
    return found


def banks_with_old_assets(statements: Iterable[Mapping[str, Any]], today: str | None) -> dict[str, str]:
    """A bank's name → the date of its newest assets, for the banks of which that is more than twelve months old at the run's
    day: the later rounds are handed them."""
    names: dict[str, str] = {}
    dates: dict[str, str] = {}
    for s in statements:
        f = s.get("field")
        if f and f["what"] == "bank_assets" and f["bank"] and f["date"]:
            key = bank_tables._bank_key(f["bank"])
            names.setdefault(key, f["bank"])
            if key not in dates or fields.period_end(f["date"]) > fields.period_end(dates[key]):  # type: ignore[operator]
                dates[key] = f["date"]
    return {names[key]: date for key, date in dates.items() if fields.is_old(date, today)}


def missing(statements: Iterable[Mapping[str, Any]], today: str | None = None) -> dict[str, list[str]]:
    """Question → its figures of which no field stands and which code cannot calculate from two that do: they are looked for
    again. So is one that is there but older than twelve months at the run's day (`old`). The local liquidity ratio is asked
    for only where there is no LCR and no NSFR."""
    statements = list(statements)
    there = {s["field"]["what"] for s in statements if "field" in s} - {*old(statements, today)}
    if today:  # of these nobody can say how new they are: an older one with its date would stand before them in the table
        there -= {what for what in fields.CURRENT if what in there and what not in newest(statements)}
    there |= {what for what, (a, b) in {"assets_to_gdp": ("assets", "gdp"), "loans_to_deposits": ("loans", "deposits"), "bank_share": ("bank_assets", "assets")}.items() if {a, b} <= there}
    if there & {"lcr", "nsfr"}:
        there.add("liquidity")
    if banks_without_assets(statements):
        there.discard("bank_assets")  # the table takes no bank without its assets or its share
    found = {f"q{n}": [f.id for f in fields.for_question(n) if f.id not in there] for n in range(1, COUNT + 1)}
    return {question: whats for question, whats in found.items() if whats}


def banks_without_assets(statements: Iterable[Mapping[str, Any]]) -> list[str]:
    """The banks a figure names of which no assets stand: the later rounds ask for them, all of one date (the owner's order of
    2026-12-31, point 4)."""
    named: dict[str, str] = {}
    have: set[str] = set()
    for s in statements:
        f = s.get("field")
        if f and f["bank"]:
            named.setdefault(bank_tables._bank_key(f["bank"]), f["bank"])
            if f["what"] == "bank_assets":
                have.add(bank_tables._bank_key(f["bank"]))
    return [name for key, name in named.items() if key not in have]


def without_a_needed_one(statements: Iterable[Mapping[str, Any]], today: str | None = None) -> list[str]:
    """The questions that lack a figure they are not whole without, or have only an old one of it."""
    gone = missing(statements, today)
    return [q for q, whats in gone.items() if set(whats) & {*_NEEDED.get(number_of(q), ()), *(("bank_assets",) if q == "q2" else ())} or q == "q3" and {"state_share", "foreign_share"} <= set(whats)]


# ── a figure as a statement ────────────────────────────────────────────────────────────────────────────────────────
def shown(f: Mapping[str, Any]) -> str:
    said = bank_tables._shown(f)
    return written if (written := latin.shown(said)) and latin.is_latin(written) else said


_SIZES = ((Decimal(10) ** 12, "tn", "0.01"), (Decimal(10) ** 9, "bn", "0.1"), (Decimal(10) ** 6, "m", "0.1"))


MOST_SHORT = 40  # characters; the page takes 60
_SANE = Decimal(10) ** 16  # above it an amount of money is a fault of its source or its reading: it is not rounded


def short(f: Mapping[str, Any]) -> str | None:
    """An amount of money rounded for the eye, "FRP 79.2 bn" or "79.2 bn pesos" (the owner's order of 2026-12-31, point 7);
    the exact one stays in "shown", one press away. None for what is short already (a share, a count, less than a million),
    for an amount beyond every budget and for whatever cannot be rounded: it never raises. What rounds up to a thousand
    of its word takes the next word: 999,960,000 is "1.0 bn"."""
    try:
        if fields.BY_ID[f["what"]].unit != "currency" or f["amount"] is None:
            return None
        number = Decimal(f["amount"])
        if not number.is_finite() or not Decimal(10) ** 6 <= abs(number) < _SANE:
            return None
        rounded = None
        for size, word, places in reversed(_SIZES):  # millions first
            value = (number / size).quantize(Decimal(places), ROUND_HALF_EVEN)
            if abs(value) < 1000:
                rounded = f"{value:,f} {word}"
                break
        named = latin.shown(f["currency_said"]) or f["currency_said"]
        said = f"{named} {rounded}" if re.fullmatch(r"[A-Z]{3}", named) else f"{rounded} {named}"
        return said if rounded and len(said) <= MOST_SHORT else None
    except (ArithmeticError, ValueError, TypeError, KeyError):
        return None


def dollars(value: str) -> str:
    """A calculated amount in US dollars, rounded for the eye: 10000000000 → "10.0 billion US dollars"."""
    number = Decimal(value)
    size, word = next(((n, w) for n, w in ((Decimal(10) ** 12, " trillion"), (Decimal(10) ** 9, " billion"), (Decimal(10) ** 6, " million")) if number >= n), (Decimal(1), ""))
    return f"{(number / size).quantize(Decimal('0.1') if word else Decimal(1), ROUND_HALF_EVEN):,f}{word} US dollars"


def as_statement(f: Mapping[str, Any], session: str) -> dict[str, Any]:
    """The field in one sentence made by code, in the form of a statement that passed the check."""
    figure = fields.BY_ID[f["what"]]
    about = [f["date"] or "date not confirmed", *([] if figure.per_bank or f["scope"] == fields.NO_SCOPE else [f["scope"] or "scope not confirmed"])]
    of = f" of {latin.shown(f['bank']) or f['bank']}" if f["bank"] else ""
    return {"id": f["id"], "session": session, "question": f["question"], "text": f"{figure.label}{of}: {shown(f)} ({', '.join(about)}).",
            "level": None, "documents": [f["document"]], "article": None, "figure": None, "row": None, "press": f["label"] in ("press", fields.COMPANY),  # what is calculated from a company's own figure says "press" as before
            "quotes": [{"document": f["document"], "text": f["quote"], "translation": f["translation"], "in_article": False}], "field": dict(f)}


def check_fields(given: Any, read: check._Read, questions: Sequence[str], session: str, checked: fields.Checked) -> list[dict[str, Any]]:
    """The figures of one session that stand, as statements. A fault of the check itself costs the one field it met."""
    before = len(checked.fields)
    for entry in given[:fields.FIELDS["maxItems"]] if isinstance(given, list) else ():
        try:
            fields.check_fields([entry], read, questions, checked)
        except check.FAULTS:
            checked.left_out.append({"id": f"f{len(checked.fields) + len(checked.left_out) + 1}", "what": None, "rules": [check.CHECK_STOPPED]})
            checked.rules[check.CHECK_STOPPED] += 1
    return [as_statement(f, session) for f in checked.fields[before:]]


# ── a figure of the text as a field ────────────────────────────────────────────────────────────────────────────────
_SCALE_NAMES = {Decimal(10) ** n: name for n, name in ((0, "one"), (3, "thousand"), (6, "million"), (9, "billion"), (12, "trillion"))}
_A_YEAR = re.compile(r"(?<!\d)(?:19|20)\d\d(?!\d)")
IN_THE_TEXT = "the text gives a figure for this with its source; it did not pass the table's own check, so it is not repeated here"


# A figure of the text is taken only when the WHOLE sentence, from its first to its last character, has the plain form of a
# level (the second review of 2026-12-31: a list of words that must not stand in it can never be complete, so the form is
# said, and whatever is left over ends it):
#   [date, | According to <body>,] <the kind's own full name> [of the banking sector | of (all) (commercial) banks]
#   <was | were | stood at | amounted to | reached> [about | around] <the figure> [of <the kind's own base>, for every share] [date]
# A part ("to households", "owned by the state", "in foreign currency"), another base, a second number or a second clause
# fits no form, and the sentence stays in the text. A kind that has no form here is never taken from the text. The patterns
# are matched against the sentence in small letters with single spaces; "{N}" is the statement's own figure, letter by letter.
_SECTOR = r"(?: (?:of|in|at|with) (?:the banking (?:sector|system)|(?:all )?(?:commercial )?banks))"
_IS = r" (?:was|were|is|are|stood at|stands at|amounted to|reached|totall?ed|equall?ed)"
_HELD = r" (?:was|were|held|accounted for|made up|amounted to|stood at)"
_ABOUT = r"(?: (?:about|around|approximately|roughly))?"
_BANK_ASSETS = r"(?:the )?(?:total )?(?:banking (?:sector |system )?assets|assets of (?:the banking (?:sector|system)|all banks))"


def _level(name: str, sector: str = "?") -> str:
    """<name> [of the banking sector] <is> [about] <figure>; `sector` "" where the name must say whose it is, "!" where it has none."""
    return rf"(?:the )?(?:{name}){'' if sector == '!' else _SECTOR + sector}{_IS}{_ABOUT} {{N}}"


def _share(part: str, base: str) -> tuple[str, str]:
    """<part> held [about] <figure> of <base>; the share of <part> in <base> was [about] <figure>. Never without its base."""
    return (rf"(?:the )?(?:{part}){_SECTOR}?{_HELD}{_ABOUT} {{N}} of (?:{base})", rf"(?:the )?share of (?:{part}) (?:in|of) (?:{base}){_IS}{_ABOUT} {{N}}")


_PER_PERSON = r"(?: (?:per|for one|for each) (?:depositor|person)(?: (?:per|at each|in each) bank)?)?"
_FORMS: dict[str, tuple[str, ...]] = {
    "banks": (rf"the number of (?:commercial |licensed )?banks{_IS} {{N}}", r"there (?:are|were) {N} (?:commercial |licensed )?banks"),
    "assets": (_level("total assets", ""), rf"(?:the )?banking (?:sector|system)(?:'s)? total assets{_IS}{_ABOUT} {{N}}"),
    "gdp": (_level("(?:nominal )?(?:gdp|gross domestic product)", "!"),),
    "assets_to_gdp": (rf"(?:the )?(?:total )?assets{_SECTOR}{_IS}{_ABOUT} {{N}} of (?:nominal )?gdp", _level("(?:banking (?:sector |system )?)?assets[- ]to[- ]gdp(?: ratio)?")),
    "financial_system_share": _share("banks|banking (?:sector|system)", r"(?:the )?(?:total )?(?:financial[- ](?:sector|system) assets|assets of the financial (?:sector|system))"),
    "state_share": _share("(?:state|government)[- ]owned banks", _BANK_ASSETS),
    "foreign_share": _share("foreign[- ](?:owned|controlled) banks", _BANK_ASSETS),
    "private_share": _share("private domestic banks|privately[- ]owned domestic banks|domestic private banks", _BANK_ASSETS),
    "car": (_level("capital adequacy ratio|total (?:regulatory )?capital ratio"),),
    "tier1": (_level("tier 1 (?:capital )?ratio"),),
    "cet1": (_level("cet ?1 (?:capital )?ratio|common equity tier 1 (?:capital )?ratio"),),
    "npl": (_level("non-performing loans?(?: ratio)?|npl ratio|share of non-performing loans") + r"(?: of (?:total|gross|all) loans)?",),
    "roa": (_level(r"return on (?:average )?assets(?: \(roa\))?"),),
    "roe": (_level(r"return on (?:average )?equity(?: \(roe\))?"),),
    "lcr": (_level(r"liquidity coverage ratio(?: \(lcr\))?"),),
    "nsfr": (_level(r"net stable funding ratio(?: \(nsfr\))?"),),
    "loans": (_level("(?:total|gross) loans|(?:total |gross )?loan portfolio", ""),),
    "deposits": (_level("total deposits", ""),),
    "loans_to_deposits": (_level("loans?[- ]to[- ]deposits? ratio"),),
    "loans_fx_share": (*_share("loans in foreign currency|foreign[- ]currency loans", rf"(?:total|all) loans{_SECTOR}?"), _level("loan dollari[sz]ation(?: ratio)?")),
    "deposits_fx_share": (*_share("deposits in foreign currency|foreign[- ]currency deposits", rf"(?:total|all) deposits{_SECTOR}?"), _level("deposit dollari[sz]ation(?: ratio)?")),
    "deposit_limit": (rf"(?:the )?deposit (?:insurance|guarantee) (?:coverage )?limit{_IS} {{N}}{_PER_PERSON}", rf"deposits are (?:insured|guaranteed|covered) up to {{N}}{_PER_PERSON}"),
}
_MONTH = "january|february|march|april|may|june|july|august|september|october|november|december"
_A_DAY = rf"(?:(?:19|20)\d\d-\d\d(?:-\d\d)?|(?:\d{{1,2}} (?:{_MONTH}) |(?:{_MONTH}) \d{{1,2}},? |(?:{_MONTH}) |q[1-4] )?(?:19|20)\d\d)"
_WHEN = rf"(?:in|on|at|as of|as at|by|for) (?:the )?(?:end of |end-|close of )?{_A_DAY}"
_LEAD = rf"(?:{_WHEN}, |according to [^,;:]{{2,80}}, )?"
_PER_CENT = re.compile(r"\d[\d.,]*(?: ?%| per ?cent| percent)")
_AN_AMOUNT = re.compile(r"(?:[a-z]{3} )?\d[\d.,]*(?: (?:thousand|million|billion|trillion))?(?: (?!(?:in|of|to|for|on|at|by|from|with|and|or|per)\b)[^\W\d_]+){0,2}")


def _is_plain_level(figure: fields.Figure, text: str, value: str) -> bool:
    """The whole sentence is one of this kind's forms around the statement's own figure, and nothing is left over."""
    sentence, said = (" ".join(x.casefold().split()) for x in (text, value))
    sentence = sentence.removesuffix(".")
    if figure.unit == "number":
        found = re.fullmatch(r"(\d+)(?: (?:commercial |licensed )?banks)?", said)
        number = found[1] if found else None
    else:
        number = said if (_PER_CENT if figure.unit == "%" else _AN_AMOUNT).fullmatch(said) else None
    if not number or len(sentence) > 400:
        return False
    return any(re.fullmatch(_LEAD + form.replace("{N}", re.escape(number)) + rf"(?: {_WHEN})?", sentence) for form in _FORMS.get(figure.id, ()))


_MONTH_NAMES = "january february march april may june july august september october november december".split()
_ANY_MONTH = "|".join(_MONTH_NAMES)
_DATES = (
    (re.compile(r"((?:19|20)\d\d)(?:-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?)?"), lambda m: "-".join(x for x in m.groups() if x)),
    (re.compile(r"((?:19|20)\d\d)-q([1-4])|q([1-4])\s+((?:19|20)\d\d)"), lambda m: f"{m[1] or m[4]}-Q{m[2] or m[3]}"),
    (re.compile(rf"(?:(\d{{1,2}})\s+)?({_ANY_MONTH})\s+((?:19|20)\d\d)"), lambda m: f"{m[3]}-{_MONTH_NAMES.index(m[2]) + 1:02d}" + (f"-{int(m[1]):02d}" if m[1] else "")),
    (re.compile(rf"({_ANY_MONTH})\s+(\d{{1,2}}),?\s+((?:19|20)\d\d)"), lambda m: f"{m[3]}-{_MONTH_NAMES.index(m[1]) + 1:02d}-{int(m[2]):02d}"),
    (re.compile(r"(?:the\s+)?(?:end|close)\s+of\s+((?:19|20)\d\d)|(?:year-?end|end-)\s?((?:19|20)\d\d)"), lambda m: f"{m[1] or m[2]}-12-31"),
)


def date_of(said: str | None) -> str | None:
    """The date of a statement's figure in the form of a field's, whole: "31 December 2025" → "2025-12-31", "June 2025" →
    "2025-06", "Q4 2025" → "2025-Q4", "the end of 2025" → "2025-12-31". None for whatever is not read to its last word: a date
    is never cut to its year here, for a figure of June must not stand as the year's."""
    words = " ".join((said or "").casefold().replace(",", ", ").split())
    for pattern, written in _DATES:
        if found := pattern.fullmatch(words):
            date = written(found)
            return date if fields.parsed(date) else None
    return None


def _fits(figure: fields.Figure, s: Mapping[str, Any]) -> bool:
    """The statement's figure may be this figure of the tables: of its question, and the whole sentence is the plain form
    of this kind's level (`_is_plain_level`). In doubt it is not."""
    value = (s.get("figure") or {}).get("value") or ""
    return not figure.per_bank and figure.question == number_of(s["question"]) and _is_plain_level(figure, s["text"], value)


def _as_fields(figure: fields.Figure, s: Mapping[str, Any]) -> list[dict[str, Any]]:
    """The statement's figure written as a field of this kind, once for each quotation and scope it may have. Only what the
    statement itself gives: its number, scale and currency, its date whole (`date_of`), its own quotation. A date that is
    not read whole gives no field at all."""
    value = t.flat(t.fold(s["figure"]["value"]))
    found = figures.amounts(value)
    date = date_of(s["figure"]["date"])
    if len(found) != 1 or found[0].scale not in _SCALE_NAMES or s["figure"]["date"] is not None and date is None:
        return []
    a = found[0]
    currency = " ".join(figures._SCALE.sub(" ", value[:a.number_start] + " " + value[a.number_end:]).split()) or None if figure.unit == "currency" else None
    if figure.unit == "currency" and currency is None:
        return []
    return [{"question": s["question"], "what": figure.id, "bank": None, "value": value[a.number_start:a.number_end], "scale": _SCALE_NAMES[a.scale], "unit": figure.unit,
             "currency": currency, "date": date, "scope": scope, "document": q["document"], "quote": q["text"], "translation": q["translation"], "method": None}
            for q in s["quotes"] for scope in figure.scopes]


def from_the_text(statements: Sequence[Mapping[str, Any]], read: check._Read, questions: Sequence[str], session: str, checked: fields.Checked) -> list[dict[str, Any]]:
    """The figures that a session wrote into a statement and not into a field (the owner's order of 2026-12-31, point 3): each
    goes through THE SAME check as a field (fields.check_fields) and stands only when it passes it whole, with its scope and
    with every part of its date, as exactly one figure of the tables. Where two kinds of figure would pass, nobody can say
    which it is, and it stays in the text alone (`tables` then says so in the cell). A field of the same kind that is as
    new or newer keeps it out; an older one does not: the newer figure is not thrown away."""
    made: list[dict[str, Any]] = []
    for s in statements:
        if not s.get("figure") or s["figure"]["applies"] != "now":
            continue
        passing: dict[str, dict[str, Any]] = {}
        for figure in (f for f in fields.for_question(number_of(s["question"])) if _fits(f, s)):
            for entry in _as_fields(figure, s):
                try:
                    trial = fields.check_fields([entry], read, questions)
                except check.FAULTS:
                    continue
                if trial.fields and trial.fields[0]["scope"] is not None and trial.fields[0]["date"] == entry["date"]:
                    passing.setdefault(figure.id, entry)
                    break
        if len(passing) != 1:
            continue
        [(what, entry)] = passing.items()
        there = [f for f in checked.fields if f["what"] == what]
        ends = fields.period_end(entry["date"])
        if not there or ends and all(f["date"] is None or fields.period_end(f["date"]) < ends for f in there):  # type: ignore[operator]
            made += check_fields([entry], read, questions, session, checked)
    return made


def _tells_of(figure: fields.Figure, s: Mapping[str, Any]) -> bool:
    """The statement speaks of this kind of figure in the words a source's row names it by: enough for the cell's note that
    the text tells something of it, never enough to take its number (`_fits`)."""
    value = s["figure"].get("value") or ""
    return (not figure.per_bank and figure.id != "usd_rate" and figure.question == number_of(s["question"]) and bool(re.search(rf"(?<![^\W_])(?:{figure.named})", s["text"], re.IGNORECASE))
            and (figure.unit == "%") == bool(re.search(r"%|per\s?cent", value, re.IGNORECASE)))


def _said_in_the_text(made: dict[str, Any], statements: Sequence[Mapping[str, Any]]) -> None:
    """A figure that is missing in the table while a statement of the text gives one of its kind: the cell says so. The table
    never says "not found" in silence of what the text tells."""
    told = [s for s in statements if "field" not in s and s.get("figure")]
    for row in made["key_figures"]:
        figure = fields.BY_ID.get(row["what"])
        if figure and row["state"] == bank_tables.NOT_FOUND and row["reason"] is None and any(_tells_of(figure, s) for s in told):
            row["reason"] = IN_THE_TEXT


# ── the tables ─────────────────────────────────────────────────────────────────────────────────────────────────────
REFUSED_FOR = form.list_of(form.object_of(refusal=form.NUMBER, what=form.list_of(form.choice(*fields.BY_ID), 12, 1)), 20)  # of a session's answer


def refused(record: check.Record, given: Mapping[str, Sequence[str]], answers: Mapping[str, Any]) -> dict[str, list[str]]:
    """A figure's id → the sites that refused while that very figure was sought there (the owner's order of 2026-12-31, point
    2). A session says it in `refused_for` of its answer: the number of the refusal and the figures it looked for at that
    address. Code holds it only when the reader's record has this refusal for this session, the figure is one of the
    session's own questions, and the site is one of an authority or institution of which nothing was opened in the whole
    run. Everything else is "not found": one refusal says nothing of the other figures of its question."""
    opened = {fetch.host(fetch.plain(d.address)) for d in record.documents.values()}
    found: dict[str, list[str]] = {}
    for session, addresses in record.refused_by.items():
        answer = answers.get(session)
        said = answer.get("refused_for") if isinstance(answer, dict) else None
        own = {f.id for q in given.get(session, ()) for f in fields.for_question(number_of(q))}
        for entry in said[:REFUSED_FOR["maxItems"]] if isinstance(said, list) else ():
            if form.shape_problems(entry, REFUSED_FOR["items"]):
                continue
            address = record.refusal_numbers.get(entry["refusal"])
            if address is None or address not in addresses:
                continue
            host = fetch.host(fetch.plain(address))
            if host in opened or hosts.label(host) == "press" or hosts.body(host) == _CLOSED:
                continue
            for what in entry["what"]:
                if what in own and host not in found.setdefault(what, []):
                    found[what].append(host)
    return found


def tables(statements: Iterable[Mapping[str, Any]], record: check.Record, given: Mapping[str, Sequence[str]], answers: Mapping[str, Any]) -> dict[str, Any]:
    """The tables from the figures that stand after the review. Two documents of one site are one source for a series of
    years (bank_tables._soundness)."""
    statements = list(statements)
    sites = {d.number: fetch.host(fetch.plain(d.address)).removeprefix("www.") for d in record.documents.values()}
    made = bank_tables.tables([s["field"] for s in statements if "field" in s], refused(record, given, answers), record.day, sites)
    _said_in_the_text(made, statements)
    return made


def _cells(made: Mapping[str, Any]) -> Iterable[Mapping[str, Any]]:
    yield from made["key_figures"]
    for bank in made["largest_banks"]["rows"]:
        yield from (bank[name] for name in ("assets", "share", "owner", "systemic"))
    yield from made["largest_banks"]["top"]
    for row in (*made["soundness"]["rows"], *made["soundness"]["apart"]):
        yield from row["cells"].values()
        yield from row["other_dates"]


def rests_on(made: Mapping[str, Any]) -> list[str]:
    """The figures a reader finds in the tables, in their own cell or behind a calculated one."""
    of = {c["id"]: c["of"] for c in made["calculated"]}
    return list(dict.fromkeys(i for cell in _cells(made) for i in (*([cell["field"]] if cell["field"] else of.get(cell["calculation"], [])), *(b["field"] for b in cell.get("also", ())))))


def lacking(made: Mapping[str, Any]) -> dict[str, list[str]]:
    """Question → what it is not whole without and the tables do not have, in plain words."""
    rows = {r["what"]: r for r in made["key_figures"]}

    def gone(what: str) -> bool:
        return rows[what]["state"] in (bank_tables.NOT_FOUND, bank_tables.REFUSED)

    found = {f"q{n}": [rows[what]["label"] for what in whats if gone(what)] for n, whats in _NEEDED.items()}
    if not any(r["assets"]["field"] for r in made["largest_banks"]["rows"]):
        found["q2"] = ["the largest banks with their assets"]
    if gone("state_share") and gone("foreign_share"):
        found["q3"] = ["the share of state-owned and of foreign-owned banks"]
    return {question: names for question, names in found.items() if names}


def for_page(made: Mapping[str, Any], known: Mapping[str, Mapping[str, Any]], cited: Callable[[dict[str, Any]], dict[str, Any]]) -> dict[str, Any]:
    """The tables as the page gets them. `cited` gives an entry the numbers of its sources (report.body)."""
    calculated = {c["id"]: c for c in made["calculated"]}

    def figure(i: str) -> dict[str, Any]:
        f = known[i]["field"]
        name = fields.BY_ID[f["what"]].label + (f", {latin.shown(f['bank']) or f['bank']}" if f["bank"] else "")
        return cited({"label": name, "shown": shown(f), "date": f["date"], "rests_on": [i]})

    def cell(c: Mapping[str, Any]) -> dict[str, Any]:
        whole = {name: c[name] for name in ("state", "date", "scope", "reason")} | {"shown": c["shown"], "hosts": list(c["hosts"])}
        if c.get("newest_found"):
            whole["newest_found"] = True  # older than twelve months, and nothing newer was found
        if c["field"]:
            whole = cited({**whole, "shown": shown(known[c["field"]]["field"]), "rests_on": [c["field"]]})
            if (rounded := short(known[c["field"]]["field"])) and rounded != whole["shown"]:
                whole["short"] = rounded
            if known[c["field"]]["field"]["label"] == fields.COMPANY:
                whole["company"] = True  # read on the bank's own site
        elif c["calculation"]:
            how = calculated[c["calculation"]]
            if how["currency"] == "USD":
                whole["shown"] = dollars(how["value"])
            whole |= {"formula": how["formula"], "of": [figure(i) for i in how["of"]]}
        behind = [c["field"]] if c["field"] else calculated[c["calculation"]]["of"] if c["calculation"] else []
        whole.pop("press_only", None)
        # the owner's order of 2026-12-31, point 8: a bank's own report says "Company", not "Press". The site's name alone proves no owner (the
        # second review, S4), so the label gives no better rank, and what is calculated from such a figure keeps "press only"
        own = bool(c["field"]) and known[c["field"]]["field"]["label"] == fields.COMPANY
        if any(known[i]["press"] for i in behind) and not own:
            whole["press_only"] = True  # a calculated figure is as good as its worse source
        if any(known[i].get("not_reviewed") for i in behind):
            whole["not_reviewed"] = True
        if c.get("also"):  # another source's figure of the same date, and one for later: each with its own source
            whole["also"] = [{"kind": b["kind"], **figure(b["field"])} for b in c["also"]]
        return whole

    def series(row: Mapping[str, Any]) -> dict[str, Any]:
        return {"label": row["label"], "scope": row["scope"], "method": [*row["method"], *([bank_tables.SEVERAL_REPORTS] if row.get("several") else [])], "cells": [cell(row["cells"][year]) for year in made["soundness"]["years"]],
                "other_dates": [figure(c["field"]) for c in row["other_dates"]]}

    def named(row: Mapping[str, Any]) -> str:
        first, *more = (latin.shown(name) or name for name in (row["bank"], *row["also_named"]))
        return first + (f" (also: {', '.join(more)})" if more else "")

    banks = made["largest_banks"]
    return {
        "key_figures": [{"label": row["label"], "cell": cell(row)} for row in made["key_figures"]],
        "largest_banks": {"date": banks["date"], "rows": [{"bank": named(r), **{name: cell(r[name]) for name in ("assets", "share", "owner", "systemic")}} for r in banks["rows"]],
                          "top": [{"label": row["label"], "cell": cell(row)} for row in banks["top"]], "note": banks["note"]},
        "soundness": {"years": list(made["soundness"]["years"]), "rows": [series(r) for r in made["soundness"]["rows"]], "apart": [series(r) for r in made["soundness"]["apart"]],
                      "missing": list(made["soundness"].get("missing", ()))},
        "refused_hosts": list(made.get("refused_hosts", ())), "note": NOTE}


# ── the text around them ───────────────────────────────────────────────────────────────────────────────────────────
HEADINGS = {9: "Bank failures, rescues, mergers and licences withdrawn", 11: "What changes next"}
_LINES_FIRST = (1, 2, 4, 3, 5, 9, 11, 10, 7, 8, 6)  # which lines stay when there are more than eight


def arranged(glance: Sequence[dict[str, Any]], sections: Sequence[dict[str, Any]], asks_for: Mapping[str, str], fixed_places: Mapping[str, int]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """"At a glance" with at most eight lines, and the sections in the order of the questions: each stands where most of
    what it rests on belongs, those of the lead researcher's own questions after the eleven. `asks_for`: statement → its
    question; `fixed_places`: a heading code writes itself → the question it belongs to."""
    def number(entry: Mapping[str, Any]) -> int:
        return number_of(asks_for[entry["rests_on"][0]]) or COUNT + 1

    titles = {q["title"]: n for n, q in enumerate(QUESTIONS, 1)}
    kept = sorted(glance, key=lambda line: _LINES_FIRST.index(titles[line["question"]]) if line["question"] in titles else COUNT)[:MOST_LINES]
    lines = [line for line in glance if any(line is one for one in kept)]

    def place(section: Mapping[str, Any]) -> int:
        if section["heading"] in fixed_places:
            return fixed_places[section["heading"]]
        numbers = [number(e) for b in section["blocks"] for e in (b.get("sentences") or b.get("rows") or ())]
        return max(set(numbers), key=lambda n: (numbers.count(n), -n))

    placed = sorted(((place(s), s) for s in sections), key=lambda x: x[0])
    seen: set[int] = set()
    found = []
    for n, section in placed:
        if n in HEADINGS and n not in seen and section["heading"] not in fixed_places:
            seen.add(n)
            section = {**section, "heading": HEADINGS[n]}
        found.append(section)
    return lines, found
