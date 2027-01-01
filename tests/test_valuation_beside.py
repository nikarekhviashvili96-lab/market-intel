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


def asked(prices: Any = "absent", peers: Any = "absent", ticker: str = "ZZFORG", lab: Any = ("views",), own: Any = "absent", counts: Any = None,
          market: Any = None) -> dict[str, Any]:
    plain = {**SAMPLE[ticker]["request"], "settings": {"searches": False, **({"lab": list(lab)} if lab else {})}}
    plain |= {} if own == "absent" else {"own": own}
    if counts is not None:
        plain["document"] = {**plain["document"], "counts": counts}
    if market is not None:
        plain["market"] = {**plain["market"], **market}
    plain |= {} if prices == "absent" else {"prices": prices}
    plain |= {} if peers == "absent" else {"peers": peers}
    return service_answer(plain, KNOWN)


def stands(got: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """A fault in an optional part costs no value of the three cases (the review of 2026-12-31): the answer is the one without that
    part, and the lab is there. Gives the football field."""
    assert got["answer"] == asked()["answer"] and got["answer"]["cases"]["base"]["per_share_price_day"] is not None
    return field(got)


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
def test_prices_of_another_shape_cost_only_their_own_entry_which_says_why(prices: Any) -> None:
    bars = stands(asked(prices, handed(), own=own_handed(), counts=COUNTS))
    bar = bars["price_range_52_weeks"]
    assert bar["low"] is None and bar["reason"].startswith("The stored daily closes handed to the calculation could not be read: The prices")
    assert bars["peers_ev_to_ebitda"]["reason"] is None and bars["own_multiples"]["reason"] is None  # the other parts are read by themselves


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
    {"confirmed": "yes", "own": [], "peers": []}, {"confirmed": True, "peers": []},
    {"confirmed": False, "own": OWN, "peers": [peer(0)]}, {"confirmed": True, "own": OWN, "peers": [peer(at % 5, name=f"P{at}") for at in range(7)]},
    {"confirmed": True, "own": [{**OWN[0], "item": "goodwill"}], "peers": []}, {"confirmed": True, "own": [{**OWN[0], "value": 5}], "peers": []},
    {"confirmed": True, "own": OWN + OWN[:1], "peers": []}, {"confirmed": True, "own": [{**OWN[0], "extra": "1"}], "peers": []},
    {"confirmed": True, "own": [{**OWN[0], "close": "5.00"}], "peers": []}, "all",
])
def test_peers_of_another_shape_cost_only_the_peers_entries_which_say_why(peers: Any) -> None:
    bars = stands(asked({"closes": closes()}, peers, own=own_handed(), counts=COUNTS))
    for multiple in beside.MULTIPLES:
        bar = bars[f"peers_{multiple}"]
        assert bar["low"] is None and bar["reason"].startswith("The confirmed peers handed to the calculation could not be read: The peers"), bar["reason"]
    assert bars["price_range_52_weeks"]["reason"] is None and bars["own_multiples"]["reason"] is None


def test_one_peer_that_cannot_be_read_is_left_out_by_itself_with_the_reason() -> None:
    broken = [{"name": "", "quarters": None, "closes": []}, {"name": "LOST", "quarters": None},
              peer(2, name="ROW", quarters=peer(2)["quarters"] + [{"item": "goodwill"}]), peer(3, name="CLOSE", closes=[["2026-02-27", "0", "1"]])]
    bars = stands(asked(peers=handed(peers=[peer(0), peer(1), *broken])))
    figures = bars["peers_ev_to_ebitda"]["figures"]
    assert [one["name"] for one in figures["peers"]] == ["PEER1", "PEER2"]
    left = {one["name"]: one["reason"] for one in figures["left_out"]}
    assert list(left) == ["Peer 3", "LOST", "ROW", "CLOSE"]
    assert all(why.startswith(f"{name}: what was handed over could not be read: The peers, peer ") for name, why in left.items()), left


def test_two_peers_of_one_name_stay_two_peers_and_are_told_apart() -> None:
    """Two companies of the SEC's list may carry one ticker: both are the owner's confirmed peers, and both count."""
    twice = [peer(0, name="SAME"), peer(4, name="SAME"), peer(1, name="SAME")]
    bars = stands(asked(peers=handed(peers=twice)))
    figures = bars["peers_ev_to_ebitda"]["figures"]
    assert {one["name"]: one["multiple"]["exact"] for one in figures["peers"]} == {"SAME": "8", "SAME (2)": "22", "SAME (3)": "10"}
    assert [D(figures[key]["exact"]) for key in ("multiple_low", "multiple_middle", "multiple_high")] == [8, 10, 22]


def test_a_fault_in_a_required_part_is_refused_as_before() -> None:
    plain = SAMPLE["ZZFORG"]["request"]
    for wrong in ({**plain, "market": "none"}, {**plain, "document": {**plain["document"], "shape": 99}}, {**plain, "more": {}},
                  {key: value for key, value in plain.items() if key != "market"}):
        got = service_answer({**wrong, "peers": handed()}, KNOWN)
        assert "lab" not in got and got["answer"]["cases"] == {} and got["answer"]["refusals"][0]["id"] == "request"


# ------------------------------------------------------------------------------ twelve months that are too old (E5)
def moved_back(rows: list[dict[str, Any]], quarters_back: int) -> list[dict[str, Any]]:
    """The same rows, every quarter a number of quarters earlier."""
    ends = ["2024-03-31", "2024-06-30", "2024-09-30", "2024-12-31", "2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31"]
    starts = ["2024-01-01", "2024-04-01", "2024-07-01", "2024-10-01", "2025-01-01", "2025-04-01", "2025-07-01", "2025-10-01"]
    return [{**row, "quarter_end": ends[ends.index(row["quarter_end"]) - quarters_back], "quarter_start": starts[starts.index(row["quarter_start"]) - quarters_back]}
            for row in rows]


def test_a_peer_whose_newest_quarter_is_too_old_is_left_out_with_that_quarter_and_a_late_filer_is_kept() -> None:
    peers = [peer(at) for at in range(5)]
    peers[0]["quarters"] = moved_back(peers[0]["quarters"], 1)  # to Sep 30, 2025: 150 days before the price of Feb 27, 2026
    peers[1]["quarters"] = moved_back(peers[1]["quarters"], 2)  # to Jun 30, 2025: 242 days
    peers[2]["quarters"] = moved_back(peers[2]["quarters"], 4)  # to Dec 31, 2024
    bars = stands(asked(peers=handed(peers=peers)))
    for multiple in beside.MULTIPLES:
        figures = bars[f"peers_{multiple}"]["figures"]
        assert [one["name"] for one in figures["peers"]] == ["PEER1", "PEER4", "PEER5"]
        assert figures["peers"][0]["twelve_months_to"] == "2025-09-30"
        assert {one["name"]: one["reason"] for one in figures["left_out"]} == {
            "PEER2": "PEER2: its newest stored quarter ends on Jun 30, 2025, more than 200 days before the day of the price (Feb 27, 2026): its last twelve months are too old to compare.",
            "PEER3": "PEER3: its newest stored quarter ends on Dec 31, 2024, more than 200 days before the day of the price (Feb 27, 2026): its last twelve months are too old to compare."}
    assert beside.MOST_DAYS_OLD == 200


