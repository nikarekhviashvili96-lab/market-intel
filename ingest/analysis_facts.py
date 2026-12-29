"""SPEC-0018 REQ-1810 (PLAN-0014 T2, T3): the facts one country's analysis "What is happening" may be written from.

- The figures are those the country's page shows as stored, written as the page writes them, each with its period,
  frequency and source; web/lib/economy/analysis.json names them and a web test keeps it equal to the page. A figure the
  page shows only as a change or an amount it works out is not given. No number is computed here.
- The headlines are those the page's own news block draws from, of the last 30 days, at most 30, and only of feeds
  marked "yes" (`WRITER_MAY_READ`; the record: section 5 of docs/domain/economy-central-asia-caucasus-sources.md).
- A page whose own figures come from FRED and that has no news block (the United States, the euro area, the United
  Kingdom, Japan; the owner's order of 2026-12-28, PLAN-0014's deviations) gets figures of other publishers, each to be said with its publisher ("from"), and
  the headlines of its own authorities among the Radar's items ("newsSources"): only an authority whose terms are
  marked "yes" for a writer (ingest/newsletter_terms.py), on its own site, and only what `official` lets through.
- Before any call to the writer the run is refused when no figure may be given, or when the newest key figure is older
  than 18 months.

    python -m ingest.analysis_facts <country> facts.json keep.json   # INGEST_DATABASE_URL from the environment

`facts.json` is all the writer reads. `keep.json` stays with the guard: links, stored values, sources, and how many of
the page's headlines were not given. The log is public: counts only.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import sys
from collections.abc import Collection, Iterable, Sequence
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from ingest import country_news, newsletter_terms
from ingest.digest_facts import item_id

PAGES: dict[str, Any] = json.loads(
    (Path(__file__).parents[1] / "web/lib/economy/analysis.json").read_text(encoding="utf-8"))
COUNTRIES: dict[str, dict[str, Any]] = PAGES["countries"]

# The feeds whose titles may be given to an AI writer: the one list, kept with the country news rule.
WRITER_MAY_READ = country_news.WRITER_MAY_READ

NEWS_DAYS = 30
MAX_ITEMS = 30
FEW_ITEMS = 3  # with fewer, the text says so
MAX_AGE_MONTHS = 18

# The one sentence about the news a text must hold, letter for letter; which one is true is decided here, by count.
NOTE_NONE_STORED = "No country news was stored in the last 30 days."
NOTE_NONE_USED = "No headline of the stored country news was used for this text."
NOTE_FEW_STORED = "Little country news was stored in the last 30 days."
NOTE_FEW_USED = "Only a few headlines of the stored country news were used for this text."

REFUSED_NO_FIGURE = "no figure may be given to the writer"
REFUSED_OLD = "the newest key figure is older than 18 months"


def may_give_to_writer(source_id: str) -> bool:
    return source_id in WRITER_MAY_READ


@dataclass(frozen=True)
class Stored:
    """A stored value with its series' registry row; the fields are the columns of SQL_FIGURES."""

    series: str
    name: str
    title: str
    units: str
    unit_symbol: str
    frequency: str
    source: str
    source_name: str
    day: dt.date
    value: float


@dataclass(frozen=True)
class Item:
    """A stored headline; the fields are the columns of SQL_NEWS."""

    link: str
    title: str
    outlet: str
    source: str
    published_at: dt.datetime
    region: str
    countries: Sequence[str] | None
    topic_pass: bool | None


@dataclass(frozen=True)
class Built:
    refused: str | None
    facts: dict[str, Any] = field(default_factory=dict)  # all that the writer is given
    keep: dict[str, Any] = field(default_factory=dict)  # for the guard and the storage, never the writer


# ── as the page writes it (web/lib/format.ts) ──────────────────────────────────────────────────────────────────────
_MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


def day_text(day: dt.date) -> str:
    return f"{_MONTHS[day.month - 1]} {day.day}, {day.year}"


def period_text(day: dt.date, frequency: str) -> str:
    period = frequency_text(frequency)
    if period == "monthly":
        return f"{_MONTHS[day.month - 1]} {day.year}"
    if period == "annual":
        return str(day.year)
    if period == "quarterly":
        return f"Q{(day.month - 1) // 3 + 1} {day.year}"
    return day_text(day)


def frequency_text(frequency: str) -> str:
    return frequency.split(",")[0].strip().lower()


def value_text(value: float, unit_symbol: str, digits: int) -> str:
    rounded = Decimal(repr(float(value))).quantize(Decimal(1).scaleb(-digits), ROUND_HALF_UP)
    return f"{'−' if rounded < 0 else ''}{abs(rounded):,.{digits}f}{unit_symbol}"


