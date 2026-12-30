"""PLAN-0017 T7: "best" as `compare` decides it (SPEC-0026 REQ-2615), on the rows of tests/fixtures/companies_best.json. The site's rule
(web/lib/companies/peer-rules.ts) is held to the same rows by web/tests/companies-peers.test.tsx: a case added here is asked of both."""

from __future__ import annotations

import json
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest

from ingest.companies import measures as M
from ingest.companies.audit import BALANCE, Check
from tests.companies_made_up import REGISTRY, day, document

CASES = json.loads((Path(__file__).parent / "fixtures" / "companies_best.json").read_text(encoding="utf-8"))


def result(measure: str, cell: dict[str, Any]) -> M.Result:
    value = None if cell["value"] is None else Decimal(cell["value"])
    failed = (Check(BALANCE, document("a report", "2026-02-01"), None, day("2025-12-31"), "failed", Decimal(12)),) if cell.get("failed") else ()
    return M.Result(measure, REGISTRY.measures[measure].version, None, value, failed_checks=failed)


@pytest.mark.parametrize("case", CASES, ids=[case["about"] for case in CASES])
def test_the_best_of_a_row(case: dict[str, Any]) -> None:
    # the owner's exception for net cash is built on the branch companies-debt-rules; this asks for it from the moment it is here
    if case.get("net_cash") and not hasattr(M, "NET_CASH_MAY_BE_BEST"):
        pytest.skip("the owner's exception for net cash is not in measures.py yet (branch companies-debt-rules)")
    row = [result(case["measure"], cell).compared() for cell in case["row"]]
    assert M.best(REGISTRY.measures[case["measure"]], row) == case["best"]
