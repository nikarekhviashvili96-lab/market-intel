"""The sheets Summary, Valuation and Multiples of the workbook (the owner, 2027-01-02): every method beside the price.

The rows come from ONE place, the calculation's own list `football_field` (its ids, its order, its reasons), which the site draws too.
A row is a method and a view; a method without a value stays in the list with the calculation's own reason. Nothing is averaged.

The peers' and the company's own multiples are made again by formulas from what the site hands to the calculation (`prices`, `peers`, `own`:
ingest/valuation_inputs/beside.py reads them here too): the stored quarters, closes and counts are typed with their day, every sum,
multiple, quartile and value of one share is a formula."""
from __future__ import annotations

import datetime as dt
import importlib
import math
from decimal import Decimal
from typing import Any

MONEY, RATE, SHARE, DAY, COUNT = "#,##0;(#,##0);-", "0.00;(0.00)", "#,##0.00;(#,##0.00)", "d mmm yyyy", "#,##0.000"
TIMES = '0.00"x";(0.00"x")'
SIGNED, SIGNED_RATE = "+#,##0.00;-#,##0.00;0.00", '+0.0"%";-0.0"%";0.0"%"'
GREY, BLUE, INK, PALE = "#595959", "#0000FF", "#1F3864", "#EAF0FA"
NO_VALUE = "no value"
# The names of the rows are the site's own (web/lib/companies/lab-words.ts, BAR_NAMES); a test holds them together.
NAMES = {
    "dcf_cases": "DCF, Bear to Bull", "dcf_cost_and_growth": "DCF, WACC and growth for ever", "economic_profit": "Economic profit",
    "peers_ev_to_ebitda": "EV/EBITDA of peers", "peers_ev_to_ebit": "EV/EBIT of peers", "peers_price_to_earnings": "P/E of peers",
    "peers_ev_to_revenue": "EV/Sales of peers", "own_multiples": "Own multiples, five years", "price_range_52_weeks": "Price of 52 weeks",
    "analyst_targets": "Analysts' targets",
}
# What a row values, and what its three values are
ABOUT = {
    "dcf_cases": "The cash the company will earn, discounted. Bear, Base, Bull.", "dcf_cost_and_growth": "Base with WACC and growth for ever half a point down and up. Lowest, Base, highest.",
    "economic_profit": "A check of the DCF: capital in place plus the profit above its cost. Base.",
    "peers_ev_to_ebitda": "Profit before depreciation, at the peers' multiple.", "peers_ev_to_ebit": "Operating profit, at the peers' multiple.",
    "peers_price_to_earnings": "Net income, at the peers' multiple.", "peers_ev_to_revenue": "Revenue, at the peers' multiple.",
    "own_multiples": "The company's own multiples at its last five year ends, on today's figures.",
    "price_range_52_weeks": "No valuation, for orientation: lowest close, price, highest close.", "analyst_targets": "No valuation, for orientation.",
}
WEAK = {
    "peers_ev_to_ebitda": "Leaves out what must be invested to keep going.", "peers_ev_to_ebit": "Leaves out differences in growth and tax.",
    "peers_price_to_earnings": "Moves with debt and with one-off items.", "peers_ev_to_revenue": "Says nothing about profit.",
}
PEER_LINES = {"peers_ev_to_ebitda": "ebitda", "peers_ev_to_ebit": "operating_income", "peers_price_to_earnings": "net_income", "peers_ev_to_revenue": "revenue"}
LINE_NAMES = {"revenue": "Revenue", "operating_income": "Operating income", "depreciation_amortisation": "Depreciation and amortisation", "net_income": "Net income"}
OWN_LINES = {"ev_to_ebitda": "ebitda", "ev_to_ebit": "operating_income", "ev_to_revenue": "revenue"}
OWN_MEASURES = {"ev_to_ebitda": "ebitda", "ev_to_ebit": "operating_income_shown", "ev_to_revenue": "revenue_shown"}
OF_A_FIGURE = ("dcf_cases", "economic_profit")  # the rows whose weak point names a figure, by a formula
LINES_ONLY = ("net_debt", "non_controlling_interests", "redeemable_interests", "preferred_shares")  # used where the site stores no enterprise value of a year
VIEW, NO_VIEW = "Calculation", "No forecast"


def packed(name: str) -> Any:
    """A module of the rules: beside this package in the repository, or packed at the top beside the service."""
    try:
        return importlib.import_module(f"..valuation_inputs.{name}", __package__)
    except (ImportError, ValueError):
        return importlib.import_module(f"valuation_inputs.{name}")


def shown(node: Any) -> float | None:
    """A figure as the site shows it."""
    return None if not node else float(node["text"].replace(",", "").replace("\u2212", "-"))


