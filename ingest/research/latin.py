"""Names in Latin letters (the owner's order of 2026-12-29, point 7): what a reader sees of a law or a body is written in
Latin letters, its number and date as they stand. Quotations stay in their own.

The tables are plain ones, written from general knowledge, for reading a name aloud: a scholar's or a state's own system may
write a letter otherwise. A script without a table here is not guessed at: `is_latin` says so, and the caller decides.
"""

from __future__ import annotations

import re
import unicodedata

_GEORGIAN = dict(zip("აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ",
                     "a b g d e v z t i k l m n o p zh r s t u p k gh q sh ch ts dz ts ch kh j h".split(), strict=True))
_CYRILLIC = {**dict(zip("абвгдежзийклмнопрстуфхцчшщыэюя",
                        "a b v g d e zh z i y k l m n o p r s t u f kh ts ch sh shch y e yu ya".split(), strict=True)),
             "ъ": "", "ь": "", "ё": "yo", "і": "i", "ї": "yi", "є": "ye", "ґ": "g", "ў": "o", "қ": "q", "ғ": "gh", "ҳ": "h", "ә": "a", "ө": "o", "ү": "u",
             "ұ": "u", "ң": "ng", "һ": "h", "ҷ": "j", "ӣ": "i", "ӯ": "u", "ј": "j", "љ": "lj", "њ": "nj", "ђ": "dj", "ћ": "c", "џ": "dz", "ѓ": "g", "ќ": "k",
             "ѕ": "dz"}
_GREEK = {**dict(zip("αβγδεζηθικλμνξοπρστυφχψω", "a v g d e z i th i k l m n x o p r s t y f ch ps o".split(), strict=True)), "ς": "s"}
_ARMENIAN = dict(zip("աբգդեզէըթժիլխծկհձղճմյնշոչպջռսվտրցւփքօֆև",
                     "a b g d e z e y t zh i l kh ts k h dz gh ch m y n sh o ch p j r s v t r ts v p k o f ev".split(), strict=True))
_LETTERS = {**_GEORGIAN, **_CYRILLIC, **_GREEK, **_ARMENIAN}


def _letter(c: str, next_is_small: bool) -> str:
    low = c.lower()
    said = _LETTERS.get(low)
    if said is None:  # an accent of its own over a letter of the tables: "ή" is "η" with a mark
        bare = unicodedata.normalize("NFD", low)[:1]
        said = _LETTERS.get(bare)
    if said is None or c.isascii():
        return c
    if c == low or "ა" <= c <= "ჿ":
        return said
    return said.capitalize() if next_is_small or len(said) < 2 else said.upper()


def written(text: str) -> str:
    """The text with each letter of the tables in Latin ones; everything else as it was."""
    if text.isascii():
        return text
    text = unicodedata.normalize("NFC", text)
    text = "".join(c.lower() if "Ა" <= c <= "Ჿ" else c for c in text)  # Georgian capitals, which are a way of printing
    return "".join(_letter(c, not text[n + 1:n + 2].isupper()) for n, c in enumerate(text))


_ASIDE = re.compile(r"\s*(?:\([^()]*\)|\[[^\[\]]*\]|«[^«»]*»|“[^“”]*”|\"[^\"]*\")")


def shown(text: str) -> str:
    """The same, and an original name in brackets or quotation marks whose letters have no table here is taken out: the text
    around it stays."""
    said = written(text)
    return said if is_latin(said) else _ASIDE.sub(lambda m: m[0] if is_latin(m[0]) else "", said).strip()


def is_latin(text: str) -> bool:
    return all("LATIN" in unicodedata.name(c, "") or unicodedata.category(c) == "Lm" or c in "ªºµ" for c in text if c.isalpha())
