"""The tables of a "Banking Sector Overview", made by code from the fields that stand (the owner's order of 2026-12-30,
Part 2; decided points 3 to 6). No editor writes a cell of them.

`tables(fields, refused)` returns plain data for the stored body:

- "key_figures": one row per figure of `KEY`, always all of them, in that order.
- "largest_banks": up to ten banks with assets, share, owner and "systemic"; the shares of the top three and five.
- "soundness": the years (five at most, the newest last) and one row per ratio from ONE source with one scope; what
  another source gives stands under "apart", never in the same row. A year the source does not give is an empty cell and
  is named in the row's "missing".
- "calculated": every value code calculated, with its two figures (their field ids), its formula in words and the
  exact decimal result. A cell that shows one names it in "calculation" and has "state": "calculated".

A cell is `{"state", "shown", "value", "unit", "currency", "date", "scope", "source_label", "field", "document", "calculation",
"reason", "hosts"}`. Its state is "found", "calculated", "not found" or "refused": the last when a site asked for the
figure's question refused us (`refused`: number of the fixed question → the hosts), never an estimate. "reason" says in
one line why nothing was calculated.

Calculated only when both figures are in the report (decided point 4): the same currency; the same date for two stocks,
the same year for assets to GDP; a scope that stands; a value in US dollars only from a rate of the very same date.
The arithmetic is decimal; only "shown" is rounded.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from decimal import ROUND_HALF_EVEN, Decimal
from typing import Any

from ingest.research import check, fields

KEY = ("banks", "assets", "assets_usd", "gdp", "assets_to_gdp", "financial_system_share", "state_share", "foreign_share", "private_share",
       "car", "tier1", "cet1", "npl", "provisions", "roa", "roe", "lcr", "nsfr", "liquidity", "loans", "loans_corporate", "loans_household", "deposits",
       "loans_to_deposits", "loans_fx_share", "deposits_fx_share", "deposit_limit", "deposit_fund")
SOUNDNESS = ("car", "tier1", "cet1", "npl", "provisions", "roa", "roe", "lcr", "nsfr", "liquidity")
ASSETS_USD = "Total assets in US dollars"
MOST_BANKS, MOST_YEARS, LEAST_FOR_TOP = 10, 5, 5
FOUND, CALCULATED, NOT_FOUND, REFUSED = "found", "calculated", "not found", "refused"
_HUNDRED = Decimal(100)
Field = Mapping[str, Any]


def _order(f: Field) -> tuple[Any, ...]:
    """The newest first, then the better source (official, international, press), then the first read. A field without a
    date or without a scope comes after every one that has both."""
    date = fields.parsed(f["date"]) or (0, 0, 0, 0)
    return (f["date"] is None or f["scope"] is None, [-x for x in date], check._RANK[f["label"]], f["document"], f["id"])


def _plain(number: Decimal) -> str:
    return format(number.normalize(), "f")


def _shown(f: Field) -> str:
    """As the source writes it: nothing is rounded and nothing converted."""
    if f["amount"] is None:
        return str(f["value"])
    figure = fields.BY_ID[f["what"]]
    if figure.unit == "%":
        return f"{f['value']}%"
    return " ".join(x for x in (f["value"], fields.SCALES[f["scale"]], f["currency_said"] if figure.unit == "currency" else "") if x)


def _cell(state: str, **more: Any) -> dict[str, Any]:
    return {"state": state, **dict.fromkeys(("shown", "value", "unit", "currency", "date", "scope", "source_label", "field", "document", "calculation", "reason")), "hosts": [], **more}


def _found(f: Field) -> dict[str, Any]:
    return _cell(FOUND, shown=_shown(f), value=f["amount"], unit=fields.BY_ID[f["what"]].unit, currency=f["currency"], date=f["date"], scope=f["scope"],
                 source_label=f["label"], field=f["id"], document=f["document"])


def _missing(question: int, refused: Mapping[int, Sequence[str]], reason: str | None = None) -> dict[str, Any]:
    hosts = list(dict.fromkeys(refused.get(question, ())))
    return _cell(REFUSED if hosts else NOT_FOUND, hosts=hosts, reason=reason)


class _Made:
    """The calculations of one report, numbered as they are made."""

    def __init__(self) -> None:
        self.calculated: list[dict[str, Any]] = []

    def cell(self, what: str, value: Decimal, unit: str, formula: str, of: Sequence[Field], date: str, scope: str | None, currency: str | None = None, places: str = "0.1") -> dict[str, Any]:
        number = f"c{len(self.calculated) + 1}"
        shown = format(value.quantize(Decimal(places), ROUND_HALF_EVEN), ",f") + ("%" if unit == "%" else f" {currency}")
        self.calculated.append({"id": number, "what": what, "value": _plain(value), "unit": unit, "currency": currency, "shown": shown, "formula": formula,
                                "of": [f["id"] for f in of], "documents": list(dict.fromkeys(f["document"] for f in of)), "date": date, "scope": scope})
        label = max((f["label"] for f in of), key=check._RANK.__getitem__)  # as good as its worse source
        return _cell(CALCULATED, shown=shown, value=_plain(value), unit=unit, currency=currency, date=date, scope=scope, source_label=label, calculation=number)


def _same_day(a: Field, b: Field) -> bool:
    return a["date"] is not None and a["date"] == b["date"]


def _same_year(a: Field, b: Field) -> bool:
    first, second = fields.parsed(a["date"]), fields.parsed(b["date"])
    return bool(first and second) and first[0] == second[0]  # type: ignore[index]


def _why_not(a: Field | None, b: Field | None, first: str, second: str, by_year: bool = False, scoped: bool = True) -> str | None:
    """Why the two are not calculated with each other, in one line; None when they may be."""
    if a is None or b is None:
        return f"not calculated: {first if a is None else second} is not in the report"
    if a["date"] is None or b["date"] is None:
        return f"not calculated: the date of {first if a['date'] is None else second} is not confirmed"
    if not (_same_year(a, b) if by_year else _same_day(a, b)):
        return f"not calculated: {first} is of {a['date']} and {second} of {b['date']}"
    if a["currency"] != b["currency"]:
        return f"not calculated: {first} is in {a['currency']} and {second} in {b['currency']}"
    if a["scope"] is None or b["scope"] is None:
        return f"not calculated: the scope of {first if a['scope'] is None else second} is not confirmed"
    if scoped and a["scope"] != b["scope"]:
        return f"not calculated: {first} is of {a['scope']} and {second} of {b['scope']}"
    if fields.amount(b) == 0:
        return f"not calculated: {second} is zero"
    return None


def _pair(firsts: Sequence[Field], seconds: Sequence[Field], names: tuple[str, str], **rule: bool) -> tuple[Field, Field] | str:
    """The first two that may be calculated with each other, the best first; else why the best two may not."""
    for a in firsts:
        for b in seconds:
            if _why_not(a, b, *names, **rule) is None:
                return a, b
    return _why_not(firsts[0] if firsts else None, seconds[0] if seconds else None, *names, **rule) or ""


def _percent(a: Field, b: Field) -> Decimal:
    return fields.amount(a) / fields.amount(b) * _HUNDRED  # type: ignore[operator]


def _key_figures(by: Mapping[str, list[Field]], refused: Mapping[int, Sequence[str]], made: _Made) -> list[dict[str, Any]]:
    rows = []
    local = [f for f in by.get("assets", ()) if f["currency"] != "USD"]
    for what in KEY:
        figure = fields.BY_ID.get(what)
        label, question = (figure.label, figure.question) if figure else (ASSETS_USD, 1)
        found = [f for f in by.get(what, ()) if f["currency"] != "USD"] if what == "assets" else [f for f in by.get("assets", ()) if f["currency"] == "USD"] if what == "assets_usd" else by.get(what, [])
        reason = None
        if found:
            cell = _found(found[0])
        else:
            pair: tuple[Field, Field] | str | None = None
            if what == "assets_usd":
                pair = _pair(local, by.get("usd_rate", []), ("total assets", "the exchange rate"), scoped=False)
                if not isinstance(pair, str):
                    a, b = pair
                    cell = made.cell(what, fields.amount(a) / fields.amount(b), "currency", "total assets divided by the exchange rate of the same date", pair, a["date"], a["scope"], "USD", "1")  # type: ignore[operator]
            elif what == "assets_to_gdp":
                pair = _pair(local, by.get("gdp", []), ("total assets", "GDP"), by_year=True, scoped=False)
                if not isinstance(pair, str):
                    cell = made.cell(what, _percent(*pair), "%", "total assets divided by GDP of the same year", pair, pair[0]["date"], pair[0]["scope"])
            elif what == "loans_to_deposits":
                pair = _pair(by.get("loans", []), by.get("deposits", []), ("loans", "deposits"))
                if not isinstance(pair, str):
                    cell = made.cell(what, _percent(*pair), "%", "loans divided by deposits of the same date", pair, pair[0]["date"], pair[0]["scope"])
            if pair is None or isinstance(pair, str):
                cell, reason = _missing(question, refused, pair), pair
        rows.append({"what": what, "label": label, **cell, "others": [f["id"] for f in found[1:]]})
    return rows


def _bank_key(name: str) -> str:
    return " ".join(fields._name_words(name)) or name.casefold()


def _largest_banks(by: Mapping[str, list[Field]], refused: Mapping[int, Sequence[str]], made: _Made) -> dict[str, Any]:
    banks: dict[str, dict[str, list[Field]]] = {}
    for what in ("bank_assets", "bank_share", "bank_owner", "bank_systemic"):
        for f in by.get(what, ()):
            banks.setdefault(_bank_key(f["bank"]), {}).setdefault(what, []).append(f)
    dated = [f for own in banks.values() for f in own.get("bank_assets", ()) if f["date"] is not None]
    days: dict[tuple[str, str], set[str]] = {}
    for f in dated:
        days.setdefault((f["date"], f["currency"]), set()).add(_bank_key(f["bank"]))
    day, currency = max(days, key=lambda d: (len(days[d]), d)) if days else (None, None)
    totals = [f for f in by.get("assets", ()) if f["date"] == day and f["currency"] == currency and f["scope"] is not None] if day else []
    total = totals[0] if totals else None
    rows = []
    for key, own in banks.items():
        assets = next((f for f in own.get("bank_assets", ()) if (f["date"], f["currency"]) == (day, currency)), None) or next(iter(own.get("bank_assets", ())), None)
        on_day = assets is not None and (assets["date"], assets["currency"]) == (day, currency)
        share = next((f for f in own.get("bank_share", ()) if not day or f["date"] == day), None)
        if share:
            share_cell = _found(share)
        elif on_day and total:
            share_cell = made.cell("bank_share", _percent(assets, total), "%", "the bank's assets divided by the total assets of the same date", (assets, total), day, total["scope"])  # type: ignore[arg-type]
        else:
            share_cell = _missing(2, refused, "not calculated: the bank's assets and the total assets do not stand on one date" if assets else None)
        names = sorted({f["bank"] for found in own.values() for f in found}, key=lambda n: (-len(n), n))
        systemic = next(iter(own.get("bank_systemic", ())), None)
        rows.append({"bank": names[0], "on_day": on_day, "assets": _found(assets) if assets else _missing(2, refused), "share": share_cell,
                     "owner": _found(own["bank_owner"][0]) if own.get("bank_owner") else _missing(2, refused),
                     "systemic": _found(systemic) if systemic else _missing(2, refused)})
    rows.sort(key=lambda r: (not r["on_day"], -(Decimal(r["assets"]["value"]) if r["assets"]["value"] else Decimal(0)), r["bank"]))
    rows = rows[:MOST_BANKS]
    ranked = [r for r in rows if r["on_day"]]
    top = []
    for what, count in (("top3_share", 3), ("top5_share", 5)):
        figure = fields.BY_ID[what]
        if by.get(what):
            cell = _found(by[what][0])
        elif total and len(ranked) >= LEAST_FOR_TOP:
            of = [next(f for f in by["bank_assets"] if f["id"] == r["assets"]["field"]) for r in ranked[:count]]
            value = sum((fields.amount(f) for f in of), Decimal(0)) / fields.amount(total) * _HUNDRED  # type: ignore[misc,operator]
            cell = made.cell(what, value, "%", f"the assets of the {count} largest banks of this table divided by the total assets of the same date", (*of, total), day, total["scope"])  # type: ignore[arg-type]
        else:
            cell = _missing(2, refused, f"not calculated: the total assets and at least {LEAST_FOR_TOP} banks do not stand on one date")
        top.append({"what": what, "label": figure.label, **cell})
    return {"date": day, "currency": currency, "rows": rows, "top": top}


def _soundness(by: Mapping[str, list[Field]], refused: Mapping[int, Sequence[str]]) -> dict[str, Any]:
    series: dict[str, list[tuple[tuple[int, str | None], dict[int, Field]]]] = {}
    for what in SOUNDNESS:
        groups: dict[tuple[int, str | None], dict[int, Field]] = {}
        for f in sorted((f for f in by.get(what, ()) if f["date"] is not None), key=_order):
            groups.setdefault((f["document"], f["scope"]), {}).setdefault(fields.parsed(f["date"])[0], f)  # type: ignore[index]
        # the source with the most years, then the newest, then the better one
        series[what] = sorted(groups.items(), key=lambda g: (-len(g[1]), -max(g[1]), g[0][1] is None, check._RANK[next(iter(g[1].values()))["label"]], g[0][0]))
    newest = max((year for found in series.values() if found for year in found[0][1]), default=None)
    years = [y for y in range((newest or 0) - MOST_YEARS + 1, (newest or 0) + 1)
             if any(found and y in found[0][1] for found in series.values())] if newest else []
    if years:
        years = list(range(years[0], years[-1] + 1))

    def row(what: str, key: tuple[int, str | None], own: Mapping[int, Field]) -> dict[str, Any]:
        cells = {str(y): _found(own[y]) if y in own else _cell(NOT_FOUND) for y in years}
        methods = list(dict.fromkeys(f["method"] for y, f in own.items() if y in years and f["method"]))
        return {"what": what, "label": fields.BY_ID[what].label, "document": key[0], "scope": key[1], "cells": cells,
                "missing": [str(y) for y in years if y not in own], "method": methods}

    rows, apart = [], []
    for what in SOUNDNESS:
        found = series[what]
        if not found:
            if what == "liquidity" and (series["lcr"] or series["nsfr"]):
                continue  # the local ratio is asked for where the country has no LCR and no NSFR
            rows.append({"what": what, "label": fields.BY_ID[what].label, "document": None, "scope": None, "cells": {str(y): _missing(4, refused) for y in years},
                         "missing": [str(y) for y in years], "method": [], **{k: v for k, v in _missing(4, refused).items() if k in ("state", "hosts")}})
            continue
        rows.append({**row(what, *found[0]), "state": FOUND, "hosts": []})
        apart += [row(what, *other) for other in found[1:] if any(y in other[1] for y in years)]
    return {"years": [str(y) for y in years], "rows": rows, "apart": apart}


def tables(found: Sequence[Field], refused: Mapping[int, Sequence[str]] | None = None) -> dict[str, Any]:
    """The tables of the report from the fields that stand (`fields.Checked.fields`, after the review took its own away)."""
    refused, made = refused or {}, _Made()
    by: dict[str, list[Field]] = {}
    for f in sorted(found, key=_order):
        by.setdefault(f["what"], []).append(f)
    key = _key_figures(by, refused, made)
    return {"key_figures": key, "largest_banks": _largest_banks(by, refused, made), "soundness": _soundness(by, refused), "calculated": made.calculated}