# ── the page's own news block ──────────────────────────────────────────────────────────────────────────────────────
# JavaScript's \b sees ASCII letters only, and so does re.ASCII; Python has no \p{L}
_GEORGIA_TOPICS = [
    *(re.compile(rule, re.IGNORECASE | re.ASCII) for rule in PAGES["georgiaNews"]["english"]),
    *(re.compile(rule.replace(r"\p{L}", r"[^\W\d_]")) for rule in PAGES["georgiaNews"]["georgian"]),
]


# An authority's own release is about the economy, financial stability, the finance sector or central banking when the
# country news' topic rule says so or one of these words stands in it; what concerns one person or one firm, a contest or
# a calendar is left out, whatever its words.
_OFFICIAL = re.compile(
    r"\b(monetary policy|fomc|open market|economic projections|discount rate|beige book|stress tests?|capital|reserve balances"
    r"|supervis\w+|financial stability|balance sheet|economy)\b", re.IGNORECASE)
_NOT_NEWS = re.compile(
    r"\b(enforcement (?:actions?|orders?)|approv\w+ of (?:the )?(?:applications?|notices?|proposals?) (?:by|from|of)|former employees?"
    r"|winners?|challenge|schedules?|advisory council|(?:re)?appoint\w*|names?|holiday)\b", re.IGNORECASE)


def official(title: str) -> bool:
    return not _NOT_NEWS.search(title) and bool(_OFFICIAL.search(title) or country_news.classify(title, "")[1])


def _may_give(country: str, item: Item) -> bool:
    if COUNTRIES[country]["news"] == "official":
        return (newsletter_terms.may_give_to_writer(item.source)
                and newsletter_terms.covers(item.source, urlsplit(item.link).hostname or ""))
    return may_give_to_writer(item.source)


def _on_the_page(country: str, item: Item) -> bool:
    news = COUNTRIES[country]["news"]
    if news == "georgia":  # the page's two topics are the first two its rule tries, so either one matching is enough
        return (item.region == "georgia" and item.source in PAGES["georgiaNews"]["sources"]
                and any(topic.search(item.title) for topic in _GEORGIA_TOPICS))
    if news == "official":
        return item.region == "global" and item.source in COUNTRIES[country]["newsSources"] and official(item.title)
    return (news == "country" and item.region == "em" and country in (item.countries or ())
            and item.topic_pass is True)


def _note(given: int, withheld: int) -> str | None:
    if given >= FEW_ITEMS:
        return None
    if given:
        return NOTE_FEW_USED if withheld else NOTE_FEW_STORED
    return NOTE_NONE_USED if withheld else NOTE_NONE_STORED


