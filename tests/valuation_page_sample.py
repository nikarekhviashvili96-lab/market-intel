"""The INVENTED companies of the valuation block's tests and pictures (PLAN-0018 T4, T5): python -m tests.valuation_page_sample

Every answer is made by the one function the service calls (ingest/valuation_inputs/document.py, `answer`: the real rules and the
real engine) and written to web/tests/fixtures/valuation-sample.json with what was asked; no figure in it is typed. No company in it
is a real one: the tickers are those of the site's other invented companies (tests/companies_site_sample.py), so that the block
stands on a page that exists.
ZZFORG is healthy; ZZLOSS is made like Boeing (losses, so Bear and Bull have no margin); ZZMILL has many warnings and a last
year far outside its history; FARBELOW and FARABOVE have a Base more than 25% below and above the price (the list of the
assumptions behind the distance); SLOWER has a last year's sales to capital far below the median of its five; the others are one
state each. Run it again after a change of the rules or the engine:
tests/test_valuation_page_sample.py is red until then.
"""

from __future__ import annotations

import dataclasses
import datetime as dt
import json
import sys
from decimal import Decimal as D
from pathlib import Path
from typing import Any

from ingest.valuation_inputs import rules, settings
from ingest.valuation_inputs.document import answer, to_document

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "tests" / "fixtures" / "valuation-sample.json"
TODAY = dt.date(2026, 3, 2)
# What the block of T4 and T5 does not read: the later tasks take these from the answer when they are built.
LEFT_OUT = ("years", "bridge", "sensitivity", "effects", "economic_profit", "terminal", "operating", "peer_multiples", "suggestions", "reasons", "far_outside",
            "scope", "mine", "source", "date")  # of an input: the page has its own value already, and the source stands with the suggestion


# One value or more of the list under "Assumptions", for all three cases: what is used, what is warned of, what is refused.
ASSUMPTIONS: tuple[dict[str, str], ...] = (
    {"beta_unlevered": "1.1"}, {"beta_unlevered": "-0.1"}, {"debt_weight": "30"}, {"debt_weight": "30", "equity_weight": "60"}, {"debt_weight": "100"}, {"equity_weight": "70"}, {"debt_weight": "30", "equity_weight": "95.6"},
    {"relever_debt_weight": "20"}, {"debt_spread": "1"}, {"cost_of_debt": "6"}, {"debt_spread": "1", "cost_of_debt": "6", "cost_of_debt_from": "cost"},
    {"debt_spread": "2", "cost_of_debt": "6", "cost_of_debt_from": "spread"}, {"tax_capital": "25"}, {"growth_forever": "2"}, {"growth_forever": "9"},
    {"growth_forever": "8"}, {"growth_forever": "2", "beta_unlevered": "1.1"}, {"growth_forever": "10", "beta_unlevered": "1.1"}, {"return_new_capital": "0"},
    {"return_new_capital": "1"}, {"return_new_capital": "12"}, {"timing": "end"}, {"debt": "400"}, {"debt": "12000"}, {"cash": "-5"}, {"share_count": "0"},
    {"share_count": "110"}, {"wacc_direct": "9", "risk_free": "2.5"}, {"wacc_direct": "2", "beta_unlevered": "1.1"}, {"wacc_direct": "2", "beta_unlevered": "1.1", "debt": "400"},
    {"beta_unlevered": "1.1", "debt": "400"}, {"debt_spread": "2"}, {"debt_spread": "0.4", "cost_of_debt": "6", "cost_of_debt_from": "spread"},
    {"debt_spread": "0.4", "cost_of_debt": "6", "cost_of_debt_from": "cost"}, {"debt_spread": "2", "cost_of_debt": "6", "cost_of_debt_from": "cost"}, {"relever_debt_weight": "100"}, {"relever_debt_weight": "100", "debt_weight": "30"},
    {"debt": "400", "debt_weight": "30"}, {"risk_free": "5"}, {"growth_forever": "2", "beta_unlevered": "1.1", "debt": "400"},
)


# Asked a second time with the searches, as the page does where Base stands far from the price: what alone would give the price.
SEARCHED = ("FARBELOW", "FARABOVE", "ZZLOSS")


