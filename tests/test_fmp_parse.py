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
