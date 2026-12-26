"""SPEC-0018 REQ-1804, REQ-1805 (AC-1805, AC-1806); PLAN-0010 T1 and T3: the Emerging Markets figures' readers, on answers
recorded once from the real addresses on 2026-12-25 (tests/fixtures/economy/; docs/domain/economy-central-asia-caucasus-
sources.md, "Re-checked for PLAN-0010"). A bank's file keeps its shape and its US-dollar entry of that one day only."""

from __future__ import annotations

import datetime as dt
import json
import re
import time
from collections.abc import Callable
from decimal import Decimal
from pathlib import Path

import httpx
import pytest

from ingest import economy
from ingest.fred import ParsedSeries
from ingest.job import SourceError

FIXTURES = Path(__file__).parent / "fixtures" / "economy"
MIGRATION = Path(__file__).parents[1] / "supabase" / "migrations" / "20261225000400_spec0018_emerging_markets_figures.sql"
COUNTRIES = ("KAZ", "UZB", "KGZ", "ARM", "AZE")


@pytest.mark.parametrize(
    ("name", "holds"),
    [
        ("imf_cpi.xml", [f'COUNTRY="{c}"' for c in COUNTRIES]),
        ("imf_weo.xml", [f'COUNTRY="{c}"' for c in COUNTRIES] + ["LATEST_ACTUAL_ANNUAL_DATA"]),
        ("wb_gdp.json", [f'"countryiso3code":"{c}"' for c in COUNTRIES] + ["NY.GDP.MKTP.KD.ZG"]),
        ("wb_unemp.json", [f'"countryiso3code":"{c}"' for c in COUNTRIES] + ["SL.UEM.TOTL.ZS"]),
        ("nbk.xml", ["<title>USD</title>"]),
        ("cbu.json", ['"Ccy":"USD"']),
        ("nbkr.xml", ['ISOCode="USD"']),
        ("cbar.xml", ['Code="USD"']),
    ],
)
def test_the_recorded_answers_are_there(name: str, holds: list[str]) -> None:
    text = (FIXTURES / name).read_bytes().decode("windows-1251" if name == "nbkr.xml" else "utf-8")
    for part in holds:
        assert part in text, f"{name} lacks {part}"


@pytest.mark.parametrize(("name", "entry"), [("nbk.xml", "<item>"), ("cbu.json", '"Ccy"'), ("nbkr.xml", "<Currency "), ("cbar.xml", "<Valute ")])
def test_a_banks_file_holds_one_entry_only(name: str, entry: str) -> None:
    """The repository is public and four banks' terms were not found (PLAN-0010 §9, answer 4)."""
    assert (FIXTURES / name).read_bytes().count(entry.encode()) == 1


# ── the readers (PLAN-0010 T3) ──────────────────────────────────────────────────────────────────────────────────────
def body(name: str) -> bytes:
    return (FIXTURES / name).read_bytes()


def values(series: ParsedSeries) -> dict[str, str]:
    return {o.date.isoformat(): str(o.value) for o in series.observations}


def test_imf_inflation_is_the_year_on_year_series_by_month() -> None:
    got = economy.parse_imf_cpi(body("imf_cpi.xml"))
    assert set(got) == set(COUNTRIES)
    assert values(got["KAZ"])["2026-11-01"] == "9.237875" and len(got["KAZ"].observations) == 11
    assert list(values(got["KGZ"]))[-1] == "2026-06-01" and values(got["KGZ"])["2026-06-01"] == "10.977246"


def test_world_bank_growth_and_unemployment() -> None:
    growth = economy.parse_world_bank(body("wb_gdp.json"), economy.GDP_GROWTH)
    assert {iso: values(s)["2025-01-01"] for iso, s in growth.items()} == {
        "KAZ": "6.5", "UZB": "7.831776", "KGZ": "11.09602", "ARM": "7.1", "AZE": "1.449856"}
    jobless = economy.parse_world_bank(body("wb_unemp.json"), economy.UNEMPLOYMENT)
    assert {iso: values(s)["2025-01-01"] for iso, s in jobless.items()} == {
        "KAZ": "4.771", "UZB": "4.622", "KGZ": "3.526", "ARM": "12.871", "AZE": "5.457"}


