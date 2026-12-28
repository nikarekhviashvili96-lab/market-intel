"""D-716 — the news-sentiment check, a job that only reads (the owner's order of 2026-12-27, night; the question is D-706).

Started by hand from `.github/workflows/pooler-probe.yml` (`check: sentiment`) with `INGEST_DATABASE_URL` from GitHub
Secrets, the daily job's own. It opens one connection, starts one READ ONLY transaction, asks four fixed queries and
rolls back. It answers, in a public log:

(a) over all stored digests, the last 30 and the last 11: how often the net score is negative, zero, positive; its
    average, median, lowest and highest;
(b) what pulls it down: the labels per publisher (the ten with the most judged headlines) and per category, the share
    of Neutral, and how many of a day's judged headlines were judged the day before as well;
(c) whether it says anything about the market: how often the score's sign equals the sign of SPY's move on the digest's
    day and on the next trading day, and the plain correlation of the two.

What it prints: fixed words, counts, averages, shares and dates. No query selects a headline, a link or a reason. A
publisher's or a category's name is printed only when it passes `clean_name`; anything else is "other". A stored score
or move is printed only after it was read as a number; a date only when the driver gave a date. An error prints its
type, never its message: the driver's message can name the host. The connection string is never printed.
"""

from __future__ import annotations

import datetime as dt
import math
import os
import re
import statistics
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]

SQL_BEGIN = "begin transaction isolation level repeatable read read only"
SQL_TIMEOUT = "set local statement_timeout = '20s'"
# digest_date is the close the digest is about; one good digest per date (migration 20261212000100)
SQL_DIGESTS = (
    "select digest_date, body -> 'engine' -> 'sentiment' ->> 'net',"
    " (select t ->> 'change' from jsonb_array_elements(case"
    " when jsonb_typeof(body -> 'engine' -> 'sections' -> 'equities') = 'array'"
    " then body -> 'engine' -> 'sections' -> 'equities' else '[]'::jsonb end) t where t ->> 'id' = 'SPY' limit 1)"
    " from markets.digests where status = 'ok' order by digest_date"
)
SQL_LABELS = (
    "select f.publisher, f.category, s.label, count(*) from markets.news_sentiment s"
    " join markets.feed_items f on f.link = s.item_link join markets.digests d on d.id = s.digest_id"
    " where d.status = 'ok' group by 1, 2, 3"
)
SQL_REPEATS = (
    "with d as (select id, digest_date, lag(id) over (order by digest_date) as prev from markets.digests"
    " where status = 'ok')"
    " select d.digest_date, count(*), count(p.item_link) from d"
    " join markets.news_sentiment s on s.digest_id = d.id"
    " left join markets.news_sentiment p on p.digest_id = d.prev and p.item_link = s.item_link"
    " group by d.digest_date order by d.digest_date"
)
SQL_CLOSES = (
    "select observation_date, value from markets.observations_latest"
    " where series_id = 'SPY' and observation_date >= %s order by observation_date"
)
QUERIES = (SQL_DIGESTS, SQL_LABELS, SQL_REPEATS, SQL_CLOSES)

LABELS = ("Bullish", "Neutral", "Bearish")
TOP = 10
MIN_PAIRS = 10
NAME = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9 .&'\-]{0,38}[A-Za-z0-9.])?")
NET = re.compile(r"-?\d{1,3}")
MOVE = re.compile(r"([+\-\u2212]?)(\d{1,3}(?:\.\d{1,4})?)%")

Pair = tuple[float, float]


# ---------------------------------------------------------------- what a row's value may become


def clean_name(value: Any) -> str:
    """A publisher's or a category's name as it may stand in a public log: letters, digits, spaces and . & ' - only, at
    most 40 characters, starting with a letter or a digit. Anything else — a sentence with a colon, an address, a mark of
    GitHub's log, a line break — is "other"."""
    if not isinstance(value, str):
        return "other"
    name = value.strip(" ")
    return name if NAME.fullmatch(name) and len(name) <= 40 else "other"


def parse_net(value: Any) -> int | None:
    if not isinstance(value, str) or not NET.fullmatch(value):
        return None
    net = int(value)
    return net if -100 <= net <= 100 else None


def parse_move(value: Any) -> float | None:
    """The engine's own text of a day's change ("+0.40%", "−1.25%") as a number of per cent."""
    found = MOVE.fullmatch(value) if isinstance(value, str) else None
    if not found:
        return None
    return -float(found[2]) if found[1] in ("-", "\u2212") else float(found[2])


def a_date(value: Any) -> dt.date | None:
    return value if isinstance(value, dt.date) and not isinstance(value, dt.datetime) else None