def test_the_companys_own_twelve_months_too_old_give_no_peer_entry_and_no_own_multiples() -> None:
    late = {"close_day": "2026-07-20", "risk_free_day": "2026-07-20", "today": "2026-07-21"}  # 201 days after Dec 31, 2025
    rows = closes(last=dt.date(2026, 7, 20), d20260720="195.20")
    got = asked({"closes": rows}, handed(), own=own_handed(), counts=COUNTS, market=late)
    assert got["answer"]["cases"]["base"]["per_share_price_day"] is not None
    bars = field(got)
    want = ("ZZFORG: its newest stored quarter ends on Dec 31, 2025, more than 200 days before the day of the price (Jul 20, 2026): its last twelve months are "
            "too old for a multiple of them.")
    assert [bars[f"peers_{multiple}"]["reason"] for multiple in beside.MULTIPLES] == [want] * 4 and bars["own_multiples"]["reason"] == want
    assert bars["own_multiples"]["low"] is None and bars["price_range_52_weeks"]["reason"] is None
    on_time = {"close_day": "2026-07-17", "risk_free_day": "2026-07-17", "today": "2026-07-20"}  # 198 days: a company that files late
    kept = field(asked(peers=handed(peers=[peer(0, quarters=quarters([1000] * 4, [200] * 4, [50] * 4, [125] * 4, 8000, 6000, close_day="2026-07-17"))]),
                       own=own_handed(), counts=COUNTS, market=on_time))
    assert kept["peers_ev_to_ebitda"]["reason"] is None and kept["own_multiples"]["reason"] is None


# -------------------------------------------------------------- what Base's bridge counts and stage 1's does not (E6)
def test_the_basis_says_in_dollars_a_share_what_bases_bridge_counts_beyond_stage_1s_enterprise_value() -> None:
    got = asked(peers=handed(), own=own_handed(), counts=COUNTS)
    base, bars = got["answer"]["cases"]["base"], field(got)
    lines = {line["id"]: line for line in base["bridge"]}
    assert lines["pension_deficit"]["sign"] == "-" and lines["long_term_investments"]["sign"] == "+"  # ZZFORG: Base adds the one and takes off the other
    by_hand = (D(lines["long_term_investments"]["amount"]["exact"]) - D(lines["pension_deficit"]["amount"]["exact"])) / D(base["shares"]["exact"])
    does, side = ("adds", "to") if by_hand > 0 else ("takes", "off")
    assert D(lines["long_term_investments"]["amount"]["exact"]) == 0  # a line of nought is not named
    said = (f"Base also takes off the pension deficit, which the enterprise values behind these multiples "
            f"do not count, neither the site's stored ones nor any made here from stored net debt and the lines of the reports: that {does} {abs(by_hand):,.2f} dollars a share {side} each value here.")
    assert by_hand != 0 and bars["peers_ev_to_ebitda"]["figures"]["basis"] == beside.BASIS_ENTERPRISE + " " + said
    assert bars["peers_ev_to_revenue"]["figures"]["basis"].endswith(said) and bars["own_multiples"]["figures"]["weakness"] == beside.OWN_WEAKNESS + " " + said
    assert bars["peers_price_to_earnings"]["figures"]["basis"] == beside.BASIS_EQUITY  # a multiple of the market value has no bridge


def test_the_basis_names_only_the_line_base_counts_and_says_nothing_where_the_two_do_not_differ() -> None:
    plain = SAMPLE["ZZFORG"]["request"]
    both = {**plain, "values": {"shared": {"long_term_investments": "500"}}, "settings": {"searches": False, "lab": ["views"]}, "peers": handed()}
    got = service_answer(both, KNOWN)
    by_hand = (500 - 60) / D(got["answer"]["cases"]["base"]["shares"]["exact"])  # 500 added, the deficit of 60 taken off
    assert field(got)["peers_ev_to_ebit"]["figures"]["basis"] == beside.BASIS_ENTERPRISE + (
        " Base also adds long-term investments and takes off the pension deficit, which the enterprise values behind these multiples "
        f"do not count, neither the site's stored ones nor any made here from stored net debt and the lines of the reports: that adds {by_hand:,.2f} dollars a share to each value here.")
    values = {"shared": {"long_term_investments": "0", "pension_deficit": "0"}}
    without_deficit = {**plain, "values": values, "settings": {"searches": False, "lab": ["views"]},
                       "peers": handed(), "own": own_handed()}
    without_deficit["document"] = {**plain["document"], "counts": COUNTS}
    bars = field(service_answer(without_deficit, KNOWN))
    assert bars["peers_ev_to_ebitda"]["reason"] is None and bars["peers_ev_to_ebitda"]["figures"]["basis"] == beside.BASIS_ENTERPRISE
    assert bars["own_multiples"]["figures"]["weakness"] == beside.OWN_WEAKNESS


def test_own_multiples_and_analysts_targets_stay_without_figures_and_name_what_is_missing() -> None:
    bars = field(asked({"closes": closes()}, handed()))
    own = bars["own_multiples"]
    assert own["low"] is None and "not handed" in own["reason"]
    assert bars["analyst_targets"]["low"] is None and bars["analyst_targets"]["reason"] == "No analysts' targets are stored."
    for bar in bars.values():
        assert set(bar) == {"id", "kind", "low", "middle", "high", "how", "independent_of_dcf", "reason", "figures"}
        assert (bar["low"] is None) == (bar["reason"] is not None) == (bar["middle"] is None) == (bar["high"] is None)
    json.dumps(bars)


# ------------------------------------------------------------------------------------- the company's own five years
# Worked by hand, in millions. A four-for-one split on Jan 10, 2023. Share counts from covers: 25 on Jan 28, 2022; 100 on each later one.
#   year  close on           close   count used         market value  bridge  enterprise  EBITDA  times
#   2021  Dec 31, 2021       400     25                 10,000        500     10,500      1,050   10
#   2022  Dec 30, 2022       480     100 / 4 = 25       12,000        400     12,400      1,550    8   (the count is of after the split)
#   2023  Dec 29, 2023       150     100                15,000        300     15,300      1,275   12
#   2024  Dec 31, 2024       160     100                16,000        280     16,280      1,480   11
#   2025  Dec 31, 2025       190     100                19,000        260     19,260      1,605   12
COUNTS = [{"day": "2022-01-28", "shares": "25"}, {"day": "2023-01-27", "shares": "100"}, {"day": "2024-01-26", "shares": "100"},
          {"day": "2025-01-31", "shares": "100"}, {"day": "2026-01-30", "shares": "100"}]