# --------------------------------------------------------------------------------------------------- the data
def field_of(got: dict[str, Any]) -> list[dict[str, Any]]:
    """The rows of the football field as the calculation gives them: nothing added, left out or put in another order."""
    views = ((got.get("lab") or {}).get("views") or {})
    return [{"id": one["id"], "kind": one["kind"], "reason": one["reason"], "forecast": not one["independent_of_dcf"], "low": shown(one["low"]), "middle": shown(one["middle"]),
             "high": shown(one["high"]), "figures": one["figures"]} for one in views.get("football_field") or []]


def millions(worth: Decimal | None) -> float | None:
    return None if worth is None else float(worth / 1_000_000)


def four_quarters(rows: Any, name: str) -> dict[str, Any] | None:
    """The four newest stored quarters, oldest first, as beside.py, `twelve_months`, takes them: each ends the day before the next starts."""
    beside = packed("beside")
    of = [row for row in rows if row.item in beside.LINES and row.basis == beside.QUARTER]
    if not of:
        return None
    starts, ends = {row.end: row.start for row in of}, []
    end: dt.date | None = max(starts)
    for _ in range(4):
        ends.append(end)
        end = starts[end] - dt.timedelta(days=1) if end in starts else None
    ends.reverse()
    value = {(row.item, row.end): row.value for row in of}
    return {"name": name, "ends": ends, "lines": {line: [millions(value.get((line, day))) for day in ends] for line in LINE_NAMES}}


def beside_of(request: dict[str, Any], field: list[dict[str, Any]]) -> dict[str, Any]:
    """What the site handed over beside the document, as figures to type: nothing is estimated, and a part that is not there stays out."""
    beside, document = packed("beside"), packed("document")

    def part(key: str, read: Any) -> Any:
        try:
            return read(request.get(key))
        except document.NotADocument:
            return None  # the calculation's own reason stands in the list

    prices, peers, own = part("prices", beside.read_prices), part("peers", beside.read_peers), part("own", beside.read_own)
    stored, market = document.from_document(request["document"]), document._market(request["market"])
    day, bars = market["close_day"], {one["id"]: one for one in field}
    out: dict[str, Any] = {"companies": [], "peers": [], "years": [], "closes": [], "used": {}, "shown": None, "price_day": day}
    mine = four_quarters(peers.own, stored.ticker) if peers else None
    past = four_quarters(own.quarters, stored.ticker) if own else None
    if mine or past:
        out["companies"].append(mine or past)
    if mine and past and mine != past:
        out["companies"].append({**past, "name": f"{stored.ticker}, as handed over with its own years"})
    out["own_at"] = len(out["companies"]) - 1

    if peers and day is not None:
        for peer in peers.peers:
            got = beside.peer_multiples(peer, day)
            quarters = four_quarters(peer.quarters or (), peer.name)
            one: dict[str, Any] = {"name": peer.name, "used": [f"peers_{key}" for key, (worth, _why) in got.items() if worth is not None],
                                   "left_out": list(dict.fromkeys(why for _worth, why in got.values() if why))}
            if quarters:
                end = quarters["ends"][-1]
                worth, whole = beside.at_close(peer.quarters, "market_value", end), beside.at_close(peer.quarters, "enterprise_value", end)
                if worth is not None:
                    there = worth.close if worth.close_day == day else next((row.close for row in peer.closes if row.day == day), None)
                    one.update(stored_day=worth.close_day, stored_close=float(worth.close), close=None if there is None else float(there), market_value=millions(worth.value),
                               enterprise_value=None if whole is None else millions(whole.value))
                one["at"] = len(out["companies"])
                out["companies"].append(quarters)
            out["peers"].append(one)

    made = (bars.get("own_multiples") or {}).get("figures", {}).get("multiples") or {}
    if own and made:
        out["shown"] = bars["own_multiples"]["figures"].get("shown")
        out["has_value"] = [key for key, one in made.items() if one.get("value_middle")]
        out["used"] = {key: [year["fiscal_year"] for year in one["years"]] for key, one in made.items()}
        out["years"] = own_years(beside, own, stored.counts, made)
    if prices and day is not None and (bars.get("price_range_52_weeks") or {}).get("low") is not None:
        start = day - dt.timedelta(weeks=beside.WEEKS)
        out["closes"] = [(row.day, float(row.close), float(row.split)) for row in prices if start <= row.day <= day]
    return out


