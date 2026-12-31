"""What the football field shows from the site's own store (the owner, 2026-12-31; ingest/valuation_inputs/beside.py): the closes of
52 weeks and the confirmed peers' multiples. Every company here is INVENTED (ZZFORG of tests/valuation_page_sample.py and peers made
in this file); each expected figure is worked by hand in the test, from the bridge and the share count of the answer itself."""

from __future__ import annotations

import datetime as dt
import json
from decimal import Decimal
from typing import Any

import pytest

from ingest.valuation.numbers import exact
from ingest.valuation_inputs import beside
from ingest.valuation_inputs.document import answer as service_answer
from tests import valuation_page_sample as sample

D = Decimal
SAMPLE = json.loads(sample.OUT.read_text(encoding="utf-8"))["companies"]
KNOWN = sample.held()
DAY = dt.date(2026, 2, 27)  # the day of ZZFORG's price, 195.20; its year 0 ends on 2025-12-31
QUARTERS = [("2025-01-01", "2025-03-31"), ("2025-04-01", "2025-06-30"), ("2025-07-01", "2025-09-30"), ("2025-10-01", "2025-12-31")]
M = 1_000_000


@pytest.fixture(autouse=True)
def _the_engines_own_arithmetic() -> Any:
    with exact():
        yield


def asked(prices: Any = "absent", peers: Any = "absent", ticker: str = "ZZFORG", lab: Any = ("views",)) -> dict[str, Any]:
    plain = {**SAMPLE[ticker]["request"], "settings": {"searches": False, **({"lab": list(lab)} if lab else {})}}
    plain |= {} if prices == "absent" else {"prices": prices}
    plain |= {} if peers == "absent" else {"peers": peers}
    return service_answer(plain, KNOWN)


