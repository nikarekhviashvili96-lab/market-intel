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
    "close_date": "2026-12-10",
    "close_text": "Dec 10",
    "series": [
        {"id": "SPY", "name": "S&P 500 (SPY)", "level_text": "620.00", "notable": True,
         "moves": {"1D": {"value": 1.23, "text": "+1.23%", "abs_text": "1.23%"}, "1W": {"value": -0.4, "text": "-0.40%", "abs_text": "0.40%"},
                   "1M": {"value": 3.1, "text": "+3.10%", "abs_text": "3.10%"}}},
        {"id": "DGS10", "name": "US 10-Year Treasury Yield", "level_text": "4.31%", "notable": False,
         "moves": {"1D": {"value": 23, "text": "+23 bp", "abs_text": "23 bp"}, "1W": {"value": -5, "text": "-5 bp", "abs_text": "5 bp"}}},
        {"id": "2s10s", "name": "US 2s10s Spread (10Y − 2Y)", "level_text": "72 bp", "moves": {}},
        {"id": "BNO", "name": "Brent Oil (BNO)", "level_text": "30.10", "notable": False,
         "moves": {"1D": {"value": -2.93, "text": "-2.93%", "abs_text": "2.93%"}}},
    ],
    "notable": [{"id": "SPY", "name": "S&P 500 (SPY)", "move_text": "+1.23%", "abs_text": "1.23%"}],
    "breadth": {"up": 2, "down": 1, "flat": 0, "total": 3, "text": "2 of 3 up"},
    "vix": {"level_text": "17.85", "band": "normal"},
    "releases": [{"id": "PAYEMS", "name": "US Nonfarm Payrolls", "period": "2026-11-01", "value_text": "+119k"}],
    "macro": [{"id": "PAYEMS", "name": "US Nonfarm Payrolls", "period": "2026-11-01", "value_text": "+119k", "new": True}],
    "headlines": [
        {"id": "n0000aaaa", "title": "Fed holds rates", "source": "Wire", "category": "general"},
        {"id": "n0000bbbb", "title": "Oil slips on supply glut", "source": "Wire", "category": "general"},
    ],
    "radar": [],
}

GOOD = {
    "headline": "Stocks jump 1.23% while the 10-year yield climbs to 4.31%",
    "sections": {
        "equities": {"text": "The S&P 500 rose 1.23% on the day and is up 3.10% over the month.", "cause_id": None},
        "rates_fx": {"text": "The 10-year Treasury yield rose 23 bp to 4.31%. The 2s10s spread stands at 72 bp.", "cause_id": None},
        "commodities": {"text": "Brent fell 2.93% as a supply glut weighed on prices.", "cause_id": "n0000bbbb"},
        "macro": {"text": "Payrolls grew by 119k in November.", "cause_id": None},
    },
    "watch_next": "Whether the 10-year holds above 4.31% into next week's data.",
    "market_read": {"text": "Stocks rose while yields climbed, which is not a risk-off pattern. Oil fell on its own.", "cause_id": None},
    "full": {
        "sections": {
            "equities": {"text": "The S&P 500 rose 1.23% on the day. It is up 3.10% over the month. The week is still 0.40% lower.", "cause_id": None},
            "rates_fx": {"text": "The 10-year yield rose 23 bp to 4.31%. Over the week it is 5 bp lower. The 2s10s spread stands at 72 bp.", "cause_id": None},
            "commodities": {"text": "Brent fell 2.93% on the day. A supply glut weighed on prices. Gold was little changed.", "cause_id": "n0000bbbb"},
            "macro": {"text": "Payrolls grew by 119k in November. That is the only new release. Unemployment was not updated.", "cause_id": None},
        },
        "our_read": {"text": "Stocks rose while yields climbed, which is not a risk-off pattern. Oil fell on its own. Breadth was 2 of 3 up, in line with the index.", "cause_id": None},
        "risks": [
            {"text": "A 10-year yield above 4.31% would tighten conditions further.", "cause_id": None},
            {"text": "Oil supply news could keep Brent under pressure.", "cause_id": "n0000bbbb"},
        ],
    },
    "sentiment": [
        {"id": "n0000aaaa", "label": "Neutral", "confidence": 0.6, "assets": ["DGS10", "SPY"],
         "tones": [{"asset": "UST", "label": "Neutral"}], "reason": "A hold was expected."},
        {"id": "n0000bbbb", "label": "Bearish", "confidence": 0.7, "assets": ["BNO"],
         "tones": [{"asset": "OIL", "label": "Bearish"}], "reason": "Lower oil prices weigh on energy."},
    ],
}


