"""The control calculation of the valuation for Microsoft, Walmart and Boeing (PLAN-0018 T3, SPEC-0027 §4k).

Written from the specification alone by a builder who did not see the engine. It imports nothing from `ingest`: every
input is typed below with its filing, and every step of SPEC-0027 §4b to §4f is plain Decimal arithmetic.

    python tests/valuation_control/by_hand.py              the tables of docs/domain/companies-valuation-control.md
    python tests/valuation_control/by_hand.py --json FILE  writes tests/fixtures/valuation_control.json

Money is in millions of US dollars, shares in millions, rates as fractions (0.05 is 5%). Nothing is rounded before the
last step; what is printed is rounded half away from zero.
"""

from __future__ import annotations

import json
import sys
from datetime import date
from decimal import ROUND_HALF_UP, Decimal, getcontext
from typing import Any

getcontext().prec = 50
D = Decimal
ONE, HALF = D(1), D("0.5")
YEARS = 10
STATUTORY = D("0.21")  # the US federal rate, docs/domain/companies-sources.md §7

# ── what is the same for the three ───────────────────────────────────────────────────────────────────────────────────
MARKET = {
    "price_day": "2026-12-29",
    "risk_free": "0.0507",  # 10-year Treasury at constant maturity, 2026-12-29, home.treasury.gov
    "equity_premium": "0.0462",  # Damodaran, implied premium of 1 December 2026, solved against 4.96%
    "equity_premium_day": "2026-12-01",
    "equity_premium_own_rate": "0.0496",
    "spread_aaa": "0.0040",  # interest cover above 8.5, large non-financial firms, January 2026
    "spread_bbb": "0.0111",  # Baa2/BBB, the stand-in when operating income is not positive
}

# ── the three companies ──────────────────────────────────────────────────────────────────────────────────────────────
# revenue, operating_income, capital (net operating assets, plain) and investments_out (what the bridge adds as its own
# line and invested capital therefore leaves out): oldest year first, the last one is year 0.
COMPANIES: dict[str, dict[str, Any]] = {
    "MSFT": {
        "name": "Microsoft",
        "year_0": "fiscal year 2026, ended 2026-06-30",
        "balance_day": "2026-06-30",
        "years": [2021, 2022, 2023, 2024, 2025, 2026],
        "revenue": ["168088", "198270", "211915", "245122", "281724", "331839"],
        "operating_income": ["69916", "83383", "88523", "109433", "128528", "155237"],
        "gain_inside": ["0", "0", "0", "0", "0", "0"],
        "capital": ["82341", "126468", "159265", "271709", "338237", "472432"],
        "investments_out": ["5984", "6891", "9879", "14600", "15405", "36348"],
        "tax_rate_used": ["0.1382661528508340131079294534612247", "0.1311338334368579483013999713316451",
                          "0.1897862525332825743749370178365487", "0.1823132659782719622960097228793825",
                          "0.1762964400980368366133611589701279", "0.1939626598527125242566321549531742"],
        "income_tax": "32185", "pretax_income": "165934", "interest_expense": "3051",
        "group": "Software (System & Application)", "group_firms": 309, "beta_unlevered": "1.25",
        "industry_margin": None,
        "cash": "76843", "long_term_investments": "36348", "debt": "106888", "pension_deficit": "0",
        "preferred_shares": "0", "minority_interests": "0",
        "cover_shares": "7425.545491", "cover_day": "2026-07-23", "basic": "7429", "diluted": "7453",
        "newest_shares": "7426.194552", "newest_day": "2026-10-22",
        "close": "461.84", "scenarios": ("bear", "base", "bull"),
    },
    "WMT": {
        "name": "Walmart",
        "year_0": "fiscal year 2026, ended 2026-01-31",
        "balance_day": "2026-01-31",
        "years": [2021, 2022, 2023, 2024, 2025, 2026],
        "revenue": ["559151", "572754", "611289", "648125", "680985", "713163"],
        "operating_income": ["22548", "25942", "20428", "27012", "29348", "29825"],
        "gain_inside": ["0", "0", "0", "0", "0", "0"],
        "capital": ["118661", "119962", "119988", "127595", "134445", "146976"],
        "investments_out": ["0", "0", "0", "0", "0", "0"],
        "tax_rate_used": ["0.3334954289048823186150554366854698", "0.2543859649122807017543859649122807",
                          "0.3363892806770098730606488011283498", "0.2553094104723544489198095935554742",
                          "0.2338363297730814549203694553194724", "0.2442906104720214462655672062167023"],
        "income_tax": "7199", "pretax_income": "29469", "interest_expense": "2799",
        "group": "Retail (General)", "group_firms": 23, "beta_unlevered": "0.78",
        "industry_margin": None,
        "cash": "10727", "long_term_investments": "0", "debt": "51523", "pension_deficit": "0",
        "preferred_shares": "0", "minority_interests": "6563",  # 6,270 inside equity + 293 redeemable
        "cover_shares": "7972.402501", "cover_day": "2026-03-11", "basic": "7983", "diluted": "8022",
        "newest_shares": "7918.469898", "newest_day": "2026-11-25",
        "close": "124.61", "scenarios": ("bear", "base", "bull"),
    },
    "BA": {
        "name": "Boeing",
        "year_0": "fiscal year 2025, ended 2025-12-31",
        "balance_day": "2025-12-31",
        "years": [2020, 2021, 2022, 2023, 2024, 2025],
        "revenue": ["58158", "62286", "66608", "77794", "66517", "89463"],
        "operating_income": ["-12767", "-2870", "-3519", "-773", "-10707", "4281"],
        "gain_inside": ["202", "277", "6", "2", "46", "9672"],  # "Gain on dispositions, net", inside operating income
        "capital": ["19918", "27012", "23933", "19114", "23668", "30155"],
        "investments_out": ["80", "45", "35", "69", "51", "51"],  # "Investments" less the equity-method part
        "tax_rate_used": ["0.21", "0.21", "0.21", "0.21", "0.21", "0.21"],
        "income_tax": "397", "pretax_income": "2635", "interest_expense": "2771",
        "debt_year_before": "53864",
        "group": "Aerospace/Defense", "group_firms": 79, "beta_unlevered": "0.87",
        "industry_margin": "0.0865",  # "Pre-tax Unadjusted Operating Margin" of the group, January 2026
        "cash": "29400", "long_term_investments": "51", "debt": "54098", "pension_deficit": "6820",  # 6,378 + 442
        "preferred_shares": "5750", "minority_interests": "3",
        "cover_shares": "785.347096", "cover_day": "2026-01-23", "basic": "759.8", "diluted": "762.3",
        "newest_shares": "792.449940", "newest_day": "2026-10-20",
        "close": "160.87", "scenarios": ("base",),
    },
}


