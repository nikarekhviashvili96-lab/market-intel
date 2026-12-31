"""Whether a figure a session wrote stands in what it quotes, when only the way of writing differs (the owner's order of
2026-12-30, point 3): "USD 1,500 per quarter" and "1 500 US dollars a quarter", "4%" and "4 per cent", "500 mln tenge" and
"KZT 500 million". Until then a figure had to stand letter for letter, and most of those that were found fell for that.

- `amounts` reads every amount of a text: its number, its scale and its unit. Two are the same when number times scale and
  the unit are. Nothing is guessed: "$" is not told as US dollars, an amount without a unit has none, "million" is never "billion".
- What is no currency and no per cent is counted things ("12 branches"): the word must stand beside that number, after it
  or, when nothing follows, before it ("Branches: 12").
- In a table the unit may stand in the heading: of the cell itself ("Assets, million tenge: 500"), of its column or its row.
- The other words of a figure must stand in the quotation too: "per quarter" is not "per year", "4% of deposits" is not "4% of
  loans", "at least" is not "up to".
- `of_the_sentence`: a statement whose field does not hold, but whose own sentence has exactly one amount that does, has
  that one.

What it does not prove: that the amount is the one the question asks for. The reviewers read for that.
"""

from __future__ import annotations

import bisect
import functools
import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, replace
from decimal import Decimal, InvalidOperation

from ingest.research import claims
from ingest.research import text as t

# ── the words ──────────────────────────────────────────────────────────────────────────────────────────────────────
_SCALES = ((Decimal(10) ** 7, r"crores?"), (Decimal(10) ** 5, r"lakhs?|lacs?"), (Decimal(100), r"hundreds?"),
           (Decimal(10) ** 12, r"trillions?|trln|tn|триллион\w*|трлн|ტრილიონ\w*|ტრლნ"),
           (Decimal(10) ** 9, r"billions?|bln|bn|mrd|mlrd|milliards?|milyard|миллиард\w*|млрд|მილიარდ\w*|მლრდ"),
           (Decimal(10) ** 6, r"millions?|mln|mio|mn|milyon|миллион\w*|млн|მილიონ\w*|მლნ"),
           (Decimal(10) ** 3, r"thousands?|thsd|ths|ming|тыс|тысяч\w*|минг|ათას\w*"))