def test_a_missing_year_is_skipped_never_stored_as_zero() -> None:
    page = json.loads(body("wb_gdp.json"))
    for rec in page[1]:
        if rec["date"] == "2025":
            rec["value"] = None
    got = economy.parse_world_bank(json.dumps(page).encode(), economy.GDP_GROWTH)
    assert all(list(values(s))[-1] == "2024-01-01" for s in got.values())


def test_actual_or_forecast() -> None:
    """AC-1806: every year after LATEST_ACTUAL_ANNUAL_DATA is a forecast, none at or before it."""
    got = economy.parse_imf_weo(body("imf_weo.xml"))
    flags = {"NGDP_RPCH": dict(KAZ=2024, UZB=2025, KGZ=2025, ARM=2025, AZE=2024),
             "PCPIPCH": dict(KAZ=2024, UZB=2025, KGZ=2025, ARM=2025, AZE=2025)}
    assert set(got) == {(i, c) for i in flags for c in COUNTRIES}
    for (indicator, iso), series in got.items():
        assert [o.date.year for o in series.observations] == list(range(flags[indicator][iso] + 1, 2032)), (indicator, iso)
    assert values(got[("NGDP_RPCH", "KAZ")])["2027-01-01"] == "4.882177"


@pytest.mark.parametrize(
    ("parse", "name", "day", "rate"),
    [
        (economy.parse_nbk, "nbk.xml", "2026-12-25", "459.23"),
        (economy.parse_cbu, "cbu.json", "2026-12-25", "12106.23"),
        (economy.parse_nbkr, "nbkr.xml", "2026-12-26", "87.45"),  # the Kyrgyz decimal comma, and the next day's date
        (economy.parse_cbar, "cbar.xml", "2026-12-25", "1.7"),
    ],
    ids=["Kazakhstan", "Uzbekistan", "the Kyrgyz decimal comma", "Azerbaijan"],
)
def test_a_banks_dollar_rate(parse: Callable[[bytes], ParsedSeries], name: str, day: str, rate: str) -> None:
    assert values(parse(body(name))) == {day: rate}


def test_a_rate_for_a_hundred_dollars_is_divided() -> None:
    assert values(economy.parse_nbk(body("nbk.xml").replace(b"<quant>1<", b"<quant>100<"))) == {"2026-12-25": "4.5923"}


READERS: dict[str, tuple[str, Callable[[bytes], object]]] = {
    "cpi": ("imf_cpi.xml", economy.parse_imf_cpi),
    "weo": ("imf_weo.xml", economy.parse_imf_weo),
    "gdp": ("wb_gdp.json", lambda b: economy.parse_world_bank(b, economy.GDP_GROWTH)),
    "nbk": ("nbk.xml", economy.parse_nbk),
    "cbu": ("cbu.json", economy.parse_cbu),
    "nbkr": ("nbkr.xml", economy.parse_nbkr),
    "cbar": ("cbar.xml", economy.parse_cbar),
}


@pytest.mark.parametrize("which", READERS)
@pytest.mark.parametrize("garbage", [b"", b"<html><body>Service unavailable</body></html>", b"{}", b"[]", b"\xff\xfe\x00"])
def test_garbage_is_refused(which: str, garbage: bytes) -> None:
    with pytest.raises(economy.EconomyParseError):
        READERS[which][1](garbage)


