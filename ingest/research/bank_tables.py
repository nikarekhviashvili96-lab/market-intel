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
"reason", "hosts"}`. Its state is "found", "calculated", "not found" or "refused": the last only when a session sought that
very figure at a site that refused it (`refused`: the figure's id → the hosts; banking.refused), never an estimate. The sites
are named once, in "refused_hosts", and the page says them under the tables. "reason" says in
one line why nothing was calculated.

Calculated only when both figures are in the report (decided point 4): the same currency; the same date for two stocks,
the same year for assets to GDP; a scope that stands; a value in US dollars only from a rate of the very same date.
The arithmetic is decimal; only "shown" is rounded.
"""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from decimal import ROUND_HALF_EVEN, Decimal
from typing import Any

from ingest.research import check, fields
from ingest.research import text as t

KEY = ("banks", "assets", "assets_usd", "gdp", "assets_to_gdp", "financial_system_share", "state_share", "foreign_share", "private_share",
       "car", "tier1", "cet1", "npl", "provisions", "roa", "roe", "lcr", "nsfr", "liquidity", "loans", "loans_corporate", "loans_household", "deposits",
       "loans_to_deposits", "loans_fx_share", "deposits_fx_share", "deposit_limit", "deposit_fund")
SOUNDNESS = ("car", "tier1", "cet1", "npl", "provisions", "roa", "roe", "lcr", "nsfr", "liquidity")
ASSETS_USD = "Total assets in US dollars"
MOST_BANKS, MOST_YEARS, LEAST_FOR_TOP = 10, 5, 5
FOUND, CALCULATED, NOT_FOUND, REFUSED = "found", "calculated", "not found", "refused"
ANOTHER, LATER = "another source", "later"  # what stands beside a figure
ONLY_LATER, NO_SHARE = "the figure in force was not found, only one for later", "not shown: a share above 100% is no share"
MOST_BESIDE = 3
_SHARES = frozenset(("financial_system_share", "bank_share", "top3_share", "top5_share", "state_share", "foreign_share", "private_share", "loans_fx_share", "deposits_fx_share"))
_HUNDRED = Decimal(100)
Field = Mapping[str, Any]
Refused = Mapping[str, Sequence[str]]  # a figure's id → the sites that refused a session while it sought that very figure


def _order(f: Field, today: str | None = None) -> tuple[Any, ...]:
    """The newest period first, by the day it ends on (fields.period_end: "2025" and "2025-Q4" end after June 2025); then,
    within one date, the field whose scope stands, the better source (official, international, press), the first read. A
    field without a date comes after every one that has it. A bare year that is not over at the run's day may be cut from
    any month of it: it stands after that year's figures that name a month or a quarter, and before the year before."""
    return (f["date"] is None, [-x for x in _ends(f["date"], today)], f["scope"] is None, check._RANK[f["label"]], f["document"], f["id"])


def _ends(date: str | None, today: str | None) -> tuple[int, ...]:
    """The day a period ends on, for the order; a bare year that is not over at the run's day counts before its first month."""
    ends = tuple(fields.period_end(date) or (0, 0, 0))
    if today and date and re.fullmatch(r"\d{4}", date) and ends >= tuple(int(x) for x in today[:10].split("-")):
        return (ends[0], 0, 0)
    return ends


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


def _found(f: Field, today: str | None = None) -> dict[str, Any]:
    """`today` for a figure that is published month by month: one older than twelve months says "newest found"."""
    old = {"newest_found": True} if f["what"] in fields.CURRENT and fields.is_old(f["date"], today) else {}
    return _cell(FOUND, shown=_shown(f), value=f["amount"], unit=fields.BY_ID[f["what"]].unit, currency=f["currency"], date=f["date"], scope=f["scope"],
                 source_label=f["label"], field=f["id"], document=f["document"], **old)


def _missing(what: str, refused: Refused, reason: str | None = None) -> dict[str, Any]:
    """The cell of a figure that is not there: "refused" only when this very figure was sought at a site that refused."""
    hosts = list(dict.fromkeys(refused.get(what, ())))
    return _cell(REFUSED if hosts else NOT_FOUND, hosts=hosts, reason=reason)


class _Made:
    """The calculations of one report, numbered as they are made."""

    def __init__(self) -> None:
        self.calculated: list[dict[str, Any]] = []

    def cell(self, what: str, value: Decimal, unit: str, formula: str, of: Sequence[Field], date: str, scope: str | None, currency: str | None = None, places: str = "0.1") -> dict[str, Any]:
        number = f"c{len(self.calculated) + 1}"
        try:
            if not value.is_finite():
                raise ArithmeticError
            shown = format(value.quantize(Decimal(places), ROUND_HALF_EVEN), ",f") + ("%" if unit == "%" else f" {currency}")
        except ArithmeticError:  # an amount beyond all bounds is a fault of its source: no cell, and no fault of the report
            return _missing(what, {}, "not calculated: the result is beyond every bound")
        self.calculated.append({"id": number, "what": what, "value": _plain(value), "unit": unit, "currency": currency, "shown": shown, "formula": formula,
                                "of": [f["id"] for f in of], "documents": list(dict.fromkeys(f["document"] for f in of)), "date": date, "scope": scope})
        label = max((f["label"] for f in of), key=check._RANK.__getitem__)  # as good as its worse source
        return _cell(CALCULATED, shown=shown, value=_plain(value), unit=unit, currency=currency, date=date, scope=scope, source_label=label, calculation=number)


def _same_day(a: Field, b: Field, strict: bool = False) -> bool:
    """Two figures of one day. A year or a month alone names no day: two stocks of one document's year are its year-end, a
    rate of a year may be an average, and two documents' "2025" may be two days."""
    if a["date"] is None or a["date"] != b["date"]:
        return False
    return bool(fields.parsed(a["date"])[2]) or not strict and a["document"] == b["document"]  # type: ignore[index]


def _same_year(a: Field, b: Field) -> bool:
    first, second = fields.parsed(a["date"]), fields.parsed(b["date"])
    return bool(first and second) and first[0] == second[0]  # type: ignore[index]


def _why_not(a: Field | None, b: Field | None, first: str, second: str, by_year: bool = False, scoped: bool = True, strict: bool = False) -> str | None:
    """Why the two are not calculated with each other, in one line; None when they may be."""
    if a is None or b is None:
        return f"not calculated: {first if a is None else second} is not in the report"
    if a["date"] is None or b["date"] is None:
        return f"not calculated: the date of {first if a['date'] is None else second} is not confirmed"
    if not (_same_year(a, b) if by_year else _same_day(a, b, strict)):
        if by_year or a["date"] != b["date"]:
            return f"not calculated: {first} is of {a['date']} and {second} of {b['date']}"
        return f"not calculated: {first} and {second} are of {a['date']}" + (", which names no day" if strict else " in two documents, which may be two days")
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


def _is_later(f: Field, today: str | None) -> bool:
    """The figure is dated after the run's day: adopted for later, never the one in force."""
    date, now = fields.parsed(f["date"]), fields.parsed(today)
    if not date or not now:
        return False
    year, month, day, quarter = date
    return (year, quarter * 3 - 2 if quarter else month or 1, day or 1) > now[:3]


def _beside(found: Sequence[Field], later: Sequence[Field]) -> list[dict[str, str]]:
    """What stands beside the figure of a row: another source's figure of the same date that differs, and one for later."""
    first = found[0] if found else None
    other = [f for f in found[1:] if first and first["date"] is not None and (f["date"], f["scope"], f["currency"]) == (first["date"], first["scope"], first["currency"])
             and f["document"] != first["document"] and f["amount"] != first["amount"]]
    return [*({"kind": ANOTHER, "field": f["id"]} for f in other[:MOST_BESIDE]), *({"kind": LATER, "field": f["id"]} for f in later[:MOST_BESIDE])]


def _too_large(f: Field) -> bool:
    return fields.BY_ID[f["what"]].unit == "%" and f["what"] in _SHARES and fields.amount(f) > _HUNDRED  # type: ignore[operator]


def _key_figures(by: Mapping[str, list[Field]], later: Mapping[str, list[Field]], refused: Refused, made: _Made, today: str | None = None) -> list[dict[str, Any]]:
    rows = []

    def of(source: Mapping[str, list[Field]], what: str) -> list[Field]:
        if what in ("assets", "assets_usd"):
            return [f for f in source.get("assets", ()) if (f["currency"] == "USD") == (what == "assets_usd")]
        return [f for f in source.get(what, ()) if not _too_large(f)]

    local = of(by, "assets")
    for what in KEY:
        figure = fields.BY_ID.get(what)
        label = figure.label if figure else ASSETS_USD
        found, after = of(by, what), of(later, what)
        if found:
            cell = _found(found[0], today)
        else:
            pair: tuple[Field, Field] | str | None = None
            if what == "assets_usd":  # from the figure of the row above, and no other
                pair = _pair(local[:1], by.get("usd_rate", []), ("total assets", "the exchange rate"), scoped=False, strict=True)
                if not isinstance(pair, str):
                    a, b = pair
                    cell = made.cell(what, fields.amount(a) / fields.amount(b), "currency", "total assets divided by the exchange rate of the same date", pair, a["date"], a["scope"], "USD", "1")  # type: ignore[operator]
            elif what == "assets_to_gdp":
                pair = _pair(by.get("assets", []), by.get("gdp", []), ("total assets", "GDP"), by_year=True, scoped=False)
                if not isinstance(pair, str):
                    cell = made.cell(what, _percent(*pair), "%", "total assets divided by GDP of the same year", pair, pair[0]["date"], pair[0]["scope"])
            elif what == "loans_to_deposits":
                pair = _pair(by.get("loans", []), by.get("deposits", []), ("loans", "deposits"))
                if not isinstance(pair, str):
                    cell = made.cell(what, _percent(*pair), "%", "loans divided by deposits of the same date", pair, pair[0]["date"], pair[0]["scope"])
            elif what == "assets" and of(by, "assets_usd"):
                pair = "found only in US dollars: see the next row"
            elif after:
                pair = ONLY_LATER
            elif any(_too_large(f) for f in by.get(what, ())):
                pair = NO_SHARE
            if pair is None or isinstance(pair, str):
                cell = _missing(what, refused, pair)
        rows.append({"what": what, "label": label, **cell, "others": [f["id"] for f in found[1:]], "also": _beside(found, after)})
    return rows


_FORMS = frozenset("jsc ojsc cjsc pjsc llc plc ltd inc ag sa nv joint stock company the bank banks".split())
_JOINS = frozenset(("of", "and"))


def _bank_key(name: str) -> str:
    """A bank's name without its legal form and the word "bank": "Firefly Bank JSC" and "Firefly" are one name. "of" stays:
    "Bank of Teasdale" is not "Teasdale Bank"."""
    return " ".join(w for w in re.findall(r"\w+", t.fold(name).casefold()) if w not in _FORMS) or name.casefold()


def _banks(by: Mapping[str, list[Field]], today: str | None = None) -> tuple[dict[str, dict[str, list[Field]]], dict[str, list[str]], list[tuple[str, str]]]:
    """The banks by name: key → its fields. Two names of which one holds every word of the other are one bank only when both
    have the same assets on the same day (and never when they differ by "of" alone); the names taken in so: key → names.
    Such a pair with assets of its own each, of which nobody can say whether it is one bank: the last list."""
    banks: dict[str, dict[str, list[Field]]] = {}
    for what in ("bank_assets", "bank_share", "bank_owner", "bank_systemic"):
        for f in by.get(what, ()):
            banks.setdefault(_bank_key(f["bank"]), {}).setdefault(what, []).append(f)
    into: dict[str, str] = {}
    unclear: list[tuple[str, str]] = []
    keys = list(banks)
    for n, a in enumerate(keys):
        for b in keys[n + 1:]:
            first, second = frozenset(a.split()) - _JOINS, frozenset(b.split()) - _JOINS
            if not first or not second or not (first <= second or second <= first):
                continue
            ours, theirs = banks[a].get("bank_assets", []), banks[b].get("bank_assets", [])
            if first != second and any(x["date"] is not None and (x["date"], x["currency"], x["amount"]) == (y["date"], y["currency"], y["amount"]) for x in ours for y in theirs):
                into[b] = into.get(a, a)
            elif ours and theirs:
                unclear.append((a, b))
    taken: dict[str, list[str]] = {}
    for b, a in into.items():
        taken.setdefault(a, []).extend(sorted({f["bank"] for found in banks[b].values() for f in found}))
        for what, found in banks.pop(b).items():
            banks[a][what] = sorted([*banks[a].get(what, []), *found], key=lambda f: _order(f, today))
    return banks, taken, [(a, b) for a, b in unclear if a in banks and b in banks]


def _largest_banks(by: Mapping[str, list[Field]], refused: Refused, made: _Made, today: str | None = None) -> dict[str, Any]:
    banks, taken, unclear = _banks(by, today)
    dated = [f for own in banks.values() for f in own.get("bank_assets", ()) if f["date"] is not None]
    days: dict[tuple[str, str], set[str]] = {}
    for key, own in banks.items():
        for f in own.get("bank_assets", ()):
            if f["date"] is not None:
                days.setdefault((f["date"], f["currency"]), set()).add(key)
    # the newest date that has enough banks for a share of the largest; where none has, the date with the most banks
    enough = [d for d in days if len(days[d]) >= LEAST_FOR_TOP]
    day, currency = (max(enough, key=lambda d: (_ends(d[0], today), len(days[d]), d)) if enough else max(days, key=lambda d: (len(days[d]), _ends(d[0], today), d))) if dated else (None, None)
    of_day = [f for f in by.get("assets", ()) if f["date"] == day and f["currency"] == currency and f["scope"] is not None] if day else []
    total = next((f for f in of_day if f["scope"] == fields.ALL_BANKS), None)  # a share is a share of all banks
    no_total = f"not calculated: the total assets found are of {of_day[0]['scope']}, not of all banks" if of_day and not total else None
    if total and fields.amount(total) == 0:
        total, no_total = None, "not calculated: the total assets are zero"
    names = {key: sorted({f["bank"] for found in own.values() for f in found} - {*taken.get(key, ())}, key=lambda n: (-len(n), n)) for key, own in banks.items()}
    rows = []
    for key, own in banks.items():
        every = own.get("bank_assets", [])
        assets = next((f for f in every if (f["date"], f["currency"]) == (day, currency)), None) or next(iter(every), None)
        on_day = assets is not None and (assets["date"], assets["currency"]) == (day, currency)
        share = next((f for f in own.get("bank_share", ()) if not day or f["date"] == day), None)
        if share:
            share_cell = _missing("bank_share", refused, NO_SHARE) if _too_large(share) else _found(share)
        elif on_day and total and _same_day(assets, total):  # type: ignore[arg-type]
            if fields.amount(assets) > fields.amount(total):  # type: ignore[arg-type,operator]
                share_cell = _missing("bank_share", refused, "not calculated: the bank's assets are larger than the total assets")
            else:
                share_cell = made.cell("bank_share", _percent(assets, total), "%", "the bank's assets divided by the total assets of the same date", (assets, total), day, total["scope"])  # type: ignore[arg-type]
        else:
            share_cell = _missing("bank_share", refused, (on_day and no_total or "not calculated: the bank's assets and the total assets do not stand on one date") if assets else None)
        systemic = next(iter(own.get("bank_systemic", ())), None)
        beside = _beside([assets, *(f for f in every if f is not assets)], ()) if assets else []
        rows.append({"bank": names[key][0], "also_named": list(taken.get(key, [])), "on_day": on_day, "date": assets["date"] if assets else None,
                     "assets": {**_found(assets, today if not any(f["date"] and assets["date"] and fields.period_end(f["date"]) > fields.period_end(assets["date"]) for f in every) else None), "also": beside} if assets else _missing("bank_assets", refused), "share": share_cell,
                     "owner": _found(own["bank_owner"][0]) if own.get("bank_owner") else _missing("bank_owner", refused),
                     "systemic": _found(systemic) if systemic else _missing("bank_systemic", refused)})

    def size(r: Mapping[str, Any]) -> Decimal:
        return Decimal(r["assets"]["value"]) if r["assets"]["value"] else Decimal(-1)

    def part(r: Mapping[str, Any]) -> Decimal:
        return Decimal(r["share"]["value"]) if r["share"]["value"] else Decimal(-1)

    # a bank without its assets and without its share is not in the table (the owner's order of 2026-12-31, point 4)
    rows = [r for r in rows if r["assets"]["value"] is not None or r["share"]["value"] is not None]
    # the ten largest whatever their date. The banks of the table's date stand first, the largest at the top; then those of
    # another date, the largest first; a bank with its share alone last, by its share
    rows = sorted(rows, key=lambda r: (-size(r), -part(r), r["bank"]))[:MOST_BANKS]
    rows.sort(key=lambda r: (r["assets"]["value"] is None, not r["on_day"], -size(r), -part(r), r["bank"]))
    ranked = [r for r in rows if r["on_day"]]
    others = [r for r in rows if not r["on_day"] and r["assets"]["value"] is not None]
    doubt = f'it is not clear whether "{names[unclear[0][0]][0]}" and "{names[unclear[0][1]][0]}" are one bank' if unclear else None
    top = []
    for what, count in (("top3_share", 3), ("top5_share", 5)):
        figure = fields.BY_ID[what]
        published = next((f for f in by.get(what, ())), None)
        larger = next((r for r in others if len(ranked) >= count and (r["assets"]["currency"] != currency or size(r) > size(ranked[count - 1]))), None)
        if published:
            cell = _missing(what, refused, NO_SHARE) if _too_large(published) else _found(published)
        elif no_total:
            cell = _missing(what, refused, no_total)
        elif doubt:
            cell = _missing(what, refused, f"not calculated: {doubt}")
        elif larger:
            cell = _missing(what, refused, f"not calculated: {larger['bank']} has larger assets on another date ({larger['date'] or 'date not confirmed'})")
        elif total and len(ranked) >= LEAST_FOR_TOP and all(_same_day(f, total) for f in by["bank_assets"] if f["id"] in {r["assets"]["field"] for r in ranked[:count]}):
            of = [next(f for f in by["bank_assets"] if f["id"] == r["assets"]["field"]) for r in ranked[:count]]
            value = sum((fields.amount(f) for f in of), Decimal(0)) / fields.amount(total) * _HUNDRED  # type: ignore[misc,operator]
            if value > _HUNDRED:
                cell = _missing(what, refused, "not calculated: the banks' assets are larger than the total assets")
            else:
                cell = made.cell(what, value, "%", f"the assets of the {count} largest banks of this table divided by the total assets of the same date", (*of, total), day, total["scope"])  # type: ignore[arg-type]
        else:
            cell = _missing(what, refused, f"not calculated: the total assets and at least {LEAST_FOR_TOP} banks do not stand on one date")
        top.append({"what": what, "label": figure.label, **cell})
    said = []
    if ranked and others:
        said.append(f"Ranked by assets among the banks of {day} only. Of another date, and not ranked with them: {', '.join(f'''{r['bank']} ({r['date'] or 'date not confirmed'})''' for r in others)}.")
    if doubt:
        said.append(f"{doubt[0].upper()}{doubt[1:]}, so no share of the largest banks was calculated.")
    return {"date": day, "currency": currency, "rows": rows, "top": top, "note": " ".join(said) or None}


def _is_year_end(f: Field) -> bool:
    _, month, _, quarter = fields.parsed(f["date"])  # type: ignore[misc]
    return month == 12 or quarter == 4 or not month and not quarter


SEVERAL_REPORTS = "Each year from the report of the same source that gives it; the source may have changed its definition between them."
LEAST_YEARS = 3  # of a series: with fewer in one document, the yearly reports of the same site are read as one source


def _soundness(by: Mapping[str, list[Field]], refused: Refused, sites: Mapping[int, str] | None = None) -> dict[str, Any]:
    """One series is one document, one scope and one definition: where a document names two methods for a ratio, each is a
    series of its own. A year's cell holds the year's own value or its year-end one; a mid-year value stands beside.
    Where no document gives three years of a ratio, the documents of ONE site with one scope are one series, each year from
    the best of them (the owner's order of 2026-12-31, point 6: "from the yearly reports if no table exists"); the row says
    so. A ratio of which nothing was found has no row: it is named in "missing"."""
    Series = tuple[tuple[int, str | None, str | None], dict[int, Field]]
    series: dict[str, list[Series]] = {}
    beside: dict[str, list[Field]] = {}
    several: dict[str, tuple[int, str | None, str | None]] = {}
    for what in SOUNDNESS:
        dated = [f for f in by.get(what, ()) if f["date"] is not None]
        methods: dict[tuple[int, str | None], set[str]] = {}
        for f in dated:
            methods.setdefault((f["document"], f["scope"]), set()).update([f["method"]] if f["method"] else [])
        groups: dict[tuple[int, str | None, str | None], dict[int, Field]] = {}
        for f in dated:
            if _is_year_end(f):
                source = (f["document"], f["scope"])
                groups.setdefault((*source, f["method"] if len(methods[source]) > 1 else None), {}).setdefault(fields.parsed(f["date"])[0], f)  # type: ignore[index]
        beside[what] = [f for f in dated if not _is_year_end(f)]
        # the source with the newest year, then with the most years, then the better one
        series[what] = sorted(groups.items(), key=lambda g: (-max(g[1]), -len(g[1]), g[0][1] is None, check._RANK[next(iter(g[1].values()))["label"]], g[0][0], g[0][2] or ""))
        if sites and series[what] and max(len(own) for _, own in series[what]) < LEAST_YEARS:
            joined: dict[tuple[str, str], dict[int, Field]] = {}
            for f in dated:  # in the order of `_order`: the best of a year first
                if _is_year_end(f) and f["scope"] is not None and f["document"] in sites:
                    joined.setdefault((sites[f["document"]], f["scope"]), {}).setdefault(fields.parsed(f["date"])[0], f)  # type: ignore[index]
            # the newest year first, then the most years; never two methods that the source names apart in one row
            one_method = {key: own for key, own in joined.items() if len({f["method"] for f in own.values() if f["method"]}) <= 1}
            best = max(one_method.items(), key=lambda g: (max(g[1]), len(g[1])), default=None)
            newest_alone = max(max(own) for _, own in series[what])
            if best and len(best[1]) >= LEAST_YEARS and len({f["document"] for f in best[1].values()}) > 1 and max(best[1]) >= newest_alone:
                first = min(f["document"] for f in best[1].values())
                several[what] = (first, best[0][1], None)
                series[what] = [(several[what], best[1]), *((key, own) for key, own in series[what] if not all(f in best[1].values() for f in own.values()))]
    newest = max((year for found in series.values() if found for year in found[0][1]), default=None)
    years = [y for y in range((newest or 0) - MOST_YEARS + 1, (newest or 0) + 1)
             if any(found and y in found[0][1] for found in series.values())] if newest else []
    if years:
        years = list(range(years[0], years[-1] + 1))

    def row(what: str, key: tuple[int, str | None, str | None], own: Mapping[int, Field]) -> dict[str, Any]:
        cells = {str(y): _found(own[y]) if y in own else _cell(NOT_FOUND) for y in years}
        methods = list(dict.fromkeys(f["method"] for y, f in own.items() if y in years and f["method"]))
        return {"what": what, "label": fields.BY_ID[what].label, "document": key[0], "scope": key[1], "cells": cells,
                "missing": [str(y) for y in years if y not in own], "method": methods, "other_dates": []}

    rows, apart, gone = [], [], []
    for what in SOUNDNESS:
        found = series[what]
        # what no column of the table holds: a mid-year value, and a series that ends before the table's years
        outside = sorted([*beside[what], *(f for _, own in found[1:] if not any(y in own for y in years) for f in own.values()),
                          *(f for _, own in found[:1] for y, f in own.items() if y not in years)], key=_order)
        others = [_found(f) for f in outside[:MOST_BESIDE]]
        if not found:
            if what == "liquidity" and (series["lcr"] or series["nsfr"]) and not others:
                continue  # the local ratio is asked for where the country has no LCR and no NSFR
            if not others:
                gone.append(fields.BY_ID[what].label)  # no row in which everything is empty
                continue
            state = {"state": FOUND, "hosts": []} if others else {k: v for k, v in _missing(what, refused).items() if k in ("state", "hosts")}
            rows.append({"what": what, "label": fields.BY_ID[what].label, "document": None, "scope": None, "cells": {str(y): _cell(NOT_FOUND) if others else _missing(what, refused) for y in years},
                         "missing": [str(y) for y in years], "method": [], "other_dates": others, **state})
            continue
        rows.append({**row(what, *found[0]), "state": FOUND, "hosts": [], "other_dates": others, **({"several": True} if several.get(what) == found[0][0] else {})})
        apart += [row(what, *other) for other in found[1:] if any(y in other[1] for y in years)]
    return {"years": [str(y) for y in years], "rows": rows, "apart": apart[:MOST_APART], "missing": gone}


MOST_APART = 60  # rows of other sources the page takes (web/lib/research.ts)


def tables(found: Sequence[Field], refused: Refused | None = None, today: str | None = None, sites: Mapping[int, str] | None = None) -> dict[str, Any]:
    """The tables of the report from the fields that stand (`fields.Checked.fields`, after the review took its own away).
    `today` is the run's day: a figure dated after it is one for later, stands beside the one in force and is in no
    calculation and no series."""
    refused, made = refused or {}, _Made()
    by: dict[str, list[Field]] = {}
    later: dict[str, list[Field]] = {}
    for f in sorted(found, key=lambda f: _order(f, today)):
        (later if _is_later(f, today) else by).setdefault(f["what"], []).append(f)
    key = _key_figures(by, later, refused, made, today)
    return {"key_figures": key, "largest_banks": _largest_banks(by, refused, made, today), "soundness": _soundness(by, refused, sites), "calculated": made.calculated,
            "refused_hosts": list(dict.fromkeys(host for hosts in refused.values() for host in hosts))}