_SCALE = re.compile("|".join(f"(?P<s{n}>{words})" for n, (_, words) in enumerate(_SCALES)) .join((r"(?<![^\W\d_])(?:", r")(?![^\W_])\.?")), re.IGNORECASE)
_SHARES = (("pp", r"percentage\s+points?|p\.?p\.?(?![^\W_])|процентн\w+\s+пункт\w*|პროცენტული\s+პუნქტ\w*"), ("bp", r"basis\s+points?|bps?(?![^\W_])"),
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
_SPELLED |= {word: n * 10 for n, word in enumerate("thirty forty fifty sixty seventy eighty ninety".split(), 3)}
_TENS, _ONES = "|".join(w for w, n in _SPELLED.items() if n >= 20), "|".join(w for w, n in _SPELLED.items() if n < 10)
# "twenty-five" and "twenty five" are one number: neither its "twenty" nor its "five" is an amount of its own
_WRITTEN = re.compile(rf"{t._NUMBER.pattern}|(?<![\w-])(?:(?:{_TENS})(?:[\s-](?:{_ONES}))?|{'|'.join(sorted(_SPELLED, key=len, reverse=True))})(?![\w-])", re.IGNORECASE)
# "AT1" is a kind of capital; "stood at 3.1%" is an amount (2026-12-30: until then the "3" of it was taken for a name)
_NO_AMOUNT = re.compile(r"\b(?:(?:tier|cet|basel|stage|level|pillar|class|category|type|group|ifrs|ias)[\s-]?\d+|(?-i:AT)-?[12])\b", re.IGNORECASE)
_AMBIGUOUS = re.compile(r"[1-9]\d{0,2}([.,])\d{3}")  # "1,234": one mark and three digits behind it
_UNKNOWN_SCALE = re.compile(r"\s?[^\W\d_]*illi(?:on|ard)", re.IGNORECASE)
_PREPOSITIONS = frozenset("of by for in from at to with on per among within under over than".split())
_CLAUSE = re.compile(r"[;|\n]|\.\s|,\s(?:and|or|but|while|whereas)\b", re.IGNORECASE)
_PERIODS = {"day": r"(?:per|a|each|every)\s+(?:calendar\s+)?day|/\s?day|daily|в\s+день|ежедневн\w*|დღეში", "week": r"(?:per|a|each|every)\s+week|/\s?week|weekly|в\s+неделю|კვირაში",
            "month": r"(?:per|a|each|every)\s+(?:calendar\s+)?month|/\s?month|monthly|в\s+месяц|ежемесячн\w*|თვეში", "quarter": r"(?:per|a|each|every)\s+quarter|/\s?quarter|quarterly|в\s+квартал",
            "year": r"(?:per|a|each|every)\s+(?:calendar\s+)?year|/\s?year|per\s+annum|p\.\s?a\.|yearly|annual(?:ly)?|в\s+год|ежегодн\w*|წელიწადში|წელს"}
_PERIOD = re.compile("|".join(f"(?P<{name}>(?<![^\\W_])(?:{words})(?![^\\W_]))" for name, words in _PERIODS.items()), re.IGNORECASE)
_BOUNDS = (re.compile(r"\bup\s+to\b|\bat\s+most\b|\bmaximum\b|\bmax\b|\b(?:no|not)\s+(?:more|higher|greater)\s+than\b|\bnot?\s+exceed\w*\b|\bceiling\b|\bcapped\b|\bwithin\b|\bor\s+(?:less|lower|fewer)\b(?!\s+than)|не\s+(?:более|выше|превыша\w*)|\bдо\b|არაუმეტეს|მდე\b", re.IGNORECASE),
           re.compile(r"\bat\s+least\b|\bminimum\b|\bmin\b|\bminimal\b|\bsmallest\b|\b(?:no|not)\s+(?:less|lower|fewer)\s+than\b|\bfloor\b|\bor\s+(?:more|higher|greater)\b(?!\s+than)|не\s+(?:менее|ниже)|\bминимальн\w*|არანაკლებ|მინიმალურ\w*|მინიმუმ", re.IGNORECASE))
_FILLER = frozenset("""the a an of for in at by as and or to per each every is are was were be been being has have had with on from than that this which it its total about approximately around some
    over under above below more less not no up least most maximum minimum max min exceed ceiling floor only today now currently end since until both all stood amounted equal equals reached
    against between during after before under into out their his her there these those can may must shall will would""".split())
_WORD = re.compile(r"[^\W\d_]{2,}")
_BESIDE = 60  # characters around a number in which its thing stands
_COUNTED = re.compile(r"\b(?:number|count|quantity|количество|число|რაოდენობა)\b", re.IGNORECASE)
_TIMES = frozenset(("day", "week", "month", "quart", "year", "hour", "minut"))
_ASIDE = re.compile(r"\b(?:ratio|rate|buffer|limit|requirement|surcharge|fee|cap|threshold|minimum|maximum|level)\s\($", re.IGNORECASE)
_VERB = re.compile(r"\s(?:is|are|was|were|shall|must|may|will|has|have|appl(?:y|ies|ied)|remains?|remained)\b", re.IGNORECASE)
_JOINED = re.compile(r"\s*(?:-|to|до)\s*", re.IGNORECASE)
_NON = re.compile(r"\bnon[-\s]", re.IGNORECASE)  # "non-bank" is one word, and not "bank"
# "not 4%" is another statement than "4%"; "not more than 4%" is a bound, and those are taken away first
_NOT = re.compile(r"\b(?:not|never|no|neither|nor|cannot)\b|n['’]t\b|\b(?:не|нет|ни|არ|არა|არც)\b", re.IGNORECASE)
_TOGETHER = frozenset(("and", "or", "nor", "plus", "и", "или", "და", "ან"))  # "40 insurers and banks" are not 40 banks


@dataclass(frozen=True)
class Amount:
    value: Decimal
    scale: Decimal
    unit: str  # a currency, "%", "pp", "bp", "‰", or "" for counted things and for none
    start: int
    end: int  # of the whole, its scale and unit with it
    number_start: int
    number_end: int
    mark: str = ""  # "." or "," when the number has that one mark with three digits behind it: 1,234 or 1.234
    other: tuple[int, Decimal] | None = None  # of a range: which end the other one is (0 the first), and its size
    is_new: bool = False  # the end of a change: "cut from 14.5% to 14.25%"
    is_doubtful: bool = False  # "(4%)": a negative amount of an account, or an aside; nobody can tell

    @property
    def size(self) -> Decimal:
        return self.value * self.scale


def _stem(word: str) -> str:
    said = word.casefold()
    said = said[:-3] + "y" if said.endswith("ies") and len(said) > 4 else said[:-1] if said.endswith("s") and len(said) > 3 else said
    return said[:5]


def _things(text: str) -> list[str]:
    """The stems of the words that say what is counted, without those of an amount."""
    bare = _PERIOD.sub(" ", _SHARE.sub(" ", _CURRENCY.sub(" ", _SCALE.sub(" ", _NON.sub("non", text)))))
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


def _spelled(written: str) -> int | None:
    parts = [_SPELLED.get(word) for word in re.split(r"[\s-]", written.casefold())]
    return None if None in parts else sum(parts)  # type: ignore[arg-type]


def _in_words(inner: str) -> Amount | None:
    """The one amount a bracket repeats in words ("five hundred million", "one hundred thousand euros"), or None."""
    if re.search(r"\d", inner):
        return None
    found = amounts(inner)
    return found[0] if len(found) == 1 and found[0].start == 0 and not inner[found[0].end:].strip() else None


def amounts(said: str) -> list[Amount]:
    """Every amount of a folded, flat text, in its order. The first of a range has the unit of the second."""
    text, found = _masked(said), []
    for m in _WRITTEN.finditer(text):
        a, b = m.span()
        before, after = text[max(0, a - 30):a], text[b:b + 40]
        if re.match(r"(?:st|nd|rd|th)\b", after) or re.search(r"[^\W\d_]$", before) and not any(c.end() == len(before) for c in _CURRENCY.finditer(before)):
            continue
        if re.search(r"\d\s?/\s?$", before) or re.match(r"\s?/\s?\d", after):
            continue  # "1/2 of banks" is neither one bank nor two
        try:
            written = _spelled(m[0]) if not m[0][0].isdigit() else None
            pieces = [str(written)] if written else t._canonical(m[0])
            if len(pieces) != 1:
                continue  # "15.1.2"
            value = Decimal(pieces[0])
        except InvalidOperation:
            continue
        mark = found_mark[1] if (found_mark := _AMBIGUOUS.fullmatch(m[0])) else ""
        if m[0][0].isdigit() and (re.search(r"(?:^|[^\w.,)])-$", before) or re.search(r"\bminus\s$", before, re.IGNORECASE)):
            value = -value
        elif m[0][0].isdigit() and before.endswith("(") and after.startswith(")"):
            value, b, after = -value, b + 1, after[1:]  # "(300)" of an account, "(2.5)%"
        is_bracket = m[0][0].isdigit() and before.endswith("(") and bool(re.match(rf"\s?(?:{_SHARE.pattern})\s?\)", after, re.IGNORECASE))
        # "The minimum ratio (15%) applies": an aside of a sentence, and no negative amount
        is_doubtful = is_bracket and not (_ASIDE.search(before) and _VERB.match(after.partition(")")[2]))
        start, end, unit, scale = a, b, "", Decimal(1)
        lead = next((c for c in _CURRENCY.finditer(before) if re.fullmatch(r"\s?", before[c.end():]) or _SCALE.fullmatch(before[c.end():].strip())), None)
        if lead:
            unit, start = _currency(lead), a - len(before) + lead.start()
            if behind := _SCALE.search(before[lead.end():]):
                scale = _scale(behind)
        at, is_sized = b + len(after) - len(after.lstrip()), False
        while sized := _SCALE.match(text, at) if at - end <= 1 else None:  # "5 hundred thousand"
            scale, end, is_sized = scale * _scale(sized), sized.end(), True
            at = end + (text[end:end + 1] == " ")
        if not is_sized:
            if short := re.match(r"k(?![^\W_])", after, re.IGNORECASE):
                scale, end = Decimal(10) ** 3, b + short.end()
            elif (short := re.match(r"m(?![^\W_])", after, re.IGNORECASE)) and (lead or _CURRENCY.match(text, b + 1 + (text[b + 1:b + 2] == " "))) \
                    or lead and (short := re.match(r"\sm(?=\s*(?:$|[.,;)|]))", after, re.IGNORECASE)):
                scale, end = Decimal(10) ** 6, b + short.end()
            elif _UNKNOWN_SCALE.match(after) or re.match(r"[^\W\d_]", after) and not _SHARE.match(after) and not _CURRENCY.match(after):
                continue  # "3 zillion", "100x": a size nobody can tell is no amount
        rest = end + (text[end:end + 1] == " ")
        repeated = None
        if bracket := re.match(r"\(([^()]{1,80})\)\s?", text[rest:]):
            # "500 000 000 (five hundred million) tenge", "1 trillion (KZT)": the bracket says the number again, or its currency
            if only := _CURRENCY.fullmatch(bracket[1].strip()):
                if not lead:
                    found.append(Amount(value, scale, _currency(only), start, rest + bracket.end(), a, b, mark))
                    continue
            elif (repeated := _in_words(bracket[1])) and repeated.size == abs(value) * scale and (not repeated.unit or not lead):
                end = rest = rest + bracket.end()
            else:
                repeated = None
        if share := _SHARE.match(text, rest):
            if lead:
                continue
            unit, end = _share(share), share.end()
        elif not lead and (named := _CURRENCY.match(text, rest)):
            unit, end = _currency(named), named.end()
        elif not lead and repeated and repeated.unit:
            unit = repeated.unit
        found.append(Amount(value, scale, unit, start, end, a, b, mark, is_doubtful=is_doubtful))
    for n in range(len(found) - 1, 0, -1):
        first, second = found[n - 1], found[n]
        if _JOINED.fullmatch(text[first.end:second.start]) or re.search(r"\bbetween\s*$", text[max(0, first.start - 10):first.start], re.IGNORECASE) and re.fullmatch(r"\s*and\s*", text[first.end:second.start]):
            if first.scale == 1 and first.unit in ("", second.unit) or first.scale == 1 and not second.unit:
                found[n - 1] = replace(first, scale=second.scale, unit=first.unit or second.unit)
            if not second.unit and first.unit:
                found[n] = replace(second, unit=first.unit)
            if not found[n - 1].unit:
                found[n - 1] = replace(found[n - 1], unit=found[n].unit)
            is_new = bool(_CHANGE.search(_until(text[max(0, first.start - 90):first.start], True)))
            found[n - 1], found[n] = replace(found[n - 1], other=(1, found[n].size)), replace(found[n], other=(0, found[n - 1].size), is_new=is_new)
    return found


def _same_unit(wanted: str, there: str) -> bool:
    """One currency under two names, or a name only one currency has ("pounds" and GBP). A name several countries share is
    never told as one of them, and none of them as the bare name: "$" is not "USD", nor "CAD" a bare "$"."""
    return wanted == there or _SHARED.get(wanted) == {there}


def _in_points(x: Amount) -> Amount:
    return replace(x, value=x.value * 100, unit="bp", mark="") if x.unit == "pp" else x


def _kin(wanted: str, there: str) -> bool:
    """A shared name on one side and one of its currencies on the other: "USD" said of "$", "$" said of "CAD"."""
    return wanted != there and (there in _SHARED.get(wanted, ()) or wanted in _SHARED.get(there, ()))


# ── the heading of a cell ──────────────────────────────────────────────────────────────────────────────────────────
@functools.lru_cache(maxsize=4)
def _lines(folded: str) -> tuple[list[int], list[int], list[int], list[str]]:
    """Of every line of a text, read once: where it begins, how many cells it has, the first line of the run of lines as
    wide as it that it stands in (a table, with its headings on top), and what its sheet says stands above its table
    (sheets.py: "Sheet: Banks. Columns: … . Above the table: million tenge")."""
    begins: list[int] = []
    widths: list[int] = []
    tops: list[int] = []
    overs: list[str] = []
    at, over = 0, ""
    for n, line in enumerate(folded.split("\n")):
        begins.append(at)
        widths.append(line.count(" | ") + 1)
        tops.append(tops[n - 1] if n and widths[n - 1] == widths[n] else n)
        if line[:7].casefold() == "sheet: " and not _COUNT.search(line):
            said = _ABOVE.search(line)
            over = said[1] if said else ""
        overs.append(over)
        at += len(line) + 1
    return begins, widths, tops, overs


_COUNT = re.compile(r", rows counted by code: (?=\d)", re.IGNORECASE)
_ABOVE = re.compile(r"\. columns: .*\. above the table: (.{1,120})$", re.IGNORECASE)


def _counts_rows(folded: str, x: Amount, things: Sequence[str]) -> bool:
    """The number is the count of a sheet's rows that code wrote, and the sheet's name or one of its columns names every one of
    these things: "3,000 companies" where a column is "Company"."""
    begins = _lines(folded)[0]
    n = bisect.bisect_right(begins, x.number_start) - 1
    line = folded[begins[n]:begins[n + 1] - 1 if n + 1 < len(begins) else len(folded)]
    marked = _COUNT.search(line)
    return bool(marked) and marked.end() == x.number_start - begins[n] and {*things} <= {_stem(word) for word in _WORD.findall(line)}


@functools.lru_cache(maxsize=8192)
def _headings(folded: str, at: int, end: int) -> tuple[str, ...]:
    """What stands over the bare number [at, end) of a table: the words before it in its own cell; or, where its cell has
    none, its column's heading, its row's, and the line above the table. None where the number has other words after it, or
    is no table's. A cell with a heading of its own never takes that of a neighbour or of the row above."""
    begins, widths, tops, overs = _lines(folded)
    n = bisect.bisect_right(begins, at) - 1
    if widths[n] < 2:
        return ()
    first = begins[n]
    line = folded[first:begins[n + 1] - 1 if n + 1 < len(begins) else len(folded)]
    cells, place = line.split(" | "), at - first
    column = line[:place].count(" | ")
    begin = sum(len(cell) + 3 for cell in cells[:column])
    if line[place + end - at:begin + len(cells[column])].strip(" *)"):
        return ()
    if (own := line[begin:place]).strip(" (-"):
        return (own, overs[n]) if overs[n] else (own,)
    top = tops[n]
    over = folded[begins[top]:begins[top + 1] - 1].split(" | ")[column] if top < n else ""
    above = folded[begins[top - 1]:begins[top] - 1] if top else ""
    return tuple(x for x in (over, cells[0] if column else "", above if len(above) <= 200 else "") if x.strip())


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


@functools.lru_cache(maxsize=8)
def _thousands(folded: str) -> frozenset[str]:
    """The marks that this document itself shows to part thousands: "1.234.567" or "1.234,5" for the point, and never a
    number where the same mark stands before one, two or four digits."""
    proved = set()
    for mark, other in ((".", ","), (",", ".")):
        m, o = re.escape(mark), re.escape(other)
        if re.search(rf"(?<![\d.,])\d{{1,3}}(?:{m}\d{{3}}){{2,}}(?![\d.,])|(?<![\d.,])\d{{1,3}}(?:{m}\d{{3}})+{o}\d+(?![\d.,])", folded) \
                and not re.search(rf"\d{m}(?:\d{{1,2}}|\d{{4,}})(?![\d])", folded):
            proved.add(mark)
    return frozenset(proved)


def _same_mark(w: Amount, x: Amount, folded: str) -> bool:
    """"1,234" and "1.234" are not one number. Where the source's own mark may be a decimal one, the figure stands only written
    with the same mark, or when the document itself shows that its mark parts thousands."""
    if x.mark and w.mark != x.mark:
        return w.mark != "." and (x.mark == "," and not w.mark or x.mark in _thousands(folded))
    return not (w.mark == "." and not x.mark)


_OR_MORE = re.compile(r"\bor\s+(?:more|higher|greater|less|lower|fewer)\b", re.IGNORECASE)


def _bound(text: str, x: Amount, low: int, high: int, headings: Sequence[str] = ()) -> set[int]:
    """Which of "at most" and "at least" binds this number: it stands before it in its clause with no other number between,
    right behind it ("15% minimum"), or in its heading."""
    before, after = _until(text[max(low, x.start - _BESIDE):x.start], True), text[x.end:min(high, x.end + 30)].lstrip()
    before = _OR_MORE.sub(" ", before)  # "3 or more branches hold 5%": it binds the number it stands behind
    return {n for n, rule in enumerate(_BOUNDS) if rule.search(before) or rule.match(after) or any(rule.search(heading) for heading in headings)}


def _clause(text: str, x: Amount, low: int, high: int) -> str:
    """The clause of a number: to the next ";", cell, line, end of a sentence or ", and" on both sides."""
    first = max((m.end() for m in _CLAUSE.finditer(text, low, x.start)), default=low)
    last = _CLAUSE.search(text, x.end, high)
    return text[first:last.start() if last else high]


def _alone(text: str, x: Amount, low: int, high: int) -> str:
    """The clause of a bare number, no further than the next number: "10 banks, 7 of them active" are not 10 active ones."""
    first = max((m.end() for m in _WRITTEN.finditer(text, low, x.start)), default=low)
    behind = _WRITTEN.search(text, x.end, high)
    return _clause(text, x, first, behind.start() if behind else high)


def _negated(text: str, x: Amount, low: int, high: int) -> bool:
    """A "not" stands with this number in its clause: before it with no other number between ("the rate is not 4%"), or
    right behind it ("4% is not the rate"). The "not" of a bound ("not more than") is none."""
    before, after = _until(text[max(low, x.start - _BESIDE):x.start], True), text[x.end:min(high, x.end + 20)]
    for rule in _BOUNDS:
        before = rule.sub(" ", before)
    before = re.split(r"\band\b", before)[-1]
    denies = list(_NOT.finditer(before))
    # "no person may hold more than 10%": what is denied is to pass the number
    return bool(denies and not _CROSSES.search(before[denies[-1].end():]) or _NOT_BEHIND.match(after))


_CHANGE = re.compile(r"\b(?:rais\w+|increas\w+|cut|lower(?:ed|ing)|reduc\w+|decreas\w+|f[ea]ll\w*|r[io]se\w*|risen|gr[eo]w\w*|declin\w+|dropp?\w*|chang\w+|mov\w+|improv\w+|up|down)\b[^|]*\bfrom\s*$", re.IGNORECASE)
_CROSSES = re.compile(r"\b(?:exceed\w*|more\s+than|less\s+than|fewer\s+than|(?:higher|lower|greater)\s+than|below|above|under|over|within)(?:\s+\w+){0,1}\s*$", re.IGNORECASE)
_NOT_BEHIND = re.compile(r"\s*(?:(?:is|are|was|were|does|do|did|has|have|will|would|shall|should|can|could|may|must)\s*)?(?:not\b|n['’]t\b|never\b)", re.IGNORECASE)


def _is_counted(after: str, things: Sequence[str]) -> bool:
    """One of these things is what the number before `after` counts: not what stands behind a preposition ("12 branches of
    banks"), not an owner ("12 banks' employees"), not a word that only describes the next ("12 bank branches") and not one
    of several things counted together ("40 insurers and banks")."""
    after = _NON.sub("non", after)
    words = list(re.finditer(r"[^\W\d_]{2,}", after))
    for n, word in enumerate(words):
        said = word[0].casefold()
        if said in _PREPOSITIONS or said in _TOGETHER:
            return False
        if _stem(said) not in things:
            continue
        if after[word.end():word.end() + 1] in ("'", "’"):
            return False
        following = words[n + 1][0].casefold() if n + 1 < len(words) else ""
        if said.isascii() and not said.endswith("s") and following and following not in _FILLER and following not in _PREPOSITIONS and after[word.end():words[n + 1].start()].isspace():
            continue
        return True
    return False


def stands(value: str, folded: str, start: int, end: int) -> bool:
    """The figure stands in the piece [start, end) of a folded text, whatever its way of writing."""
    return _pairs(value, folded, start, end) is not None


def as_the_source(value: str, folded: str, start: int, end: int) -> str | None:
    """The figure with its amount as the source itself writes it, when all that parts them is a currency name that several
    countries share: "USD 1,000" said where the source has "$1,000" is shown as "$1,000", and "$500" said where it has
    "HK$500" as "HK$500". The currency is never guessed. None when the figure stands as it is, or differs in anything else."""
    if stands(value, folded, start, end) or not (pairs := _pairs(value, folded, start, end, is_kin=True)):
        return None
    said, text = t.flat(t.fold(value)), _flat(folded)
    for w, x in sorted(pairs, key=lambda pair: -pair[0].start):
        said = said[:w.start] + text[x.start:x.end].rstrip(". ") + said[w.end:]
    return said


def denied(value: str, folded: str, start: int, end: int) -> bool:
    """The piece has the number of this figure, and the figure does not stand there: another scale ("USD 100 lakh"), a "not",
    one end of a range, a doubtful bracket, another country's dollar. Its letters may stand all the same; they do not count."""
    wanted = amounts(t.flat(t.fold(value)))
    if not wanted or stands(value, folded, start, end):
        return False
    text, first = _flat(folded), max(0, start - 80)
    there = [x for x in _amounts(text, first, end + 60) if x.start + first >= start and x.end + first <= end]
    return any(abs(x.value) == abs(w.value) for w in wanted for x in there)


def _pairs(value: str, folded: str, start: int, end: int, is_kin: bool = False) -> list[tuple[Amount, Amount]] | None:
    """Each amount of the figure with the amount of the piece that it is, or None when one of them is not there. With
    `is_kin` a currency may be the shared name of the other one, and must then be written beside the number itself."""
    said, text = t.flat(t.fold(value)), _flat(folded)
    wanted, first = amounts(said), max(0, start - 80)
    if not wanted:
        return None
    same = (lambda a, b: a == b or _kin(a, b)) if is_kin else _same_unit
    there = [replace(x, start=x.start + first, end=x.end + first, number_start=x.number_start + first, number_end=x.number_end + first) for x in _amounts(text, first, end + 60)]
    there = [x for x in there if x.start >= start and x.end <= end]
    quoted, things = text[start:end], _things(said)
    if any(rule.search(said) and not rule.search(quoted) for rule in _BOUNDS):
        return None

    def holds(w: Amount, x: Amount) -> bool:
        if x.is_doubtful or w.is_doubtful:
            return False
        if {w.unit, x.unit} == {"pp", "bp"}:
            w, x = _in_points(w), _in_points(x)  # half a percentage point is 50 basis points; a per cent is neither
        if x.unit or x.scale != 1:
            if w.size != x.size or w.unit and not same(w.unit, x.unit):
                return False
        elif is_kin:
            return False  # the source's form is its own number with its own currency, not a heading's
        elif not x.value or w.size / x.value not in _SIZES:
            return False  # the headings of a bare number are looked for only when it may be the wanted one
        headings = _headings(folded, x.number_start, x.number_end)
        x = _with_heading(x, headings)
        if w.size != x.size or w.unit and not same(w.unit, x.unit) or w.other != x.other and not (x.is_new and w.other is None) or not _same_mark(w, x, folded):
            return False
        if _negated(said, w, 0, len(said)) != _negated(text, x, start, end):
            return False
        if not _bound(said, w, 0, len(said)) <= _bound(text, x, start, end, headings):
            return False
        after, before = _until(text[x.end:min(end, x.end + _BESIDE)]), _until(text[max(start, x.start - _BESIDE):x.start], True)
        if wants := _period(said):
            beside = _period(_until(text[x.end:min(end, x.end + 25)]))
            if beside and not wants <= beside or not beside and _period(quoted) != wants:
                return False
        known = {_stem(word) for word in _WORD.findall(_NON.sub("non", " ".join([_clause(text, x, start, end) if x.unit or x.scale != 1 else _alone(text, x, start, end), *headings])))}
        if not set(things) <= known:
            return False
        if w.unit:
            share_of = re.match(r"\s*of\s+(.{1,60})", said[w.end:], re.IGNORECASE) if w.unit == "%" else None
            return not share_of or not (of := _things(_until(share_of[1]))) or {*of} <= {*_things(re.split(r"\b(?:and|or)\b", after)[0])}  # not "4% of insured loans and deposits"
        if x.unit:
            return w.scale != 1 and not things
        if not things:
            return w.scale != 1
        follows = _things(after)
        if follows and follows[0] in _TIMES and follows[0] not in things:
            return False  # "in 12 months the companies ..."
        if follows:
            return _is_counted(after, things) or _counts_rows(folded, x, things)
        return bool({*things} & {*_things(before), *(word for heading in headings for word in _things(heading))})

    pairs = [(w, next((x for x in there if holds(w, x)), None)) for w in wanted]
    return None if any(x is None for _, x in pairs) else pairs  # type: ignore[return-value]


_SIZES = frozenset(sign * Decimal(10) ** n for n in (0, 2, 3, 5, 6, 7, 9, 12) for sign in (1, -1))


@functools.lru_cache(maxsize=8)
def _flat(folded: str) -> str:
    return t.flat(folded)


@functools.lru_cache(maxsize=512)
def _amounts(text: str, first: int, last: int) -> tuple[Amount, ...]:
    return tuple(amounts(text[first:last]))


def of_the_sentence(sentence: str, places: Iterable[tuple[str, int, int]]) -> str | None:
    """The one amount of a statement's own sentence, as the sentence writes it, when it stands in one of these places with its
    unit; None when the sentence has another number, or none."""
    said, places = t.flat(t.fold(sentence)), list(places)
    found = amounts(said)
    if len(found) != 1 or len(_WRITTEN.findall(_masked(said))) != 1:
        return None
    tries = [value for value in _tries(said, found[0]) if claims.is_figure(value)]
    return next((value for value in tries if any(stands(value, *place) for place in places)), None) \
        or next((shown for value in tries for place in places if (shown := as_the_source(value, *place))), None)


def proved_otherwise(sentence: str, places: Iterable[tuple[str, int, int]]) -> set[str]:
    """The numbers of a sentence, without separators, whose whole amount stands in one of these places written in another way:
    "12 rural branches" where the source has "twelve", "500 million" where it has "500,000,000"."""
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
