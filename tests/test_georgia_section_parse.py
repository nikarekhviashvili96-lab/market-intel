"""SPEC-0012: the new Georgia parsers (ingest/georgia.py) on saved real answers (tests/fixtures/georgia, fetched
2026-12-12; long JSON lists trimmed to their first 40 and last 3 entries, nothing else changed): the Pension Fund of
Georgia's net assets, unit prices and monthly statistics items, and Geostat's labour-force and real-GDP workbooks."""

from __future__ import annotations

import datetime as dt
import json
from decimal import Decimal
from pathlib import Path

import pytest

from ingest.georgia import (
    FundStats,
    GeorgiaParseError,
    _GDP_LINK,
    _LABOUR_LINK,
    _media_link,
    parse_gdp_growth_xlsx,
    parse_pfg_navs,
    parse_pfg_stats_item,
    parse_pfg_unit_prices,
    parse_unemployment_xlsx,
    stats_candidates,
    stats_series,
)

FIX = Path(__file__).parent / "fixtures" / "georgia"


def _json(name: str) -> object:
    return json.loads((FIX / name).read_text(encoding="utf-8"))


# ── Pension Fund: net assets and unit prices (api7.pensions.ge) ─────────────────────────────────────────────────────
def test_navs_by_tbilisi_date_launch_zero_left_out() -> None:
    obs = parse_pfg_navs(_json("pfg_navs.json")).observations
    assert len(obs) == 42  # 43 entries, the launch day's 0 left out
    assert obs[0].date == dt.date(2019, 1, 8)
    assert (obs[-1].date, obs[-1].value) == (dt.date(2026, 12, 11), Decimal("10364909364.89"))
    assert all(o.value > 0 for o in obs)


def test_navs_refuse_bad_answers() -> None:
    for bad in ({"status": "error"}, [{"date": "2026-12-11T08:00:00Z", "nav": "n/a"}],
                [{"date": "2026-12-11T08:00:00Z", "nav": -5}], [{"nav": 5}], []):
        with pytest.raises(GeorgiaParseError):
            parse_pfg_navs(bad)


def test_unit_prices_per_portfolio() -> None:
    payload = _json("pfg_portfolios.json")
    cons = parse_pfg_unit_prices(payload, 1).observations
    dyn = parse_pfg_unit_prices(payload, 3).observations
    assert (cons[0].date, cons[0].value) == (dt.date(2019, 1, 7), Decimal("10"))
    assert (cons[-1].date, cons[-1].value) == (dt.date(2026, 12, 11), Decimal("21.2892"))
    assert (dyn[0].date, dyn[0].value) == (dt.date(2023, 8, 7), Decimal("10"))
    assert (dyn[-1].date, dyn[-1].value) == (dt.date(2026, 12, 11), Decimal("14.3317"))
    with pytest.raises(GeorgiaParseError):
        parse_pfg_unit_prices(payload, 9)  # no such portfolio
    with pytest.raises(GeorgiaParseError):
        parse_pfg_unit_prices([{"portfolioId": 1, "netAssetValue": [{"navDate": "2026-12-11T08:00:00Z",
                                                                       "closingUnitPrice": 0}]}], 1)


# ── Pension Fund: the monthly statistics items (site-api.pensions.ge, Georgian text) ────────────────────────────────
@pytest.mark.parametrize(("published", "expected"), [
    ("2026-12-09", FundStats(dt.date(2026, 11, 1), Decimal(1_797_000), Decimal(39_208), Decimal("209079350.37"))),
    ("2026-04-08", FundStats(dt.date(2026, 3, 1), Decimal(1_727_000), Decimal(30_138), Decimal("145500000"))),
    ("2026-03-09", FundStats(dt.date(2026, 2, 1), Decimal(1_720_000), Decimal(28_882), Decimal("137200000"))),
    ("2025-03-11", FundStats(dt.date(2025, 2, 1), Decimal(1_597_000), Decimal(17_085), Decimal("70600000"))),
    ("2024-10-11", FundStats(dt.date(2024, 9, 1), Decimal(1_557_000), Decimal(13_270), Decimal("49900000"))),
    ("2024-04-11", FundStats(dt.date(2024, 3, 1), Decimal(1_503_000), Decimal(8_958), Decimal("29257490.28"))),
    ("2024-01-12", FundStats(dt.date(2023, 12, 1), Decimal(1_477_000), Decimal(7_095), Decimal("21557544.86"))),
    ("2023-11-13", FundStats(dt.date(2023, 10, 1), Decimal(1_457_000), Decimal(6_139), Decimal("17515264.33"))),
])
def test_stats_items_in_every_wording_seen(published: str, expected: FundStats) -> None:
    got = parse_pfg_stats_item(_json(f"pfg_stats_{published}.json"), dt.date.fromisoformat(published))
    assert got == expected


