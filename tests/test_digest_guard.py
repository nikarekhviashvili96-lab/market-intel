"""SPEC-0008 AC-802: the guard — a good digest passes; a made-up number, a wrong sign, an unknown or missing headline
id and a broken shape are each rejected; Claude's answer is read from the action's execution file; a rejected digest
is stored as rejected and the command fails without printing the digest."""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest

from ingest import digest_guard as G

FACTS = {
    "as_of": "2026-12-10",
    "since": "2026-12-09T03:00:00+00:00",
    "series": [
        {"id": "SPY", "name": "S&P 500 (SPY)", "level_text": "620.00",
         "moves": {"1D": {"text": "+1.23%"}, "1W": {"text": "-0.40%"}, "1M": {"text": "+3.10%"}}, "z_text": "2.4"},
        {"id": "DGS10", "name": "US 10-Year Treasury Yield", "level_text": "4.31%",
         "moves": {"1D": {"text": "+23 bp"}, "1W": {"text": "-5 bp"}}, "z_text": "1.1"},
        {"id": "2s10s", "name": "US 2s10s Spread (10Y − 2Y)", "level_text": "72 bp", "moves": {}},
    ],
    "notable": [{"id": "SPY", "name": "S&P 500 (SPY)", "move_text": "+1.23%", "z_text": "2.4"}],
    "releases": [{"id": "PAYEMS", "name": "US Nonfarm Payrolls", "period": "2026-11-01", "value_text": "+119k"}],
    "headlines": [
        {"id": "n0000aaaa", "title": "Fed holds rates", "source": "Wire", "category": "general"},
        {"id": "n0000bbbb", "title": "Oil slips", "source": "Wire", "category": "general"},
    ],
    "radar": [],
}

GOOD = {
    "headline": "Stocks jump 1.23% as the 10-year yield climbs to 4.31%",
    "bullets": [
        "The S&P 500 rose 1.23% on the day, a 2.4-sigma move, and is up 3.10% over the month.",
        "The 10-year Treasury yield rose 23 bp to 4.31%; over the week it is still 5 bp lower.",
        "The 2s10s spread stands at 72 bp, a steeper curve than a year ago.",
        "Payrolls grew by +119k in November, keeping the labour market firm.",
    ],
    "watch_next": "Whether the 10-year holds above 4.31% into next week's data.",
    "sentiment": [
        {"id": "n0000aaaa", "label": "Neutral", "confidence": 0.6, "assets": ["DGS10", "SPY"], "reason": "A hold was expected."},
        {"id": "n0000bbbb", "label": "Bearish", "confidence": 0.7, "assets": ["BNO"], "reason": "Lower oil prices weigh on energy."},
    ],
}


def bad(**change: object) -> dict:
    d = copy.deepcopy(GOOD)
    d.update(change)
    return d


def test_a_good_digest_passes() -> None:
    v = G.check(GOOD, FACTS)
    assert v.ok, v.problems


def test_a_made_up_number_is_rejected() -> None:
    d = bad(bullets=[*GOOD["bullets"][:3], "Payrolls grew by 250k in November, far above forecasts."])
    v = G.check(d, FACTS)
    assert not v.ok
    assert v.rules == ["numbers"]
    assert "250k is not a number in the facts" in v.problems[0]


def test_a_number_in_a_reason_is_checked_too() -> None:
    d = copy.deepcopy(GOOD)
    d["sentiment"][1]["reason"] = "Brent fell 7.5% this week."
    assert G.check(d, FACTS).rules == ["numbers"]


def test_a_rounded_or_unit_swapped_number_is_rejected() -> None:
    assert G.check(bad(headline="Stocks up 1.2% today"), FACTS).rules == ["numbers"]  # facts say 1.23%
    assert G.check(bad(headline="Yields up 23% today"), FACTS).rules == ["numbers"]  # 23 bp, not 23 %


def test_a_wrong_sign_is_rejected_but_an_unsigned_number_passes() -> None:
    assert G.check(bad(headline="Stocks fell -1.23% today"), FACTS).rules == ["numbers"]
    assert G.check(bad(headline="Stocks moved 1.23% today"), FACTS).ok
    assert G.check(bad(headline="Stocks moved −0.40% this week"), FACTS).ok  # a Unicode minus is a minus


def test_numbers_inside_names_are_not_numbers() -> None:
    assert G.tokens("DGS10 and id n3f2a9c10 on 2026-12-10") == [
        G.Token("", "2026", ""), G.Token("", "12", ""), G.Token("", "10", "")
    ]
    assert G.tokens("+1,234.5 bp and 23bps and +119k") == [
        G.Token("+", "1234.5", "bp"), G.Token("", "23", "bp"), G.Token("+", "119", "k")
    ]