YEAR_CLOSES = [["2021-12-30", "395.00", "1"], ["2021-12-31", "400.00", "1"], ["2022-12-30", "480.00", "1"], ["2023-12-29", "150.00", "1"],
               ["2024-12-31", "160.00", "1"], ["2025-12-31", "190.00", "1"]]
BRIDGES = {2021: 500, 2022: 400, 2023: 300, 2024: 280, 2025: 260}
YEARLY = {"ebitda": {2021: 1050, 2022: 1550, 2023: 1275, 2024: 1480, 2025: 1605},
          "operating_income_shown": {2021: 840, 2022: 1240, 2023: 1020, 2024: 1100, 2025: 1284},
          "revenue_shown": {2021: 5250, 2022: 6200, 2023: 5100, 2024: 6512, 2025: 7704}}


def own_years(**changes: Any) -> list[dict[str, Any]]:
    """Stage 1's yearly rows, in dollars. Its market value of a past year is at today's price (19,520 here); only its enterprise value
    less that, the bridge of the year, is used. `changes`: ebitda_2023=None leaves the row's value out, "gone" the row itself."""
    rows = []
    for year, bridge in BRIDGES.items():
        values = {"enterprise_value": 19520 + bridge, "market_value": 19520, **{measure: of[year] for measure, of in YEARLY.items()}}
        for measure, value in values.items():
            said = changes.get(f"{measure}_{year}", value)
            if said != "gone":
                rows.append({"measure": measure, "fiscal_year": year, "period_end": f"{year}-12-31", "value": None if said is None else str(said * M)})
    return rows


def own_handed(years: Any = None, closes: Any = None, splits: Any = None, quarters: Any = None) -> dict[str, Any]:
    return {"years": own_years() if years is None else years, "closes": YEAR_CLOSES if closes is None else closes,
            "splits": [["2023-01-10", "4"]] if splits is None else splits, "quarters": OWN if quarters is None else quarters}


def test_the_companys_own_multiples_of_five_fiscal_year_ends_worked_by_hand() -> None:
    got = asked(own=own_handed(), counts=COUNTS)
    assert got["answer"] == asked()["answer"]  # the older share counts and the years change no value
    bridge, shares = base_of(got)
    bar = field(got)["own_multiples"]
    for key, times in (("low", 8), ("middle", 11), ("high", 12)):  # of 10, 8, 12, 11, 12; times the EBITDA of the last twelve months, 1,570
        assert abs(D(bar[key]["exact"]) - (times * D(1570) + bridge) / shares) < D("1e-30"), key
    figures = bar["figures"]
    assert bar["reason"] is None and bar["kind"] == "method" and figures["shown"] == "ev_to_ebitda" and figures["order"] == ["ev_to_ebitda", "ev_to_ebit", "ev_to_revenue"]
    assert "EV/EBITDA" in bar["how"] and "last twelve months" in bar["how"] and "share count" in figures["weakness"] and "cover" in figures["weakness"]
    ebitda = figures["multiples"]["ev_to_ebitda"]
    assert [(one["fiscal_year"], D(one["multiple"]["exact"])) for one in ebitda["years"]] == [(2025, 12), (2024, 11), (2023, 12), (2022, 8), (2021, 10)]
    split_year = ebitda["years"][3]  # the close is of before the split, the nearest count of after it: the count is put on the close's day
    assert (split_year["close_day"], split_year["count_day"], D(split_year["count"]["exact"]), D(split_year["close"]["exact"])) == ("2022-12-30", "2023-01-27", 25, 480)
    assert (D(split_year["market_value"]["exact"]), D(split_year["bridge"]["exact"]), split_year["year_end"]) == (12000, 400, "2022-12-31")
    assert ebitda["years"][4]["close_day"] == "2021-12-31" and ebitda["left_out"] == [] and ebitda["twelve_months_to"] == "2025-12-31"
    assert [D(ebitda[key]["exact"]) for key in ("multiple_low", "multiple_middle", "multiple_high")] == [8, 11, 12] and ebitda["value_low"] == bar["low"]
    # the other two are handed too: 12.5, 10, 15, 14.8, 15 of operating income; 2, 2, 3, 2.5, 2.5 of revenue
    assert [D(figures["multiples"]["ev_to_ebit"][key]["exact"]) for key in ("multiple_low", "multiple_middle", "multiple_high")] == [10, D("14.8"), 15]
    sales = figures["multiples"]["ev_to_revenue"]
    assert [D(sales[key]["exact"]) for key in ("multiple_low", "multiple_middle", "multiple_high")] == [2, D("2.5"), 3]
    assert abs(D(sales["value_high"]["exact"]) - (3 * D(7610) + bridge) / shares) < D("1e-30")


def test_a_year_with_a_missing_figure_is_left_out_and_named() -> None:
    closes = [row for row in YEAR_CLOSES if not row[0].startswith("2021")] + []
    closes = [["2021-12-23", "400.00", "1"], *closes]  # eight days before the year's end: outside the seven
    bar = field(asked(own=own_handed(own_years(ebitda_2023=None, enterprise_value_2024="gone"), closes), counts=COUNTS[1:]))["own_multiples"]
    figures = bar["figures"]
    ebitda = figures["multiples"]["ev_to_ebitda"]
    assert {one["fiscal_year"]: one["reason"] for one in ebitda["left_out"]} == {
        2024: "Missing: enterprise value of fiscal year 2024.", 2023: "Missing: EBITDA of fiscal year 2023.",
        2021: "Missing: a stored close on Dec 31, 2021 or in the seven days before it (fiscal year 2021)."}
    assert ebitda["reason"].startswith("EV/EBITDA: fewer than three fiscal years have it.") and "EBITDA of fiscal year 2023" in ebitda["reason"] and len(ebitda["years"]) == 2
    # operating income has its 2023: three years are left for it (2024 and 2021 fall for every multiple), and the entry shows it
    assert figures["multiples"]["ev_to_ebit"]["reason"] is None and [one["fiscal_year"] for one in figures["multiples"]["ev_to_ebit"]["years"]] == [2025, 2023, 2022]
    assert bar["reason"] is None and figures["shown"] == "ev_to_ebit" and "Shown is EV/EBIT" in bar["how"] and bar["low"] == figures["multiples"]["ev_to_ebit"]["value_low"]


def test_a_share_count_too_far_from_the_year_end_is_named() -> None:
    bar = field(asked(own=own_handed(), counts=[COUNTS[0], COUNTS[-1]]))["own_multiples"]  # counts of Jan 2022 and Jan 2026 only
    left = {one["fiscal_year"]: one["reason"] for one in bar["figures"]["multiples"]["ev_to_ebitda"]["left_out"]}
    assert left[2023] == "Missing: a stored share count within 120 days of Dec 29, 2023 (fiscal year 2023)." and set(left) == {2022, 2023, 2024}
    assert bar["low"] is None and "fewer than three fiscal years" in bar["reason"] and "EV/Sales" in bar["reason"]


