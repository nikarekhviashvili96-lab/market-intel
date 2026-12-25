"""How Research's check reads a text: letter forms, numbers, article headings, official grades, absence wording, markup.

Every rule compares folded texts. `fold` keeps the lines, and `flat` puts a space where a line ends, so a place in one is
the same place in the other: a quote is looked for in the flat text, an article heading at the start of a line.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterator

from ingest.research import form

_SAME = str.maketrans({**dict.fromkeys("“”„‟«»″", '"'), **dict.fromkeys("‘’‚‛ʼ`´′", "'"), **dict.fromkeys("‐‑‒–—―−", "-")})
_SUPERSCRIPT = re.compile(r"(?<=\d)[⁰¹²³⁴⁵⁶⁷⁸⁹]+")


def fold(text: str) -> str:
    """One form for letters, digits, quotation marks, dashes and spaces; hidden characters away; lines kept."""
    text = _SUPERSCRIPT.sub(lambda m: "^" + unicodedata.normalize("NFKC", m[0]), text)  # article 15¹ is not 151
    text = unicodedata.normalize("NFKC", text.translate(_SAME)).translate(_SAME)
    text = "".join(str(unicodedata.decimal(c)) if c.isdecimal() else c for c in text if unicodedata.category(c) != "Cf")
    return "\n".join(line for line in (" ".join(raw.split()) for raw in text.splitlines()) if line)


def flat(folded: str) -> str:
    return folded.replace("\n", " ")


def words(text: str) -> int:
    return len(re.findall(r"\w+(?:[-'.,]\w+)*", fold(text)))


# ── places ─────────────────────────────────────────────────────────────────────────────────────────────────────────
def _cuts(text: str, i: int, j: int) -> bool:
    """The piece [i, j) starts or ends inside a word or inside a number."""
    first, last, before, after = text[i], text[j - 1], text[max(0, i - 24):i], text[j:j + 5]
    if first.isalnum() and before[-1:].isalnum() or last.isalnum() and after[:1].isalnum():
        return True
    if first.isdigit() and re.search(r"\d[.,'^]$", before[-2:]) or last.isdigit() and re.match(r"[.,'^]\d", after):
        return True
    # "1 500" is one number: neither "500" nor "1" is a piece of it
    opens, ends = re.match(r"\d+", text[i:j]), re.search(r"\d+$", text[i:j])
    if opens and len(opens[0]) == 3 and re.search(r"(?<![\d.,])\d{1,3}(?: \d{3})* $", before):
        return True
    return bool(ends and len(ends[0]) <= 3 and re.match(r" \d{3}(?!\d)", after))


def places(piece: str, text: str) -> Iterator[tuple[int, int]]:
    """Where a folded, flat piece stands whole in a flat text."""
    at = text.find(piece) if piece else -1
    while at >= 0:
        if not _cuts(text, at, at + len(piece)):
            yield at, at + len(piece)
        at = text.find(piece, at + 1)


_SCALE = re.compile(r"\s?(?:%|‰|thousand|million|billion|trillion|mln|mio|mn|bln|bn|mrd|тыс|млн|млрд|миллион|миллиард|ათას"
                    r"|მილიონ|მილიარდ|milyon|milyard|million|milliard)", re.IGNORECASE)


def whole_at(text: str, i: int) -> bool:
    """A document's text may be cut at `i` without cutting a word or a number: for the reader, to say so of a part."""
    if i <= 0 or i >= len(text):
        return True
    if not (text[i - 1].isspace() or text[i].isspace()):
        return False
    return not (re.search(r"\d\s?$", text[max(0, i - 3):i]) and re.match(r"\s?\d{3}(?!\d)", text[i:i + 5]))


