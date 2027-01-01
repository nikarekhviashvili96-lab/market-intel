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

MARKET_DAY, TODAY, RISK_FREE = "2026-12-30", "2026-12-31", "5.06"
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
    "share_count": ("Shares on the balance-sheet day", "m shares"),
}
PER_CASE = ("growth", "margin", "sales_to_capital")
ROW = {"growth": 5, "margin": 7, "sales_to_capital": 14}  # the lines of the sheet Restated the rules read
FIRST_LIVE = True  # table 1 of Sensitivity by formulas; False puts the engine's typed figures there
STATEMENTS: dict[str, Any] = {}  # the statements of the company read last, as `engine_answer` laid them out


def engine_answer(folder: pathlib.Path, ticker: str, close: str, values: Any = None) -> tuple[dict[str, Any], dict[str, Any], str, list[float]]:
    from ingest.companies import audit, sec
    from ingest.companies import measures
    from ingest.companies.figures import from_sec
    from ingest.valuation_inputs import rules, stored
    from ingest.valuation_inputs.document import _held, _market, answer, from_document, to_document, with_market
    from tests.test_companies_seven import NAMES, REGISTRY  # the registry of lines the recorded answers are read with

    raw = sec.parsed((folder / f"figures-{ticker}.json").read_bytes())
    figures = from_sec(raw, raw["cik"], REGISTRY.lines, NAMES)
    company = measures.Company("ordinary", figures, None, audit.failed(audit.run(figures, REGISTRY.lines)))
    document = to_document(stored.from_company(REGISTRY, company, ticker, (), None, None, dt.date.fromisoformat(TODAY)))
    market = {"close": close, "close_day": MARKET_DAY, "risk_free": RISK_FREE, "risk_free_day": MARKET_DAY, "today": TODAY}
    plain = {"document": document, "market": market, "settings": {"searches": False, "lab": ["growth_by_margin"]}}
    if values is not None:
        plain["values"] = values
    found = rules.inputs(with_market(from_document(document), **_market(market)), _held())
    history = found.request().get("history") or {}
    returns = [float(one) for one in (history.get("return_on_capital_values") or [])]
    columns = list(figures.years)
    lines: dict[str, list[float | None]] = {}
    for line in REGISTRY.lines.values():
        if line.unit != "money":
            continue
        row = [figures.get(line.id, None if line.period == "date" else column.start, column.end) for column in columns]
        if any(one is not None for one in row):
            lines[line.id] = [None if one is None else float(one.last.value) / 1e6 for one in row]
    filed = [figures.get("revenue", column.start, column.end) or figures.get("operating_income", column.start, column.end) for column in columns]
    STATEMENTS.clear()
    STATEMENTS.update(columns=[{"fiscal_year": column.fiscal_year, "end": str(column.end), "filed": "" if one is None else str(one.last.document.filed)}
                               for column, one in zip(columns, filed)], lines=lines)
    return answer(plain), document, str(raw.get("entityName") or ticker).title(), returns


def three(got: dict[str, Any]) -> dict[str, float | None]:
    out: dict[str, float | None] = {}
    for case, one in got["answer"]["cases"].items():
        worth = one.get("per_share_price_day")
        out[case] = None if not worth else float(worth["text"].replace(",", ""))
    return out


