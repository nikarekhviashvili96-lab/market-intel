"""Whether a figure a session wrote stands in what it quotes, when only the way of writing differs (the owner's order of
2026-12-30, point 3): "USD 1,000 per month" and "1 000 US dollars a month", "4%" and "4 per cent", "500 mln tenge" and
"KZT 500 million". Until then a figure had to stand letter for letter, and most of those that were found fell for that.

- `amounts` reads every amount of a text: its number, its scale and its unit. Two are the same when number times scale and
  the unit are. Nothing is guessed: "$" is not told as US dollars, an amount without a unit has none, "million" is never "billion".
- What is no currency and no per cent is counted things ("12 companies"): the word must stand beside that number, after it
  or, when nothing follows, before it ("Companies: 12").
- In a table the unit may stand in the heading: of the cell itself ("Assets, million tenge: 500"), of its column or its row.
- The other words of a figure must stand in the quotation too: "per month" is not "per year", "4% of deposits" is not "4% of
  loans", "at least" is not "up to".
- `of_the_sentence`: a statement whose field does not hold, but whose own sentence has exactly one amount that does, has
  that one.

What it does not prove: that the amount is the one the question asks for. The reviewers read for that.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, replace
from decimal import Decimal, InvalidOperation

from ingest.research import claims
from ingest.research import text as t

# ── the words ──────────────────────────────────────────────────────────────────────────────────────────────────────
_SCALES = ((Decimal(10) ** 12, r"trillions?|trln|tn|триллион\w*|трлн|ტრილიონ\w*|ტრლნ"),
           (Decimal(10) ** 9, r"billions?|bln|bn|mrd|mlrd|milliards?|milyard|миллиард\w*|млрд|მილიარდ\w*|მლრდ"),
           (Decimal(10) ** 6, r"millions?|mln|mio|mn|milyon|миллион\w*|млн|მილიონ\w*|მლნ"),
           (Decimal(10) ** 3, r"thousands?|thsd|ths|тыс|тысяч\w*|ათას\w*"))
_SCALE = re.compile("|".join(f"(?P<s{n}>{words})" for n, (_, words) in enumerate(_SCALES)) .join((r"(?<![^\W\d_])(?:", r")(?![^\W_])\.?")), re.IGNORECASE)
_SHARES = (("pp", r"percentage\s+points?|p\.?p\.?(?![^\W_])|процентн\w+\s+пункт\w*|პროცენტული\s+პუნქტ\w*"), ("bp", r"basis\s+points?|bps(?![^\W_])"),
           ("%", r"%|per\s?cent(?![^\W_])|pct(?![^\W_])|процент\w*|პროცენტ\w*"), ("‰", r"‰|per\s+mille(?![^\W_])|promille(?![^\W_])"))
# The names of one currency; what several countries share ("dollars", "$", "som") stands for itself and is never told as one of them
_NAMES = {
    "USD": r"us\s?\$|u\.?s\.?\s+dollars?|american\s+dollars?|доллар\w*\s+сша|აშშ\s+დოლარ\w*", "CAD": r"ca?\$|canadian\s+dollars?", "AUD": r"au?\$|australian\s+dollars?",
    "SGD": r"s\$|singapore\s+dollars?", "HKD": r"hk\$|hong\s+kong\s+dollars?", "NZD": r"nz\$|new\s+zealand\s+dollars?",
    "EUR": r"€|euros?|евро|ევრო\w*", "GBP": r"£|pounds?\s+sterling|british\s+pounds?", "KZT": r"₸|tenges?|тенге|теңге", "GEL": r"₾|laris?|лари|ლარ\w*",
    "UZS": r"uzbek\s+sou?ms?|so'm|сўм\w*", "KGS": r"kyrgyz\s+soms?", "RUB": r"₽|russian\s+rou?bles?", "BYN": r"belarusian\s+rou?bles?", "AMD": r"֏|drams?|драм\w*",
    "UAH": r"₴|hryvnias?|hryvnyas?|гривен\w*|гривн\w*|грн", "TRY": r"₺|turkish\s+liras?", "AZN": r"₼|azerbaijani\s+manats?", "TMT": r"turkmen\s+manats?", "TJS": r"somonis?|сомони",
    "MNT": r"₮|tugriks?|togrogs?", "CNY": r"yuans?|renminbi|rmb", "JPY": r"yen", "INR": r"₹|indian\s+rupees?", "CHF": r"swiss\s+francs?", "PLN": r"zlotys?|zł", "HUF": r"forints?",
    "CZK": r"czech\s+(?:koruna\w*|crowns?)", "BGN": r"levs?|leva", "RON": r"romanian\s+(?:leu|lei)", "MDL": r"moldovan\s+(?:leu|lei)", "ILS": r"₪|shekels?", "KRW": r"₩|korean\s+won",
    "VND": r"₫|vietnamese\s+dong", "THB": r"฿|bahts?", "NGN": r"₦|nairas?", "GHS": r"₵|cedis?", "PHP": r"₱|philippine\s+pesos?", "ZAR": r"south\s+african\s+rands?",
    "$": r"\$|dollars?|доллар\w*|დოლარ\w*", "£": r"pounds?", "som": r"sou?ms?|сум(?:ов|а|ы)?|сом(?:ов|а|ы)?", "rouble": r"rou?bles?|рубл\w*|руб", "manat": r"manats?|манат\w*",
    "¥": r"¥", "rupee": r"rupees?", "franc": r"francs?", "peso": r"pesos?", "lira": r"liras?", "leu": r"leu|lei", "krona": r"kron(?:a|e|or|er)", "dinar": r"dinars?",
    "dirham": r"dirhams?", "riyal": r"ri[ya]als?", "shilling": r"shillings?", "rand": r"rands?"}
_SHARED = {"$": {"USD", "CAD", "AUD", "SGD", "HKD", "NZD"}, "£": {"GBP"}, "som": {"UZS", "KGS"}, "rouble": {"RUB", "BYN"}, "manat": {"AZN", "TMT"}, "¥": {"JPY", "CNY"},
           "rupee": {"INR"}, "franc": {"CHF"}, "peso": {"PHP"}, "lira": {"TRY"}, "leu": {"RON", "MDL"}, "rand": {"ZAR"}}
_CODES = ("AED ALL AMD ARS AUD AZN BAM BDT BGN BHD BRL BYN CAD CHF CLP CNY COP CZK DKK DZD EGP ETB EUR GBP GEL GHS HKD HRK HUF IDR ILS INR IQD ISK JOD JPY KES KGS KRW KWD KZT LBP LKR MAD MDL"
          " MKD MNT MXN MYR NGN NOK NPR NZD OMR PEN PHP PKR PLN QAR RON RSD RUB RWF SAR SEK SGD THB TJS TMT TND TRY TWD TZS UAH UGX USD UYU UZS VND XAF XOF ZAR ZMW").split()
_CURRENCY = re.compile(rf"(?<![A-Za-z])(?P<code>{'|'.join(_CODES)})(?![^\W\d_])|(?i:" + "|".join(
    f"(?P<c{n}>" + "|".join((r"(?<![^\W\d_])" if piece[0].isalpha() or piece[0] in "(" else "") + piece + (r"(?![^\W_])" if piece[-1] not in "$€£₸₾₽֏₴₺₼₮₹₪₩₫฿₦₵₱¥" else "") for piece in _split) + ")"
    for n, _split in enumerate(re.split(r"\|(?![^()]*\))", words) for words in _NAMES.values())) + ")")
_CURRENCIES = tuple(_NAMES)
_SHARE = re.compile("|".join(f"(?P<u{n}>{words})" for n, (_, words) in enumerate(_SHARES)), re.IGNORECASE)
_SPELLED = {word: n for n, word in enumerate("one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(), 1)}
_WRITTEN = re.compile(rf"{t._NUMBER.pattern}|(?<![\w-])(?:{'|'.join(sorted(_SPELLED, key=len, reverse=True))})(?![\w-])", re.IGNORECASE)
# "AT1" is a kind of capital; "stood at 3.1%" is an amount (2026-12-30: until then the "3" of it was taken for a name)
_NO_AMOUNT = re.compile(r"\b(?:(?:tier|cet|basel|stage|level|pillar|class|category|type|group|ifrs|ias)[\s-]?\d+|(?-i:AT)-?[12])\b", re.IGNORECASE)
_PERIODS = {"day": r"(?:per|a|each|every)\s+(?:calendar\s+)?day|/\s?day|daily|в\s+день|ежедневн\w*|დღეში", "week": r"(?:per|a|each|every)\s+week|/\s?week|weekly|в\s+неделю|კვირაში",
            "month": r"(?:per|a|each|every)\s+(?:calendar\s+)?month|/\s?month|monthly|в\s+месяц|ежемесячн\w*|თვეში", "quarter": r"(?:per|a|each|every)\s+quarter|/\s?quarter|quarterly|в\s+квартал",
            "year": r"(?:per|a|each|every)\s+(?:calendar\s+)?year|/\s?year|per\s+annum|p\.\s?a\.|yearly|annual(?:ly)?|в\s+год|ежегодн\w*|წელიწადში|წელს"}
_PERIOD = re.compile("|".join(f"(?P<{name}>(?<![^\\W_])(?:{words})(?![^\\W_]))" for name, words in _PERIODS.items()), re.IGNORECASE)
_BOUNDS = (re.compile(r"\bup\s+to\b|\bat\s+most\b|\bmaximum\b|\bmax\b|\b(?:no|not)\s+(?:more|higher|greater)\s+than\b|\bnot?\s+exceed\w*\b|\bceiling\b|\bcapped\b|\bwithin\b|не\s+(?:более|выше|превыша\w*)|\bдо\b|არაუმეტეს|მდე\b", re.IGNORECASE),
           re.compile(r"\bat\s+least\b|\bminimum\b|\bmin\b|\bminimal\b|\bsmallest\b|\b(?:no|not)\s+(?:less|lower|fewer)\s+than\b|\bfloor\b|не\s+(?:менее|ниже)|\bминимальн\w*|არანაკლებ|მინიმალურ\w*|მინიმუმ", re.IGNORECASE))
_FILLER = frozenset("""the a an of for in at by as and or to per each every is are was were be been being has have had with on from than that this which it its total about approximately around some
    over under above below more less not no up least most maximum minimum max min exceed ceiling floor only today now currently end since until both all stood amounted equal equals reached
    against between during after before under into out their his her there these those can may must shall will would""".split())
_WORD = re.compile(r"[^\W\d_]{2,}")
_BESIDE = 60  # characters around a number in which its thing stands
_COUNTED = re.compile(r"\b(?:number|count|quantity|количество|число|რაოდენობა)\b", re.IGNORECASE)
_TIMES = frozenset(("day", "week", "month", "quart", "year", "hour", "minut"))
_JOINED = re.compile(r"\s*(?:-|to|до)\s*", re.IGNORECASE)


@dataclass(frozen=True)
class Amount:
    value: Decimal
    scale: Decimal
    unit: str  # a currency, "%", "pp", "bp", "‰", or "" for counted things and for none
    start: int
    end: int  # of the whole, its scale and unit with it
    number_start: int
    number_end: int

    @property
    def size(self) -> Decimal:
        return self.value * self.scale


def _stem(word: str) -> str:
    said = word.casefold()
    said = said[:-3] + "y" if said.endswith("ies") and len(said) > 4 else said[:-1] if said.endswith("s") and len(said) > 3 else said
    return said[:5]


def _things(text: str) -> list[str]:
    """The stems of the words that say what is counted, without those of an amount."""
    bare = _PERIOD.sub(" ", _SHARE.sub(" ", _CURRENCY.sub(" ", _SCALE.sub(" ", text))))
    return [_stem(word) for word in _WORD.findall(bare) if word.casefold() not in _FILLER and word.casefold() not in _SPELLED]


def _currency(found: re.Match[str]) -> str:
    return found["code"] or _CURRENCIES[next(n for n in range(len(_CURRENCIES)) if found[f"c{n}"])]


def _scale(found: re.Match[str]) -> Decimal:
    return next(size for n, (size, _) in enumerate(_SCALES) if found[f"s{n}"])


def _share(found: re.Match[str]) -> str:
    return next(unit for n, (unit, _) in enumerate(_SHARES) if found[f"u{n}"])


def _masked(text: str) -> str:
    """Dates, the numbers of laws and names like "Tier 1" away, every other character in its place."""
    for rule in (claims._A_DATE, claims._NO_AMOUNT, _NO_AMOUNT):
        text = rule.sub(lambda m: "\x00" * len(m[0]), text)
    return text


def amounts(said: str) -> list[Amount]:
    """Every amount of a folded, flat text, in its order. The first of a range has the unit of the second."""
    text, found = _masked(said), []
    for m in _WRITTEN.finditer(text):
        a, b = m.span()
        before, after = text[max(0, a - 30):a], text[b:b + 40]
        if re.match(r"(?:st|nd|rd|th)\b", after) or re.search(r"[^\W\d_]$", before) and not any(c.end() == len(before) for c in _CURRENCY.finditer(before)):
            continue
        try:
            written = _SPELLED.get(m[0].casefold())
            pieces = [str(written)] if written else t._canonical(m[0])
            if len(pieces) != 1:
                continue  # "15.1.2"
            value = Decimal(pieces[0])
        except InvalidOperation:
            continue
        if m[0][0].isdigit() and re.search(r"(?:^|[^\w.,)])-$", before):
            value = -value
        start, end, unit, scale = a, b, "", Decimal(1)
        lead = next((c for c in _CURRENCY.finditer(before) if re.fullmatch(r"\s?", before[c.end():]) or _SCALE.fullmatch(before[c.end():].strip())), None)
        if lead:
            unit, start = _currency(lead), a - len(before) + lead.start()
            if behind := _SCALE.search(before[lead.end():]):
                scale = _scale(behind)
        at = b + len(after) - len(after.lstrip())
        if sized := _SCALE.match(text, at) if at - b <= 1 else None:
            scale, end = _scale(sized), sized.end()
        elif lead and re.match(r"\s?m(?![^\W_])", after):
            scale, end = Decimal(10) ** 6, b + re.match(r"\s?m", after).end()  # type: ignore[union-attr]
        rest = end + (text[end:end + 1] == " ")
        if share := _SHARE.match(text, rest):
            if lead:
                continue
            unit, end = _share(share), share.end()
        elif not lead and (named := _CURRENCY.match(text, rest)):
            unit, end = _currency(named), named.end()
        found.append(Amount(value, scale, unit, start, end, a, b))
    for n in range(len(found) - 1, 0, -1):
        first, second = found[n - 1], found[n]
        if _JOINED.fullmatch(text[first.end:second.start]) or re.search(r"\bbetween\s*$", text[max(0, first.start - 10):first.start], re.IGNORECASE) and re.fullmatch(r"\s*and\s*", text[first.end:second.start]):
            if first.scale == 1 and first.unit in ("", second.unit) or first.scale == 1 and not second.unit:
                found[n - 1] = replace(first, scale=second.scale, unit=first.unit or second.unit)
            if not second.unit and first.unit:
                found[n] = replace(second, unit=first.unit)
            if not found[n - 1].unit:
                found[n - 1] = replace(found[n - 1], unit=found[n].unit)
    return found


def _same_unit(wanted: str, there: str) -> bool:
    """One currency under two names, or the shared name of one of its own. A shared name is never told as one country's."""
    return wanted == there or there in _SHARED.get(wanted, ())