def test_a_negative_ebitda_gives_no_multiple_and_the_entry_falls_back_in_its_stated_order() -> None:
    years = own_years(ebitda_2021=-50, ebitda_2022=-10, ebitda_2023=0)
    bar = field(asked(own=own_handed(years), counts=COUNTS))["own_multiples"]
    figures = bar["figures"]
    assert figures["shown"] == "ev_to_ebit" and bar["reason"] is None and "Shown is EV/EBIT" in bar["how"]
    ebitda = figures["multiples"]["ev_to_ebitda"]
    assert [one["reason"] for one in ebitda["left_out"]][-1] == "EBITDA of fiscal year 2021 is not above zero, so a multiple of it says nothing."
    assert len(ebitda["years"]) == 2 and "fewer than three" in ebitda["reason"] and "multiple_low" not in ebitda
    assert abs(D(bar["high"]["exact"]) - (15 * D(1350) + base_of(asked())[0]) / base_of(asked())[1]) < D("1e-30")


@pytest.mark.parametrize(("own", "words"), [
    ("absent", ["not handed"]), (None, ["not handed"]),
    (own_handed(years=[]), ["EV/EBITDA: fewer than three fiscal years have it. ZZFORG: no fiscal year is stored.", "EV/EBIT:", "EV/Sales:"]),
    (own_handed(quarters=[]), ["EV/EBITDA: Missing: ZZFORG: no quarter is stored."]),
    (own_handed(quarters=without(OWN, "revenue", "2025-06-30")), ["EV/Sales: Missing: ZZFORG: revenue of the quarter that ends on Jun 30, 2025."]),
])
def test_without_three_years_or_the_last_twelve_months_there_is_no_entry_and_the_reason_names_it(own: Any, words: list[str]) -> None:
    bar = field(asked(own=own, counts=COUNTS))["own_multiples"]
    if own not in ("absent", None) and own["quarters"] and own["years"]:
        assert bar["low"] is not None and bar["figures"]["multiples"]["ev_to_revenue"]["reason"] == words[0]  # the other two stand
        return
    assert bar["low"] is None and bar["middle"] is None and all(word in bar["reason"] for word in words), bar["reason"]


@pytest.mark.parametrize("own", [
    {"years": [], "closes": [], "splits": []}, own_handed(years=[{"measure": "net_income", "fiscal_year": 2025, "period_end": "2025-12-31", "value": "1"}]),
    own_handed(years=own_years() + own_years()[:1]), own_handed(years=[{**own_years()[0], "fiscal_year": "2025"}]), own_handed(years=[{**own_years()[0], "value": 5}]),
    own_handed(splits=[["2023-01-10", "0"]]), own_handed(splits=[["2023-01-10", "4"], ["2023-01-10", "2"]]), own_handed(splits=[["2023-01-10"]]),
    own_handed(years=[own_years()[0] | {"fiscal_year": 2025 - at} for at in range(0)] + [{**own_years()[0], "fiscal_year": 1900 + at} for at in range(beside.MOST_YEAR_ROWS + 1)]), "all",
])
def test_own_years_of_another_shape_cost_only_their_own_entry_which_says_why(own: Any) -> None:
    bars = stands(asked({"closes": closes()}, handed(), own=own))
    bar = bars["own_multiples"]
    assert bar["low"] is None and bar["reason"].startswith("The company's yearly figures and year-end closes handed to the calculation could not be read: The company's own years")
    assert bars["peers_ev_to_ebitda"]["reason"] is None and bars["price_range_52_weeks"]["reason"] is None


def test_two_hundred_days_are_kept_and_one_more_is_too_old() -> None:
    day = dt.date(2026, 7, 19)
    assert not beside.too_old(day - dt.timedelta(days=beside.MOST_DAYS_OLD), day)
    assert beside.too_old(day - dt.timedelta(days=beside.MOST_DAYS_OLD + 1), day)
    assert not beside.too_old(None, day)  # no quarter at all has a reason of its own


# ------------------------------------------------------------ a share count that is not stored (SPEC-0027 §4f; the owner, 2027-01-01)
AVERAGES = {2021: 25, 2022: 25, 2023: 100, 2024: 100, 2025: 100}  # the diluted average of each year, in millions; 2022's is of before the split


def with_averages(rows: list[dict[str, Any]] | None = None, filed: dict[int, str | None] | None = None, **other: int) -> list[dict[str, Any]]:
    """Each year's average with the filing day of the report it was read from: Jan 5 of the next year (2022's: five days before the
    split of Jan 10, 2023, so it is of before the split), or the day `filed` names."""
    return [*(own_years() if rows is None else rows), *({"measure": "weighted_shares_diluted", "fiscal_year": year, "period_end": f"{year}-12-31",
                                                           "value": str(count * M), "filed": (filed or {}).get(year, f"{year + 1}-01-05")}
                                                          for year, count in {**AVERAGES, **{int(year): count for year, count in other.items()}}.items())]


def test_without_a_stored_count_the_diluted_average_of_the_same_year_stands_in_and_each_year_says_so() -> None:
    bar = field(asked(own=own_handed(with_averages()), counts=[]))["own_multiples"]
    ebitda = bar["figures"]["multiples"]["ev_to_ebitda"]
    # the same counts as the covers' of the table above, so the same multiples: 12, 11, 12, 8, 10
    assert [(one["fiscal_year"], D(one["multiple"]["exact"])) for one in ebitda["years"]] == [(2025, 12), (2024, 11), (2023, 12), (2022, 8), (2021, 10)]
    for one in ebitda["years"]:
        assert one["count_day"] == one["year_end"] and D(one["count"]["exact"]) == AVERAGES[one["fiscal_year"]]
        assert one["count_note"] == f"No share count is stored for fiscal year {one['fiscal_year']}; this is the diluted average of that year, the company's own figure."
    assert bar["reason"] is None and bar["figures"]["average_counts"] == (
        "No share count is stored for fiscal year 2021, 2022, 2023, 2024 and 2025; there the diluted average number of shares of that same "
        "year is used, the company's own figure.")
    # by hand, 2024: 160 a share times 100 million is 16,000; plus the year's 280 is 16,280; over an EBITDA of 1,480 is 11
    by_hand = ebitda["years"][1]
    assert (D(by_hand["close"]["exact"]), D(by_hand["market_value"]["exact"]), D(by_hand["bridge"]["exact"]), D(by_hand["figure"]["exact"])) == (160, 16000, 280, 1480)
    assert (D(160) * 100 + 280) / 1480 == 11