def data_of(got: dict[str, Any], document: dict[str, Any], company: str, returns: list[float], close: str) -> dict[str, Any]:
    cases = got["answer"]["cases"]
    why = {(one["id"], one["case"]): one for one in got["suggestions"]}
    years = [{**{key: (None if year[key] is None else float(year[key])) for key in ("revenue", "operating_income", "net_operating_assets", "long_term_investments", "tax_rate_used")},
              "fiscal_year": int(year["fiscal_year"]), "end": year["end"]} for year in document["years"]]
    for year, worth in zip(years[len(years) - len(returns):], returns[-len(years):]):
        year["return_on_capital"] = worth
    newest, balance = years[-1], dt.date.fromisoformat(years[-1]["end"])
    last = chr(ord("C") + len(years) - 1)

    def capital(at: int) -> float | None:
        one = years[at]
        return None if one["net_operating_assets"] is None else one["net_operating_assets"] - (one["long_term_investments"] or 0.0)

    def used(rid: str, case: str) -> float | None:
        worth = cases[case]["inputs"][rid]["used"]
        return None if worth is None else float(worth["exact"])

    base = cases["base"]
    fixed: dict[str, Any] = {"today": dt.date.fromisoformat(TODAY), "price": float(close), "price_day": dt.date.fromisoformat(MARKET_DAY), "balance_day": balance,
                             "days": float(base["days_carried"]), "revenue_0": newest["revenue"], "margin_0": float(base["years"][0]["margin"]["exact"]) if False else None,
                             "return_limit": 30.0}
    margin_0 = newest["operating_income"] / newest["revenue"] * 100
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
            if newest["net_operating_assets"] is not None and abs(newest["net_operating_assets"] - (newest["long_term_investments"] or 0) - capital_0) < 1e-6:
                one.update(link=f"Restated!{last}10", why="Net operating assets less long-term investments, which the bridge adds apart.")
            else:
                one.update(value=capital_0, why="Typed: the engine's invested capital of year 0; the stored lines do not give it by one subtraction.")
        elif rid in fixed and rid != "margin_0":
            one["value"] = fixed[rid]
            if rid == "days":
                one["typed"] = (fixed["price_day"] - balance).days != fixed["days"]
            if rid == "return_limit":
                one["why"] = "Rule A of the method: no return on new capital starts above 30%; a judgement of the method."
            if rid in ("price", "price_day"):
                one.update(source="The close recorded by the session that reproduced the engine's values for the ten companies", date=MARKET_DAY)
        elif rid in PER_CASE:
            one["cases"] = {case: used(rid, case) for case in ("bear", "base", "bull")}
            first = chr(ord("C") + len(years) - 5)
            if len(years) >= 6 and all(capital(at) is not None and years[at]["revenue"] and years[at]["operating_income"] is not None for at in range(len(years) - 6, len(years))):
                five = range(len(years) - 5, len(years))
                own_years = {"growth": [(years[at]["revenue"] / years[at - 1]["revenue"] - 1) * 100 for at in five],
                             "margin": [years[at]["operating_income"] / years[at]["revenue"] * 100 for at in five],
                             "sales_to_capital": [years[at]["revenue"] / ((capital(at) + capital(at - 1)) / 2) for at in five]}[rid]
                ordered, over = sorted(own_years), f"Restated!${first}${ROW[rid]}:${last}${ROW[rid]}"
                by_rule = {"bear": (ordered[1], f"SMALL({over},2)"), "base": (ordered[2], f"MEDIAN({over})"), "bull": (ordered[3], f"LARGE({over},2)")}
                if rid == "sales_to_capital":
                    by_rule = {case: (ordered[2], f"MEDIAN({over})") for case in by_rule}
                if all(abs(by_rule[case][0] - one["cases"][case]) < 1e-9 for case in by_rule):
                    one["rules"] = {case: by_rule[case][1] for case in by_rule}
        else:
            each = [used(rid, case) for case in ("bear", "base", "bull")]
            if rid == "pension_deficit" and each[1] is None:
                each, one["why"] = [0.0, 0.0, 0.0], "Not counted: the filing names no such line."
            if each[0] == each[1] == each[2]:
                one["value"] = each[1]
                same = {"tax_start": (newest["tax_rate_used"], f"Reported!{last}8"), "long_term_investments": (newest["long_term_investments"], f"Reported!{last}7"),
                        "cash": (number_of(document, "cash_and_investments"), "Reported!C13"), "debt": (number_of(document, "borrowings"), "Reported!C12")}.get(rid)
                if same and same[0] is not None and each[1] is not None and abs(same[0] - each[1]) < 1e-9:
                    one["link"] = same[1]
            else:
                one["cases"] = dict(zip(("bear", "base", "bull"), each))
            rf, spread, weight = used("risk_free", "base") or 0.0, used("debt_spread", "base") or 0.0, used("debt_weight", "base")
            follows = {"relever_debt_weight": weight, "cost_of_debt": rf + spread, "growth_forever": min(rf, 3.0)}
            if rid in follows:
                one["typed"] = each[1] is None or follows[rid] is None or abs(follows[rid] - each[1]) > 1e-9
            if rid == "share_count" and not one.get("why"):
                one["why"] = "Typed: the engine's count for the balance-sheet day, made from the cover count and the year's average counts (method, step 10)."
        inputs.append(one)
    own = [None if at == 0 or None in (years[at]["operating_income"], years[at]["tax_rate_used"], capital(at), capital(at - 1)) else
           years[at]["operating_income"] * (1 - years[at]["tax_rate_used"] / 100) / ((capital(at) + capital(at - 1)) / 2) * 100 for at in range(len(years))]
    by_formula = len(returns) >= 5 and len(years) >= 5 and all(mine is not None and abs(mine - theirs) < 1e-9 for mine, theirs in zip(own[-5:], returns[-5:]))
    sens = got["answer"]["sensitivity"] or {}
    number = lambda node: None if not node else float(node["exact"])  # noqa: E731
    return {
        "company": company, "ticker": document["ticker"], "inputs": inputs, "years": years,
        "newest": [("Interest expense", "$m", number_of(document, "interest_expense")), ("Borrowings with finance leases", "$m", number_of(document, "borrowings")),
                   ("Cash and short-term investments", "$m", number_of(document, "cash_and_investments")), ("Net income", "$m", number_of(document, "net_income")),
                   ("Operating lease liabilities (shown, never taken off)", "$m", number_of(document, "operating_lease_liabilities")),
                   ("Shares on the cover of the annual report", "m shares", number_of(document, "cover_shares")),
                   ("Diluted average shares of the year", "m shares", number_of(document, "diluted_average")),
                   ("Basic average shares of the year", "m shares", number_of(document, "basic_average"))],
        "reported_note": "Below: the three statements as the company's annual reports give them to the SEC, every year the recorded answer holds, with the lines the site "
                         "reads. A line the site does not read apart stands in \"not named apart\", which is a formula. Each column shows the day its figures were last filed.",
        "returns_by_formula": by_formula, "first_live": FIRST_LIVE, "statements": dict(STATEMENTS) if STATEMENTS else None,
        "restated_note": ["The middle of the newest five yearly returns on capital feeds the DCF (rule A of the method).",
                          "It is taken from the formula line above, which equals the site's rules here; the last line repeats the rules' own figures, typed, for comparison."
                          if by_formula else "It is taken from the last line, typed: the site's rules calculate these returns and the plain formula line above does not equal them here."],
        "engine": three(got),
        "sensitivity": {"cost": [number(one) for one in sens.get("costs_of_capital", [])], "growth": [number(one) for one in sens.get("growth_rates", [])],
                        "rows": [[number(cell["value"]) for cell in row] for row in sens.get("rows", [])],
                        "second": ""},
        "multiples": [("Confirmed peers", "Empty: a search of the project's documents and tests on this machine found no stored list of peers confirmed for this company; none is invented."),
                      ("The company's own past multiples", "Empty: the closes at its fiscal year ends are not stored on the machine that made this file.")],
        "no_statements": "",
        "bridge_note": "Operating lease liabilities are shown on Reported and not taken off. A pension deficit is not counted where the filing names none.",
        "contents": {"Inputs": "assumptions, the three cases, the switch", "Reported": "as reported, stored years", "Restated": "operations apart from financing",
                     "Forecast": "ten years", "WACC": "cost of capital", "DCF": "value of one share", "Economic profit": "the check of the DCF",
                     "Multiples": "peers and own past", "Sensitivity": "two tables", "Checks": "OK or the difference", "Sources and notes": "where figures come from"},
        "notes": notes_of(got, document),
    }


