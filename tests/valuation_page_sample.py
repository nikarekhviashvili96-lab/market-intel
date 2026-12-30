"""The INVENTED companies of the valuation block's tests and pictures (PLAN-0018 T4, T5): python -m tests.valuation_page_sample

Every answer is made by the real rules (ingest/valuation_inputs) and the real engine (ingest/valuation) and written to
web/tests/fixtures/valuation-sample.json; no figure in it is typed. No company in it is a real one: the tickers are those of
the site's other invented companies (tests/companies_site_sample.py), so that the block stands on a page that exists.
ZZFORG is healthy; ZZLOSS is made like Boeing (losses, so Bear and Bull have no margin); ZZMILL has many warnings and a last
year far outside its history; the others are one state each. Run it again after a change of the rules or the engine:
tests/test_valuation_page_sample.py is red until then.

VALUATION_SOURCES names another folder that holds `ingest/` (for a branch where the two packages are not whole yet).
"""

from __future__ import annotations

import dataclasses
import datetime as dt
import importlib
import json
import os
import sys
from decimal import Decimal as D
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "tests" / "fixtures" / "valuation-sample.json"
TODAY = dt.date(2026, 3, 2)
# What the block of T4 and T5 does not read: the later tasks take these from the answer when they are built.
LEFT_OUT = ("years", "bridge", "sensitivity", "effects", "economic_profit", "terminal", "operating", "peer_multiples")


def _package(name: str) -> Any:
    """The package from the repository, or from the folder VALUATION_SOURCES names."""
    other = os.environ.get("VALUATION_SOURCES")
    if other:
        sys.path.insert(0, str(Path(other) / "ingest"))
        return importlib.import_module(name)
    return importlib.import_module(f"ingest.{name}")


def whole() -> bool:
    """Are both packages here, with the engine's reading of a document?"""
    try:
        return hasattr(_package("valuation"), "value_of_document") and hasattr(_package("valuation_inputs.rules"), "inputs")
    except ModuleNotFoundError:
        return False


def _stored(rules: Any, ticker: str, revenues: str, margins: str, turnover: str, last: dict[str, Any] | None = None, **changes: Any) -> Any:
    """Consecutive fiscal years to 2025: revenue in millions, operating margin in percent, revenue for a dollar of capital."""
    revenue, margin = [D(one) for one in revenues.split()], [D(one) for one in margins.split()]
    first = 2025 - len(revenue) + 1
    years = [rules.Year(first + at, dt.date(first + at, 12, 31), each, each * margin[at] / 100, net_operating_assets=each / D(turnover),
                        long_term_investments=D(0), equity_method_investments=D(0), unlisted_equity_investments=D(0), tax_rate_used=D(23))
             for at, each in enumerate(revenue)]
    years[-1] = dataclasses.replace(years[-1], **(last or {}))
    base = {
        "ticker": ticker, "years": tuple(years), "playbooks": ("industrials-and-aerospace",), "filing": "10-K filed 2026-02-10", "interest_expense": D(42),
        "borrowings": D(900), "borrowings_opening": D(950), "cash_and_investments": D(640), "market_value": D(19520), "pension_deficit": D(60),
        "minority_interests": D(0), "net_income": revenue[-1] * margin[-1] / 100 * D("0.77"), "cover_shares": D(100), "cover_day": dt.date(2026, 1, 30),
        "diluted_average": D(102), "basic_average": D(101), "newest_cover": D(100), "newest_cover_day": dt.date(2026, 1, 30),
        "price": D("195.20"), "price_day": dt.date(2026, 2, 27), "risk_free": D("4.31"), "risk_free_day": dt.date(2026, 2, 27), "today": TODAY,
        "equity_method_income_inside": D(0),
    }
    return rules.Stored(**{**base, **changes})


def _plain(node: Any) -> Any:
    if isinstance(node, D):
        return str(node)
    if isinstance(node, dt.date):
        return node.isoformat()
    if isinstance(node, dict):
        return {key: _plain(one) for key, one in node.items()}
    if isinstance(node, (list, tuple)):
        return [_plain(one) for one in node]
    return node


def _shown(node: Any) -> Any:
    if isinstance(node, dict):
        return {key: _shown(one) for key, one in node.items() if key not in LEFT_OUT}
    return [_shown(one) for one in node] if isinstance(node, list) else node