def own_years(beside: Any, own: Any, counts: Any, made: dict[str, Any]) -> list[dict[str, Any]]:
    """The last five fiscal years, oldest first: the close, the count and the lines behind each multiple, by the rule of beside.py, `own_multiple`."""
    ends = {year: end for of, year, end, *_ in own.years if of != beside.AVERAGE}
    value = {(of, year): worth for of, year, _end, worth, _filed in own.years}
    filed = {year: day for of, year, _end, _worth, day in own.years if of == beside.AVERAGE}
    out = []
    for year in sorted(ends, reverse=True)[: beside.YEARS]:
        end = ends[year]
        close = max((row for row in own.closes if end - beside.CLOSE_SLACK <= row.day <= end), key=lambda row: row.day, default=None)
        count = None if close is None else beside.count_near(counts, own.splits, close.day)
        average = value.get((beside.AVERAGE, year))
        stands_in = close is not None and count is None and average is not None and average > 0 and filed.get(year) is not None
        raw = None if count is None else next(worth for day, worth in counts if day == count[0])
        if stands_in:
            raw = average / 1_000_000
            count = (end, beside.average_at(raw, filed[year], own.splits, close.day))
        by_lines = stands_in and all(value.get((of, year)) is None for of in beside.AT_YEAR)
        reasons = list(dict.fromkeys(one["reason"] for got in made.values() for one in got["left_out"] if one["fiscal_year"] == year))
        out.append({"fiscal_year": year, "end": end, "close_day": close and close.day, "close": close and float(close.close), "count_day": count and count[0],
                    "count": None if raw is None else float(raw), "splits": None if not raw else float(count[1] / raw), "average": stands_in, "by_lines": by_lines,
                    **{key: millions(value.get((key, year))) for key in ("enterprise_value", "market_value", "net_debt", *beside.BRIDGE_LINES, *OWN_MEASURES.values())},
                    "left_out": reasons})
    return out[::-1]


# ------------------------------------------------------------------------------------------- the sheet Multiples
def lines_of(words: str, width: float) -> int:
    return max(1, math.ceil(len(words) * 1.03 / width))