def test_a_news_item_that_is_not_statistics_is_none_and_a_bad_answer_refused() -> None:
    other = {"result": {"text": "<p>საპენსიო ფონდის სამივე პორტფელმა დადებითი შედეგი აჩვენა.</p>"}}
    assert parse_pfg_stats_item(other, dt.date(2026, 12, 9)) is None
    with pytest.raises(GeorgiaParseError):
        parse_pfg_stats_item({"message": "ჩანაწერი არ მოიძებნა"}, dt.date(2026, 12, 9))
    implausible = {"result": {"text": "მონაწილეთა რაოდენობა 90 მილიონ 1 ათასი"}}
    with pytest.raises(GeorgiaParseError):
        parse_pfg_stats_item(implausible, dt.date(2026, 12, 9))


def test_candidates_from_the_news_list_newest_first() -> None:
    found = stats_candidates(_json("pfg_news_list.json"), dt.date(2026, 10, 1))
    assert found[0] == (dt.date(2026, 12, 9), "Statistical-data-of-the-Pension-Fund-of-Georgia-as-of-November30")
    assert [d for d, _ in found] == sorted((d for d, _ in found), reverse=True)
    assert all(d >= dt.date(2026, 10, 1) for d, _ in found)
    with pytest.raises(GeorgiaParseError):
        stats_candidates({"result": "nope"}, dt.date(2026, 1, 1))


def test_stats_series_one_point_per_month_and_a_changed_wording_fails() -> None:
    items = [(dt.date.fromisoformat(p), parse_pfg_stats_item(_json(f"pfg_stats_{p}.json"), dt.date.fromisoformat(p)))
             for p in ("2026-12-09", "2026-04-08", "2024-01-12")]
    obs = stats_series(items, "participants").observations
    assert [(o.date, o.value) for o in obs] == [
        (dt.date(2023, 12, 1), Decimal(1_477_000)), (dt.date(2026, 3, 1), Decimal(1_727_000)),
        (dt.date(2026, 11, 1), Decimal(1_797_000)),
    ]
    with pytest.raises(GeorgiaParseError):  # the newest candidate no longer reads as a statistics item
        stats_series([(dt.date(2027, 1, 9), None), *items], "participants")


# ── Geostat: unemployment (annual) and real GDP growth (quarterly) ─────────────────────────────────────────────────
def test_unemployment_rate_by_year() -> None:
    obs = parse_unemployment_xlsx((FIX / "geostat_labour_force.xlsx").read_bytes()).observations
    assert obs[0].date == dt.date(1998, 1, 1)
    assert (obs[-1].date, obs[-1].value) == (dt.date(2025, 1, 1), Decimal("13.8815"))
    assert len(obs) == 28


def test_gdp_growth_by_quarter_annual_columns_left_out() -> None:
    obs = parse_gdp_growth_xlsx((FIX / "geostat_real_gdp_growth.xlsx").read_bytes()).observations
    assert obs[0].date == dt.date(2011, 1, 1)
    assert (obs[-1].date, obs[-1].value) == (dt.date(2026, 4, 1), Decimal("6.7047"))  # "II 26*", preliminary
    assert (obs[-3].date, obs[-3].value) == (dt.date(2025, 10, 1), Decimal("7.6143"))  # "IV 25"; "2025" is skipped
    assert all(o.date.month in (1, 4, 7, 10) for o in obs)


def test_geostat_workbooks_refuse_another_file_and_links_are_read_off_the_page() -> None:
    for parse in (parse_unemployment_xlsx, parse_gdp_growth_xlsx):
        with pytest.raises(GeorgiaParseError):
            parse(b"not a zip file")
    page = '<a href="/media/78735/01-Labour-Force-Indicators.xlsx">x</a><a href="/media/84073/06_Real-GDP-Growth.xlsx">y</a>'
    assert _media_link(page, _LABOUR_LINK, "x") == "https://www.geostat.ge/media/78735/01-Labour-Force-Indicators.xlsx"
    assert _media_link(page, _GDP_LINK, "x") == "https://www.geostat.ge/media/84073/06_Real-GDP-Growth.xlsx"
    with pytest.raises(GeorgiaParseError):
        _media_link("<html>moved</html>", _GDP_LINK, "x")