@pytest.mark.parametrize(
    ("which", "old", "new", "why"),
    [
        ("cpi", b'COUNTRY="ARM"', b'COUNTRY="XXX"', "IMF CPI ARM: no values"),
        ("cpi", b'"9.237875288683603"', b'"n/a"', "not a number"),
        ("cpi", b'"2026-M11"', b'"2026-11"', "another form"),
        ("weo", b'LATEST_ACTUAL_ANNUAL_DATA="2024"', b'X="2024"', "which years are actual"),
        ("weo", b'"4.882177"', b'"48821"', "plausible"),
        ("gdp", b'"countryiso3code":"KAZ"', b'"countryiso3code":"XXX"', "another country"),
        ("gdp", b'"pages":1', b'"pages":2', "more than one page"),
        ("gdp", b"NY.GDP.MKTP.KD.ZG", b"FP.CPI.TOTL.ZG", "another indicator"),
        ("nbk", b"459.23", b"0", "not positive"),
        ("nbk", b"<title>USD</title>", b"<title>EUR</title>", "0 US-dollar entries"),
        ("cbu", b"12106.23", b"-1", "not positive"),
        ("cbu", b"25.12.2026", b"2026/12/25", "no date"),
        ("nbkr", b"87,4500", b"87.4500", "decimal comma"),
        ("cbar", b"<Value>1.7</Value>", b"", "not a number"),
        ("cbar", b"<Value>1.7</Value>", b"<Value>1E+99</Value>", "implausible"),
        ("cpi", b'"2026-M11"', b'"0000-M11"', "another form"),
        ("cpi", b'"2026-M11"', b'"2026-M10"', "a period appears twice"),
        ("gdp", b'"countryiso3code":"KAZ"', b'"countryiso3code":["KAZ"]', "another country"),
    ],
)
def test_a_changed_answer_is_refused(which: str, old: bytes, new: bytes, why: str) -> None:
    name, parse = READERS[which]
    assert old in body(name), "the case changes something"
    with pytest.raises(economy.EconomyParseError, match=why):
        parse(body(name).replace(old, new))


def test_unemployment_outside_0_to_100_is_refused() -> None:
    for wrong in (-0.1, 100.1):
        page = json.loads(body("wb_unemp.json"))
        next(rec for rec in page[1] if rec["value"] is not None)["value"] = wrong
        with pytest.raises(economy.EconomyParseError, match="a value that is not a rate"):
            economy.parse_world_bank(json.dumps(page).encode(), economy.UNEMPLOYMENT)


def test_a_repeated_year_is_refused() -> None:
    page = json.loads(body("wb_gdp.json"))
    page[1].append(next(rec for rec in page[1] if rec["value"] is not None))
    with pytest.raises(economy.EconomyParseError, match="a period appears twice"):
        economy.parse_world_bank(json.dumps(page).encode(), economy.GDP_GROWTH)


def _element(text: bytes, start: bytes) -> bytes:
    """The first element that begins with `start`, to its own end tag or "/>"."""
    at, name = text.index(start), start.split()[0].lstrip(b"<")
    head = text.index(b">", at) + 1
    return text[at:head] if text[head - 2:head] == b"/>" else text[at:text.index(b"</" + name + b">", at) + len(name) + 3]


def test_a_repeated_series_is_refused() -> None:
    text = body("imf_weo.xml")
    series = _element(text, b"<Series ")
    with pytest.raises(economy.EconomyParseError, match="a series appears twice"):
        economy.parse_imf_weo(text.replace(series, series + series, 1))


def test_two_latest_actual_years_are_refused() -> None:
    text = body("imf_weo.xml")
    group = next(g for g in re.findall(rb"<Group [^>]*>", text) if b"LATEST_ACTUAL_ANNUAL_DATA" in g and b"COUNTRY=" in g)
    whole = _element(text, group)
    other = re.sub(rb'LATEST_ACTUAL_ANNUAL_DATA="\d{4}"', b'LATEST_ACTUAL_ANNUAL_DATA="2020"', whole)
    with pytest.raises(economy.EconomyParseError, match="two latest actual years"):
        economy.parse_imf_weo(text.replace(whole, whole + other, 1))