def without_cut_tokens(raw: str, whole_start: bool, whole_end: bool) -> str:
    """What was read for certain: the first and the last token go where they may be a piece of a longer one, with the
    groups of digits that may belong to them ("1 500 000")."""
    if not whole_start:
        token = re.match(r"\S*", raw)[0]
        raw = raw[len(token):]
        if not token or token[-1].isdigit():
            raw = re.sub(r"^(?:\s\d{3}(?!\d))+", "", raw)
    if not whole_end:
        kept = raw.rstrip() if raw[-1:].isspace() else re.sub(r"\S+$", "", raw[-200:])
        token = "" if raw[-1:].isspace() else raw[-200:][len(kept):]
        raw = raw[:len(raw) - len(token)]
        if not token or token[0].isdigit():
            raw = raw[:-40] + re.sub(r"(?<!\d)\d{1,3}(?:\s\d{3})*\s*$", "", raw[-40:])
    return raw


def field_stands(value: str, quote: str) -> bool:
    """A field as written, whole: "5%" does not stand in "15%", nor "$500" in "$500 million" or "500 lari" in "-500 lari"."""
    piece, text = flat(fold(value)), flat(fold(quote))
    for i, j in places(piece, text):
        if piece[-1].isdigit() and _SCALE.match(text, j):
            continue
        if piece[0].isdigit() and re.search(r"(?:^|[^\w.,)])-$", text[max(0, i - 2):i]):
            continue
        return True
    return False


def has_unit(value: str) -> bool:
    return any(c.isdigit() for c in value) and any(c.isalpha() or c in "%‰" or unicodedata.category(c) == "Sc" for c in value)


def has_year(value: str) -> bool:
    return bool(re.search(r"(?<!\d)(?:19|20)\d\d(?!\d)", fold(value)))


# ── numbers ────────────────────────────────────────────────────────────────────────────────────────────────────────
_DATE = re.compile(r"(?<![\d.])(\d{1,2})([./-])(\d{1,2})\2(\d{4})(?!\d)|(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)")
_NUMBER = re.compile(r"(?<!\d)\d{1,3}(?:[ ']\d{3})+(?:[.,]\d+)?(?!\d)|\d+(?:[.,]\d+)*")


def _canonical(written: str) -> list[str]:
    grouped = re.sub("[ ']", "", written)
    marks = re.findall("[.,]", grouped)
    pieces = re.split("[.,]", grouped)
    if len(marks) > 1 and len(set(marks)) == 1 and not all(len(p) == 3 for p in pieces[1:]):
        return [p.lstrip("0") or "0" for p in pieces]  # "15.1.2" is a list of numbers
    thousands = len(set(marks)) == 1 and grouped == written and pieces[0] != "0" and all(len(p) == 3 for p in pieces[1:])
    if not marks or thousands and len(pieces[0]) <= 3:
        return ["".join(pieces).lstrip("0") or "0"]
    return [("".join(pieces[:-1]).lstrip("0") or "0") + "." + pieces[-1]]


def numbers(text: str) -> list[str]:
    """Every number of a text without its separators. A date in figures gives its day and year; see `months`."""
    text = fold(text)
    found = [str(int(n)) for m in _DATE.finditer(text) for n in ((m[1], m[4]) if m[1] else (m[7], m[5]))]
    return found + [n for m in _NUMBER.finditer(_DATE.sub(" ; ", text)) for n in _canonical(m[0])]


def long_numbers(text: str) -> set[str]:
    """The numbers of two or more digits."""
    return {n for n in numbers(text) if sum(c.isdigit() for c in n) >= 2}


_MONTHS = ("january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november",
           "december")
_MONTH = re.compile(rf"\d{{1,2}} ({'|'.join(_MONTHS)})\b|\b({'|'.join(_MONTHS)}) \d{{1,4}}\b", re.IGNORECASE)


def months(text: str) -> list[int]:
    """The months of the dates written in figures or in English."""
    text = fold(text)
    return sorted([int(m[3] or m[6]) for m in _DATE.finditer(text)]
                  + [_MONTHS.index((m[1] or m[2]).lower()) + 1 for m in _MONTH.finditer(flat(text))])


