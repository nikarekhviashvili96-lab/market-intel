"""The writer's data, made from the engine's own answer for one company, and the command that writes the file.

    python -m ingest.valuation_excel.from_engine <folder of recorded SEC answers> <ticker> <close> <out.xlsx> [values.json] [owner's values as JSON]

With the owner's values (the form of SPEC-0027 §4m: {"shared": {...}, "base": {...}}) it prints the engine's three values only:
the proof compares them with the file after the same input was changed in the spreadsheet program."""
from __future__ import annotations

import datetime as dt
import json
import pathlib
import sys
from typing import Any

from . import methods
from .writer import NEWEST_TOP, TOP_ROW

MARKET_DAY, TODAY, RISK_FREE = "2026-12-30", "2026-12-31", "5.06"  # of the command below, which reads recorded answers
SAID = {"price": "The site's stored daily close", "filings": "U.S. Securities and Exchange Commission"}
RECORDED = {"price": "The close recorded by the session that reproduced the engine's values for the ten companies",
            "filings": "U.S. Securities and Exchange Commission, recorded answers of 31 December 2026"}
LABELS = {
    "today": ("Valuation as of", "date"), "price": ("Share price (close)", "$"), "price_day": ("Day of the price", "date"),
    "balance_day": ("Day of the newest annual balance sheet", "date"), "days": ("Days from the balance sheet to the price", "days"),
    "revenue_0": ("Revenue of year 0", "$m"), "margin_0": ("Operating margin of year 0", "%"), "capital_0": ("Invested capital of year 0", "$m"),
    "growth": ("Revenue growth, years 1 to 5", "%"), "margin": ("Operating margin from year 5", "%"),
    "sales_to_capital": ("Revenue per dollar of new capital", "x"), "tax_start": ("Tax rate, year 1", "%"), "tax_end": ("Tax rate, year 10 and after", "%"),
    "tax_capital": ("Tax rate for the cost of capital", "%"), "risk_free": ("Risk-free rate", "%"), "equity_premium": ("Equity risk premium", "%"),
    "beta_unlevered": ("Beta without debt", "x"), "debt_weight": ("Weight of debt", "%"), "relever_debt_weight": ("Debt weight for the beta (follows the weight of debt)", "%"),
    "debt_spread": ("Spread of the debt over the risk-free rate", "%"), "cost_of_debt": ("Cost of debt (risk-free rate + spread)", "%"),
    "growth_forever": ("Growth for ever (the risk-free rate, at most 3)", "%"), "return_limit": ("Highest return on new capital the rule lets start", "%"),
    "cash": ("Cash and short-term investments", "$m"), "long_term_investments": ("Long-term investments", "$m"), "debt": ("Debt", "$m"),
    "pension_deficit": ("Pension deficit", "$m"), "preferred_shares": ("Preferred shares", "$m"), "minority_interests": ("Non-controlling interests", "$m"),
    "share_count": ("Shares on the balance-sheet day", "m shares"), "wacc_direct": ("Cost of capital, where you set it yourself", "%"),
}
PER_CASE = ("growth", "margin", "sales_to_capital")
ROW = {"growth": 5, "margin": 7, "sales_to_capital": 14}  # the lines of the sheet Restated the rules read
FIRST_LIVE = True  # table 1 of Sensitivity by formulas; False puts the engine's typed figures there
NEWEST = ("Interest expense", "Borrowings with finance leases", "Cash and short-term investments", "Net income", "Operating lease liabilities (shown, never taken off)",
          "Shares on the cover of the annual report", "Diluted average shares of the year", "Basic average shares of the year", "Borrowings at the start of the year",
          "Newest count of shares filed up to the day of the price")
AT = {label: f"Reported!$C${NEWEST_TOP + n}" for n, label in enumerate(NEWEST)}
INPUT_ROW = {rid: 7 + n for n, rid in enumerate(LABELS)}
INVESTMENTS = (("", "nothing: the rule adds no investments for this company"), ("{lti}", "the long-term investments"), ("{lti}-{equity}", "long-term investments less the equity-method investments"),
               ("N({unlisted})+N({equity})", "the unlisted and the equity-method investments"), ("{unlisted}", "the unlisted equity investments"),
               ("{equity}", "the equity-method investments"))