def multiples_sheet(b: Any, ws: Any, data: dict[str, Any], price: str, bridge: str, shares: str) -> dict[str, tuple[str, str, str]]:
    """Writes the sheet; gives for each row that has a value its three cells. `bridge`, `shares`: Base's own, as the DCF uses them."""
    field, have = data["field"], data["beside"]
    bars, cells = {one["id"]: one for one in field}, {}
    at = 16
    # ---------------------------------------------------------------- the quarters
    twelve: list[dict[str, str]] = []  # of each company: the cell of its last twelve months, by line
    if have["companies"]:
        b.text(ws, f"A{at}", "Stored quarters, US$ millions (from the reports to the SEC, as the site stores them)", bold=True, font_size=12)
        at += 1
    for company in have["companies"]:
        b.head(ws, at, {"A": company["name"], "B": "Unit", "G": "Last twelve months"})
        for column, day in zip("CDEF", company["ends"]):
            ws.write(f"{column}{at}", day if day is not None else "", b.fmt(DAY, BLUE, bold=True, bottom=1, align="right"))
        row: dict[str, int] = {line: at + 1 + n for n, line in enumerate(LINE_NAMES)}
        of: dict[str, str] = {}
        for line, name in LINE_NAMES.items():
            r, values = row[line], company["lines"][line]
            b.text(ws, f"A{r}", name), b.text(ws, f"B{r}", "$m")
            for column, worth in zip("CDEF", values):
                b.typed(ws, f"{column}{r}", worth)
            if all(worth is not None for worth in values):
                b.f(ws, f"G{r}", f"=SUM(C{r}:F{r})", MONEY, bold=True)
                of[line] = f"$G${r}"
            else:
                b.typed(ws, f"G{r}", None)
        r = at + 5
        b.text(ws, f"A{r}", "EBITDA = operating income + depreciation and amortisation"), b.text(ws, f"B{r}", "$m")
        if "operating_income" in of and "depreciation_amortisation" in of:
            b.f(ws, f"G{r}", f"=G{row['operating_income']}+G{row['depreciation_amortisation']}", MONEY, bold=True)
            of["ebitda"] = f"$G${r}"
        else:
            b.typed(ws, f"G{r}", None)
        twelve.append(of)
        at += 7
    # ---------------------------------------------------------------- the peers on the day of the price
    over: dict[str, str] = {}
    if have["peers"]:
        b.text(ws, f"A{at}", "The confirmed peers on the day of the price", bold=True, font_size=12)
        b.head(ws, at + 1, {"A": "Peer", "B": "Day of the stored close", "C": "Close then, $", "D": "Close on the day of the price, $", "E": "Market value then, $m",
                            "F": "Enterprise value then, $m", "G": "Market value on the day, $m", "H": "Enterprise value on the day, $m", "I": "EV/EBITDA", "J": "EV/EBIT", "K": "P/E",
                            "L": "EV/Sales", "M": "Reason"})
        ws.write(f"M{at + 1}", "Left out, and why", b.fmt(bold=True, bottom=1))
        ws.set_row(at, 40)
        first = at + 2
        for n, peer in enumerate(have["peers"]):
            r, of = first + n, twelve[peer["at"]] if "at" in peer else {}
            ws.write_string(f"A{r}", peer["name"], b.fmt(None, BLUE))
            b.typed(ws, f"B{r}", peer.get("stored_day"), DAY)
            for column, key, number in (("C", "stored_close", SHARE), ("D", "close", SHARE), ("E", "market_value", MONEY), ("F", "enterprise_value", MONEY)):
                b.typed(ws, f"{column}{r}", peer.get(key), number)
            if peer["used"]:
                b.f(ws, f"G{r}", f"=E{r}*D{r}/C{r}")
                if peer.get("enterprise_value") is not None:
                    b.f(ws, f"H{r}", f"=F{r}-E{r}+G{r}")
            for column, rid in zip("IJKL", PEER_LINES):
                if rid in peer["used"]:
                    b.f(ws, f"{column}{r}", f"={'G' if rid == 'peers_price_to_earnings' else 'H'}{r}/{of[PEER_LINES[rid]]}", TIMES)
                else:
                    b.text(ws, f"{column}{r}", "left out", italic=True, colour="#7F7F7F", align="right")
            words = " ".join(peer["left_out"])
            b.text(ws, f"M{r}", words, text_wrap=True)
            ws.set_row(r - 1, 13.5 * lines_of(words, 62))
        end = first + len(have["peers"]) - 1
        over = {rid: f"${column}${first}:${column}${end}" for column, rid in zip("IJKL", PEER_LINES)}
        at = end + 3
    # ---------------------------------------------------------------- the company's own five years
    own_over: dict[str, str] = {}
    if have["years"]:
        years = have["years"]
        columns = "CDEFG"[: len(years)]
        b.text(ws, f"A{at}", "The company's own multiples at its last fiscal year ends", bold=True, font_size=12)
        b.head(ws, at + 1, {"A": "Fiscal year", "B": "Unit", **{column: f"FY{one['fiscal_year']}" for column, one in zip(columns, years)}})
        top = at + 2
        names = (("end", "End of the fiscal year", "date"), ("close_day", "Day of the last stored close up to it", "date"), ("close", "Close as quoted", "$"),
                 ("count_day", "Day of the nearest stored share count (the year's diluted average: its year end)", "date"), ("count", "Shares, as stored", "m shares"),
                 ("splits", "Share splits between the count and the close, as a factor", "x"), ("shares", "Shares on the day of the close", "m shares"),
                 ("worth", "Market value at the year end = close x shares", "$m"), ("enterprise_value", "The site's stored enterprise value of the year", "$m"),
                 ("market_value", "The site's stored market value of the year", "$m"), ("net_debt", "Net debt (only where no enterprise value is stored)", "$m"),
                 ("non_controlling_interests", "Non-controlling interests (the same)", "$m"), ("redeemable_interests", "Redeemable interests (the same)", "$m"),
                 ("preferred_shares", "Preferred shares (the same)", "$m"), ("bridge", "From market value to enterprise value", "$m"), ("whole", "Enterprise value at the year end", "$m"),
                 ("ebitda", "EBITDA of the year", "$m"), ("operating_income_shown", "Operating income of the year", "$m"), ("revenue_shown", "Revenue of the year", "$m"),
                 ("ev_to_ebitda", "EV/EBITDA", "x"), ("ev_to_ebit", "EV/EBIT", "x"), ("ev_to_revenue", "EV/Sales", "x"))
        row = {key: top + n for n, (key, _name, _unit) in enumerate(names)}
        formats = {"date": DAY, "$": SHARE, "m shares": COUNT, "x": "0.0000", "$m": MONEY}
        for key, name, unit in names:
            b.text(ws, f"A{row[key]}", name, bold=key in OWN_LINES), b.text(ws, f"B{row[key]}", unit)
        for column, one in zip(columns, years):
            used = [key for key in OWN_LINES if one["fiscal_year"] in have["used"].get(key, [])]
            cell = {key: f"{column}{r}" for key, r in row.items()}
            formulas = {"shares": f"={cell['count']}*{cell['splits']}", "worth": f"={cell['close']}*{cell['shares']}", "whole": f"={cell['worth']}+{cell['bridge']}",
                        "bridge": f"={cell['net_debt']}+N({cell['non_controlling_interests']})+N({cell['redeemable_interests']})+N({cell['preferred_shares']})" if one["by_lines"]
                        else f"={cell['enterprise_value']}-{cell['market_value']}",
                        **{key: f"={cell['whole']}/{cell[OWN_MEASURES[key]]}" for key in OWN_LINES}}
            for key, _name, unit in names:
                if key in LINES_ONLY and not one["by_lines"]:
                    b.text(ws, cell[key], "not needed", italic=True, colour="#7F7F7F", align="right")
                elif key not in formulas:
                    b.typed(ws, cell[key], one[key], formats[unit])
                elif (key in used) if key in OWN_LINES else bool(used):
                    b.f(ws, cell[key], formulas[key], TIMES if key in OWN_LINES else formats[unit], bold=key in OWN_LINES)
                else:
                    b.text(ws, cell[key], "left out", italic=True, colour="#7F7F7F", align="right")
        own_over = {key: f"$C${row[key]}:${columns[-1]}${row[key]}" for key in OWN_LINES}
        at = row["ev_to_revenue"] + 1
        for one in years:
            for words in one["left_out"]:
                b.text(ws, f"A{at}", f"FY{one['fiscal_year']} left out: {words}", italic=True, colour=GREY)
                at += 1
        for words in filter(None, ((bars["own_multiples"]["figures"] or {}).get("average_counts"),)):
            b.text(ws, f"A{at}", words, italic=True, colour=GREY)
            at += 1
        at += 1
    # ---------------------------------------------------------------- the closes of 52 weeks
    if have["closes"]:
        b.text(ws, f"A{at}", "Daily closes of the 52 weeks up to the day of the price (for orientation)", bold=True, font_size=12)
        b.head(ws, at + 1, {"A": "Day", "B": "", "C": "Close as quoted, $", "D": "Split on the day, as a factor", "E": "All later splits", "F": "Close on the count of the price's day, $"})
        ws.set_row(at, 40)
        first, end = at + 2, at + 1 + len(have["closes"])
        for n, (day, close, split) in enumerate(have["closes"]):
            r = first + n
            ws.write_datetime(f"A{r}", day, b.fmt(DAY, BLUE, align="left"))
            b.typed(ws, f"C{r}", close, SHARE), b.typed(ws, f"D{r}", split, "General")
            b.f(ws, f"E{r}", f"=PRODUCT(D{r}:D${end})/D{r}", "General")
            b.f(ws, f"F{r}", f"=C{r}/E{r}", SHARE)
        cells["price_range_52_weeks"] = (f"MIN(Multiples!$F${first}:$F${end})", price, f"MAX(Multiples!$F${first}:$F${end})")
        at = end + 2
    # ---------------------------------------------------------------- what the multiples give for one share
    b.text(ws, "A4", "What the multiples give for one share", bold=True, font_size=12)
    b.head(ws, 5, {"A": "Multiple", "B": "Companies or years", "C": "Low multiple", "D": "Median", "E": "High multiple", "F": "The company's last twelve months, $m",
                   "G": "Base's cash, debt and other claims, $m", "H": "Shares of Base, m", "I": "Value low, $", "J": "Value at the median, $", "K": "Value high, $", "L": "", "M": "Reason"})
    ws.write("M5", "How, or why there is none", b.fmt(bold=True, bottom=1))
    ws.set_row(4, 40)
    rows = [(rid, NAMES[rid], over.get(rid), 0, line) for rid, line in PEER_LINES.items() if rid in bars]
    rows += [(key, f"{name}, own five years", own_over.get(key), have.get("own_at", 0), OWN_LINES[key]) for key, name in (("ev_to_ebitda", "EV/EBITDA"), ("ev_to_ebit", "EV/EBIT"), ("ev_to_revenue", "EV/Sales"))]
    for n, (rid, name, where, company, line) in enumerate(rows):
        r, peer = 6 + n, rid.startswith("peers_")
        there = where is not None and (bars[rid]["low"] is not None if peer else rid in have.get("has_value", []))
        b.text(ws, f"A{r}", name)
        figure = twelve[company].get(line) if twelve else None
        if there and figure:
            b.f(ws, f"B{r}", f"=COUNT({where})", "0")
            low, high = (f"=IF(B{r}<4,MIN({where}),QUARTILE({where},1))", f"=IF(B{r}<4,MAX({where}),QUARTILE({where},3))") if peer else (f"=MIN({where})", f"=MAX({where})")
            b.f(ws, f"C{r}", low, TIMES), b.f(ws, f"D{r}", f"=MEDIAN({where})", TIMES), b.f(ws, f"E{r}", high, TIMES)
            b.f(ws, f"F{r}", f"={figure}"), b.f(ws, f"H{r}", f"={shares}", COUNT)
            whole = rid != "peers_price_to_earnings"
            if whole:
                b.f(ws, f"G{r}", f"={bridge}")
            else:
                b.text(ws, f"G{r}", "not needed", italic=True, colour="#7F7F7F", align="right")
            for multiple, column in zip("CDE", "IJK"):
                b.f(ws, f"{column}{r}", f"=({multiple}{r}*F{r}+G{r})/H{r}" if whole else f"={multiple}{r}*F{r}/H{r}", SHARE, bold=column == "J")
            words = ("Lower quartile, median, upper quartile; with fewer than four peers the lowest, the median and the highest." if peer else
                     "Lowest, median and highest year end." + (" This one stands in the football field." if rid == have["shown"] else ""))
            cells[rid if peer else f"own {rid}"] = tuple(f"Multiples!${column}${r}" for column in "IJK")
        else:
            for column in "BCDEFGHIJK":
                b.text(ws, f"{column}{r}", "-", colour="#7F7F7F", align="right")
            own = (bars.get("own_multiples") or {})
            words = bars[rid]["reason"] if peer else (((own.get("figures") or {}).get("multiples") or {}).get(rid) or {}).get("reason") or own.get("reason")
            words = words or "The calculation gives no value."
        b.text(ws, f"M{r}", words, text_wrap=True)
        ws.set_row(r - 1, 13.5 * lines_of(words, 62))
    ws.ignore_errors({"formula_differs": "A1:M400"})  # P/E goes to one share without cash and debt: its line differs, and is meant to
    b.text(ws, "A14", "A multiple is of the day of the price, on the last twelve months, never on a forecast. From the enterprise value to one share by Base's own cash, debt and share count, as in the DCF.",
           italic=True, colour=GREY)
    if have["shown"] and f"own {have['shown']}" in cells:
        cells["own_multiples"] = cells[f"own {have['shown']}"]
    cells["next"] = (str(at), "", "")
    return cells