# ── the facts ──────────────────────────────────────────────────────────────────────────────────────────────────────
def _months_before(day: dt.date, months: int) -> dt.date:
    count = day.year * 12 + day.month - 1 - months
    first = dt.date(count // 12, count % 12 + 1, 1)
    last = (first + dt.timedelta(days=31)).replace(day=1) - dt.timedelta(days=1)
    return min(first.replace(day=min(day.day, last.day)), last)


def _figures(country: str, rows: Iterable[Stored], today: dt.date, withheld: Collection[str]) -> list[tuple[str, Stored, int, bool]]:
    """(id, the stored value, its decimals, whether it is a forecast), in the page's order."""
    may = [r for r in rows if r.source not in withheld]
    page, found = COUNTRIES[country], []
    for listed in page["figures"]:
        newest = max((r for r in may if r.series == listed["id"]), key=lambda r: r.day, default=None)
        if newest:
            found.append((newest.series, newest, listed["digits"], False))
    for listed in page["forecasts"]:  # this year's and the next, as the page's tiles
        years = {r.day.year: r for r in may if r.series == listed["id"]}
        found += [(f"{listed['id']}:{year}", years[year], listed["digits"], True)
                  for year in (today.year, today.year + 1) if year in years]
    return found


def build(country: str, rows: Sequence[Stored], items: Iterable[Item], now: dt.datetime,
          withheld: Collection[str] = tuple(PAGES["withheldSources"])) -> Built:
    page, today = COUNTRIES[country], now.astimezone(dt.UTC).date()
    figures = _figures(country, rows, today, withheld)
    if not figures:
        return Built(REFUSED_NO_FIGURE)
    newest_key = max((r.day for r in rows if r.series in page["key"]), default=None)
    if newest_key is None or newest_key < _months_before(today, MAX_AGE_MONTHS):
        return Built(REFUSED_OLD)

    since = now - dt.timedelta(days=NEWS_DAYS)
    shown = [i for i in items if i.published_at >= since and _on_the_page(country, i)]
    shown.sort(key=lambda i: (-i.published_at.timestamp(), i.link))
    given = [i for i in shown if _may_give(country, i)][:MAX_ITEMS]
    not_given = sum(not _may_give(country, i) for i in shown)
    publisher = {f["id"]: f["from"] for f in page["figures"] if "from" in f}
    by_id = {item_id("n", i.link): i for i in given}
    facts = {
        "country": {"name": page["name"], "adjectives": page["adjectives"]},
        "figures": [
            {"id": id_, "name": r.name, "title": r.title, "units": r.units,
             "value_text": value_text(r.value, r.unit_symbol, digits), "period_text": period_text(r.day, r.frequency),
             "frequency": frequency_text(r.frequency), "source": r.source_name, "forecast": forecast,
             **({"say_source": publisher[id_]} if id_ in publisher else {})}
            for id_, r, digits, forecast in figures],
        "news": [{"id": id_, "title": i.title, "outlet": i.outlet, "date_text": day_text(i.published_at.astimezone(dt.UTC).date())}
                 for id_, i in by_id.items()],
        "news_note": _note(len(by_id), not_given),
    }
    keep = {
        "country": country,
        "withheld": not_given,
        # the source of everything given, whether or not the text names it (ADR-0114 decision 4)
        "sources": sorted({r.source for _, r, _, _ in figures} | {i.source for i in by_id.values()}),
        "figures": {id_: {"series": r.series, "period": r.day.isoformat(), "value": float(r.value), "source": r.source}
                    for id_, r, _, _ in figures},
        "items": {id_: {"link": i.link, "title": i.title, "outlet": i.outlet, "source": i.source,
                        "published_at": i.published_at.isoformat()} for id_, i in by_id.items()},
    }
    return Built(None, facts, keep)


# ── the database ───────────────────────────────────────────────────────────────────────────────────────────────────
# the newest value of each series, and every year of a series of forecasts
SQL_FIGURES = (
    "select s.id, s.short_title, s.title, s.units, s.unit_symbol, s.frequency, s.source_id, c.name,"
    " o.observation_date, o.value"
    " from core.series s join core.sources c on c.id = s.source_id"
    " join markets.observations_latest o on o.series_id = s.id"
    " where s.id = any(%s) and o.value is not null and (s.id = any(%s) or o.observation_date ="
    " (select max(l.observation_date) from markets.observations_latest l where l.series_id = s.id and l.value is not null))"
    " order by s.id, o.observation_date"
)
SQL_NEWS = (
    "select link, title, publisher, source_id, published_at, region, countries, topic_pass from markets.feed_items"
    " where kind = 'news' and region in ('em', 'georgia') and region = %s and published_at >= %s"
    " order by published_at desc, link"
)
# the authorities' own releases, stored for the Radar
SQL_OFFICIAL = (
    "select link, title, publisher, source_id, published_at, region, countries, topic_pass from markets.feed_items"
    " where kind = 'radar' and region = 'global' and source_id = any(%s) and published_at >= %s"
    " order by published_at desc, link"
)
_REGIONS = {"country": "em", "georgia": "georgia"}


def read(conn: Any, country: str, now: dt.datetime) -> tuple[list[Stored], list[Item]]:
    page = COUNTRIES[country]
    forecasts = [f["id"] for f in page["forecasts"]]
    wanted = list(dict.fromkeys([*page["key"], *(f["id"] for f in page["figures"]), *forecasts]))
    rows = [Stored(*r[:9], float(r[9])) for r in conn.execute(SQL_FIGURES, (wanted, forecasts)).fetchall()]
    since = now - dt.timedelta(days=NEWS_DAYS)
    if page["news"] == "official":
        return rows, [Item(*r) for r in conn.execute(SQL_OFFICIAL, (page["newsSources"], since)).fetchall()]
    return rows, [Item(*r) for r in conn.execute(SQL_NEWS, (_REGIONS[page["news"]], since)).fetchall()]


def _from_database(country: str, now: dt.datetime) -> Built:
    import psycopg

    with psycopg.connect(os.environ["INGEST_DATABASE_URL"].strip(), connect_timeout=20) as conn:
        return build(country, *read(conn, country, now), now)


FAULT = "analysis facts: stopped by a fault ({}); nothing more is printed"


def main(argv: Sequence[str] | None = None) -> int:
    """The log is public and an error's own words can be a headline, a row or the database's address: whatever fails
    here, only the kind of the error is printed, with one fixed sentence — never its message, never a traceback
    (as `ingest/analysis_guard.py` main)."""
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    try:
        return _run(list(sys.argv[1:] if argv is None else argv))
    except Exception as exc:  # noqa: BLE001 — fail closed and silent: the step fails, the writer is not started
        print(FAULT.format(type(exc).__name__))
        return 1


def _run(args: list[str]) -> int:
    if len(args) != 3 or args[0] not in COUNTRIES:
        print(f"usage: python -m ingest.analysis_facts <{'|'.join(COUNTRIES)}> <facts.json> <keep.json>")
        return 2
    built = _from_database(args[0], dt.datetime.now(dt.UTC))
    if built.refused:
        print(f"stopped before the writer: {built.refused}")
        return 1
    for path, content in ((args[1], built.facts), (args[2], built.keep)):
        Path(path).write_text(json.dumps(content, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"facts: {len(built.facts['figures'])} figures, {len(built.facts['news'])} headlines given,"
          f" {built.keep['withheld']} not given")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