def _stored(ticker: str, revenues: str, margins: str, turnover: str, last: dict[str, Any] | None = None, **changes: Any) -> rules.Stored:
    """Consecutive fiscal years to 2025: revenue in millions, operating margin in percent, revenue for a dollar of capital."""
    revenue, margin = [D(one) for one in revenues.split()], [D(one) for one in margins.split()]
    first = 2025 - len(revenue) + 1
    years = [rules.Year(first + at, dt.date(first + at, 12, 31), each, each * margin[at] / 100, net_operating_assets=each / D(turnover),
                        long_term_investments=D(0), equity_method_investments=D(0), unlisted_equity_investments=D(0), tax_rate_used=D(23))
             for at, each in enumerate(revenue)]
    years[-1] = dataclasses.replace(years[-1], **(last or {}))
    base = {
        "ticker": ticker, "years": tuple(years), "playbooks": ("industrials-and-aerospace",), "filing": "10-K filed Feb 10, 2026", "interest_expense": D(42),
        "borrowings": D(900), "borrowings_opening": D(950), "cash_and_investments": D(640), "pension_deficit": D(60),
        "minority_interests": D(0), "net_income": revenue[-1] * margin[-1] / 100 * D("0.77"), "cover_shares": D(100), "cover_day": dt.date(2026, 1, 30),
        "diluted_average": D(102), "basic_average": D(101), "counts": ((dt.date(2026, 1, 30), D(100)),),
        "price": D("195.20"), "price_day": dt.date(2026, 2, 27),
        "equity_method_income_inside": D(0),
    }
    return rules.Stored(**{**base, **changes})


def shown(node: Any) -> Any:
    if isinstance(node, dict):
        return {key: shown(one) for key, one in node.items() if key not in LEFT_OUT}
    return [shown(one) for one in node] if isinstance(node, list) else node


def companies() -> dict[str, tuple[rules.Stored, list[dict[str, Any]]]]:
    """Each invented company with the owner's values the tests ask an answer for."""
    steady = {"revenues": "5120 5530 5890 6450 6980 7610", "margins": "15.1 16.4 14.2 17.3 16.9 17.8", "turnover": "2.1"}
    risen = {"revenues": "1000 1080 1190 1260 1390 1990", "margins": "11.2 12.0 10.4 13.1 12.7 24.6", "turnover": "2.4"}
    return {
        "ZZFORG": (_stored("ZZFORG", **steady), [
            {"base": {"growth": "12"}}, {"base": {"growth": "12"}, "shared": {"wacc_direct": "9"}}, {"shared": {"wacc_direct": "9"}},
            {"shared": {"wacc_direct": "2"}}, {"bull": {"margin": "25"}}, {"base": {"growth": "-100"}}, {"base": {"growth": "75"}}, {"base": {"growth": "8.3"}},
            {"base": {"growth": "12"}, "shared": {"wacc_direct": "2"}}, {"base": {"growth": "-100"}, "shared": {"wacc_direct": "9"}},
            {"base": {"growth": "-100"}, "shared": {"wacc_direct": "2"}},
            *({"shared": one} for one in ASSUMPTIONS)]),
        "ZZLOSS": (_stored("ZZLOSS", "7200 5900 6100 6600 7800 6500", "1.2 -9.8 -2.1 -4.6 -1.3 -14.2", "3.2", borrowings=D(3100), borrowings_opening=D(2900),
                           preferred_shares=D(480), preferred_source="10-K filed Feb 10, 2026", interest_expense=D(170), price=D("61.80")), [
            {"bear": {"margin": "5"}}, {"bear": {"margin": "5"}, "bull": {"margin": "12"}}, {"shared": {"wacc_direct": "9"}}]),
        "ZZMILL": (_stored("ZZMILL", **risen, last={"disposal_gain": D(75), "disposal_gains_inside": D(75)}, playbooks=("industrials-and-aerospace", "retail"),
                           price=D("48.20"), price_day=dt.date(2026, 2, 12), pension_deficit=None, pension_surplus=D(35),
                           failed_checks=(("the balance sheet balances", dt.date(2024, 12, 31)),)), []),
        "BANK": (_stored("BANK", **steady, financial=True), []),
        "UNPRICED": (_stored("UNPRICED", **steady, price=None, price_day=None), [{"shared": {"wacc_direct": "9"}}]),
        "NOGROUP": (_stored("NOGROUP", **steady), [{"shared": {"wacc_direct": "9"}}]),
        # nothing to start from: the engine gives three cases without inputs
        "NOCAPITAL": (_stored("NOCAPITAL", **steady, last={"net_operating_assets": None}), [{"base": {"growth": "12"}}]),
        "NOREVENUE": (_stored("NOREVENUE", **steady, last={"revenue": None}), [{"base": {"growth": "12"}}]),
        "NOYEARS": (dataclasses.replace(_stored("NOYEARS", **steady), years=()), [{"base": {"growth": "12"}}]),
        "GREW": (_stored("GREW", "1000 1080 1190 1260 1390 2100", "11.2 12.0 10.4 13.1 12.7 12.2", "2.4"), []),
        "FELL": (_stored("FELL", "1000 1080 1190 1260 1390 1430", "11.2 12.0 10.4 13.1 12.7 3.1", "2.4"), []),
        "LEAPT": (_stored("LEAPT", "1000 1080 1190 1260 1390 3900", "11.2 12.0 10.4 13.1 12.7 12.2", "2.4"), []),
        # the steady company at a price far above and far below its Base: `gap`, and under the three values `keeps_return`
        "FARBELOW": (_stored("FARBELOW", **steady, price=D("410.00")), [{"shared": {"return_new_capital": "12"}}]),
        "FARABOVE": (_stored("FARABOVE", **steady, price=D("96.40")), []),
        # twice the capital in the last year: its sales to capital is the lowest of the five and more than a quarter below their median
        "SLOWER": (_stored("SLOWER", **steady, last={"net_operating_assets": D(7610) / D("2.1") * 2}), []),
        "FADES": (_stored("FADES", **{**steady, "margins": "4.1 4.4 3.9 4.2 4.0 4.3"}, ), []),
        "NODEBT": (_stored("NODEBT", **steady, borrowings=D(0), borrowings_opening=D(0), interest_expense=None), [{"shared": {"debt_spread": "2"}}]),
        "NORATE": (_stored("NORATE", **steady), []),
        # more than ten dollars of revenue for each dollar of capital: outside what the rule takes
        "TURNS": (_stored("TURNS", **{**steady, "turnover": "14"}), []),
        "ONECLASS": (_stored("ONECLASS", **steady, cover_refused=True), []),
        # three shares for two after the balance-sheet day
        "SPLITS": (_stored("SPLITS", **steady, counts=((dt.date(2026, 1, 30), D(100)), (dt.date(2026, 2, 20), D(150)))), [
            {"shared": {"share_count": "150"}}, {"shared": {"share_count": "150", "beta_unlevered": "1.1"}}, {"shared": {"beta_unlevered": "1.1"}}]),
    }