def field(got: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {bar["id"]: bar for bar in got["lab"]["views"]["football_field"]}


# ------------------------------------------------------------------------------------------------------- 52 weeks
def closes(first: dt.date = dt.date(2025, 2, 20), last: dt.date = DAY, **said: str) -> list[list[str]]:
    """A close on every weekday: 150 and a little more each day, 195.20 on the day of the price; `said` replaces a day's close
    (a day as d20250815)."""
    out, day, at = [], first, 0
    while day <= last:
        if day.weekday() < 5:
            close = said.get(f"d{day:%Y%m%d}", "195.20" if day == DAY else str(D(150) + D(at) / 100))
            out.append([day.isoformat(), close, "1"])
            at += 1
        day += dt.timedelta(days=1)
    return out


def test_the_lowest_and_the_highest_close_of_52_weeks_with_their_days() -> None:
    rows = closes(d20250815="120.10", d20251103="251.75", d20250225="99.00")  # the last one is before the 52 weeks: Feb 28, 2025 on
    bar = field(asked({"closes": rows}))["price_range_52_weeks"]
    assert [bar[key]["text"] for key in ("low", "middle", "high")] == ["120.10", "195.20", "251.75"] and bar["reason"] is None
    assert bar["kind"] == "orientation" and bar["independent_of_dcf"] is True and "closing price" in bar["how"] and "not adjusted for dividends" in bar["how"]
    figures = bar["figures"]
    assert (figures["low_day"], figures["high_day"], figures["from"], figures["to"]) == ("2025-08-15", "2025-11-03", "2025-02-28", "2026-02-27")
    assert figures["closes"] == len([row for row in rows if row[0] >= "2025-02-28"]) and figures["splits"] == []


def test_a_close_before_a_split_is_put_on_the_share_count_of_the_day_of_the_price() -> None:
    rows = closes(d20250815="120.10", d20250610="480.00")
    for row in rows:
        if row[0] == "2025-07-01":
            row[2] = "4"  # four for one on that day: every close before it is a quarter of itself on today's count
        elif row[0] < "2025-07-01":
            row[1] = str(D(row[1]) * 4) if row[0] != "2025-06-10" else row[1]
    bar = field(asked({"closes": rows}))["price_range_52_weeks"]
    # 480.00 on June 10 is 120.00 of today's shares: the lowest; the highest is the close of the price's own day
    assert bar["low"]["text"] == "120.00" and bar["figures"]["low_day"] == "2025-06-10"
    assert bar["figures"]["splits"] == [{"day": "2025-07-01", "ratio": "4"}] and bar["high"]["text"] == "195.20" and bar["figures"]["high_day"] == "2026-02-27"


@pytest.mark.parametrize(("prices", "words"), [
    ("absent", ["not handed"]),
    (None, ["not handed"]),
    ({"closes": []}, ["No daily closes are stored for ZZFORG"]),
    ({"closes": closes(last=dt.date(2026, 2, 26))}, ["ZZFORG", "the close of Feb 27, 2026", "is not among the stored daily closes"]),
    ({"closes": closes(first=dt.date(2025, 6, 2))}, ["ZZFORG", "begin on Jun 2, 2025", "from Feb 28, 2025 to Jun 1, 2025 are missing"]),
    ({"closes": closes(d20260227="195.30")}, ["ZZFORG", "Feb 27, 2026", "195.30", "195.20"]),
])
def test_without_the_closes_the_entry_names_exactly_what_is_missing(prices: Any, words: list[str]) -> None:
    bar = field(asked(prices))["price_range_52_weeks"]
    assert bar["low"] is None and bar["middle"] is None and bar["high"] is None and bar["figures"] == {}
    assert all(word in bar["reason"] for word in words), bar["reason"]


@pytest.mark.parametrize("prices", [
    {"closes": [["2026-02-27", "195.20"]]}, {"closes": [["2026-02-27", "0", "1"]]}, {"closes": [["2026-02-27", 195.2, "1"]]},
    {"closes": [["2026-02-27", "195.20", "1"], ["2026-02-27", "195.20", "1"]]}, {"closes": [["27.02.2026", "195.20", "1"]]},
    {"closes": [["2026-02-27", "195.20", "-2"]]}, {"closes": "all"}, {"rows": []}, [], {"closes": [["2020-01-01", "1", "1"]] * (beside.MOST_CLOSES + 1)},
])
def test_prices_of_another_shape_are_refused_whole(prices: Any) -> None:
    got = asked(prices)
    assert "lab" not in got and got["answer"]["cases"] == {} and got["answer"]["refusals"][0]["id"] == "request"


# ---------------------------------------------------------------------------------------------------------- peers
def quarters(revenue: list[int], income: list[int], depreciation: list[int], net: list[int], whole: int | None = None, market: int | None = None,
             close_day: str = "2026-02-27", close: str = "50.00") -> list[dict[str, Any]]:
    """Stage 1's rows of four quarters, in dollars: the four lines of each, and the two values at a close for the newest."""
    rows = []
    for at, (start, end) in enumerate(QUARTERS):
        for item, values in (("revenue", revenue), ("operating_income", income), ("depreciation_amortisation", depreciation), ("net_income", net)):
            rows.append({"item": item, "basis": "quarter", "quarter_start": start, "quarter_end": end, "value": str(values[at] * M), "close_day": None, "close": None})
    for item, value in (("enterprise_value", whole), ("market_value", market)):
        if value is not None:
            rows.append({"item": item, "basis": "at the quarter's end", "quarter_start": QUARTERS[-1][0], "quarter_end": QUARTERS[-1][1], "value": str(value * M),
                         "close_day": close_day, "close": close})
    return rows


# the company's own last twelve months, in millions: revenue 7,610, operating income 1,350, EBITDA 1,570, net income 1,000
OWN = quarters([1800, 1850, 1950, 2010], [300, 320, 350, 380], [50, 50, 60, 60], [220, 240, 260, 280])
TIMES = [8, 10, 13, 17, 22]  # each peer's enterprise value over its EBITDA of 1,000


def peer(at: int, **changes: Any) -> dict[str, Any]:
    """A peer with EBITDA 1,000, operating income 800, revenue 4,000 and net income 500 in its last twelve months; an enterprise value
    of TIMES x 1,000 and a market value 2,000 below it."""
    rows = quarters([1000] * 4, [200] * 4, [50] * 4, [125] * 4, TIMES[at] * 1000, TIMES[at] * 1000 - 2000)
    return {"name": f"PEER{at + 1}", "quarters": rows, "closes": [], **changes}


def handed(count: int = 5, **changes: Any) -> dict[str, Any]:
    return {"confirmed": True, "own": OWN, "peers": [peer(at) for at in range(count)], **changes}


def base_of(got: dict[str, Any]) -> tuple[Decimal, Decimal]:
    """Base's bridge (what is added to the operating assets, less what is taken off) and its share count: the discounted cash flows' own."""
    base = got["answer"]["cases"]["base"]
    bridge = sum((D(line["amount"]["exact"]) * (1 if line["sign"] == "+" else -1) for line in base["bridge"] if line["step"] > 1 and line["sign"] in "+-"), D(0))
    assert D(base["equity"]["exact"]) == D(base["bridge"][0]["amount"]["exact"]) + bridge  # it is the bridge of the value itself
    return bridge, D(base["shares"]["exact"])


def test_five_peers_give_quartiles_by_the_bridge_and_the_count_of_the_discounted_cash_flows() -> None:
    got = asked(peers=handed())
    bridge, shares = base_of(got)
    bars = field(got)
    want = {"peers_ev_to_ebitda": ([D(10), D(13), D(17)], D(1570), True), "peers_ev_to_ebit": ([D("12.5"), D("16.25"), D("21.25")], D(1350), True),
            "peers_ev_to_revenue": ([D("2.5"), D("3.25"), D("4.25")], D(7610), True), "peers_price_to_earnings": ([D(16), D(22), D(30)], D(1000), False)}
    for rid, (multiples, figure, enterprise) in want.items():
        bar = bars[rid]
        for key, multiple in zip(("low", "middle", "high"), multiples):
            by_hand = (multiple * figure + bridge) / shares if enterprise else multiple * figure / shares
            assert abs(D(bar[key]["exact"]) - by_hand) < D("1e-30"), (rid, key)
        figures = bar["figures"]
        assert bar["reason"] is None and figures["range"] == "quartiles" and "quartile" in bar["how"] and bar["independent_of_dcf"] is True
        assert [D(figures[key]["exact"]) for key in ("multiple_low", "multiple_middle", "multiple_high")] == multiples
        assert D(figures["figure"]["exact"]) == figure and figures["twelve_months_to"] == "2025-12-31" and figures["day"] == "2026-02-27"
        assert figures["shares"] == got["answer"]["cases"]["base"]["shares"] and len(figures["peers"]) == 5 and figures["left_out"] == []
        assert all((one["twelve_months_to"], one["stored_close"]) == ("2025-12-31", "2026-02-27") for one in figures["peers"])
        assert ("bridge" in figures) == enterprise and (not enterprise or D(figures["bridge"]["exact"]) == bridge)
        assert "last twelve months" in bar["how"] and "discounted cash flows" in figures["basis"]
    assert bars["peers_ev_to_ebitda"]["low"]["text"] == f"{(10 * D(1570) + bridge) / shares:,.2f}"


def test_asking_with_prices_and_peers_changes_no_value_of_the_answer() -> None:
    plain, with_them = asked(), asked({"closes": closes()}, handed())
    assert with_them["answer"] == plain["answer"]
    rest = lambda got: [bar for bar in got["lab"]["views"]["football_field"] if not bar["id"].startswith(("peers_", "price_range", "own_"))]  # noqa: E731
    assert rest(with_them) == rest(plain)
    assert "lab" not in asked({"closes": closes()}, handed(), lab=None)


def test_fewer_than_four_peers_run_from_the_lowest_to_the_highest_and_say_so() -> None:
    got = asked(peers=handed(3))
    bridge, shares = base_of(got)
    bar = field(got)["peers_ev_to_ebitda"]
    assert [D(bar["figures"][key]["exact"]) for key in ("multiple_low", "multiple_middle", "multiple_high")] == [D(8), D(10), D(13)]
    assert abs(D(bar["high"]["exact"]) - (13 * D(1570) + bridge) / shares) < D("1e-30")
    assert bar["figures"]["range"] == "lowest to highest" and "fewer than four" in bar["how"]
    one = field(asked(peers=handed(1)))["peers_ev_to_ebitda"]
    assert one["low"] == one["middle"] == one["high"] and one["reason"] is None


def without(rows: list[dict[str, Any]], item: str, end: str) -> list[dict[str, Any]]:
    return [row for row in rows if not (row["item"] == item and row["quarter_end"] == end)]


def test_a_peer_with_a_missing_figure_is_left_out_and_named_with_that_figure() -> None:
    peers = [peer(at) for at in range(5)]
    peers[0]["quarters"] = without(peers[0]["quarters"], "depreciation_amortisation", "2025-06-30")
    peers[1]["quarters"] = None  # not on the site
    peers[2]["quarters"] = without(peers[2]["quarters"], "enterprise_value", "2025-12-31")
    peers[3]["quarters"] = [{**row, "value": None} if row["item"] == "net_income" and row["quarter_end"] == "2025-03-31" else row for row in peers[3]["quarters"]]
    bars = field(asked(peers=handed(peers=peers)))
    ebitda = bars["peers_ev_to_ebitda"]
    assert {one["name"]: one["reason"] for one in ebitda["figures"]["left_out"]} == {
        "PEER1": "Missing: PEER1: depreciation and amortisation of the quarter that ends on Jun 30, 2025.",
        "PEER2": "PEER2: no figures are stored (the company is not on the site).",
        "PEER3": "Missing: PEER3: enterprise value at a stored close, for the quarter that ends on Dec 31, 2025."}
    assert [one["name"] for one in ebitda["figures"]["peers"]] == ["PEER4", "PEER5"] and ebitda["figures"]["range"] == "lowest to highest"
    assert [one["name"] for one in bars["peers_ev_to_ebit"]["figures"]["peers"]] == ["PEER1", "PEER4", "PEER5"]  # PEER1 has its operating income
    earnings = bars["peers_price_to_earnings"]
    assert [one["name"] for one in earnings["figures"]["peers"]] == ["PEER1", "PEER3", "PEER5"]  # PEER3 has its market value
    assert "PEER4: net income of the quarter that ends on Mar 31, 2025" in {one["name"]: one["reason"] for one in earnings["figures"]["left_out"]}["PEER4"]


def test_a_peer_whose_profit_is_not_above_zero_has_no_multiple_of_it() -> None:
    peers = [peer(at) for at in range(5)]
    peers[4]["quarters"] = quarters([1000] * 4, [-300] * 4, [50] * 4, [-400] * 4, 22000, 20000)
    bars = field(asked(peers=handed(peers=peers)))
    assert "PEER5: EBITDA of the last twelve months is not above zero" in bars["peers_ev_to_ebitda"]["figures"]["left_out"][0]["reason"]
    assert len(bars["peers_ev_to_revenue"]["figures"]["peers"]) == 5 and len(bars["peers_price_to_earnings"]["figures"]["peers"]) == 4


def test_a_peers_value_of_another_day_is_moved_to_the_day_of_the_price_by_its_own_stored_closes() -> None:
    peers = [peer(at) for at in range(5)]
    # PEER1: enterprise value 8,000 and market value 6,000 at its close of 50.00 on Feb 20; on Feb 27 it closed at 55.00, so its market value
    # is 6,600 and its enterprise value 8,600: 8.6 times its EBITDA
    peers[0] = peer(0, quarters=quarters([1000] * 4, [200] * 4, [50] * 4, [125] * 4, 8000, 6000, close_day="2026-02-20"),
                    closes=[["2026-02-20", "50.00", "1"], ["2026-02-23", "52.00", "1"], ["2026-02-27", "55.00", "1"]])
    # PEER2: its close of the day of the price is not stored. PEER3: a split between the two days
    peers[1] = peer(1, quarters=quarters([1000] * 4, [200] * 4, [50] * 4, [125] * 4, 10000, 8000, close_day="2026-02-20"), closes=[["2026-02-20", "50.00", "1"]])
    peers[2] = peer(2, quarters=quarters([1000] * 4, [200] * 4, [50] * 4, [125] * 4, 13000, 11000, close_day="2026-02-20"),
                    closes=[["2026-02-20", "50.00", "1"], ["2026-02-24", "25.00", "2"], ["2026-02-27", "25.00", "1"]])
    bars = field(asked(peers=handed(peers=peers)))
    ebitda = bars["peers_ev_to_ebitda"]["figures"]
    assert {one["name"]: one["multiple"]["exact"] for one in ebitda["peers"]} == {"PEER1": "8.6", "PEER4": "17", "PEER5": "22"}
    assert {one["name"]: one["stored_close"] for one in ebitda["peers"]} == {"PEER1": "2026-02-20", "PEER4": "2026-02-27", "PEER5": "2026-02-27"}
    left = {one["name"]: one["reason"] for one in ebitda["left_out"]}
    assert left["PEER2"] == "Missing: PEER2: the close of Feb 27, 2026 is not among the stored daily closes."
    assert left["PEER3"] == "PEER3: a share split on Feb 24, 2026 lies between its stored close of Feb 20, 2026 and Feb 27, 2026."
    earnings = {one["name"]: one["multiple"]["exact"] for one in bars["peers_price_to_earnings"]["figures"]["peers"]}
    assert earnings["PEER1"] == "13.2"  # 6,600 over 500


@pytest.mark.parametrize(("peers", "words"), [
    ("absent", ["not handed"]),
    (None, ["not handed"]),
    ({"confirmed": False, "own": OWN, "peers": []}, ["No confirmed peers", "not confirmed yet"]),
    ({"confirmed": True, "own": OWN, "peers": []}, ["No confirmed peers"]),
    (handed(own=without(OWN, "operating_income", "2025-09-30")), ["Missing: ZZFORG: operating income of the quarter that ends on Sep 30, 2025."]),
    (handed(own=[row for row in OWN if row["quarter_end"] != "2025-03-31"]), ["ZZFORG: operating income of the quarter that ends on Mar 31, 2025"]),
    (handed(own=[]), ["ZZFORG: no quarter is stored"]),
    (handed(own=[row for row in OWN if row["quarter_end"] != "2025-12-31"]), ["ZZFORG: the newest stored quarter ends on Sep 30, 2025", "Dec 31, 2025"]),
])
def test_without_peers_or_the_companys_own_quarters_the_entry_names_what_is_missing(peers: Any, words: list[str]) -> None:
    """Never the fiscal year in the place of the last twelve months: a quarter that is not stored is named."""
    bar = field(asked(peers=peers))["peers_ev_to_ebit"]
    assert bar["low"] is None and bar["middle"] is None and bar["high"] is None
    assert all(word in bar["reason"] for word in words), bar["reason"]


def test_an_entry_names_only_what_its_own_multiple_needs_and_says_when_no_peer_is_left() -> None:
    own = without(OWN, "depreciation_amortisation", "2025-06-30")
    bars = field(asked(peers=handed(own=own)))
    assert bars["peers_ev_to_ebitda"]["reason"] == "Missing: ZZFORG: depreciation and amortisation of the quarter that ends on Jun 30, 2025."
    assert all(bars[f"peers_{rid}"]["reason"] is None for rid in ("ev_to_ebit", "ev_to_revenue", "price_to_earnings"))
    loss = quarters([1800, 1850, 1950, 2010], [300, 320, 350, 380], [50, 50, 60, 60], [-220, -240, -260, -280])
    assert field(asked(peers=handed(own=loss)))["peers_price_to_earnings"]["reason"] == "The company's own net income of the last twelve months is not above zero: a multiple of it gives no value."
    none = field(asked(peers=handed(peers=[peer(0, quarters=None), peer(1, quarters=None)])))["peers_ev_to_revenue"]
    assert none["low"] is None and none["reason"].startswith("No confirmed peer has this multiple. PEER1: no figures are stored")
    assert [one["name"] for one in none["figures"]["left_out"]] == ["PEER1", "PEER2"]


def test_a_company_without_a_value_of_base_has_no_peer_entry_and_says_why() -> None:
    plain = {**SAMPLE["ZZFORG"]["request"], "settings": {"searches": False, "lab": ["views"]}, "values": {"shared": {"share_count": "0"}}, "peers": handed()}
    got = service_answer(plain, KNOWN)
    if "lab" in got:
        assert all(bar["low"] is None and bar["reason"] for rid, bar in field(got).items() if rid.startswith("peers_"))


@pytest.mark.parametrize("peers", [
    {"confirmed": "yes", "own": [], "peers": []}, {"confirmed": True, "peers": []}, {"confirmed": True, "own": OWN, "peers": [peer(0), peer(0)]},
    {"confirmed": False, "own": OWN, "peers": [peer(0)]}, {"confirmed": True, "own": OWN, "peers": [peer(at % 5, name=f"P{at}") for at in range(7)]},
    {"confirmed": True, "own": [{**OWN[0], "item": "goodwill"}], "peers": []}, {"confirmed": True, "own": [{**OWN[0], "value": 5}], "peers": []},
    {"confirmed": True, "own": OWN + OWN[:1], "peers": []}, {"confirmed": True, "own": [{**OWN[0], "extra": "1"}], "peers": []},
    {"confirmed": True, "own": OWN, "peers": [{"name": "", "quarters": None, "closes": []}]}, {"confirmed": True, "own": OWN, "peers": [{"name": "P", "quarters": None}]},
    {"confirmed": True, "own": [{**OWN[0], "close": "5.00"}], "peers": []}, "all",
])
def test_peers_of_another_shape_are_refused_whole(peers: Any) -> None:
    got = asked(peers=peers)
    assert "lab" not in got and got["answer"]["cases"] == {} and got["answer"]["refusals"][0]["id"] == "request"


def test_own_multiples_and_analysts_targets_stay_without_figures_and_name_what_is_missing() -> None:
    bars = field(asked({"closes": closes()}, handed()))
    own = bars["own_multiples"]
    assert own["low"] is None and all(word in own["reason"] for word in ("borrowings", "cash and investments", "preferred shares", "EBITDA and net income", "before year 0", "daily closes of the four years"))
    assert bars["analyst_targets"]["low"] is None and bars["analyst_targets"]["reason"] == "No analysts' targets are stored."
    for bar in bars.values():
        assert set(bar) == {"id", "kind", "low", "middle", "high", "how", "independent_of_dcf", "reason", "figures"}
        assert (bar["low"] is None) == (bar["reason"] is not None) == (bar["middle"] is None) == (bar["high"] is None)
    json.dumps(bars)