# ── the heading of a cell ──────────────────────────────────────────────────────────────────────────────────────────
def _headings(folded: str, at: int, end: int) -> list[str]:
    """What stands over the bare number [at, end) of a table: the words before it in its own cell, its column's heading, its
    row's, and the line above the table; none where the number has other words after it, or is no table's."""
    first, last = folded.rfind("\n", 0, at) + 1, folded.find("\n", end)
    line = folded[first:last if last >= 0 else len(folded)]
    cells, place, own = line.split(" | "), at - first, ""
    if len(cells) < 2:
        return []
    column = line[:place].count(" | ")
    begins = sum(len(cell) + 3 for cell in cells[:column])
    if line[place + end - at:begins + len(cells[column])].strip(" *"):
        return []
    own = line[begins:place]
    above, rest = [], folded[:max(0, first - 1)].split("\n") if first else []
    while rest and len(rest[-1].split(" | ")) == len(cells) and len(above) < 5_000:
        above.append(rest.pop())
    return [x for x in (own, above[-1].split(" | ")[column] if above else "", cells[0] if column else "", rest[-1] if rest and len(rest[-1]) <= 200 else "") if x.strip()]


def _with_heading(amount: Amount, headings: Sequence[str]) -> Amount:
    """A number that has neither scale nor unit with those of its nearest heading that names one, and only one."""
    if amount.unit or amount.scale != 1:
        return amount
    for said in headings:
        units = {_currency(m) for m in _CURRENCY.finditer(said)} | {_share(m) for m in _SHARE.finditer(said)}
        scales = {_scale(m) for m in _SCALE.finditer(said)}
        if _COUNTED.search(said):
            return amount  # "Banks, number": the unit above the table is not this column's
        if units or scales:
            return replace(amount, unit=units.pop() if units else "", scale=scales.pop() if scales else Decimal(1)) if len(units) <= 1 and len(scales) <= 1 else amount
    return amount


