"""SPEC-0018 REQ-1808, REQ-1810, AC-1816 (PLAN-0014 T2, T3): what a country's analysis may be written from — the marks of
the feeds, the page's figures as the page writes them, the news of the feeds marked "yes", and the two refusals that
come before any call to the writer. Stand-in data only."""

from __future__ import annotations

import datetime as dt
import json
import re
from pathlib import Path
from typing import Any

import pytest

from ingest import analysis_facts as A
from ingest import country_news, feeds

RECORD = Path(__file__).parents[1] / "docs/domain/economy-central-asia-caucasus-sources.md"
NOW = dt.datetime(2026, 12, 25, 12, tzinfo=dt.UTC)
STEP_C = {"eurasianet", "rferl", "astanatimes", "kursiv", "cbunews", "azatutyun", "newsam", "apaaz", "bne", "timesca", "kg24"}


# ── the marks (T2) ─────────────────────────────────────────────────────────────────────────────────────────────────
def recorded() -> dict[str, set[str]]:
    """source id → the marks written for it in section 5.1 of the record."""
    section = RECORD.read_text(encoding="utf-8").split("### 5.1")[1].split("### 5.2")[0]
    assert "Terms page read 2026-12-25" in section, "the record says when the terms were read"
    marks: dict[str, set[str]] = {}
    for line in section.splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split(" | ")]
        source, mark = re.search(r"\(`([a-z0-9]+)`\)", cells[0]), re.match(r"\*\*(yes|no)\*\*", cells[-1])
        if source:
            assert mark, f"{source[1]} has no mark"
            marks.setdefault(source[1], set()).add(mark[1])
    return marks


def test_every_feed_has_a_dated_line_in_the_record_and_a_mark() -> None:
    marks = recorded()
    assert STEP_C | set(A.PAGES["georgiaNews"]["sources"]) <= set(marks)
    assert set(feeds.GEORGIA_FEEDS) <= set(marks)
    assert A.WRITER_MAY_READ == {source for source, said in marks.items() if said == {"yes"}} == {"ocmedia"}


def test_the_marks_are_one_list_in_the_country_news_rule() -> None:
    assert A.WRITER_MAY_READ is country_news.WRITER_MAY_READ
    assert "frozenset(" not in Path(A.__file__).read_text(encoding="utf-8").split("NEWS_DAYS")[0]


def test_the_figure_sources_withheld_from_the_writer_are_freds() -> None:
    assert A.PAGES["withheldSources"] == ["fred", "fred-third-party"]


def test_a_feed_without_a_mark_is_no() -> None:
    assert A.may_give_to_writer("ocmedia")
    for source in ("never heard of", "", "OCMEDIA", *STEP_C, "googlenews", "jamnews"):
        assert not A.may_give_to_writer(source), source


# ── the facts (T3) ─────────────────────────────────────────────────────────────────────────────────────────────────
def row(sid: str, day: str, value: float, source: str = "imf", frequency: str = "Monthly", symbol: str = "%") -> A.Stored:
    return A.Stored(sid, f"{sid} short", f"{sid} title", "Percent", symbol, frequency, source, f"Name of {source}",
                    dt.date.fromisoformat(day), value)


def item(source: str, title: str, days_ago: float = 1, region: str = "em", countries: tuple[str, ...] = ("kz",),
         passes: bool | None = True) -> A.Item:
    when = NOW - dt.timedelta(days=days_ago)
    return A.Item(f"https://{source}.test/{abs(hash(title)) % 10**9}", title, source.upper(), source, when, region, countries, passes)