def held(found: Any = settings) -> Any:
    """The settings file as it is, and one more group: the invented companies' own, all but NOGROUP's. `found`: the module, where the
    service has loaded its own copy."""
    group = found.Group("Aerospace/Defense", True)
    return dataclasses.replace(found.load(), groups=dict.fromkeys((ticker for ticker in companies() if ticker != "NOGROUP"), group))


def _rate(stored: rules.Stored) -> dict[str, Any]:
    day = None if stored.ticker == "NORATE" else (stored.price_day or dt.date(2026, 2, 27)).isoformat()
    return {"risk_free": day and "4.31", "risk_free_day": day}


def asked_of(stored: rules.Stored) -> dict[str, Any]:
    """What the site's server sends for a company: the stored document, the close, and the rate on or before its day, as text."""
    close, day = stored.price, stored.price_day
    return {"document": to_document(stored), "market": {"close": None if close is None else str(close), "close_day": None if day is None else day.isoformat(),
                                                        **_rate(stored), "today": TODAY.isoformat()}}


def request(asked: dict[str, Any], mine: dict[str, Any], searches: bool = False) -> dict[str, Any]:
    """The whole request, as web/lib/companies/valuation-service.ts writes it."""
    return {**asked, "settings": {"searches": searches}, **({"values": mine} if mine else {})}


def _reach(asked: dict[str, Any], mine: dict[str, Any], known: Any) -> dict[str, Any]:
    return {"reach": answer(request(asked, mine, searches=True), known)["answer"]["gap"]["reach"]}


def made() -> str:
    out: dict[str, Any] = {}
    known = held()
    for ticker, (stored, wanted) in companies().items():
        asked = asked_of(stored)
        # the suggestions and reasons do not move with the owner's values: once for each company
        plain = answer(request(asked, {}), known)
        out[ticker] = {"request": asked, "suggestions": plain["suggestions"], "reasons": plain["reasons"], "answers": [{"mine": mine, "answer": shown(answer(request(asked, mine), known)), **(_reach(asked, mine, known) if ticker in SEARCHED else {})} for mine in ({}, *wanted)]}
    note = "INVENTED companies. Made by python -m tests.valuation_page_sample with the real rules and the real engine; never typed. Not in it: " + ", ".join(LEFT_OUT) + "."
    return json.dumps({"note": note, "companies": out}, ensure_ascii=False, separators=(",", ":")).replace('{"mine":', '\n{"mine":') + "\n"


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    OUT.write_text(made(), encoding="utf-8", newline="\n")
    print(f"written: {OUT}")