def facts_of(request: dict[str, Any]) -> dict[str, Any]:
    """What the weight of debt, the spread, the capital and the returns are made from: read by the rules from the request itself."""
    document, rules = methods.packed("document"), methods.packed("rules")
    held, settings = document.with_market(document.from_document(request["document"]), **document._market(request["market"])), document._held()
    history = rules.inputs(held, settings).request().get("history") or {}
    added = [rules.investments_added(held, year) for year in held.years]
    return {"returns": [float(one) for one in (history.get("return_on_capital_values") or [])],
            "count": None if held.newest_cover is None else float(held.newest_cover), "market": held.market_value is not None,
            "added": [None if one is None else float(one) for one in added], "floor": settings.floor.rating, "table": str(settings.spreads_source.data_as_of),
            "spreads": [(None if row.above is None else float(row.above), row.rating, float(row.spread)) for row in settings.spreads]}


def engine_answer(folder: pathlib.Path, ticker: str, close: str, values: Any = None) -> tuple[dict[str, Any], dict[str, Any], str, dict[str, Any]]:
    """From the recorded SEC answers: the calculation's answer, its request, the company's name and its statements."""
    from ingest.companies import audit, sec
    from ingest.companies import measures
    from ingest.companies.figures import from_sec
    from ingest.valuation_inputs import stored
    from ingest.valuation_inputs.document import answer, to_document
    from tests.test_companies_seven import NAMES, REGISTRY  # the registry of lines the recorded answers are read with

    raw = sec.parsed((folder / f"figures-{ticker}.json").read_bytes())
    figures = from_sec(raw, raw["cik"], REGISTRY.lines, NAMES)
    company = measures.Company("ordinary", figures, None, audit.failed(audit.run(figures, REGISTRY.lines)))
    document = to_document(stored.from_company(REGISTRY, company, ticker, (), None, None, dt.date.fromisoformat(TODAY)))
    market = {"close": close, "close_day": MARKET_DAY, "risk_free": RISK_FREE, "risk_free_day": MARKET_DAY, "today": TODAY}
    plain = {"document": document, "market": market, "settings": {"searches": False, "lab": ["views", "growth_by_margin"]}}
    if values is not None:
        plain["values"] = values
    columns = list(figures.years)
    lines: dict[str, list[float | None]] = {}
    for line in REGISTRY.lines.values():
        if line.unit != "money":
            continue
        row = [figures.get(line.id, None if line.period == "date" else column.start, column.end) for column in columns]
        if any(one is not None for one in row):
            lines[line.id] = [None if one is None else float(one.last.value) / 1e6 for one in row]
    filed = [figures.get("revenue", column.start, column.end) or figures.get("operating_income", column.start, column.end) for column in columns]
    heads = [{"fiscal_year": column.fiscal_year, "end": str(column.end), "filed": "" if one is None else str(one.last.document.filed)} for column, one in zip(columns, filed)]
    again: dict[str, list[str | None]] = {}  # the day a later report gave a figure again with another amount (restated); None where it stands as first filed
    for key in lines:
        line = REGISTRY.lines[key]
        row = [figures.get(key, None if line.period == "date" else column.start, column.end) for column in columns]
        again[key] = [None if one is None or one.first.value == one.last.value else str(one.last.document.filed) for one in row]
    for at in range(len(heads) - 1, 0, -1):  # a fiscal year the reading gives no column for still gets its column, with a clear word
        for missing in range(heads[at]["fiscal_year"] - 1, heads[at - 1]["fiscal_year"], -1):
            heads.insert(at, {"fiscal_year": missing, "end": "", "filed": "year not read"})
            for row in (*lines.values(), *again.values()):
                row.insert(at, None)
    return answer(plain), plain, str(raw.get("entityName") or ticker).title(), {"columns": heads, "lines": lines, "filed": again}