KZ = [
    row("IMFCPIYOYKAZ", "2026-11-01", 9.84), row("WBGDPGROWTHKAZ", "2025-01-01", 6.5, "wbdata", "Annual"),
    row("WBUNEMPKAZ", "2025-01-01", 4.6, "wbdata", "Annual"), row("NBKKZTUSD", "2026-12-25", 1512.345, "nbk", "Daily", ""),
    row("IMFWEOGDPFKAZ", "2026-01-01", 5.9, "imf", "Annual"), row("IMFWEOGDPFKAZ", "2027-01-01", 4.8, "imf", "Annual"),
    row("IMFWEOGDPFKAZ", "2028-01-01", 3.7, "imf", "Annual"),
]
GE = [
    row("NBGPOLICYRATE", "2026-12-17", 8, "nbg", "Per decision"), row("GEOSTATCPIYOY", "2026-11-01", -0.2, "geostat"),
    row("GEOSTATGDPYOY", "2026-07-01", 7.2, "geostat", "Quarterly"), row("NBGGELUSD", "2026-12-25", 2.69123, "nbg", "Daily", ""),
    row("PFGNAV", "2026-12-24", 1e10, "pfg", "Daily", "₾"),
]
US = [row("DFF", "2026-12-23", 3.6, "fred", "Daily"), row("UNRATE", "2026-11-01", 4.4, "fred"),
      row("CPIAUCSL", "2026-11-01", 330.1, "fred"), row("PAYEMS", "2026-11-01", 159000, "fred")]


def build(country: str, rows: list[A.Stored], items: list[A.Item] = []) -> A.Built:  # noqa: B006 — never changed
    return A.build(country, rows, items, NOW)


def test_kazakhstan_holds_its_pages_figures_as_the_page_writes_them() -> None:
    facts = build("kz", KZ).facts
    said = {(f["id"], f["value_text"], f["period_text"], f["frequency"], f["source"], f["forecast"]) for f in facts["figures"]}
    assert said == {
        ("IMFCPIYOYKAZ", "9.8%", "Nov 2026", "monthly", "Name of imf", False),
        ("WBGDPGROWTHKAZ", "6.5%", "2025", "annual", "Name of wbdata", False),
        ("WBUNEMPKAZ", "4.6%", "2025", "annual", "Name of wbdata", False),
        ("NBKKZTUSD", "1,512.35", "Dec 25, 2026", "daily", "Name of nbk", False),
        ("IMFWEOGDPFKAZ:2026", "5.9%", "2026", "annual", "Name of imf", True),
        ("IMFWEOGDPFKAZ:2027", "4.8%", "2027", "annual", "Name of imf", True),
    }


def test_georgias_periods_and_minus_sign_are_the_pages() -> None:
    figures = {f["id"]: (f["value_text"], f["period_text"], f["frequency"]) for f in build("ge", GE).facts["figures"]}
    assert figures == {"NBGPOLICYRATE": ("8.00%", "Dec 17, 2026", "per decision"), "GEOSTATCPIYOY": ("−0.2%", "Nov 2026", "monthly"),
                       "GEOSTATGDPYOY": ("7.2%", "Q3 2026", "quarterly"), "NBGGELUSD": ("2.6912", "Dec 25, 2026", "daily")}


def test_a_rounded_zero_has_no_sign() -> None:
    rows = [row("GEOSTATCPIYOY", "2026-11-01", -0.04, "geostat")]
    assert build("ge", rows).facts["figures"][0]["value_text"] == "0.0%"


