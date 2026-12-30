"""The inputs of several companies as one table to read (PLAN-0018 T2). It holds no value per share: that is the
engine's, and the control calculation's."""
from __future__ import annotations

from collections.abc import Sequence
from decimal import Decimal

from .rules import CASES, Inputs, money, percent, shown

EMPTY = "—"


def _p(value: Decimal | None, digits: int = 1) -> str:
    return EMPTY if value is None else percent(value, digits)


def _m(value: Decimal | None) -> str:
    return EMPTY if value is None else money(value)


def _three(found: Inputs, driver: str, times: bool = False) -> str:
    used = found.drivers[driver].used if driver in found.drivers else {}
    return " / ".join(EMPTY if used.get(case) is None else shown(used[case], 2) if times else percent(used[case]) for case in CASES)


def markdown(all_found: Sequence[Inputs], title: str, notes: Sequence[str] = ()) -> str:
    lines = [f"# {title}", "", *notes, "",
             "| Company | Kind | Revenue, year 0 | Margin, year 0 | Growth Bear / Base / Bull | Margin target Bear / Base / Bull | Sales to capital | Tax, year 1 | Cost of capital (the parts give) |",
             "|---|---|---|---|---|---|---|---|---|"]
    for found in all_found:
        if not found.year0:
            lines.append(f"| {found.ticker} | {found.kind.name} | {EMPTY} | {EMPTY} | {EMPTY} | {EMPTY} | {EMPTY} | {EMPTY} | {EMPTY} |")
            continue
        tax = found.of("tax_start")
        lines.append(f"| {found.ticker} | {found.kind.name} | {_m(found.year0['revenue'])} ({found.year0['fiscal_year']}) | {_p(found.year0['margin'])} | "
                     f"{_three(found, 'growth')} | {_three(found, 'margin')} | {_three(found, 'sales_to_capital', True)} | {_p(tax.value if tax else None)} | "
                     f"{_p(found.cost_of_capital.wacc, 2)} |")
    lines += ["", "## The cost of capital, part by part", "",
              "| Company | Risk-free | Premium | Group | Beta without debt | Debt (book) | Equity (market) | Debt weight | Beta | Cost of equity | Interest cover | Rating | Spread | Cost of debt | From |",
              "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for found in all_found:
        c = found.cost_of_capital
        lines.append(f"| {found.ticker} | {_p(c.risk_free, 2)} | {_p(c.premium, 2)} | {c.group or EMPTY} | {EMPTY if c.beta_unlevered is None else shown(c.beta_unlevered, 2)} | "
                     f"{_m(c.debt)} | {_m(c.equity)} | {_p(c.debt_weight)} | {EMPTY if c.beta is None else shown(c.beta, 4)} | {_p(c.cost_of_equity, 2)} | "
                     f"{EMPTY if c.cover is None else shown(c.cover, 2)} | {c.rating or EMPTY} | {_p(c.spread, 2)} | {_p(c.cost_of_debt, 2)} | {c.spread_from or EMPTY} |")
    lines += ["", "## Year 0 and the bridge's lines (millions of dollars)", "",
              "| Company | Operating income reported | used | Net operating assets | Invested capital | + Cash | + Long-term investments | − Borrowings | Operating leases (not taken off) | − Pension deficit | − Preferred | − Minority interests | Shares: cover × diluted ÷ basic |",
              "|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for found in all_found:
        if not found.year0:
            continue
        by = {line.id: line.amount for line in found.bridge}
        shares = found.figures["shares"]
        count = EMPTY if shares["cover"] is None else f"{money(shares['cover'])} × {_m(shares['diluted_average'])} ÷ {_m(shares['basic_average'])}"
        lines.append(f"| {found.ticker} | {_m(found.year0['operating_income_reported'])} | {_m(found.year0['operating_income_used'])} | {_m(found.year0['net_operating_assets'])} | "
                     f"{_m(found.year0['invested_capital'])} | {_m(by.get('cash'))} | {_m(by.get('long_term_investments'))} | {_m(by.get('debt'))} | "
                     f"{_m(by.get('operating_lease_liabilities'))} | {_m(by.get('pension_deficit'))} | {_m(by.get('preferred_shares'))} | {_m(by.get('minority_interests'))} | {count} |")
    lines += ["", "## Each company: the kind's reason, the rules' sentences, what is missing, the warnings", ""]
    for found in all_found:
        lines += [f"### {found.ticker}: {found.kind.name}", "", f"- Kind: {'; '.join(found.kind.reasons)}. “{found.kind.sentence}”"]
        for id_ in ("growth", "margin", "sales_to_capital"):
            suggestion = found.of(id_, "base")
            if suggestion:
                lines.append(f"- {id_}, Base: {suggestion.why}")
        tax = found.of("tax_start")
        if tax:
            lines.append(f"- tax_start: {tax.why}")
        for far in found.far_outside:
            lines.append(f"- Last year far outside (§4l): {far.driver} of {percent(far.last)} is far {far.direction} the rule's {percent(far.rule_bear)} to {percent(far.rule_bull)}"
                         f"{' (' + ' and '.join(case.capitalize() for case in far.cut_cases) + ' cut by the limit)' if far.cut_by_limit else ''}{'; too far from any history to carry forward' if far.too_far else ''}.")
        if found.year0.get("return_on_capital_median") is not None:
            lines.append(f"- Median return on invested capital of {found.year0['return_on_capital_years']} years: {percent(found.year0['return_on_capital_median'])}.")
        lines += [f"- MISSING: {name}" for name in found.missing]
        lines += [f"- Warning ({warning.id}): {warning.sentence}" for warning in found.warnings]
        lines.append("")
    return "\n".join(lines) + "\n"
