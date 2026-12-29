"""SPEC-0018 REQ-1808, REQ-1810, AC-1816 (PLAN-0014 T2, T3): what a country's analysis may be written from — the marks of
the feeds, the page's figures as the page writes them, the news of the feeds marked "yes", and the two refusals that
come before any call to the writer. Stand-in data only."""

from __future__ import annotations

import datetime as dt
import json
import re
from dataclasses import replace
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
FREDS = [row("DFF", "2026-12-23", 3.6, "fred", "Daily"), row("UNRATE", "2026-11-01", 4.4, "fred"),
         row("CPIAUCSL", "2026-11-01", 330.1, "fred"), row("PAYEMS", "2026-11-01", 159000, "fred")]
US = [row("IMFCPIYOYUSA", "2026-11-01", 3.677), row("FRBFEDFUNDS", "2026-12-24", 3.64, "frbdata", "Daily"),
      row("WBGDPGROWTHUSA", "2025-01-01", 2.1, "wbdata", "Annual"), row("WBUNEMPUSA", "2025-01-01", 4.198, "wbdata", "Annual"),
      row("IMFWEOGDPFUSA", "2026-01-01", 2.2, "imf", "Annual")]


def fed(title: str, days_ago: float = 1, source: str = "fed", host: str = "www.federalreserve.gov") -> A.Item:
    return A.Item(f"https://{host}/{abs(hash(title)) % 10**9}", title, "Federal Reserve", source,
                  NOW - dt.timedelta(days=days_ago), "global", None, None)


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


def test_the_united_states_gets_other_publishers_figures_each_with_the_name_to_say() -> None:
    built = build("us", [*FREDS, *US])
    said = {f["id"]: (f["value_text"], f["period_text"], f.get("say_source")) for f in built.facts["figures"]}
    assert said == {"FRBFEDFUNDS": ("3.64%", "Dec 24, 2026", "Federal Reserve"), "IMFCPIYOYUSA": ("3.7%", "Nov 2026", "IMF"),
                    "WBGDPGROWTHUSA": ("2.1%", "2025", "World Bank"), "WBUNEMPUSA": ("4.2%", "2025", "World Bank"),
                    "IMFWEOGDPFUSA:2026": ("2.2%", "2026", None)}, "nothing of FRED's"
    assert built.facts["news_note"] == A.NOTE_NONE_STORED
    assert not any("say_source" in f for f in build("kz", KZ).facts["figures"]), "the pages with figures of their own are as before"


def registry(id_: str) -> str:
    """The series' source, as the migrations have it."""
    for path in sorted((Path(__file__).parents[1] / "supabase/migrations").glob("*.sql")):
        if m := re.search(rf"\('{id_}', '(\w+)'", path.read_text(encoding="utf-8")):
            return m[1]
    raise AssertionError(id_)


@pytest.mark.parametrize(("country", "said"), [
    ("ea", {"ECBDEPOSITRATE": "ECB", "IMFCPIYOYEMU": "IMF", "WBGDPGROWTHEMU": "World Bank", "ECBUNEMPEA": "ECB"}),
    ("gb", {"IMFCPIYOYGBR": "IMF", "WBGDPGROWTHGBR": "World Bank", "WBUNEMPGBR": "World Bank"}),
    ("jp", {"IMFCPIYOYJPN": "IMF", "WBGDPGROWTHJPN": "World Bank", "WBUNEMPJPN": "World Bank"}),
])
def test_the_three_other_large_economies_get_figures_outside_fred_each_with_its_publisher(country: str, said: dict[str, str]) -> None:
    page, sources = A.COUNTRIES[country], {"IMF": "imf", "World Bank": "wbdata", "ECB": "ecbdata"}
    assert {f["id"]: f["from"] for f in page["figures"]} == said
    assert {id_: registry(id_) for id_ in said} == {id_: sources[name] for id_, name in said.items()}, "the name said is the source's"
    assert {registry(f["id"]) for f in page["forecasts"]} == {"imf"}
    freds = [row(id_, "2026-11-01", 2.0, source="fred") for id_ in page["notGiven"]]
    rows = [*freds, *(row(id_, "2026-11-01", 2.0, source=registry(id_)) for id_ in said)]
    built = build(country, rows)
    assert {f["id"]: f["say_source"] for f in built.facts["figures"]} == said, "nothing of FRED's"
    assert build(country, freds).refused == A.REFUSED_NO_FIGURE