def test_only_the_feeds_marked_yes_are_given_and_the_others_are_counted(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(A, "WRITER_MAY_READ", frozenset({"yesfeed"}))
    items = [
        item("yesfeed", "Kazakhstan's base rate stays"), item("nofeed", "Kazakhstan's bonds sell"), item("timesca", "Kazakh banks lend"),
        item("yesfeed", "Kazakhstan's snow", passes=False), item("yesfeed", "Uzbek banks lend", countries=("uz",)),
        item("yesfeed", "Kazakhstan's old loans", days_ago=31), item("yesfeed", "Kazakhstan's AI bank", region="ai"),
    ]
    built = build("kz", KZ, items)
    assert [n["title"] for n in built.facts["news"]] == ["Kazakhstan's base rate stays"]
    assert built.facts["news"][0].keys() == {"id", "title", "outlet", "date_text"}
    assert built.keep["withheld"] == 2
    text = json.dumps(built.facts)
    assert "bonds sell" not in text and "Kazakh banks lend" not in text, "a title that may not be given is nowhere in the facts"


def test_georgias_headlines_are_the_two_topics_of_the_page() -> None:
    def ge(source: str, title: str) -> A.Item:
        return item(source, title, region="georgia", countries=(), passes=None)
    items = [ge("ocmedia", "Georgia's economy grows"), ge("ocmedia", "TBC opens a branch"), ge("ocmedia", "Protest in Tbilisi"),
             ge("netgazeti", "ეროვნული ბანკის გადაწყვეტილება"), ge("netgazeti", "პარლამენტის სხდომა"), ge("1tv", "Georgia's budget")]
    built = build("ge", GE, items)
    assert {n["title"] for n in built.facts["news"]} == {"Georgia's economy grows", "TBC opens a branch"}
    assert built.keep["withheld"] == 1, "Netgazeti's banking headline is on the page and is not given; 1TV is not on the page"


def test_at_most_thirty_of_the_newest() -> None:
    items = [item("ocmedia", f"Bank story {n}", days_ago=n / 10, region="georgia") for n in range(40)]
    news = build("ge", GE, items[::-1]).facts["news"]
    assert [n["title"] for n in news] == [f"Bank story {n}" for n in range(30)]


@pytest.mark.parametrize(("given", "withheld", "note"), [
    (0, 0, A.NOTE_NONE_STORED), (0, 2, A.NOTE_NONE_USED), (2, 0, A.NOTE_FEW_STORED), (2, 1, A.NOTE_FEW_USED), (3, 5, None),
])
def test_the_sentence_about_the_news_is_the_true_one(given: int, withheld: int, note: str | None) -> None:
    items = [item("ocmedia", f"Bank {n}", region="georgia") for n in range(given)]
    items += [item("jamnews", f"Loan {n}", region="georgia") for n in range(withheld)]
    assert build("ge", GE, items).facts["news_note"] == note


def test_the_united_states_has_no_news_by_design() -> None:
    # today every figure of it is withheld (the test below); this is the day the owner says "FRED yes"
    built = A.build("us", US, [item("ocmedia", "US bank news", region="global")], NOW, withheld=frozenset())
    assert built.refused is None
    assert built.facts["news"] == [] and built.facts["news_note"] == A.NOTE_NO_COUNTRY_NEWS
    assert {f["id"] for f in built.facts["figures"]} == {"DFF", "UNRATE"}, "never the raw index or payrolls level"


def test_no_call_when_no_figure_may_be_given() -> None:
    built = build("us", US)
    assert built.refused == "no figure may be given to the writer"
    assert built.facts == {} and built.keep == {}


def test_a_source_can_be_withheld_figure_by_figure() -> None:
    built = A.build("kz", KZ, [], NOW, withheld=frozenset({"imf"}))
    assert {f["id"] for f in built.facts["figures"]} == {"WBGDPGROWTHKAZ", "WBUNEMPKAZ", "NBKKZTUSD"}


@pytest.mark.parametrize(("newest", "refused"), [("2025-05-24", True), ("2025-06-25", False), ("2025-06-24", True)])
def test_no_call_when_the_newest_key_figure_is_older_than_18_months(newest: str, refused: bool) -> None:
    # unemployment is new, but it is no key figure
    rows = [row("IMFCPIYOYKAZ", newest, 9.8), row("WBUNEMPKAZ", "2026-12-01", 4.6)]
    assert (build("kz", rows).refused == "the newest key figure is older than 18 months") is refused


def test_nothing_stored_is_refused_and_an_unknown_country_is_an_error() -> None:
    assert build("kz", []).refused == "no figure may be given to the writer"
    with pytest.raises(KeyError):
        build("xx", KZ)


def test_what_is_kept_from_the_writer_and_every_source_of_what_is_given() -> None:
    built = build("ge", GE, [item("ocmedia", "Georgia's banks lend", region="georgia")])
    news_id = built.facts["news"][0]["id"]
    assert built.keep["items"][news_id]["link"].startswith("https://ocmedia.test/")
    assert "https://" not in json.dumps(built.facts), "the writer gets no address"
    assert built.keep["figures"]["NBGGELUSD"] == {"series": "NBGGELUSD", "period": "2026-12-25", "value": 2.69123, "source": "nbg"}
    assert built.keep["sources"] == ["geostat", "nbg", "ocmedia"]


# ── the run ────────────────────────────────────────────────────────────────────────────────────────────────────────
class Conn:
    """Answers the two reads and remembers them."""

    def __init__(self, rows: list[A.Stored], items: list[A.Item]) -> None:
        self.answers, self.asked = {A.SQL_FIGURES: rows, A.SQL_NEWS: items}, []

    def execute(self, sql: str, params: tuple[Any, ...]) -> Conn:
        self.asked.append((sql, params))
        self.answer = [tuple(vars(r).values()) for r in self.answers[sql]]
        return self

    def fetchall(self) -> list[tuple[Any, ...]]:
        return self.answer


def test_the_reads_ask_for_the_pages_series_and_the_pages_news() -> None:
    conn = Conn(GE, [item("ocmedia", "Georgia's banks lend", region="georgia")])
    rows, items = A.read(conn, "ge", NOW)
    assert (rows, len(items)) == (GE, 1)
    (_, figures), (_, news) = conn.asked
    assert set(figures[0]) == {"NBGPOLICYRATE", "GEOSTATCPIYOY", "GEOSTATGDPYOY", "GEOSTATUNEMP", "NBGGELUSD", "NBGGELEUR"}
    assert news == ("georgia", NOW - dt.timedelta(days=30))
    conn = Conn(US, [])
    assert A.read(conn, "us", NOW)[1] == [] and len(conn.asked) == 1, "no read of news for a page without any"


def test_the_log_holds_counts_only(tmp_path: Path, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(A, "_from_database", lambda country, now: A.build(country, GE, [item("ocmedia", "SECRETWORD bank", region="georgia")], NOW))
    files = [str(tmp_path / name) for name in ("facts.json", "keep.json")]
    assert A.main(["ge", *files]) == 0
    out = capsys.readouterr().out
    assert out == "facts: 4 figures, 1 headlines given, 0 not given\n"
    assert json.loads(Path(files[0]).read_text(encoding="utf-8"))["country"]["name"] == "Georgia"
    monkeypatch.setattr(A, "_from_database", lambda country, now: A.build(country, US, [], NOW))
    assert A.main(["us", str(tmp_path / "f2.json"), str(tmp_path / "k2.json")]) == 1
    assert capsys.readouterr().out == "stopped before the writer: no figure may be given to the writer\n"
    assert not (tmp_path / "f2.json").exists()
    assert A.main(["../kz", *files]) == 2


# The second security review of pull request #251, S2: the log is public, and an error's own words can be a headline,
# the database's address or a row. Whatever fails, one fixed sentence and the kind of the error — as the guard's `main`.
FAULT_MARKER = "ZEBRAMARKER"


def test_a_fault_prints_its_kind_and_one_fixed_sentence_only(
        tmp_path: Path, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch) -> None:
    def broken(*_: Any, **__: Any) -> Any:
        raise KeyError(f"postgresql://user:{FAULT_MARKER}@host/db")

    monkeypatch.setattr(A, "_from_database", broken)
    files = [str(tmp_path / name) for name in ("facts.json", "keep.json")]
    assert A.main(["kz", *files]) == 1
    seen = capsys.readouterr()
    assert seen.out.strip() == "analysis facts: stopped by a fault (KeyError); nothing more is printed"
    assert FAULT_MARKER not in seen.out + seen.err and "Traceback" not in seen.out + seen.err
    assert not Path(files[0]).exists() and not Path(files[1]).exists()


def test_a_file_that_cannot_be_written_prints_its_kind_only(
        tmp_path: Path, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(A, "_from_database", lambda country, now: A.build(country, GE, [], NOW))
    assert A.main(["ge", str(tmp_path / FAULT_MARKER / "facts.json"), str(tmp_path / "keep.json")]) == 1
    seen = capsys.readouterr()
    assert "(FileNotFoundError)" in seen.out and FAULT_MARKER not in seen.out + seen.err


def test_run_as_a_program_a_fault_leaves_no_traceback(tmp_path: Path) -> None:
    import os
    import subprocess
    import sys

    env = {k: v for k, v in os.environ.items() if k != "INGEST_DATABASE_URL"}  # so the read fails before any connection
    done = subprocess.run([sys.executable, "-m", "ingest.analysis_facts", "kz", str(tmp_path / "f.json"), str(tmp_path / "k.json")],
                          capture_output=True, text=True, cwd=Path(__file__).resolve().parents[1], env=env, check=False)
    assert done.returncode == 1 and "stopped by a fault (KeyError)" in done.stdout
    assert "INGEST_DATABASE_URL" not in done.stdout + done.stderr and "Traceback" not in done.stdout + done.stderr