def section(key: str, text: str, cause_id: str | None = None) -> dict:
    d = copy.deepcopy(GOOD)
    d["sections"][key] = {"text": text, "cause_id": cause_id}
    return d


def bad(**change: object) -> dict:
    d = copy.deepcopy(GOOD)
    d.update(change)
    return d


def test_a_good_digest_passes() -> None:
    v = G.check(GOOD, FACTS)
    assert v.ok, v.problems


def test_a_made_up_number_is_rejected() -> None:
    d = section("macro", "Payrolls grew by 250k in November, far above forecasts.")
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
    assert G.check(bad(headline="Stocks moved -1.23% today"), FACTS).rules == ["numbers"]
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
        ({"sections": {k: v for k, v in GOOD["sections"].items() if k != "macro"}}, "shape"),
        ({"sections": {**GOOD["sections"], "crypto": {"text": "Quiet.", "cause_id": None}}}, "shape"),
        ({"sections": {**GOOD["sections"], "macro": {"text": "One. Two. Three.", "cause_id": None}}}, "sections"),
        ({"sections": {**GOOD["sections"], "macro": {"text": "two\nlines", "cause_id": None}}}, "sections"),
        ({"watch_next": "two\nlines"}, "watch_next"),
        ({"sentiment": GOOD["sentiment"][:1]}, "sentiment ids"),
        ({"sentiment": [*GOOD["sentiment"], {**GOOD["sentiment"][0], "id": "n9999zzzz"}]}, "sentiment ids"),
        ({"sentiment": [GOOD["sentiment"][0], GOOD["sentiment"][0]]}, "sentiment ids"),
        ({"sentiment": [{**GOOD["sentiment"][0], "label": "Positive"}, GOOD["sentiment"][1]]}, "sentiment"),
        ({"sentiment": [{**GOOD["sentiment"][0], "confidence": 1.5}, GOOD["sentiment"][1]]}, "sentiment"),
        ({"sentiment": [{**GOOD["sentiment"][0], "assets": "SPY"}, GOOD["sentiment"][1]]}, "sentiment"),
        ({"sentiment": [{**GOOD["sentiment"][0], "tones": [{"asset": "EUR", "label": "Bullish"}]}, GOOD["sentiment"][1]]}, "sentiment"),
        ({"sentiment": [{**GOOD["sentiment"][0], "tones": [{"asset": "UST", "label": "Up"}]}, GOOD["sentiment"][1]]}, "sentiment"),
        ({"sentiment": [{**GOOD["sentiment"][0], "tones": [{"asset": "UST", "label": "Bullish"},
                                                            {"asset": "UST", "label": "Bearish"}]}, GOOD["sentiment"][1]]}, "sentiment"),
        ({"sentiment": [{k: v for k, v in GOOD["sentiment"][0].items() if k != "tones"}, GOOD["sentiment"][1]]}, "sentiment"),
    ],
)
def test_shape_rules(change: dict, rule: str) -> None:
    v = G.check(bad(**change), FACTS)
    assert rule in v.rules, v.problems


# ---- the 2026-12-11 content rules: causes only from a cited headline, no double sign, no jargon

def test_an_unknown_cause_id_is_rejected() -> None:
    v = G.check(section("commodities", "Brent fell 2.93% on a supply glut.", "n9999zzzz"), FACTS)
    assert v.rules == ["cause"]
    assert "not a headline id" in v.problems[0]


def test_a_cause_without_a_cited_headline_is_rejected() -> None:
    # the first live digest: "a hawkish Fed outlook dented its appeal", with no source
    v = G.check(section("commodities", "Gold slipped as a hawkish Fed outlook dented its appeal."), FACTS)
    assert v.rules == ["cause"]
    assert G.check(section("commodities", "Brent fell 2.93% on the day."), FACTS).ok  # describing a move is fine
    assert G.check(bad(headline="Stocks slide amid rate worries"), FACTS).rules == ["cause"]  # the headline cites nothing


@pytest.mark.parametrize("text", ["Brent fell -2.93% on the day.", "Brent fell by −2.93%.", "Stocks rose +1.23% today.",
                                  "The 10-year yield was up +23 bp."])
def test_a_double_sign_is_rejected(text: str) -> None:
    assert G.check(section("commodities", text), FACTS).rules == ["double sign"]


def test_one_sign_passes() -> None:
    assert G.check(section("commodities", "Brent fell 2.93% on the day."), FACTS).ok
    assert G.check(section("commodities", "Brent: −2.93% on the day."), FACTS).ok