def number_of(document: dict[str, Any], key: str) -> float | None:
    worth = document.get(key)
    return None if worth in (None, "None", "") else float(worth)


def notes_of(got: dict[str, Any], document: dict[str, Any]) -> list[str]:
    lines = ["How the file works:",
             "Bear, Base and Bull are calculated side by side at all times, each in its own block on Forecast, WACC, DCF and Economic profit. "
             "The switch on Inputs (cell C4) fills column L, and the blocks \"In use\" are built on column L. No macro is needed.",
             "On Inputs each case has a suggested figure, an empty shaded cell for your own figure, and the figure the model uses: your own where the cell is filled.",
             "Typed (blue) are inputs and reported facts only. Every other figure is a formula. Green marks a link to another sheet.",
             "The stored result of each formula is what a spreadsheet program calculated when the file was made, so a viewer that does not calculate shows the same figures.",
             "Both tables of the Sensitivity sheet are live: each cell is a small valuation of its own, laid out below the tables. The engine's searches (what the price implies) are not part of this file.",
             "Method:", "The site's valuation method (its specification 0027): free cash flow to the firm, ten years, cash flows at the middle of the year; "
             "growth level for five years and then in equal steps to the growth for ever; the terminal value with the return on new capital falling slowly to the cost of capital "
             "(its part above the cost halves every five years; 200 years summed one by one).",
             "Kind of company: " + str(got["kind"].get("sentence") or ""),
             "Sources of the figures:", "Annual report: " + str(document.get("filing") or "") + " (U.S. Securities and Exchange Commission, recorded answers of 31 December 2026).",
             "Each input's source and date stand beside it on Inputs. The share price and the risk-free rate are those recorded for 30 December 2026.",
             "Notes of the valuation:"]
    lines += [str(one.get("text")) for one in got["answer"].get("notes") or []]
    lines += ["Good practice applied (rules, no one's template):",
              "FAST Standard (FAST Standard Organisation): one formula per row copied across; inputs apart from calculations; no typed figure inside a formula; "
              "units and periods in headers; checks on a sheet of their own. Applied as generally known; its text was not read again while this file was made.",
              "Anthropic's published financial skills, the skill \"xlsx-author\" of the plugin financial-analysis 0.1.2 (read on 1 January 2027): typed blue, formulas black, "
              "links to other sheets green; no typed figure in a calculation cell; every input on the Inputs sheet; a sheet of checks. Its other skills were not read.",
              "What is typed for lack of something better: the share count of the balance-sheet day (the engine's own result), net operating assets as the site's rules "
              "restate the balance sheet, the weight of debt and the spread of the debt (the rules' results; their reasons stand on Inputs), and the engine's three values on Checks."]
    return lines


def main(arguments: list[str]) -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    folder, ticker, close, out = pathlib.Path(arguments[0]), arguments[1], arguments[2], arguments[3]
    values = json.loads(pathlib.Path(arguments[4]).read_text(encoding="utf-8")) if len(arguments) > 4 and arguments[4] != "-" else None
    owners = json.loads(arguments[5]) if len(arguments) > 5 else None
    got, document, company, returns = engine_answer(folder, ticker, close, owners)
    if owners is not None:
        print(json.dumps(three(got)))
        return 0
    from . import writer

    formulas = writer.build(out, data_of(got, document, company, returns, close), values)
    table = (got.get("lab") or {}).get("growth_by_margin") or {}
    print(json.dumps([[cell["value"] and cell["value"]["text"] for cell in row] for row in table.get("rows", [])]))
    print(json.dumps({"engine": three(got), "formulas": len(formulas), "with_results": 0 if values is None else sum(1 for one in formulas if one in values)}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