# ── small tools ──────────────────────────────────────────────────────────────────────────────────────────────────────
def shown(value: Decimal, digits: int = 0) -> str:
    """Rounded half away from zero, with thousands separators."""
    return f"{value.quantize(D(1).scaleb(-digits), rounding=ROUND_HALF_UP):,}"


def pct(value: Decimal, digits: int = 2) -> str:
    return shown(value * 100, digits) + "%"


def days_between(first: str, last: str) -> int:
    return (date.fromisoformat(last) - date.fromisoformat(first)).days


def by_the_rule(values: list[Decimal]) -> dict[str, Decimal]:
    """SPEC-0027 §4b, the table by the number of values: five give the second lowest, the median, the second highest."""
    if len(values) != 5:
        raise ValueError("the three companies each have five values; the other rows of the table are not needed here")
    ordered = sorted(values)
    return {"bear": ordered[1], "base": ordered[2], "bull": ordered[3]}


# ── from the filings to the drivers ──────────────────────────────────────────────────────────────────────────────────
def history(company: dict[str, Any]) -> dict[str, Any]:
    revenue = [D(v) for v in company["revenue"]]
    reported = [D(v) for v in company["operating_income"]]
    used = [income - D(gain) for income, gain in zip(reported, company["gain_inside"], strict=True)]
    capital = [D(noa) - D(out) for noa, out in zip(company["capital"], company["investments_out"], strict=True)]
    growth = [revenue[i] / revenue[i - 1] - 1 for i in range(1, 6)]
    margin = [used[i] / revenue[i] for i in range(1, 6)]
    sales_to_capital = [revenue[i] / ((capital[i - 1] + capital[i]) / 2) for i in range(1, 6)]
    after_tax_return = [used[i] * (1 - D(company["tax_rate_used"][i])) / ((capital[i - 1] + capital[i]) / 2) for i in range(1, 6)]
    return {"revenue": revenue, "operating_income_used": used, "capital": capital, "growth": growth, "margin": margin,
            "sales_to_capital": sales_to_capital, "after_tax_return": after_tax_return}


def cost_of_capital(company: dict[str, Any]) -> dict[str, Decimal | str]:
    """SPEC-0027 §4c."""
    risk_free, premium = D(MARKET["risk_free"]), D(MARKET["equity_premium"])
    debt = D(company["debt"])
    equity = D(company["close"]) * D(company["newest_shares"])
    income = D(company["operating_income"][-1]) - D(company["gain_inside"][-1])
    interest = D(company["interest_expense"])
    found: dict[str, Decimal | str] = {"equity_market_value": equity, "debt": debt}
    if income > 0:
        cover = income / interest
        if cover <= D("8.5"):
            raise ValueError("only the first row of the spread table is typed here")
        found.update(interest_cover=cover, debt_spread=D(MARKET["spread_aaa"]), spread_from="interest cover above 8.5: Aaa/AAA")
    else:  # the stand-in: the higher of the effective rate and the risk-free rate plus the spread of Baa2/BBB
        effective = interest / ((D(company["debt_year_before"]) + debt) / 2)
        stand_in = risk_free + D(MARKET["spread_bbb"])
        cost = max(effective, stand_in)
        found.update(effective_rate=effective, bbb_rate=stand_in, debt_spread=cost - risk_free,
                     spread_from="operating income is not positive: the higher of the effective rate and the risk-free rate plus the Baa2/BBB spread")
    debt_weight = debt / (debt + equity)
    beta = D(company["beta_unlevered"]) * (1 + (1 - STATUTORY) * debt / equity)
    cost_of_equity = risk_free + beta * premium
    cost_of_debt = risk_free + found["debt_spread"]  # type: ignore[operator]
    wacc = (1 - debt_weight) * cost_of_equity + debt_weight * cost_of_debt * (1 - STATUTORY)
    found.update(debt_weight=debt_weight, equity_weight=1 - debt_weight, beta=beta, cost_of_equity=cost_of_equity,
                 cost_of_debt=cost_of_debt, wacc=wacc)
    return found