def test_a_stored_count_always_wins_and_only_the_years_without_one_are_marked() -> None:
    # every average is far from the cover's count: were one taken for a year that has a count, its multiple would change
    handed = own_handed(with_averages(**{"2021": 50, "2022": 50, "2023": 200, "2025": 200}))
    before, after = (field(asked(own=own, counts=COUNTS))["own_multiples"] for own in (own_handed(), handed))
    assert "average_counts" not in after["figures"] and all(one["count_note"] is None for one in after["figures"]["multiples"]["ev_to_ebitda"]["years"])
    assert {key: after[key] for key in ("low", "middle", "high")} == {key: before[key] for key in ("low", "middle", "high")}
    mixed = field(asked(own=handed, counts=[COUNTS[0], COUNTS[-1]]))["own_multiples"]  # counts of Jan 2022 and Jan 2026 only, as in the test above
    years = {one["fiscal_year"]: one for one in mixed["figures"]["multiples"]["ev_to_ebitda"]["years"]}
    assert {year: one["count_note"] is not None for year, one in years.items()} == {2025: False, 2024: True, 2023: True, 2022: True, 2021: False}
    assert (years[2025]["count_day"], years[2024]["count_day"], D(years[2024]["count"]["exact"])) == ("2026-01-30", "2024-12-31", 100)
    assert D(years[2023]["multiple"]["exact"]) == (D(150) * 200 + 300) / 1275  # the average of 200, not a count: said, never mixed silently
    assert mixed["figures"]["average_counts"].startswith("No share count is stored for fiscal year 2022, 2023 and 2024; there the diluted average")


def test_the_average_is_put_across_a_split_between_the_close_and_the_years_end_like_any_count() -> None:
    # the four-for-one split on the last day of 2022, a day after the year's last close: the average of the year is counted after it
    bar = field(asked(own=own_handed(with_averages(**{"2022": 100}), splits=[["2022-12-31", "4"]]), counts=[]))["own_multiples"]
    year = next(one for one in bar["figures"]["multiples"]["ev_to_ebitda"]["years"] if one["fiscal_year"] == 2022)
    assert (year["close_day"], D(year["count"]["exact"]), D(year["multiple"]["exact"])) == ("2022-12-30", 25, 8)


# A report gives its average in the shares of its FILING day, and stage 1 keeps the newest filing's word (the review of 7bc5cb50, C1).
# Fiscal 2022 by hand: the close of Dec 30, 2022 is 480 a share, of before the four-for-one split of Jan 10, 2023; 25 million shares then.
@pytest.mark.parametrize(("average", "filed", "splits"), [
    (100, "2024-02-01", None),  # restated: a later report gives 2022's average in shares of after the split, 100; 100 / 4 = 25
    (100, "2023-02-01", None),  # the first report itself is filed after the split, so its average is 100 already; 100 / 4 = 25
    (25, "2023-02-01", []),  # no split at all: the average as filed
    (25, "2023-01-09", None),  # filed the day before the split: of before it, as filed
    (100, "2023-01-10", None),  # filed on the day of the split: of after it
])
def test_the_average_is_in_the_shares_of_the_day_its_report_was_filed(average: int, filed: str, splits: Any) -> None:
    own = own_handed(with_averages(filed={2022: filed}, **{"2022": average}), splits=splits)
    year = next(one for one in field(asked(own=own, counts=[]))["own_multiples"]["figures"]["multiples"]["ev_to_ebitda"]["years"] if one["fiscal_year"] == 2022)
    # 480 times 25 is 12,000; plus the year's 400 is 12,400; over an EBITDA of 1,550 is 8. On 100 it would be 48,400 / 1,550 = 31.2
    assert (year["close_day"], D(year["count"]["exact"]), D(year["market_value"]["exact"]), D(year["multiple"]["exact"])) == ("2022-12-30", 25, 12000, 8)
    assert year["count_day"] == "2022-12-31" and "diluted average of that year" in year["count_note"]  # it is of the year; only its shares are of the filing day
    assert (D(480) * 25 + 400) / 1550 == 8


def test_a_filing_years_after_the_year_end_still_dates_its_average_and_every_split_up_to_it_counts() -> None:
    # 2021's average, restated twice: four for one on Jan 10, 2023 and two for one on Jun 3, 2024; the report of Feb 2025 says 200
    own = own_handed(with_averages(filed={2021: "2025-02-03"}, **{"2021": 200}), splits=[["2023-01-10", "4"], ["2024-06-03", "2"], ["2025-06-02", "5"]])
    years = {one["fiscal_year"]: one for one in field(asked(own=own, counts=[]))["own_multiples"]["figures"]["multiples"]["ev_to_ebitda"]["years"]}
    assert D(years[2021]["count"]["exact"]) == 25 and D(years[2021]["multiple"]["exact"]) == 10  # 200 / 4 / 2; the split after the filing is not in it


def test_an_average_without_the_day_of_its_filing_is_no_count() -> None:
    ebitda = field(asked(own=own_handed(with_averages(filed={2023: None})), counts=[]))["own_multiples"]["figures"]["multiples"]["ev_to_ebitda"]
    assert {one["fiscal_year"]: one["reason"] for one in ebitda["left_out"]} == {2023: "Missing: a stored share count within 120 days of Dec 29, 2023 (fiscal year 2023)."}
    assert [one["fiscal_year"] for one in ebitda["years"]] == [2025, 2024, 2022, 2021]


@pytest.mark.parametrize("change", [{"filed": "2023-12-30"}, {"filed": "soon"}, "no filed", "filed on a measure"])
def test_an_average_filed_before_its_year_ended_or_with_no_place_for_the_day_is_not_read(change: Any) -> None:
    rows = with_averages()
    at = next(at for at, row in enumerate(rows) if (row["measure"], row["fiscal_year"]) == ("weighted_shares_diluted", 2023))
    if change == "no filed":
        rows[at] = {key: value for key, value in rows[at].items() if key != "filed"}
    elif change == "filed on a measure":
        rows[0] = {**rows[0], "filed": "2022-01-05"}
    else:
        rows[at] = {**rows[at], **change}
    bar = stands(asked({"closes": closes()}, handed(), own=own_handed(rows)))["own_multiples"]
    assert bar["low"] is None and bar["reason"].startswith("The company's yearly figures and year-end closes handed to the calculation could not be read: The company's own years")


# No count, so stage 1 stores no market value and no enterprise value of the year either (its `market_value` wants a count): the year's
# bridge is then stage 1's own expression, net debt plus the three lines where a report gives them (D-791, the review of 7bc5cb50).
def by_lines(year: int, net_debt: int | None = None, **lines: int) -> list[dict[str, Any]]:
    """The rows of `with_averages`, the year without stage 1's two values; its net debt and lines of the reports in their place."""
    rows = [row for row in with_averages() if (row["measure"], row["fiscal_year"]) not in (("enterprise_value", year), ("market_value", year))]
    more = {**({} if net_debt is None else {"net_debt": net_debt}), **lines}
    return [*rows, *({"measure": name, "fiscal_year": year, "period_end": f"{year}-12-31", "value": str(worth * M)} for name, worth in more.items())]