def companies() -> dict[str, tuple[Any, list[dict[str, Any]]]]:
    """Each invented company with the owner's values the tests ask an answer for."""
    rules, settings = _package("valuation_inputs.rules"), _package("valuation_inputs.settings")
    steady = {"revenues": "5120 5530 5890 6450 6980 7610", "margins": "15.1 16.4 14.2 17.3 16.9 17.8", "turnover": "2.1"}
    risen = {"revenues": "1000 1080 1190 1260 1390 1990", "margins": "11.2 12.0 10.4 13.1 12.7 24.6", "turnover": "2.4"}
    found = {
        "ZZFORG": (_stored(rules, "ZZFORG", **steady), [
            {"base": {"growth": "12"}}, {"base": {"growth": "12"}, "shared": {"wacc_direct": "9"}}, {"shared": {"wacc_direct": "9"}},
            {"shared": {"wacc_direct": "2"}}, {"bull": {"margin": "25"}}, {"base": {"growth": "-100"}}, {"base": {"growth": "75"}}, {"base": {"growth": "8.3"}}]),
        "ZZLOSS": (_stored(rules, "ZZLOSS", "7200 5900 6100 6600 7800 6500", "1.2 -9.8 -2.1 -4.6 -1.3 -14.2", "3.2", borrowings=D(3100), borrowings_opening=D(2900),
                           preferred_shares=D(480), preferred_source="10-K filed 2026-02-10", interest_expense=D(170), price=D("61.80"), market_value=D(6180)), [
            {"bear": {"margin": "5"}}, {"bear": {"margin": "5"}, "bull": {"margin": "12"}}]),
        "ZZMILL": (_stored(rules, "ZZMILL", **risen, last={"disposal_gain": D(75), "disposal_gains_inside": D(75)}, playbooks=("industrials-and-aerospace", "retail"),
                           price=D("48.20"), market_value=D(4820), price_day=dt.date(2026, 2, 12), pension_deficit=None, pension_surplus=D(35),
                           failed_checks=(("the balance sheet balances", dt.date(2024, 12, 31)),)), []),
        "BANK": (_stored(rules, "BANK", **steady, financial=True), []),
        "UNPRICED": (_stored(rules, "UNPRICED", **steady, price=None, price_day=None), []),
        "NOGROUP": (_stored(rules, "NOGROUP", **steady), [{"shared": {"wacc_direct": "9"}}]),
        "GREW": (_stored(rules, "GREW", "1000 1080 1190 1260 1390 2100", "11.2 12.0 10.4 13.1 12.7 12.2", "2.4"), []),
        "FELL": (_stored(rules, "FELL", "1000 1080 1190 1260 1390 1430", "11.2 12.0 10.4 13.1 12.7 3.1", "2.4"), []),
        "LEAPT": (_stored(rules, "LEAPT", "1000 1080 1190 1260 1390 3900", "11.2 12.0 10.4 13.1 12.7 12.2", "2.4"), []),
        "FADES": (_stored(rules, "FADES", **{**steady, "margins": "4.1 4.4 3.9 4.2 4.0 4.3"}, ), []),
    }
    held = settings.load()
    named = {ticker: settings.Group("Aerospace/Defense", True) for ticker in found if ticker != "NOGROUP"}
    return {ticker: (rules.inputs(stored, dataclasses.replace(held, groups=named)), asked) for ticker, (stored, asked) in found.items()}


def made() -> str:
    engine = _package("valuation")
    out: dict[str, Any] = {}
    for ticker, (inputs, asked) in companies().items():
        request = _plain({**inputs.request(), "notes": [{"id": one.id, "text": one.sentence} for one in inputs.warnings], "settings": {"searches": False}})
        growth = inputs.drivers.get("growth")  # §4l names Base's rate: `cut_by_limit` is also true when Bear's or Bull's alone was cut
        stored = {"kind": {"name": inputs.kind.name, "recommended": inputs.kind.recommended, "sentence": inputs.kind.sentence}, "missing": list(inputs.missing),
                  "growth_cut": growth is not None and growth.used["base"] != growth.history["base"], "request": request}
        answers = [{"mine": mine, "answer": _shown(engine.to_plain(engine.value_of_document({**request, "document": mine} if mine else request)))} for mine in ({}, *asked)]
        out[ticker] = {"stored": stored, "answers": answers}
    note = "INVENTED companies. Made by python -m tests.valuation_page_sample with the real rules and the real engine; never typed. Not in it: " + ", ".join(LEFT_OUT) + "."
    return json.dumps({"note": note, "companies": out}, ensure_ascii=False, separators=(",", ":")).replace('{"mine":', '\n{"mine":') + "\n"


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    OUT.write_text(made(), encoding="utf-8", newline="\n")
    print(f"written: {OUT}")