def drivers(company: dict[str, Any]) -> dict[str, Any]:
    """The suggestions of every input of SPEC-0027 §4m, for each scenario the company has."""
    past = history(company)
    capital_cost = cost_of_capital(company)
    growth, sales = by_the_rule(past["growth"]), by_the_rule(past["sales_to_capital"])
    margins = by_the_rule(past["margin"])
    if margins["base"] <= 0:  # the company's own margins give none: the industry group's stands in, for Base alone
        margins = {"base": D(company["industry_margin"])}
    risk_free = D(MARKET["risk_free"])
    growth_forever = min(risk_free, D("0.03"))
    shared = {
        "sales_to_capital": sales["base"],
        "tax_start": D(company["tax_rate_used"][-1]), "tax_end": STATUTORY,
        "growth_forever": growth_forever, "wacc": capital_cost["wacc"], "return_new_capital": capital_cost["wacc"],
        "cost_of_equity": capital_cost["cost_of_equity"],
        "revenue_0": past["revenue"][-1], "margin_0": past["margin"][-1], "capital_0": past["capital"][-1],
        "cash": D(company["cash"]), "long_term_investments": D(company["long_term_investments"]), "debt": D(company["debt"]),
        "pension_deficit": D(company["pension_deficit"]), "preferred_shares": D(company["preferred_shares"]),
        "minority_interests": D(company["minority_interests"]),
        "share_count": D(company["cover_shares"]) * D(company["diluted"]) / D(company["basic"]),
        "days": days_between(company["balance_day"], MARKET["price_day"]),
        "carry_rate": capital_cost["cost_of_equity"],
        "own_returns": past["after_tax_return"],  # §4d, rule A
    }
    cases = {name: dict(shared, growth=growth[name], margin=margins[name]) for name in company["scenarios"]}
    return {"history": past, "cost_of_capital": capital_cost, "cases": cases}


# ── the valuation itself: SPEC-0027 §4b, §4d, §4e, §4f ───────────────────────────────────────────────────────────────
def growth_of_year(case: dict[str, Any], t: int) -> Decimal:
    """§4b, "The path of growth": what is left of the distance to the growth for ever is seven tenths of it each year. §4l's "held":
    the first `held` years at the start itself, and the fading after them."""
    fading = t - case.get("held", 0)
    left = case["growth"] - case["growth_forever"]
    for _ in range(fading):
        left = left * case.get("keeps", D("0.7"))
    return case["growth_forever"] + left


def first_return(case: dict[str, Any], year_10: Decimal | None) -> Decimal | None:
    """§4d, rule A, points 2 and 3: the return that new capital earns in year 11, or None where the rule is not used."""
    own = case.get("own_returns", [])
    if len(own) < 5 or case["growth_forever"] < 0:
        return None
    middle = sorted(own[-5:])[2]
    if middle <= case["wacc"]:
        return None
    start = min([middle, D("0.30")] + ([] if year_10 is None else [year_10]))
    return start if start > case["wacc"] else None


def falling_terminal(profit: Decimal, wacc: Decimal, forever: Decimal, start: Decimal) -> Decimal:
    """§4d, rule A, points 4 and 5: two hundred years one after the other, then the rest at the cost itself."""
    a_year = (HALF.ln() / 5).exp()  # the part above the cost halves in five years
    total, above, discount = D(0), start - wacc, ONE
    for _ in range(200):
        discount = discount / (1 + wacc)
        total += profit * (1 - forever / (wacc + above)) * discount
        profit, above = profit * (1 + forever), above * a_year
    return total + profit / wacc * discount


def value(case: dict[str, Any]) -> dict[str, Any]:
    wacc, forever = case["wacc"], case["growth_forever"]
    revenue, capital, losses = case["revenue_0"], case["capital_0"], D(0)
    rows, present_values = [], D(0)
    for t in range(1, YEARS + 1):
        growth = growth_of_year(case, t)
        margin = case["margin_0"] + (case["margin"] - case["margin_0"]) * t / 5 if t <= 5 else case["margin"]
        tax_rate = case["tax_start"] + (case["tax_end"] - case["tax_start"]) * (t - 1) / (YEARS - 1)
        new_revenue = revenue * (1 + growth)
        income = new_revenue * margin
        losses_opening = losses
        if income < 0:
            taxed, losses = D(0), losses + (-income)
        else:
            losses_used = min(losses, income)
            taxed, losses = income - losses_used, losses - losses_used
        tax = taxed * tax_rate
        reinvestment = (new_revenue - revenue) / case["sales_to_capital"]
        cash_flow = income - tax - reinvestment
        factor = 1 / (1 + wacc) ** (D(t) - HALF)
        opening_capital, capital, revenue = capital, capital + reinvestment, new_revenue
        present_values += cash_flow * factor
        rows.append({"year": t, "growth": growth, "revenue": revenue, "margin": margin, "operating_income": income,
                     "losses_opening": losses_opening, "taxed": taxed, "tax_rate": tax_rate, "tax": tax,
                     "reinvestment": reinvestment, "cash_flow": cash_flow, "factor": factor, "present_value": cash_flow * factor,
                     "capital_opening": opening_capital, "capital": capital, "after_tax": income - tax})
    last = rows[-1]
    terminal_profit = last["operating_income"] * (1 + forever) * (1 - case["tax_end"])
    in_year_10 = last["operating_income"] * (1 - last["tax_rate"]) / last["capital_opening"] if last["capital_opening"] > 0 else None
    start = first_return(case, in_year_10)
    earns = case["return_new_capital"] if start is None else start
    terminal_cash_flow = terminal_profit * (1 - forever / earns)
    terminal_value = terminal_cash_flow / (wacc - forever) if start is None else falling_terminal(terminal_profit, wacc, forever, start)
    terminal_factor = 1 / (1 + wacc) ** (D(YEARS) - HALF)
    terminal_present = terminal_value * terminal_factor
    operating = present_values + terminal_present
    equity = (operating + case["cash"] + case["long_term_investments"] - case["debt"] - case["pension_deficit"]
              - case["preferred_shares"] - case["minority_interests"])
    per_share = equity / case["share_count"]
    on_price_day = per_share * (1 + case["carry_rate"]) ** (D(case["days"]) / 365)
    return {"rows": rows, "sum_present_values": present_values, "terminal_profit": terminal_profit,
            "terminal_cash_flow": terminal_cash_flow, "terminal_value": terminal_value, "terminal_factor": terminal_factor,
            "terminal_present": terminal_present, "operating": operating, "terminal_share": terminal_present / operating,
            "equity": equity, "per_share": per_share, "on_price_day": on_price_day, "losses_left": losses,
            "return_year_10": in_year_10, "falls": start is not None, "return_new_capital": earns}


