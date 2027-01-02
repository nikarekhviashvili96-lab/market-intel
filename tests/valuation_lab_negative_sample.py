"""The lab of one INVENTED company whose free cash flow is below nought (SPEC-0028 REQ-2850): python -m tests.valuation_lab_negative_sample

As tests/valuation_lab_sample.py, for the same ZZFORG, with one more typed assumption in Base: each dollar of capital brings only a
quarter of a dollar of sales, so the reinvestment is above the profit after tax in each of the first eight years and the money comes from lenders and shareholders.
Written to web/tests/fixtures/valuation-lab-negative-sample.json; no figure in it is typed. Run it again after a change of the rules,
the engine or the lab: tests/test_valuation_lab_negative_sample.py is red until then.
"""

from __future__ import annotations

import json
import sys
from typing import Any

from ingest.valuation.lab import PARTS
from ingest.valuation_inputs.document import answer
from tests import valuation_page_sample as sample

OUT = sample.ROOT / "web" / "tests" / "fixtures" / "valuation-lab-negative-sample.json"
TICKER = "ZZFORG"
MINE: dict[str, Any] = {"base": {"growth": "12", "sales_to_capital": "0.25"}}


def made() -> str:
    stored, _ = sample.companies()[TICKER]
    asked = {**sample.asked_of(stored), "settings": {"searches": True, "lab": list(PARTS)}, "values": MINE}
    whole = answer(asked, sample.held())
    note = "An INVENTED company. Made by python -m tests.valuation_lab_negative_sample with the real rules and the real engine; never typed."
    return json.dumps({"note": note, "ticker": TICKER, "asked": {"settings": asked["settings"], "values": MINE}, "whole": whole},
                      ensure_ascii=False, separators=(",", ":")) + "\n"


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    OUT.write_text(made(), encoding="utf-8", newline="\n")
    print(f"written: {OUT}")