# --------------------------------------------------------------------------------------------- Summary and Valuation
def rows_of(data: dict[str, Any], cells: dict[str, tuple[str, str, str]]) -> list[dict[str, Any]]:
    """One row for each method and view: the football field's own rows in its own order. A second view of the DCF is one more entry of
    `views`, with the three cells of its own."""
    out = []
    for one in data["field"]:
        views = data.get("views") or [{"name": VIEW}]
        for view in views if one["id"] == "dcf_cases" else [{"name": VIEW if one["forecast"] else NO_VIEW}]:
            three = view.get("cells") or cells.get(one["id"])
            out.append({**one, "name": NAMES.get(one["id"], one["id"].replace("_", " ").capitalize()), "view": view["name"], "cells": three if one["low"] is not None else None})
    return out


def weak_of(one: dict[str, Any], have: dict[str, Any]) -> str:
    """What is weak in a row, as a text or, where it names a figure, as a formula."""
    rid, figures = one["id"], one["figures"] or {}
    if rid == "dcf_cases":
        return '="In Base "&FIXED(DCF!$E$42,0)&"% of the operations\' value lies after year 10. Growth, margin and WACC are assumptions."'
    if rid == "dcf_cost_and_growth":
        return "The same forecast as the DCF, so no second opinion: it shows only how much two inputs move Base."
    if rid == "economic_profit":
        return '="A check of the DCF, not a second opinion: the same forecast. Difference to Base: $"&FIXED(ABS(\'Economic profit\'!$E$40),2)&"."'
    if rid.startswith("peers_"):
        used, left = len(figures.get("peers") or []), len(figures.get("left_out") or [])
        ends = " With fewer than four peers: lowest, median, highest." if figures.get("range") == "lowest to highest" else ""
        return f"Right only if the market prices the peers rightly. {WEAK[rid]} {used} of {used + left} peers used.{ends}"
    if rid == "own_multiples":
        which = (figures.get("multiples") or {}).get(figures.get("shown") or "", {})
        return f"Right only if the market priced the company rightly then. {which.get('label', 'The multiple')}, {len(which.get('years') or [])} year ends used."
    return "What buyers paid, not what it is worth."