def by_economic_profit(case: dict[str, Any], result: dict[str, Any]) -> Decimal:
    """The second way (SPEC-0027 §4i): capital already invested plus the present value of each year's profit after tax less
    the charge for the capital it started with, terminal year included; year-end timing, then half a year at the cost of capital."""
    wacc, total = case["wacc"], case["capital_0"]
    for row in result["rows"]:
        total += (row["after_tax"] - wacc * row["capital_opening"]) / (1 + wacc) ** row["year"]
    total += (result["terminal_value"] - result["rows"][-1]["capital"]) / (1 + wacc) ** YEARS
    return total * (1 + wacc) ** HALF


def like_a_spreadsheet(case: dict[str, Any]) -> float:
    """A third way, in ordinary floating point as a spreadsheet would do it, written apart from value(): the value per share
    on the day of the price."""
    w, g_t = float(case["wacc"]), float(case["growth_forever"])
    rev, m0, m5, g, s = float(case["revenue_0"]), float(case["margin_0"]), float(case["margin"]), float(case["growth"]), float(case["sales_to_capital"])
    t1, t10 = float(case["tax_start"]), float(case["tax_end"])
    total, carried, ebit, invested, opening = 0.0, 0.0, 0.0, float(case["capital_0"]), 0.0
    for year in range(1, 11):
        rate = g_t + (g - g_t) * 0.7 ** year
        before, rev = rev, rev * (1 + rate)
        ebit = rev * (m0 + (m5 - m0) * min(year, 5) / 5)
        taxable = max(0.0, ebit - carried)
        carried = max(0.0, carried - ebit)
        opening, invested = invested, invested + (rev - before) / s
        fcff = ebit - taxable * (t1 + (t10 - t1) * (year - 1) / 9) - (rev - before) / s
        total += fcff / (1 + w) ** (year - 0.5)
    r = float(case["return_new_capital"])
    nopat = ebit * (1 + g_t) * (1 - t10)
    own = sorted(float(one) for one in case["own_returns"])
    r0 = min(own[2], ebit * (1 - t10) / opening, 0.30)
    if own[2] > w and r0 > w:  # rule A, as a sheet of 200 rows would have it
        tv = sum(nopat * (1 + g_t) ** (k - 1) * (1 - g_t / (w + (r0 - w) * 0.5 ** ((k - 1) / 5))) / (1 + w) ** k for k in range(1, 201))
        tv += nopat * (1 + g_t) ** 200 / w / (1 + w) ** 200
    else:
        tv = nopat * (1 - g_t / r) / (w - g_t)
    total += tv / (1 + w) ** 9.5
    equity = (total + float(case["cash"]) + float(case["long_term_investments"]) - float(case["debt"]) - float(case["pension_deficit"])
              - float(case["preferred_shares"]) - float(case["minority_interests"]))
    return equity / float(case["share_count"]) * (1 + float(case["carry_rate"])) ** (case["days"] / 365)


def what_moves_it(case: dict[str, Any]) -> list[tuple[str, str, Decimal, Decimal]]:
    """One assumption changed, all others as in Base: the value per share on the day of the price, lower and higher."""
    point = D("0.01")
    base_wacc = case["wacc"]

    def with_(**changes: Decimal) -> Decimal:
        return value(dict(case, **changes))["on_price_day"]

    # §4m rule 2: set directly, new investment earns it. The value is carried at the cost of equity of the parts, as Base is
    # (the owner's one rule of 2026-12-31: a cost set at what the parts give is Base's own value).
    def with_wacc(rate: Decimal) -> Decimal:
        return with_(wacc=rate, return_new_capital=rate)

    return [
        ("growth", "revenue growth at the start, one point", with_(growth=case["growth"] - point), with_(growth=case["growth"] + point)),
        ("margin", "operating margin reached in year 5, one point", with_(margin=case["margin"] - point), with_(margin=case["margin"] + point)),
        ("wacc_direct", "cost of capital, one point (set directly)", with_wacc(as_shown(base_wacc - point)), with_wacc(as_shown(base_wacc + point))),
        ("sales_to_capital", "sales to capital, a tenth of its value", with_(sales_to_capital=case["sales_to_capital"] * D("0.9")),
         with_(sales_to_capital=case["sales_to_capital"] * D("1.1"))),
        ("growth_forever", "growth for ever, one point lower (2%)",
         with_(growth_forever=case["growth_forever"] - point), case_value(case)),
        ("tax_end", "tax rate of year 10 and after, one point", with_(tax_end=case["tax_end"] - point), with_(tax_end=case["tax_end"] + point)),
    ]


def case_value(case: dict[str, Any]) -> Decimal:
    return value(case)["on_price_day"]


# ── printing ─────────────────────────────────────────────────────────────────────────────────────────────────────────
def table(head: list[str], rows: list[list[str]]) -> str:
    lines = ["| " + " | ".join(head) + " |", "|" + "|".join("---" if i == 0 else "---:" for i in range(len(head))) + "|"]
    return "\n".join(lines + ["| " + " | ".join(row) + " |" for row in rows])