def three(got: dict[str, Any]) -> dict[str, float | None]:
    out: dict[str, float | None] = {}
    for case, one in got["answer"]["cases"].items():
        worth = one.get("per_share_price_day")
        out[case] = methods.shown(worth)
    return out


class NoValue(ValueError):
    """The engine gives this company no value, so no model is written."""


def no_value(got: dict[str, Any]) -> str | None:
    """Why the engine gives a case no value; None where all three have one. An amount that the filing has and the reading has not is
    never replaced by nought here: the model would show a value the site refuses."""
    if all(value is not None for value in three(got).values()):
        return None
    return " ".join(str(one) for one in got.get("missing") or []) or "The engine gives no value and no reason."


def data_of(got: dict[str, Any], request: dict[str, Any], company: str, statements: dict[str, Any] | None = None, said: dict[str, str] | None = None,
            suggested: dict[str, Any] | None = None, site: dict[str, Any] | None = None) -> dict[str, Any]:
    """`statements`: the three statements where they were read, else none. `said`: where the price and the filings come from, in words.
    `suggested`: the answer to the same request without the owner's own figures, whose inputs stand as suggested. `site`: the answer whose
    figures the file compares itself with as the site's, where that is a kept one."""
    if reason := no_value(got):
        raise NoValue(f"No model for {company}: {reason}")
    document, market, facts, said = request["document"], request["market"], facts_of(request), {**SAID, **(said or {})}
    close, returns = market["close"], facts["returns"]
    field = methods.field_of(site or got)
    cases = (suggested or got)["answer"]["cases"]
    why = {(one["id"], one["case"]): one for one in (suggested or got)["suggestions"]}
    years = [{**{key: (None if year[key] is None else float(year[key])) for key in ("revenue", "operating_income", "net_operating_assets", "long_term_investments", "tax_rate_used")},
              "equity_method_investments": number_of(year, "equity_method_investments"), "unlisted_equity_investments": number_of(year, "unlisted_equity_investments"),
              "gain_inside": number_of(year, "disposal_gains_inside") or 0.0, "fiscal_year": int(year["fiscal_year"]), "end": year["end"]} for year in document["years"]]
    for year, added in zip(years, facts.get("added") or [year["long_term_investments"] for year in years]):
        year["investments_added"] = added
        year["income_used"] = None if year["operating_income"] is None else year["operating_income"] - year["gain_inside"]  # without a gain on disposals inside it (method, 4b)
    for year, worth in zip(years[len(years) - len(returns):], returns[-len(years):]):
        year["return_on_capital"] = worth
    newest, balance = years[-1], dt.date.fromisoformat(years[-1]["end"])
    last = chr(ord("C") + len(years) - 1)

    def capital(at: int) -> float | None:
        one = years[at]
        return None if one["net_operating_assets"] is None or one["investments_added"] is None else one["net_operating_assets"] - one["investments_added"]

    def near(mine: float | None, theirs: float | None) -> bool:
        return mine is not None and theirs is not None and abs(mine - theirs) <= 1e-9 * max(1.0, abs(theirs))

    def fits(template: str) -> bool:
        """Does this plain formula give what the rule adds, in every year the rule gives an amount for?"""
        for year in years:
            lti, equity, unlisted, added = year["long_term_investments"], year["equity_method_investments"], year["unlisted_equity_investments"], year["investments_added"]
            if added is None:
                continue
            mine = {"{lti}": lti, "{lti}-{equity}": None if None in (lti, equity) else lti - equity, "N({unlisted})+N({equity})": (unlisted or 0.0) + (equity or 0.0),
                    "{unlisted}": unlisted, "{equity}": equity, "": 0.0}[template]
            if not near(mine, added):
                return False
        return True

    investments = next(((template, words) for template, words in INVESTMENTS if fits(template)), None)

    def used(rid: str, case: str) -> float | None:
        worth = cases[case]["inputs"][rid]["used"]
        return None if worth is None else float(worth["exact"])

    base = cases["base"]
    fixed: dict[str, Any] = {"today": dt.date.fromisoformat(market["today"]), "price": float(close), "price_day": dt.date.fromisoformat(market["close_day"]), "balance_day": balance,
                             "days": float(base["days_carried"]), "revenue_0": newest["revenue"], "margin_0": float(base["years"][0]["margin"]["exact"]) if False else None,
                             "return_limit": 30.0}
    capital_0 = float(base["economic_profit"]["capital_invested"]["exact"])
    inputs = []
    for rid, (label, unit) in LABELS.items():
        one: dict[str, Any] = {"id": rid, "label": label, "unit": unit,
                               "format": {"date": "d mmm yyyy", "$m": "#,##0;(#,##0);-", "x": "0.0000;(0.0000)", "$": "#,##0.00;(#,##0.00)", "m shares": "#,##0.000",
                                          "days": "0"}.get(unit, "0.00;(0.00)")}
        note = why.get((rid, "base")) or why.get((rid, "all")) or {}
        one.update(why=note.get("why"), source=note.get("source"), date=note.get("date"), weak="Weak" if note.get("weak") else "")
        if rid == "revenue_0":
            one.update(link=f"Reported!{last}4", why="The newest annual report's revenue.")
        elif rid == "margin_0":
            one.update(link=f"Restated!{last}7", why="Operating income for each dollar of revenue in the newest annual report.")
        elif rid == "capital_0":
            if capital(-1) is not None and abs(capital(-1) - capital_0) < 1e-6:
                one.update(link=f"Restated!{last}10", why="Net operating assets less the investments the bridge adds apart.")
            else:
                one.update(value=capital_0, why="Typed: the engine's invested capital of year 0; the stored lines do not give it by one subtraction.")
        elif rid in fixed and rid != "margin_0":
            one["value"] = fixed[rid]
            if rid == "days":
                one["typed"] = (fixed["price_day"] - balance).days != fixed["days"]
            if rid == "return_limit":
                one["why"] = "Rule A of the method: no return on new capital starts above 30%; a judgement of the method."
            if rid in ("price", "price_day"):
                one.update(source=said["price"], date=market["close_day"])
        elif rid == "wacc_direct":
            one["cases"] = {case: "calculated" if (own_cost := used(rid, case)) is None else own_cost for case in ("bear", "base", "bull")}
            one["why"] = "The model calculates it on WACC. A figure of your own here takes its place."
        elif rid in PER_CASE:
            one["cases"] = {case: used(rid, case) for case in ("bear", "base", "bull")}
            first = chr(ord("C") + len(years) - 5)
            if len(years) >= 6 and all(capital(at) is not None and years[at]["revenue"] and years[at]["income_used"] is not None for at in range(len(years) - 6, len(years))):
                five = range(len(years) - 5, len(years))
                own_years = {"growth": [(years[at]["revenue"] / years[at - 1]["revenue"] - 1) * 100 for at in five],
                             "margin": [years[at]["income_used"] / years[at]["revenue"] * 100 for at in five],
                             "sales_to_capital": [years[at]["revenue"] / ((capital(at) + capital(at - 1)) / 2) for at in five]}[rid]
                ordered, over = sorted(own_years), f"Restated!${first}${ROW[rid]}:${last}${ROW[rid]}"
                by_rule = {"bear": (ordered[1], f"SMALL({over},2)"), "base": (ordered[2], f"MEDIAN({over})"), "bull": (ordered[3], f"LARGE({over},2)")}
                if rid == "sales_to_capital":
                    by_rule = {case: (ordered[2], f"MEDIAN({over})") for case in by_rule}
                if all(abs(by_rule[case][0] - one["cases"][case]) < 1e-9 for case in by_rule):
                    one["rules"] = {case: by_rule[case][1] for case in by_rule}
        else:
            each = [used(rid, case) for case in ("bear", "base", "bull")]
            line = next((step for step in base.get("bridge") or [] if step["id"] == rid), None)
            if each[1] is None and line is not None and line["origin"] == "not counted":  # a line the company does not report: the bridge counts nought
                each, one["why"] = [0.0, 0.0, 0.0], "Not counted: the filing names no such line."
            if each[1] is None and rid in ("debt_spread", "cost_of_debt") and used("debt_weight", "base") == 0:
                each, one["why"] = [0.0, 0.0, 0.0], "No borrowings stand in the balance sheet, so no cost of debt is needed unless you set a weight of debt."
            if each[0] == each[1] == each[2]:
                one["value"] = each[1]
                debt, price, count = number_of(document, "borrowings"), float(close), facts.get("count") if facts.get("market") else None
                cover, diluted, basic = (number_of(document, key) for key in ("cover_shares", "diluted_average", "basic_average"))
                to_price, borrowed = f"{{use}}{INPUT_ROW['price']}", AT["Borrowings with finance leases"]
                ways: dict[str, tuple[tuple[float | None, str], ...]] = {
                    "tax_start": ((newest["tax_rate_used"], f"Reported!{last}{TOP_ROW['tax_rate_used']}"),),
                    "long_term_investments": ((newest["investments_added"], f"Reported!{last}{TOP_ROW['investments_added']}"),),
                    "cash": ((number_of(document, "cash_and_investments"), AT["Cash and short-term investments"]),), "debt": ((debt, borrowed),),
                    # the weight of debt as the method makes it: borrowings at book value beside the shares at the price, so a changed price moves it
                    "debt_weight": ((None if None in (debt, count) or debt + count * price <= 0 else debt / (debt + count * price) * 100,
                                     f"IF({borrowed}=0,0,{borrowed}/({borrowed}+{to_price}*{AT[NEWEST[9]]})*100)"),
                                    # without a count of the whole company's shares the method takes the year's diluted average
                                    (None if facts.get("market") or None in (debt, diluted) or debt + diluted * price <= 0 else debt / (debt + diluted * price) * 100,
                                     f"IF({borrowed}=0,0,{borrowed}/({borrowed}+{to_price}*{AT[NEWEST[6]]})*100)")),
                    "share_count": ((None if None in (cover, diluted, basic) or not basic else cover * diluted / basic, f"{AT[NEWEST[5]]}*{AT[NEWEST[6]]}/{AT[NEWEST[7]]}"),
                                    (cover, AT[NEWEST[5]]), (diluted, AT[NEWEST[6]])),
                    "debt_spread": ((spread_by_rule(facts, newest["income_used"], number_of(document, "interest_expense"), debt, number_of(document, "borrowings_opening"),
                                                    used("risk_free", "base")), "WACC!{at}28"),)}
                for mine, formula in ways.get(rid, ()):
                    if near(mine, each[1]):
                        one["link"] = formula
                        break
                if one.get("link") and rid in ("debt_weight", "share_count", "debt_spread"):
                    one["why"] = " ".join(filter(None, (one.get("why"), "By formula from the reported figures.")))
                elif rid in ("debt_weight", "debt_spread"):
                    one["why"] = " ".join(filter(None, (one.get("why"), "Typed: the plain formula from the reported figures does not give the rules' figure here.")))
            else:
                one["cases"] = dict(zip(("bear", "base", "bull"), each))
            rf, spread, weight = used("risk_free", "base") or 0.0, used("debt_spread", "base") or 0.0, used("debt_weight", "base")
            follows = {"relever_debt_weight": weight, "cost_of_debt": rf + spread, "growth_forever": min(rf, 3.0)}
            if rid in follows:
                one["typed"] = each[1] is None or follows[rid] is None or abs(follows[rid] - each[1]) > 1e-9
            if rid == "share_count" and not one.get("link"):
                one["why"] = " ".join(filter(None, (one.get("why"), "Typed: the cover's count and the year's average counts do not give the rules' count by the plain formula (method, step 10).")))
        inputs.append(one)
    own = [None if at == 0 or None in (years[at]["income_used"], years[at]["tax_rate_used"], capital(at), capital(at - 1)) else
           years[at]["income_used"] * (1 - years[at]["tax_rate_used"] / 100) / ((capital(at) + capital(at - 1)) / 2) * 100 for at in range(len(years))]
    by_formula = len(returns) >= 5 and len(years) >= 5 and all(mine is not None and abs(mine - theirs) < 1e-9 for mine, theirs in zip(own[-5:], returns[-5:]))
    sens = got["answer"]["sensitivity"] or {}
    number = lambda node: None if not node else float(node["exact"])  # noqa: E731
    return {
        "company": company, "ticker": document["ticker"], "inputs": inputs, "years": years, "investments": investments,
        "spreads": {"rows": facts.get("spreads") or [], "floor": facts.get("floor"), "table": facts.get("table")},
        "newest": [(label, "m shares" if "hares" in label else "$m", amount) for label, amount in zip(NEWEST, (
            number_of(document, "interest_expense"), number_of(document, "borrowings"), number_of(document, "cash_and_investments"), number_of(document, "net_income"),
            number_of(document, "operating_lease_liabilities"), number_of(document, "cover_shares"), number_of(document, "diluted_average"),
            number_of(document, "basic_average"), number_of(document, "borrowings_opening"), facts.get("count")))],
        "reported_note": ("Below: the three statements as the company's annual reports give them to the SEC, every year the recorded answer holds, with the lines the site "
                         "reads. A line the site does not read apart stands in \"not named apart\", which is a formula. Each column shows the day its figures were last filed. "
                         "\"not read\" means only that this reading gives no figure under the names it knows: the company may well report the line.") if statements else
            ("Above: the lines of the annual reports the valuation is made of, as the site has stored them. The three whole statements are not part of this file: "
             "the site hands the calculation only what it needs. So their own checks are not made here, and Checks says so."),
        "returns_by_formula": by_formula, "first_live": FIRST_LIVE, "statements": statements, "field": field, "beside": methods.beside_of(request, field),
        "restated_note": ["The middle of the newest five yearly returns on capital feeds the DCF (rule A of the method).",
                          "It is taken from the formula line above, which equals the site's rules here; the last line repeats the rules' own figures, typed, for comparison."
                          if by_formula else "It is taken from the last line, typed: the site's rules calculate these returns and the plain formula line above does not equal them here."],
        "engine": three(site or got),
        "sensitivity": {"cost": [number(one) for one in sens.get("costs_of_capital", [])], "growth": [number(one) for one in sens.get("growth_rates", [])],
                        "rows": [[number(cell["value"]) for cell in row] for row in sens.get("rows", [])],
                        "second": ""},
        "no_statements": "",
        "bridge_note": "Operating lease liabilities are shown on Reported and not taken off. A pension deficit is not counted where the filing names none.",
        "contents": {"Summary": "Base against the price, and every method", "Valuation": "what each method values, the football field", "Inputs": "assumptions, the three cases, the switch", "Reported": "as reported, stored years", "Restated": "operations apart from financing",
                     "Forecast": "ten years", "WACC": "cost of capital", "DCF": "value of one share", "Economic profit": "the check of the DCF",
                     "Multiples": "peers and own past, by formula", "Sensitivity": "three tables", "Checks": "OK or the difference", "Sources and notes": "where figures come from"},
        "notes": notes_of(got, request, said),
    }


