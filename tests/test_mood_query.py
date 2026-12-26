"""PLAN-0008 T11: the query of docs/perf/market-mood-test.sql, which the owner runs on the stored history, against a second
and separate calculation of SPEC-0023 section 4.3 on made-up prices. Here it runs in Python's own SQLite, which knows the
same window functions, so it is checked on every machine; tests/db/test_mood_query.py runs it in PostgreSQL, in CI."""

from __future__ import annotations

import datetime as dt
import math
import random
import re
import sqlite3
import statistics
from pathlib import Path

SQL = (Path(__file__).resolve().parents[1] / "docs" / "perf" / "market-mood-test.sql").read_text(encoding="utf-8")
BANDS = (("Extreme fear (0-24)", 0, 24), ("Fear (25-44)", 25, 44), ("Neutral (45-55)", 45, 55), ("Greed (56-75)", 56, 75),
         ("Extreme greed (76-100)", 76, 100))
PARTS = ("the VIX", "US stocks against their average", "stocks against bonds", "gold", "the yield curve")
Series = dict[str, dict[dt.date, float]]


def made_up(days: int = 900) -> Series:
    """Prices of a fixed random walk with holes: AGG lacks some days, and for two weeks no VIX value is stored."""
    rng = random.Random(23)
    dates, day = [], dt.date(2026, 12, 23)
    while len(dates) < days:
        if day.weekday() < 5:
            dates.append(day)
        day -= dt.timedelta(days=1)
    dates.reverse()
    now = {"VIXCLS": 18.0, "SPY": 400.0, "AGG": 100.0, "GLD": 180.0, "DGS10": 4.0, "DGS2": 3.8}
    out: Series = {k: {} for k in now}
    for i, d in enumerate(dates):
        shock = rng.gauss(0.0003, 0.011)
        now["SPY"] *= 1 + shock
        now["VIXCLS"] = max(9.0, now["VIXCLS"] * (1 - 4 * shock) + 0.05 * (18 - now["VIXCLS"]))
        now["AGG"] *= 1 + rng.gauss(0, 0.003)
        now["GLD"] *= 1 + rng.gauss(0.0002, 0.009)
        now["DGS10"] += rng.gauss(0, 0.05)
        now["DGS2"] += rng.gauss(0, 0.05)
        for k, v in now.items():
            if (k == "AGG" and i % 97 == 5) or (k == "VIXCLS" and 700 <= i < 710) or (k in ("DGS10", "DGS2") and i == days - 1):
                continue
            out[k][d] = round(v, 2)
    return out


def measures(s: Series) -> dict[int, list[tuple[dt.date, float]]]:
    """Each part's own days and values, before any score."""
    def over20(a: str, b: str) -> list[tuple[dt.date, float]]:
        both = sorted(s[a].keys() & s[b].keys())
        return [(d, round((s[a][d] / s[a][e] - s[b][d] / s[b][e]) * 100, 10)) for e, d in zip(both, both[20:], strict=False)]

    spy = sorted(s["SPY"])
    return {
        1: sorted(s["VIXCLS"].items()),
        2: [(spy[i], round(s["SPY"][spy[i]] / (math.fsum(s["SPY"][d] for d in spy[i - 124:i + 1]) / 125) - 1, 10)) for i in range(124, len(spy))],
        3: over20("SPY", "AGG"),
        4: over20("GLD", "SPY"),
        5: [(d, round(s["DGS10"][d] - s["DGS2"][d], 10)) for d in sorted(s["DGS10"].keys() & s["DGS2"].keys())],
    }


def scores(s: Series) -> dict[dt.date, dict[int, float]]:
    """Every part's 0-100 score on every SPY day, straight from the text of section 4.3."""
    lists = measures(s)
    out: dict[dt.date, dict[int, float]] = {}
    for day in sorted(s["SPY"]):
        out[day] = {}
        for part, xs in lists.items():
            upto = [x for x in xs if x[0] <= day]
            if not upto or (day - upto[-1][0]).days > 4 or len(upto[-504:]) < 252:
                continue
            window = [x for _, x in upto[-504:]]
            share = 100 * sum(v <= window[-1] for v in window) / len(window)
            out[day][part] = 100 - share if part in (1, 4) else share
    return out