def terminal_lines(base: dict[str, Any], result: dict[str, Any]) -> list[str]:
    forever, wacc, earns = base["growth_forever"], base["wacc"], result["return_new_capital"]
    first = (f"- Free cash flow of year 11: {shown(result['terminal_profit'], 3)} × (1 − {pct(forever)} ÷ {pct(earns, 4)}) = "
             f"{shown(result['terminal_cash_flow'], 3)}")
    if not result["falls"]:
        return [first, f"- Terminal value at the end of year 10: {shown(result['terminal_cash_flow'], 3)} ÷ ({pct(wacc, 4)} − {pct(forever)}) = "
                f"{shown(result['terminal_value'], 3)}"]
    middle = sorted(base["own_returns"])[2]
    later = wacc + (earns - wacc) / 2
    return [f"- Return on new capital (§4d, rule A): five own returns, their middle {pct(middle)} is above the cost of capital of {pct(wacc, 4)}; the start is "
            f"the lowest of {pct(middle)}, the {pct(result['return_year_10'])} of year 10 and 30%: {pct(earns, 4)} in year 11, {pct(later, 4)} in year 16, and so on",
            first, f"- Terminal value at the end of year 10: 200 years one by one, each with its own return, and the rest at the cost of capital = "
            f"{shown(result['terminal_value'], 3)}"]