def test_two_dollar_entries_are_refused() -> None:
    text = body("nbkr.xml")
    start, end = text.index(b"<Currency "), text.index(b"</CurrencyRates>")
    with pytest.raises(economy.EconomyParseError, match="2 US-dollar entries"):
        economy.parse_nbkr(text[:end] + text[start:end] + text[end:])


# ── the dram: the US-dollar row of the Central Bank of Armenia's home page (D-144; PLAN-0010 deviations, 2026-12-26) ──
ARMENIA_MIGRATION = MIGRATION.with_name("20261226002300_spec0018_armenia_rate.sql")


def test_armenias_recorded_page_holds_one_dollar_row_and_its_date() -> None:
    """A trimmed copy of https://www.cba.am/en/ as it answered on 2026-12-26: the public repository keeps one row."""
    text = body("cba.html").decode("utf-8")
    assert text.count('<tr class="news__table-row">') == 1 and ">USD</td>" in text and "Updated at: 25.12.2026" in text


def test_armenias_dollar_rate() -> None:
    assert values(economy.parse_cba(body("cba.html"))) == {"2026-12-25": "357.13"}
    for_a_hundred = body("cba.html").replace(b'tr">1</td>', b'tr">100</td>')
    assert values(economy.parse_cba(for_a_hundred)) == {"2026-12-25": "3.5713"}


@pytest.mark.parametrize("garbage", [b"", b"<html><body>Service unavailable</body></html>", b"{}", b"\xff\xfe\x00"])
def test_armenias_page_as_garbage_is_refused(garbage: bytes) -> None:
    with pytest.raises(economy.EconomyParseError):
        economy.parse_cba(garbage)


_USD_ROW = re.compile(rb'<tr class="news__table-row">.*?</tr>', re.S)


@pytest.mark.parametrize(
    ("old", "new", "why"),
    [
        (b">Exchange Rates</h2>", b">Rates</h2>", "the heading"),
        (b'<h2 class="news__right-title', b'<h2 class="other', "the heading"),
        (b">USD</td>", b">EUR</td>", "0 US-dollar entries"),
        (b">357.13</td>", b">357,13</td>", "expected form"),
        (b">357.13</td>", b">357 13</td>", "expected form"),
        (b">357.13</td>", b">n/a</td>", "expected form"),
        (b">357.13</td>", b">0</td>", "not positive"),
        (b'news__table-cell news__table-cell--value font-medium fs24 tr">357.13', b'news__table-cell font-medium fs24 tr">357.13', "expected form"),
        (b"Updated at: 25.12.2026", b"Updated at: 2026-12-25", "no date"),
        (b"Updated at: 25.12.2026", b"25.12.2026", "the date"),
        (b'<span class="news__exchange-date', b'<span class="other', "the date"),
    ],
)
def test_armenias_changed_page_is_refused(old: bytes, new: bytes, why: str) -> None:
    assert old in body("cba.html"), "the case changes something"
    with pytest.raises(economy.EconomyParseError, match=why) as refused:
        economy.parse_cba(body("cba.html").replace(old, new))
    assert "357" not in str(refused.value), "the log does not quote the page"


def test_armenias_page_with_two_dollar_rows_two_boxes_or_two_dates_is_refused() -> None:
    page = body("cba.html")
    row = _USD_ROW.search(page).group(0)  # type: ignore[union-attr]
    with pytest.raises(economy.EconomyParseError, match="2 US-dollar entries"):
        economy.parse_cba(page.replace(row, row + row.replace(b"357.13", b"35.71")))
    heading = b'<h2 class="news__right-title font-medium fs24">Exchange Rates</h2>'
    with pytest.raises(economy.EconomyParseError, match="the heading"):
        economy.parse_cba(page.replace(heading, heading + heading))
    date = b'<span class="news__exchange-date fs14 font-light">Updated at: 25.12.2026</span>'
    with pytest.raises(economy.EconomyParseError, match="the date"):
        economy.parse_cba(page.replace(date, date + date.replace(b"25.12", b"24.12")))


