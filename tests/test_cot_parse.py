"""SPEC-0009 REQ-901: the CFTC Commitments of Traders parser — rows as the Public Reporting API returns them (field
names and values copied from a live answer of 2026-12-11), one report per Tuesday, a changed answer fails loudly."""

from __future__ import annotations

import datetime as dt

import pytest

from ingest import cot

TFF_ROWS = [  # E-mini S&P 500, Traders in Financial Futures (gpe5-46if): leveraged funds
    {"report_date_as_yyyy_mm_dd": "2026-12-01T00:00:00.000", "cftc_contract_market_code": "13874A",
     "lev_money_positions_long": "181845", "lev_money_positions_short": "430205"},
    {"report_date_as_yyyy_mm_dd": "2026-11-24T00:00:00.000", "cftc_contract_market_code": "13874A",
     "lev_money_positions_long": "209829", "lev_money_positions_short": "442266"},
]
LEGACY_ROWS = [  # Gold, Legacy (6dca-aqww): non-commercial
    {"report_date_as_yyyy_mm_dd": "2026-12-01T00:00:00.000", "cftc_contract_market_code": "088691",
     "noncomm_positions_long_all": "205002", "noncomm_positions_short_all": "53764"},
]


def test_parse_financial_and_legacy_reports() -> None:
    spx = cot.parse(TFF_ROWS, cot.CONTRACTS["SPX"])
    assert spx == [cot.Report(dt.date(2026, 11, 24), 209829, 442266), cot.Report(dt.date(2026, 12, 1), 181845, 430205)]
    gold = cot.parse(LEGACY_ROWS, cot.CONTRACTS["GOLD"])
    assert gold == [cot.Report(dt.date(2026, 12, 1), 205002, 53764)]


@pytest.mark.parametrize("rows", [
    {"error": "x"},
    [{**TFF_ROWS[0], "cftc_contract_market_code": "209742"}],  # another contract
    [{k: v for k, v in TFF_ROWS[0].items() if k != "lev_money_positions_short"}],  # a field missing
    [{**TFF_ROWS[0], "lev_money_positions_long": "n/a"}],
])
def test_a_changed_answer_is_an_error(rows: object) -> None:
    with pytest.raises(cot.CotError):
        cot.parse(rows, cot.CONTRACTS["SPX"])


def test_the_query_asks_for_one_contract_since_a_date() -> None:
    q = cot.params(cot.CONTRACTS["OIL"], dt.date(2023, 10, 1))
    assert q["$where"] == "cftc_contract_market_code='067651' AND report_date_as_yyyy_mm_dd >= '2023-10-01'"
    assert "noncomm_positions_long_all" in q["$select"]
    assert {c.dataset.id for c in cot.CONTRACTS.values()} == {"gpe5-46if", "6dca-aqww"}
    assert len(cot.CONTRACTS) == 7


class Conn:
    def __init__(self) -> None:
        self.sql: list[tuple[str, tuple]] = []

    def transaction(self) -> "Conn":
        return self

    def __enter__(self) -> "Conn":
        return self

    def __exit__(self, *a: object) -> None:
        return None

    def execute(self, sql: str, params: tuple = ()) -> "Conn":
        self.sql.append((sql, params))
        self.rowcount = 1
        return self


class Client:
    def __init__(self, fail: bool = False) -> None:
        self.fail = fail

    def get(self, url: str, params: dict, timeout: int) -> object:
        code = params["$where"].split("'")[1]
        rows = [{**TFF_ROWS[0], "cftc_contract_market_code": code, "noncomm_positions_long_all": "1",
                 "noncomm_positions_short_all": "2"}]
        return type("R", (), {"status_code": 500 if self.fail else 200, "json": lambda self: rows})()


def test_run_stores_every_contract_then_one_run_record() -> None:
    now = lambda: dt.datetime(2026, 12, 11, tzinfo=dt.timezone.utc)  # noqa: E731
    conn = Conn()
    assert cot.run(conn, Client(), now) == ("success", 7, None)
    assert [s for s, _ in conn.sql].count(cot.SQL_STORE) == 7
    assert "core.job_runs" in conn.sql[-1][0] and conn.sql[-1][1][-1] == 7  # the run record last, with the count
    conn = Conn()
    result, added, error = cot.run(conn, Client(fail=True), now)
    assert (result, added) == ("failed", 0) and error == "CotError: HTTP 500"
    assert len(conn.sql) == 1 and "'failed'" in conn.sql[0][0]