def report(ticker: str) -> str:
    company = COMPANIES[ticker]
    found = drivers(company)
    past, capital_cost, base = found["history"], found["cost_of_capital"], found["cases"]["base"]
    result = value(base)
    close = D(company["close"])
    out = [f"## {company['name']}: the calculation ({company['year_0']})", ""]

    out += ["**The history behind the rules** (millions of dollars).", ""]
    years = company["years"]
    out.append(table(
        ["Year", "Revenue", "Growth", "Operating income used", "Margin", "Invested capital, year end", "Sales to capital", "Return after tax"],
        [[str(years[0]), shown(past["revenue"][0]), "", shown(past["operating_income_used"][0]), "", shown(past["capital"][0]), "", ""]]
        + [[str(years[i]), shown(past["revenue"][i]), pct(past["growth"][i - 1]), shown(past["operating_income_used"][i]), pct(past["margin"][i - 1]),
            shown(past["capital"][i]), shown(past["sales_to_capital"][i - 1], 3), pct(past["after_tax_return"][i - 1])] for i in range(1, 6)]))
    out += [""]

    out += ["**The cost of capital.**", ""]
    rows = [["Market value of the shares, E", f"{shown(close, 2)} × {shown(D(company['newest_shares']), 6)}", shown(capital_cost["equity_market_value"], 3)],
            ["Borrowings with finance leases, D", "balance sheet of year 0", shown(capital_cost["debt"])],
            ["Weight of debt, D ÷ (D + E)", "", pct(capital_cost["debt_weight"], 4)],
            ["Weight of equity", "", pct(capital_cost["equity_weight"], 4)],
            ["Beta", f"{company['beta_unlevered']} × (1 + 0.79 × D ÷ E)", shown(capital_cost["beta"], 6)],
            ["Cost of equity", f"{pct(D(MARKET['risk_free']))} + beta × {pct(D(MARKET['equity_premium']))}", pct(capital_cost["cost_of_equity"], 4)],
            ["Spread of the cost of debt", str(capital_cost["spread_from"]), pct(capital_cost["debt_spread"], 4)],
            ["Cost of debt before tax", "risk-free rate + spread", pct(capital_cost["cost_of_debt"], 4)],
            ["Cost of capital (WACC)", "weight of equity × cost of equity + weight of debt × cost of debt × 0.79", pct(capital_cost["wacc"], 4)]]
    if "interest_cover" in capital_cost:
        rows.insert(6, ["Interest cover", f"{shown(past['operating_income_used'][-1])} ÷ {shown(D(company['interest_expense']))}", shown(capital_cost["interest_cover"], 2)])
    else:
        rows.insert(6, ["Effective rate on borrowings", f"{shown(D(company['interest_expense']))} ÷ average of {shown(D(company['debt_year_before']))} and {shown(D(company['debt']))}",
                        pct(capital_cost["effective_rate"], 4)])
        rows.insert(7, ["Risk-free rate + Baa2/BBB spread", f"{pct(D(MARKET['risk_free']))} + {pct(D(MARKET['spread_bbb']))}", pct(capital_cost["bbb_rate"], 4)])
    out += [table(["Line", "How", "Value"], rows), ""]

    out += [f"**Base, the ten years** (millions of dollars; growth {pct(base['growth'])} at the start, which keeps seven tenths of its distance to {pct(base['growth_forever'])} each year, margin from {pct(base['margin_0'])} to {pct(base['margin'])} in year 5, "
            f"sales to capital {shown(base['sales_to_capital'], 4)}, tax from {pct(base['tax_start'])} to 21.00%, cost of capital {pct(base['wacc'], 4)}).", ""]
    out.append(table(
        ["Year", "Growth", "Revenue", "Margin", "Operating income", "Losses used", "Tax rate", "Tax", "Reinvestment", "Free cash flow", "Discount factor", "Present value"],
        [[str(r["year"]), pct(r["growth"]), shown(r["revenue"]), pct(r["margin"]), shown(r["operating_income"]),
          shown(r["operating_income"] - r["taxed"] if r["operating_income"] > 0 else D(0)), pct(r["tax_rate"]), shown(r["tax"]),
          shown(r["reinvestment"]), shown(r["cash_flow"]), shown(r["factor"], 6), shown(r["present_value"])] for r in result["rows"]]))
    out += ["", f"Sum of the ten present values: **{shown(result['sum_present_values'], 3)}**. Invested capital at the end of year 9: {shown(result['rows'][-1]['capital_opening'])}; "
            f"return on it in year 10, after tax: {pct(result['return_year_10'])}. Losses still carried after year 10: {shown(result['losses_left'])}.", ""]

    forever, wacc = base["growth_forever"], base["wacc"]
    out += ["**The terminal value.**", "",
            f"- Profit after tax of year 11: {shown(result['rows'][-1]['operating_income'], 3)} × {shown(1 + forever, 2)} × (1 − 0.21) = {shown(result['terminal_profit'], 3)}",
            *terminal_lines(base, result),
            f"- Its present value: × {shown(result['terminal_factor'], 6)} (9.5 years) = **{shown(result['terminal_present'], 3)}**",
            f"- Value of the operating assets: {shown(result['sum_present_values'], 3)} + {shown(result['terminal_present'], 3)} = **{shown(result['operating'], 3)}**; "
            f"the terminal value is **{pct(result['terminal_share'], 1)}** of it.", ""]

    out += ["**The bridge to one share** (millions of dollars, at the balance-sheet day " + company["balance_day"] + ").", ""]
    bridge = [["1", "Value of the operating assets", "+", shown(result["operating"], 3)],
              ["2", "Cash and short-term investments", "+", shown(base["cash"], 3)],
              ["3", "Long-term investments outside the operations", "+", shown(base["long_term_investments"], 3)],
              ["4", "Borrowings with finance leases", "−", shown(base["debt"], 3)],
              ["5", "Operating lease liabilities", "not taken off", "—"],
              ["6", "Pension and other retirement deficits", "−", shown(base["pension_deficit"], 3)],
              ["7", "Preferred shares", "−", shown(base["preferred_shares"], 3)],
              ["8", "Non-controlling interests, redeemable ones too", "−", shown(base["minority_interests"], 3)],
              ["9", "Value of the equity of the common shareholders", "=", shown(result["equity"], 3)],
              ["10", f"Diluted shares: {shown(D(company['cover_shares']), 6)} × {company['diluted']} ÷ {company['basic']}", "÷", shown(base["share_count"], 6)],
              ["11", "Value per share at the balance-sheet day", "=", f"**{shown(result['per_share'], 2)}** ({shown(result['per_share'], 6)})"],
              ["12", f"Value per share on {MARKET['price_day']}: × (1 + {pct(base['carry_rate'], 4)})^({base['days']} ÷ 365)", "=",
               f"**{shown(result['on_price_day'], 2)}** ({shown(result['on_price_day'], 6)})"]]
    out += [table(["Step", "Line", "Sign", "Amount"], bridge), ""]
    difference = (result["on_price_day"] / close - 1) * 100
    out += [f"Close of {MARKET['price_day']}: {shown(close, 2)} dollars. Difference from the price: ({shown(result['on_price_day'], 6)} ÷ {shown(close, 2)} − 1) × 100 = "
            f"**{'+' if difference >= 0 else '−'}{shown(abs(difference), 1)}%**.", ""]

    second = by_economic_profit(base, result)
    third = like_a_spreadsheet(base)
    out += ["**Checked a second and a third way.** By economic profit (capital already invested "
            f"{shown(base['capital_0'])} plus the present value of every year's profit after tax less the charge for capital, year-end timing, then × (1 + WACC)^0.5): "
            f"value of the operating assets {shown(second, 6)} against {shown(result['operating'], 6)} above, a difference of {abs(second - result['operating']):.1E}. "
            f"Recalculated in floating point as a spreadsheet does, in a function of its own: {third:.6f} dollars a share against {shown(result['on_price_day'], 6)}.", ""]

    if len(found["cases"]) > 1:
        out += ["**Bear, Base and Bull.** Only growth and the margin differ; everything else is as in Base.", ""]
        rows = []
        for name in ("bear", "base", "bull"):
            case = found["cases"][name]
            got = value(case)
            gap = (got["on_price_day"] / close - 1) * 100
            rows.append([name.capitalize(), pct(case["growth"]), pct(case["margin"]), shown(got["operating"]), pct(got["terminal_share"], 1), shown(got["equity"]),
                         f"{shown(got['per_share'], 2)} ({shown(got['per_share'], 6)})", f"{shown(got['on_price_day'], 2)} ({shown(got['on_price_day'], 6)})",
                         f"{'+' if gap >= 0 else '−'}{shown(abs(gap), 1)}%"])
        out += [table(["Scenario", "Growth at the start", "Margin in year 5", "Operating assets", "Terminal share", "Equity", "Per share, balance-sheet day",
                       f"Per share, {MARKET['price_day']}", "Difference from the price"], rows), ""]

    out += ["**What moves it** (Base; one assumption changed, the others unchanged; dollars a share on " + MARKET["price_day"] + ").", ""]
    moves = sorted(what_moves_it(base), key=lambda m: -max(abs(m[2] - result["on_price_day"]), abs(m[3] - result["on_price_day"])))
    out += [table(["Assumption", "Lower", "Effect", "Higher", "Effect"],
                  [[m[1], shown(m[2], 2), shown(m[2] - result["on_price_day"], 2), shown(m[3], 2), shown(m[3] - result["on_price_day"], 2)] for m in moves]), ""]
    return "\n".join(out)


