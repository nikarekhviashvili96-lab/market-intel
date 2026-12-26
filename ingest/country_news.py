"""The country news rule (SPEC-0018 REQ-1809): from a headline's title alone, the countries it belongs to and whether it
passes the topic rule. No model, no network, no database. It runs in one place, the feeds run, when an item is stored
(ingest/feeds.py); the pages read the stored result and apply no rule of their own.

The word lists are REQ-1809's, word for word. Words left out on purpose, because they matched wrongly in the sample of
2026-12-22 (docs/domain/economy-em-news-sample-2026-12-22.json): manat, dram, som, soum, osh, cba, cbu, nbk, kase.
"""

from __future__ import annotations

import re


def _words(*words: str) -> re.Pattern[str]:
    """Whole words, in any case; a word written with "…" at its end also matches its longer forms."""
    parts = [re.escape(w.removesuffix("…")).replace(r"\ ", r"\s+") + (r"\w*" if w.endswith("…") else "") for w in words]
    return re.compile(rf"(?<!\w)(?:{'|'.join(parts)})(?!\w)", re.IGNORECASE)


# in the order the codes are stored; "Armenia's" is "Armenia" followed by an apostrophe, a whole word like any other
_COUNTRY: dict[str, re.Pattern[str]] = {
    "kz": _words("kazakh…", "astana", "almaty", "tenge", "tokayev", "aifc", "samruk"),
    "uz": _words("uzbek…", "tashkent", "mirziyoyev", "samarkand"),
    "kg": _words("kyrgyz…", "bishkek", "japarov"),
    "am": _words("armenia", "armenian", "armenians", "yerevan", "pashinyan"),
    "az": _words("azerbaijan…", "azeri", "baku", "aliyev", "socar", "sofaz"),
}

_STRONG = _words(
    "central bank", "national bank", "base rate", "policy rate", "refinancing rate", "key rate", "interest rate",
    "interest rates", "inflation", "gdp", "growth forecast", "economic growth", "tax", "taxes", "taxation",
    "public debt", "debt", "eurobond", "eurobonds", "bond", "bonds", "rating", "ratings", "s&p", "fitch", "moody's",
    "bank", "banks", "banking", "banker", "loan", "loans", "lending", "microcredit", "payment", "payments", "fintech",
    "capital market", "capital markets", "stock market", "stock exchange", "ipo", "exchange rate", "exchange rates",
    "tenge", "currency", "imf", "world bank", "ebrd", "adb", "edb", "ifc", "state fund", "venture fund",
    "samruk-kazyna", "samruk kazyna", "sofaz", "pension savings", "pension fund", "financial", "finance", "financing",
    "poverty", "subsid…", "dividend", "dividends", "duties", "wto", "liquidity", "securities", "sec",
)
# counted only together with a figure: "5%", "$5", "3 million", "1.5 billion"
_WEAK = _words(
    "invest", "invests", "invested", "investing", "investment", "investments", "investor", "investors", "trade",
    "export", "exports", "import", "imports", "economy", "economic", "budget…", "revenue", "revenues", "surplus",
    "deficit", "reserves", "output", "growth",
)
_FIGURE = re.compile(r"\d%|\$\d|\d\s+(?:million|billion)(?!\w)", re.IGNORECASE)

# a central bank's own feed (source id → its country): every item belongs to that country and passes
CENTRAL_BANKS: dict[str, str] = {"cbunews": "uz"}

# The feeds whose titles may be given to an AI writer (REQ-1808's mark): only an outlet whose own words plainly allow it
# (OC Media: CC BY-NC 4.0). A feed that is not here is "no". Every feed's line and date: section 5 of
# docs/domain/economy-central-asia-caucasus-sources.md. The feeds run does not read this set.
WRITER_MAY_READ: frozenset[str] = frozenset({"ocmedia"})


def may_give_to_writer(source_id: str) -> bool:
    return source_id in WRITER_MAY_READ


def classify(title: str, source_id: str) -> tuple[tuple[str, ...], bool]:
    """(the codes of the countries the item belongs to, whether it passes the topic rule)."""
    text = title.replace("’", "'")
    own = CENTRAL_BANKS.get(source_id)
    countries = tuple(code for code, words in _COUNTRY.items() if code == own or words.search(text))
    topic = own is not None or bool(_STRONG.search(text) or (_WEAK.search(text) and _FIGURE.search(text)))
    return countries, topic