@pytest.mark.parametrize("text", ["Brent posted a -2.93% z-score move.", "Brent moved 2.93%, a two-sigma day.",
                                  "Brent fell 2.93%, two standard deviations from normal."])
def test_jargon_is_rejected(text: str) -> None:
    assert "jargon" in G.check(section("commodities", text), FACTS).rules


def test_sentences_ignore_decimals() -> None:
    assert G.sentences("Brent fell 2.93% today.") == 1
    assert G.sentences("Up 1.23%. Down 2.93%.") == 2


# ---- the full digest: Our read may use pattern words; outside events need a cited headline in every block

def full(**change: object) -> dict:
    d = copy.deepcopy(GOOD)
    d["full"].update(change)
    return d


def full_section(key: str, text: str, cause_id: str | None = None) -> dict:
    d = copy.deepcopy(GOOD)
    d["full"]["sections"][key] = {"text": text, "cause_id": cause_id}
    return d


THREE = "Stocks rose 1.23%. Gold was flat. {} "


def test_a_pattern_word_is_allowed_in_our_read_only() -> None:
    read = {"text": "Stocks rose 1.23% while oil fell. That is risk-on, not a flight to safety. Breadth was 2 of 3 up.", "cause_id": None}
    assert G.check(full(our_read=read), FACTS).ok
    v = G.check(full_section("equities", THREE.format("It looks like a flight to safety.")), FACTS)
    assert v.rules == ["cause"] and "only in Our read" in v.problems[0]
    assert G.check(section("equities", "Stocks rose 1.23% in a risk-on session."), FACTS).rules == ["cause"]


def test_an_outside_event_without_a_cited_headline_is_rejected_in_both_blocks() -> None:
    read = {"text": "Stocks rose 1.23%. Yields climbed. A hawkish Fed is the likely reason.", "cause_id": None}
    assert G.check(full(our_read=read), FACTS).rules == ["cause"]
    assert G.check(full_section("rates_fx", THREE.format("Tariffs pushed yields up.")), FACTS).rules == ["cause"]
    risks = [{"text": "An election could move yields above 4.31%.", "cause_id": None}, GOOD["full"]["risks"][1]]
    assert G.check(full(risks=risks), FACTS).rules == ["cause"]
    # with a cited headline the same words pass
    assert G.check(full(our_read={**read, "cause_id": "n0000aaaa"}), FACTS).ok
    assert G.check(full_section("rates_fx", THREE.format("Tariffs pushed yields up."), "n0000aaaa"), FACTS).ok
    # "Fed funds" is our own series' name, not an outside event
    assert G.check(section("macro", "The Fed funds rate was unchanged."), FACTS).ok


def test_full_shape_rules() -> None:
    assert "shape" in G.check(bad(full=None), FACTS).rules
    assert "sections" in G.check(full_section("macro", "Only one sentence."), FACTS).rules
    assert "our_read" in G.check(full(our_read={"text": "One. Two.", "cause_id": None}), FACTS).rules
    assert "risks" in G.check(full(risks=GOOD["full"]["risks"][:1]), FACTS).rules
    no_anchor = [{"text": "Things could get worse.", "cause_id": None}, GOOD["full"]["risks"][1]]
    assert G.check(full(risks=no_anchor), FACTS).rules == ["risks"]  # tied to no number and no headline
    made_up = [{"text": "A 5% drop in stocks is possible.", "cause_id": None}, GOOD["full"]["risks"][1]]
    assert G.check(full(risks=made_up), FACTS).rules == ["numbers"]


def test_sentences_ignore_abbreviations() -> None:
    assert G.sentences("The U.S. 10-year yield rose 23 bp. Stocks rose.") == 2
    assert G.sentences("Gold beat stocks vs. last week, e.g. by 1.23%. Oil fell. Since Dec. 1 it is lower.") == 3


def test_a_length_failure_logs_where_and_how_many_but_no_words() -> None:
    v = G.check(full_section("macro", "Only one sentence here."), FACTS)
    assert v.counts == ["full macro: 1 sentences, 23 characters, 1 line(s)"]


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
    assert conn.rows[0][1][1] == "ok" and len(conn.rows) == 5  # upsert, clear old judgements and rejected, 2 judgements
    assert "on conflict (digest_date, status) do update" in conn.rows[0][0]
    assert conn.rows[0][1][0].isoformat() == "2026-12-10"  # the data date
    body = json.loads(conn.rows[0][1][5])
    assert body["engine"]["causes"] == {"n0000bbbb": {"title": "Oil slips on supply glut", "link": "https://n.test/b"}}
    assert body["engine"]["sections"]["commodities"][0]["change"] == "-2.93%"
    assert conn.rows[3][1][:3] == ("https://n.test/a", 41, "Neutral")
    assert "warnings" not in body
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