def test_a_year_without_stage_1s_market_value_takes_net_debt_and_the_lines_a_report_gives() -> None:
    # 2023 by hand: net debt 250, non-controlling interests 30, preferred shares 20, no redeemable interests filed: 300, the bridge of the table
    # above. 150 a share times 100 million is 15,000; plus 300 is 15,300; over an EBITDA of 1,275 is 12
    bar = field(asked(own=own_handed(by_lines(2023, 250, non_controlling_interests=30, preferred_shares=20)), counts=[]))["own_multiples"]
    years = {one["fiscal_year"]: one for one in bar["figures"]["multiples"]["ev_to_ebitda"]["years"]}
    assert (D(years[2023]["market_value"]["exact"]), D(years[2023]["bridge"]["exact"]), D(years[2023]["multiple"]["exact"])) == (15000, 300, 12)
    assert (D(150) * 100 + 250 + 30 + 20) / 1275 == 12 and set(years) == {2021, 2022, 2023, 2024, 2025} and bar["reason"] is None
    # more cash than debt, and no other line filed: the bridge is the net debt alone, below zero
    cash = field(asked(own=own_handed(by_lines(2023, -480)), counts=[]))["own_multiples"]["figures"]["multiples"]["ev_to_ebitda"]["years"][2]
    assert (cash["fiscal_year"], D(cash["bridge"]["exact"]), D(cash["multiple"]["exact"])) == (2023, -480, (D(15000) - 480) / 1275)


def test_without_net_debt_such_a_year_is_left_out_and_names_it() -> None:
    ebitda = field(asked(own=own_handed(by_lines(2023, non_controlling_interests=30)), counts=[]))["own_multiples"]["figures"]["multiples"]["ev_to_ebitda"]
    assert ebitda["left_out"] == [{"fiscal_year": 2023, "reason": "Missing: net debt of fiscal year 2023."}] and len(ebitda["years"]) == 4
    empty = [{**row, "value": None} if row["measure"] == "net_debt" else row for row in by_lines(2023, 250)]  # stored, and without a value
    assert field(asked(own=own_handed(empty), counts=[]))["own_multiples"]["figures"]["multiples"]["ev_to_ebitda"]["left_out"] == ebitda["left_out"]


def test_net_debt_makes_no_bridge_where_a_count_is_stored_or_stage_1_has_one_of_its_two_values() -> None:
    # a stored count, and still no enterprise value: stage 1 left it out for a reason of its own (preferred shares without their amount)
    counted = field(asked(own=own_handed(by_lines(2023, 250)), counts=COUNTS))["own_multiples"]["figures"]["multiples"]["ev_to_ebitda"]
    assert counted["left_out"] == [{"fiscal_year": 2023, "reason": "Missing: enterprise value of fiscal year 2023; market value of fiscal year 2023."}]
    rows = [row for row in with_averages() if (row["measure"], row["fiscal_year"]) != ("enterprise_value", 2023)]
    rows.append({"measure": "net_debt", "fiscal_year": 2023, "period_end": "2023-12-31", "value": str(250 * M)})
    one = field(asked(own=own_handed(rows), counts=[]))["own_multiples"]["figures"]["multiples"]["ev_to_ebitda"]
    assert one["left_out"] == [{"fiscal_year": 2023, "reason": "Missing: enterprise value of fiscal year 2023."}]


def test_where_stage_1_has_its_two_values_they_are_the_bridge_whatever_net_debt_says() -> None:
    rows = [*with_averages(), *({"measure": name, "fiscal_year": 2023, "period_end": "2023-12-31", "value": str(999 * M)} for name in ("net_debt", "preferred_shares"))]
    before, after = (field(asked(own=own_handed(given), counts=[]))["own_multiples"] for given in (with_averages(), rows))
    assert after == before


def test_without_a_count_and_without_the_average_the_year_stays_empty_and_says_what_is_missing() -> None:
    rows = [row for row in with_averages(**{"2024": 0}) if (row["measure"], row["fiscal_year"]) != ("weighted_shares_diluted", 2023)]
    rows = [{**row, "value": None} if (row["measure"], row["fiscal_year"]) == ("weighted_shares_diluted", 2022) else row for row in rows]
    ebitda = field(asked(own=own_handed(rows), counts=[]))["own_multiples"]["figures"]["multiples"]["ev_to_ebitda"]
    assert {one["fiscal_year"]: one["reason"] for one in ebitda["left_out"]} == {
        2024: "Missing: a stored share count within 120 days of Dec 31, 2024 (fiscal year 2024).",  # an average of zero is no count
        2023: "Missing: a stored share count within 120 days of Dec 29, 2023 (fiscal year 2023).",
        2022: "Missing: a stored share count within 120 days of Dec 30, 2022 (fiscal year 2022)."}
    assert [one["fiscal_year"] for one in ebitda["years"]] == [2025, 2021]


def test_an_average_alone_makes_no_fiscal_year() -> None:
    bar = field(asked(own=own_handed(with_averages([])), counts=[]))["own_multiples"]
    assert bar["low"] is None and "ZZFORG: no fiscal year is stored." in bar["reason"] and "average_counts" not in bar["figures"]


# -------------------------------------------------------------------------- a young company (the review of 2027-01-01)
def test_a_company_with_two_complete_fiscal_years_is_told_that_two_are_stored_not_that_none_is() -> None:
    two = [row for row in own_years() if row["fiscal_year"] >= 2024]
    bar = field(asked(own=own_handed(two), counts=COUNTS))["own_multiples"]
    ebitda = bar["figures"]["multiples"]["ev_to_ebitda"]
    assert len(ebitda["years"]) == 2 and ebitda["left_out"] == [] and bar["low"] is None
    assert ebitda["reason"] == "EV/EBITDA: fewer than three fiscal years have it. ZZFORG: only 2 fiscal years are stored, and the rule needs three."
    assert "no fiscal year is stored" not in bar["reason"]
    one = field(asked(own=own_handed([row for row in two if row["fiscal_year"] == 2025 and row["measure"] != "ebitda"]), counts=COUNTS))["own_multiples"]
    assert one["figures"]["multiples"]["ev_to_ebitda"]["reason"] == (
        "EV/EBITDA: fewer than three fiscal years have it. ZZFORG: only 1 fiscal year is stored, and the rule needs three. Missing: EBITDA of fiscal year 2025.")


# ------------------------------------------------- what the entry says of its own years (the review of cd9b8eb6, C1, C2 and C4)
def weakness_of(own: Any, counts: Any) -> str:
    """Without the sentence on what Base's bridge counts beyond stage 1's (the tests of the basis above hold that one)."""
    return field(asked(own=own, counts=counts))["own_multiples"]["figures"]["weakness"].split(" Base also ")[0]


def test_the_weakness_names_the_stored_count_and_the_stored_enterprise_value_only_where_every_year_has_them() -> None:
    assert weakness_of(own_handed(), COUNTS) == beside.OWN_WEAKNESS  # the sentence as it was, where it is true of every year