def as_if_growth(ticker: str) -> tuple[Decimal, Decimal]:
    """SPEC-0027 §4l: the last year's growth held for five more years and fading from there, everything else at Base."""
    found = drivers(COMPANIES[ticker])
    last = found["history"]["growth"][-1]
    return last, value(dict(found["cases"]["base"], growth=last, held=5))["on_price_day"]


def if_it_faded_slower(ticker: str) -> Decimal | None:
    """REQ-2758: Base with nine tenths in place of seven, for a company whose five yearly rates lie at most ten points apart and whose
    start is at least 3%; None for any other."""
    found = drivers(COMPANIES[ticker])
    rates, base = found["history"]["growth"], found["cases"]["base"]
    if max(rates) - min(rates) > D("0.10") or base["growth"] < D("0.03"):
        return None
    return value(dict(base, keeps=D("0.9")))["on_price_day"]


def halved(distance: Any, low: Decimal, high: Decimal) -> Decimal | None:
    """Where `distance` passes through nought between `low` and `high`, by halving; None when it has one sign at both ends."""
    at_low, at_high = distance(low), distance(high)
    if at_low * at_high > 0:
        return None
    for _ in range(200):
        middle = (low + high) / 2
        if distance(middle) * at_low > 0:
            low = middle
        else:
            high = middle
    return (low + high) / 2


def as_shown(rate: Decimal) -> Decimal:
    """A cost of capital moved off Base's is the number the page shows, two digits of a percent, and is used as exactly that
    (the owner, 2026-12-31): typed into the field it gives the same value."""
    return rate.quantize(D("0.0001"), rounding=ROUND_HALF_UP)


def far_from_the_close(ticker: str) -> dict[str, Any]:
    """Owner, 2026-12-30, beside the three values: Base if new capital after year 10 kept earning what capital earns in year 10;
    the cost of capital one point lower, set directly (§4m rule 2); both; the one figure that alone gives the close; and the
    last year's sales to capital against the median of the five. Plain arithmetic on value() above, nothing of the engine."""
    company = COMPANIES[ticker]
    found = drivers(company)
    base = found["cases"]["base"]
    result = value(base)
    close, point = D(company["close"]), D("0.01")
    earned = result["return_year_10"]

    def at(**changes: Decimal) -> Decimal:
        return value(dict(base, **changes))["on_price_day"]

    def at_cost(rate: Decimal, **changes: Decimal) -> Decimal:  # set directly: new capital earns it; carried at the cost of equity, as Base
        return at(**{"wacc": rate, "return_new_capital": rate, **changes})

    lower = as_shown(base["wacc"] - point)
    out: dict[str, Any] = {
        "base": result["on_price_day"], "close": close, "base_from_close_percent": (result["on_price_day"] / close - 1) * 100,
        "return_year_10": earned, "keeps_return": at(return_new_capital=earned, own_returns=[]),
        "cost_of_capital_one_point_lower": at_cost(lower), "both": at_cost(lower, return_new_capital=earned, own_returns=[]),
        # searched: the cost of capital no further than three points below Base's, then the margin up to 70%
        "cost_of_capital_alone": halved(lambda rate: at_cost(rate) - close, base["wacc"] - 3 * point, base["wacc"]),
        "margin_alone": halved(lambda margin: at(margin=margin) - close, base["margin"], D("0.70")),
    }
    # the start of growth up to 100%; a path is named by the average of its ten years (§4g)
    start = halved(lambda growth: at(growth=growth) - close, base["growth"], ONE)
    if start is not None:
        revenue = ONE
        for t in range(1, YEARS + 1):
            revenue *= 1 + growth_of_year(dict(base, growth=start), t)
        out["growth_alone_on_average"] = (revenue.ln() / YEARS).exp() - 1
    yearly = found["history"]["sales_to_capital"]
    last, median = yearly[-1], sorted(yearly)[2]
    from_median = last / median - 1
    far = last in (min(yearly), max(yearly)) and abs(from_median) > D("0.25")
    out["sales_to_capital"] = {"last": last, "median": median, "from_median_percent": from_median * 100, "far": far,
                               "value_if_the_last_year_stood": at(sales_to_capital=last) if far else None}
    return out