@pytest.mark.parametrize(
    ("change", "rule"),
    [
        ({"headline": "One two three four five six seven eight nine ten eleven twelve thirteen"}, "headline"),
        ({"bullets": GOOD["bullets"][:3]}, "bullets"),
        ({"bullets": [*GOOD["bullets"], "a", "b", "c"]}, "bullets"),
        ({"watch_next": "two\nlines"}, "watch_next"),
        ({"sentiment": GOOD["sentiment"][:1]}, "sentiment ids"),
        ({"sentiment": [*GOOD["sentiment"], {**GOOD["sentiment"][0], "id": "n9999zzzz"}]}, "sentiment ids"),
        ({"sentiment": [GOOD["sentiment"][0], GOOD["sentiment"][0]]}, "sentiment ids"),
        ({"sentiment": [{**GOOD["sentiment"][0], "label": "Positive"}, GOOD["sentiment"][1]]}, "sentiment"),
        ({"sentiment": [{**GOOD["sentiment"][0], "confidence": 1.5}, GOOD["sentiment"][1]]}, "sentiment"),
        ({"sentiment": [{**GOOD["sentiment"][0], "assets": "SPY"}, GOOD["sentiment"][1]]}, "sentiment"),
    ],
)
def test_shape_rules(change: dict, rule: str) -> None:
    v = G.check(bad(**change), FACTS)
    assert rule in v.rules, v.problems


def test_not_an_object() -> None:
    assert G.check(["x"], FACTS).rules == ["shape"]


def write(tmp: Path, messages: object) -> str:
    p = tmp / "execution.json"
    p.write_text(json.dumps(messages), encoding="utf-8")
    return str(p)


def test_execution_file_structured_output_and_model(tmp_path: Path) -> None:
    path = write(tmp_path, [
        {"type": "system", "subtype": "init", "model": "claude-sonnet-5-5"},
        {"type": "assistant", "message": {}},
        {"type": "result", "subtype": "success", "result": "", "structured_output": GOOD},
    ])
    assert G.read_execution(path) == (GOOD, "claude-sonnet-5-5")


def test_execution_file_text_result_and_missing(tmp_path: Path) -> None:
    path = write(tmp_path, [{"type": "result", "result": "```json\n" + json.dumps(GOOD) + "\n```"}])
    assert G.read_execution(path)[0] == GOOD
    assert G.read_execution(write(tmp_path, [{"type": "assistant"}]))[0] is None
    assert G.read_execution(str(tmp_path / "none.json"))[0] is None


class Conn:
    def __init__(self) -> None:
        self.rows: list[tuple[str, tuple]] = []

    def transaction(self):
        return self

    def __enter__(self):
        return self

    def __exit__(self, *a: object) -> None:
        return None

    def execute(self, sql: str, params: tuple):
        self.rows.append((sql, params))
        return self

    def fetchone(self) -> tuple:
        return (41,)


LINKS = {"n0000aaaa": "https://n.test/a", "n0000bbbb": "https://n.test/b"}


def test_store_good_and_rejected() -> None:
    conn = Conn()
    G.store(conn, FACTS, LINKS, GOOD, "m", G.check(GOOD, FACTS))
    assert conn.rows[0][1][1] == "ok" and len(conn.rows) == 3
    assert conn.rows[1][1][:3] == ("https://n.test/a", 41, "Neutral")
    conn = Conn()
    d = bad(headline="Stocks up 9.99%")
    G.store(conn, FACTS, LINKS, d, "m", G.check(d, FACTS))
    assert len(conn.rows) == 1  # no judgements from a rejected digest
    status, reason = conn.rows[0][1][1], conn.rows[0][1][2]
    assert status == "rejected" and "9.99%" in reason


def test_main_rejects_prints_no_digest_text_and_fails(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    facts = tmp_path / "facts.json"
    facts.write_text(json.dumps(FACTS), encoding="utf-8")
    links = tmp_path / "links.json"
    links.write_text(json.dumps(LINKS), encoding="utf-8")
    execution = write(tmp_path, [{"type": "result", "structured_output": bad(headline="Stocks up 9.99%")}])
    stored: list[tuple] = []
    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://stand-in")

    class FakePsycopg:
        @staticmethod
        def connect(*a: object, **k: object) -> Conn:
            c = Conn()
            stored.append(c)
            return c

    monkeypatch.setitem(__import__("sys").modules, "psycopg", FakePsycopg)
    assert G.main([str(facts), str(links), execution]) == 1
    out = capsys.readouterr().out
    assert "rejected" in out and "numbers" in out
    assert "9.99" not in out and "Stocks" not in out  # the public log never carries the digest
    assert stored[0].rows[0][1][1] == "rejected"