# ── articles ───────────────────────────────────────────────────────────────────────────────────────────────────────
_ARTICLE = r"\d+(?:[-^.]\d+)*[a-z]?"
_HEADING = re.compile(
    rf"^(?:(?:article|art\.|section|sec\.|§+|статья|ст\.|стаття|член|հոդված|მუხლი|madde|maddə|artikel|artículo|artigo"
    rf"|articolo|articolul|članak|neni)\s*(?P<a>{_ARTICLE})(?![\d^])"
    rf"|(?P<b>\d+(?:[-^.]\d+)*)\s?-?\s?(?:бап|модда|modda|madda)\b)"
    r"(?!\s*(?:,|;|\(|(?:of|and|or|to|in|under|shall|may|applies|apply|is|are|и|или|настоящ\w*|закона|кодекса|да|და|ან)\b))",
    re.IGNORECASE | re.MULTILINE)


def _article(number: str) -> str:
    return number.lower().replace("^", "-")


def headings(folded: str) -> list[tuple[int, str]]:
    """The article headings of a text, by place. "Article 15 of the Law …" at the start of a line is a reference."""
    return [(m.start(), _article(m["a"] or m["b"])) for m in _HEADING.finditer(folded)]


_NAMES = (r"(?:article|art\.?|section|sec\.?|§+|статья|ст\.?|стаття|член|հոդված|მუხლი|madde|maddə|artikel|artículo|artigo|articolo"
          r"|articolul|članak|neni)")
_BARE_ARTICLE = re.compile(
    rf"(?:{_NAMES}\s*)?{_ARTICLE}(?:\.?\s*\(\w{{1,4}}\))*(?:\s?-?\s?(?:бап|модда|modda|madda))?"
    r"(?:,?\s*(?:paragraphs?|para\.?|parts?|points?|items?|часть|пункт|პუნქტი|ნაწილი)\s*\(?\w{1,3}\)?)*", re.IGNORECASE)
_BARE_PRINCIPLE = re.compile(r"(?:(?:core\s+)?principle|b?cp|key attribute|ka)?\s*(?:no\.?\s*)?(\d{1,2})", re.IGNORECASE)


def is_article(written: str) -> bool:
    """An article's number, with its paragraph at most: no other word."""
    return bool(_BARE_ARTICLE.fullmatch(flat(fold(written))))


def principle_number(written: str | None) -> int | None:
    """The number a principle's field holds, when it holds nothing else."""
    bare = _BARE_PRINCIPLE.fullmatch(flat(fold(written or "")))
    return int(bare[1]) if bare else None


def article_is(written: str, start: int, end: int, found: list[tuple[int, str]]) -> bool:
    """The article written in a field heads the quote at [start, end): its heading stands in the quote, or is the nearest
    one before it. "15.2" and "15(2)" are paragraphs of article 15; "15-1" is another article."""
    named = re.search(_ARTICLE, flat(fold(written)).lower())
    if not named:
        return False
    number = _article(named[0])
    before = [n for at, n in found if at <= start][-1:]
    inside = [n for at, n in found if start < at < end]
    return any(number == n or number.startswith(f"{n}.") for n in before + inside)


# ── official grades ────────────────────────────────────────────────────────────────────────────────────────────────
_GRADES = [(g["name"], re.compile(rf"(?<![\w-]){g['written']}(?![\w-])", re.IGNORECASE))
           for g in sorted(form.GRADES["grades"], key=lambda g: -len(g["written"]))]
_SHORT = {g["short"]: g["name"] for g in form.GRADES["grades"]}
_SHORTS = "|".join(sorted(_SHORT, key=len, reverse=True))
_AFTER_NUMBER = re.compile(rf"(?<![\d.,])(\d{{1,2}})[.:|\s-]{{1,3}}({_SHORTS})(?![\w-])")
_PRINCIPLES = re.compile(r"\b(?:principles?|b?cps?|attributes?|kas?|принцип\w*|პრინციპ\w*)\s*((?:\d{1,2}(?!\d)(?:\s*(?:,|and|&|-|to|и|და)\s*)?)+)",
                         re.IGNORECASE)