def test_a_dollar_row_outside_the_rates_box_is_not_read() -> None:
    """The same cells before the heading or after the box's date are another table: only the box's own row counts."""
    page = body("cba.html")
    row = _USD_ROW.search(page).group(0)  # type: ignore[union-attr]
    other = b"<table>" + row.replace(b"357.13", b"35.71") + b"</table>"
    assert values(economy.parse_cba(page.replace(b"<body>", b"<body>" + other))) == {"2026-12-25": "357.13"}
    assert values(economy.parse_cba(page.replace(b"</body>", other + b"</body>"))) == {"2026-12-25": "357.13"}


def test_armenias_rate_in_a_run_is_held_like_the_other_banks() -> None:
    assert values(ask_bank("CBAAMDUSD", body("cba.html"))) == {"2026-12-25": "357.13"}
    assert economy.Economy.span("CBAAMDUSD", NOW)[1] == dt.date(2026, 12, 26), "at 22:30 UTC it is the next day in Yerevan"
    for written in (b"35713", b"3571.3", b"35.713"):
        with pytest.raises(economy.EconomyParseError, match="refused: implausible rate"):
            ask_bank("CBAAMDUSD", body("cba.html").replace(b"357.13", written))
    with pytest.raises(economy.EconomyParseError, match="refused: implausible rate"):
        ask_bank("CBAAMDUSD", body("cba.html"), {"CBAAMDUSD": Decimal("270")})
    with pytest.raises(economy.EconomyParseError, match="more than 30 days old"):
        ask_bank("CBAAMDUSD", body("cba.html").replace(b"25.12.2026", b"25.10.2026"))


def test_armenias_page_is_asked_once_for_the_dram_and_the_policy_rate() -> None:
    """One request a day to the bank's home page serves both of its series; a failure is kept for both too."""
    asked: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(str(request.url))
        return httpx.Response(200, content=body("cba.html"))

    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        run = economy.Economy(client)
        assert values(run.fetch_for("CBAAMDUSD")(*run.span("CBAAMDUSD", NOW))) == {"2026-12-25": "357.13"}
        assert values(run.fetch_for("CBAPOLICYRATE")(*run.span("CBAPOLICYRATE", NOW))) == {"2026-12-26": "7.25"}
    assert asked == ["https://www.cba.am/en/"]
    with httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(503))) as client:
        run = economy.Economy(client)
        for sid in ("CBAAMDUSD", "CBAPOLICYRATE"):
            with pytest.raises(SourceError, match="www.cba.am answered HTTP 503"):
                run.fetch_for(sid)(*run.span(sid, NOW))


def test_armenias_registry_rows_match_the_reader() -> None:
    sql = ARMENIA_MIGRATION.read_text(encoding="utf-8")
    assert re.findall(r"^  \('([a-z]+)', '([^']+)', '([^']+)', (true|false),", sql, re.M) == [
        ("cba", economy.SOURCES["cba"], "https://www.cba.am/en/terms-of-use/", "false")]
    assert re.findall(r"^  \('([A-Z]+)', '([a-z]+)', ", sql, re.M) == [("CBAAMDUSD", "cba")]
    assert "'Armenian dram per US dollar', '', 'Daily', 'none', 3," in sql and f"'{economy.CBA_RATES}'" in sql
    assert "CBAAMDUSD" in economy._RATE_OFFSETS and "CBAAMDUSD" in economy._RATE_SEEN
    lowered = re.sub(r"--.*", "", sql).lower()
    assert not re.search(r"\b(update|delete|drop|alter|grant|revoke|truncate|create)\b", lowered), "inserts only"


