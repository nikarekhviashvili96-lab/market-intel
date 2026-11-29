"""SPEC-0003 REQ-305: the FMP dividend-adjusted EOD parser (ingest/fmp.py), on an answer shaped like the real one
(seen 2026-11-29 for SPY through the owner's FMP connection)."""

from __future__ import annotations

import datetime as dt
from decimal import Decimal

import pytest

from ingest.fmp import parse_prices
from ingest.georgia import GeorgiaParseError  # FmpParseError and the shared checks both raise it

ANSWER = [
    {"symbol": "SPY", "date": "2026-11-27", "adjOpen": 725.86, "adjHigh": 729.15, "adjLow": 719.61, "adjClose": 728.32,
     "volume": 40442229},
    {"symbol": "SPY", "date": "2026-11-25", "adjOpen": 703.2, "adjHigh": 718.43, "adjLow": 695.45, "adjClose": 716.7,
     "volume": 73112800},
]


def test_adjusted_close_by_date_oldest_first() -> None:
    obs = parse_prices(ANSWER, "SPY").observations
    assert [(o.date, o.value) for o in obs] == [
        (dt.date(2026, 11, 25), Decimal("716.7")),
        (dt.date(2026, 11, 27), Decimal("728.32")),
    ]


@pytest.mark.parametrize(
    "bad",
    [
        {"Error Message": "Invalid API KEY. Feel free to create a Free API Key."},  # FMP's error body
        [],  # empty
        [dict(ANSWER[0], symbol="QQQ")],  # another symbol
        [dict(ANSWER[0], adjClose="n/a")],  # not a number
        [dict(ANSWER[0], adjClose=0)],  # not a price
        [ANSWER[0], dict(ANSWER[0], adjClose=700)],  # one date, two values
        [dict(ANSWER[0], date="27/11/2026")],  # not a date
    ],
)
def test_refuses_anything_else(bad: object) -> None:
    with pytest.raises(GeorgiaParseError):
        parse_prices(bad, "SPY")


def test_a_symbol_outside_the_plan_is_named_as_such_without_the_key() -> None:
    import httpx

    from ingest.fmp import PLAN_LIMIT, fmp_fetch
    from ingest.job import SourceError

    key = "k3y-123"
    body = f"Premium Query Parameter: 'symbol' QQQ is not available under your current subscription. apikey={key}"
    client = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(402, text=body)))
    with pytest.raises(SourceError) as err:
        fmp_fetch(client, key, "QQQ")(dt.date(2026, 1, 1), dt.date(2026, 11, 29))
    assert str(err.value).startswith(PLAN_LIMIT)
    assert "QQQ" in str(err.value) and "not available" in str(err.value)
    assert key not in str(err.value)