# ---- SPEC-0008 REQ-812: format problems get one retry and, if they remain, a warning — never a rejection

def test_format_only_problems_are_stored_with_a_warning() -> None:
    d = full_section("macro", "Payrolls grew by 119k in November.")  # one sentence where 3–5 are asked
    v = G.check(d, FACTS)
    assert v.rules == ["sections"] and not v.rejects and v.rank == 1
    conn = Conn()
    G.store(conn, FACTS, LINKS, d, "m", v)
    assert conn.rows[0][1][1] == "ok"
    assert json.loads(conn.rows[0][1][5])["warnings"] == ["sections"]


def test_a_hard_problem_in_a_badly_sized_block_still_rejects() -> None:
    v = G.check(full_section("macro", "Payrolls grew by 250k after the Fed met."), FACTS)
    assert {"sections", "numbers", "cause"} <= set(v.rules) and v.rejects


def test_market_read_follows_our_read_rules() -> None:
    assert "market_read" in G.check(bad(market_read={"text": "One sentence only.", "cause_id": None}), FACTS).rules
    v = G.check(bad(market_read={"text": "Stocks rose 1.23%. A dovish Fed helped.", "cause_id": None}), FACTS)
    assert v.rules == ["cause"]
    assert "shape" in G.check(bad(market_read=None), FACTS).rules


def files(tmp: Path, *answers: object) -> list[str]:
    (tmp / "facts.json").write_text(json.dumps(FACTS), encoding="utf-8")
    (tmp / "links.json").write_text(json.dumps(LINKS), encoding="utf-8")
    out = [str(tmp / "facts.json"), str(tmp / "links.json")]
    for i, a in enumerate(answers):
        p = tmp / f"exec{i}.json"
        p.write_text(json.dumps([{"type": "result", "structured_output": a}]), encoding="utf-8")
        out.append(str(p))
    return out


def fake_db(monkeypatch: pytest.MonkeyPatch) -> list:
    stored: list = []
    monkeypatch.setenv("INGEST_DATABASE_URL", "postgresql://stand-in")

    class FakePsycopg:
        @staticmethod
        def connect(*a: object, **k: object) -> Conn:
            c = Conn()
            stored.append(c)
            return c

    monkeypatch.setitem(__import__("sys").modules, "psycopg", FakePsycopg)
    return stored


def test_the_retry_path(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    short = full_section("macro", "Payrolls grew by 119k in November.")
    # 1. the first answer has a format problem: the feedback file and the step output ask for a second attempt
    out = tmp_path / "github_output"
    monkeypatch.setenv("GITHUB_OUTPUT", str(out))
    args = files(tmp_path, short)
    assert G.main([*args, "--feedback", str(tmp_path / "feedback.json")]) == 0
    assert out.read_text(encoding="utf-8") == "retry=true\n"
    fb = json.loads((tmp_path / "feedback.json").read_text(encoding="utf-8"))
    assert fb["problems"][0].startswith("sections: full macro") and fb["first_answer"] == short
    log = capsys.readouterr().out
    assert "a second attempt" in log and "Payrolls" not in log
    # 2. the second attempt is clean: it is stored, with no warning
    stored = fake_db(monkeypatch)
    assert G.main(files(tmp_path, short, GOOD)) == 0
    body = json.loads(stored[0].rows[0][1][5])
    assert body["full"]["sections"]["macro"] == GOOD["full"]["sections"]["macro"] and "warnings" not in body
    assert "attempt 2 of 2" in capsys.readouterr().out
    # 3. the second attempt is still too short: stored with a warning, the run passes
    stored = fake_db(monkeypatch)
    assert G.main(files(tmp_path, short, short)) == 0
    assert json.loads(stored[0].rows[0][1][5])["warnings"] == ["sections"]
    # 4. a hard problem in both: rejected, the run fails; a clean first answer asks for no retry
    stored = fake_db(monkeypatch)
    made_up = section("macro", "Payrolls grew by 250k in November.")
    assert G.main(files(tmp_path, made_up, made_up)) == 1 and stored[0].rows[0][1][1] == "rejected"
    out.write_text("", encoding="utf-8")
    assert G.main([*files(tmp_path, GOOD), "--feedback", str(tmp_path / "f2.json")]) == 0
    assert out.read_text(encoding="utf-8") == "" and not (tmp_path / "f2.json").exists()