def summary_sheet(b: Any, ws: Any, data: dict[str, Any], rows: list[dict[str, Any]], price: str, price_day: str) -> int:
    """Gives the row that shows the result of all checks: the check for error cells leaves it out, or it would read itself."""
    big = {"font_size": 30, "bold": True, "bg_color": PALE, "align": "left", "valign": "vcenter"}
    for column in "ABCDEFG":
        for r in (4, 5, 6):
            ws.write_blank(f"{column}{r}", None, b.fmt(bg_color=PALE))
    b.text(ws, "A4", "Base against the price, in $ for one share", bold=True, colour=INK, bg_color=PALE)
    b.text(ws, "C4", "in % of the price", bold=True, colour=INK, bg_color=PALE)
    b.f(ws, "A5", "=C11-B8", SIGNED, **big)
    ws.merge_range("C5:E5", None, b.fmt(**big))  # wide enough for any share of the price at this size
    b.f(ws, "C5", "=(C11/B8-1)*100", SIGNED_RATE, **big)  # row 11: the DCF, the first row of the list
    b.f(ws, "A6", '="Base of the DCF is $"&FIXED(C11,2)&", "&IF(A5<0,"below",IF(A5>0,"above","equal to"))&" the price."', None, bg_color=PALE)
    ws.set_row(4, 44), ws.set_row(5, 20)
    b.text(ws, "A8", "Price of one share, $", bold=True, font_size=12), b.f(ws, "B8", f"={price}", SHARE, bold=True, font_size=12)
    b.text(ws, "C8", "close of", align="right"), b.f(ws, "D8", f"={price_day}", DAY, align="left")
    b.head(ws, 10, {"A": "Method and view: value of one share, $", "B": "Bear (low)", "C": "Base (middle)", "D": "Bull (high)", "E": "Base less the price, $", "F": "Base against the price, %"})
    ws.set_row(9, 28)
    r = 11
    listed = [one for one in rows if one["kind"] == "method" and one["id"] not in ("dcf_cost_and_growth", "economic_profit")]
    for one in listed:
        b.text(ws, f"A{r}", f"{one['name']} ({one['view'].lower()})" if one["forecast"] else one["name"], bold=one["id"] == "dcf_cases")
        if one["cells"]:
            for column, cell in zip("BCD", one["cells"]):
                b.f(ws, f"{column}{r}", f"={cell}", SHARE, bold=column == "C", **({"bg_color": PALE} if column == "C" else {}))
            b.f(ws, f"E{r}", f"=C{r}-$B$8", SIGNED, bold=True), b.f(ws, f"F{r}", f"=(C{r}/$B$8-1)*100", SIGNED_RATE, bold=True)
        else:
            for column in "BCD":
                b.text(ws, f"{column}{r}", NO_VALUE if column == "C" else "", italic=True, colour="#7F7F7F", align="right")
            b.text(ws, f"E{r}", "the reason stands on Valuation", italic=True, colour="#7F7F7F")
        ws.set_row(r - 1, 18)
        r += 1
    r += 1
    check = next((one for one in rows if one["id"] == "economic_profit" and one["cells"]), None)
    if check:
        b.text(ws, f"A{r}", "Check of the DCF by economic profit, Base"), b.f(ws, f"C{r}", f"={check['cells'][1]}", SHARE)
        b.f(ws, f"D{r}", '=IF(ABS(\'Economic profit\'!$E$40)<0.005,"equal, as it must be","DIFFERS from the DCF")', None, align="left")
        r += 1
    b.text(ws, f"A{r}", "All checks of the file"), b.f(ws, f"C{r}", "=Checks!C4", None, align="left")
    if data.get("kept") and not data["kept"]["same"]:
        b.text(ws, f"A{r + 1}", "The calculation has changed since this valuation was kept. The values the site kept stand on the Cover.", bold=True, colour="#C00000")
    b.text(ws, f"A{r + 2}", "For peers and own multiples the three values are low, median and high. No average of the methods is made: each stands for itself.", italic=True, colour=GREY)
    return r