_LISTED = re.compile(r"(?:^|\s)(\d{1,2})\.\s+(?=[^\W\d_])")
# Somebody is said to judge: then an ordinary word like "non-compliant" is a grade
_JUDGED = re.compile(r"\b(?:rated|graded|grades?|ratings?|assessors?|imf|international monetary fund|world bank|fsap|rosc|fsb)\b",
                     re.IGNORECASE)
_SHORT_WORD = re.compile(r"(?<![\w.-])(?:LC|MNC|NC|NA|N/A)(?![\w-])")
# A lone "C" is a grade only where one is given: "received a C", "is C", "Principle 7: C"
_LONE_C = re.compile(r"(?:\b(?:receiv\w+|got|gets?|given?|gave|is|was|as|(?:grade|rating) of|graded|rated|grade)\s+(?:an?\s+)?|:\s*)C(?![\w-]|\.\w)")


NO_GRADE = "no official grade"  # grade words that name none: "not compliant", "partly compliant"
_NEGATED = re.compile(r"(?:\b(?:not|never|neither|nor|cannot|hardly|barely|\w+n't)(?:\s+[\w-]+){0,3}\s+|\bnon[-\s]*)$", re.IGNORECASE)
_WEAKENED = re.compile(r"\b(?:partly|partially|nearly|almost|broadly|mostly|generally|substantially|fully|more|less|less\s+than)\s+$",
                       re.IGNORECASE)


def _full_grades(text: str) -> set[str]:
    found = set()
    for name, rule in _GRADES:  # the longest first, each taken away before the next is looked for
        for m in rule.finditer(text):
            before = text[max(0, m.start() - 60):m.start()]
            loose = name == "Compliant" and (_WEAKENED.search(before) or re.match(r"\s+with\b", text[m.end():m.end() + 8]))
            found.add(NO_GRADE if loose or _NEGATED.search(before) else name)
        text = rule.sub(" ; ", text)
    return found


def quoted_grade(quote: str) -> tuple[int, str] | None:
    """The principle's number and its grade, when the quote holds exactly one of each. A short form ("MNC") counts only
    directly after the number."""
    text = flat(fold(quote))
    short = _AFTER_NUMBER.findall(text)
    named = {int(n) for m in _PRINCIPLES.finditer(text) for n in re.findall(r"\d+", m[1])}
    named |= {int(n) for n in _LISTED.findall(text)} | {int(n) for n, _ in short}
    grades = _full_grades(text) | {_SHORT[s] for _, s in short}
    return (named.pop(), grades.pop()) if len(named) == len(grades) == 1 and NO_GRADE not in grades else None


def grade_name(written: str) -> str | None:
    """The grade a field names, or None: "largely compliant" and "LC" are "Largely compliant"."""
    text = flat(fold(written)).strip(" .")
    if text in _SHORT:
        return _SHORT[text]
    return next((name for name, rule in _GRADES if rule.fullmatch(text)), None)


def grade_words(text: str, strict: bool) -> set[str]:
    """The official grades a text uses, in full or in short; NO_GRADE stands for grade words that name none. Outside the
    parts about standards (`strict`), "compliant", "non-compliant" and the short forms are ordinary words, unless the
    text names a principle or says that somebody judged."""
    text = flat(fold(text))
    found = _full_grades(text)
    judged = bool(_JUDGED.search(text) or _PRINCIPLES.search(text))
    if not strict and not judged:
        return found & {"Largely compliant", "Materially non-compliant"}
    found |= {_SHORT[m[0].replace("/", "")] for m in _SHORT_WORD.finditer(text)}
    if judged and _LONE_C.search(text) or any(short == "C" for _, short in _AFTER_NUMBER.findall(text)):
        found.add(_SHORT["C"])
    return found