def fixture() -> dict[str, Any]:
    def text(value_: Any) -> Any:
        if isinstance(value_, Decimal):
            return format(value_, "f")
        if isinstance(value_, dict):
            return {key: text(inner) for key, inner in value_.items()}
        if isinstance(value_, (list, tuple)):
            return [text(inner) for inner in value_]
        return value_

    companies = {}
    for ticker, company in COMPANIES.items():
        found = drivers(company)
        capital_cost = found["cost_of_capital"]
        base = found["cases"]["base"]
        shared_inputs = {
            "risk_free": D(MARKET["risk_free"]), "beta_unlevered": D(company["beta_unlevered"]), "relever_debt_weight": capital_cost["debt_weight"],
            "equity_premium": D(MARKET["equity_premium"]), "debt_spread": capital_cost["debt_spread"], "cost_of_debt": capital_cost["cost_of_debt"],
            "tax_capital": STATUTORY, "debt_weight": capital_cost["debt_weight"], "equity_weight": capital_cost["equity_weight"],
            "tax_start": base["tax_start"], "tax_end": base["tax_end"], "growth_forever": base["growth_forever"],
            "return_new_capital": value(base)["return_new_capital"], "cash": base["cash"], "long_term_investments": base["long_term_investments"],
            "debt": base["debt"], "pension_deficit": base["pension_deficit"], "preferred_shares": base["preferred_shares"],
            "minority_interests": base["minority_interests"], "share_count": base["share_count"], "timing": "middle of the year",
        }
        cases = {}
        for name, case in found["cases"].items():
            got = value(case)
            cases[name] = {
                "inputs": {"growth": case["growth"], "margin": case["margin"], "sales_to_capital": case["sales_to_capital"]},
                "results": {"value_of_operating_assets": got["operating"], "sum_of_present_values": got["sum_present_values"],
                            "terminal_value": got["terminal_value"], "present_value_of_terminal_value": got["terminal_present"],
                            "terminal_share": got["terminal_share"], "equity_value": got["equity"], "value_per_share_balance_day": got["per_share"],
                            "value_per_share_price_day": got["on_price_day"], "value_per_share_price_day_shown": shown(got["on_price_day"], 2),
                            "value_per_share_balance_day_shown": shown(got["per_share"], 2),
                            "difference_from_price_percent": (got["on_price_day"] / D(company["close"]) - 1) * 100,
                            "return_on_capital_year_10": got["return_year_10"], "return_new_capital": got["return_new_capital"], "losses_left_after_year_10": got["losses_left"],
                            "free_cash_flow_by_year": [row["cash_flow"] for row in got["rows"]],
                            "revenue_by_year": [row["revenue"] for row in got["rows"]]},
            }
        base_value = value(base)["on_price_day"]
        companies[ticker] = {
            "name": company["name"], "year_0": company["year_0"], "balance_sheet_day": company["balance_day"],
            "figures": {"years": company["years"], "revenue": company["revenue"], "operating_income_reported": company["operating_income"],
                        "disposal_gains_inside": company["gain_inside"], "net_operating_assets": company["capital"],
                        "investments_left_out_of_capital": company["investments_out"], "tax_rate_used": company["tax_rate_used"],
                        "interest_expense": company["interest_expense"], "borrowings_year_before": company.get("debt_year_before"),
                        "revenue_0": base["revenue_0"], "margin_0": base["margin_0"], "invested_capital_0": base["capital_0"],
                        "cover_shares": company["cover_shares"], "cover_day": company["cover_day"],
                        "weighted_shares_basic": company["basic"], "weighted_shares_diluted": company["diluted"],
                        "newest_cover_shares": company["newest_shares"], "newest_cover_day": company["newest_day"]},
            "history": {"growth": found["history"]["growth"], "margin": found["history"]["margin"], "sales_to_capital": found["history"]["sales_to_capital"],
                        "after_tax_return": found["history"]["after_tax_return"]},
            "industry_group": company["group"], "industry_margin": company["industry_margin"],
            "close": company["close"], "close_day": MARKET["price_day"], "days_from_balance_sheet_to_price": base["days"],
            "inputs_shared": shared_inputs,
            "calculated": {"beta": capital_cost["beta"], "cost_of_equity": capital_cost["cost_of_equity"], "wacc": capital_cost["wacc"],
                           "equity_market_value": capital_cost["equity_market_value"]},
            "cases": cases,
            "one_change_on_base": [{"id": m[0], "what": m[1], "value_lower": m[2], "effect_lower": m[2] - base_value, "value_higher": m[3],
                                    "effect_higher": m[3] - base_value} for m in what_moves_it(base)],
        }
    for ticker in COMPANIES:
        companies[ticker]["growth_keeps_nine_tenths"] = if_it_faded_slower(ticker)
        companies[ticker]["far_from_the_close"] = far_from_the_close(ticker)
    last, held = as_if_growth("BA")
    companies["BA"]["as_if_last_year_growth_held"] = {"growth": last, "value_per_share_price_day": held}
    return text({"about": "SPEC-0027 §4k: the control calculation, made by tests/valuation_control/by_hand.py from the specification alone. "
                          "Rates are fractions; money and shares in millions; every number is text at full precision. Input ids are those of SPEC-0027 §4m.",
                 "market": MARKET, "companies": companies})


def main(argv: list[str]) -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    if len(argv) == 2 and argv[0] == "--json":
        with open(argv[1], "w", encoding="utf-8", newline="\n") as file:
            json.dump(fixture(), file, indent=1, ensure_ascii=False)
            file.write("\n")
        return 0
    for ticker in COMPANIES:
        print(report(ticker))
    for ticker, company in COMPANIES.items():
        far = far_from_the_close(ticker)
        alone = (f"cost of capital {pct(far['cost_of_capital_alone'])}" if far["cost_of_capital_alone"] is not None
                 else f"margin {pct(far['margin_alone'])}" if far["margin_alone"] is not None
                 else f"growth of {pct(far['growth_alone_on_average'])} a year on average over ten years" if "growth_alone_on_average" in far else "none found")
        sales = far["sales_to_capital"]
        print(f"{company['name']}, far from the close: Base {shown(far['base'], 2)}; new capital keeps the return of year 10 ({pct(far['return_year_10'], 1)}) "
              f"{shown(far['keeps_return'], 2)}; cost of capital one point lower {shown(far['cost_of_capital_one_point_lower'], 2)}; both {shown(far['both'], 2)}; "
              f"alone gives the close: {alone}; sales to capital of the last year {shown(sales['last'], 4)} against a median of {shown(sales['median'], 4)} "
              f"({shown(sales['from_median_percent'], 1)}%)" + (f": {shown(sales['value_if_the_last_year_stood'], 2)} if it stood." if sales["far"] else ": not far."))
    for ticker, company in COMPANIES.items():
        slower = if_it_faded_slower(ticker)
        print(f"{company['name']}, growth keeping nine tenths: " + ("no line, it has not grown steadily." if slower is None else f"{shown(slower, 2)} dollars a share."))
    last, held = as_if_growth("BA")
    print(f"Boeing, if the growth of {pct(last)} of the last year held for five more years: {shown(held, 2)} ({shown(held, 6)}) dollars a share.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