def valuation_sheet(b: Any, ws: Any, data: dict[str, Any], rows: list[dict[str, Any]], price: str, price_day: str) -> dict[str, int]:
    """The list of the methods and the football field; gives the row of each id."""
    b.text(ws, "A3", "Price of one share, $", bold=True), b.f(ws, "D3", f"={price}", SHARE, bold=True), b.f(ws, "E3", f"={price_day}", DAY, align="left")
    b.head(ws, 5, {"A": "Method", "B": "View", "C": "What it values, and its three values", "D": "Bear (low), $", "E": "Base (middle), $", "F": "Bull (high), $", "G": "Base less the price, $",
                   "H": "Base against the price, %", "I": "Note"})
    for column, words in (("B", "View"), ("C", "What it values, and its three values"), ("I", "Weak points, or why there is no value")):
        ws.write(f"{column}5", words, b.fmt(bold=True, bottom=1, text_wrap=True, **({"indent": 1} if column == "I" else {})))
    ws.set_row(4, 28)
    where: dict[str, int] = {}
    for n, one in enumerate(rows):
        r = where[one["id"]] = 6 + n
        about = ABOUT.get(one["id"], "")
        b.text(ws, f"A{r}", one["name"], bold=True), b.text(ws, f"B{r}", one["view"]), b.text(ws, f"C{r}", about, text_wrap=True)
        if one["cells"]:
            for column, cell in zip("DEF", one["cells"]):
                b.f(ws, f"{column}{r}", f"={cell}", SHARE, bold=column == "E")
            b.f(ws, f"G{r}", f"=E{r}-$D$3", SIGNED), b.f(ws, f"H{r}", f"=(E{r}/$D$3-1)*100", SIGNED_RATE)
            words = weak_of(one, data["beside"])
        else:
            for column in "DEF":
                b.text(ws, f"{column}{r}", NO_VALUE if column == "E" else "", italic=True, colour="#7F7F7F", align="right")
            words = one["reason"] or "The calculation gives no value and no reason."
        if one["cells"] and one["id"] in OF_A_FIGURE:  # a formula of this file's own; every text from outside is written as a text
            b.f(ws, f"I{r}", words, None, text_wrap=True, align="left", indent=1)
        else:
            b.text(ws, f"I{r}", words, text_wrap=True, indent=1)
        ws.set_row(r - 1, 13.5 * max(lines_of(about, 46), lines_of(words, 74)) + 3)
    r = 6 + len(rows)
    b.text(ws, f"A{r}", "Nothing is averaged into one number. Economic profit is a check of the DCF, not a second opinion.", italic=True, colour=GREY)
    chart_row, tall = r + 2, 90 + 36 * len(rows)
    table = chart_row + math.ceil(tall / 20) + 2
    b.text(ws, f"A{table}", "What the football field is drawn from", bold=True)
    b.head(ws, table + 1, {"A": "Row", "B": "Low, $", "C": "Words", "D": "Middle, $", "E": "High, $", "F": "Middle less low, $", "G": "High less middle, $", "H": "Height in the chart"})
    ws.write(f"C{table + 1}", "Words beside the price line", b.fmt(bold=True, bottom=1))
    first, end = table + 2, table + 1 + len(rows)
    last = end + 2
    b.text(ws, f"A{end + 1}", "The price line, from"), b.text(ws, f"A{last}", "The price line, to"), b.text(ws, f"A{last + 1}", "Left edge, where the names stand")
    chart = b.wb.add_chart({"type": "scatter", "subtype": "straight"})
    sheet, edge = "Valuation", f"=Valuation!$B${last + 1}"
    lows = f"$B${first}:$B${end}"
    b.f(ws, f"B{last + 1}", f"=MIN(0,{lows},B{last})-0.42*(MAX($E${first}:$E${end},B{last})-MIN(0,{lows},B{last}))", SHARE)
    for n, one in enumerate(rows):
        r, of = first + n, 6 + n
        drawn, method = one["cells"] is not None, one["kind"] == "method"
        b.f(ws, f"A{r}", f'=A{of}{"" if drawn else chr(38) + chr(34) + ": " + NO_VALUE + chr(34)}', None)
        b.f(ws, f"H{r}", f"=ROWS(A{r}:A${end})", "0")
        y = f"={sheet}!$H${r}"
        chart.add_series({"name": f"={sheet}!$A${r}", "categories": edge, "values": y, "line": {"none": True}, "marker": {"type": "none"},
                          "data_labels": {"custom": [{"value": f"={sheet}!$A${r}"}], "value": True, "position": "right",
                                          "font": {"size": 10, "bold": drawn, "color": "#000000" if drawn else "#7F7F7F"}}})
        if not drawn:
            continue
        for column, formula in (("B", f"=D{of}"), ("D", f"=E{of}"), ("E", f"=F{of}"), ("F", f"=D{r}-B{r}"), ("G", f"=E{r}-D{r}")):
            b.f(ws, f"{column}{r}", formula, SHARE)
        point = one["low"] == one["high"]
        mark = {"type": "diamond", "size": 9, "fill": {"color": "#000000"}, "border": {"color": "#000000"}} if method else {"type": "none"}
        bar: dict[str, Any] = {"categories": f"={sheet}!$D${r}", "values": y, "line": {"none": True}, "marker": mark, "name": f"={sheet}!$A${r}"}
        if not point:
            bar["x_error_bars"] = {"type": "custom", "plus_values": f"={sheet}!$G${r}", "minus_values": f"={sheet}!$F${r}", "end_style": 0,
                                   "line": {"color": "#4472C4" if method else "#A6A6A6", "width": 13}}
        chart.add_series(bar)
        for column, side in (("B", "left"), ("E", "right")):
            if point and side == "left":
                continue
            chart.add_series({"name": f"={sheet}!$A${r}", "categories": f"={sheet}!${column}${r}", "values": y, "line": {"none": True}, "marker": {"type": "none"},
                              "data_labels": {"custom": [{"value": f"={sheet}!${column}${r}"}], "value": True, "position": side, "font": {"size": 9}, "fill": {"color": "#FFFFFF"}}})
    b.f(ws, f"B{end + 1}", f"={price}", SHARE), b.f(ws, f"B{last}", f"={price}", SHARE)
    b.f(ws, f"H{end + 1}", f"=H{first}+0.5", "0.0"), b.f(ws, f"H{last}", f"=H{end}-0.5", "0.0")
    b.f(ws, f"C{last}", f'="Price $"&FIXED(B{last},2)', None)
    chart.add_series({"name": f"={sheet}!$C${last}", "categories": f"={sheet}!$B${end + 1}:$B${last}", "values": f"={sheet}!$H${end + 1}:$H${last}",
                      "line": {"color": "#C00000", "width": 1.75, "dash_type": "dash"}, "marker": {"type": "none"}})
    chart.add_series({"name": f"={sheet}!$C${last}", "categories": f"={sheet}!$B${end + 1}", "values": f"={sheet}!$H${end + 1}", "line": {"none": True}, "marker": {"type": "none"},
                      "data_labels": {"custom": [{"value": f"={sheet}!$C${last}"}], "value": True, "position": "above", "font": {"size": 10, "bold": True, "color": "#C00000"}}})
    chart.set_title({"name": "Football field: every method beside the price, $ for one share", "name_font": {"size": 12}, "overlay": False})
    chart.set_legend({"none": True})
    chart.set_x_axis({"num_format": "#,##0;;0", "major_gridlines": {"visible": False}, "num_font": {"size": 9}, "line": {"color": "#BFBFBF"}})
    chart.set_y_axis({"visible": False, "major_gridlines": {"visible": False}, "min": 0, "max": len(rows) + 1.6})
    chart.set_size({"width": 1180, "height": tall})
    ws.insert_chart(f"A{chart_row}", chart)
    return where


def checks_of(rows: list[dict[str, Any]], where: dict[str, int]) -> list[dict[str, Any]]:
    """For each row with a value: does the file give the three figures the site shows?"""
    return [{"label": f"The file = the site's football field: {one['name']}", "row": where[one["id"]], "low": one["low"], "middle": one["middle"], "high": one["high"]}
            for one in rows if one["cells"]]

