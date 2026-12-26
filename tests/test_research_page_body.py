"""The stored body the report page renders (SPEC-0025 REQ-2514, REQ-2516, AC-2504, AC-2505; PLAN-0016 T6). The page's tests
in web/ read one sample, `web/tests/fixtures/research-overview.json`; here it is made again by the real check, review and
body, so the page is never tested against a shape the run does not store."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from ingest.research import check, form, joined, review
from tests import research_answers as a

SAMPLE = Path(__file__).parent.parent / "web" / "tests" / "fixtures" / "research-overview.json"


def law(title: str, read: str = "original", date: str | None = None) -> dict[str, Any]:
    return {"title": title, "date": date, "version": None, "read": read, "text_date": None}


def operation(what: str, id_: str, reason: str, topic: str | None = None) -> dict[str, Any]:
    return {"op": what, "id": id_, "reason": reason, "other": None, "topic": topic}


def sample() -> dict[str, Any]:
    answers = {
        "law": a.answer(
            a.power(),
            a.statement("p3", "The Bank watches over the banks.", row=a.row("Supervise banks")),
            a.statement("p4", "A breach costs money each day.", quoted=a.Q_FINE, row=a.row("Breach of Article 15", value="1,500 lari")),
            a.statement("p6", "The law sets the tasks of the Bank.", law=law("Law on the National Bank"), level="law"),
            a.statement("p6", "The law sets the least capital of a bank.", 2, law=law("Law on Banks", "official translation", "1 April 2024"),
                        quotes=[a.quote(2, a.Q_RUSSIAN, "The least capital of a bank is 100 billion soums from 1 April 2024.")]),
            a.statement("p2", "The Bank supervises commercial banks."),
            a.statement("p2", "The Bank supervises every company."),
            a.statement("p2", "The Bank supervises them strictly."),
            a.statement("p2", "The Bank supervises 4321 banks."),
            links=[1, 4], not_found=["The 2025 report"]),
        "sector": a.answer(
            a.statement("p5", "Banks hold capital against their risks.", quoted=a.Q_RATIO, row=a.row("Capital adequacy ratio", value="15%")),
            a.statement("p7", "The Bank supervises banks in practice."),
            a.statement("p8", "The sector is large.", 3, a.Q_FIGURE, row=a.row("Total assets", value="250 billion lari", date="December 2025")),
            a.statement("p11", "A decision may be appealed.", quoted="A decision under this law may be appealed to the court within 30 days"),
            a.statement("p12", "A new banking act is planned for 2027.", 4, a.Q_PRESS)),
        "assessments": a.answer(
            a.grade(),
            a.statement("p9", "The sector grew after the assessment.", 3, a.Q_FIGURE),
            a.statement("p10", "The report looks at the sector.", 3, a.Q_FIGURE)),
    }
    record = a.record()
    read = check.check_reading(answers, record, a.OVERVIEW)
    operations = [operation("remove", "s7", "claim_stronger_than_source"), operation("mark", "s8", "quote_does_not_support"),
                  operation("mark", "p2", "missing_topic", "governance")]
    report = review.apply({"overview": {"operations": operations}}, read)
    conclusions = {"sentences": [{"text": "The Bank supervises commercial banks and may withdraw a licence.", "rests_on": ["s1", "s6"]},
                                 {"text": "The least capital of a bank is 100 billion soums.", "rests_on": ["s5"]}]}
    body = check.body(check.check_conclusions(conclusions, report, review.editor_ids(report)), record)
    # the versions and hashes move with the method files, the sample does not
    body["methods"] = [{**m, "sha256": "0", "version": 1} for m in joined.methods({"mode": "overview", "language": "en", "standards": []})]
    body["review"] = [{"session": "review", **op} for op in operations]
    return body


def test_the_pages_sample_is_what_a_run_stores():
    assert json.loads(SAMPLE.read_text(encoding="utf-8")) == json.loads(json.dumps(sample()))


def test_a_table_names_the_field_of_every_column():
    for part in sample()["parts"]:
        if "columns" in part:
            fields = form.part(part["id"]).get("fields")
            assert part["fields"] == (["name", *fields] if fields else []) and len(part["fields"]) == len(part["columns"])
    compared = check.body(check.check_reading(a.comparison(), a.COMPARISON_RECORD, a.STANDARD), a.COMPARISON_RECORD)
    assert compared["parts"][1]["fields"] == list(form.COMPARISON_COLUMNS)


def test_the_body_brings_the_sentences_that_stand_at_a_statement():
    assert sample()["texts"] == {name: form.TEXTS[name]["en"] for name in check.PAGE_TEXTS}
    stored = check.body(check.check_reading(a.answers(a.power()), a.record(), check.Request("overview", "ka")), a.record())
    assert stored["texts"]["none_stated"] == form.TEXTS["none_stated"]["ka"]
