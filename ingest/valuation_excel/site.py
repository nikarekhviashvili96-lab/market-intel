"""The Excel file of a valuation of the site, made from the very request the valuation was calculated from (2027-01-02).

`file_of` takes {"company": name, "request": the calculation's request, "kept": null or {"on": day, "result": the kept answer's figures}}.
It calculates the request again, writes the model, calculates the model's formulas (results.py) and gives the file only when Bear, Base
and Bull of the model are the calculation's own to the cent: an assumption the model cannot carry is refused in words, never guessed.

Of a kept valuation every figure is of its own day, for the request is the kept one, and what the file calls the site's figures are the
kept ones, typed: they never change. Where today's calculation gives other figures for that request, one line below them says what it gives
and why: which of the two versions kept with it (the calculation's code, the held tables) is another today."""
from __future__ import annotations

import datetime as dt
import io
import re
import unicodedata
from typing import Any

from . import methods, results, writer
from .from_engine import LABELS, data_of, no_value, three
from .methods import NoValue

CASES = ("bear", "base", "bull")
NOT_CARRIED = {"years": "years typed one by one", "return_new_capital": "a return on new capital of your own", "timing": "another time of the cash flows within the year"}


def own_of(values: dict[str, Any]) -> dict[tuple[str, str], float]:
    """The owner's own figures, each under its input and its case; one for all three cases stands under each."""
    own: dict[tuple[str, str], float] = {}
    for scope in ("shared", *CASES):
        for rid, worth in (values.get(scope) or {}).items():
            if worth is None or (rid, worth) == ("timing", "middle"):
                continue
            if rid == "equity_weight":
                rid, worth = "debt_weight", 100 - float(worth)
            if rid not in LABELS:
                raise NoValue(f"the Excel file cannot carry {NOT_CARRIED.get(rid, 'one of your own figures')}")
            for case in CASES if scope == "shared" else (scope,):
                own[(rid, case)] = float(worth)
    return own


def same(one: dict[str, Any], other: dict[str, Any]) -> bool:
    """Do two answers give the same figures: the three cases and every row of the football field?"""
    def rows(got: dict[str, Any]) -> list[Any]:
        return [(row["id"], row["low"], row["middle"], row["high"]) for row in methods.field_of(got)]
    return three(one) == three(other) and rows(one) == rows(other)


def reason_of(then: dict[str, Any] | None, now: dict[str, Any]) -> str:
    """Why today's calculation gives other figures: the versions kept with the valuation beside those of today."""
    code, tables = ((then or {}).get(key) for key in ("engine", "rules"))
    if code is None or tables is None or now.get("engine") is None:
        return "the calculation has changed since"
    said = [*(["its code"] if code != now["engine"] else []), *([f"its held tables (version {tables} then, {now['rules']} now)"] if tables != now["rules"] else [])]
    return f"the calculation has changed since, {' and '.join(said)}" if said else "not known, for its code and its held tables are the same"


def today_line(now: dict[str, Any], site: dict[str, Any], why: str) -> str:
    """What today's calculation gives for a kept valuation, in one line."""
    if same(now, site):
        return "Calculated again today: the same."
    mine, kept = three(now), three(site)
    rows, were = ({row["id"]: row for row in methods.field_of(got)} for got in (now, site))
    others = [case.capitalize() for case in ("bear", "bull") if mine[case] != kept[case]]
    moved = [rid for rid in dict.fromkeys((*were, *rows)) if rid != "dcf_cases" and any((rows.get(rid) or {}).get(key) != (were.get(rid) or {}).get(key) for key in ("low", "middle", "high"))]
    if mine["base"] != kept["base"]:
        moved = [rid for rid in moved if rid not in ("dcf_cost_and_growth", "economic_profit")]  # they follow Base
    others += [methods.name_of_row(rid) for rid in moved]
    more = f" and {len(others) - 3} more" if len(others) > 3 else ""
    first = f"Base is ${mine['base']:,.2f}" if mine["base"] != kept["base"] else "Base is the same"
    return f"Calculated again today: {first}{'; other values too: ' + ', '.join(others[:3]) + more if others else ''}. The reason: {why}.".replace("$-", "-$")


def name_of(company: str, ticker: str, day: str) -> str:
    """The file's name: the company and the day, in plain letters, digits and dashes alone."""
    for words in (company, ticker, "company"):
        plain = re.sub(r"[^A-Za-z0-9]+", "-", unicodedata.normalize("NFKD", words).encode("ascii", "ignore").decode()).strip("-")[:60].strip("-")
        if plain:
            break
    return f"{plain}-valuation-{dt.date.fromisoformat(day).isoformat()}.xlsx"


def file_of(plain: dict[str, Any], engine: str | None = None) -> tuple[bytes, str]:
    """The file and its name; raises NoValue, in words, where there is none. `engine`: the version of the calculation's code of today."""
    request, company, kept = plain["request"], plain["company"], plain.get("kept")
    answer = methods.packed("document").answer
    now = answer(request)
    if reason := no_value(now):
        raise NoValue(reason)
    own, suggested = own_of(request.get("values") or {}), None
    if own:  # what the calculation suggests without them stands beside them on Inputs
        suggested = answer({key: one for key, one in request.items() if key != "values"})
        if no_value(suggested):  # without his figure there is no valuation: then it stands where the suggestion would
            suggested, own = None, {}
    changed = [case for case in CASES if any(worth is not None for worth in ((request.get("values") or {}).get(case) or {}).values())]
    site = now if kept is None else kept["result"]
    data = data_of(now, request, company, suggested=suggested, site=site)
    data["own"] = own
    if not own:  # his figures then stand where the suggestions would, and no cell tells them apart
        data["changed"] = changed
    day = request["market"]["today"]
    if kept is not None:
        day = kept["on"]
        why = reason_of(kept.get("versions"), {"engine": engine, "rules": methods.packed("document")._held().version})
        data["kept"] = {"on": dt.date.fromisoformat(day), "same": same(now, site), "today": today_line(now, site, why), "field": methods.field_of(site), "changed": changed,
                        "price": float(request["market"]["close"]), "price_day": dt.date.fromisoformat(request["market"]["close_day"])}
    out, found = io.BytesIO(), {}  # type: ignore[var-annotated]
    writer.build(out, data, results=found)
    for case, column in zip(CASES, "DEF"):
        worth = found[f"DCF!{column}54"]
        if not isinstance(worth, float) or float(results.rounded(worth, 2)) != three(now)[case]:
            raise NoValue("the Excel file does not give the site's value for these assumptions, so none was made")
    return out.getvalue(), name_of(company, str(request["document"].get("ticker") or ""), day)