def a_count(value: Any) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) and 0 <= value < 10**9 else None


def a_level(value: Any) -> float | None:
    if isinstance(value, bool) or isinstance(value, str):
        return None
    try:
        level = float(value)
    except (TypeError, ValueError):
        return None
    return level if math.isfinite(level) and level > 0 else None


# ---------------------------------------------------------------- the arithmetic


def figures(nets: list[int]) -> str:
    if not nets:
        return "0 digests"
    negative, zero, positive = sum(n < 0 for n in nets), sum(n == 0 for n in nets), sum(n > 0 for n in nets)
    return (f"{len(nets)} digests: negative {negative}, zero {zero}, positive {positive};"
            f" average {statistics.fmean(nets):.1f}, median {float(statistics.median(nets)):.1f},"
            f" lowest {min(nets)}, highest {max(nets)}")


def moves(closes: list[tuple[dt.date, float]]) -> tuple[dict[dt.date, float], dict[dt.date, float]]:
    """From the closes in the order of their dates: each day's move in per cent, and the move of the trading day after."""
    same: dict[dt.date, float] = {}
    after: dict[dt.date, float] = {}
    for (before, old), (day, new) in zip(closes, closes[1:]):
        same[day] = (new / old - 1) * 100
        after[before] = same[day]
    return same, after


def sign(x: float) -> int:
    return (x > 0) - (x < 0)


def equal_signs(pairs: list[Pair]) -> tuple[int, int]:
    """(days with the same sign, days where neither value is zero)."""
    counted = [(x, y) for x, y in pairs if x != 0 and y != 0]
    return sum(sign(x) == sign(y) for x, y in counted), len(counted)


def pearson(pairs: list[Pair]) -> float | None:
    """The plain correlation; None under ten pairs or when one side never moves."""
    n = len(pairs)
    if n < MIN_PAIRS:
        return None
    mx, my = sum(x for x, _ in pairs) / n, sum(y for _, y in pairs) / n
    sxy = sum((x - mx) * (y - my) for x, y in pairs)
    sxx, syy = sum((x - mx) ** 2 for x, _ in pairs), sum((y - my) ** 2 for _, y in pairs)
    if sxx <= 0 or syy <= 0:
        return None
    return sxy / math.sqrt(sxx * syy)


def against(word: str, pairs: list[Pair]) -> str:
    same, counted = equal_signs(pairs)
    r = pearson(pairs)
    tail = "too few days" if len(pairs) < MIN_PAIRS else "no correlation, one side never moves" if r is None else (
        f"correlation {r + 0.0:.2f} over {len(pairs)} days")
    return f"{word}: the signs are equal on {same} of {counted} days where neither is zero; {tail}"


def share(part: int, whole: int) -> str:
    return f"{part / whole * 100:.1f}%" if whole else "n/a"


# ---------------------------------------------------------------- the report


def label_lines(rows: list[tuple[Any, ...]]) -> list[str]:
    publishers: dict[str, dict[str, int]] = {}
    categories: dict[str, dict[str, int]] = {}
    total = dict.fromkeys(LABELS, 0)
    for row in rows:
        if len(row) < 4 or row[2] not in LABELS or a_count(row[3]) is None:
            continue
        for table, name in ((publishers, clean_name(row[0])), (categories, clean_name(row[1]))):
            table.setdefault(name, dict.fromkeys(LABELS, 0))[row[2]] += row[3]
        total[row[2]] += row[3]
    judged = sum(total.values())
    out = ["(b) what pulls it down - every judged headline of the stored digests, by its label"]
    out.append(f"judged in all: {judged}; " + ", ".join(f"{label} {total[label]} ({share(total[label], judged)})" for label in LABELS))

    def lines(word: str, table: dict[str, dict[str, int]]) -> list[str]:
        ranked = sorted(table.items(), key=lambda item: (-sum(item[1].values()), item[0]))[:TOP]
        made = []
        for name, counts in ranked:
            n = sum(counts.values())
            net = round((counts["Bullish"] - counts["Bearish"]) / n * 100) if n else 0
            made.append(f"{word} {name}: judged {n}, " + ", ".join(f"{label} {counts[label]}" for label in LABELS) + f", net {net}")
        return made

    out.append(f"publishers in all: {len(publishers)} (the {TOP} with the most judged headlines follow; a name that is not plain is counted under other)")
    out += lines("publisher", publishers)
    out.append(f"categories in all: {len(categories)}")
    out += lines("category", categories)
    return out