# ── whether a figure stands ────────────────────────────────────────────────────────────────────────────────────────
def _until(text: str, is_before: bool = False) -> str:
    """The piece beside a number: to the next number, cell, or end of a clause."""
    pieces = re.split(r"[.;,|()]|\d", text)
    return pieces[-1] if is_before else pieces[0]


def _period(text: str) -> set[str]:
    return {name for m in _PERIOD.finditer(text) for name in _PERIODS if m[name]}


def stands(value: str, folded: str, start: int, end: int) -> bool:
    """The figure stands in the piece [start, end) of a folded text, whatever its way of writing."""
    said, text = t.flat(t.fold(value)), t.flat(folded)
    wanted, first = amounts(said), max(0, start - 80)
    if not wanted:
        return False
    there = [replace(x, start=x.start + first, end=x.end + first, number_start=x.number_start + first, number_end=x.number_end + first) for x in amounts(text[first:end + 60])]
    there = [x for x in there if x.start >= start and x.end <= end]
    quoted, things = text[start:end], _things(said)
    if any(rule.search(said) and not rule.search(quoted) for rule in _BOUNDS):
        return False

    def holds(w: Amount, x: Amount) -> bool:
        headings = _headings(folded, x.number_start, x.number_end)
        x = _with_heading(x, headings)
        if w.size != x.size or w.unit and not _same_unit(w.unit, x.unit):
            return False
        after, before = _until(text[x.end:min(end, x.end + _BESIDE)]), _until(text[max(start, x.start - _BESIDE):x.start], True)
        if wants := _period(said):
            beside = _period(_until(text[x.end:min(end, x.end + 25)]))
            if beside and not wants <= beside or not beside and _period(quoted) != wants:
                return False
        known = {_stem(word) for word in _WORD.findall(" ".join([quoted, *headings]))}
        if not set(things) <= known:
            return False
        if w.unit:
            share_of = re.match(r"\s*of\s+(.{1,60})", said[w.end:], re.IGNORECASE) if w.unit == "%" else None
            return not share_of or not (of := _things(_until(share_of[1]))) or bool({*of} & {*_things(after)})
        if x.unit:
            return w.scale != 1 and not things
        if not things:
            return w.scale != 1
        follows = _things(after)
        if follows and follows[0] in _TIMES and follows[0] not in things:
            return False  # "in 12 months the companies ..."
        return bool({*things} & {*(follows or [*_things(before), *(word for heading in headings for word in _things(heading))])})

    return all(any(holds(w, x) for x in there) for w in wanted)