def test_years_on_the_average_are_not_said_to_have_a_count_from_the_cover() -> None:
    # no count at all: the share count of every year is the year's average, and the bridge is stage 1's stored one
    said = weakness_of(own_handed(with_averages()), [])
    assert said == (
        "Known weakness: for fiscal year 2021, 2022, 2023, 2024 and 2025 the share count is the diluted average of that whole year, not a "
        "count of a day, so it is not the number of shares on the day of the close it is multiplied with. The debt and cash of fiscal year "
        "2021, 2022, 2023, 2024 and 2025 are those the site counts in its stored enterprise value of that fiscal year.")
    assert "cover" not in said and "nearest" not in said and "net debt" not in said


def test_a_year_whose_bridge_is_net_debt_and_the_reports_lines_says_so_and_the_other_years_keep_their_own_sentences() -> None:
    # counts of Jan 2022 and Jan 2026 only: 2021 and 2025 have a stored count, 2022 to 2024 the average; 2023 has no enterprise value of
    # stage 1's, so its bridge is net debt 250 plus non-controlling interests 30 and preferred shares 20
    own = own_handed(by_lines(2023, 250, non_controlling_interests=30, preferred_shares=20))
    assert weakness_of(own, [COUNTS[0], COUNTS[-1]]) == (
        "Known weakness: for fiscal year 2021 and 2025 the share count of the year end is the stored count nearest to it, from the cover or "
        "the balance sheet of a report, a few days or weeks away from the close it is multiplied with; both days are given for each year. "
        "For fiscal year 2022, 2023 and 2024 the share count is the diluted average of that whole year, not a count of a day, so it is "
        "not the number of shares on the day of the close it is multiplied with. "
        "The debt and cash of fiscal year 2021, 2022, 2024 and 2025 are those the site counts in its stored enterprise value of that fiscal year. "
        "The debt and cash of fiscal year 2023 are the stored net debt of that year plus the non-controlling interests, redeemable interests "
        "and preferred shares that a report gives at the year's end: the site stores no enterprise value of a year without a share count.")


def test_a_year_made_of_net_debt_without_a_stored_amount_of_preferred_shares_says_that_none_could_be_checked() -> None:
    # 2023 from net debt alone: no row of preferred shares. Nothing stored tells "shown without an amount" from "none filed" for a past
    # year, so the year is used and the entry says so; with the amount stored (the test above) the sentence is not there
    said = weakness_of(own_handed(by_lines(2023, 250)), [])
    assert said.endswith("For fiscal year 2023 no amount of preferred shares is stored and none is counted: what is stored does not tell a "
                         "report that shows preferred shares without their amount from a report that has none.")
    assert "no amount of preferred shares" not in weakness_of(own_handed(by_lines(2023, 250, preferred_shares=20)), [])


def test_preferred_shares_shown_without_their_amount_leave_the_year_out_and_name_it_never_a_silent_nought() -> None:
    # the stored document says it of the newest fiscal year. 2025 from net debt 260: without the mark 190 x 100 + 260 over 1,605 is 12
    own = beside.read_own(own_handed(by_lines(2025, 260)))
    assert own is not None
    with exact():
        plain = beside.own_multiple(own, (), "ev_to_ebitda", None, D(0), D(1), "ZZFORG")
        marked = beside.own_multiple(own, (), "ev_to_ebitda", None, D(0), D(1), "ZZFORG", dt.date(2025, 12, 31))
        other = beside.own_multiple(own, (), "ev_to_ebitda", None, D(0), D(1), "ZZFORG", dt.date(2024, 12, 31))  # 2024 has stage 1's own bridge
        stored = beside.read_own(own_handed(by_lines(2025, 240, preferred_shares=20)))
        assert stored is not None
        with_amount = beside.own_multiple(stored, (), "ev_to_ebitda", None, D(0), D(1), "ZZFORG", dt.date(2025, 12, 31))
    assert plain["years"][0]["fiscal_year"] == 2025 and plain["years"][0]["multiple"] == 12 and plain["left_out"] == []
    assert [one["fiscal_year"] for one in marked["years"]] == [2024, 2023, 2022, 2021]
    assert marked["left_out"] == [{"fiscal_year": 2025, "reason": "Missing: the amount of the preferred shares of fiscal year 2025: the report shows "
                                                                   "preferred shares and not their amount."}]
    assert other["years"] == plain["years"] and with_amount["years"][0]["multiple"] == 12 and with_amount["left_out"] == []


def test_the_document_hands_its_mark_of_missing_preferred_shares_to_the_entries() -> None:
    # the stored document says that the newest report shows preferred shares without their amount. With nothing more there is no value of
    # Base and so no entry; with the owner's own amount Base has a value, and the year's own bridge still has no amount to count
    document = {**SAMPLE["ZZFORG"]["request"]["document"], "counts": [], "preferred_missing": True, "preferred_shares": None}
    plain = {**SAMPLE["ZZFORG"]["request"], "settings": {"searches": False, "lab": ["views"]}, "document": document, "own": own_handed(by_lines(2025, 260))}
    assert field(service_answer(plain, KNOWN))["own_multiples"]["reason"] == "Base has no value of one share, so there is no bridge and no share count to go by."
    ebitda = field(service_answer({**plain, "values": {"shared": {"preferred_shares": "5"}}}, KNOWN))["own_multiples"]["figures"]["multiples"]["ev_to_ebitda"]
    assert [one["fiscal_year"] for one in ebitda["years"]] == [2024, 2023, 2022, 2021]
    assert ebitda["left_out"] == [{"fiscal_year": 2025, "reason": "Missing: the amount of the preferred shares of fiscal year 2025: the report shows "
                                                                   "preferred shares and not their amount."}]
    filed = {**document, "preferred_missing": False}  # a report without the line: the year is made, and the entry says what could not be checked
    made = field(service_answer({**plain, "document": filed}, KNOWN))["own_multiples"]["figures"]
    assert [one["fiscal_year"] for one in made["multiples"]["ev_to_ebitda"]["years"]][0] == 2025 and "For fiscal year 2025 no amount of preferred shares is stored" in made["weakness"]


@pytest.mark.parametrize(("close_day", "count"), [("2022-12-30", 25), ("2022-12-31", 100)])
def test_a_close_on_the_day_of_the_split_is_of_shares_after_it(close_day: str, count: int) -> None:
    # four for one on Dec 31, 2022; 2022's average is 100, filed after the split. A close of the day before is of shares before it:
    # 100 / 4 = 25. A close ON the day of the split is quoted in the new shares already: the 100 stand as filed
    closes = [row for row in YEAR_CLOSES if not row[0].startswith("2022")] + [[close_day, "480.00", "1" if close_day != "2022-12-31" else "4"]]
    own = own_handed(with_averages(**{"2022": 100}), closes=sorted(closes), splits=[["2022-12-31", "4"]])
    year = next(one for one in field(asked(own=own, counts=[]))["own_multiples"]["figures"]["multiples"]["ev_to_ebitda"]["years"] if one["fiscal_year"] == 2022)
    assert (year["close_day"], D(year["count"]["exact"])) == (close_day, count)
    assert D(year["market_value"]["exact"]) == 480 * count