def test_the_registry_row_of_each_series_carries_the_answers_unit_and_frequency() -> None:
    """The migration's rows against the answers: a percentage is '%', a rate names its currency; a month is Monthly."""
    sql = MIGRATION.read_text(encoding="utf-8")
    rows = dict(re.findall(r"^  \('([A-Z]+)', '[a-z]+', .*\n.*\n   ('.*)$", sql, re.M))
    assert len(rows) == 29
    for sid, units in rows.items():
        if sid in economy._RATE_OFFSETS:
            assert "per US dollar', '', 'Daily'" in units, sid
        else:
            assert "Percent" in units and f"'%', '{'Monthly' if sid.startswith('IMFCPIYOY') else 'Annual'}'" in units, sid


def test_every_registry_series_has_a_reader_and_none_is_a_policy_rate() -> None:
    sql = MIGRATION.read_text(encoding="utf-8")
    ids = re.findall(r"^  \('([A-Z]+)', '(?:imf|wbdata|nbk|cbu|nbkr|cbar)', ", sql, re.M)
    assert len(ids) == 29 and "policy" not in sql.split("insert into core.series")[1].lower()
    with httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(500))) as client:
        for sid in ids:
            with pytest.raises(SourceError, match="answered HTTP 500"):  # it asked its source: it has a reader
                economy.Economy(client).fetch_for(sid)(dt.date(2016, 1, 1), dt.date(2026, 12, 25))


# ── one run's fetcher ───────────────────────────────────────────────────────────────────────────────────────────────
NOW = dt.datetime(2026, 12, 25, 22, 30, tzinfo=dt.timezone.utc)


def test_the_dates_a_run_may_store() -> None:
    """At 22:30 UTC the banks' files already carry the next day's date, which is today there."""
    assert economy.Economy.span("NBKRKGSUSD", NOW)[1] == dt.date(2026, 12, 26)
    assert economy.Economy.span("NBKRKGSUSD", NOW.replace(hour=12))[1] == dt.date(2026, 12, 25)
    assert economy.Economy.span("WBGDPGROWTHKAZ", NOW) == (dt.date(2015, 11, 25), dt.date(2026, 12, 25))
    assert economy.Economy.span("IMFWEOGDPFKAZ", NOW)[1].year == 2036


def test_an_answer_that_never_ends_is_left_at_the_deadline_and_the_host_is_not_asked_again() -> None:
    asked: list[str] = []

    def hangs(request: httpx.Request) -> httpx.Response:
        asked.append(request.url.host)
        time.sleep(5)
        return httpx.Response(200)

    with httpx.Client(transport=httpx.MockTransport(hangs)) as client:
        run = economy.Economy(client, seconds=0.2)
        began = time.monotonic()
        with pytest.raises(SourceError, match="no answer within"):
            run.fetch_for("IMFCPIYOYKAZ")(*run.span("IMFCPIYOYKAZ", NOW))
        with pytest.raises(SourceError, match="skipped, an earlier request to api.imf.org could not connect"):
            run.fetch_for("IMFWEOGDPFKAZ")(*run.span("IMFWEOGDPFKAZ", NOW))
        assert time.monotonic() - began < 2 and asked == ["api.imf.org"]


def test_a_rate_that_stopped_long_ago_is_refused() -> None:
    old = body("nbk.xml").replace(b"25.12.2026", b"25.10.2026")
    with httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(200, content=old))) as client:
        run = economy.Economy(client)
        with pytest.raises(economy.EconomyParseError, match="more than 30 days old"):
            run.fetch_for("NBKKZTUSD")(*run.span("NBKKZTUSD", NOW))


# ── a rate that cannot be right, and an answer from elsewhere ───────────────────────────────────────────────────────
BANKS = {
    "NBKKZTUSD": ("nbk.xml", b"459.23", "nationalbank.kz"),
    "CBUUZSUSD": ("cbu.json", b"12106.23", "cbu.uz"),
    "NBKRKGSUSD": ("nbkr.xml", b"87,4500", "www.nbkr.kg"),
    "CBARAZNUSD": ("cbar.xml", b">1.7<", "www.cbar.az"),
    "CBAAMDUSD": ("cba.html", b">357.13<", "www.cba.am"),
}