def of_the_sentence(sentence: str, places: Iterable[tuple[str, int, int]]) -> str | None:
    """The one amount of a statement's own sentence, as the sentence writes it, when it stands in one of these places with its
    unit; None when the sentence has another number, or none."""
    said, places = t.flat(t.fold(sentence)), list(places)
    found = amounts(said)
    if len(found) != 1 or len(_WRITTEN.findall(_masked(said))) != 1:
        return None
    return next((value for value in _tries(said, found[0]) if claims.is_figure(value) and any(stands(value, *place) for place in places)), None)


def proved_otherwise(sentence: str, places: Iterable[tuple[str, int, int]]) -> set[str]:
    """The numbers of a sentence, without separators, whose whole amount stands in one of these places written in another way:
    "12 licensed companies" where the source has "twelve", "500 million" where it has "500,000,000"."""
    said, places = t.flat(t.fold(sentence)), list(places)
    return {n for x in amounts(said) if any(stands(value, *place) for value in _tries(said, x) for place in places) for n in t.numbers(said[x.number_start:x.number_end])}


def _tries(said: str, x: Amount) -> list[str]:
    """An amount of a sentence with its unit and as many of the words after it as belong to it, the longest first."""
    after = _until(said[x.end:x.end + _BESIDE])
    if period := _PERIOD.match(after.lstrip()):
        return [said[x.start:x.end] + " " + period[0]]
    if x.unit == "%" and (share := re.match(r"\s*of\s+", after, re.IGNORECASE)):
        words = after[share.end():].split()
        return [" ".join([said[x.start:x.end], "of", *words[:n]]) for n in range(min(5, len(words)), 0, -1)]
    if x.unit:
        return [said[x.start:x.end]]
    words = []
    for word in after.split()[:4]:
        if word.casefold() in _FILLER:
            break
        words.append(word)
    return [" ".join([said[x.start:x.end], *words[:n]]) for n in range(len(words), 0, -1)]