def test_a_stored_count_of_before_a_split_meets_a_close_on_the_day_of_the_split_in_the_new_shares() -> None:
    day = dt.date(2022, 12, 31)
    counts, splits = ((dt.date(2022, 12, 20), D(25)),), ((day, D(4)),)
    assert beside.count_near(counts, splits, day) == (dt.date(2022, 12, 20), 100)  # on the day of the split: times four
    assert beside.count_near(counts, splits, dt.date(2022, 12, 30)) == (dt.date(2022, 12, 20), 25)  # the day before: as counted
    assert beside.count_near(((dt.date(2023, 1, 27), D(100)),), splits, day) == (dt.date(2023, 1, 27), 100)  # a later count, a close on the day: both after it


# ------------------------------------- a quarter that assumes no second change within the year (SPEC-0027 §4o, AC-2734)
def marked(rows: list[dict[str, Any]], item: str, end: str) -> list[dict[str, Any]]:
    """The same quarters, one line of one quarter with the mark stage 1 gave it."""
    return [{**row, "assumes": True} if (row["item"], row["quarter_end"]) == (item, end) else row for row in rows]


def test_twelve_months_built_on_a_marked_quarter_carry_the_mark_and_so_does_each_multiple_of_them() -> None:
    plain = field(asked(peers=handed(), own=own_handed(), counts=COUNTS))
    assert all("assumes" not in plain[rid]["figures"] for rid in ("peers_ev_to_ebitda", "peers_ev_to_revenue", "peers_price_to_earnings", "own_multiples"))
    # the company's depreciation of the second of its four quarters is marked: EBITDA is built on it, revenue and net income are not
    own = marked(OWN, "depreciation_amortisation", QUARTERS[1][1])
    got = field(asked(peers=handed(own=own), own=own_handed(quarters=own), counts=COUNTS))
    said = (f"ZZFORG: the last twelve months hold a figure that assumes no second change within the year: depreciation and amortisation of the quarter "
            f"ended {beside.in_words(dt.date.fromisoformat(QUARTERS[1][1]))}. The company's quarters table says from which amounts it is made.")
    assert got["peers_ev_to_ebitda"]["figures"]["assumes"] == said and got["own_multiples"]["figures"]["assumes"] == said  # EV/EBITDA is the one shown
    assert "assumes" not in got["peers_ev_to_revenue"]["figures"] and "assumes" not in got["peers_price_to_earnings"]["figures"]
    for rid in ("peers_ev_to_ebitda", "own_multiples"):  # a warning removes no value
        assert {key: got[rid][key] for key in ("low", "middle", "high")} == {key: plain[rid][key] for key in ("low", "middle", "high")}


def test_a_peers_marked_quarter_is_said_with_the_peers_name_and_only_in_the_multiple_built_on_it() -> None:
    peers = handed()
    peers["peers"][1]["quarters"] = marked(peers["peers"][1]["quarters"], "net_income", QUARTERS[3][1])
    got = field(asked(peers=peers))
    assert got["peers_price_to_earnings"]["figures"]["assumes"].startswith("PEER2: the last twelve months hold a figure that assumes no second change within the year: net income of the quarter ended ")
    assert "assumes" not in got["peers_ev_to_ebitda"]["figures"]


def test_a_quarter_older_than_the_four_of_the_twelve_months_marks_nothing() -> None:
    rows = beside.read_quarters(marked(OWN, "revenue", QUARTERS[0][1]), "rows")
    assert beside.assumed(rows, ("revenue",), "ZZFORG") is not None and beside.assumed(rows, ("net_income",), "ZZFORG") is None
    older = beside.Row("revenue", "quarter", rows[0].start - dt.timedelta(days=92), rows[0].start - dt.timedelta(days=1), D(1), None, None, True)
    assert beside.assumed((*[row for row in rows if not row.assumes], *beside.read_quarters(OWN, "rows")[:0], older), ("revenue",), "ZZFORG") is None


def narrow(rows: list[dict[str, Any]], end: str) -> list[dict[str, Any]]:
    """The same quarters, one depreciation as stage 1 gives it where the report does not name the amortisation."""
    return [{**row, "narrow": True} if (row["item"], row["quarter_end"]) == ("depreciation_amortisation", end) else row for row in rows]


def test_an_ebitda_that_lacks_an_unnamed_amortisation_says_so_in_each_multiple_built_on_it() -> None:
    """AC-2734: "its twelve-month EBITDA 185,891, marked as lacking the unnamed amortisation". The value stays as it is."""
    plain = field(asked(peers=handed(), own=own_handed(), counts=COUNTS))
    own = narrow(OWN, QUARTERS[1][1])
    got = field(asked(peers=handed(own=own), own=own_handed(quarters=own), counts=COUNTS))
    said = (f"ZZFORG: the last twelve months hold depreciation alone where the report does not name the amortisation of intangible assets (the quarter ended "
            f"{beside.in_words(dt.date.fromisoformat(QUARTERS[1][1]))}). The twelve months lack that amortisation.")
    for rid in ("peers_ev_to_ebitda", "own_multiples"):
        assert got[rid]["figures"]["assumes"] == said, rid
        assert {key: got[rid][key] for key in ("low", "middle", "high")} == {key: plain[rid][key] for key in ("low", "middle", "high")}
    assert "assumes" not in got["peers_ev_to_revenue"]["figures"] and "assumes" not in got["peers_price_to_earnings"]["figures"]
    both = marked(own, "depreciation_amortisation", QUARTERS[1][1])
    told = field(asked(peers=handed(own=both), own=own_handed(quarters=both), counts=COUNTS))["peers_ev_to_ebitda"]["figures"]["assumes"]
    assert told.endswith(said) and "assumes no second change within the year" in told  # one does not hide the other


@pytest.mark.parametrize("item,mark", [("depreciation_amortisation", False), ("depreciation_amortisation", "yes"), ("revenue", True)])
def test_only_a_depreciation_can_lack_the_amortisation(item: str, mark: Any) -> None:
    rows = [{**row, "narrow": mark} if row["item"] == item else row for row in OWN]
    with pytest.raises(beside.NotADocument, match="only depreciation can stand without the amortisation"):
        beside.read_quarters(rows, "rows")


@pytest.mark.parametrize("mark", [False, "yes", 1, None])
def test_the_mark_is_there_or_it_is_not(mark: Any) -> None:
    rows = [{**row, "assumes": mark} if at == 0 else row for at, row in enumerate(OWN)]
    with pytest.raises(beside.NotADocument, match="the mark of an assumption is there or it is not"):
        beside.read_quarters(rows, "rows")
    assert beside.read_quarters(marked(OWN, "revenue", QUARTERS[0][1]), "rows")[0].assumes and not beside.read_quarters(OWN, "rows")[0].assumes