def grades_hold(texts: list[str], strict: bool, given: set[tuple[int, str]]) -> bool:
    """Every text that uses a grade names one principle and one grade, and the pair is one of those given."""
    for text in texts:
        grades = grade_words(text, strict)
        if grades:
            principles = {int(n) for m in _PRINCIPLES.finditer(flat(fold(text))) for n in re.findall(r"\d+", m[1])}
            if not (len(principles) == len(grades) == 1 and (*principles, *grades) in given):
                return False
    return True


# ── absence ────────────────────────────────────────────────────────────────────────────────────────────────────────
_THINGS = (r"(?:laws?|legislation|regulations?|rules?|acts?|frameworks?|regimes?|schemes?|systems?|authorit(?:y|ies)|provisions?"
           r"|requirements?|powers?|funds?|procedures?|mechanisms?|sanctions?|limits?|guidance|standards?)")
# "არ აქვს უფლება" ("may not") and "არ აქვს აქტივები" ("holds no assets") are no such thing
_THINGS_KA = (r"(?:კანონ|წეს|აქტ(?!ივ)|სისტემ|ორგანო|მოთხოვნ|უფლებამოსილებ|ჩარჩო|რეჟიმ|ფონდ|სქემ|დაზღვევ|რეგულირებ|რეგულაცი|ნორმ"
              r"|მექანიზმ|სანქცი|ლიმიტ|სტანდარტ)")
_HAS_KA = r"(?:აქვს|აქვთ|ჰქონდა|ჰქონდათ|ჰქონია|ექნება|ექნებათ)"
_ABSENT = re.compile(
    r"\b(?:do|does|did)(?:\s+not|n't)\s+(?:\w+\s+)?exist|\b(?:no\s+longer|never)\s+exist|\bnon-?existent\b|\bnonexistence\b"
    r"|\bthere(?:\s+(?:is|are|was|were|has\s+been|have\s+been|exists?)|'s)\s+(?:currently\s+|still\s+|also\s+)?(?:no|not\s+an?y?|none|nothing)\b"
    r"|\bthere\s+(?:isn't|aren't|wasn't|weren't)\b|\bno\s+such\b"
    r"|\b(?:has|have|had)\s+no\b(?!\s+(?:longer|later|effects?|bearing|impact|influence|rights?)\b)"
    r"|\b(?:do|does|did)(?:\s+not|n't)\s+(?:\w+\s+)?have\b(?!\s+(?:to|(?:the|a|any)\s+rights?)\b)|\bno\s+(?:[\w-]+\s+){1,6}?exist(?:s|ed)?\b"
    rf"|\black\s+(?:an?|any|the)\b|\bwithout\s+any\s+(?:[\w-]+\s+){{0,3}}?{_THINGS}\b"
    rf"|\bno\s+(?:[\w-]+\s+){{0,4}}?{_THINGS}\s+(?:[\w-]+\s+){{0,3}}?(?:exists?|governs?|regulates?|covers?|is\s+in\s+(?:place|force))\b"
    r"|\b(?:lacks|lacked|lacking)\b|\b(?:is|are)\s+(?:entirely\s+|completely\s+)?absent\b"
    r"|(?:არ|აღარ)\s+(?:\w+\s+)?არსებ\w*|არარსებ\w*|(?:არ|აღარ)\s+გააჩნია\w*|არანაირი\s+\w+\s+არ\b"
    rf"|\b{_THINGS_KA}\w*\s+(?:საერთოდ\s+)?(?:არ|აღარ)\s+{_HAS_KA}\b|\b(?:არ|აღარ)\s+{_HAS_KA}\s+(?:\w+\s+){{0,5}}?{_THINGS_KA}\w*",
    re.IGNORECASE)