def test_the_news_of_the_three_are_of_authorities_whose_terms_allow_it() -> None:
    ecb = [replace(item(s, t, region="global"), link=f"https://{h}/{n}") for n, (s, t, h) in enumerate([
        ("ecb", "Monetary policy decisions", "www.ecb.europa.eu"), ("ecb", "ECB selects design for new euro banknotes", "www.ecb.europa.eu"),
        ("ecb", "ECB adopts opinions on appointment of its future President and two Executive Board members", "www.ecb.europa.eu"),
        ("eba", "EU/EEA banks maintain strong profitability as lending growth continues at pace", "www.eba.europa.eu"),
        ("srb", "Bank capital in resolution", "www.srb.europa.eu"), ("fed", "Federal Reserve issues FOMC statement", "www.federalreserve.gov")])]
    rows = [row("IMFCPIYOYEMU", "2026-11-01", 2.1, source="imf")]
    assert {n["title"] for n in build("ea", rows, ecb).facts["news"]} == {
        "Monetary policy decisions", "EU/EEA banks maintain strong profitability as lending growth continues at pace"}
    boe = [replace(item("boe", "Monetary policy summary and minutes", region="global"), link="https://www.bankofengland.co.uk/1")]
    british = build("gb", [row("IMFCPIYOYGBR", "2026-11-01", 3.4, source="imf")], boe)
    assert british.facts["news"] == [] and british.facts["news_note"] == A.NOTE_NONE_USED and british.keep["withheld"] == 1
    japanese = build("jp", [row("IMFCPIYOYJPN", "2026-11-01", 2.9, source="imf")], [*ecb, *boe])
    assert japanese.facts["news"] == [] and japanese.facts["news_note"] == A.NOTE_NONE_STORED


# titles of the Federal Reserve's public feed, read on 2026-12-28
GIVEN = ["Federal Reserve issues FOMC statement", "Minutes of the Federal Open Market Committee, October 27-28, 2026",
         "Agencies issue final rules to modernize the regulatory capital framework and maintain the strength of the banking system",
         "Minutes of the Board's discount rate meetings on October 19 and October 28, 2026"]
NOT_GIVEN = ["Federal Reserve Board issues enforcement action with former employee of Heritage State Bank",
             "Federal Reserve Board announces termination of enforcement action with Peoples-Marion Bancorp, Inc. and The Peoples Bank",
             "Federal Reserve Board announces approval of application by First Bancorp",
             "Federal Reserve announces College Fed Challenge winners",
             "Federal Reserve Board announces reappointment of Reserve Bank presidents",
             "Federal Reserve announces revised tentative schedule of Federal Open Market Committee meetings in 2027"]


def test_the_united_states_news_are_the_federal_reserves_releases_that_matter() -> None:
    items = [fed(t) for t in [*GIVEN, *NOT_GIVEN]]
    items += [fed("Bank capital rules", days_ago=31), fed("Bank capital in Europe", source="ecb"), item("ocmedia", "US bank news", region="global")]
    built = build("us", US, items)
    assert {n["title"] for n in built.facts["news"]} == set(GIVEN)
    assert built.facts["news_note"] is None and built.keep["withheld"] == 0


def test_an_authoritys_release_is_given_only_under_its_own_terms(monkeypatch: pytest.MonkeyPatch) -> None:
    built = build("us", US, [fed(GIVEN[0], host="www.federalreserve.gov.evil.test")])
    assert built.facts["news"] == [] and built.keep["withheld"] == 1, "another site's terms were not read"
    monkeypatch.setitem(A.COUNTRIES["us"], "newsSources", ["boe"])
    built = build("us", US, [fed("Bank capital", source="boe", host="www.bankofengland.co.uk")])
    assert built.facts["news"] == [] and built.facts["news_note"] == A.NOTE_NONE_USED, "the Bank of England's mark is no"


def test_no_call_when_no_figure_may_be_given() -> None:
    built = build("us", FREDS)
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
        self.answers, self.asked = {A.SQL_FIGURES: rows, A.SQL_NEWS: items, A.SQL_OFFICIAL: items}, []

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
    assert A.read(conn, "us", NOW)[1] == []
    assert not {"DFF", "UNRATE", "CPIAUCSL", "PAYEMS"} & set(conn.asked[0][1][0]), "FRED's are not even read"
    assert conn.asked[1] == (A.SQL_OFFICIAL, (["fed"], NOW - dt.timedelta(days=30)))


def test_the_log_holds_counts_only(tmp_path: Path, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(A, "_from_database", lambda country, now: A.build(country, GE, [item("ocmedia", "SECRETWORD bank", region="georgia")], NOW))
    files = [str(tmp_path / name) for name in ("facts.json", "keep.json")]
    assert A.main(["ge", *files]) == 0
    out = capsys.readouterr().out
    assert out == "facts: 4 figures, 1 headlines given, 0 not given\n"
    assert json.loads(Path(files[0]).read_text(encoding="utf-8"))["country"]["name"] == "Georgia"
    monkeypatch.setattr(A, "_from_database", lambda country, now: A.build(country, FREDS, [], NOW))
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