def check(rows: list[tuple[int, int, str, str]], s: Series) -> None:
    """The query's answer, line by line, against the calculation above."""
    answer = {what: text for _, _, what, text in rows}
    assert len(answer) == len(rows), "every line has its own name"
    by_day = scores(s)
    mood = {d: math.floor(sum(p.values()) / len(p) + 0.5) for d, p in by_day.items() if len(p) >= 3}
    spy = sorted(s["SPY"])
    newest = max(mood)
    assert answer["Newest day"] == f"{newest}: {mood[newest]}, {len(by_day[newest])} of 5 parts"
    for i, name in enumerate(PARTS, 1):
        assert abs(float(answer[f"Newest day, {name}"]) - by_day[newest][i]) < 0.051, name
        together = [(p[i], (sum(p.values()) - p[i]) / (len(p) - 1)) for d, p in by_day.items() if d in mood and i in p]
        against = 100 * sum((a - 50) * (b - 50) < 0 for a, b in together) / len(together)
        side, corr = re.findall(r"-?\d+(?:\.\d+)?", answer[f"Against the others, {name}"].replace("side of 50", ""))
        assert abs(float(side) - against) <= 0.51, name
        assert abs(float(corr) - statistics.correlation(*zip(*together, strict=True))) < 0.0051, name
    full = sum(len(by_day[d]) == 5 for d in mood)
    assert full < len(mood), "the check itself: some days lack a part"
    assert answer["Days with a number"] == f"{len(mood)} (with all 5 parts: {full}), {min(mood)} to {newest}"
    for part, xs in measures(s).items():
        with_score = max(0, len(xs) - 251)  # a score needs 252 values, its own included
        assert answer[f"Days, {PARTS[part - 1]}"] == f"{len(xs)} stored values from {xs[0][0]}; {with_score} with a score"
    for name, low, high in (*BANDS, ("all days", 0, 100)):
        days = [d for d, n in mood.items() if low <= n <= high]
        if name != "all days":
            count, share = re.findall(r"[\d.]+", answer[f"Share of days, {name}"])
            assert int(count) == len(days) and abs(float(share) - 100 * len(days) / len(mood)) < 0.051, name
        for ahead in (20, 60):
            nexts = [(s["SPY"][spy[i + ahead]] / s["SPY"][d] - 1) * 100 for d in days if (i := spy.index(d)) + ahead < len(spy)]
            text = answer[f"SPY over the next {ahead} days, {name}"]
            assert text.startswith(f"{len(nexts)} days")
            if nexts:
                average, rose = re.search(r"average (-?[\d.]+) %, rose in ([\d.]+) %", text).groups()
                assert abs(float(average) - statistics.fmean(nexts)) < 0.0051, text
                assert abs(float(rose) - 100 * sum(n > 0 for n in nexts) / len(nexts)) <= 0.51, text
    last20 = {d: (s["SPY"][d] / s["SPY"][spy[i]] - 1) * 100 for i, d in enumerate(spy[20:])}
    dated = list(last20)
    for title, sign in (("Worst 20-day falls", 1), ("Best 20-day rises", -1)):
        size = {d: sign * v for d, v in last20.items()}  # the most negative is the largest, for falls and rises alike
        turns = [d for i, d in enumerate(dated) if size[d] == min(size[e] for e in dated[max(0, i - 20):i + 21]) and size[d] < 0 and d in mood]
        largest = sorted(turns, key=lambda d: size[d])[:10]
        assert largest and sum(what.startswith(title) for what in answer) == len(largest), title
        for nth, d in enumerate(largest, 1):
            text = answer[f"{title}, number {nth}"]
            began = spy[spy.index(d) - 20]
            assert text.startswith(f"{began} to {d}: ") and text.endswith(f"at the start and {mood[d]} at the end"), text
            assert abs(float(text.split(": ")[1].split(" %")[0]) - last20[d]) < 0.051, text
            assert f"the number was {mood.get(began, 'not there')} at the start" in text
    with_vix = [p for d, p in by_day.items() if d in mood and 1 in p]
    vix = [p[1] for p in with_vix]
    average = [sum(p.values()) / len(p) for p in with_vix]
    rest = [(sum(p.values()) - p[1]) / (len(p) - 1) for p in with_vix]
    together, apart = re.fullmatch(r"they move together (-?[\d.]+) \(1 = always, 0 = not at all\); ([\d.]+) points apart on average",
                                   answer["The average and the VIX part alone"]).groups()
    assert abs(float(together) - statistics.correlation(average, vix)) < 0.0051
    assert abs(float(apart) - statistics.fmean(abs(a - v) for a, v in zip(average, vix, strict=True))) < 0.051
    others = answer["The other parts and the VIX part"].removeprefix("they move together ")
    assert abs(float(others) - statistics.correlation(rest, vix)) < 0.0051
    note = answer["Please note"]
    assert f"about {len(mood) // 20} separate 20-day periods and {len(mood) // 60} separate 60-day" in note
    assert {what for what in answer if what.startswith("Days")} == {"Days with a number", *(f"Days, {p}" for p in PARTS)}


class Corr:
    def __init__(self) -> None:
        self.pairs: list[tuple[float, float]] = []

    def step(self, a: float | None, b: float | None) -> None:
        if a is not None and b is not None:
            self.pairs.append((a, b))

    def finalize(self) -> float:
        return statistics.correlation(*zip(*self.pairs, strict=True))


def test_the_query_gives_what_the_rules_give() -> None:
    s = made_up()
    conn = sqlite3.connect(":memory:")
    conn.create_aggregate("corr", 2, Corr)
    conn.create_function("floor", 1, math.floor)
    conn.execute("create table observations_latest (series_id text, observation_date text, value real)")
    conn.executemany("insert into observations_latest values (?, ?, ?)", [(k, d.isoformat(), v) for k, xs in s.items() for d, v in xs.items()])
    # SQLite has no schemas and no date type: the two places that need one
    sql = SQL.replace("markets.observations_latest", "observations_latest")
    assert sql.count("between s.d - 4 and s.d") == 1
    sql = sql.replace("between s.d - 4 and s.d", "between date(s.d, '-4 days') and s.d")
    check(conn.execute(sql).fetchall(), s)


def test_it_is_one_statement_that_only_reads() -> None:
    code = re.sub(r"'[^']*'", "''", re.sub(r"--.*", "", SQL))  # without the comments and the texts
    assert code.count(";") == 1 and code.strip().endswith(";") and code.strip().startswith("with")
    assert not re.search(r"\b(insert|update|delete|create|alter|drop|grant|revoke|truncate|call|do|set)\b", code, re.IGNORECASE)