# How a text in another language says it itself; only then may its translation say so too
_ORIGINAL_ABSENT = re.compile(
    r"не\s+существу|не\s+існу|отсутству|відсутн|не\s+имеется|\bнет\b|немає|gibt\s+es\s+kein|existier\w+\s+nicht|n'existe|il\s+n'y\s+a"
    r"|no\s+exist|no\s+hay\b|não\s+exist|non\s+esist|nu\s+exist|mövcud\s+deyil|yoxdur|yoktur|mevcut\s+değil|mavjud\s+emas"
    r"|мавжуд\s+эмас|yo'q|йўқ|жоқ\b|жок\b|գոյություն\s+չ|չկա", re.IGNORECASE)


def says_absent(text: str) -> bool:
    return bool(_ABSENT.search(flat(fold(text))))


def original_says_absent(text: str) -> bool:
    return bool(_ORIGINAL_ABSENT.search(flat(fold(text)))) or says_absent(text)


# ── languages, markup ──────────────────────────────────────────────────────────────────────────────────────────────
# Only words that other languages in Latin letters do not share ("in", "an", "on", "or", "are" are such)
_ENGLISH = re.compile(r"\b(?:the|and|shall|with|that|which|from|its|must|been|this|these|have|other|under|their)\b", re.IGNORECASE)


def mostly_georgian(text: str) -> bool:
    letters = [c for c in text if c.isalpha()]
    return 2 * sum("ა" <= c <= "ჿ" for c in letters) > len(letters)


def stem_rule(stem: str) -> re.Pattern[str]:
    """A Georgian term in any case: an adjective may lose its last -ი ("დროებით ბანკს"), the noun takes any ending."""
    *before, last = stem.split()
    return re.compile(r"(?<!\w)" + "".join(rf"{re.escape(w.removesuffix('ი'))}\w*\s+" for w in before) + rf"{re.escape(last)}\w*")


def is_english(text: str, stated: str | None) -> bool:
    """A quote in English: Latin letters, and the document states English, or states nothing and the quote has English words."""
    letters = [c for c in text if c.isalpha()]
    if 10 * sum(c.isascii() for c in letters) < 9 * len(letters):
        return False
    return stated.strip().lower().startswith("en") if stated else len(_ENGLISH.findall(text)) >= 2


_MARKUP = re.compile(r"<[/!?]?[a-z]|&(?:#\w+|[a-z]+);|\]\s*\(|!\[|\*\*|__|`|^\s{0,3}#{1,6}\s|^\s*\|.*\|\s*$",
                     re.IGNORECASE | re.MULTILINE)
_ADDRESS = re.compile(r"\b(?:https?|ftp|file|javascript|vbscript|mailto|data):\S|//|\bwww\.|\S@\S"
                      r"|[a-z0-9-]\.(?:com|org|net|int|gov|gouv|edu|info|biz|bank)\b|\w\.(?:рф|бел|укр|қаз|срб|გე|հայ)\b",
                      re.IGNORECASE)
# A country's ending: a name of two letters or more, a full stop and two letters in the same case. "U.S.", "i.e.", "S.A.",
# "law.In" and "art.iv" are none
_COUNTRY_HOST = re.compile(r"(?<![\w-])(?:(?=[\w-]*[A-Za-z]{2})[\w-]+\.(?!(?:ii|iv|vi|ix|xi|xv|xx)\b|no\s*\d)[a-z]{2}"
                           r"|(?=[\w-]*[A-Z]{2})[A-Z\d-]+\.(?!(?:II|IV|VI|IX|XI|XV|XX)\b)[A-Z]{2})(?![\w-])")


def is_plain(text: str) -> bool:
    """No markup, no web address, no hidden or control character."""
    if any(unicodedata.category(c) in ("Cc", "Cf", "Co", "Cs") and c not in "\n\t" for c in text):
        return False
    shown = unicodedata.normalize("NFKC", text)
    return not (_MARKUP.search(shown) or _ADDRESS.search(shown) or _COUNTRY_HOST.search(shown))