def number_of(document: dict[str, Any], key: str) -> float | None:
    worth = document.get(key)
    return None if worth in (None, "None", "") else float(worth)


def spread_by_rule(facts: dict[str, Any], income: float | None, interest: float | None, debt: float | None, opening: float | None, risk_free: float | None) -> float | None:
    """The spread of the debt as the method's steps make it from the reported figures, which the sheet WACC repeats by formula."""
    rows = facts.get("spreads") or []
    floor = next((spread for _above, rating, spread in rows if rating == facts.get("floor")), None)
    if not debt or income is None or risk_free is None or floor is None:
        return None
    if income > 0 and interest is not None and interest > 0:
        return next(spread for above, _rating, spread in rows if above is None or income / interest >= above)
    if interest is None or interest <= 0 or opening is None or opening + debt <= 0:
        return floor
    return max(interest / ((opening + debt) / 2) * 100 - risk_free, floor)


def notes_of(got: dict[str, Any], request: dict[str, Any], said: dict[str, str]) -> list[str]:
    document, market = request["document"], request["market"]
    lines = ["How the file works:",
             "Bear, Base and Bull are calculated side by side at all times, each in its own block on Forecast, WACC, DCF and Economic profit. "
             "The switch on Inputs (cell C4) fills column L, and the blocks \"In use\" are built on column L. No macro is needed.",
             "On Inputs each case has a suggested figure, an empty shaded cell for your own figure, and the figure the model uses: your own where the cell is filled.",
             "Typed (blue) are inputs and reported facts only. Every other figure is a formula. Green marks a link to another sheet.",
             "The stored result of each formula was calculated when the file was made, so a viewer that does not calculate shows the same figures.",
             "The tables of the Sensitivity sheet are live: each cell is a small valuation of its own, laid out below the tables. The engine's searches (what the price implies) are not part of this file.",
             "Method:", "The site's valuation method (its specification 0027): free cash flow to the firm, ten years, cash flows at the middle of the year; "
             "growth level for five years and then in equal steps to the growth for ever; the terminal value with the return on new capital falling slowly to the cost of capital "
             "(its part above the cost halves every five years; 200 years summed one by one).",
             "Kind of company: " + str(got["kind"].get("sentence") or ""),
             "Sources of the figures:", "Annual report: " + str(document.get("filing") or "") + " (" + said["filings"] + ").",
             f"Each input's source and date stand beside it on Inputs. The share price is the close of {market['close_day']}, the risk-free rate that of {market['risk_free_day']}.",
             "Summary and Valuation: one row for each method and view, the rows and their order are those of the site's football field. Nothing is averaged. The peers' and the company's "
             "own multiples are made again on Multiples from what the site has stored: the stored quarters, closes and share counts are typed with their day, the rest is formula.",
             "Notes of the valuation:"]
    lines += [str(one.get("text")) for one in got["answer"].get("notes") or []]
    lines += ["Good practice applied (rules, no one's template):",
              "FAST Standard (FAST Standard Organisation): one formula per row copied across; inputs apart from calculations; no typed figure inside a formula; "
              "units and periods in headers; checks on a sheet of their own. Applied as generally known; its text was not read again while this file was made.",
              "Anthropic's published financial skills, the skill \"xlsx-author\" of the plugin financial-analysis 0.1.2 (read on 1 January 2027): typed blue, formulas black, "
              "links to other sheets green; no typed figure in a calculation cell; every input on the Inputs sheet; a sheet of checks. Its other skills were not read.",
              "By formula from the reported figures wherever the plain formula gives the rules' figure: the weight of debt (borrowings beside the shares at the price), the "
              "spread of the debt (interest cover looked up in the rating table on WACC), the share count of the balance-sheet day and net operating assets. Where it does not, "
              "the figure is typed and its line says so. Typed besides: the inputs, the reported facts and the engine's three values on Checks."]
    return lines


def main(arguments: list[str]) -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    folder, ticker, close, out = pathlib.Path(arguments[0]), arguments[1], arguments[2], arguments[3]
    values = json.loads(pathlib.Path(arguments[4]).read_text(encoding="utf-8")) if len(arguments) > 4 and arguments[4] != "-" else None
    owners = json.loads(arguments[5]) if len(arguments) > 5 else None
    got, request, company, statements = engine_answer(folder, ticker, close, owners)
    if owners is not None:
        print(json.dumps(three(got)))
        return 0
    from . import writer

    formulas = writer.build(out, data_of(got, request, company, statements, RECORDED), values)
    table = (got.get("lab") or {}).get("growth_by_margin") or {}
    print(json.dumps([[cell["value"] and cell["value"]["text"] for cell in row] for row in table.get("rows", [])]))
    print(json.dumps({"engine": three(got), "formulas": len(formulas), "with_results": 0 if values is None else sum(1 for one in formulas if one in values)}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