def repeat_lines(rows: list[tuple[Any, ...]]) -> list[str]:
    kept = [(row[1], row[2]) for row in rows
            if len(row) >= 3 and a_date(row[0]) and a_count(row[1]) and a_count(row[2]) is not None and row[2] <= row[1]]
    if not kept:
        return ["judged again from the digest before: no judged headline is stored"]
    judged, again, n = sum(j for j, _ in kept), sum(a for _, a in kept), len(kept)
    return [f"judged again from the digest before: {again} of {judged} ({share(again, judged)}),"
            f" on average {again / n:.1f} of {judged / n:.1f} a day, over {n} days"]


def report(digests: list[tuple[Any, ...]], labels: list[tuple[Any, ...]], repeats: list[tuple[Any, ...]],
           closes: list[tuple[Any, ...]]) -> list[str]:
    scored: list[tuple[dt.date, int, float | None]] = []
    unread = 0
    for row in digests:
        day, net = (a_date(row[0]), parse_net(row[1])) if len(row) >= 3 else (None, None)
        if day is None or net is None:
            unread += 1
            continue
        scored.append((day, net, parse_move(row[2])))
    nets = [net for _, net, _ in scored]
    out = ["news sentiment, a read-only check (D-716): counts, averages and dates only",
           "(a) the net score = (Bullish - Bearish) / judged x 100, one per stored digest"]
    span = f", from {scored[0][0].isoformat()} to {scored[-1][0].isoformat()}" if scored else ""
    out.append(f"all stored: {figures(nets)}{span}")
    out.append(f"last 30: {figures(nets[-30:])}")
    out.append(f"last 11: {figures(nets[-11:])}")
    out.append(f"good digests with no readable score: {unread}")
    out += label_lines(labels)
    out += repeat_lines(repeats)

    levels = [(a_date(row[0]), a_level(row[1])) for row in closes if len(row) >= 2]
    same, after = moves([(day, level) for day, level in levels if day is not None and level is not None])
    today: list[Pair] = []
    tomorrow: list[Pair] = []
    own = stored = 0
    for day, net, move in scored:
        if move is not None:
            own += 1
        elif day in same:
            move, stored = same[day], stored + 1
        if move is not None:
            today.append((net, move))
        if day in after:
            tomorrow.append((net, after[day]))
    rose, fell = [net for net, move in today if move > 0], [net for net, move in today if move < 0]
    out.append("(c) the score against the move of US stocks (SPY) on the digest's day and on the next trading day")
    out.append(f"the day's move comes from the digest's own figure on {own} days and from the stored closes on {stored};"
               f" the next day's move comes from the stored closes, on {len(tomorrow)} days")
    out.append(against("same day", today))
    out.append(against("next day", tomorrow))
    out.append(f"days the index rose: {len(rose)}, the score was negative on {sum(n < 0 for n in rose)} of them")
    out.append(f"days the index fell: {len(fell)}, the score was negative on {sum(n < 0 for n in fell)} of them")
    out.append("done: nothing was written")
    return out


# ---------------------------------------------------------------- the one transaction


def read(conn: Any) -> list[str]:
    """Everything inside one READ ONLY transaction, ended by a rollback whatever happened."""
    conn.execute(SQL_BEGIN)
    try:
        conn.execute(SQL_TIMEOUT)
        digests = conn.execute(SQL_DIGESTS).fetchall()
        labels = conn.execute(SQL_LABELS).fetchall()
        repeats = conn.execute(SQL_REPEATS).fetchall()
        first = min((day for day in (a_date(row[0]) for row in digests if row) if day is not None), default=None)
        closes = conn.execute(SQL_CLOSES, (first - dt.timedelta(days=10),)).fetchall() if first else []
    finally:
        conn.execute("rollback")
    return report(digests, labels, repeats, closes)


def from_env() -> Any:
    import psycopg  # here, so that the arithmetic can be tested without the driver

    return psycopg.connect(os.environ["INGEST_DATABASE_URL"], autocommit=True, connect_timeout=20)


def main(connect: Callable[[], Any] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")  # L-001
    if connect is None:
        if not os.environ.get("INGEST_DATABASE_URL"):
            print("INGEST_DATABASE_URL is not set", file=sys.stderr)
            return 2
        connect = from_env
    try:
        conn = connect()
    except Exception as exc:  # noqa: BLE001 — whatever it is, only its type may be printed
        print(f"connect failed: {type(exc).__name__}", file=sys.stderr)
        return 1
    try:
        try:
            lines = read(conn)
        finally:
            conn.close()
    except Exception as exc:  # noqa: BLE001 — the message can hold a row's text or the host
        print(f"sentiment check failed: {type(exc).__name__}", file=sys.stderr)
        return 1
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    sys.exit(main())