def ask_bank(sid: str, content: bytes, last: dict[str, Decimal] | None = None) -> ParsedSeries:
    with httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(200, content=content))) as client:
        run = economy.Economy(client, last_rates=last)
        return run.fetch_for(sid)(*run.span(sid, NOW))


@pytest.mark.parametrize(("sid", "written"), [
    ("NBKKZTUSD", b"45923"), ("NBKKZTUSD", b"4592.3"), ("NBKKZTUSD", b"45.923"), ("CBUUZSUSD", b"121.0623"),
    ("CBUUZSUSD", b"1210623"), ("NBKRKGSUSD", b"8745,0000"), ("NBKRKGSUSD", b"0,8745"), ("CBARAZNUSD", b">17<"),
    ("CBARAZNUSD", b">0.17<"),
])
def test_the_first_rate_is_held_against_a_fixed_range(sid: str, written: bytes) -> None:
    name, rate, _ = BANKS[sid]
    assert ask_bank(sid, body(name)).observations, "the recorded rate itself passes"
    with pytest.raises(economy.EconomyParseError, match="refused: implausible rate") as refused:
        ask_bank(sid, body(name).replace(rate, written))
    assert written.strip(b"<>").decode() not in str(refused.value), "the log does not quote the answer"


@pytest.mark.parametrize(("last", "passes"), [("400", True), ("354", True), ("353", False), ("656", True), ("657", False)])
def test_a_rate_is_held_against_the_last_stored_one(last: str, passes: bool) -> None:
    """459.23 is 29.7 % above 354 and 30.1 % above 353; 29.995 % below 656 and 30.1 % below 657."""
    if passes:
        assert values(ask_bank("NBKKZTUSD", body("nbk.xml"), {"NBKKZTUSD": Decimal(last)})) == {"2026-12-25": "459.23"}
    else:
        with pytest.raises(economy.EconomyParseError, match="refused: implausible rate"):
            ask_bank("NBKKZTUSD", body("nbk.xml"), {"NBKKZTUSD": Decimal(last)})


@pytest.mark.parametrize("to", ["http://nationalbank.kz/x", "https://example.org/x", "https://nationalbank.kz.example.org/x",
                                "https://notnationalbank.kz/x", "https://nationalbank.kz:8443/x"])
def test_a_redirect_elsewhere_is_refused_before_it_is_asked(to: str) -> None:
    asked: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(str(request.url))
        return httpx.Response(302, headers={"Location": to}) if len(asked) == 1 else httpx.Response(200, content=body("nbk.xml"))

    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        run = economy.Economy(client)
        with pytest.raises(SourceError, match="nationalbank.kz sent the job to another address: refused"):
            run.fetch_for("NBKKZTUSD")(*run.span("NBKKZTUSD", NOW))
    assert len(asked) == 1


def test_a_redirect_on_the_same_site_is_followed_and_a_circle_is_not() -> None:
    def answer(request: httpx.Request) -> httpx.Response:
        if request.url.host == "www.nationalbank.kz":
            return httpx.Response(200, content=body("nbk.xml"))
        return httpx.Response(301, headers={"Location": "https://www.nationalbank.kz/rss/rates_all.xml"})

    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        run = economy.Economy(client)
        assert values(run.fetch_for("NBKKZTUSD")(*run.span("NBKKZTUSD", NOW))) == {"2026-12-25": "459.23"}
    circle = httpx.MockTransport(lambda r: httpx.Response(302, headers={"Location": str(r.url)}))
    with httpx.Client(transport=circle) as client, pytest.raises(SourceError, match="too many redirects"):
        run = economy.Economy(client)
        run.fetch_for("NBKKZTUSD")(*run.span("NBKKZTUSD", NOW))
